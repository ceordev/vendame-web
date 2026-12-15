-- Product & store-wide discounts (discount vs offer), product rating/sold metrics,
-- and Andean country_code on stores for delivery-region discovery.

alter table public.products
  add column if not exists discount_percent smallint not null default 0,
  add column if not exists discount_kind text not null default 'discount',
  add column if not exists rating numeric(3,2) not null default 0,
  add column if not exists total_reviews integer not null default 0,
  add column if not exists total_sales integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_discount_percent_check'
  ) then
    alter table public.products
      add constraint products_discount_percent_check
      check (discount_percent between 0 and 90);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'products_discount_kind_check'
  ) then
    alter table public.products
      add constraint products_discount_kind_check
      check (discount_kind in ('discount', 'offer'));
  end if;
end;
$$;

alter table public.stores
  add column if not exists store_discount_percent smallint not null default 0,
  add column if not exists store_discount_kind text not null default 'discount',
  add column if not exists country_code text not null default 'BO';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'stores_store_discount_percent_check'
  ) then
    alter table public.stores
      add constraint stores_store_discount_percent_check
      check (store_discount_percent between 0 and 90);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'stores_store_discount_kind_check'
  ) then
    alter table public.stores
      add constraint stores_store_discount_kind_check
      check (store_discount_kind in ('discount', 'offer'));
  end if;
end;
$$;

-- Backfill product sold counts from non-cancelled paid/delivered orders.
update public.products p
set total_sales = coalesce(stats.qty, 0)
from (
  select oi.product_id, sum(oi.quantity)::integer as qty
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.status::text in ('paid', 'shipped', 'delivered', 'completed')
  group by oi.product_id
) stats
where p.id = stats.product_id;

-- Backfill product ratings/reviews from store_reviews linked to orders containing the product.
update public.products p
set
  rating = coalesce(rstats.avg_rating, 0),
  total_reviews = coalesce(rstats.review_count, 0)
from (
  select
    oi.product_id,
    round(avg(sr.rating)::numeric, 2) as avg_rating,
    count(distinct sr.id)::integer as review_count
  from public.order_items oi
  join public.store_reviews sr on sr.order_id = oi.order_id
  group by oi.product_id
) rstats
where p.id = rstats.product_id;

-- Update save_my_product_editor to also persist optional discount_percent and discount_kind
-- while staying backward compatible with clients that omit those fields.
create or replace function public.save_my_product_editor(
  p_product_id uuid,
  p_product jsonb,
  p_images jsonb,
  p_variants jsonb
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_store_id uuid;
  v_variant_limit integer;
  v_existing_variants integer;
  v_variant jsonb;
  v_id uuid;
  v_position integer := 0;
  v_ids uuid[] := '{}';
  v_result jsonb;
  v_stock integer;
  v_discount_percent smallint;
  v_discount_kind text;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
  select p.store_id into v_store_id
  from public.products p join public.stores s on s.id = p.store_id
  where p.id = p_product_id and s.owner_id = auth.uid()
  for update of p;
  if not found then raise exception 'No puedes editar este producto.'; end if;

  v_variant_limit := public.effective_store_variant_limit(v_store_id);
  select count(*) into v_existing_variants
  from public.product_variants
  where product_id = p_product_id and is_active = true;

  if jsonb_typeof(p_product) is distinct from 'object'
     or jsonb_typeof(p_images) is distinct from 'array'
     or jsonb_array_length(p_images) not between 1 and 4
     or jsonb_typeof(p_variants) is distinct from 'array' then
    raise exception 'Revisa las fotos y variantes del producto.';
  end if;

  if jsonb_array_length(p_variants) > greatest(v_variant_limit, v_existing_variants) then
    raise exception 'Tu plan permite hasta % variantes por producto.', v_variant_limit;
  end if;

  if char_length(trim(coalesce(p_product->>'title', ''))) < 6
     or char_length(trim(coalesce(p_product->>'description', ''))) < 12
     or (p_product->>'price')::numeric <= 0
     or (p_product->>'shipping_cost')::numeric < 0 then
    raise exception 'Revisa el título, descripción, precio y envío.';
  end if;

  v_discount_percent := case
    when p_product ? 'discount_percent' then
      greatest(0, least(90, coalesce((p_product->>'discount_percent')::integer, 0)))::smallint
    else null
  end;
  v_discount_kind := case
    when p_product ? 'discount_kind' and (p_product->>'discount_kind') in ('discount', 'offer') then
      p_product->>'discount_kind'
    else null
  end;

  for v_variant in select value from jsonb_array_elements(p_variants) loop
    v_id := nullif(v_variant->>'id', '')::uuid;
    if v_id is not null then
      if v_id = any(v_ids) or not exists(
        select 1 from public.product_variants
        where id = v_id and product_id = p_product_id and is_active
      ) then
        raise exception 'La variante ya no está disponible. Abre nuevamente el producto.';
      end if;
      v_ids := array_append(v_ids, v_id);
    end if;
  end loop;

  update public.product_variants set is_active = false
  where product_id = p_product_id and is_active;

  for v_variant in select value from jsonb_array_elements(p_variants) loop
    v_id := coalesce(nullif(v_variant->>'id', '')::uuid, gen_random_uuid());
    insert into public.product_variants as existing
      (id, product_id, name, color, available_colors, description, image_url, price, stock, position, is_active)
    values (
      v_id, p_product_id, trim(v_variant->>'name'), null,
      array(select jsonb_array_elements_text(v_variant->'available_colors')),
      nullif(trim(v_variant->>'description'), ''),
      nullif(v_variant->>'image_url', ''),
      (v_variant->>'price')::numeric,
      (v_variant->>'stock')::integer,
      v_position, true
    )
    on conflict(id) do update set
      name = excluded.name,
      color = excluded.color,
      available_colors = excluded.available_colors,
      description = excluded.description,
      image_url = excluded.image_url,
      price = excluded.price,
      stock = excluded.stock,
      position = excluded.position,
      is_active = true;
    v_position := v_position + 1;
  end loop;

  delete from public.product_images where product_id = p_product_id;
  insert into public.product_images(product_id, url, position, is_primary)
    select p_product_id, value #>> '{}', (ordinality - 1)::integer, ordinality = 1
    from jsonb_array_elements(p_images) with ordinality;

  v_stock := case when jsonb_array_length(p_variants) > 0 then
    (select coalesce(sum(stock), 0) from public.product_variants where product_id = p_product_id and is_active)
    else (p_product->>'stock')::integer end;

  update public.products set
    title = trim(p_product->>'title'),
    description = trim(p_product->>'description'),
    price = (p_product->>'price')::numeric,
    category = p_product->>'category',
    condition = (p_product->>'condition')::public.product_condition,
    stock = v_stock,
    shipping_cost = (p_product->>'shipping_cost')::numeric,
    allows_national_shipping = (p_product->>'allows_national_shipping')::boolean,
    is_unique_item = (p_product->>'is_unique_item')::boolean,
    is_visible = (p_product->>'is_visible')::boolean,
    available_colors = array(select jsonb_array_elements_text(p_product->'available_colors')),
    discount_percent = coalesce(v_discount_percent, discount_percent),
    discount_kind = coalesce(v_discount_kind, discount_kind)
  where id = p_product_id;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.position), '[]'::jsonb) into v_result
  from public.product_variants v where product_id = p_product_id and is_active;
  return v_result;
end;
$$;

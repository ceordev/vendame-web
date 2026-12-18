-- Support multiple images per product variant while enforcing the store's plan image limit
-- (and fix save_my_product_editor / enforce_product_image_limit to use effective_store_image_limit).

alter table public.product_variants
  add column if not exists image_urls text[] not null default '{}'::text[];

update public.product_variants
set image_urls = array[btrim(image_url)]
where image_url is not null
  and btrim(image_url) <> ''
  and coalesce(array_length(image_urls, 1), 0) = 0;

create or replace function public.enforce_product_image_limit()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_store_id uuid;
  v_limit integer := 3;
  v_used integer;
begin
  select store_id into v_store_id
  from public.products
  where id = new.product_id;

  v_limit := case
    when v_store_id is not null then public.effective_store_image_limit(v_store_id)
    else 3
  end;

  perform pg_advisory_xact_lock(hashtextextended(new.product_id::text, 1));

  select count(*) into v_used
  from public.product_images image_row
  where image_row.product_id = new.product_id;

  if v_used >= v_limit then
    raise exception using
      errcode = 'P0001',
      message = format('Tu plan permite hasta %s imágenes por producto.', v_limit);
  end if;
  return new;
end;
$function$;

create or replace function public.enforce_product_variant_image_limit()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_store_id uuid;
  v_limit integer := 3;
begin
  if coalesce(array_length(new.image_urls, 1), 0) = 0 then
    if new.image_url is not null and btrim(new.image_url) <> '' then
      new.image_urls := array[btrim(new.image_url)];
    else
      new.image_urls := '{}'::text[];
    end if;
  end if;

  -- Keep image_url synced with the first image for backward compatibility
  new.image_url := case
    when coalesce(array_length(new.image_urls, 1), 0) > 0 then nullif(btrim(new.image_urls[1]), '')
    else null
  end;

  if tg_op = 'UPDATE' and coalesce(array_length(new.image_urls, 1), 0) <= coalesce(array_length(old.image_urls, 1), 0) then
    return new;
  end if;

  select store_id into v_store_id
  from public.products
  where id = new.product_id;

  v_limit := case
    when v_store_id is not null then public.effective_store_image_limit(v_store_id)
    else 3
  end;

  if coalesce(array_length(new.image_urls, 1), 0) > v_limit then
    raise exception using
      errcode = 'P0001',
      message = format('Cada variante admite hasta %s imágenes en tu plan.', v_limit);
  end if;
  return new;
end;
$function$;

drop trigger if exists enforce_product_variant_image_limit_trigger on public.product_variants;
create trigger enforce_product_variant_image_limit_trigger
  before insert or update of image_url, image_urls, product_id
  on public.product_variants
  for each row
  execute function public.enforce_product_variant_image_limit();

drop trigger if exists variants_requeue_moderation on public.product_variants;
create trigger variants_requeue_moderation
  after insert or delete or update of name, description, image_url, image_urls, color, available_colors, product_id
  on public.product_variants
  for each row
  execute function public.requeue_product_moderation();

create or replace function public.save_my_product_editor(
  p_product_id uuid,
  p_product jsonb,
  p_images jsonb,
  p_variants jsonb
)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  v_store_id uuid;
  v_variant_limit integer;
  v_image_limit integer;
  v_existing_variants integer;
  v_existing_images integer;
  v_variant jsonb;
  v_variant_images text[];
  v_id uuid;
  v_position integer := 0;
  v_ids uuid[] := '{}';
  v_result jsonb;
  v_stock integer;
  v_discount_percent smallint;
  v_discount_kind text;
  v_tags text[];
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
  select p.store_id into v_store_id
  from public.products p join public.stores s on s.id = p.store_id
  where p.id = p_product_id and s.owner_id = auth.uid()
  for update of p;
  if not found then raise exception 'No puedes editar este producto.'; end if;

  v_variant_limit := public.effective_store_variant_limit(v_store_id);
  v_image_limit := public.effective_store_image_limit(v_store_id);

  select count(*) into v_existing_variants
  from public.product_variants
  where product_id = p_product_id and is_active = true;

  select count(*) into v_existing_images
  from public.product_images
  where product_id = p_product_id;

  if jsonb_typeof(p_product) is distinct from 'object'
     or jsonb_typeof(p_images) is distinct from 'array'
     or jsonb_typeof(p_variants) is distinct from 'array' then
    raise exception 'Revisa las fotos y variantes del producto.';
  end if;

  if jsonb_array_length(p_images) < 1 then
    raise exception 'Agrega al menos 1 imagen del producto.';
  end if;

  if jsonb_array_length(p_images) > greatest(v_image_limit, v_existing_images) then
    raise exception 'Tu plan permite hasta % imágenes por producto.', v_image_limit;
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
  v_tags := case
    when p_product ? 'tags' and jsonb_typeof(p_product->'tags') = 'array' then
      (select coalesce(array_agg(distinct tag), '{}'::text[])
       from (
         select lower(left(trim(val), 40)) as tag
         from jsonb_array_elements_text(p_product->'tags') as val
         where char_length(trim(val)) >= 2
         limit 10
       ) cleaned)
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

    if v_variant ? 'image_urls' and jsonb_typeof(v_variant->'image_urls') = 'array' then
      select coalesce(array_agg(url order by first_ord), '{}'::text[])
      into v_variant_images
      from (
        select btrim(val) as url, min(ord) as first_ord
        from jsonb_array_elements_text(v_variant->'image_urls') with ordinality as t(val, ord)
        where btrim(val) <> ''
        group by btrim(val)
      ) dedup;
    elsif nullif(btrim(coalesce(v_variant->>'image_url', '')), '') is not null then
      v_variant_images := array[btrim(v_variant->>'image_url')];
    else
      v_variant_images := '{}'::text[];
    end if;

    if coalesce(array_length(v_variant_images, 1), 0) > v_image_limit then
      raise exception 'Cada variante admite hasta % imágenes en tu plan.', v_image_limit;
    end if;

    insert into public.product_variants as existing
      (id, product_id, name, color, available_colors, description, image_url, image_urls, price, stock, position, is_active)
    values (
      v_id, p_product_id, trim(v_variant->>'name'), null,
      array(select jsonb_array_elements_text(v_variant->'available_colors')),
      nullif(trim(v_variant->>'description'), ''),
      case when coalesce(array_length(v_variant_images, 1), 0) > 0 then v_variant_images[1] else null end,
      v_variant_images,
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
      image_urls = excluded.image_urls,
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
    discount_kind = coalesce(v_discount_kind, discount_kind),
    tags = coalesce(v_tags, tags)
  where id = p_product_id;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.position), '[]'::jsonb) into v_result
  from public.product_variants v where product_id = p_product_id and is_active;
  return v_result;
end;
$function$;

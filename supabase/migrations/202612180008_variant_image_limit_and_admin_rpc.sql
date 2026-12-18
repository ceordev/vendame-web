-- Separate image limit per variant (defaults: Gratis = 1, Pro = 2)
-- configurable from admin RPCs without breaking existing admin clients.

alter table public.subscription_plans
  add column if not exists variant_image_limit integer not null default 2;

insert into public.commerce_settings (key, value, description, updated_at)
values (
  'free_variant_image_limit',
  '1'::jsonb,
  'Cantidad máxima de imágenes por variante en Vendame Gratis.',
  now()
)
on conflict (key) do nothing;

create or replace function public.effective_store_variant_image_limit(p_store_id uuid)
returns integer
language sql
stable security definer
set search_path to ''
as $function$
  select coalesce(
    (select greatest(0, least(10, coalesce(p.variant_image_limit, 2)))
     from public.seller_subscriptions s
     join public.subscription_plans p on p.id = s.plan_id
     where s.store_id = p_store_id
       and s.status = 'active'
       and s.starts_at <= now()
       and s.ends_at + interval '10 days' > now()
       and p.active = true
     order by s.ends_at desc limit 1),
    (select greatest(0, least(10, (c.value #>> '{}')::integer))
     from public.commerce_settings c where c.key = 'free_variant_image_limit'),
    1
  );
$function$;

revoke all on function public.effective_store_variant_image_limit(uuid) from public;
grant execute on function public.effective_store_variant_image_limit(uuid) to anon, authenticated, service_role;

create or replace function public.enforce_product_variant_image_limit()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_store_id uuid;
  v_limit integer := 1;
begin
  if coalesce(array_length(new.image_urls, 1), 0) = 0 then
    if new.image_url is not null and btrim(new.image_url) <> '' then
      new.image_urls := array[btrim(new.image_url)];
    else
      new.image_urls := '{}'::text[];
    end if;
  end if;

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
    when v_store_id is not null then public.effective_store_variant_image_limit(v_store_id)
    else 1
  end;

  if coalesce(array_length(new.image_urls, 1), 0) > v_limit then
    raise exception using
      errcode = 'P0001',
      message = case
        when v_limit = 0 then 'Tu plan actual no permite subir fotos individuales por variante.'
        when v_limit = 1 then 'Cada variante admite hasta 1 imagen en tu plan.'
        else format('Cada variante admite hasta %s imágenes en tu plan.', v_limit)
      end;
  end if;
  return new;
end;
$function$;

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
  v_variant_image_limit integer;
  v_existing_variants integer;
  v_existing_images integer;
  v_existing_variant_images integer;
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
  v_variant_image_limit := public.effective_store_variant_image_limit(v_store_id);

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
    v_id := nullif(v_variant->>'id', '')::uuid;
    v_existing_variant_images := 0;
    if v_id is not null then
      select coalesce(array_length(image_urls, 1), 0)
      into v_existing_variant_images
      from public.product_variants
      where id = v_id;
    else
      v_id := gen_random_uuid();
    end if;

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

    if coalesce(array_length(v_variant_images, 1), 0) > greatest(v_variant_image_limit, v_existing_variant_images) then
      if v_variant_image_limit = 0 then
        raise exception 'Tu plan actual no permite subir fotos individuales por variante.';
      elsif v_variant_image_limit = 1 then
        raise exception 'Cada variante admite hasta 1 imagen en tu plan.';
      else
        raise exception 'Cada variante admite hasta % imágenes en tu plan.', v_variant_image_limit;
      end if;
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

create or replace function public.get_my_product_quota()
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v_store_id uuid;
  v_limit integer;
  v_variant_limit integer;
  v_image_limit integer;
  v_variant_image_limit integer;
  v_used integer;
  v_source text;
begin
  select store_row.id into v_store_id from public.stores store_row where store_row.owner_id = auth.uid();
  if v_store_id is null then raise exception 'No se encontró la tienda del vendedor'; end if;
  v_limit := public.effective_store_product_limit(v_store_id);
  v_variant_limit := public.effective_store_variant_limit(v_store_id);
  v_image_limit := public.effective_store_image_limit(v_store_id);
  v_variant_image_limit := public.effective_store_variant_image_limit(v_store_id);
  select count(*) into v_used from public.products product_row where product_row.store_id = v_store_id and product_row.is_visible = true;

  if exists (select 1 from public.store_product_limit_overrides override_row where override_row.store_id = v_store_id and (override_row.expires_at is null or override_row.expires_at > now())) then
    v_source := 'override';
  elsif exists (
    select 1 from public.seller_subscriptions subscription_row
    join public.subscription_plans plan_row on plan_row.id = subscription_row.plan_id
    where subscription_row.store_id = v_store_id and subscription_row.status = 'active'
      and subscription_row.starts_at <= now() and subscription_row.ends_at + interval '10 days' > now() and plan_row.active = true
  ) then
    v_source := 'subscription';
  else
    v_source := 'free';
  end if;

  return jsonb_build_object(
    'store_id', v_store_id,
    'limit', v_limit,
    'variant_limit', v_variant_limit,
    'image_limit', v_image_limit,
    'variant_image_limit', v_variant_image_limit,
    'used', v_used,
    'remaining', greatest(0, v_limit - v_used),
    'source', v_source
  );
end;
$function$;

create or replace function public.get_public_storefront_offer()
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
  select jsonb_build_object(
    'downloads', public.get_app_downloads(),
    'free_limits', jsonb_build_object(
      'product_limit', coalesce((select (value #>> '{}')::integer from public.commerce_settings where key = 'free_product_limit'), 6),
      'variant_limit', coalesce((select (value #>> '{}')::integer from public.commerce_settings where key = 'free_variant_limit'), 2),
      'image_limit', coalesce((select (value #>> '{}')::integer from public.commerce_settings where key = 'free_image_limit'), 3),
      'variant_image_limit', coalesce((select (value #>> '{}')::integer from public.commerce_settings where key = 'free_variant_image_limit'), 1)
    ),
    'plans', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'description', coalesce(p.description, ''),
          'price', p.price,
          'base_price', p.base_price,
          'discount_type', coalesce(p.discount_type, 'none'),
          'discount_value', coalesce(p.discount_value, 0),
          'interval_months', p.interval_months,
          'product_limit', p.product_limit,
          'variant_limit', coalesce(p.variant_limit, 4),
          'image_limit', coalesce(p.image_limit, 5),
          'variant_image_limit', coalesce(p.variant_image_limit, 2),
          'currency', 'BOB',
          'international_price', p.international_price,
          'international_base_price', p.international_base_price,
          'promo_label', p.promo_label,
          'promo_duration_months', p.promo_duration_months,
          'annual_enabled', coalesce(p.annual_enabled, true),
          'annual_price', case when coalesce(p.annual_enabled, true) and p.interval_months = 1 then round(p.price * 11, 2) else null end,
          'annual_base_price', case when coalesce(p.annual_enabled, true) and p.interval_months = 1 then round(coalesce(p.base_price, p.price) * 12, 2) else null end,
          'annual_international_price', case when coalesce(p.annual_enabled, true) and p.interval_months = 1 and p.international_price is not null then round(p.international_price * 11, 2) else null end,
          'annual_international_base_price', case when coalesce(p.annual_enabled, true) and p.interval_months = 1 and p.international_price is not null then round(coalesce(p.international_base_price, p.international_price) * 12, 2) else null end,
          'can_checkout', p.price > 0
        )
        order by p.display_order asc, p.interval_months asc, p.price asc, p.id asc
      )
      from public.subscription_plans p
      where p.active = true and coalesce(p.is_public, true) = true
    ), '[]'::jsonb)
  );
$function$;

create or replace function public.admin_get_free_plan_limits()
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v_products integer;
  v_variants integer;
  v_images integer;
  v_variant_images integer;
begin
  perform public.admin_require();
  select (value #>> '{}')::integer into v_products from public.commerce_settings where key = 'free_product_limit';
  select (value #>> '{}')::integer into v_variants from public.commerce_settings where key = 'free_variant_limit';
  select (value #>> '{}')::integer into v_images from public.commerce_settings where key = 'free_image_limit';
  select (value #>> '{}')::integer into v_variant_images from public.commerce_settings where key = 'free_variant_image_limit';
  return jsonb_build_object(
    'product_limit', greatest(1, least(10000, coalesce(v_products, 6))),
    'variant_limit', greatest(1, least(20, coalesce(v_variants, 2))),
    'image_limit', greatest(1, least(10, coalesce(v_images, 3))),
    'variant_image_limit', greatest(0, least(10, coalesce(v_variant_images, 1)))
  );
end;
$function$;

drop function if exists public.admin_set_free_plan_limits(integer, integer, integer);
create or replace function public.admin_set_free_plan_limits(
  p_product_limit integer,
  p_variant_limit integer,
  p_image_limit integer default 3,
  p_variant_image_limit integer default 1
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  perform public.admin_require();
  if p_product_limit is null or p_product_limit < 1 or p_product_limit > 10000 then raise exception 'Indica un límite entero entre 1 y 10000 productos.'; end if;
  if p_variant_limit is null or p_variant_limit < 1 or p_variant_limit > 20 then raise exception 'Indica un límite entero entre 1 y 20 variantes.'; end if;
  if p_image_limit is null or p_image_limit < 1 or p_image_limit > 10 then raise exception 'Indica un límite entero entre 1 y 10 imágenes.'; end if;
  if p_variant_image_limit is null or p_variant_image_limit < 0 or p_variant_image_limit > 10 then raise exception 'Indica un límite entero entre 0 y 10 imágenes por variante.'; end if;

  insert into public.commerce_settings (key, value, description, updated_by, updated_at)
  values
    ('free_product_limit', to_jsonb(p_product_limit), 'Cantidad de productos activos permitidos en Vendame Gratis.', auth.uid(), now()),
    ('free_variant_limit', to_jsonb(p_variant_limit), 'Límite gratuito de variantes por producto.', auth.uid(), now()),
    ('free_image_limit', to_jsonb(p_image_limit), 'Cantidad máxima de imágenes por producto en Vendame Gratis.', auth.uid(), now()),
    ('free_variant_image_limit', to_jsonb(p_variant_image_limit), 'Cantidad máxima de imágenes por variante en Vendame Gratis.', auth.uid(), now())
  on conflict (key) do update set value = excluded.value, updated_by = auth.uid(), updated_at = now();

  insert into public.admin_audit_log (actor_id, action, details)
  values (
    auth.uid(),
    'free_plan_limits_update',
    jsonb_build_object(
      'product_limit', p_product_limit,
      'variant_limit', p_variant_limit,
      'image_limit', p_image_limit,
      'variant_image_limit', p_variant_image_limit
    )
  );
end;
$function$;

revoke all on function public.admin_set_free_plan_limits(integer, integer, integer, integer) from public;
grant execute on function public.admin_set_free_plan_limits(integer, integer, integer, integer) to authenticated, service_role;

drop function if exists public.admin_set_plan_limits(uuid, integer, integer, text, integer, boolean, boolean, text, integer, numeric, integer);
create or replace function public.admin_set_plan_limits(
  p_plan_id uuid,
  p_product_limit integer,
  p_variant_limit integer,
  p_notes text,
  p_image_limit integer default 5,
  p_is_public boolean default true,
  p_annual_enabled boolean default true,
  p_promo_label text default null::text,
  p_promo_duration_months integer default null::integer,
  p_international_base_price numeric default null::numeric,
  p_display_order integer default 0,
  p_variant_image_limit integer default 2
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_promo text := nullif(left(btrim(coalesce(p_promo_label, '')), 60), '');
begin
  perform public.admin_require();
  if p_plan_id is null then raise exception 'Plan inválido.'; end if;
  if p_product_limit is null or p_product_limit < 1 or p_product_limit > 10000 then raise exception 'Indica un límite entero entre 1 y 10000 productos.'; end if;
  if p_variant_limit is null or p_variant_limit < 1 or p_variant_limit > 20 then raise exception 'Indica un límite entero entre 1 y 20 variantes.'; end if;
  if p_image_limit is null or p_image_limit < 1 or p_image_limit > 10 then raise exception 'Indica un límite entero entre 1 y 10 imágenes.'; end if;
  if p_variant_image_limit is null or p_variant_image_limit < 0 or p_variant_image_limit > 10 then raise exception 'Indica un límite entero entre 0 y 10 imágenes por variante.'; end if;
  if char_length(trim(coalesce(p_notes, ''))) < 5 then raise exception 'Indica un motivo de al menos 5 caracteres.'; end if;

  update public.subscription_plans
  set product_limit = p_product_limit,
      variant_limit = p_variant_limit,
      image_limit = p_image_limit,
      variant_image_limit = p_variant_image_limit,
      is_public = coalesce(p_is_public, true),
      annual_enabled = coalesce(p_annual_enabled, true),
      promo_label = v_promo,
      promo_duration_months = case when p_promo_duration_months is not null and p_promo_duration_months > 0 then p_promo_duration_months else null end,
      international_base_price = case when p_international_base_price is not null and p_international_base_price > 0 then p_international_base_price else null end,
      display_order = coalesce(p_display_order, 0)
  where id = p_plan_id;

  if not found then raise exception 'No se encontró el plan seleccionado.'; end if;

  insert into public.admin_audit_log (actor_id, action, entity_id, details)
  values (
    auth.uid(), 'plan_limits_update', p_plan_id,
    jsonb_build_object(
      'product_limit', p_product_limit,
      'variant_limit', p_variant_limit,
      'image_limit', p_image_limit,
      'variant_image_limit', p_variant_image_limit,
      'is_public', coalesce(p_is_public, true),
      'annual_enabled', coalesce(p_annual_enabled, true),
      'promo_label', v_promo,
      'promo_duration_months', p_promo_duration_months,
      'international_base_price', p_international_base_price,
      'display_order', coalesce(p_display_order, 0),
      'notes', trim(p_notes)
    )
  );
end;
$function$;

revoke all on function public.admin_set_plan_limits(uuid, integer, integer, text, integer, boolean, boolean, text, integer, numeric, integer, integer) from public;
grant execute on function public.admin_set_plan_limits(uuid, integer, integer, text, integer, boolean, boolean, text, integer, numeric, integer, integer) to authenticated, service_role;

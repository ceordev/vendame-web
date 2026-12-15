-- Free plan default lowered to 6 products and 2 variants; Pro plans default to 4 variants.
-- All limits are configurable by administrators with audit logging.

alter table public.subscription_plans
  add column if not exists variant_limit integer not null default 4;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'subscription_plans_variant_limit_check'
  ) then
    alter table public.subscription_plans
      add constraint subscription_plans_variant_limit_check
      check (variant_limit between 1 and 20);
  end if;
end;
$$;

insert into public.commerce_settings(key, value, description, updated_at)
values
  ('free_product_limit', '6'::jsonb, 'Límite gratuito de productos activos por tienda.', now()),
  ('free_variant_limit', '2'::jsonb, 'Límite gratuito de variantes por producto.', now())
on conflict(key) do update
  set value = excluded.value,
      updated_at = now()
  where public.commerce_settings.key = 'free_product_limit'
    and public.commerce_settings.value = '10'::jsonb;

create or replace function public.effective_store_product_limit(p_store_id uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select o.product_limit from public.store_product_limit_overrides o
     where o.store_id = p_store_id and (o.expires_at is null or o.expires_at > now())),
    (select p.product_limit from public.seller_subscriptions s
     join public.subscription_plans p on p.id = s.plan_id
     where s.store_id = p_store_id and s.status = 'active' and s.starts_at <= now()
       and s.ends_at > now() and p.active = true
     order by s.ends_at desc limit 1),
    (select greatest(1, least(10000, (c.value #>> '{}')::integer))
     from public.commerce_settings c where c.key = 'free_product_limit'),
    6
  );
$$;

create or replace function public.effective_store_variant_limit(p_store_id uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select greatest(1, least(20, coalesce(p.variant_limit, 4)))
     from public.seller_subscriptions s
     join public.subscription_plans p on p.id = s.plan_id
     where s.store_id = p_store_id and s.status = 'active' and s.starts_at <= now()
       and s.ends_at > now() and p.active = true
     order by s.ends_at desc limit 1),
    (select greatest(1, least(20, (c.value #>> '{}')::integer))
     from public.commerce_settings c where c.key = 'free_variant_limit'),
    2
  );
$$;

create or replace function public.get_my_product_quota()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_store_id uuid;
  v_limit integer;
  v_variant_limit integer;
  v_used integer;
  v_source text;
begin
  select store_row.id into v_store_id
  from public.stores store_row
  where store_row.owner_id = auth.uid();

  if v_store_id is null then
    raise exception 'No se encontró la tienda del vendedor';
  end if;

  v_limit := public.effective_store_product_limit(v_store_id);
  v_variant_limit := public.effective_store_variant_limit(v_store_id);
  select count(*) into v_used
  from public.products product_row
  where product_row.store_id = v_store_id
    and product_row.is_visible = true;

  if exists (
    select 1 from public.store_product_limit_overrides override_row
    where override_row.store_id = v_store_id
      and (override_row.expires_at is null or override_row.expires_at > now())
  ) then
    v_source := 'override';
  elsif exists (
    select 1
    from public.seller_subscriptions subscription_row
    join public.subscription_plans plan_row on plan_row.id = subscription_row.plan_id
    where subscription_row.store_id = v_store_id
      and subscription_row.status = 'active'
      and subscription_row.starts_at <= now()
      and subscription_row.ends_at > now()
      and plan_row.active = true
  ) then
    v_source := 'subscription';
  else
    v_source := 'free';
  end if;

  return jsonb_build_object(
    'store_id', v_store_id,
    'limit', v_limit,
    'variant_limit', v_variant_limit,
    'used', v_used,
    'remaining', greatest(0, v_limit - v_used),
    'source', v_source
  );
end;
$$;

create or replace function public.admin_get_free_product_limit()
returns integer language plpgsql stable security definer set search_path = '' as $$
declare v_limit integer;
begin
  perform public.admin_require();
  select (value #>> '{}')::integer into v_limit from public.commerce_settings where key = 'free_product_limit';
  return greatest(1, least(10000, coalesce(v_limit, 6)));
end;
$$;

create or replace function public.admin_get_free_plan_limits()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_products integer;
  v_variants integer;
begin
  perform public.admin_require();
  select (value #>> '{}')::integer into v_products from public.commerce_settings where key = 'free_product_limit';
  select (value #>> '{}')::integer into v_variants from public.commerce_settings where key = 'free_variant_limit';
  return jsonb_build_object(
    'product_limit', greatest(1, least(10000, coalesce(v_products, 6))),
    'variant_limit', greatest(1, least(20, coalesce(v_variants, 2)))
  );
end;
$$;

create or replace function public.admin_set_free_plan_limits(
  p_product_limit integer,
  p_variant_limit integer
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_prev_products integer;
  v_prev_variants integer;
begin
  perform public.admin_require();
  if p_product_limit is null or p_product_limit < 1 or p_product_limit > 10000 then
    raise exception 'Indica un límite entero entre 1 y 10000 productos.';
  end if;
  if p_variant_limit is null or p_variant_limit < 1 or p_variant_limit > 20 then
    raise exception 'Indica un límite entero entre 1 y 20 variantes.';
  end if;

  insert into public.commerce_settings(key, value, description, updated_at)
  values
    ('free_product_limit', '6'::jsonb, 'Límite gratuito de productos activos por tienda.', now()),
    ('free_variant_limit', '2'::jsonb, 'Límite gratuito de variantes por producto.', now())
  on conflict(key) do nothing;

  select (value #>> '{}')::integer into v_prev_products
    from public.commerce_settings where key = 'free_product_limit' for update;
  select (value #>> '{}')::integer into v_prev_variants
    from public.commerce_settings where key = 'free_variant_limit' for update;

  if v_prev_products is distinct from p_product_limit then
    update public.commerce_settings
      set value = to_jsonb(p_product_limit), updated_by = auth.uid(), updated_at = now()
      where key = 'free_product_limit';
    insert into public.admin_audit_log(actor_id, action, entity_id, details)
      values(auth.uid(), 'free_product_limit_update', auth.uid(),
        jsonb_build_object('setting', 'free_product_limit', 'previous_limit', v_prev_products, 'limit', p_product_limit));
  end if;

  if v_prev_variants is distinct from p_variant_limit then
    update public.commerce_settings
      set value = to_jsonb(p_variant_limit), updated_by = auth.uid(), updated_at = now()
      where key = 'free_variant_limit';
    insert into public.admin_audit_log(actor_id, action, entity_id, details)
      values(auth.uid(), 'free_variant_limit_update', auth.uid(),
        jsonb_build_object('setting', 'free_variant_limit', 'previous_limit', v_prev_variants, 'limit', p_variant_limit));
  end if;
end;
$$;

create or replace function public.admin_set_plan_limits(
  p_plan_id uuid,
  p_product_limit integer,
  p_variant_limit integer,
  p_notes text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_prev_products integer;
  v_prev_variants integer;
begin
  perform public.admin_require();
  if p_plan_id is null then
    raise exception 'Plan inválido.';
  end if;
  if p_product_limit is null or p_product_limit < 1 or p_product_limit > 10000 then
    raise exception 'Indica un límite entero entre 1 y 10000 productos.';
  end if;
  if p_variant_limit is null or p_variant_limit < 1 or p_variant_limit > 20 then
    raise exception 'Indica un límite entero entre 1 y 20 variantes.';
  end if;
  if char_length(trim(coalesce(p_notes, ''))) < 5 then
    raise exception 'Indica un motivo de al menos 5 caracteres.';
  end if;

  select product_limit, variant_limit into v_prev_products, v_prev_variants
  from public.subscription_plans where id = p_plan_id for update;
  if not found then
    raise exception 'No se encontró el plan seleccionado.';
  end if;

  if v_prev_products is distinct from p_product_limit or v_prev_variants is distinct from p_variant_limit then
    update public.subscription_plans
      set product_limit = p_product_limit,
          variant_limit = p_variant_limit
      where id = p_plan_id;
    insert into public.admin_audit_log(actor_id, action, entity_id, details)
      values(auth.uid(), 'plan_limits_update', p_plan_id,
        jsonb_build_object(
          'previous_product_limit', v_prev_products,
          'product_limit', p_product_limit,
          'previous_variant_limit', v_prev_variants,
          'variant_limit', p_variant_limit,
          'notes', trim(p_notes)
        ));
  end if;
end;
$$;

-- Enforce effective store variant limit on atomic product editor while preserving edits
-- on legacy products that already have more active variants than a newly lowered limit.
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
    available_colors = array(select jsonb_array_elements_text(p_product->'available_colors'))
  where id = p_product_id;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.position), '[]'::jsonb) into v_result
  from public.product_variants v where product_id = p_product_id and is_active;
  return v_result;
end;
$$;

-- Update the product_variants trigger so Pro plans can save up to their configured variant_limit
-- (e.g. 4+) while Free stores are capped at free_variant_limit (default 2), preserving edits on existing rows.
create or replace function public.enforce_product_variant_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_store_id uuid;
  v_limit integer;
begin
  if not new.is_active then return new; end if;
  if tg_op = 'UPDATE' then
    if old.product_id = new.product_id and old.is_active is true then
      return new;
    end if;
  end if;
  select store_id into v_store_id from public.products where id = new.product_id;
  v_limit := case
    when v_store_id is not null then public.effective_store_variant_limit(v_store_id)
    else 2
  end;
  perform pg_advisory_xact_lock(hashtextextended(new.product_id::text, 2));
  if (select count(*) from public.product_variants
      where product_id = new.product_id and is_active and id <> new.id) >= v_limit then
    raise exception 'Tu plan permite hasta % variantes por producto.', v_limit;
  end if;
  return new;
end;
$$;

-- Expose product_limit and variant_limit in admin_list_v1('plans') so PlanEditor shows live values.
create or replace function public.admin_list_v1(p_scope text, p_search text default ''::text, p_status text default ''::text, p_page integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text; result jsonb;
begin
  perform public.admin_require();
  if p_page is null or p_page < 0 then raise exception 'Página inválida'; end if;
  q := case p_scope
    when 'stores' then 'select s.id,s.name,s.status::text,s.city,s.seller_type,s.category,s.created_at,p.full_name owner, r.decision,r.notes review_notes,coalesce(w.balance,0) balance,coalesce(w.locked_balance,0) locked_balance from public.stores s join public.profiles p on p.id=s.owner_id left join public.wallets w on w.profile_id=s.owner_id left join public.admin_seller_reviews r on r.store_id=s.id'
    when 'orders' then 'select o.id,o.status::text,o.total_amount,o.platform_fee,o.seller_amount,o.created_at,o.paid_at,o.payment_provider::text,o.payment_ref,s.name,p.full_name buyer from public.orders o join public.stores s on s.id=o.store_id join public.profiles p on p.id=o.buyer_id'
    when 'disputes' then 'select d.id,d.status::text,d.reason,d.created_at,d.order_id,d.resolution_notes,s.name,p.full_name buyer,o.total_amount from public.disputes d join public.orders o on o.id=d.order_id join public.stores s on s.id=o.store_id join public.profiles p on p.id=o.buyer_id'
    when 'balances' then 'select s.id,s.name,s.status::text,p.full_name owner,w.balance,w.locked_balance,s.created_at,(select coalesce(sum(amount),0) from public.seller_payouts sp where sp.store_id=s.id and sp.status=''reserved'') reserved from public.stores s join public.profiles p on p.id=s.owner_id join public.wallets w on w.profile_id=s.owner_id'
    when 'payouts' then 'select sp.id,sp.status,sp.amount,sp.created_at,sp.processed_at,sp.reference,sp.notes,sp.bank_snapshot,s.name from public.seller_payouts sp join public.stores s on s.id=sp.store_id'
    when 'subscriptions' then 'select sub.id,case when sub.status <> ''cancelled'' and sub.ends_at <= now() then ''expired'' else sub.status end status,sub.store_id,sub.plan_id,sub.starts_at,sub.ends_at,sub.price_snapshot,sub.reference,sub.notes,sub.starts_at created_at,s.name,plan.name plan from public.seller_subscriptions sub join public.stores s on s.id=sub.store_id join public.subscription_plans plan on plan.id=sub.plan_id'
    when 'plans' then 'select id,name,case when active then ''active'' else ''suspended'' end status,price,base_price,discount_type,discount_value,international_price,interval_months,product_limit,variant_limit,description,created_at from public.subscription_plans'
    when 'audit' then 'select a.id,a.action status,a.action name,a.entity_id,a.details,a.created_at,p.full_name actor from public.admin_audit_log a join public.profiles p on p.id=a.actor_id'
    else null end;
  if q is null then raise exception 'Sección inválida'; end if;
  execute 'with filtered as (select * from ('||q||') r where ($1='''' or to_jsonb(r)::text ilike ''%''||$1||''%'') and ($2='''' or r.status=$2)), page as (select * from filtered order by created_at desc,id limit 25 offset $3) select jsonb_build_object(''rows'',coalesce((select jsonb_agg(page) from page),''[]''),''total'',(select count(*) from filtered))'
  into result using left(coalesce(p_search,''),120),coalesce(p_status,''),p_page*25;
  return result;
end;
$$;

revoke all on function public.effective_store_variant_limit(uuid) from public, anon;
revoke all on function public.admin_get_free_plan_limits() from public, anon;
revoke all on function public.admin_set_free_plan_limits(integer, integer) from public, anon;
revoke all on function public.admin_set_plan_limits(uuid, integer, integer, text) from public, anon;
grant execute on function public.effective_store_variant_limit(uuid) to authenticated;
grant execute on function public.admin_get_free_plan_limits() to authenticated;
grant execute on function public.admin_set_free_plan_limits(integer, integer) to authenticated;
grant execute on function public.admin_set_plan_limits(uuid, integer, integer, text) to authenticated;

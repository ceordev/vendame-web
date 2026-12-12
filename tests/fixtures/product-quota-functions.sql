-- Deployed quota readers used by the web and Flutter apps, without user data.
CREATE OR REPLACE FUNCTION public.effective_store_product_limit(p_store_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select o.product_limit from public.store_product_limit_overrides o
     where o.store_id=p_store_id and (o.expires_at is null or o.expires_at>now())),
    (select p.product_limit from public.seller_subscriptions s
     join public.subscription_plans p on p.id=s.plan_id
     where s.store_id=p_store_id and s.status='active' and s.starts_at<=now()
       and s.ends_at>now() and p.active=true order by s.ends_at desc limit 1),
    (select greatest(1,least(10000,(c.value #>> '{}')::integer))
     from public.commerce_settings c where c.key='free_product_limit'),
    10
  );
$function$;
CREATE OR REPLACE FUNCTION public.get_my_product_quota()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_store_id uuid;
  v_limit integer;
  v_used integer;
  v_source text;
begin
  select store_row.id into v_store_id
  from public.stores store_row
  where store_row.owner_id = auth.uid();

  if v_store_id is null then
    raise exception 'No se encontrÃ³ la tienda del vendedor';
  end if;

  v_limit := public.effective_store_product_limit(v_store_id);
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
    'used', v_used,
    'remaining', greatest(0, v_limit - v_used),
    'source', v_source
  );
end;
$function$;

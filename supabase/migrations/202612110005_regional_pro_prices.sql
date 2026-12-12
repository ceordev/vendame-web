begin;
alter table public.subscription_plans add column international_price numeric(12,2)
  check(international_price is null or (international_price>0 and international_price::text not in ('NaN','Infinity','-Infinity')));

-- Only new purchases use the new prices. Existing payment snapshots and
-- subscription periods retain their original amounts.
update public.subscription_plans
set price=79,base_price=79,discount_type='none',discount_value=0,international_price=7.99
where active and interval_months=1 and lower(trim(name)) in ('pro','vendame pro','véndame pro');

create or replace function public.get_public_storefront_offer()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('downloads',public.get_app_downloads(),'plans',coalesce((
    select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'price',p.price,
      'base_price',p.base_price,'discount_type',p.discount_type,'discount_value',p.discount_value,
      'interval_months',p.interval_months,'product_limit',p.product_limit,'currency','BOB',
      'international_price',p.international_price,
      'can_checkout',p.interval_months=1 and p.price>0 and lower(trim(p.name)) in ('pro','vendame pro','véndame pro'))
      order by p.interval_months,p.price,p.id)
    from public.subscription_plans p where p.active
  ),'[]'::jsonb));
$$;

create or replace function public.admin_save_plan_pricing(p_id uuid,p_data jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_before jsonb;v_after jsonb;v_base numeric:=(p_data->>'base_price')::numeric;
  v_type text:=coalesce(p_data->>'discount_type','none');v_value numeric:=coalesce((p_data->>'discount_value')::numeric,0);
  v_price numeric;v_international numeric;
begin
  perform public.admin_require();
  perform pg_advisory_xact_lock(hashtextextended('plan-pricing:'||p_id,0));
  select to_jsonb(p) into v_before from public.subscription_plans p where id=p_id for update;
  v_international:=case when p_data ? 'international_price' then (p_data->>'international_price')::numeric else (v_before->>'international_price')::numeric end;
  if v_international is not null and (v_international<=0 or v_international::text in ('NaN','Infinity','-Infinity') or v_international<>round(v_international,2)) then raise exception 'El precio internacional debe ser positivo y tener hasta dos decimales'; end if;
  v_price:=public.admin_price_after_discount(v_base,v_type,v_value);
  perform public.admin_action('plan_save',p_id,p_data||jsonb_build_object('price',v_price));
  update public.subscription_plans set base_price=v_base,discount_type=v_type,discount_value=v_value,international_price=v_international where id=p_id returning to_jsonb(subscription_plans) into v_after;
  insert into public.admin_audit_log(actor_id,action,entity_id,details) values(auth.uid(),'plan_pricing_save',p_id,jsonb_build_object('before',v_before,'after',v_after,'notes',p_data->>'notes'));
  return p_id;
end;
$$;

create or replace function public.admin_plan_directory(p_search text default '',p_status text default '',p_page integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;rows jsonb;
begin
  perform public.admin_require();
  result:=public.admin_list('plans',p_search,p_status,p_page);
  select coalesce(jsonb_agg(r.value||jsonb_build_object('base_price',p.base_price,'discount_type',p.discount_type,'discount_value',p.discount_value,'international_price',p.international_price) order by r.ordinality),'[]') into rows
    from jsonb_array_elements(result->'rows') with ordinality r(value,ordinality) join public.subscription_plans p on p.id=(r.value->>'id')::uuid;
  return jsonb_set(result,'{rows}',rows);
end;
$$;
commit;

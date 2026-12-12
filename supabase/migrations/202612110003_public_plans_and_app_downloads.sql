begin;
alter table public.pro_app_distribution add column main_download_url text;

create function public.get_app_downloads()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('main',jsonb_build_object('url',main_download_url),
    'pro',jsonb_build_object('url',download_url),'updated_at',updated_at)
  from public.pro_app_distribution where singleton;
$$;
revoke all on function public.get_app_downloads() from public;
grant execute on function public.get_app_downloads() to anon,authenticated,service_role;

create function public.admin_set_app_download(p_app text,p_url text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_url text:=nullif(trim(p_url),''); v_previous text; v_id uuid;
begin
  perform public.admin_require();
  if p_app is null or p_app not in ('main','pro') then raise exception 'Aplicación no válida'; end if;
  if p_app='pro' then
    perform public.admin_set_pro_app_download(v_url);
    return public.get_app_downloads();
  end if;
  if v_url is not null and (length(v_url)>2048 or
    v_url !~* '^https://[a-z0-9][a-z0-9.-]*(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]]*)?$') then
    raise exception 'Indica un enlace HTTPS válido, sin usuario ni contraseña.';
  end if;
  select main_download_url,id into v_previous,v_id from public.pro_app_distribution where singleton for update;
  update public.pro_app_distribution set main_download_url=v_url,updated_at=now(),updated_by=auth.uid() where singleton;
  insert into public.admin_audit_log(actor_id,action,entity_id,details)
    values(auth.uid(),'main_app_download_update',v_id,jsonb_build_object('previous_url',v_previous,'url',v_url));
  return public.get_app_downloads();
end;
$$;
revoke all on function public.admin_set_app_download(text,text) from public,anon;
grant execute on function public.admin_set_app_download(text,text) to authenticated,service_role;

create function public.get_public_storefront_offer()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('downloads',public.get_app_downloads(),'plans',coalesce((
    select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'price',p.price,
      'base_price',p.base_price,'discount_type',p.discount_type,'discount_value',p.discount_value,
      'interval_months',p.interval_months,'product_limit',p.product_limit,'currency','BOB',
      'can_checkout',p.interval_months=1 and p.price>0 and lower(trim(p.name)) in ('pro','vendame pro','véndame pro'))
      order by p.interval_months,p.price,p.id)
    from public.subscription_plans p where p.active
  ),'[]'::jsonb));
$$;
revoke all on function public.get_public_storefront_offer() from public;
grant execute on function public.get_public_storefront_offer() to anon,authenticated,service_role;
commit;

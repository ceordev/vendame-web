begin;
-- A pending storefront has a shareable address without exposing its private
-- onboarding data or making an unapproved catalogue available to shoppers.
create function public.get_storefront_availability(p_store_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('status',s.status,'name',s.name)
 from public.stores s where s.id=p_store_id and s.status in ('pending','active')
 and not exists(select 1 from public.account_deletion_requests r where r.user_id=s.owner_id);
$$;
revoke all on function public.get_storefront_availability(uuid) from public;
grant execute on function public.get_storefront_availability(uuid) to anon,authenticated;
commit;

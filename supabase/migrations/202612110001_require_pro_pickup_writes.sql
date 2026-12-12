begin;
create policy pickup_points_pro_insert on public.store_pickup_points
as restrictive for insert to authenticated
with check (public.seller_has_active_pro(store_id));
create policy pickup_points_pro_update on public.store_pickup_points
as restrictive for update to authenticated
using (public.seller_has_active_pro(store_id))
with check (public.seller_has_active_pro(store_id));
create policy pickup_points_pro_delete on public.store_pickup_points
as restrictive for delete to authenticated
using (public.seller_has_active_pro(store_id));
commit;

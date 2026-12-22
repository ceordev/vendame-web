-- Automatically expire unreferenced public media assets (products / profiles)
-- after a 48-hour grace period so replaced or abandoned uploads are purged from
-- Cloudflare R2 by the daily vendame-worker cleanup cron (claim_expired_media).

create or replace function public.media_asset_delete_after_before_account_deletion(
  p_asset public.media_assets
)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer;
  v_open boolean := false;
  v_last_activity timestamptz;
  v_buyer_id uuid;
  v_store_id uuid;
  v_referenced boolean := false;
begin
  if p_asset.kind = 'products' then
    if p_asset.created_at > now() - interval '48 hours' then
      return null;
    end if;

    select
      exists (
        select 1 from public.product_images pi
        where pi.url = p_asset.url
      )
      or exists (
        select 1 from public.product_variants pv
        where pv.image_url = p_asset.url
           or (pv.image_urls is not null and p_asset.url = any(pv.image_urls))
      )
      or exists (
        select 1 from public.stores s
        where s.banner_url = p_asset.url
           or s.payment_qr_url = p_asset.url
           or (
             s.payment_methods_config is not null
             and jsonb_typeof(s.payment_methods_config) = 'array'
             and exists (
               select 1
               from jsonb_array_elements(s.payment_methods_config) elem
               where elem->>'qr_url' = p_asset.url
             )
           )
      )
      or exists (
        select 1 from public.payout_methods pm
        where pm.qr_image_url = p_asset.url
      )
      or exists (
        select 1 from public.direct_purchase_request_items dpri
        where dpri.image_url_snapshot = p_asset.url
      )
    into v_referenced;

    if v_referenced then
      return null;
    end if;
    return p_asset.created_at + interval '48 hours';
  end if;

  if p_asset.kind = 'profiles' then
    if p_asset.created_at > now() - interval '48 hours' then
      return null;
    end if;

    select
      exists (
        select 1 from public.profiles pr
        where pr.avatar_url = p_asset.url
      )
      or exists (
        select 1 from public.stores s
        where s.logo_url = p_asset.url
      )
    into v_referenced;

    if v_referenced then
      return null;
    end if;
    return p_asset.created_at + interval '48 hours';
  end if;

  if p_asset.kind not in ('chat','proofs','claims') then
    return null;
  end if;

  select coalesce((value #>> '{}')::integer, 30) into v_days
  from public.commerce_settings where key = 'media_retention_days';
  v_days := greatest(1, least(3650, coalesce(v_days, 30)));

  if p_asset.kind = 'chat' then
    select buyer_id, store_id into v_buyer_id, v_store_id
    from public.conversations where id = p_asset.resource_id;
    if v_buyer_id is null then
      return p_asset.created_at + make_interval(days => v_days);
    end if;

    select exists (
      select 1 from public.orders order_row
      where order_row.buyer_id = v_buyer_id and order_row.store_id = v_store_id
        and order_row.status not in ('completed','cancelled','refunded')
    ) or exists (
      select 1 from public.disputes dispute_row
      join public.orders order_row on order_row.id = dispute_row.order_id
      where order_row.buyer_id = v_buyer_id and order_row.store_id = v_store_id
        and dispute_row.status not in ('resolved_buyer','resolved_seller','closed')
    ) into v_open;

    select max(activity_at) into v_last_activity from (
      select order_row.updated_at as activity_at
      from public.orders order_row
      where order_row.buyer_id = v_buyer_id and order_row.store_id = v_store_id
      union all
      select coalesce(dispute_row.resolved_at, dispute_row.updated_at)
      from public.disputes dispute_row
      join public.orders order_row on order_row.id = dispute_row.order_id
      where order_row.buyer_id = v_buyer_id and order_row.store_id = v_store_id
    ) activity;
  else
    select exists (
      select 1 from public.orders order_row
      where order_row.id = p_asset.resource_id
        and order_row.status not in ('completed','cancelled','refunded')
    ) or exists (
      select 1 from public.disputes dispute_row
      where dispute_row.order_id = p_asset.resource_id
        and dispute_row.status not in ('resolved_buyer','resolved_seller','closed')
    ) into v_open;

    select max(activity_at) into v_last_activity from (
      select order_row.updated_at as activity_at
      from public.orders order_row where order_row.id = p_asset.resource_id
      union all
      select coalesce(dispute_row.resolved_at, dispute_row.updated_at)
      from public.disputes dispute_row where dispute_row.order_id = p_asset.resource_id
    ) activity;
  end if;

  if v_open then
    return null;
  end if;
  return greatest(
    p_asset.created_at + make_interval(days => v_days),
    coalesce(v_last_activity + make_interval(days => v_days), p_asset.created_at)
  );
end;
$$;

revoke all on function public.media_asset_delete_after_before_account_deletion(public.media_assets)
  from public, anon, authenticated;

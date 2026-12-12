-- Freeze the selected template alongside each delivery's other provider inputs.
-- Existing attempts retain inline HTML so retries keep their idempotent payload.
alter table public.free_quota_email_deliveries add column template_id text;

-- A quota notice is independent of offers/news preferences.
create or replace function public.free_quota_email_context(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_store record;v_limit integer;v_used integer;
begin
  select s.id,s.owner_id,s.name,u.email,u.raw_user_meta_data into v_store
    from public.stores s join auth.users u on u.id=s.owner_id
    where s.id=p_store_id and s.status::text='active' and u.email_confirmed_at is not null
      and nullif(trim(u.email),'') is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<now())
      and not exists(select 1 from public.account_deletion_requests where user_id=u.id)
      and not exists(select 1 from public.seller_subscriptions sub join public.subscription_plans p on p.id=sub.plan_id
        where sub.store_id=s.id and sub.status='active' and sub.starts_at<=now() and sub.ends_at>now() and p.active);
  if not found then return null; end if;
  v_limit:=public.effective_store_product_limit(p_store_id);
  select count(*) into v_used from public.products where store_id=p_store_id and is_visible=true;
  if v_used<ceil(v_limit*0.8) then return null; end if;
  return jsonb_build_object('store_id',p_store_id,'user_id',v_store.owner_id,'recipient',v_store.email,
    'display_name',left(coalesce(v_store.raw_user_meta_data->>'full_name',''),100),'store_name',left(v_store.name,120),
    'quota_limit',v_limit,'used_count',v_used,'promote_pro',true);
end;
$$;

create function public.claim_free_quota_emails_v2(
  p_sender text,
  p_template_id text,
  p_limit integer default 5
) returns setof jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_job jsonb;
  v_template text;
  v_configured text := nullif(btrim(p_template_id), '');
begin
  if v_configured is not null and (length(v_configured) > 256 or v_configured !~ '^[A-Za-z0-9_-]+$') then
    raise exception 'INVALID_QUOTA_TEMPLATE_ID';
  end if;
  for v_job in select * from public.claim_free_quota_emails(p_sender, p_limit)
  loop
    update public.free_quota_email_deliveries
    set template_id = case when attempts = 1 then v_configured else template_id end
    where id = (v_job->>'id')::uuid
      and lease_token = (v_job->>'lease_token')::uuid and status = 'sending'
    returning template_id into v_template;
    return next v_job || jsonb_build_object('template_id', v_template);
  end loop;
end;
$$;
revoke all on function public.claim_free_quota_emails_v2(text,text,integer) from public, anon, authenticated;
grant execute on function public.claim_free_quota_emails_v2(text,text,integer) to service_role;

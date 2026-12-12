create table public.free_quota_email_deliveries(
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  quota_limit integer not null check(quota_limit>0),used_count integer not null,
  status text not null default 'pending' check(status in ('pending','sending','sent','failed','cancelled')),
  attempts integer not null default 0,recipient text,display_name text,store_name text,sender text,promote_pro boolean,
  lease_token uuid,lease_until timestamptz,first_attempt_at timestamptz,next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),sent_at timestamptz,
  unique(store_id,quota_limit)
);
alter table public.free_quota_email_deliveries enable row level security;
revoke all on public.free_quota_email_deliveries from public,anon,authenticated;
create index free_quota_email_pending_idx on public.free_quota_email_deliveries(next_attempt_at,created_at)
  where status in ('pending','sending');

create function public.free_quota_email_context(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_store record;v_limit integer;v_used integer;v_marketing boolean;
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
  select coalesce(
    (select marketing_enabled from public.notification_preferences where user_id=v_store.owner_id and app='seller'),
    (select marketing_enabled from public.notification_preferences where user_id=v_store.owner_id and app='main'),false
  ) into v_marketing;
  return jsonb_build_object('store_id',p_store_id,'user_id',v_store.owner_id,'recipient',v_store.email,
    'display_name',left(coalesce(v_store.raw_user_meta_data->>'full_name',''),100),'store_name',left(v_store.name,120),
    'quota_limit',v_limit,'used_count',v_used,'promote_pro',v_marketing);
end;
$$;

create function public.queue_free_quota_email(p_store_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_context jsonb;v_changed integer;
begin
  v_context:=public.free_quota_email_context(p_store_id);
  if v_context is null then
    update public.free_quota_email_deliveries set status='cancelled',recipient=null,display_name=null,store_name=null,sender=null,promote_pro=null
      where store_id=p_store_id and status='pending';
    return false;
  end if;
  insert into public.free_quota_email_deliveries(store_id,user_id,quota_limit,used_count)
    values(p_store_id,(v_context->>'user_id')::uuid,(v_context->>'quota_limit')::integer,(v_context->>'used_count')::integer)
    on conflict(store_id,quota_limit) do update set status='pending',used_count=excluded.used_count,next_attempt_at=now()
      where free_quota_email_deliveries.status='cancelled' and free_quota_email_deliveries.attempts=0;
  get diagnostics v_changed=row_count;
  return v_changed>0;
end;
$$;

create function public.queue_free_quota_email_after_product()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_store uuid;v_queued boolean;
begin
  v_store:=case when tg_op='DELETE' then old.store_id else new.store_id end;
  v_queued:=public.queue_free_quota_email(v_store);
  if tg_op='UPDATE' and old.store_id is distinct from new.store_id then perform public.queue_free_quota_email(old.store_id); end if;
  if v_queued and to_regprocedure('public.dispatch_free_quota_emails()') is not null then perform public.dispatch_free_quota_emails(); end if;
  return null;
exception when others then
  raise warning 'Quota email deferred; the scheduled scan will retry.';
  return null;
end;
$$;
create trigger queue_free_quota_email_after_product after insert or delete or update of is_visible,store_id on public.products
  for each row execute function public.queue_free_quota_email_after_product();

create function public.enqueue_free_quota_email_candidates()
returns integer language plpgsql security definer set search_path='' as $$
declare v_store record;v_count integer:=0;
begin
  for v_store in
    select s.id from public.stores s
    cross join lateral (select public.free_quota_email_context(s.id) as data) context
    where s.status::text='active' and context.data is not null and not exists(
      select 1 from public.free_quota_email_deliveries d where d.store_id=s.id
        and d.quota_limit=(context.data->>'quota_limit')::integer and (d.status<>'cancelled' or d.attempts>0)
    ) order by s.id limit 500
  loop
    if public.queue_free_quota_email(v_store.id) then v_count:=v_count+1; end if;
  end loop;
  return v_count;
end;
$$;

create function public.claim_free_quota_emails(p_sender text,p_limit integer default 5)
returns setof jsonb language plpgsql security definer set search_path='' as $$
declare v_job public.free_quota_email_deliveries;v_context jsonb;
begin
  if nullif(trim(p_sender),'') is null then return; end if;
  for v_job in select * from public.free_quota_email_deliveries
    where status in ('pending','sending') and next_attempt_at<=now() and (lease_until is null or lease_until<=now())
    order by created_at,id for update skip locked limit greatest(1,least(5,coalesce(p_limit,5)))
  loop
    v_context:=public.free_quota_email_context(v_job.store_id);
    if v_context is null or (v_context->>'quota_limit')::integer<>v_job.quota_limit
      or (v_job.recipient is not null and v_job.recipient<>v_context->>'recipient')
      or (v_job.promote_pro is true and (v_context->>'promote_pro')::boolean is false) then
      update public.free_quota_email_deliveries set status='cancelled',recipient=null,display_name=null,store_name=null,sender=null,promote_pro=null,lease_token=null,lease_until=null where id=v_job.id;
      continue;
    end if;
    if v_job.attempts>=8 or v_job.first_attempt_at<now()-interval '23 hours' then
      update public.free_quota_email_deliveries set status='failed',recipient=null,display_name=null,store_name=null,sender=null,promote_pro=null,lease_token=null,lease_until=null where id=v_job.id;
      continue;
    end if;
    update public.free_quota_email_deliveries set status='sending',attempts=attempts+1,
      used_count=case when attempts=0 then (v_context->>'used_count')::integer else used_count end,
      recipient=coalesce(recipient,v_context->>'recipient'),display_name=coalesce(display_name,v_context->>'display_name'),
      store_name=coalesce(store_name,v_context->>'store_name'),sender=coalesce(sender,p_sender),
      promote_pro=coalesce(promote_pro,(v_context->>'promote_pro')::boolean),
      first_attempt_at=coalesce(first_attempt_at,now()),lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes'
      where id=v_job.id returning * into v_job;
    return next jsonb_build_object('id',v_job.id,'store_id',v_job.store_id,'recipient',v_job.recipient,
      'display_name',v_job.display_name,'store_name',v_job.store_name,'sender',v_job.sender,'promote_pro',v_job.promote_pro,
      'quota_limit',v_job.quota_limit,'used_count',v_job.used_count,'lease_token',v_job.lease_token);
  end loop;
end;
$$;

create function public.record_free_quota_email(p_id uuid,p_lease_token uuid,p_result text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_result is null or p_result not in ('sent','retry','failed') then raise exception 'Invalid result'; end if;
  update public.free_quota_email_deliveries set status=case when p_result='retry' then 'pending' else p_result end,
    sent_at=case when p_result='sent' then now() else null end,lease_token=null,lease_until=null,
    next_attempt_at=now()+least(180,5*power(2,greatest(attempts-1,0)))::double precision*interval '1 minute',
    recipient=case when p_result='retry' then recipient else null end,display_name=case when p_result='retry' then display_name else null end,
    store_name=case when p_result='retry' then store_name else null end,sender=case when p_result='retry' then sender else null end,
    promote_pro=case when p_result='retry' then promote_pro else null end
    where id=p_id and lease_token=p_lease_token and status='sending';
end;
$$;

revoke all on function public.free_quota_email_context(uuid),public.queue_free_quota_email(uuid),public.queue_free_quota_email_after_product(),
  public.enqueue_free_quota_email_candidates(),public.claim_free_quota_emails(text,integer),public.record_free_quota_email(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.enqueue_free_quota_email_candidates(),public.claim_free_quota_emails(text,integer),public.record_free_quota_email(uuid,uuid,text) to service_role;

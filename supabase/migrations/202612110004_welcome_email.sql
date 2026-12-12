begin;
create table public.welcome_email_deliveries (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'pending' check(status in ('pending','sending','sent','failed')),
  attempts integer not null default 0,
  recipient text,
  display_name text,
  sender text,
  lease_token uuid,
  lease_until timestamptz,
  first_attempt_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.welcome_email_deliveries enable row level security;
revoke all on public.welcome_email_deliveries from public,anon,authenticated;

create function public.claim_welcome_email(p_user_id uuid,p_sender text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_job public.welcome_email_deliveries; v_email text; v_name text;
begin
  if nullif(trim(p_sender),'') is null then return null; end if;
  select email,coalesce(raw_user_meta_data->>'full_name','') into v_email,v_name
    from auth.users where id=p_user_id and email_confirmed_at is not null
    and created_at>now()-interval '7 days' and deleted_at is null
    and (banned_until is null or banned_until<now())
    and not exists(select 1 from public.account_deletion_requests where user_id=p_user_id);
  if not found then return null; end if;
  insert into public.welcome_email_deliveries(user_id) values(p_user_id) on conflict do nothing;
  select * into v_job from public.welcome_email_deliveries where user_id=p_user_id for update;
  if v_job.status in ('sent','failed') or v_job.next_attempt_at>now() or v_job.lease_until>now() then return null; end if;
  if v_job.attempts>=5 or v_job.first_attempt_at<now()-interval '23 hours' then
    update public.welcome_email_deliveries set status='failed',recipient=null,display_name=null,sender=null,lease_token=null,lease_until=null where user_id=p_user_id;
    return null;
  end if;
  update public.welcome_email_deliveries set status='sending',attempts=attempts+1,
    recipient=coalesce(recipient,v_email),display_name=coalesce(display_name,left(v_name,100)),sender=coalesce(sender,p_sender),
    first_attempt_at=coalesce(first_attempt_at,now()),lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes'
    where user_id=p_user_id returning * into v_job;
  return jsonb_build_object('user_id',v_job.user_id,'recipient',v_job.recipient,'display_name',v_job.display_name,'sender',v_job.sender,'lease_token',v_job.lease_token);
end;
$$;
create function public.record_welcome_email(p_user_id uuid,p_lease_token uuid,p_result text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_result not in ('sent','retry','failed') then raise exception 'Invalid result'; end if;
  update public.welcome_email_deliveries set status=case when p_result='retry' then 'pending' else p_result end,
    sent_at=case when p_result='sent' then now() else null end,
    next_attempt_at=now()+interval '5 minutes',lease_token=null,lease_until=null,
    recipient=case when p_result='retry' then recipient else null end,
    display_name=case when p_result='retry' then display_name else null end,
    sender=case when p_result='retry' then sender else null end
    where user_id=p_user_id and lease_token=p_lease_token and status='sending';
end;
$$;
revoke all on function public.claim_welcome_email(uuid,text) from public,anon,authenticated;
revoke all on function public.record_welcome_email(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_welcome_email(uuid,text) to service_role;
grant execute on function public.record_welcome_email(uuid,uuid,text) to service_role;
commit;

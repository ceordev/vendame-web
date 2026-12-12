-- Provision the internal dispatcher credential in Vault without exporting it.
do $$ begin
  if not exists(select 1 from vault.secrets where name='free_quota_email_dispatch_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'free_quota_email_dispatch_secret','Internal authentication for free-quota email delivery');
  end if;
end $$;

create function public.free_quota_email_runtime_config()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('dispatch_secret',(select decrypted_secret from vault.decrypted_secrets where name='free_quota_email_dispatch_secret' limit 1));
$$;
revoke all on function public.free_quota_email_runtime_config() from public,anon,authenticated;
grant execute on function public.free_quota_email_runtime_config() to service_role;

create function public.dispatch_free_quota_emails()
returns void language plpgsql security definer set search_path='' as $$
declare v_url text;v_secret text;
begin
  if not exists(select 1 from public.free_quota_email_deliveries where status in ('pending','sending') and next_attempt_at<=now() and (lease_until is null or lease_until<=now())) then return; end if;
  select regexp_replace(decrypted_secret,'/functions/v1/[^/?]+/?$','/functions/v1/free-quota-email') into v_url
    from vault.decrypted_secrets where name='push_dispatch_url' limit 1;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='free_quota_email_dispatch_secret' limit 1;
  if v_url is null or v_url !~ '^https://[^/]+/functions/v1/free-quota-email$' or v_secret is null then return; end if;
  perform net.http_post(url:=v_url,body:='{}'::jsonb,headers:=jsonb_build_object('Content-Type','application/json','x-quota-secret',v_secret),timeout_milliseconds:=60000);
exception when others then raise warning 'Quota email dispatch deferred; queued deliveries will be retried.';
end;
$$;
revoke all on function public.dispatch_free_quota_emails() from public,anon,authenticated;
grant execute on function public.dispatch_free_quota_emails() to service_role;

select cron.schedule('vendame-free-quota-email-retry','*/5 * * * *','select public.dispatch_free_quota_emails();');
select cron.schedule('vendame-free-quota-email-scan','17 * * * *','select public.enqueue_free_quota_email_candidates(); select public.dispatch_free_quota_emails();');

-- Server-side brute-force lockout after 5 consecutive failed password attempts (15 min cooldown).
-- Stores only SHA-256 hashes of normalized emails; table is locked down via RLS.

create table if not exists public.auth_login_attempts (
  email_hash text primary key,
  failed_count smallint not null default 0,
  first_failed_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.auth_login_attempts enable row level security;

revoke all on table public.auth_login_attempts from public, anon, authenticated;

create or replace function public.check_login_lockout(p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_norm text := lower(trim(coalesce(p_email, '')));
  v_hash text;
  v_row public.auth_login_attempts%rowtype;
  v_retry integer;
begin
  if char_length(v_norm) < 3 then
    return jsonb_build_object('locked', false, 'remaining_attempts', 5, 'retry_after_seconds', 0);
  end if;

  v_hash := encode(sha256(convert_to(v_norm, 'utf8')), 'hex');
  select * into v_row from public.auth_login_attempts where email_hash = v_hash;

  if not found then
    return jsonb_build_object('locked', false, 'remaining_attempts', 5, 'retry_after_seconds', 0);
  end if;

  if v_row.locked_until is not null and v_row.locked_until > now() then
    v_retry := greatest(1, ceil(extract(epoch from (v_row.locked_until - now())))::integer);
    return jsonb_build_object('locked', true, 'remaining_attempts', 0, 'retry_after_seconds', v_retry);
  end if;

  if (v_row.locked_until is not null and v_row.locked_until <= now())
     or v_row.first_failed_at < now() - interval '15 minutes' then
    delete from public.auth_login_attempts where email_hash = v_hash;
    return jsonb_build_object('locked', false, 'remaining_attempts', 5, 'retry_after_seconds', 0);
  end if;

  return jsonb_build_object(
    'locked', false,
    'remaining_attempts', greatest(0, 5 - v_row.failed_count),
    'retry_after_seconds', 0
  );
end;
$$;

create or replace function public.record_login_failure(p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_norm text := lower(trim(coalesce(p_email, '')));
  v_hash text;
  v_row public.auth_login_attempts%rowtype;
  v_next_count smallint;
  v_locked_until timestamptz;
  v_retry integer := 0;
begin
  if char_length(v_norm) < 3 then
    return jsonb_build_object('locked', false, 'remaining_attempts', 5, 'retry_after_seconds', 0);
  end if;

  v_hash := encode(sha256(convert_to(v_norm, 'utf8')), 'hex');

  insert into public.auth_login_attempts(email_hash, failed_count, first_failed_at, locked_until, updated_at)
  values (v_hash, 1, now(), null, now())
  on conflict (email_hash) do update set
    failed_count = case
      when (public.auth_login_attempts.locked_until is not null and public.auth_login_attempts.locked_until <= now())
        or public.auth_login_attempts.first_failed_at < now() - interval '15 minutes'
      then 1
      else least(5, public.auth_login_attempts.failed_count + 1)
    end,
    first_failed_at = case
      when (public.auth_login_attempts.locked_until is not null and public.auth_login_attempts.locked_until <= now())
        or public.auth_login_attempts.first_failed_at < now() - interval '15 minutes'
      then now()
      else public.auth_login_attempts.first_failed_at
    end,
    locked_until = case
      when public.auth_login_attempts.locked_until is not null and public.auth_login_attempts.locked_until > now()
      then public.auth_login_attempts.locked_until
      when (
        case
          when (public.auth_login_attempts.locked_until is not null and public.auth_login_attempts.locked_until <= now())
            or public.auth_login_attempts.first_failed_at < now() - interval '15 minutes'
          then 1
          else public.auth_login_attempts.failed_count + 1
        end
      ) >= 5
      then now() + interval '15 minutes'
      else null
    end,
    updated_at = now()
  returning * into v_row;

  v_next_count := v_row.failed_count;
  v_locked_until := v_row.locked_until;

  if v_locked_until is not null and v_locked_until > now() then
    v_retry := greatest(1, ceil(extract(epoch from (v_locked_until - now())))::integer);
    return jsonb_build_object('locked', true, 'remaining_attempts', 0, 'retry_after_seconds', v_retry);
  end if;

  return jsonb_build_object(
    'locked', false,
    'remaining_attempts', greatest(0, 5 - v_next_count),
    'retry_after_seconds', 0
  );
end;
$$;

create or replace function public.clear_login_failures()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
begin
  if char_length(v_email) < 3 then
    return;
  end if;
  delete from public.auth_login_attempts
  where email_hash = encode(sha256(convert_to(v_email, 'utf8')), 'hex');
end;
$$;

revoke all on function public.check_login_lockout(text) from public;
revoke all on function public.record_login_failure(text) from public;
revoke all on function public.clear_login_failures() from public, anon;

grant execute on function public.check_login_lockout(text) to anon, authenticated;
grant execute on function public.record_login_failure(text) to anon, authenticated;
grant execute on function public.clear_login_failures() to authenticated;

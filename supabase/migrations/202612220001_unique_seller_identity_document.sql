-- Enforce 1 active/pending seller account per normalized CI and per normalized NIT
-- scoped by country_code, while freeing rejected or deleted accounts.

-- 1) Differentiate the single duplicate QA test row (ceor.dev@gmail.com) so unique index can be created cleanly.
update public.identity_verifications
set document_number = '7174986-QA2',
    ci_document_number = '7174986-QA2'
where id = '5db9d6e2-f4c9-4b0e-a57f-dc8276e7d66b'
  and ci_document_number = '7174986';

-- 2) Add country + normalized document columns on identity_verifications.
alter table public.identity_verifications
  add column if not exists document_country_code text not null default 'BO',
  add column if not exists ci_document_normalized text,
  add column if not exists nit_document_normalized text;

-- Backfill existing rows
update public.identity_verifications iv
set
  document_country_code = upper(coalesce(
    nullif(trim((select s.country_code from public.stores s where s.owner_id = iv.profile_id limit 1)), ''),
    nullif(trim((select u.raw_user_meta_data->>'country_code' from auth.users u where u.id = iv.profile_id)), ''),
    'BO'
  )),
  ci_document_normalized = nullif(
    regexp_replace(
      upper(coalesce(
        iv.ci_document_number,
        case when iv.verification_type = 'ci' then iv.document_number end,
        ''
      )),
      '[^0-9A-Z]',
      '',
      'g'
    ),
    ''
  ),
  nit_document_normalized = nullif(
    regexp_replace(
      upper(coalesce(
        iv.nit_document_number,
        case when iv.verification_type = 'nit' then iv.document_number end,
        ''
      )),
      '[^0-9A-Z]',
      '',
      'g'
    ),
    ''
  );

-- 3) Trigger function to keep normalized fields in sync and return clear user-facing errors.
create or replace function public.enforce_unique_identity_document()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_country text;
  v_ci text;
  v_nit text;
begin
  select upper(coalesce(
    nullif(trim((select s.country_code from public.stores s where s.owner_id = new.profile_id limit 1)), ''),
    nullif(trim((select u.raw_user_meta_data->>'country_code' from auth.users u where u.id = new.profile_id)), ''),
    nullif(trim(new.document_country_code), ''),
    'BO'
  )) into v_country;

  v_ci := nullif(
    regexp_replace(
      upper(coalesce(
        new.ci_document_number,
        case when new.verification_type = 'ci' then new.document_number end,
        ''
      )),
      '[^0-9A-Z]',
      '',
      'g'
    ),
    ''
  );

  v_nit := nullif(
    regexp_replace(
      upper(coalesce(
        new.nit_document_number,
        case when new.verification_type = 'nit' then new.document_number end,
        ''
      )),
      '[^0-9A-Z]',
      '',
      'g'
    ),
    ''
  );

  new.document_country_code := coalesce(v_country, 'BO');
  new.ci_document_normalized := v_ci;
  new.nit_document_normalized := v_nit;

  if new.status in ('pending'::public.verification_status, 'verified'::public.verification_status) then
    if v_ci is not null and exists (
      select 1
      from public.identity_verifications iv
      join public.profiles p on p.id = iv.profile_id
      where iv.profile_id <> new.profile_id
        and p.deleted_at is null
        and iv.status in ('pending'::public.verification_status, 'verified'::public.verification_status)
        and iv.document_country_code = new.document_country_code
        and iv.ci_document_normalized = v_ci
    ) then
      raise exception using
        errcode = '23505',
        message = 'Este documento de identidad ya está registrado en otra tienda. Si necesitas ayuda o recuperar tu acceso, contáctanos por Soporte.';
    end if;

    if v_nit is not null and exists (
      select 1
      from public.identity_verifications iv
      join public.profiles p on p.id = iv.profile_id
      where iv.profile_id <> new.profile_id
        and p.deleted_at is null
        and iv.status in ('pending'::public.verification_status, 'verified'::public.verification_status)
        and iv.document_country_code = new.document_country_code
        and iv.nit_document_normalized = v_nit
    ) then
      raise exception using
        errcode = '23505',
        message = 'Este NIT ya está registrado en otra tienda. Si necesitas ayuda o recuperar tu acceso, contáctanos por Soporte.';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_enforce_unique_identity_document on public.identity_verifications;
create trigger trg_enforce_unique_identity_document
  before insert or update of document_number, ci_document_number, nit_document_number, verification_type, status, document_country_code
  on public.identity_verifications
  for each row
  execute function public.enforce_unique_identity_document();

-- 4) Partial unique indexes to guarantee atomicity under concurrent requests.
drop index if exists public.identity_verifications_unique_ci_idx;
create unique index identity_verifications_unique_ci_idx
  on public.identity_verifications (document_country_code, ci_document_normalized)
  where status in ('pending'::public.verification_status, 'verified'::public.verification_status)
    and ci_document_normalized is not null;

drop index if exists public.identity_verifications_unique_nit_idx;
create unique index identity_verifications_unique_nit_idx
  on public.identity_verifications (document_country_code, nit_document_normalized)
  where status in ('pending'::public.verification_status, 'verified'::public.verification_status)
    and nit_document_normalized is not null;

-- 5) Also validate NIT uniqueness early in request_seller_status_change (before admin review).
create or replace function public.request_seller_status_change(
  p_requested_seller_type text,
  p_owner_name text,
  p_payment_recipient_name text default null::text,
  p_store_name text default null::text,
  p_document_number text default null::text,
  p_document_path text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_profile_id uuid := auth.uid();
  v_store public.stores%rowtype;
  v_request_id uuid;
  v_requested_type text := lower(trim(coalesce(p_requested_seller_type, '')));
  v_owner_name text := trim(coalesce(p_owner_name, ''));
  v_recipient_name text := trim(coalesce(p_payment_recipient_name, ''));
  v_nit_normalized text;
  v_country text;
begin
  if v_profile_id is null then raise exception 'Authentication required'; end if;
  if char_length(v_owner_name) < 3 or char_length(v_owner_name) > 120 then
    raise exception 'Owner name must contain between 3 and 120 characters';
  end if;
  if v_requested_type not in ('store', 'entrepreneur', 'casual') then
    raise exception 'Unsupported seller type';
  end if;

  select * into v_store from public.stores
  where owner_id = v_profile_id for update;
  if not found then raise exception 'Store not found'; end if;
  if v_store.seller_type = v_requested_type then
    raise exception 'The requested seller type is already active';
  end if;
  if exists (
    select 1 from public.seller_status_change_requests
    where store_id = v_store.id and status = 'pending'
  ) then
    raise exception 'A seller status change is already pending';
  end if;

  update public.profiles set full_name = v_owner_name where id = v_profile_id;

  if v_store.seller_type in ('entrepreneur', 'casual')
     and v_requested_type in ('entrepreneur', 'casual') then
    update public.stores set seller_type = v_requested_type where id = v_store.id;
    insert into public.seller_status_change_requests (
      profile_id, store_id, current_seller_type, requested_seller_type,
      owner_name, status, review_notes, reviewed_at
    ) values (
      v_profile_id, v_store.id, v_store.seller_type, v_requested_type,
      v_owner_name, 'approved',
      'Cambio automático entre vendedor casual y emprendedor', now()
    ) returning id into v_request_id;
    return jsonb_build_object('request_id', v_request_id, 'status', 'approved', 'applied', true);
  end if;

  if v_requested_type <> 'store' then
    raise exception 'Contact support to change a registered store to a personal seller';
  end if;
  if char_length(v_recipient_name) < 3 or char_length(v_recipient_name) > 160 then
    raise exception 'Legal payment recipient name is required';
  end if;
  if char_length(trim(coalesce(p_store_name, ''))) < 3
     or char_length(trim(p_store_name)) > 80 then
    raise exception 'Store name must contain between 3 and 80 characters';
  end if;
  v_nit_normalized := regexp_replace(upper(coalesce(p_document_number, '')), '[^0-9A-Z]', '', 'g');
  if char_length(v_nit_normalized) < 5 then
    raise exception 'Invalid NIT';
  end if;
  if nullif(trim(p_document_path), '') is null
     or p_document_path !~ (
       '^identity/' || v_profile_id::text ||
       '/[0-9a-f-]{36}_front\.(jpg|png|webp)$'
     ) then
    raise exception 'A valid NIT document image is required';
  end if;

  v_country := upper(coalesce(nullif(trim(v_store.country_code), ''), 'BO'));

  if exists (
    select 1
    from public.identity_verifications iv
    join public.profiles p on p.id = iv.profile_id
    where iv.profile_id <> v_profile_id
      and p.deleted_at is null
      and iv.status in ('pending'::public.verification_status, 'verified'::public.verification_status)
      and iv.document_country_code = v_country
      and iv.nit_document_normalized = v_nit_normalized
  ) or exists (
    select 1
    from public.seller_status_change_requests req
    join public.stores st on st.id = req.store_id
    where req.profile_id <> v_profile_id
      and req.status = 'pending'
      and req.requested_seller_type = 'store'
      and upper(coalesce(nullif(trim(st.country_code), ''), 'BO')) = v_country
      and regexp_replace(upper(coalesce(req.document_number, '')), '[^0-9A-Z]', '', 'g') = v_nit_normalized
  ) then
    raise exception using
      errcode = '23505',
      message = 'Este NIT ya está registrado en otra tienda. Si necesitas ayuda o recuperar tu acceso, contáctanos por Soporte.';
  end if;

  insert into public.seller_status_change_requests (
    profile_id, store_id, current_seller_type, requested_seller_type,
    owner_name, requested_store_name, requested_verification_type,
    requested_payment_recipient_name, document_number, document_path
  ) values (
    v_profile_id, v_store.id, v_store.seller_type, 'store', v_owner_name,
    trim(p_store_name), 'nit', v_recipient_name,
    upper(trim(p_document_number)), trim(p_document_path)
  ) returning id into v_request_id;

  return jsonb_build_object('request_id', v_request_id, 'status', 'pending', 'applied', false);
end;
$function$;

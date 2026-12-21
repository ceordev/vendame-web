-- 1) Show verified legal entity (razón social) as legal_byline for verified NIT stores
--    when their commercial store name differs from the razón social, while allowing them
--    to use the razón social directly as the store name (no duplicate byline).
-- 2) Fix review_seller_status_change to properly set uses_nit, payment_recipient_name,
--    payment_recipient_verified, and nit_* columns on approval.
-- 3) Fix UTF-8 accent in request_seller_status_change auto-approval note.

create or replace function public.get_public_store_identities(p_store_ids uuid[])
returns table(store_id uuid, public_display_name text, legal_byline text)
language sql
stable security definer
set search_path to ''
as $function$
  with identities as (
    select
      s.id,
      nullif(trim(s.name), '') as store_name,
      s.seller_type,
      coalesce(
        nullif(trim(v.ci_holder_name), ''),
        case when v.verification_type = 'ci' then nullif(trim(v.document_holder_name), '') end,
        nullif(trim(p.full_name), ''),
        'Vendedor'
      ) as natural_legal_name,
      coalesce(
        nullif(trim(v.nit_legal_name), ''),
        case when v.verification_type = 'nit' then nullif(trim(v.document_holder_name), '') end,
        nullif(trim(s.payment_recipient_name), '')
      ) as company_legal_name,
      (s.seller_type = 'store' and v.status = 'verified' and s.uses_nit) as verified_store,
      exists (
        select 1
        from public.seller_subscriptions sub
        join public.subscription_plans plan on plan.id = sub.plan_id and plan.active
        where sub.store_id = s.id
          and sub.status = 'active'
          and sub.starts_at <= now()
          and sub.ends_at + interval '10 days' > now()
      ) as active_pro
    from public.stores s
    join public.profiles p on p.id = s.owner_id
    left join lateral (
      select iv.*
      from public.identity_verifications iv
      where iv.profile_id = s.owner_id and iv.status = 'verified'
      order by iv.verified_at desc nulls last
      limit 1
    ) v on true
    where s.id = any(p_store_ids)
      and cardinality(p_store_ids) <= 100
      and (
        s.status = 'active'
        or s.owner_id = auth.uid()
        or exists (
          select 1 from public.orders o
          where o.store_id = s.id and o.buyer_id = auth.uid()
        )
      )
  )
  select
    id as store_id,
    case
      when verified_store then coalesce(store_name, company_legal_name, natural_legal_name)
      when seller_type = 'entrepreneur' and active_pro and store_name is not null then store_name
      else natural_legal_name
    end as public_display_name,
    case
      when verified_store
        and company_legal_name is not null
        and lower(coalesce(store_name, company_legal_name)) <> lower(company_legal_name)
      then company_legal_name
      when seller_type = 'entrepreneur' and active_pro
        and store_name is not null
        and lower(store_name) <> lower(natural_legal_name)
      then natural_legal_name
      else null
    end as legal_byline
  from identities;
$function$;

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
  if char_length(regexp_replace(coalesce(p_document_number, ''), '[^0-9A-Za-z]', '', 'g')) < 5 then
    raise exception 'Invalid NIT';
  end if;
  if nullif(trim(p_document_path), '') is null
     or p_document_path !~ (
       '^identity/' || v_profile_id::text ||
       '/[0-9a-f-]{36}_front\.(jpg|png|webp)$'
     ) then
    raise exception 'A valid NIT document image is required';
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

create or replace function public.review_seller_status_change(
  p_request_id uuid,
  p_approve boolean,
  p_notes text
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_request public.seller_status_change_requests%rowtype;
begin
  perform public.admin_require();
  if char_length(trim(coalesce(p_notes, ''))) < 5 then
    raise exception 'Review notes must contain at least 5 characters';
  end if;
  select * into v_request from public.seller_status_change_requests
  where id = p_request_id for update;
  if not found then raise exception 'Request not found'; end if;
  if v_request.status <> 'pending' then raise exception 'Request already reviewed'; end if;

  if p_approve and v_request.requested_seller_type = 'store' then
    update public.identity_verifications
    set verification_type = 'nit'::public.verification_type,
        document_number = v_request.document_number,
        document_holder_name = v_request.requested_payment_recipient_name,
        doc_front_url = v_request.document_path,
        nit_document_number = v_request.document_number,
        nit_legal_name = v_request.requested_payment_recipient_name,
        nit_document_path = v_request.document_path,
        document_storage_provider = 'cloudflare_r2',
        status = 'verified'::public.verification_status,
        verified_at = now(),
        rejection_reason = null
    where profile_id = v_request.profile_id;

    update public.stores
    set seller_type = 'store',
        uses_nit = true,
        name = v_request.requested_store_name,
        payment_recipient_name = v_request.requested_payment_recipient_name,
        payment_recipient_verified = true
    where id = v_request.store_id;

    update public.payout_methods
    set account_holder = v_request.requested_payment_recipient_name
    where store_id = v_request.store_id;
  end if;

  update public.seller_status_change_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      review_notes = trim(p_notes),
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  where id = p_request_id;

  insert into public.admin_audit_log(actor_id, action, entity_id, details)
  values (
    auth.uid(),
    case when p_approve then 'seller_status_change_approved'
         else 'seller_status_change_rejected' end,
    p_request_id,
    jsonb_build_object('notes', trim(p_notes), 'store_id', v_request.store_id)
  );
end;
$function$;

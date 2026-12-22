-- Authenticated pre-check RPC so SellerOnboarding can reject duplicate CI/NIT
-- immediately on the Identity step before advancing to confirmation/upload.

create or replace function public.check_identity_document_available(
  p_country_code text,
  p_ci_number text default null::text,
  p_nit_number text default null::text
)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_country text := upper(coalesce(nullif(trim(p_country_code), ''), 'BO'));
  v_ci text := nullif(regexp_replace(upper(coalesce(p_ci_number, '')), '[^0-9A-Z]', '', 'g'), '');
  v_nit text := nullif(regexp_replace(upper(coalesce(p_nit_number, '')), '[^0-9A-Z]', '', 'g'), '');
  v_ci_taken boolean := false;
  v_nit_taken boolean := false;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.';
  end if;

  if v_ci is not null then
    select exists (
      select 1
      from public.identity_verifications iv
      join public.profiles p on p.id = iv.profile_id
      where iv.profile_id <> v_uid
        and p.deleted_at is null
        and iv.status in ('pending'::public.verification_status, 'verified'::public.verification_status)
        and iv.document_country_code = v_country
        and iv.ci_document_normalized = v_ci
    ) into v_ci_taken;
  end if;

  if v_nit is not null then
    select (
      exists (
        select 1
        from public.identity_verifications iv
        join public.profiles p on p.id = iv.profile_id
        where iv.profile_id <> v_uid
          and p.deleted_at is null
          and iv.status in ('pending'::public.verification_status, 'verified'::public.verification_status)
          and iv.document_country_code = v_country
          and iv.nit_document_normalized = v_nit
      )
      or exists (
        select 1
        from public.seller_status_change_requests req
        join public.stores st on st.id = req.store_id
        where req.profile_id <> v_uid
          and req.status = 'pending'
          and req.requested_seller_type = 'store'
          and upper(coalesce(nullif(trim(st.country_code), ''), 'BO')) = v_country
          and regexp_replace(upper(coalesce(req.document_number, '')), '[^0-9A-Z]', '', 'g') = v_nit
      )
    ) into v_nit_taken;
  end if;

  return jsonb_build_object(
    'ci_taken', v_ci_taken,
    'nit_taken', v_nit_taken
  );
end;
$function$;

revoke all on function public.check_identity_document_available(text, text, text) from public;
grant execute on function public.check_identity_document_available(text, text, text) to authenticated, service_role;

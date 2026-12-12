begin;
alter table public.identity_verifications add column ci_document_back_path text;

-- The extra required argument selects this overload for the web. Existing
-- mobile builds keep their current RPC contract until they are updated.
create function public.onboard_seller(
  p_ci_back_document_path text,
  p_store_name text,p_store_description text,p_city text,p_category text,
  p_verification_type text,p_document_number text,p_document_path text,p_seller_type text,
  p_owner_name text,p_payment_recipient_name text,p_accepted_payment_methods text[],
  p_physical_address text default null,p_latitude double precision default null,p_longitude double precision default null,
  p_ci_document_number text default null,p_ci_document_path text default null,p_nit_legal_name text default null
)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();v_store uuid;v_back text:=trim(coalesce(p_ci_back_document_path,''));
begin
  if v_user is null then raise exception 'Inicia sesión.' using errcode='42501'; end if;
  -- The media service uses UUID_front filenames for identity uploads. The
  -- document side is recorded separately, independently of that filename.
  if v_back !~ ('^identity/'||v_user::text||'/[0-9a-f-]{36}_(front|back)\.(jpg|png|webp)$') then
    raise exception 'Adjunta una fotografía válida del reverso del CI.';
  end if;
  if v_back=trim(coalesce(p_ci_document_path,'')) or v_back=trim(coalesce(p_document_path,'')) then
    raise exception 'Adjunta archivos separados para el anverso y reverso del CI.';
  end if;
  v_store:=public.onboard_seller(p_store_name,p_store_description,p_city,p_category,p_verification_type,p_document_number,p_document_path,p_seller_type,
    p_owner_name,p_payment_recipient_name,p_accepted_payment_methods,p_physical_address,p_latitude,p_longitude,p_ci_document_number,p_ci_document_path,p_nit_legal_name);
  update public.identity_verifications set ci_document_back_path=v_back,doc_back_url=v_back
    where profile_id=v_user and ci_document_path=trim(p_ci_document_path) and status='pending';
  if not found then raise exception 'No se pudo registrar el reverso del CI.'; end if;
  return v_store;
end;
$$;
revoke all on function public.onboard_seller(text,text,text,text,text,text,text,text,text,text,text,text[],text,double precision,double precision,text,text,text) from public,anon;
grant execute on function public.onboard_seller(text,text,text,text,text,text,text,text,text,text,text,text[],text,double precision,double precision,text,text,text) to authenticated;
commit;

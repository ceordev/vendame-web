-- Allow store owners to reply to store_reviews and product_reviews via a secure RPC.

alter table public.store_reviews
  add column if not exists seller_reply text,
  add column if not exists seller_replied_at timestamptz;

alter table public.product_reviews
  add column if not exists seller_reply text,
  add column if not exists seller_replied_at timestamptz;

create or replace function public.reply_to_review(
  p_kind text,
  p_review_id uuid,
  p_reply text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_kind text := lower(trim(coalesce(p_kind, '')));
  v_reply text := trim(coalesce(p_reply, ''));
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para responder.';
  end if;
  if v_kind not in ('store', 'product') then
    raise exception 'Tipo de calificación inválido.';
  end if;
  if p_review_id is null then
    raise exception 'Calificación no encontrada.';
  end if;
  if char_length(v_reply) < 2 or char_length(v_reply) > 600 then
    raise exception 'La respuesta debe tener entre 2 y 600 caracteres.';
  end if;

  if v_kind = 'store' then
    update public.store_reviews r
    set seller_reply = v_reply,
        seller_replied_at = v_now
    from public.stores s
    where r.id = p_review_id
      and s.id = r.store_id
      and s.owner_id = v_uid;

    if not found then
      raise exception 'No tienes permiso para responder esta calificación.';
    end if;
  else
    update public.product_reviews r
    set seller_reply = v_reply,
        seller_replied_at = v_now
    from public.products p
    join public.stores s on s.id = p.store_id
    where r.id = p_review_id
      and p.id = r.product_id
      and s.owner_id = v_uid;

    if not found then
      raise exception 'No tienes permiso para responder esta calificación.';
    end if;
  end if;

  return jsonb_build_object(
    'id', p_review_id,
    'kind', v_kind,
    'seller_reply', v_reply,
    'seller_replied_at', v_now
  );
end;
$function$;

revoke all on function public.reply_to_review(text, uuid, text) from public;
grant execute on function public.reply_to_review(text, uuid, text) to authenticated, service_role;

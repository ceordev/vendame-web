-- Prevent blocking a chat peer while there is an active/pending order
-- between the buyer and the store in that conversation.
-- Purchase requests (before an order is created) do not restrict blocking.

create or replace function public.chat_has_pending_order(p_conversation_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_buyer_id uuid;
  v_store_id uuid;
begin
  perform public.chat_safety_peer(p_conversation_id);
  select c.buyer_id, c.store_id into v_buyer_id, v_store_id
  from public.conversations c
  where c.id = p_conversation_id;

  if v_buyer_id is null or v_store_id is null then
    return false;
  end if;

  return exists (
    select 1
    from public.orders o
    where o.buyer_id = v_buyer_id
      and o.store_id = v_store_id
      and o.status in ('pending_payment', 'payment_received', 'processing', 'shipped')
  );
end;
$$;

create or replace function public.set_chat_user_block(p_conversation_id uuid, p_blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_peer uuid := public.chat_safety_peer(p_conversation_id);
begin
  if p_blocked is null then
    raise exception 'Indica la acción.';
  end if;

  if p_blocked then
    if public.chat_has_pending_order(p_conversation_id) then
      raise exception 'No puedes bloquear a este usuario mientras exista un pedido pendiente.';
    end if;
    insert into public.user_blocks(blocker_id, blocked_id)
      values (auth.uid(), v_peer) on conflict do nothing;
  else
    delete from public.user_blocks where blocker_id = auth.uid() and blocked_id = v_peer;
  end if;
end;
$$;

revoke all on function public.chat_has_pending_order(uuid) from public, anon;
grant execute on function public.chat_has_pending_order(uuid) to authenticated;

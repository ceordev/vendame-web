begin;
set local lock_timeout = '5s';
create function public.prevent_self_conversation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.stores s where s.id=new.store_id and s.owner_id=new.buyer_id) then
    raise exception 'No puedes iniciar una conversación con tu propia tienda.' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger prevent_self_conversation before insert or update of buyer_id,store_id on public.conversations
for each row execute function public.prevent_self_conversation();
create function public.prevent_self_chat_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.conversations c join public.stores s on s.id=c.store_id
    where c.id=new.conversation_id and c.buyer_id=s.owner_id) then
    raise exception 'No puedes enviarte mensajes a tu propia tienda.' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger prevent_self_chat_message before insert or update of conversation_id on public.chat_messages
for each row execute function public.prevent_self_chat_message();
revoke all on function public.prevent_self_conversation() from public,anon,authenticated;
revoke all on function public.prevent_self_chat_message() from public,anon,authenticated;
commit;

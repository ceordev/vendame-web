begin;
set local lock_timeout = '5s';
create function public.get_my_chat_unread_counts()
returns jsonb language sql stable security definer set search_path = '' as $$
  with actor as (select auth.uid() as id), threads as materialized (
    select c.id, c.buyer_id = actor.id as as_buyer
    from public.conversations c join public.stores s on s.id = c.store_id
    cross join actor
    where c.buyer_id = actor.id or s.owner_id = actor.id
  )
  select jsonb_build_object(
    'total', count(*),
    'buyer', count(*) filter (where t.as_buyer),
    'seller', count(*) filter (where not t.as_buyer)
  )
  from threads t join public.chat_messages m on m.conversation_id = t.id
  cross join actor
  where not m.is_read and m.sender_id <> actor.id;
$$;
revoke all on function public.get_my_chat_unread_counts() from public, anon;
grant execute on function public.get_my_chat_unread_counts() to authenticated;
commit;

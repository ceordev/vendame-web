-- now() is constant within a transaction; UUIDs cannot order its event cards.
create or replace function public.stamp_order_chat_event_time()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.message_type = 'system_event' and (new.created_at is null or new.created_at = now()) then
    new.created_at := clock_timestamp();
  end if;
  return new;
end;
$$;
create trigger stamp_order_chat_event_time before insert on public.chat_messages
  for each row execute function public.stamp_order_chat_event_time();
revoke all on function public.stamp_order_chat_event_time() from public;

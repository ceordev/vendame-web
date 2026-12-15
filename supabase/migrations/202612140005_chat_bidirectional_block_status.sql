-- Expose bidirectional chat block status so a blocked user sees a clear
-- "Chat restringido" state instead of a failing message composer.

create or replace function public.get_chat_block_status(p_conversation_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_peer uuid := public.chat_safety_peer(p_conversation_id);
begin
  return jsonb_build_object(
    'blocked_by_me', exists(
      select 1 from public.user_blocks
      where blocker_id = auth.uid() and blocked_id = v_peer
    ),
    'blocked_by_peer', exists(
      select 1 from public.user_blocks
      where blocker_id = v_peer and blocked_id = auth.uid()
    )
  );
end;
$$;

revoke all on function public.get_chat_block_status(uuid) from public, anon;
grant execute on function public.get_chat_block_status(uuid) to authenticated;

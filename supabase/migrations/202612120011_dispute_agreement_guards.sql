-- Several pending/rejected offers may exist, but only one agreement can be accepted.
create unique index dispute_one_accepted_agreement on public.dispute_resolution_proposals(dispute_id) where status='accepted';

CREATE OR REPLACE FUNCTION public.propose_dispute_resolution_v2(p_dispute_id uuid, p_resolution_type text, p_amount numeric DEFAULT NULL::numeric, p_return_shipping_payer text DEFAULT NULL::text, p_replacement_requires_return boolean DEFAULT false, p_notes text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_context record;
  v_proposal uuid;
  v_amount numeric(12,2);
  v_requires_return boolean := p_resolution_type = 'replacement'
    and coalesce(p_replacement_requires_return, false);
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if p_resolution_type not in ('full_refund_no_return','partial_refund','return_full_refund','replacement','other') then
    raise exception 'Invalid resolution type';
  end if;
  if char_length(trim(coalesce(p_notes,''))) not between 5 and 1000 then
    raise exception 'Describe the proposed agreement';
  end if;
  if p_return_shipping_payer is not null and p_return_shipping_payer not in ('buyer','seller','shared','to_agree') then
    raise exception 'Invalid return shipping payer';
  end if;

  select dispute.order_id, dispute.status::text as dispute_status,
         order_row.buyer_id, order_row.store_id, order_row.total_amount,
         store.owner_id, conversation.id as conversation_id
  into v_context
  from public.disputes dispute
  join public.orders order_row on order_row.id=dispute.order_id
  join public.stores store on store.id=order_row.store_id
  left join lateral (
    select candidate.id from public.conversations candidate
    where candidate.buyer_id=order_row.buyer_id and candidate.store_id=order_row.store_id
    order by (candidate.order_id=order_row.id) desc,candidate.created_at desc limit 1
  ) conversation on true
  where dispute.id=p_dispute_id and (order_row.buyer_id=v_user or store.owner_id=v_user)
  for update of dispute;
  if not found then raise exception 'Dispute access denied'; end if;
  if v_context.dispute_status not in ('chat_resolution','escalated') then raise exception 'The dispute is no longer active'; end if;

  if exists(select 1 from public.dispute_resolution_proposals where dispute_id=p_dispute_id and status='accepted') then
    raise exception 'Ya existe un acuerdo aceptado. Completen sus pasos antes de proponer otra solución.';
  end if;

  if p_resolution_type in ('full_refund_no_return','return_full_refund') then
    v_amount:=v_context.total_amount;
  elsif p_resolution_type='partial_refund' then
    if p_amount is null or p_amount<=0 or p_amount>v_context.total_amount then raise exception 'Partial refund amount is invalid'; end if;
    v_amount:=round(p_amount,2);
  else
    v_amount:=case when p_amount is null then null else round(p_amount,2) end;
  end if;

  update public.dispute_resolution_proposals
  set status='withdrawn',responded_by=v_user,responded_at=now(),updated_at=now()
  where dispute_id=p_dispute_id and status='pending';

  insert into public.dispute_resolution_proposals(
    dispute_id,proposed_by,resolution_type,amount,return_shipping_payer,
    replacement_requires_return,notes
  ) values(
    p_dispute_id,v_user,p_resolution_type,v_amount,
    case when p_resolution_type='return_full_refund' or v_requires_return
      then coalesce(p_return_shipping_payer,'to_agree') else null end,
    v_requires_return,trim(p_notes)
  ) returning id into v_proposal;

  if v_context.conversation_id is not null then
    insert into public.chat_messages(
      conversation_id,sender_id,content,message_type,event_type,event_data,system_order_id,is_read
    ) values(
      v_context.conversation_id,v_user,'Se propuso una solucion al reclamo.',
      'system_event','dispute_resolution_proposed',
      jsonb_strip_nulls(jsonb_build_object(
        'order_id',v_context.order_id,'dispute_id',p_dispute_id,'proposal_id',v_proposal,
        'resolution_type',p_resolution_type,'amount',v_amount,'currency','BOB',
        'return_shipping_payer',case when p_resolution_type='return_full_refund' or v_requires_return
          then coalesce(p_return_shipping_payer,'to_agree') else null end,
        'replacement_requires_return',v_requires_return,'notes',trim(p_notes),'status','pending'
      )),null,false
    );
  end if;
  return v_proposal;
end;
$function$;

create or replace function public.emit_dispute_proposal_withdrawal()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_order public.orders; v_conversation uuid;
begin
  if new.status <> 'withdrawn' or new.status is not distinct from old.status then return new; end if;
  select o.* into strict v_order from public.orders o join public.disputes d on d.order_id=o.id where d.id=new.dispute_id;
  select id into v_conversation from public.conversations where buyer_id=v_order.buyer_id and store_id=v_order.store_id;
  if v_conversation is not null then
    insert into public.chat_messages(conversation_id,sender_id,content,message_type,event_type,event_data,is_read)
      values(v_conversation,coalesce(auth.uid(),new.proposed_by),'La propuesta anterior fue sustituida por una nueva propuesta.',
      'system_event','dispute_resolution_withdrawn',jsonb_build_object('order_id',v_order.id,'dispute_id',new.dispute_id,
      'proposal_id',new.id,'resolution_type',new.resolution_type,'status','withdrawn','notes',new.notes),false);
  end if;
  return new;
end;
$$;
create trigger emit_dispute_proposal_withdrawal after update of status on public.dispute_resolution_proposals
  for each row execute function public.emit_dispute_proposal_withdrawal();
revoke all on function public.emit_dispute_proposal_withdrawal() from public;

-- A completed return may update the order twice. Respect a negative stock
-- decision on both writes, including the older fulfillment RPC.
create or replace function public.apply_return_stock_decision()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.status::text='refunded' and exists(
    select 1 from public.disputes d join public.dispute_resolution_proposals p on p.dispute_id=d.id
    where d.order_id=new.id and p.status='accepted'
      and p.resolution_type in ('return_full_refund','full_refund_no_return') and p.restore_stock_on_completion is false
  ) then new.stock_released_at:=old.stock_released_at; end if;
  return new;
end;
$$;

create or replace function public.restore_order_variant_stock()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_dispute uuid;
begin
  if old.stock_released_at is not null or new.stock_released_at is null then return new; end if;
  select d.id into v_dispute from public.disputes d join public.dispute_resolution_proposals p on p.dispute_id=d.id
    where d.order_id=new.id and p.status='accepted' and p.progress_status='completed'
      and p.resolution_type in ('return_full_refund','full_refund_no_return');
  update public.product_variants v set stock=v.stock+item.quantity,updated_at=now()
  from (
    select i.variant_id,sum(i.quantity)::integer quantity from public.order_items i
    where i.order_id=new.id and i.variant_id is not null and (
      v_dispute is null or not exists(select 1 from public.dispute_items di where di.dispute_id=v_dispute)
      or exists(select 1 from public.dispute_items di where di.dispute_id=v_dispute and di.order_item_id=i.id)
    ) group by i.variant_id
  ) item where v.id=item.variant_id;
  return new;
end;
$$;

create or replace function public.restore_returned_base_product_stock()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_dispute uuid;
begin
  if old.stock_released_at is not null or new.stock_released_at is null then return new; end if;
  select d.id into v_dispute from public.disputes d join public.dispute_resolution_proposals p on p.dispute_id=d.id
    where d.order_id=new.id and p.status='accepted' and p.progress_status='completed'
      and p.resolution_type in ('return_full_refund','full_refund_no_return') and p.restore_stock_on_completion is true;
  if v_dispute is null then return new; end if;
  update public.products p set stock=p.stock+item.quantity,updated_at=now()
  from (
    select i.product_id,sum(i.quantity)::integer quantity from public.order_items i
    where i.order_id=new.id and i.variant_id is null and (
      not exists(select 1 from public.dispute_items di where di.dispute_id=v_dispute)
      or exists(select 1 from public.dispute_items di where di.dispute_id=v_dispute and di.order_item_id=i.id)
    ) group by i.product_id
  ) item where p.id=item.product_id;
  return new;
end;
$$;

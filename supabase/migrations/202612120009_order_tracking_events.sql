-- Order events are emitted in the transaction that changes the order.
create or replace function public.emit_order_fulfillment_chat_events()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_conversation uuid;
  v_sender uuid;
  v_type text;
  v_content text;
  v_data jsonb;
  v_shipment public.shipments;
  v_cancellation public.order_cancellations;
begin
  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then return new; end if;
  end if;
  -- A conversation keeps several orders over time; its current order_id is
  -- context, not the identity of every order whose history it contains.
  insert into public.conversations(buyer_id, store_id, order_id)
    values(new.buyer_id, new.store_id, new.id)
    on conflict (buyer_id, store_id) do nothing;
  select id into strict v_conversation from public.conversations
    where buyer_id = new.buyer_id and store_id = new.store_id;
  v_sender := coalesce(auth.uid(), new.buyer_id);
  v_data := jsonb_build_object('order_id', new.id, 'status', new.status,
    'currency', new.currency);

  case new.status::text
    when 'pending_payment' then v_type := 'order_created'; v_content := 'Pedido creado, pendiente de pago.';
    when 'payment_received' then v_type := 'order_payment_received'; v_content := 'El vendedor confirmó el pago. El pedido puede prepararse.';
    when 'processing' then v_type := 'order_processing'; v_content := 'La tienda está preparando el pedido.';
    when 'shipped' then
      v_type := 'order_shipped';
      select * into v_shipment from public.shipments where order_id = new.id;
      v_content := case
        when new.delivery_method = 'pickup' then 'El pedido está listo para el encuentro en persona.'
        when new.delivery_method = 'local_delivery' and new.local_delivery_mode = 'store_pickup' then 'El pedido está listo para recojo en tienda.'
        when new.delivery_method = 'local_delivery' then 'El pedido salió para entrega local.'
        else 'El pedido fue despachado por transporte nacional.' end;
      v_data := v_data || jsonb_strip_nulls(jsonb_build_object(
        'delivery_method', new.delivery_method, 'local_delivery_mode', new.local_delivery_mode,
        'delivery_notes', coalesce(v_shipment.delivery_notes, new.delivery_notes),
        'carrier', case when new.local_delivery_mode = 'store_pickup' then null else v_shipment.carrier end,
        'tracking_number', v_shipment.tracking_number, 'estimated_delivery', v_shipment.estimated_delivery_text));
    when 'delivered' then v_type := 'order_delivered'; v_content := 'Se registró la entrega. Falta la confirmación del comprador.';
    when 'completed' then
      v_type := 'order_completed'; v_content := 'El pedido fue finalizado.';
      -- Closing a partial refund or another agreement is not proof of receipt.
      if tg_op = 'UPDATE' and old.status::text in ('shipped', 'delivered') and not exists (
        select 1 from public.disputes d join public.dispute_resolution_proposals p on p.dispute_id = d.id
        where d.order_id = new.id and p.status = 'accepted' and p.progress_status = 'completed'
      ) then
        insert into public.chat_messages(conversation_id,sender_id,content,message_type,event_type,event_data,system_order_id,is_read)
        values(v_conversation,v_sender,'El comprador confirmó que recibió el pedido.','system_event','order_received',v_data,new.id,false)
        on conflict (conversation_id,system_order_id,event_type) where message_type='system_event' and system_order_id is not null do nothing;
      end if;
    when 'cancelled' then
      v_type := 'order_cancelled'; v_content := 'El pedido fue cancelado.';
      select * into v_cancellation from public.order_cancellations where order_id = new.id;
      v_data := v_data || jsonb_strip_nulls(jsonb_build_object('reason',v_cancellation.reason,
        'amount',v_cancellation.refund_amount,'refund_status',v_cancellation.status));
      if v_cancellation.status = 'pending_direct_refund' then
        v_content := 'Pedido cancelado. El vendedor debe devolver el dinero y el comprador confirmar su recepción.';
      end if;
    when 'refunded' then v_type := 'order_refunded'; v_content := 'Se completó el reembolso del pedido.';
    else return new;
  end case;
  insert into public.chat_messages(conversation_id,sender_id,content,message_type,event_type,event_data,system_order_id,is_read)
    values(v_conversation,v_sender,v_content,'system_event',v_type,v_data,new.id,false)
    on conflict (conversation_id,system_order_id,event_type) where message_type='system_event' and system_order_id is not null do nothing;
  return new;
end;
$$;
drop trigger if exists emit_order_fulfillment_chat_events_trigger on public.orders;
create trigger emit_order_fulfillment_chat_events_trigger after insert or update of status on public.orders
  for each row execute function public.emit_order_fulfillment_chat_events();

-- Corrections to a dispatched shipment must append a new snapshot.
create or replace function public.emit_shipment_tracking_chat_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_order public.orders; v_conversation uuid;
begin
  if row(new.carrier,new.tracking_number,new.estimated_delivery_text,new.delivery_notes,new.label_photo_url,new.package_photo_url)
    is not distinct from row(old.carrier,old.tracking_number,old.estimated_delivery_text,old.delivery_notes,old.label_photo_url,old.package_photo_url) then return new; end if;
  select * into strict v_order from public.orders where id=new.order_id;
  if v_order.status::text <> 'shipped' then return new; end if;
  if v_order.local_delivery_mode='store_pickup' and
    row(new.tracking_number,new.estimated_delivery_text,new.delivery_notes,new.label_photo_url,new.package_photo_url)
      is not distinct from row(old.tracking_number,old.estimated_delivery_text,old.delivery_notes,old.label_photo_url,old.package_photo_url) then return new; end if;
  select id into v_conversation from public.conversations where buyer_id=v_order.buyer_id and store_id=v_order.store_id;
  if v_conversation is not null then
    insert into public.chat_messages(conversation_id,sender_id,content,message_type,event_type,event_data,is_read)
      values(v_conversation,coalesce(auth.uid(),v_order.buyer_id),'La tienda actualizó los datos de seguimiento.',
        'system_event','shipment_updated',jsonb_strip_nulls(jsonb_build_object('order_id',v_order.id,
        'delivery_method',v_order.delivery_method,'local_delivery_mode',v_order.local_delivery_mode,
        'carrier',case when v_order.local_delivery_mode='store_pickup' then null else new.carrier end,
        'tracking_number',new.tracking_number,'estimated_delivery',new.estimated_delivery_text,'delivery_notes',new.delivery_notes)),false);
  end if;
  return new;
end;
$$;
create trigger emit_shipment_tracking_chat_event after update on public.shipments
  for each row execute function public.emit_shipment_tracking_chat_event();

-- Receipt/dispatch RPCs must respect the same active-dispute gate as the UI.
create or replace function public.guard_order_tracking_transition()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status and new.status::text in ('shipped','delivered','completed')
    and exists(select 1 from public.disputes where order_id=new.id and status::text in ('chat_resolution','escalated')) then
    raise exception 'Resuelvan el reclamo antes de continuar con la entrega o finalizar el pedido.';
  end if;
  return new;
end;
$$;
create trigger guard_order_tracking_transition before update of status on public.orders
  for each row execute function public.guard_order_tracking_transition();

-- Authenticated clients can send messages, but cannot impersonate server events.
alter policy chat_messages_sender_insert on public.chat_messages with check (
  sender_id = auth.uid() and coalesce(message_type,'text') <> 'system_event'
  and event_type is null and coalesce(event_data,'{}'::jsonb) = '{}'::jsonb and system_order_id is null
  and conversation_id in (select c.id from public.conversations c where c.buyer_id=auth.uid()
    or c.store_id in (select s.id from public.stores s where s.owner_id=auth.uid()))
);
create index chat_messages_order_event_data_idx on public.chat_messages ((event_data->>'order_id'),created_at desc,id desc)
  where message_type='system_event';
revoke all on function public.emit_order_fulfillment_chat_events() from public;
revoke all on function public.emit_shipment_tracking_chat_event() from public;
revoke all on function public.guard_order_tracking_transition() from public;

-- Keep each claim snapshot; opening a later claim must not rewrite an old card.
CREATE OR REPLACE FUNCTION public.open_order_dispute(p_order_id uuid, p_reason text, p_order_item_ids uuid[] DEFAULT '{}'::uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_order record;
  v_dispute uuid;
  v_conversation uuid;
  v_requested_count integer;
  v_valid_count integer;
  v_items jsonb := '[]'::jsonb;
  v_scope text;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if char_length(trim(coalesce(p_reason,''))) < 5 then
    raise exception 'Describe the problem';
  end if;

  select order_row.id, order_row.buyer_id, order_row.store_id, order_row.status::text as order_status, store.owner_id
  into v_order
  from public.orders order_row
  join public.stores store on store.id = order_row.store_id
  where order_row.id = p_order_id
    and (order_row.buyer_id = v_user or store.owner_id = v_user)
  for update of order_row;
  if not found then raise exception 'Order access denied'; end if;

  if v_order.order_status not in ('payment_received','processing','shipped','delivered') then
    raise exception 'El estado del pedido no permite abrir un reclamo.';
  end if;
  if exists(select 1 from public.disputes where order_id=p_order_id and status in ('chat_resolution','escalated')) then
    raise exception 'El pedido ya tiene un reclamo abierto.';
  end if;

  v_requested_count := cardinality(coalesce(p_order_item_ids, '{}'::uuid[]));
  if v_requested_count > 0 then
    select count(distinct item.id) into v_valid_count
    from public.order_items item
    where item.order_id = p_order_id
      and item.id = any(p_order_item_ids);
    if v_valid_count <> v_requested_count then
      raise exception 'One or more selected products do not belong to the order';
    end if;
  end if;

  insert into public.disputes(order_id, opened_by, reason, status)
  values(p_order_id, v_user, trim(p_reason), 'chat_resolution')
  on conflict(order_id) do update
  set opened_by = excluded.opened_by,
      reason = excluded.reason,
      status = 'chat_resolution',
      mediator_id = null,
      resolution_notes = null,
      resolved_at = null,
      updated_at = now()
  returning id into v_dispute;

  delete from public.dispute_items where dispute_id = v_dispute;
  if v_requested_count > 0 then
    insert into public.dispute_items(dispute_id, order_item_id)
    select v_dispute, item.id
    from public.order_items item
    where item.order_id = p_order_id
      and item.id = any(p_order_item_ids);

    select coalesce(jsonb_agg(
      jsonb_strip_nulls(jsonb_build_object(
        'order_item_id', item.id,
        'product_id', item.product_id,
        'title', product.title,
        'variant_name', item.variant_name_snapshot,
        'color', item.variant_color_snapshot,
        'quantity', item.quantity
      )) order by product.title
    ), '[]'::jsonb)
    into v_items
    from public.order_items item
    join public.products product on product.id = item.product_id
    where item.order_id = p_order_id
      and item.id = any(p_order_item_ids);
    v_scope := 'selected_items';
  else
    v_scope := 'whole_order';
  end if;

  select id into v_conversation
  from public.conversations
  where order_id = p_order_id
  order by created_at desc
  limit 1;
  if v_conversation is null then
    select id into v_conversation
    from public.conversations
    where buyer_id = v_order.buyer_id and store_id = v_order.store_id
    order by created_at desc
    limit 1;
    if v_conversation is not null then
      update public.conversations
      set order_id = p_order_id
      where id = v_conversation;
    end if;
  end if;

  if v_conversation is not null then
    insert into public.chat_messages(
      conversation_id, sender_id, content, message_type,
      event_type, event_data, system_order_id, is_read
    ) values (
      v_conversation, v_user, 'Se abrio un reclamo sobre el pedido.',
      'system_event', 'dispute_opened',
      jsonb_build_object(
        'order_id', p_order_id,
        'dispute_id', v_dispute,
        'scope', v_scope,
        'reason', trim(p_reason),
        'items', v_items
      ),
      null, false
    );
  end if;
  return v_dispute;
end;
$function$

-- Executable snapshot of the deployed dispute RPC contract; no user records or credentials.
CREATE OR REPLACE FUNCTION public.advance_dispute_resolution(p_proposal_id uuid, p_action text, p_reference text DEFAULT NULL::text, p_details text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_context record;
  v_next text;
  v_content text;
begin
  if v_user is null then raise exception 'Authentication required'; end if;

  select proposal.*, dispute.order_id, dispute.status::text as dispute_status,
         order_row.buyer_id, order_row.store_id, store.owner_id as seller_id,
         conversation.id as conversation_id
  into v_context
  from public.dispute_resolution_proposals proposal
  join public.disputes dispute on dispute.id = proposal.dispute_id
  join public.orders order_row on order_row.id = dispute.order_id
  join public.stores store on store.id = order_row.store_id
  left join lateral (
    select candidate.id
    from public.conversations candidate
    where candidate.buyer_id = order_row.buyer_id
      and candidate.store_id = order_row.store_id
    order by (candidate.order_id = order_row.id) desc, candidate.created_at desc
    limit 1
  ) conversation on true
  where proposal.id = p_proposal_id
    and (order_row.buyer_id = v_user or store.owner_id = v_user)
  for update of proposal;

  if not found then raise exception 'Proposal access denied'; end if;
  if v_context.status <> 'accepted' then
    raise exception 'The agreement has not been accepted';
  end if;
  if v_context.dispute_status not in ('chat_resolution', 'escalated') then
    raise exception 'The dispute is no longer active';
  end if;

  if p_action = 'register_return' then
    if v_context.resolution_type <> 'return_full_refund'
       or v_user <> v_context.buyer_id
       or v_context.progress_status <> 'agreement_accepted' then
      raise exception 'Return cannot be registered at this stage';
    end if;
    if char_length(trim(coalesce(p_reference, ''))) < 3 then
      raise exception 'Return tracking is required';
    end if;
    v_next := 'return_shipped';
    v_content := 'El comprador registro la devolucion del producto.';
    update public.dispute_resolution_proposals
    set progress_status = v_next,
        return_tracking = trim(p_reference),
        return_carrier = nullif(trim(coalesce(p_details, '')), ''),
        progress_updated_at = now(), updated_at = now()
    where id = p_proposal_id;

  elsif p_action = 'confirm_return_received' then
    if v_context.resolution_type <> 'return_full_refund'
       or v_user <> v_context.seller_id
       or v_context.progress_status <> 'return_shipped' then
      raise exception 'Return receipt cannot be confirmed at this stage';
    end if;
    v_next := 'return_received';
    v_content := 'El vendedor confirmo que recibio el producto devuelto.';
    update public.dispute_resolution_proposals
    set progress_status = v_next, progress_updated_at = now(), updated_at = now()
    where id = p_proposal_id;

  elsif p_action = 'mark_refund_sent' then
    if v_user <> v_context.seller_id
       or v_context.resolution_type not in (
         'return_full_refund', 'full_refund_no_return', 'partial_refund'
       ) then
      raise exception 'Refund cannot be registered by this user';
    end if;
    if (v_context.resolution_type = 'return_full_refund'
        and v_context.progress_status <> 'return_received')
       or (v_context.resolution_type <> 'return_full_refund'
        and v_context.progress_status <> 'agreement_accepted') then
      raise exception 'Refund cannot be registered at this stage';
    end if;
    if char_length(trim(coalesce(p_reference, ''))) < 3 then
      raise exception 'Refund reference is required';
    end if;
    v_next := 'refund_sent';
    v_content := 'El vendedor registro el reembolso realizado.';
    update public.dispute_resolution_proposals
    set progress_status = v_next,
        refund_reference = trim(p_reference),
        progress_updated_at = now(), updated_at = now()
    where id = p_proposal_id;

  elsif p_action = 'confirm_refund_received' then
    if v_user <> v_context.buyer_id
       or v_context.progress_status <> 'refund_sent' then
      raise exception 'Refund receipt cannot be confirmed at this stage';
    end if;
    v_next := 'completed';
    v_content := 'El comprador confirmo que recibio el reembolso.';
    update public.dispute_resolution_proposals
    set progress_status = v_next, progress_updated_at = now(), updated_at = now()
    where id = p_proposal_id;
    update public.disputes
    set status = 'closed', resolved_at = now(),
        resolution_notes = 'Acuerdo entre comprador y vendedor completado.',
        updated_at = now()
    where id = v_context.dispute_id;
    if v_context.resolution_type = 'return_full_refund' then
      update public.orders
      set status = 'refunded',
          stock_released_at = coalesce(stock_released_at, now()),
          updated_at = now()
      where id = v_context.order_id;
    end if;
  else
    raise exception 'Invalid resolution action';
  end if;

  if v_context.conversation_id is not null then
    insert into public.chat_messages(
      conversation_id, sender_id, content, message_type, event_type,
      event_data, system_order_id, is_read
    ) values (
      v_context.conversation_id, v_user, v_content,
      'system_event', 'dispute_resolution_progress',
      jsonb_strip_nulls(jsonb_build_object(
        'order_id', v_context.order_id,
        'dispute_id', v_context.dispute_id,
        'proposal_id', p_proposal_id,
        'progress_status', v_next,
        'reference', nullif(trim(coalesce(p_reference, '')), ''),
        'details', nullif(trim(coalesce(p_details, '')), '')
      )),
      null, false
    );
  end if;
  return v_next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.advance_non_refund_dispute_resolution(p_proposal_id uuid, p_action text, p_reference text DEFAULT NULL::text, p_details text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_context record;
  v_next text;
  v_content text;
  v_item record;
begin
  if v_user is null then raise exception 'Authentication required'; end if;

  select proposal.*, dispute.order_id, dispute.status::text as dispute_status,
         order_row.buyer_id, order_row.store_id, store.owner_id as seller_id,
         conversation.id as conversation_id
  into v_context
  from public.dispute_resolution_proposals proposal
  join public.disputes dispute on dispute.id = proposal.dispute_id
  join public.orders order_row on order_row.id = dispute.order_id
  join public.stores store on store.id = order_row.store_id
  left join lateral (
    select candidate.id
    from public.conversations candidate
    where candidate.buyer_id = order_row.buyer_id
      and candidate.store_id = order_row.store_id
    order by (candidate.order_id = order_row.id) desc, candidate.created_at desc
    limit 1
  ) conversation on true
  where proposal.id = p_proposal_id
    and (order_row.buyer_id = v_user or store.owner_id = v_user)
  for update of proposal;

  if not found then raise exception 'Proposal access denied'; end if;
  if v_context.status <> 'accepted'
     or v_context.dispute_status not in ('chat_resolution', 'escalated') then
    raise exception 'The agreement is not active';
  end if;

  if p_action = 'register_replacement' then
    if v_context.resolution_type <> 'replacement'
       or v_user <> v_context.seller_id
       or v_context.progress_status <> 'agreement_accepted' then
      raise exception 'Replacement cannot be registered at this stage';
    end if;
    if char_length(trim(coalesce(p_reference, ''))) < 3 then
      raise exception 'Replacement tracking is required';
    end if;

    for v_item in
      select item.id, item.product_id, item.variant_id, item.quantity
      from public.order_items item
      where item.order_id = v_context.order_id
        and (
          not exists (
            select 1 from public.dispute_items selected
            where selected.dispute_id = v_context.dispute_id
          )
          or exists (
            select 1 from public.dispute_items selected
            where selected.dispute_id = v_context.dispute_id
              and selected.order_item_id = item.id
          )
        )
    loop
      if v_item.variant_id is null then
        update public.products
        set stock = stock - v_item.quantity, updated_at = now()
        where id = v_item.product_id and stock >= v_item.quantity;
      else
        update public.product_variants
        set stock = stock - v_item.quantity, updated_at = now()
        where id = v_item.variant_id and stock >= v_item.quantity;
      end if;
      if not found then raise exception 'Insufficient stock for replacement'; end if;
    end loop;

    v_next := 'replacement_shipped';
    v_content := 'El vendedor registro el envio del reemplazo.';
    update public.dispute_resolution_proposals
    set progress_status = v_next,
        replacement_tracking = trim(p_reference),
        replacement_carrier = nullif(trim(coalesce(p_details, '')), ''),
        replacement_stock_deducted = true,
        progress_updated_at = now(), updated_at = now()
    where id = p_proposal_id;

  elsif p_action = 'confirm_replacement_received' then
    if v_context.resolution_type <> 'replacement'
       or v_user <> v_context.buyer_id
       or v_context.progress_status <> 'replacement_shipped' then
      raise exception 'Replacement receipt cannot be confirmed at this stage';
    end if;
    v_next := 'completed';
    v_content := 'El comprador confirmo que recibio el reemplazo.';
    update public.dispute_resolution_proposals
    set progress_status = v_next, progress_updated_at = now(), updated_at = now()
    where id = p_proposal_id;

  elsif p_action = 'report_other_fulfilled' then
    if v_context.resolution_type <> 'other'
       or v_context.progress_status <> 'agreement_accepted' then
      raise exception 'Agreement fulfillment cannot be reported at this stage';
    end if;
    v_next := 'fulfillment_reported';
    v_content := 'Una de las partes registro el cumplimiento del acuerdo.';
    update public.dispute_resolution_proposals
    set progress_status = v_next, fulfilled_by = v_user,
        progress_updated_at = now(), updated_at = now()
    where id = p_proposal_id;

  elsif p_action = 'confirm_other_completed' then
    if v_context.resolution_type <> 'other'
       or v_context.progress_status <> 'fulfillment_reported'
       or v_context.fulfilled_by = v_user then
      raise exception 'The other party must confirm this agreement';
    end if;
    v_next := 'completed';
    v_content := 'La otra parte confirmo el cumplimiento del acuerdo.';
    update public.dispute_resolution_proposals
    set progress_status = v_next, progress_updated_at = now(), updated_at = now()
    where id = p_proposal_id;
  else
    raise exception 'Invalid resolution action';
  end if;

  if v_context.conversation_id is not null then
    insert into public.chat_messages(
      conversation_id, sender_id, content, message_type, event_type,
      event_data, system_order_id, is_read
    ) values (
      v_context.conversation_id, v_user, v_content,
      'system_event', 'dispute_resolution_progress',
      jsonb_strip_nulls(jsonb_build_object(
        'order_id', v_context.order_id,
        'dispute_id', v_context.dispute_id,
        'proposal_id', p_proposal_id,
        'progress_status', v_next,
        'reference', nullif(trim(coalesce(p_reference, '')), ''),
        'details', nullif(trim(coalesce(p_details, '')), '')
      )),
      null, false
    );
  end if;
  return v_next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.capture_chat_event_currency()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_currency text;
begin
  if new.message_type <> 'system_event' then return new; end if;
  select o.currency into v_currency from public.orders o
    where o.id = coalesce(new.system_order_id, nullif(new.event_data->>'order_id', '')::uuid);
  if v_currency is not null then
    new.event_data := coalesce(new.event_data, '{}'::jsonb) || jsonb_build_object('currency', v_currency);
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_dispute_return_received_v2(p_proposal_id uuid, p_restore_stock boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_user uuid:=auth.uid(); v_context record; v_item record;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select proposal.*,dispute.order_id,dispute.status::text as dispute_status,
         order_row.buyer_id,store.owner_id as seller_id,conversation.id as conversation_id
  into v_context
  from public.dispute_resolution_proposals proposal
  join public.disputes dispute on dispute.id=proposal.dispute_id
  join public.orders order_row on order_row.id=dispute.order_id
  join public.stores store on store.id=order_row.store_id
  left join lateral (
    select id from public.conversations candidate
    where candidate.buyer_id=order_row.buyer_id and candidate.store_id=order_row.store_id
    order by (candidate.order_id=order_row.id) desc,candidate.created_at desc limit 1
  ) conversation on true
  where proposal.id=p_proposal_id and store.owner_id=v_user for update of proposal;
  if not found then raise exception 'Proposal access denied'; end if;
  if v_context.status<>'accepted' or v_context.progress_status<>'return_shipped'
     or v_context.dispute_status not in ('chat_resolution','escalated')
     or not (v_context.resolution_type='return_full_refund'
       or (v_context.resolution_type='replacement' and v_context.replacement_requires_return)) then
    raise exception 'Return receipt cannot be confirmed at this stage';
  end if;

  if v_context.resolution_type='replacement' and p_restore_stock then
    for v_item in
      select item.* from public.order_items item where item.order_id=v_context.order_id
        and (not exists(select 1 from public.dispute_items selected where selected.dispute_id=v_context.dispute_id)
          or exists(select 1 from public.dispute_items selected where selected.dispute_id=v_context.dispute_id and selected.order_item_id=item.id))
    loop
      if v_item.variant_id is null then
        update public.products set stock=stock+v_item.quantity,updated_at=now() where id=v_item.product_id;
      else
        update public.product_variants set stock=stock+v_item.quantity,updated_at=now() where id=v_item.variant_id;
      end if;
    end loop;
  end if;

  update public.dispute_resolution_proposals
  set progress_status='return_received',restore_stock_on_completion=p_restore_stock,
      returned_stock_restored=(resolution_type='replacement' and p_restore_stock),
      progress_updated_at=now(),updated_at=now()
  where id=p_proposal_id;
  if v_context.conversation_id is not null then
    insert into public.chat_messages(conversation_id,sender_id,content,message_type,event_type,event_data,system_order_id,is_read)
    values(v_context.conversation_id,v_user,'El vendedor confirmo que recibio el producto devuelto.',
      'system_event','dispute_resolution_progress',jsonb_build_object(
        'order_id',v_context.order_id,'dispute_id',v_context.dispute_id,'proposal_id',p_proposal_id,
        'progress_status','return_received'
      ),null,false);
  end if;
  return 'return_received';
end;
$function$;

CREATE OR REPLACE FUNCTION public.finalize_completed_dispute_resolution()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_order record;
begin
  if new.progress_status<>'completed' or old.progress_status='completed' then return new; end if;
  select order_row.id,order_row.store_id,order_row.status::text as status into v_order
  from public.disputes dispute join public.orders order_row on order_row.id=dispute.order_id
  where dispute.id=new.dispute_id for update of order_row;
  update public.disputes set status='closed',resolved_at=now(),
    resolution_notes='Acuerdo entre comprador y vendedor completado.',updated_at=now()
  where id=new.dispute_id;
  if new.resolution_type in ('return_full_refund','full_refund_no_return') then
    update public.orders set status='refunded',
      stock_released_at=case when new.restore_stock_on_completion is true then coalesce(stock_released_at,now()) else stock_released_at end,
      updated_at=now() where id=v_order.id;
  else
    update public.orders set status='completed',escrow_released_at=coalesce(escrow_released_at,now()),updated_at=now()
    where id=v_order.id;
    if v_order.status<>'completed' then update public.stores set total_sales=total_sales+1,updated_at=now() where id=v_order.store_id; end if;
  end if;
  return new;
end;
$function$;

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

CREATE OR REPLACE FUNCTION public.register_dispute_refund(p_proposal_id uuid, p_reference text, p_restore_stock boolean DEFAULT NULL::boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_user uuid:=auth.uid(); v_context record;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select proposal.*,dispute.order_id,dispute.status::text as dispute_status,
         order_row.buyer_id,store.owner_id as seller_id,conversation.id as conversation_id
  into v_context
  from public.dispute_resolution_proposals proposal
  join public.disputes dispute on dispute.id=proposal.dispute_id
  join public.orders order_row on order_row.id=dispute.order_id
  join public.stores store on store.id=order_row.store_id
  left join lateral (
    select id from public.conversations candidate where candidate.buyer_id=order_row.buyer_id and candidate.store_id=order_row.store_id
    order by (candidate.order_id=order_row.id) desc,candidate.created_at desc limit 1
  ) conversation on true
  where proposal.id=p_proposal_id and store.owner_id=v_user for update of proposal;
  if not found then raise exception 'Proposal access denied'; end if;
  if v_context.status<>'accepted' or v_context.resolution_type not in ('return_full_refund','full_refund_no_return','partial_refund')
     or v_context.dispute_status not in ('chat_resolution','escalated')
     or (v_context.resolution_type='return_full_refund' and v_context.progress_status<>'return_received')
     or (v_context.resolution_type<>'return_full_refund' and v_context.progress_status<>'agreement_accepted') then
    raise exception 'Refund cannot be registered at this stage';
  end if;
  if char_length(trim(coalesce(p_reference,'')))<3 then raise exception 'Refund reference is required'; end if;
  if v_context.resolution_type='full_refund_no_return' and p_restore_stock is null then
    raise exception 'Choose whether recovered units should be restored to stock';
  end if;
  update public.dispute_resolution_proposals
  set progress_status='refund_sent',refund_reference=trim(p_reference),
      restore_stock_on_completion=case when resolution_type='full_refund_no_return' then p_restore_stock else restore_stock_on_completion end,
      progress_updated_at=now(),updated_at=now() where id=p_proposal_id;
  if v_context.conversation_id is not null then
    insert into public.chat_messages(conversation_id,sender_id,content,message_type,event_type,event_data,system_order_id,is_read)
    values(v_context.conversation_id,v_user,'El vendedor registro el reembolso realizado.',
      'system_event','dispute_resolution_progress',jsonb_build_object(
        'order_id',v_context.order_id,'dispute_id',v_context.dispute_id,'proposal_id',p_proposal_id,
        'progress_status','refund_sent','reference',trim(p_reference)
      ),null,false);
  end if;
  return 'refund_sent';
end;
$function$;

CREATE OR REPLACE FUNCTION public.register_dispute_replacement_v2(p_proposal_id uuid, p_reference text, p_details text DEFAULT NULL::text, p_allow_unregistered_stock boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid:=auth.uid(); v_context record; v_item record;
  v_stock integer; v_missing integer; v_unregistered_total integer:=0;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select proposal.*,dispute.order_id,dispute.status::text as dispute_status,
         order_row.buyer_id,store.owner_id as seller_id,conversation.id as conversation_id
  into v_context
  from public.dispute_resolution_proposals proposal
  join public.disputes dispute on dispute.id=proposal.dispute_id
  join public.orders order_row on order_row.id=dispute.order_id
  join public.stores store on store.id=order_row.store_id
  left join lateral (
    select candidate.id from public.conversations candidate
    where candidate.buyer_id=order_row.buyer_id and candidate.store_id=order_row.store_id
    order by (candidate.order_id=order_row.id) desc,candidate.created_at desc limit 1
  ) conversation on true
  where proposal.id=p_proposal_id and store.owner_id=v_user for update of proposal;
  if not found then raise exception 'Proposal access denied'; end if;
  if v_context.status<>'accepted' or v_context.resolution_type<>'replacement'
     or v_context.dispute_status not in ('chat_resolution','escalated')
     or (v_context.replacement_requires_return and v_context.progress_status<>'return_received')
     or (not v_context.replacement_requires_return and v_context.progress_status<>'agreement_accepted') then
    raise exception 'Replacement cannot be registered at this stage';
  end if;
  if char_length(trim(coalesce(p_reference,'')))<3 then raise exception 'Replacement tracking is required'; end if;

  for v_item in
    select item.* from public.order_items item where item.order_id=v_context.order_id
      and (not exists(select 1 from public.dispute_items selected where selected.dispute_id=v_context.dispute_id)
        or exists(select 1 from public.dispute_items selected where selected.dispute_id=v_context.dispute_id and selected.order_item_id=item.id))
  loop
    if v_item.variant_id is null then
      select stock into v_stock from public.products where id=v_item.product_id for update;
    else
      select stock into v_stock from public.product_variants where id=v_item.variant_id for update;
    end if;
    v_missing:=greatest(v_item.quantity-v_stock,0);
    if v_missing>0 and not p_allow_unregistered_stock then
      raise exception 'Faltan % unidad(es) en inventario. Confirma que las tienes fisicamente para continuar.',v_missing;
    end if;
    if v_missing>0 then
      if v_item.variant_id is null then
        update public.products set stock=stock+v_missing,updated_at=now() where id=v_item.product_id;
      else
        update public.product_variants set stock=stock+v_missing,updated_at=now() where id=v_item.variant_id;
      end if;
      insert into public.inventory_stock_movements(
        proposal_id,order_id,product_id,variant_id,movement_type,quantity,
        stock_before,stock_after,created_by,notes
      ) values(
        p_proposal_id,v_context.order_id,v_item.product_id,v_item.variant_id,
        'unregistered_replacement_entry',v_missing,v_stock,v_stock+v_missing,v_user,
        'Unidad fisica aun no registrada, incorporada para despacho de reemplazo'
      );
      v_unregistered_total:=v_unregistered_total+v_missing;
      v_stock:=v_stock+v_missing;
    end if;
    if v_item.variant_id is null then
      update public.products set stock=stock-v_item.quantity,updated_at=now() where id=v_item.product_id;
    else
      update public.product_variants set stock=stock-v_item.quantity,updated_at=now() where id=v_item.variant_id;
    end if;
    insert into public.inventory_stock_movements(
      proposal_id,order_id,product_id,variant_id,movement_type,quantity,
      stock_before,stock_after,created_by,notes
    ) values(
      p_proposal_id,v_context.order_id,v_item.product_id,v_item.variant_id,
      'replacement_dispatch',v_item.quantity,v_stock,v_stock-v_item.quantity,v_user,
      'Salida de inventario por envio de reemplazo'
    );
  end loop;

  update public.dispute_resolution_proposals
  set progress_status='replacement_shipped',replacement_tracking=trim(p_reference),
      replacement_carrier=nullif(trim(coalesce(p_details,'')),''),replacement_stock_deducted=true,
      replacement_unregistered_units=v_unregistered_total,
      progress_updated_at=now(),updated_at=now() where id=p_proposal_id;
  if v_context.conversation_id is not null then
    insert into public.chat_messages(conversation_id,sender_id,content,message_type,event_type,event_data,system_order_id,is_read)
    values(v_context.conversation_id,v_user,'El vendedor registro el envio del reemplazo.',
      'system_event','dispute_resolution_progress',jsonb_strip_nulls(jsonb_build_object(
        'order_id',v_context.order_id,'dispute_id',v_context.dispute_id,'proposal_id',p_proposal_id,
        'progress_status','replacement_shipped','reference',trim(p_reference),
        'details',nullif(trim(coalesce(p_details,'')),'')
      )),null,false);
  end if;
  return 'replacement_shipped';
end;
$function$;

CREATE OR REPLACE FUNCTION public.register_dispute_return(p_proposal_id uuid, p_reference text, p_details text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_user uuid:=auth.uid(); v_context record;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select proposal.*,dispute.order_id,dispute.status::text as dispute_status,
         order_row.buyer_id,store.owner_id as seller_id,conversation.id as conversation_id
  into v_context
  from public.dispute_resolution_proposals proposal
  join public.disputes dispute on dispute.id=proposal.dispute_id
  join public.orders order_row on order_row.id=dispute.order_id
  join public.stores store on store.id=order_row.store_id
  left join lateral (
    select id from public.conversations candidate
    where candidate.buyer_id=order_row.buyer_id and candidate.store_id=order_row.store_id
    order by (candidate.order_id=order_row.id) desc,candidate.created_at desc limit 1
  ) conversation on true
  where proposal.id=p_proposal_id and order_row.buyer_id=v_user for update of proposal;
  if not found then raise exception 'Proposal access denied'; end if;
  if v_context.status<>'accepted' or v_context.progress_status<>'agreement_accepted'
     or v_context.dispute_status not in ('chat_resolution','escalated')
     or not (v_context.resolution_type='return_full_refund'
       or (v_context.resolution_type='replacement' and v_context.replacement_requires_return)) then
    raise exception 'Return cannot be registered at this stage';
  end if;
  if char_length(trim(coalesce(p_reference,'')))<3 then raise exception 'Return tracking is required'; end if;
  update public.dispute_resolution_proposals
  set progress_status='return_shipped',return_tracking=trim(p_reference),
      return_carrier=nullif(trim(coalesce(p_details,'')),''),progress_updated_at=now(),updated_at=now()
  where id=p_proposal_id;
  if v_context.conversation_id is not null then
    insert into public.chat_messages(conversation_id,sender_id,content,message_type,event_type,event_data,system_order_id,is_read)
    values(v_context.conversation_id,v_user,'El comprador registro la devolucion del producto.',
      'system_event','dispute_resolution_progress',jsonb_strip_nulls(jsonb_build_object(
        'order_id',v_context.order_id,'dispute_id',v_context.dispute_id,'proposal_id',p_proposal_id,
        'progress_status','return_shipped','reference',trim(p_reference),
        'details',nullif(trim(coalesce(p_details,'')),'')
      )),null,false);
  end if;
  return 'return_shipped';
end;
$function$;

CREATE OR REPLACE FUNCTION public.require_return_stock_decision()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if new.resolution_type = 'return_full_refund'
     and new.progress_status = 'return_received'
     and old.progress_status is distinct from 'return_received'
     and new.restore_stock_on_completion is null then
    raise exception 'Choose whether returned units should be restored to stock';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.respond_dispute_resolution(p_proposal_id uuid, p_accept boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_context record;
  v_status text := case when p_accept then 'accepted' else 'rejected' end;
begin
  if v_user is null then raise exception 'Authentication required'; end if;

  select proposal.id, proposal.dispute_id, proposal.proposed_by,
         proposal.status as proposal_status, proposal.resolution_type,
         proposal.amount, proposal.currency, proposal.return_shipping_payer,
         proposal.notes, dispute.order_id, dispute.status::text as dispute_status,
         order_row.buyer_id, store.owner_id,
         conversation.id as conversation_id
  into v_context
  from public.dispute_resolution_proposals proposal
  join public.disputes dispute on dispute.id = proposal.dispute_id
  join public.orders order_row on order_row.id = dispute.order_id
  join public.stores store on store.id = order_row.store_id
  left join lateral (
    select candidate.id
    from public.conversations candidate
    where candidate.buyer_id = order_row.buyer_id
      and candidate.store_id = order_row.store_id
    order by (candidate.order_id = order_row.id) desc, candidate.created_at desc
    limit 1
  ) conversation on true
  where proposal.id = p_proposal_id
    and (order_row.buyer_id = v_user or store.owner_id = v_user)
  for update of proposal;

  if not found then raise exception 'Proposal access denied'; end if;
  if v_context.proposed_by = v_user then
    raise exception 'The other party must answer this proposal';
  end if;
  if v_context.proposal_status <> 'pending' then
    raise exception 'This proposal has already been answered';
  end if;
  if v_context.dispute_status not in ('chat_resolution', 'escalated') then
    raise exception 'The dispute is no longer active';
  end if;

  update public.dispute_resolution_proposals
  set status = v_status, responded_by = v_user,
      responded_at = now(), updated_at = now()
  where id = p_proposal_id;

  if v_context.conversation_id is not null then
    insert into public.chat_messages(
      conversation_id, sender_id, content, message_type, event_type,
      event_data, system_order_id, is_read
    ) values (
      v_context.conversation_id, v_user,
      case when p_accept then 'La propuesta de solucion fue aceptada.'
           else 'La propuesta de solucion fue rechazada.' end,
      'system_event', 'dispute_resolution_responded',
      jsonb_build_object(
        'order_id', v_context.order_id,
        'dispute_id', v_context.dispute_id,
        'proposal_id', p_proposal_id,
        'status', v_status
      ),
      null, false
    );
  end if;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.capture_resolution_currency()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_currency text;
begin
  select o.currency into strict v_currency from public.orders o
    join public.disputes d on d.order_id = o.id where d.id = new.dispute_id;
  new.currency := v_currency;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sync_dispute_resolution_progress()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    new.progress_status := 'agreement_accepted';
    new.progress_updated_at := now();
  end if;
  return new;
end;
$function$;

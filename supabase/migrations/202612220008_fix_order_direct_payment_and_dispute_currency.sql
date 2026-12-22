-- Critical fix:
-- 1. Keep orders.payment_provider = 'qr_manual'::public.payment_provider (required by enum and by
--    complete_delivered_order / cancellation refund RPCs for direct non-escrow orders).
-- 2. Store the exact regional payment rail/wallet in orders.direct_payment_method (text).
-- 3. Fix hardcoded 'BOB' currency in propose_dispute_resolution_v2 to use order_row.currency.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS direct_payment_method text;

CREATE OR REPLACE FUNCTION public.confirm_direct_purchase_payment(p_request_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_seller uuid := auth.uid();
  v_request public.direct_purchase_requests%rowtype;
  v_item record;
  v_address uuid;
  v_order uuid;
  v_city text;
  v_street text;
  v_store_currency text;
  v_currency text;
  v_direct_method text;
  v_discount numeric := 0;
begin
  if v_seller is null then raise exception 'Authentication required'; end if;
  select * into v_request from public.direct_purchase_requests where id = p_request_id for update;
  if not found or v_request.seller_id <> v_seller then raise exception 'Purchase request access denied'; end if;
  if v_request.status = 'approved' and v_request.order_id is not null then return v_request.order_id; end if;
  if v_request.status not in ('pending_seller', 'buyer_accepted') or v_request.buyer_accepted_version is distinct from v_request.terms_version then
    raise exception 'The buyer must accept the current terms first';
  end if;

  perform p.id from public.products p
    where p.id in (select product_id from public.direct_purchase_request_items where request_id = p_request_id)
    order by p.id for update;
  perform pv.id from public.product_variants pv
    where pv.id in (select variant_id from public.direct_purchase_request_items where request_id = p_request_id)
    order by pv.product_id, pv.id for update;

  for v_item in select ri.*, p.store_id, p.is_visible, p.stock product_stock, pv.stock variant_stock, pv.is_active variant_active
    from public.direct_purchase_request_items ri join public.products p on p.id = ri.product_id
    left join public.product_variants pv on pv.id = ri.variant_id where ri.request_id = p_request_id
    order by ri.position
  loop
    if not v_item.is_visible or v_item.store_id <> v_request.store_id then raise exception 'Product is no longer available'; end if;
    if v_item.variant_id is not null then
      if not coalesce(v_item.variant_active, false) or v_item.variant_stock < v_item.quantity then raise exception 'Insufficient variant stock'; end if;
    elsif v_item.product_stock < v_item.quantity then raise exception 'Insufficient stock'; end if;
    v_discount := v_discount + greatest(v_item.list_unit_price * v_item.quantity - v_item.subtotal, 0);
  end loop;

  select upper(nullif(btrim(currency_code), '')) into v_store_currency
  from public.stores where id = v_request.store_id;

  v_currency := upper(coalesce(nullif(btrim(v_request.currency_code), ''), v_store_currency, 'BOB'));
  if char_length(v_currency) <> 3 then
    v_currency := coalesce(case when char_length(v_store_currency) = 3 then v_store_currency end, 'BOB');
  end if;

  v_direct_method := coalesce(
    nullif(btrim(v_request.buyer_payment_provider), ''),
    nullif(btrim(v_request.preferred_payment_provider), ''),
    nullif(btrim(v_request.buyer_payment_method), ''),
    nullif(btrim(v_request.preferred_payment_method), '')
  );

  select coalesce(nullif(trim(v_request.delivery_city), ''), nullif(trim(city), ''), 'Por coordinar')
  into v_city
  from public.profiles where id = v_request.buyer_id;

  v_street := coalesce(nullif(trim(v_request.delivery_address), ''), 'Coordinado directamente por chat');

  insert into public.addresses(profile_id, label, city, street, reference)
  values (
    v_request.buyer_id,
    'Acordado en orden',
    coalesce(v_city, 'Por coordinar'),
    v_street,
    coalesce(nullif(trim(v_request.delivery_notes), ''), 'Revisar el chat para los detalles de entrega')
  )
  returning id into v_address;

  insert into public.orders(
    buyer_id, store_id, shipping_address_id, status, subtotal, shipping_amount, discount_amount, total_amount,
    platform_fee, seller_amount, currency, payment_provider, direct_payment_method, payment_ref,
    paid_at, escrow_released_at, stock_reserved_at, buyer_notes
  )
  values (
    v_request.buyer_id, v_request.store_id, v_address, 'payment_received', v_request.subtotal, v_request.shipping_amount, v_discount,
    v_request.total_amount, 0, v_request.total_amount, v_currency, 'qr_manual'::public.payment_provider, v_direct_method,
    coalesce(nullif(btrim(v_request.buyer_payment_reference), ''), 'direct-chat:' || v_request.id),
    now(), now(), now(),
    'Pago y entrega coordinados directamente por chat'
  )
  returning id into v_order;

  for v_item in select * from public.direct_purchase_request_items where request_id = p_request_id order by position loop
    insert into public.order_items(order_id, product_id, variant_id, variant_name_snapshot, variant_color_snapshot, quantity, unit_price, subtotal)
    values (
      v_order, v_item.product_id, v_item.variant_id, v_item.variant_name_snapshot, v_item.variant_color_snapshot,
      v_item.quantity, v_item.unit_price, v_item.subtotal
    );
    if v_item.variant_id is not null then
      update public.product_variants set stock = stock - v_item.quantity, updated_at = now() where id = v_item.variant_id;
    else
      update public.products set stock = stock - v_item.quantity where id = v_item.product_id;
    end if;
  end loop;

  update public.direct_purchase_requests set status = 'approved', order_id = v_order, updated_at = now() where id = p_request_id;
  update public.conversations set order_id = v_order, product_id = v_request.product_id where id = v_request.conversation_id;

  insert into public.chat_messages(conversation_id, sender_id, content, purchase_request_id)
  values (v_request.conversation_id, v_seller, 'Pago confirmado. El pedido ya puede prepararse.', p_request_id);

  return v_order;
end;
$$;

-- Fix hardcoded 'BOB' currency in propose_dispute_resolution_v2 so dispute resolution
-- events show the actual order currency (PEN, CLP, ARS, COP, USD, MXN, BRL, BOB, etc.)
CREATE OR REPLACE FUNCTION public.propose_dispute_resolution_v2(
  p_dispute_id uuid,
  p_resolution_type text,
  p_amount numeric DEFAULT NULL::numeric,
  p_return_shipping_payer text DEFAULT NULL::text,
  p_replacement_requires_return boolean DEFAULT false,
  p_notes text DEFAULT ''::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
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
         coalesce(nullif(btrim(order_row.currency), ''), store.currency_code, 'BOB') as order_currency,
         store.owner_id, conversation.id as conversation_id
  into v_context
  from public.disputes dispute
  join public.orders order_row on order_row.id = dispute.order_id
  join public.stores store on store.id = order_row.store_id
  left join lateral (
    select candidate.id from public.conversations candidate
    where candidate.buyer_id = order_row.buyer_id and candidate.store_id = order_row.store_id
    order by (candidate.order_id = order_row.id) desc, candidate.created_at desc limit 1
  ) conversation on true
  where dispute.id = p_dispute_id and (order_row.buyer_id = v_user or store.owner_id = v_user)
  for update of dispute;

  if not found then raise exception 'Dispute access denied'; end if;
  if v_context.dispute_status not in ('chat_resolution','escalated') then raise exception 'The dispute is no longer active'; end if;

  if exists(select 1 from public.dispute_resolution_proposals where dispute_id = p_dispute_id and status = 'accepted') then
    raise exception 'Ya existe un acuerdo aceptado. Completen sus pasos antes de proponer otra solución.';
  end if;

  if p_resolution_type in ('full_refund_no_return','return_full_refund') then
    v_amount := v_context.total_amount;
  elsif p_resolution_type = 'partial_refund' then
    if p_amount is null or p_amount <= 0 or p_amount > v_context.total_amount then raise exception 'Partial refund amount is invalid'; end if;
    v_amount := round(p_amount, 2);
  else
    v_amount := case when p_amount is null then null else round(p_amount, 2) end;
  end if;

  update public.dispute_resolution_proposals
  set status = 'withdrawn', responded_by = v_user, responded_at = now(), updated_at = now()
  where dispute_id = p_dispute_id and status = 'pending';

  insert into public.dispute_resolution_proposals(
    dispute_id, proposed_by, resolution_type, amount, return_shipping_payer,
    replacement_requires_return, notes
  ) values (
    p_dispute_id, v_user, p_resolution_type, v_amount,
    case when p_resolution_type = 'return_full_refund' or v_requires_return
      then coalesce(p_return_shipping_payer, 'to_agree') else null end,
    v_requires_return, trim(p_notes)
  ) returning id into v_proposal;

  if v_context.conversation_id is not null then
    insert into public.chat_messages(
      conversation_id, sender_id, content, message_type, event_type, event_data, system_order_id, is_read
    ) values (
      v_context.conversation_id, v_user, 'Se propuso una solucion al reclamo.',
      'system_event', 'dispute_resolution_proposed',
      jsonb_strip_nulls(jsonb_build_object(
        'order_id', v_context.order_id, 'dispute_id', p_dispute_id, 'proposal_id', v_proposal,
        'resolution_type', p_resolution_type, 'amount', v_amount, 'currency', v_context.order_currency,
        'return_shipping_payer', case when p_resolution_type = 'return_full_refund' or v_requires_return
          then coalesce(p_return_shipping_payer, 'to_agree') else null end,
        'replacement_requires_return', v_requires_return, 'notes', trim(p_notes), 'status', 'pending'
      )), null, false
    );
  end if;
  return v_proposal;
end;
$$;

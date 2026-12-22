-- Fix regional order creation in confirm_direct_purchase_payment & confirm_direct_purchase_payment_v2:
-- 1. Use the purchase request / store 3-letter currency instead of hardcoded 'BOB'
-- 2. Record the actual payment provider/method (Takenos, Wallbit, Yape, Pix, QR Simple, etc.) instead of hardcoded 'qr_manual'
-- 3. Preserve checkout delivery_city and delivery_address on addresses and orders.delivery_notes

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
  v_payment_provider text;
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

  v_payment_provider := coalesce(
    nullif(btrim(v_request.buyer_payment_provider), ''),
    nullif(btrim(v_request.preferred_payment_provider), ''),
    nullif(btrim(v_request.buyer_payment_method), ''),
    nullif(btrim(v_request.preferred_payment_method), ''),
    'qr_manual'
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
    platform_fee, seller_amount, currency, payment_provider, payment_ref, paid_at, escrow_released_at, stock_reserved_at, buyer_notes
  )
  values (
    v_request.buyer_id, v_request.store_id, v_address, 'payment_received', v_request.subtotal, v_request.shipping_amount, v_discount,
    v_request.total_amount, 0, v_request.total_amount, v_currency, v_payment_provider,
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

CREATE OR REPLACE FUNCTION public.confirm_direct_purchase_payment_v2(p_request_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_order_id uuid;
  v_req public.direct_purchase_requests%rowtype;
  v_composed_notes text;
begin
  v_order_id := public.confirm_direct_purchase_payment(p_request_id);

  select * into v_req
  from public.direct_purchase_requests
  where id = p_request_id;

  v_composed_notes := nullif(
    concat_ws(
      ' · ',
      nullif(btrim(coalesce(v_req.delivery_city, '')), ''),
      nullif(btrim(coalesce(v_req.delivery_address, '')), ''),
      nullif(btrim(coalesce(v_req.delivery_notes, '')), '')
    ),
    ''
  );

  update public.orders
  set delivery_method = v_req.delivery_method,
      local_delivery_mode = v_req.local_delivery_mode,
      delivery_notes = coalesce(v_composed_notes, v_req.delivery_notes)
  where id = v_order_id;

  return v_order_id;
end;
$$;

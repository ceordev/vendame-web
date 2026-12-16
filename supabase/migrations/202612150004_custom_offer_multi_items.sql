-- Support multi-product custom offers with variant and color selection.

create table if not exists public.custom_offer_items (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.custom_offers(id) on delete cascade,
  product_id uuid not null references public.products(id),
  variant_id uuid references public.product_variants(id),
  product_title_snapshot text not null,
  variant_name_snapshot text,
  variant_color_snapshot text,
  quantity integer not null check (quantity >= 1),
  list_unit_price numeric not null,
  unit_price numeric not null check (unit_price > 0),
  subtotal numeric not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_custom_offer_items_offer_id on public.custom_offer_items(offer_id);

alter table public.custom_offer_items enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'custom_offer_items' and policyname = 'custom_offer_items_participants_read'
  ) then
    create policy custom_offer_items_participants_read
      on public.custom_offer_items
      for select
      to authenticated
      using (
        exists (
          select 1 from public.custom_offers o
          where o.id = custom_offer_items.offer_id
            and (o.buyer_id = auth.uid() or o.seller_id = auth.uid())
        )
      );
  end if;
end;
$$;

create or replace function public.create_custom_offer_v2(
  p_conversation_id uuid,
  p_items jsonb,
  p_shipping_amount numeric,
  p_note text default null,
  p_valid_hours integer default 24
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_seller_id uuid := auth.uid();
  v_conversation record;
  v_item jsonb;
  v_product record;
  v_variant record;
  v_product_id uuid;
  v_variant_id uuid;
  v_color text;
  v_qty integer;
  v_unit_price numeric;
  v_list_price numeric;
  v_stock integer;
  v_colors text[];
  v_first_product_id uuid;
  v_total_qty integer := 0;
  v_subtotal numeric := 0;
  v_total_list numeric := 0;
  v_shipping numeric := round(coalesce(p_shipping_amount, 0), 2);
  v_offer_id uuid;
begin
  if v_seller_id is null then raise exception 'Debes iniciar sesión.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 20 then
    raise exception 'Agrega entre 1 y 20 productos a la oferta.';
  end if;
  if v_shipping < 0 then raise exception 'El costo de envío no puede ser negativo.'; end if;
  if p_valid_hours is null or p_valid_hours < 1 or p_valid_hours > 168 then
    raise exception 'La vigencia debe ser entre 1 y 168 horas.';
  end if;

  select c.id, c.buyer_id, c.store_id, s.owner_id, coalesce(s.currency_code, 'BOB') as currency_code
    into v_conversation
  from public.conversations c
  join public.stores s on s.id = c.store_id
  where c.id = p_conversation_id
  for update of c;

  if not found or v_conversation.owner_id <> v_seller_id then
    raise exception 'Solo el dueño de la tienda puede crear una oferta.';
  end if;

  -- First pass: validate all items and compute totals.
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_variant_id := nullif(v_item->>'variant_id', '')::uuid;
    v_color := nullif(trim(coalesce(v_item->>'color', '')), '');
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    v_unit_price := round(coalesce((v_item->>'unit_price')::numeric, 0), 2);

    if v_qty < 1 or v_qty > 999 then raise exception 'Cantidad inválida en la oferta.'; end if;
    if v_unit_price <= 0 then raise exception 'El precio unitario debe ser mayor a 0.'; end if;

    select p.id, p.title, p.price, p.stock, p.is_visible, p.store_id, p.available_colors
      into v_product
    from public.products p
    where p.id = v_product_id
    for share;

    if not found or v_product.store_id <> v_conversation.store_id or not v_product.is_visible then
      raise exception 'Uno de los productos no está disponible para esta tienda.';
    end if;

    if v_variant_id is not null then
      select v.id, v.name, v.price, v.stock, v.available_colors
        into v_variant
      from public.product_variants v
      where v.id = v_variant_id and v.product_id = v_product_id and v.is_active = true
      for share;
      if not found then
        raise exception 'La variante seleccionada ya no está disponible.';
      end if;
      v_list_price := round(v_variant.price, 2);
      v_stock := v_variant.stock;
      v_colors := coalesce(v_variant.available_colors, '{}'::text[]);
    else
      v_list_price := round(v_product.price, 2);
      v_stock := v_product.stock;
      v_colors := coalesce(v_product.available_colors, '{}'::text[]);
    end if;

    if v_stock < v_qty then
      raise exception 'Stock insuficiente para %.', v_product.title;
    end if;
    if v_unit_price > v_list_price then
      raise exception 'El precio ofertado de % no puede superar su precio publicado.', v_product.title;
    end if;
    if cardinality(v_colors) > 0 and (v_color is null or not v_color = any(v_colors)) then
      raise exception 'Selecciona un color disponible para %.', v_product.title;
    end if;

    if v_first_product_id is null then v_first_product_id := v_product_id; end if;
    v_total_qty := v_total_qty + v_qty;
    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
    v_total_list := v_total_list + round(v_list_price * v_qty, 2);
  end loop;

  update public.custom_offers
  set status = 'cancelled', updated_at = now()
  where conversation_id = p_conversation_id and status = 'pending';

  insert into public.custom_offers (
    conversation_id, seller_id, buyer_id, store_id, product_id,
    currency_code, quantity, list_unit_price, unit_price, shipping_amount,
    subtotal, discount_amount, platform_fee, total_amount, note, expires_at
  ) values (
    p_conversation_id, v_seller_id, v_conversation.buyer_id,
    v_conversation.store_id, v_first_product_id,
    v_conversation.currency_code, v_total_qty,
    round(v_total_list / greatest(1, v_total_qty), 2),
    round(v_subtotal / greatest(1, v_total_qty), 2),
    v_shipping, v_subtotal, greatest(0, round(v_total_list - v_subtotal, 2)),
    0, v_subtotal + v_shipping,
    nullif(trim(coalesce(p_note, '')), ''), now() + make_interval(hours => p_valid_hours)
  ) returning id into v_offer_id;

  -- Second pass: insert snapshots into custom_offer_items.
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_variant_id := nullif(v_item->>'variant_id', '')::uuid;
    v_color := nullif(trim(coalesce(v_item->>'color', '')), '');
    v_qty := (v_item->>'quantity')::integer;
    v_unit_price := round((v_item->>'unit_price')::numeric, 2);

    select p.title, p.price into v_product from public.products p where p.id = v_product_id;
    if v_variant_id is not null then
      select v.name, v.price into v_variant from public.product_variants v where v.id = v_variant_id;
      v_list_price := round(v_variant.price, 2);
    else
      v_variant := null;
      v_list_price := round(v_product.price, 2);
    end if;

    insert into public.custom_offer_items (
      offer_id, product_id, variant_id, product_title_snapshot,
      variant_name_snapshot, variant_color_snapshot, quantity,
      list_unit_price, unit_price, subtotal
    ) values (
      v_offer_id, v_product_id, v_variant_id, v_product.title,
      case when v_variant_id is not null then v_variant.name else null end,
      v_color, v_qty, v_list_price, v_unit_price, round(v_unit_price * v_qty, 2)
    );
  end loop;

  insert into public.chat_messages (conversation_id, sender_id, content, offer_id)
  values (p_conversation_id, v_seller_id, 'Propuesta personalizada', v_offer_id);

  update public.conversations
  set product_id = v_first_product_id
  where id = p_conversation_id;

  return v_offer_id;
end;
$$;

revoke all on function public.create_custom_offer_v2(uuid, jsonb, numeric, text, integer) from public, anon;
grant execute on function public.create_custom_offer_v2(uuid, jsonb, numeric, text, integer) to authenticated;

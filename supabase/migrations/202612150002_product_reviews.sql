-- Per-product ratings submitted by buyers from completed/delivered order detail pages.

create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now(),
  unique (order_id, product_id, reviewer_id)
);

create index if not exists idx_product_reviews_product_id on public.product_reviews(product_id);
create index if not exists idx_product_reviews_order_id on public.product_reviews(order_id);

alter table public.product_reviews enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'product_reviews' and policyname = 'product_reviews_public_read'
  ) then
    create policy product_reviews_public_read
      on public.product_reviews
      for select
      to anon, authenticated
      using (true);
  end if;
end;
$$;

create or replace function public.submit_product_review(
  p_order_id uuid,
  p_product_id uuid,
  p_rating integer,
  p_comment text default ''
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_clean_comment text := left(trim(coalesce(p_comment, '')), 600);
  v_avg numeric(3,2);
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión.';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Elige una calificación entre 1 y 5 estrellas.';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found or v_order.buyer_id <> auth.uid() then
    raise exception 'No puedes calificar productos de este pedido.';
  end if;
  if v_order.status not in ('delivered', 'completed') then
    raise exception 'Podrás calificar los productos cuando el pedido esté entregado o completado.';
  end if;
  if not exists (
    select 1 from public.order_items
    where order_id = p_order_id and product_id = p_product_id
  ) then
    raise exception 'Este producto no pertenece al pedido.';
  end if;

  insert into public.product_reviews(order_id, product_id, reviewer_id, rating, comment)
  values (p_order_id, p_product_id, auth.uid(), p_rating::smallint, v_clean_comment)
  on conflict (order_id, product_id, reviewer_id) do update set
    rating = excluded.rating,
    comment = excluded.comment;

  select round(avg(rating)::numeric, 2), count(*)::integer
  into v_avg, v_count
  from public.product_reviews
  where product_id = p_product_id;

  update public.products
  set rating = coalesce(v_avg, 0),
      total_reviews = coalesce(v_count, 0)
  where id = p_product_id;

  return jsonb_build_object(
    'product_id', p_product_id,
    'rating', p_rating,
    'comment', v_clean_comment,
    'product_avg_rating', coalesce(v_avg, 0),
    'product_total_reviews', coalesce(v_count, 0)
  );
end;
$$;

revoke all on function public.submit_product_review(uuid, uuid, integer, text) from public, anon;
grant execute on function public.submit_product_review(uuid, uuid, integer, text) to authenticated;

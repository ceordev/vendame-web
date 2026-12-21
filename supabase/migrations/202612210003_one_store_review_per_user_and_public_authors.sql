-- 1) Enforce strictly one store review per (store_id, reviewer_id) with editing via upsert
-- 2) Recalculate stores.rating & total_reviews on INSERT, UPDATE, and DELETE
-- 3) Add privacy-safe RPCs returning reviewer first name and avatar for store/product/seller views

alter table public.store_reviews
  add column if not exists updated_at timestamptz not null default now();

alter table public.store_reviews
  drop constraint if exists store_reviews_order_id_key;

alter table public.store_reviews
  drop constraint if exists store_reviews_store_reviewer_key;

alter table public.store_reviews
  add constraint store_reviews_store_reviewer_key unique (store_id, reviewer_id);

create or replace function public.update_store_rating()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_store_id uuid := coalesce(new.store_id, old.store_id);
begin
  update public.stores
  set
    rating = coalesce((
      select round(avg(rating)::numeric, 1)
      from public.store_reviews
      where store_id = v_store_id
    ), 0),
    total_reviews = (
      select count(*)
      from public.store_reviews
      where store_id = v_store_id
    )
  where id = v_store_id;
  return coalesce(new, old);
end;
$function$;

drop trigger if exists trg_update_store_rating on public.store_reviews;
create trigger trg_update_store_rating
  after insert or update of rating or delete
  on public.store_reviews
  for each row
  execute function public.update_store_rating();

create or replace function public.submit_order_review(
  p_order_id uuid,
  p_rating smallint,
  p_comment text default null::text
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_order record;
  v_resolution_completed boolean := false;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_rating < 1 or p_rating > 5 then raise exception 'Rating must be between 1 and 5'; end if;
  select order_row.buyer_id, order_row.store_id, order_row.status, store.owner_id
  into v_order
  from public.orders order_row
  join public.stores store on store.id = order_row.store_id
  where order_row.id = p_order_id;
  if not found then raise exception 'Order not found'; end if;

  select exists(
    select 1 from public.disputes dispute
    join public.dispute_resolution_proposals proposal on proposal.dispute_id = dispute.id
    where dispute.order_id = p_order_id
      and proposal.status = 'accepted'
      and proposal.progress_status = 'completed'
  ) into v_resolution_completed;

  if v_order.status::text <> 'completed'
     and not (v_order.status::text = 'refunded' and v_resolution_completed) then
    raise exception 'Only completed orders can be reviewed';
  end if;

  if v_user_id = v_order.buyer_id then
    insert into public.store_reviews(order_id, store_id, reviewer_id, rating, comment, updated_at)
    values(p_order_id, v_order.store_id, v_user_id, p_rating, nullif(trim(p_comment), ''), now())
    on conflict (store_id, reviewer_id) do update set
      order_id = excluded.order_id,
      rating = excluded.rating,
      comment = excluded.comment,
      updated_at = now();
  elsif v_user_id = v_order.owner_id then
    insert into public.buyer_reviews(order_id, buyer_id, reviewer_id, rating, comment)
    values(p_order_id, v_order.buyer_id, v_user_id, p_rating, nullif(trim(p_comment), ''));
  else
    raise exception 'Only order participants can submit a review';
  end if;
end;
$function$;

create or replace function public.get_store_reviews_public(
  p_store_id uuid,
  p_limit integer default 50
)
returns table(
  id uuid,
  rating smallint,
  comment text,
  created_at timestamptz,
  updated_at timestamptz,
  seller_reply text,
  seller_replied_at timestamptz,
  reviewer_first_name text,
  reviewer_avatar_url text
)
language sql
stable security definer
set search_path to ''
as $function$
  select
    r.id,
    r.rating,
    coalesce(r.comment, '') as comment,
    r.created_at,
    r.updated_at,
    r.seller_reply,
    r.seller_replied_at,
    coalesce(
      nullif(split_part(trim(coalesce(p.full_name, '')), ' ', 1), ''),
      'Comprador'
    ) as reviewer_first_name,
    nullif(trim(coalesce(p.avatar_url, '')), '') as reviewer_avatar_url
  from public.store_reviews r
  left join public.profiles p on p.id = r.reviewer_id
  where r.store_id = p_store_id
  order by coalesce(r.updated_at, r.created_at) desc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
$function$;

revoke all on function public.get_store_reviews_public(uuid, integer) from public;
grant execute on function public.get_store_reviews_public(uuid, integer) to anon, authenticated, service_role;

create or replace function public.get_product_reviews_public(
  p_product_id uuid,
  p_limit integer default 20
)
returns table(
  id uuid,
  rating smallint,
  comment text,
  created_at timestamptz,
  seller_reply text,
  seller_replied_at timestamptz,
  reviewer_first_name text,
  reviewer_avatar_url text
)
language sql
stable security definer
set search_path to ''
as $function$
  select
    r.id,
    r.rating,
    coalesce(r.comment, '') as comment,
    r.created_at,
    r.seller_reply,
    r.seller_replied_at,
    coalesce(
      nullif(split_part(trim(coalesce(p.full_name, '')), ' ', 1), ''),
      'Comprador'
    ) as reviewer_first_name,
    nullif(trim(coalesce(p.avatar_url, '')), '') as reviewer_avatar_url
  from public.product_reviews r
  left join public.profiles p on p.id = r.reviewer_id
  where r.product_id = p_product_id
  order by r.created_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 100));
$function$;

revoke all on function public.get_product_reviews_public(uuid, integer) from public;
grant execute on function public.get_product_reviews_public(uuid, integer) to anon, authenticated, service_role;

create or replace function public.get_my_store_reviews()
returns table(
  id uuid,
  kind text,
  rating smallint,
  comment text,
  created_at timestamptz,
  seller_reply text,
  seller_replied_at timestamptz,
  reviewer_first_name text,
  reviewer_avatar_url text,
  product_id uuid,
  product_title text,
  product_image text
)
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v_store_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión.';
  end if;
  select s.id into v_store_id
  from public.stores s
  where s.owner_id = auth.uid();
  if v_store_id is null then
    return;
  end if;

  return query
  with combined as (
    select
      r.id,
      'store'::text as kind,
      r.rating,
      coalesce(r.comment, '') as comment,
      coalesce(r.updated_at, r.created_at) as created_at,
      r.seller_reply,
      r.seller_replied_at,
      coalesce(
        nullif(split_part(trim(coalesce(prof.full_name, '')), ' ', 1), ''),
        'Comprador'
      ) as reviewer_first_name,
      nullif(trim(coalesce(prof.avatar_url, '')), '') as reviewer_avatar_url,
      null::uuid as product_id,
      null::text as product_title,
      null::text as product_image
    from public.store_reviews r
    left join public.profiles prof on prof.id = r.reviewer_id
    where r.store_id = v_store_id

    union all

    select
      pr.id,
      'product'::text as kind,
      pr.rating,
      coalesce(pr.comment, '') as comment,
      pr.created_at,
      pr.seller_reply,
      pr.seller_replied_at,
      coalesce(
        nullif(split_part(trim(coalesce(prof.full_name, '')), ' ', 1), ''),
        'Comprador'
      ) as reviewer_first_name,
      nullif(trim(coalesce(prof.avatar_url, '')), '') as reviewer_avatar_url,
      p.id as product_id,
      p.title as product_title,
      (
        select pi.url
        from public.product_images pi
        where pi.product_id = p.id
        order by pi.position asc
        limit 1
      ) as product_image
    from public.product_reviews pr
    join public.products p on p.id = pr.product_id
    left join public.profiles prof on prof.id = pr.reviewer_id
    where p.store_id = v_store_id
  )
  select * from combined
  order by combined.created_at desc
  limit 200;
end;
$function$;

revoke all on function public.get_my_store_reviews() from public;
grant execute on function public.get_my_store_reviews() to authenticated, service_role;

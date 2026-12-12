begin;
set local lock_timeout = '5s';

create index if not exists admin_product_moderation_latest_idx
  on public.admin_audit_log(entity_id, created_at desc, id desc)
  where action = 'product_moderation';

create function public.store_allows_automatic_product_publication(p_store_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.stores s join auth.users u on u.id = s.owner_id
    where s.id = p_store_id and s.status::text = 'active'
      and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and not exists (select 1 from public.account_deletion_requests r where r.user_id = u.id)
  );
$$;

create function public.product_has_unresolved_moderation_rejection(p_product_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select l.details->>'decision' = 'rejected' from public.admin_audit_log l
    where l.action = 'product_moderation' and l.entity_id = p_product_id
    order by l.created_at desc, l.id desc limit 1
  ), false);
$$;

create or replace function public.enforce_product_moderation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_allowed boolean := public.store_allows_automatic_product_publication(new.store_id);
  v_admin boolean := public.admin_is_member();
  v_rejected boolean;
  v_changed boolean;
  v_child_changed boolean;
begin
  if tg_op = 'INSERT' then
    new.moderation_status := case
      when v_admin and new.moderation_status = 'rejected' then 'rejected'
      when v_allowed then 'approved' else 'pending' end;
    new.moderation_revision := 0;
    return new;
  end if;

  v_rejected := old.moderation_status = 'rejected' or (
    old.moderation_status = 'pending' and public.product_has_unresolved_moderation_rejection(old.id)
  );
  v_changed := row(new.title, new.description, new.category, new.tags, new.available_colors, new.store_id)
    is distinct from row(old.title, old.description, old.category, old.tags, old.available_colors, old.store_id);
  v_child_changed := new.moderation_revision is distinct from old.moderation_revision;

  if not v_admin and new.moderation_status is distinct from old.moderation_status then
    if (v_rejected and new.moderation_status <> 'rejected')
      or new.moderation_status = 'rejected'
      or (new.moderation_status = 'approved' and not v_allowed) then
      raise exception 'Solo administración puede cambiar una decisión de moderación.' using errcode = '42501';
    end if;
  end if;

  if not v_admin then
    new.moderation_status := case when v_rejected then 'rejected'
      when v_allowed then 'approved' else 'pending' end;
  elsif new.moderation_status is not distinct from old.moderation_status
    and (v_changed or v_child_changed) then
    new.moderation_status := case when v_rejected then 'rejected'
      when v_allowed then 'approved' else 'pending' end;
  end if;

  new.moderation_revision := old.moderation_revision + case
    when v_changed or v_child_changed or new.moderation_status is distinct from old.moderation_status
    then 1 else 0 end;
  return new;
end;
$$;

-- Photo and variant changes update the review snapshot without sending every
-- legitimate store edit back to a moderation queue.
create or replace function public.requeue_product_moderation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_product uuid;
begin
  v_product := case when tg_op = 'DELETE' then old.product_id else new.product_id end;
  update public.products set moderation_revision = moderation_revision + 1 where id = v_product;
  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then
    update public.products set moderation_revision = moderation_revision + 1 where id = old.product_id;
  end if;
  return null;
end;
$$;

revoke all on function public.store_allows_automatic_product_publication(uuid),
  public.product_has_unresolved_moderation_rejection(uuid), public.enforce_product_moderation(),
  public.requeue_product_moderation() from public, anon, authenticated;

-- Release listings held only by the former automatic pending default. Keep
-- hidden products hidden, suspended stores unavailable and admin decisions intact.
update public.products p set moderation_status = 'approved'
where p.moderation_status = 'pending'
  and public.store_allows_automatic_product_publication(p.store_id)
  and not public.product_has_unresolved_moderation_rejection(p.id);

commit;

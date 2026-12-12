create or replace function public.admin_get_free_product_limit()
returns integer language plpgsql stable security definer set search_path='' as $$
declare v_limit integer;
begin
  perform public.admin_require();
  select (value #>> '{}')::integer into v_limit from public.commerce_settings where key='free_product_limit';
  return greatest(1,least(10000,coalesce(v_limit,10)));
end;
$$;

create or replace function public.admin_set_free_product_limit(p_limit integer)
returns void language plpgsql security definer set search_path='' as $$
declare v_previous integer;
begin
  perform public.admin_require();
  if p_limit is null or p_limit<1 or p_limit>10000 then
    raise exception 'Indica un límite entero entre 1 y 10000 productos.';
  end if;
  insert into public.commerce_settings(key,value,description,updated_at)
    values('free_product_limit','10'::jsonb,'Límite gratuito de productos.',now()) on conflict(key) do nothing;
  select (value #>> '{}')::integer into v_previous from public.commerce_settings where key='free_product_limit' for update;
  if v_previous is not distinct from p_limit then return; end if;
  update public.commerce_settings set value=to_jsonb(p_limit),updated_by=auth.uid(),updated_at=now() where key='free_product_limit';
  insert into public.admin_audit_log(actor_id,action,entity_id,details)
    values(auth.uid(),'free_product_limit_update',auth.uid(),jsonb_build_object('setting','free_product_limit','previous_limit',v_previous,'limit',p_limit));
end;
$$;
revoke all on function public.admin_get_free_product_limit() from public,anon;
revoke all on function public.admin_set_free_product_limit(integer) from public,anon;
grant execute on function public.admin_get_free_product_limit() to authenticated;
grant execute on function public.admin_set_free_product_limit(integer) to authenticated;

-- Lowering the global allowance preserves existing listings and their edits.
-- New listings, reactivation and moves still respect the destination quota.
create or replace function public.enforce_store_product_limit()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_limit integer;v_used integer;
begin
  if coalesce(new.is_visible,true)=false then return new; end if;
  if tg_op='UPDATE' then
    if old.store_id=new.store_id and old.is_visible is true then return new; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.store_id::text,0));
  v_limit:=public.effective_store_product_limit(new.store_id);
  select count(*) into v_used from public.products where store_id=new.store_id and is_visible=true and id<>new.id;
  if v_used>=v_limit then
    raise exception 'Alcanzaste el límite de % productos activos. Pausa uno o mejora tu plan.',v_limit;
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_store_product_limit_trigger on public.products;
create trigger enforce_store_product_limit_trigger before insert or update of is_visible,store_id on public.products
  for each row execute function public.enforce_store_product_limit();

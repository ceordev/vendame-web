begin;
create table public.pro_sales_requests(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  store_id uuid references public.stores(id) on delete set null,
  plan_id uuid references public.subscription_plans(id) on delete set null,
  request_key uuid not null,
  plan_name text not null,
  amount numeric(12,2) not null check(amount>0),
  currency text not null default 'USD' check(currency='USD'),
  country text not null,
  message text not null,
  status text not null default 'new' check(status in ('new','contacted','closed')),
  internal_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id,request_key)
);
create index pro_sales_requests_status_created on public.pro_sales_requests(status,created_at desc);
alter table public.pro_sales_requests enable row level security;
revoke all on public.pro_sales_requests from public,anon,authenticated;

create function public.request_pro_sales_contact(p_plan_id uuid,p_request_key uuid,p_country text,p_message text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();v_plan public.subscription_plans;v_id uuid;v_store uuid;
begin
  if v_user is null or not exists(select 1 from auth.users where id=v_user and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<now()))
    or exists(select 1 from public.account_deletion_requests where user_id=v_user) then raise exception 'Inicia sesión con tu correo verificado.' using errcode='42501'; end if;
  if p_request_key is null or char_length(trim(coalesce(p_country,''))) not between 2 and 80
    or lower(trim(p_country)) in ('bo','bolivia') or char_length(trim(coalesce(p_message,''))) not between 10 and 2000 then raise exception 'Revisa el país y tu mensaje (10–2000 caracteres).'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pro-sales:'||v_user::text,0));
  select id into v_id from public.pro_sales_requests where user_id=v_user and request_key=p_request_key;
  if found then return v_id; end if;
  select * into v_plan from public.subscription_plans where id=p_plan_id and active and international_price>0;
  if not found then raise exception 'El plan internacional no está disponible.'; end if;
  select id into v_id from public.pro_sales_requests where user_id=v_user and plan_id=p_plan_id and status in ('new','contacted') order by created_at desc limit 1;
  if found then return v_id; end if;
  if (select count(*) from public.pro_sales_requests where user_id=v_user and created_at>now()-interval '1 day')>=3 then raise exception 'Ya enviaste tres solicitudes hoy. Espera la respuesta de ventas.'; end if;
  select id into v_store from public.stores where owner_id=v_user limit 1;
  insert into public.pro_sales_requests(user_id,store_id,plan_id,request_key,plan_name,amount,country,message)
    values(v_user,v_store,p_plan_id,p_request_key,v_plan.name,v_plan.international_price,trim(p_country),trim(p_message)) returning id into v_id;
  return v_id;
end;
$$;

create function public.admin_pro_sales_requests(p_status text default '',p_page integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;v_total bigint;
begin
  perform public.admin_require();
  if p_status is null or p_status not in ('','new','contacted','closed') or p_page is null or p_page<0 then raise exception 'Filtro inválido'; end if;
  select count(*) into v_total from public.pro_sales_requests where p_status='' or status=p_status;
  select coalesce(jsonb_agg(to_jsonb(r)),'[]') into v_rows from(
    select s.*,u.email,p.full_name,p.phone,st.name as store_name from public.pro_sales_requests s
      join auth.users u on u.id=s.user_id left join public.profiles p on p.id=s.user_id left join public.stores st on st.id=s.store_id
      where p_status='' or s.status=p_status order by s.created_at desc,s.id limit 25 offset p_page*25
  )r;
  return jsonb_build_object('rows',v_rows,'total',v_total);
end;
$$;

create function public.admin_update_pro_sales_request(p_id uuid,p_status text,p_note text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.admin_require();
  if p_status is null or p_status not in ('new','contacted','closed') or char_length(coalesce(p_note,''))>2000 then raise exception 'Revisa el estado y la nota (máximo 2000 caracteres)'; end if;
  update public.pro_sales_requests set status=p_status,internal_note=trim(coalesce(p_note,'')),updated_at=now() where id=p_id;
  if not found then raise exception 'Solicitud no encontrada'; end if;
  insert into public.admin_audit_log(actor_id,action,entity_id,details) values(auth.uid(),'pro_sales_note_update',p_id,jsonb_build_object('status',p_status,'note',p_note));
end;
$$;
revoke all on function public.request_pro_sales_contact(uuid,uuid,text,text) from public,anon;
grant execute on function public.request_pro_sales_contact(uuid,uuid,text,text) to authenticated;
revoke all on function public.admin_pro_sales_requests(text,integer) from public,anon;
revoke all on function public.admin_update_pro_sales_request(uuid,text,text) from public,anon;
grant execute on function public.admin_pro_sales_requests(text,integer) to authenticated;
grant execute on function public.admin_update_pro_sales_request(uuid,text,text) to authenticated;
commit;

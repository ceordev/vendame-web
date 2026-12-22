-- Allow a store owner to register 1 initial pickup point during onboarding
-- (additional pickup points remain gated by Pro).

create or replace function public.save_initial_pickup_point(
  p_store_id uuid,
  p_name text,
  p_city text,
  p_address text,
  p_latitude double precision,
  p_longitude double precision,
  p_instructions text default null::text
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_name text := trim(coalesce(p_name, ''));
  v_city text := trim(coalesce(p_city, ''));
  v_address text := trim(coalesce(p_address, ''));
  v_instructions text := nullif(trim(coalesce(p_instructions, '')), '');
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.';
  end if;
  if not exists (
    select 1 from public.stores s
    where s.id = p_store_id and s.owner_id = v_uid
  ) then
    raise exception 'No tienes permiso para configurar esta tienda.';
  end if;
  if exists (
    select 1 from public.store_pickup_points pp
    where pp.store_id = p_store_id and pp.is_active = true
  ) then
    raise exception 'Ya tienes un punto de recojo inicial registrado.';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'El nombre del punto de recojo debe tener entre 2 y 80 caracteres.';
  end if;
  if char_length(v_city) < 2 or char_length(v_city) > 80 then
    raise exception 'Indica la ciudad del punto de recojo.';
  end if;
  if char_length(v_address) < 5 or char_length(v_address) > 250 then
    raise exception 'La dirección debe tener entre 5 y 250 caracteres.';
  end if;
  if p_latitude is null or p_longitude is null
     or p_latitude < -90 or p_latitude > 90
     or p_longitude < -180 or p_longitude > 180 then
    raise exception 'Marca una ubicación válida en el mapa.';
  end if;

  insert into public.store_pickup_points (
    store_id, name, city, address, latitude, longitude, instructions, is_active
  ) values (
    p_store_id, v_name, v_city, v_address, p_latitude, p_longitude, v_instructions, true
  )
  returning id into v_id;

  return v_id;
end;
$function$;

revoke all on function public.save_initial_pickup_point(uuid, text, text, text, double precision, double precision, text) from public;
grant execute on function public.save_initial_pickup_point(uuid, text, text, text, double precision, double precision, text) to authenticated, service_role;

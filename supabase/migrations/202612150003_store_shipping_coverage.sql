-- Store shipping coverage: local (city only), national (store country), or international (selected countries).

alter table public.stores
  add column if not exists shipping_scope text not null default 'national',
  add column if not exists shipping_countries text[] not null default array['BO']::text[];

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'stores_shipping_scope_check'
  ) then
    alter table public.stores
      add constraint stores_shipping_scope_check
      check (shipping_scope in ('local', 'national', 'international'));
  end if;
end;
$$;

update public.stores
set shipping_countries = array[coalesce(nullif(upper(country_code), ''), 'BO')]::text[]
where shipping_countries is null or cardinality(shipping_countries) = 0;

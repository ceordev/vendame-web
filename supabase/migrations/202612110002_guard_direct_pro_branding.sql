begin;
create function public.guard_direct_pro_branding()
returns trigger language plpgsql set search_path='' as $$
begin
  if current_user in ('authenticated','anon') and
    row(new.logo_url,new.banner_url,new.brand_primary_color,new.brand_accent_color,
      new.brand_emphasis_color,new.banner_position_y,new.logo_position_x,new.logo_position_y)
    is distinct from
    row(old.logo_url,old.banner_url,old.brand_primary_color,old.brand_accent_color,
      old.brand_emphasis_color,old.banner_position_y,old.logo_position_x,old.logo_position_y)
    and not public.seller_has_active_pro(old.id) then
    raise exception 'Active Pro subscription required' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_direct_pro_branding() from public,anon,authenticated;
create trigger guard_direct_pro_branding before update on public.stores
for each row execute function public.guard_direct_pro_branding();
commit;

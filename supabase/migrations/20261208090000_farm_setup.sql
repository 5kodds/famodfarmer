-- Farm set-up from the app (PRD F2): owners and managers edit the farm, houses, flocks and team.
-- Every change goes through one of these functions, which check who is asking. There are still no
-- direct write policies on the tables, so a signed-in person can't write anything these don't allow.
-- Errors are short codes (e.g. 'house_name_taken') that the app turns into plain sentences.

-- Phone as stored: country code and number, digits only. "0803 123 4567" → 2348031234567.
create or replace function public.normalise_phone(raw text)
returns text language sql immutable set search_path = public as $$
  select case
    when d ~ '^0[789][01][0-9]{8}$' then '234' || substr(d, 2)
    else d
  end
  from (select regexp_replace(coalesce(raw, ''), '\D', '', 'g') as d) x;
$$;

create or replace function public.my_role(f uuid)
returns public.member_role language sql stable security definer set search_path = public as $$
  select m.role from public.farm_members m where m.farm_id = f and m.user_id = auth.uid() limit 1;
$$;

-- ---------- Farm ----------
create or replace function public.update_farm(
  p_farm uuid, p_name text, p_location text, p_reminder_time time, p_feed_bag_kg numeric
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_farm_manager(p_farm) then raise exception 'not_allowed'; end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 80 then raise exception 'farm_name_invalid'; end if;
  if p_feed_bag_kg is null or p_feed_bag_kg <= 0 or p_feed_bag_kg > 100 then raise exception 'bag_size_invalid'; end if;
  update public.farms
     set name = trim(p_name),
         location = nullif(trim(coalesce(p_location, '')), ''),
         reminder_time = coalesce(p_reminder_time, reminder_time),
         feed_bag_kg = p_feed_bag_kg
   where id = p_farm;
end;
$$;

-- ---------- Houses ----------
create or replace function public.save_house(p_farm uuid, p_house uuid, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  hid uuid;
begin
  if not public.is_farm_manager(p_farm) then raise exception 'not_allowed'; end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 40 then raise exception 'house_name_invalid'; end if;
  if exists (select 1 from public.houses where farm_id = p_farm and lower(name) = lower(trim(p_name))
             and id is distinct from p_house) then
    raise exception 'house_name_taken';
  end if;
  if p_house is null then
    insert into public.houses (farm_id, name, sort)
    values (p_farm, trim(p_name), coalesce((select max(sort) + 1 from public.houses where farm_id = p_farm), 0))
    returning id into hid;
  else
    update public.houses set name = trim(p_name) where id = p_house and farm_id = p_farm returning id into hid;
    if hid is null then raise exception 'not_found'; end if;
  end if;
  return hid;
end;
$$;

-- A house can only be removed before anything has been logged for it, so no records are lost.
create or replace function public.remove_house(p_house uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  f uuid;
begin
  select farm_id into f from public.houses where id = p_house;
  if f is null then raise exception 'not_found'; end if;
  if not public.is_farm_manager(f) then raise exception 'not_allowed'; end if;
  if exists (select 1 from public.daily_logs where house_id = p_house) then raise exception 'house_has_logs'; end if;
  delete from public.houses where id = p_house;
end;
$$;

-- ---------- Flocks ----------
-- Starting a flock closes the one already in the house (one active flock per house).
create or replace function public.start_flock(
  p_house uuid, p_kind public.flock_kind, p_breed text, p_start date, p_birds int
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  f uuid;
  fid uuid;
begin
  select farm_id into f from public.houses where id = p_house;
  if f is null then raise exception 'not_found'; end if;
  if not public.is_farm_manager(f) then raise exception 'not_allowed'; end if;
  if p_birds is null or p_birds < 1 or p_birds > 1000000 then raise exception 'birds_invalid'; end if;
  if p_start is null or p_start > current_date + 1 or p_start < current_date - 730 then raise exception 'start_date_invalid'; end if;
  update public.flocks set status = 'closed' where house_id = p_house and status = 'active';
  insert into public.flocks (farm_id, house_id, kind, breed, start_date, birds_start)
  values (f, p_house, p_kind, nullif(trim(coalesce(p_breed, '')), ''), p_start, p_birds)
  returning id into fid;
  return fid;
end;
$$;

-- Fix a typo in the flock just started (birds, breed, kind or start date) without closing it.
create or replace function public.update_flock(
  p_flock uuid, p_kind public.flock_kind, p_breed text, p_start date, p_birds int
) returns void language plpgsql security definer set search_path = public as $$
declare
  f uuid;
begin
  select farm_id into f from public.flocks where id = p_flock and status = 'active';
  if f is null then raise exception 'not_found'; end if;
  if not public.is_farm_manager(f) then raise exception 'not_allowed'; end if;
  if p_birds is null or p_birds < 1 or p_birds > 1000000 then raise exception 'birds_invalid'; end if;
  if p_start is null or p_start > current_date + 1 or p_start < current_date - 730 then raise exception 'start_date_invalid'; end if;
  update public.flocks
     set kind = p_kind, breed = nullif(trim(coalesce(p_breed, '')), ''), start_date = p_start, birds_start = p_birds
   where id = p_flock;
end;
$$;

create or replace function public.close_flock(p_flock uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  f uuid;
begin
  select farm_id into f from public.flocks where id = p_flock and status = 'active';
  if f is null then raise exception 'not_found'; end if;
  if not public.is_farm_manager(f) then raise exception 'not_allowed'; end if;
  update public.flocks set status = 'closed' where id = p_flock;
end;
$$;

-- ---------- Team ----------
-- Owners manage everyone. Managers manage farm hands only. Nobody changes their own role or phone,
-- so a farm can't lose its last owner by accident and nobody locks themselves out.
create or replace function public.save_member(
  p_farm uuid, p_member uuid, p_name text, p_phone text, p_role public.member_role,
  p_lang public.bot_lang, p_reminders boolean, p_alerts boolean
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  me public.member_role := public.my_role(p_farm);
  v_phone text := public.normalise_phone(p_phone);
  cur public.farm_members;
  mid uuid;
begin
  if me is null or me = 'hand' then raise exception 'not_allowed'; end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 60 then raise exception 'name_invalid'; end if;
  if v_phone !~ '^[1-9][0-9]{7,14}$' then raise exception 'phone_invalid'; end if;
  if exists (select 1 from public.farm_members where farm_id = p_farm and farm_members.phone = v_phone
             and id is distinct from p_member) then
    raise exception 'phone_taken';
  end if;

  if p_member is null then
    if me = 'manager' and p_role <> 'hand' then raise exception 'not_allowed'; end if;
    insert into public.farm_members (farm_id, name, phone, role, lang, gets_reminders, gets_alerts)
    values (p_farm, trim(p_name), v_phone, p_role, coalesce(p_lang, 'en'), coalesce(p_reminders, true), coalesce(p_alerts, true))
    returning id into mid;
    return mid;
  end if;

  select * into cur from public.farm_members where id = p_member and farm_id = p_farm;
  if cur.id is null then raise exception 'not_found'; end if;
  if cur.user_id = auth.uid() then
    if p_role <> cur.role then raise exception 'own_role'; end if;
    if v_phone <> cur.phone then raise exception 'own_phone'; end if;
  elsif me = 'manager' and (cur.role <> 'hand' or p_role <> 'hand') then
    raise exception 'not_allowed';
  end if;

  update public.farm_members
     set name = trim(p_name), role = p_role, lang = coalesce(p_lang, lang),
         gets_reminders = coalesce(p_reminders, gets_reminders), gets_alerts = coalesce(p_alerts, gets_alerts),
         phone = v_phone,
         -- A new number has to sign in again to link to the farm.
         user_id = case when v_phone = cur.phone then cur.user_id else null end
   where id = p_member;
  return p_member;
end;
$$;

create or replace function public.remove_member(p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  cur public.farm_members;
  me public.member_role;
begin
  select * into cur from public.farm_members where id = p_member;
  if cur.id is null then raise exception 'not_found'; end if;
  me := public.my_role(cur.farm_id);
  if me is null or me = 'hand' then raise exception 'not_allowed'; end if;
  if cur.user_id = auth.uid() then raise exception 'remove_self'; end if;
  if me = 'manager' and cur.role <> 'hand' then raise exception 'not_allowed'; end if;
  delete from public.farm_members where id = p_member;
end;
$$;

revoke all on function public.normalise_phone(text) from public, anon;
revoke all on function public.my_role(uuid) from public, anon;
revoke all on function public.update_farm(uuid, text, text, time, numeric) from public, anon;
revoke all on function public.save_house(uuid, uuid, text) from public, anon;
revoke all on function public.remove_house(uuid) from public, anon;
revoke all on function public.start_flock(uuid, public.flock_kind, text, date, int) from public, anon;
revoke all on function public.update_flock(uuid, public.flock_kind, text, date, int) from public, anon;
revoke all on function public.close_flock(uuid) from public, anon;
revoke all on function public.save_member(uuid, uuid, text, text, public.member_role, public.bot_lang, boolean, boolean) from public, anon;
revoke all on function public.remove_member(uuid) from public, anon;

grant execute on function public.normalise_phone(text) to authenticated;
grant execute on function public.my_role(uuid) to authenticated;
grant execute on function public.update_farm(uuid, text, text, time, numeric) to authenticated;
grant execute on function public.save_house(uuid, uuid, text) to authenticated;
grant execute on function public.remove_house(uuid) to authenticated;
grant execute on function public.start_flock(uuid, public.flock_kind, text, date, int) to authenticated;
grant execute on function public.update_flock(uuid, public.flock_kind, text, date, int) to authenticated;
grant execute on function public.close_flock(uuid) to authenticated;
grant execute on function public.save_member(uuid, uuid, text, text, public.member_role, public.bot_lang, boolean, boolean) to authenticated;
grant execute on function public.remove_member(uuid) to authenticated;

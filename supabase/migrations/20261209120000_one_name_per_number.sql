-- One phone number is one person, with one name, on every farm.
-- A number can still be on more than one farm, but adding it with a different
-- name is refused ("phone_name:<the name it already has>"), and renaming a
-- person renames them everywhere their number is used.

-- The check runs at the end of the transaction, so a rename that touches every
-- row for a number passes once all the rows agree.
create or replace function public.check_one_name_per_number() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  other text;
begin
  select m.name into other
    from public.farm_members m
   where m.phone = new.phone and m.id <> new.id
     and lower(trim(m.name)) <> lower(trim(new.name))
   order by m.created_at
   limit 1;
  if other is not null then
    raise exception 'phone_name:%', other;
  end if;
  return null;
end;
$$;

drop trigger if exists one_name_per_number on public.farm_members;
create constraint trigger one_name_per_number
  after insert or update of name, phone on public.farm_members
  deferrable initially deferred
  for each row execute function public.check_one_name_per_number();

revoke all on function public.check_one_name_per_number() from public, anon, authenticated;

create or replace function public.save_member(
  p_farm uuid, p_member uuid, p_name text, p_phone text, p_role public.member_role,
  p_lang public.bot_lang, p_reminders boolean, p_alerts boolean
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  me public.member_role := public.my_role(p_farm);
  v_phone text := public.normalise_phone(p_phone);
  v_name text := trim(coalesce(p_name, ''));
  known text;
  cur public.farm_members;
  mid uuid;
begin
  if me is null or me = 'hand' then raise exception 'not_allowed'; end if;
  if length(v_name) not between 1 and 60 then raise exception 'name_invalid'; end if;
  if v_phone !~ '^[1-9][0-9]{7,14}$' then raise exception 'phone_invalid'; end if;
  if exists (select 1 from public.farm_members where farm_id = p_farm and farm_members.phone = v_phone
             and id is distinct from p_member) then
    raise exception 'phone_taken';
  end if;

  -- The name this number already has on another farm, if any.
  select m.name into known from public.farm_members m
   where m.phone = v_phone and m.farm_id <> p_farm
   order by m.created_at limit 1;

  if p_member is null then
    if me = 'manager' and p_role <> 'hand' then raise exception 'not_allowed'; end if;
    if known is not null then
      if lower(known) <> lower(v_name) then raise exception 'phone_name:%', known; end if;
      v_name := known; -- same person: keep one spelling
    end if;
    insert into public.farm_members (farm_id, name, phone, role, lang, gets_reminders, gets_alerts)
    values (p_farm, v_name, v_phone, p_role, coalesce(p_lang, 'en'), coalesce(p_reminders, true), coalesce(p_alerts, true))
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

  -- Moving to a number someone else already uses elsewhere: names must match.
  if v_phone <> cur.phone and known is not null then
    if lower(known) <> lower(v_name) then raise exception 'phone_name:%', known; end if;
    v_name := known;
  end if;

  update public.farm_members
     set name = v_name, role = p_role, lang = coalesce(p_lang, lang),
         gets_reminders = coalesce(p_reminders, gets_reminders), gets_alerts = coalesce(p_alerts, gets_alerts),
         phone = v_phone,
         -- A new number has to sign in again to link to the farm.
         user_id = case when v_phone = cur.phone then cur.user_id else null end
   where id = p_member;

  -- A rename on the same number renames the person on every farm.
  if v_phone = cur.phone and v_name <> cur.name then
    update public.farm_members set name = v_name where phone = v_phone and id <> p_member;
  end if;
  return p_member;
end;
$$;

revoke all on function public.save_member(uuid, uuid, text, text, public.member_role, public.bot_lang, boolean, boolean) from public, anon;
grant execute on function public.save_member(uuid, uuid, text, text, public.member_role, public.bot_lang, boolean, boolean) to authenticated;

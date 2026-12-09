-- Farm sign-up and in-app feedback.
--
-- Sign-up: a signed-in person whose number is on no farm sets up a farm and becomes its owner.
-- The sign-in hook only sends a code to a new number that has messaged the bot in the last 24 hours,
-- so strangers can't run up message costs and every owner has opted in on WhatsApp first.

create or replace function public.create_farm(
  p_name text, p_location text, p_owner_name text, p_reminder time, p_pens jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_phone text;
  v_farm uuid;
  v_house uuid;
  v_pen jsonb;
  v_sort int := 0;
  v_kind text;
  v_birds int;
  v_start date;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select public.normalise_phone(phone) into v_phone from auth.users where id = auth.uid();
  if coalesce(v_phone, '') = '' then raise exception 'no_phone'; end if;
  if exists (select 1 from public.farm_members where phone = v_phone) then raise exception 'already_on_farm'; end if;
  if length(trim(coalesce(p_name, ''))) not between 2 and 60 then raise exception 'farm_name'; end if;
  if length(trim(coalesce(p_owner_name, ''))) not between 1 and 60 then raise exception 'owner_name'; end if;
  if jsonb_typeof(p_pens) is distinct from 'array' or jsonb_array_length(p_pens) not between 1 and 20 then
    raise exception 'pens';
  end if;

  insert into public.farms (name, location, reminder_time)
  values (trim(p_name), nullif(trim(coalesce(p_location, '')), ''), coalesce(p_reminder, '18:00'))
  returning id into v_farm;

  -- Owners get alerts, not the evening reminder: farm hands log.
  insert into public.farm_members (farm_id, user_id, name, phone, role, lang, gets_reminders, gets_alerts)
  values (v_farm, auth.uid(), trim(p_owner_name), v_phone, 'owner', 'en', false, true);

  for v_pen in select value from jsonb_array_elements(p_pens) loop
    if length(trim(coalesce(v_pen->>'name', ''))) not between 1 and 40 then raise exception 'pen_name'; end if;
    insert into public.houses (farm_id, name, sort) values (v_farm, trim(v_pen->>'name'), v_sort)
    returning id into v_house;
    v_sort := v_sort + 1;

    v_kind := v_pen->>'kind';
    v_birds := nullif(v_pen->>'birds', '')::int;
    v_start := nullif(v_pen->>'start_date', '')::date;
    if v_kind in ('layer', 'broiler') then
      if coalesce(v_birds, 0) not between 1 and 1000000 then raise exception 'flock_birds'; end if;
      if v_start is null or v_start > current_date then raise exception 'flock_start'; end if;
      insert into public.flocks (farm_id, house_id, kind, start_date, birds_start)
      values (v_farm, v_house, v_kind::public.flock_kind, v_start, v_birds);
    end if;
  end loop;

  return v_farm;
exception
  when unique_violation then raise exception 'house_name_taken';
end;
$$;

revoke all on function public.create_farm(text, text, text, time, jsonb) from public, anon;
grant execute on function public.create_farm(text, text, text, time, jsonb) to authenticated;

-- Feedback from the app. Kept by member, not by phone, so deleting a member leaves no number behind.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid references public.farms(id) on delete set null,
  member_id uuid references public.farm_members(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  message text not null check (length(message) between 1 and 2000),
  rating smallint check (rating between 1 and 5),
  screen text check (length(screen) <= 60),
  created_at timestamptz not null default now()
);
create index feedback_created_idx on public.feedback(created_at desc);
-- Written only through send_feedback; read only by the team (service role).
alter table public.feedback enable row level security;

create or replace function public.send_feedback(p_message text, p_rating int, p_screen text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_member public.farm_members;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if length(trim(coalesce(p_message, ''))) not between 1 and 2000 then raise exception 'feedback_message'; end if;
  if p_rating is not null and p_rating not between 1 and 5 then raise exception 'feedback_rating'; end if;
  if (select count(*) from public.feedback where user_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'feedback_limit';
  end if;
  select * into v_member from public.farm_members where user_id = auth.uid() order by created_at limit 1;
  insert into public.feedback (farm_id, member_id, user_id, message, rating, screen)
  values (v_member.farm_id, v_member.id, auth.uid(), trim(p_message), p_rating, left(p_screen, 60));
end;
$$;

revoke all on function public.send_feedback(text, int, text) from public, anon;
grant execute on function public.send_feedback(text, int, text) to authenticated;

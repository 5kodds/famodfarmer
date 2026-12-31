-- Vaccination records and schedule (PRD F8, F9): plan a vaccine for a flock, mark it as given, repeat it.
-- The dates come from the farm's own vet or hatchery; FamodFarmer never suggests a vaccine or a date.
-- Same pattern as the farm set-up: no direct write policies, every change goes through a function that
-- checks who is asking, and errors are short codes the app turns into plain sentences.

alter table public.vaccinations
  add column given_on date,
  add column repeat_weeks int check (repeat_weeks between 1 and 52),
  add column batch text check (length(batch) <= 40),
  add column note text check (length(note) <= 300),
  add column recorded_by uuid references public.farm_members(id) on delete set null;

-- done_at stays as "when it was recorded"; given_on is the day the birds got it.
update public.vaccinations set given_on = done_at::date where done_at is not null;
alter table public.vaccinations
  add constraint vaccinations_given_has_date check ((done_at is null) = (given_on is null));

create index vaccinations_farm_due_idx on public.vaccinations(farm_id, due_date);
create index vaccinations_flock_idx on public.vaccinations(flock_id);
create index vaccinations_recorded_by_idx on public.vaccinations(recorded_by);

-- Closes a pen's open vaccine reminders once nothing in it is due within 3 days or overdue.
create or replace function public.settle_vaccine_alerts(p_house uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from public.vaccinations v
      join public.flocks k on k.id = v.flock_id
      join public.farms f on f.id = v.farm_id
     where k.house_id = p_house and k.status = 'active' and v.done_at is null
       and v.due_date <= (now() at time zone f.timezone)::date + 3
  ) then
    return;
  end if;
  update public.alerts
     set status = 'handled', handled_note = 'Cleared: the vaccine record was updated.', handled_by = auth.uid(), handled_at = now()
   where house_id = p_house and kind = 'vaccination_due' and status = 'open';
end;
$$;

-- Plan a vaccine, or change one that hasn't been given yet.
create or replace function public.save_vaccination(
  p_vaccination uuid, p_flock uuid, p_name text, p_due date, p_repeat_weeks int
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  k public.flocks;
  old_house uuid;
  vid uuid;
begin
  select * into k from public.flocks where id = p_flock and status = 'active';
  if k.id is null then raise exception 'not_found'; end if;
  if not public.is_farm_manager(k.farm_id) then raise exception 'not_allowed'; end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 60 then raise exception 'vaccine_name_invalid'; end if;
  if p_due is null or p_due not between current_date - 730 and current_date + 730 then raise exception 'due_date_invalid'; end if;
  if p_repeat_weeks is not null and p_repeat_weeks not between 1 and 52 then raise exception 'repeat_invalid'; end if;

  if p_vaccination is null then
    insert into public.vaccinations (farm_id, flock_id, name, due_date, repeat_weeks)
    values (k.farm_id, k.id, trim(p_name), p_due, p_repeat_weeks)
    returning id into vid;
    return vid;
  end if;

  select o.house_id into old_house
    from public.vaccinations v join public.flocks o on o.id = v.flock_id
   where v.id = p_vaccination and v.farm_id = k.farm_id and v.done_at is null;
  if old_house is null then raise exception 'not_found'; end if;
  update public.vaccinations
     set flock_id = k.id, name = trim(p_name), due_date = p_due, repeat_weeks = p_repeat_weeks
   where id = p_vaccination and done_at is null;
  perform public.settle_vaccine_alerts(old_house);
  return p_vaccination;
end;
$$;

-- Record a vaccine as given. Three cases:
--   a planned one: marks it, and plans the next one when it repeats;
--   one already given: corrects its date, batch or note (and never plans a second next one);
--   no plan (p_vaccination null): records it for the flock straight away.
create or replace function public.give_vaccination(
  p_vaccination uuid, p_flock uuid, p_name text, p_repeat_weeks int, p_given_on date, p_batch text, p_note text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v public.vaccinations;
  k public.flocks;
  me uuid;
  farm_today date;
  v_batch text := nullif(trim(coalesce(p_batch, '')), '');
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if p_vaccination is not null then
    -- Locked, so two quick taps can't both plan the next one.
    select * into v from public.vaccinations where id = p_vaccination for update;
    if v.id is null then raise exception 'not_found'; end if;
    select * into k from public.flocks where id = v.flock_id;
  else
    select * into k from public.flocks where id = p_flock and status = 'active';
  end if;
  if k.id is null then raise exception 'not_found'; end if;
  if not public.is_farm_manager(k.farm_id) then raise exception 'not_allowed'; end if;

  select (now() at time zone f.timezone)::date into farm_today from public.farms f where f.id = k.farm_id;
  if p_given_on is null or p_given_on > farm_today or p_given_on < farm_today - 1095 then raise exception 'given_date_invalid'; end if;
  if length(v_batch) > 40 then raise exception 'batch_invalid'; end if;
  if length(v_note) > 300 then raise exception 'vaccine_note_invalid'; end if;
  select id into me from public.farm_members where farm_id = k.farm_id and user_id = auth.uid() limit 1;

  if v.done_at is not null then
    update public.vaccinations set given_on = p_given_on, batch = v_batch, note = v_note where id = v.id;
    return v.id;
  end if;

  if v.id is null then
    if length(trim(coalesce(p_name, ''))) not between 1 and 60 then raise exception 'vaccine_name_invalid'; end if;
    if p_repeat_weeks is not null and p_repeat_weeks not between 1 and 52 then raise exception 'repeat_invalid'; end if;
    insert into public.vaccinations (farm_id, flock_id, name, due_date, repeat_weeks, done_at, given_on, batch, note, recorded_by)
    values (k.farm_id, k.id, trim(p_name), p_given_on, p_repeat_weeks, now(), p_given_on, v_batch, v_note, me)
    returning * into v;
  else
    update public.vaccinations
       set done_at = now(), given_on = p_given_on, batch = v_batch, note = v_note, recorded_by = me
     where id = v.id;
  end if;

  if v.repeat_weeks is not null and k.status = 'active' then
    insert into public.vaccinations (farm_id, flock_id, name, due_date, repeat_weeks)
    values (k.farm_id, k.id, v.name, p_given_on + v.repeat_weeks * 7, v.repeat_weeks);
  end if;
  perform public.settle_vaccine_alerts(k.house_id);
  return v.id;
end;
$$;

create or replace function public.remove_vaccination(p_vaccination uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  f uuid;
  h uuid;
begin
  select v.farm_id, k.house_id into f, h
    from public.vaccinations v join public.flocks k on k.id = v.flock_id where v.id = p_vaccination;
  if f is null then raise exception 'not_found'; end if;
  if not public.is_farm_manager(f) then raise exception 'not_allowed'; end if;
  delete from public.vaccinations where id = p_vaccination;
  perform public.settle_vaccine_alerts(h);
end;
$$;

revoke all on function public.settle_vaccine_alerts(uuid) from public, anon, authenticated;
revoke all on function public.save_vaccination(uuid, uuid, text, date, int) from public, anon;
revoke all on function public.give_vaccination(uuid, uuid, text, int, date, text, text) from public, anon;
revoke all on function public.remove_vaccination(uuid) from public, anon;
grant execute on function public.save_vaccination(uuid, uuid, text, date, int) to authenticated;
grant execute on function public.give_vaccination(uuid, uuid, text, int, date, text, text) to authenticated;
grant execute on function public.remove_vaccination(uuid) to authenticated;

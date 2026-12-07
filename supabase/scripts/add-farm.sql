-- Add a pilot farm. Run in the Supabase SQL editor after changing every value in CAPITALS.
-- Phones: country code + number, digits only. 0801 234 5678 → 2348012345678.
with farm as (
  insert into public.farms (name, location, reminder_time, feed_bag_kg)
  values ('FARM NAME', 'TOWN, STATE', '18:00', 25)
  returning id
),
houses as (
  insert into public.houses (farm_id, name, sort)
  select farm.id, h.name, h.sort from farm,
    (values ('House 1', 1), ('House 2', 2)) as h(name, sort)
  returning id, name, farm_id
),
flocks as (
  insert into public.flocks (farm_id, house_id, kind, breed, start_date, birds_start)
  select houses.farm_id, houses.id, f.kind::public.flock_kind, f.breed, f.start_date::date, f.birds
  from houses join (values
    ('House 1', 'broiler', 'Cobb 500', '2026-12-01', 1500),
    ('House 2', 'layer', 'Isa Brown', '2026-06-01', 1500)
  ) as f(house, kind, breed, start_date, birds) on f.house = houses.name
  returning id
)
insert into public.farm_members (farm_id, name, phone, role, lang)
select farm.id, m.name, m.phone, m.role::public.member_role, m.lang::public.bot_lang from farm,
  (values
    ('OWNER NAME', '2348000000000', 'owner', 'en'),
    ('FARM HAND NAME', '2348000000001', 'hand', 'pcm')
  ) as m(name, phone, role, lang);

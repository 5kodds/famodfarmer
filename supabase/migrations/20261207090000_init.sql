-- FamodFarmer Phase 1 schema: farms, houses, flocks, daily logs, WhatsApp confirmations and alerts.
-- Every farm owns its data. People in the app see only farms they belong to (row-level security).
-- The WhatsApp bot and the scheduled jobs run as Edge Functions with the service role.

create extension if not exists pgcrypto;

-- ---------- Types ----------
create type public.member_role as enum ('owner', 'manager', 'hand');
create type public.bot_lang as enum ('en', 'pcm');
create type public.flock_kind as enum ('broiler', 'layer');
create type public.flock_status as enum ('active', 'closed');
create type public.log_source as enum ('whatsapp_voice', 'whatsapp_text', 'app_form');
create type public.pending_status as enum ('awaiting_confirm', 'fixing', 'confirmed', 'discarded');
create type public.alert_kind as enum ('mortality_high', 'feed_drop', 'eggs_drop', 'missed_log', 'vaccination_due');
create type public.alert_severity as enum ('danger', 'warning', 'info');
create type public.alert_status as enum ('open', 'handled');

-- ---------- Farms and people ----------
create table public.farms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text,
  timezone text not null default 'Africa/Lagos',
  reminder_time time not null default '18:00',
  feed_bag_kg numeric(6,2) not null default 25,
  created_at timestamptz not null default now()
);

-- Phones are stored as WhatsApp sends them: country code and number, digits only (2348012345678).
create table public.farm_members (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null,
  phone text not null check (phone ~ '^[1-9][0-9]{7,14}$'),
  role public.member_role not null,
  lang public.bot_lang not null default 'en',
  gets_reminders boolean not null default true,
  gets_alerts boolean not null default true,
  created_at timestamptz not null default now(),
  unique (farm_id, phone)
);
create index farm_members_phone_idx on public.farm_members(phone);
create index farm_members_user_idx on public.farm_members(user_id);

create table public.houses (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  name text not null,
  sort int not null default 0,
  unique (farm_id, name)
);

create table public.flocks (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  house_id uuid not null references public.houses(id) on delete cascade,
  kind public.flock_kind not null,
  breed text,
  start_date date not null,
  birds_start int not null check (birds_start > 0),
  status public.flock_status not null default 'active',
  created_at timestamptz not null default now()
);
-- One active flock per house at a time.
create unique index flocks_one_active_per_house on public.flocks(house_id) where status = 'active';

-- ---------- Daily logs ----------
-- One log per house per day. A correction replaces the day's numbers.
create table public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  house_id uuid not null references public.houses(id) on delete cascade,
  flock_id uuid references public.flocks(id) on delete set null,
  log_date date not null,
  dead int check (dead >= 0),
  feed_bags numeric(8,2) check (feed_bags >= 0),
  feed_kg numeric(10,2) check (feed_kg >= 0),
  water_litres numeric(10,2) check (water_litres >= 0),
  eggs int check (eggs >= 0),
  notes text,
  source public.log_source not null,
  logged_by uuid references public.farm_members(id) on delete set null,
  transcript text,
  photo_paths text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (house_id, log_date)
);
create index daily_logs_farm_date_idx on public.daily_logs(farm_id, log_date desc);

-- What the bot understood, waiting for the farm hand's "1 Yes / 2 Fix".
-- Kept after confirmation: every confirmed or corrected entry is training data for Phase 2.
create table public.pending_entries (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  member_id uuid not null references public.farm_members(id) on delete cascade,
  status public.pending_status not null default 'awaiting_confirm',
  source public.log_source not null,
  raw_text text,
  transcript text,
  parsed jsonb not null,
  lang public.bot_lang not null default 'en',
  log_date date not null,
  replaces uuid references public.pending_entries(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index pending_entries_member_idx on public.pending_entries(member_id, created_at desc);

-- ---------- Alerts ----------
create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  house_id uuid references public.houses(id) on delete cascade,
  kind public.alert_kind not null,
  severity public.alert_severity not null,
  title text not null,
  body text not null,
  log_date date not null,
  status public.alert_status not null default 'open',
  handled_note text,
  handled_by uuid references auth.users(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (house_id, kind, log_date)
);
create index alerts_farm_idx on public.alerts(farm_id, created_at desc);

create table public.vaccinations (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  flock_id uuid not null references public.flocks(id) on delete cascade,
  name text not null,
  due_date date not null,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- WhatsApp ----------
-- Every message in and out, for support and (with the farm's permission) to improve the Pidgin parser.
create table public.wa_messages (
  id bigint generated always as identity primary key,
  direction text not null check (direction in ('in', 'out')),
  phone text not null,
  farm_id uuid references public.farms(id) on delete set null,
  wa_message_id text unique,
  kind text not null,
  body text,
  payload jsonb,
  created_at timestamptz not null default now()
);
create index wa_messages_phone_idx on public.wa_messages(phone, created_at desc);

-- When each number last wrote to us. WhatsApp allows free-form replies for 24 hours after that;
-- outside the window the bot must use an approved message template.
create table public.wa_contacts (
  phone text primary key,
  last_inbound_at timestamptz not null default now()
);

-- ---------- Access rules ----------
create or replace function public.is_farm_member(f uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.farm_members m where m.farm_id = f and m.user_id = auth.uid());
$$;

create or replace function public.is_farm_manager(f uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.farm_members m
    where m.farm_id = f and m.user_id = auth.uid() and m.role in ('owner', 'manager')
  );
$$;

alter table public.farms enable row level security;
alter table public.farm_members enable row level security;
alter table public.houses enable row level security;
alter table public.flocks enable row level security;
alter table public.daily_logs enable row level security;
alter table public.pending_entries enable row level security;
alter table public.alerts enable row level security;
alter table public.vaccinations enable row level security;
alter table public.wa_messages enable row level security;
alter table public.wa_contacts enable row level security;

create policy "members read their farm" on public.farms for select using (public.is_farm_member(id));
create policy "members read the team" on public.farm_members for select using (public.is_farm_member(farm_id));
create policy "members read houses" on public.houses for select using (public.is_farm_member(farm_id));
create policy "members read flocks" on public.flocks for select using (public.is_farm_member(farm_id));
create policy "members read logs" on public.daily_logs for select using (public.is_farm_member(farm_id));
create policy "members read vaccinations" on public.vaccinations for select using (public.is_farm_member(farm_id));
create policy "members read alerts" on public.alerts for select using (public.is_farm_member(farm_id));
-- Marking an alert handled goes through handle_alert() below, so no direct update policy is needed.
-- pending_entries, wa_messages and wa_contacts have no policies: only the bot (service role) reads them.

-- Link a signed-in person to the farms that list their phone number.
create or replace function public.claim_memberships()
returns int language plpgsql security definer set search_path = public as $$
declare
  my_phone text;
  n int;
begin
  select phone into my_phone from auth.users where id = auth.uid();
  if my_phone is null or my_phone = '' then
    return 0;
  end if;
  update public.farm_members
     set user_id = auth.uid()
   where phone = regexp_replace(my_phone, '\D', '', 'g') and user_id is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- An owner or manager marks an alert handled, with an optional note.
create or replace function public.handle_alert(alert_id uuid, note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  f uuid;
begin
  select farm_id into f from public.alerts where id = alert_id;
  if f is null or not public.is_farm_manager(f) then
    raise exception 'not allowed';
  end if;
  update public.alerts
     set status = 'handled', handled_note = nullif(trim(note), ''), handled_by = auth.uid(), handled_at = now()
   where id = alert_id;
end;
$$;

revoke all on function public.claim_memberships() from public, anon;
revoke all on function public.handle_alert(uuid, text) from public, anon;
grant execute on function public.claim_memberships() to authenticated;
grant execute on function public.handle_alert(uuid, text) to authenticated;
grant execute on function public.is_farm_member(uuid) to authenticated;
grant execute on function public.is_farm_manager(uuid) to authenticated;

-- ---------- Photos ----------
insert into storage.buckets (id, name, public) values ('farm-photos', 'farm-photos', false)
on conflict (id) do nothing;

-- Photos live under <farm_id>/<date>/<file>; members of that farm can view them.
create policy "members read farm photos" on storage.objects for select
  using (
    bucket_id = 'farm-photos'
    and (storage.foldername(name))[1] in (
      select m.farm_id::text from public.farm_members m where m.user_id = auth.uid()
    )
  );

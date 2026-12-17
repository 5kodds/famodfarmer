-- Service health (16 Dec 2026). Meta blocked the WhatsApp API on 10 Dec and nothing told us for 6 days.
-- service_health: one row per service with its current state. service_events: a lasting record of failures and
-- outages (function logs on the free plan only last about a day). Both are for the service role only.

create table public.service_health (
  service text primary key,
  status text not null default 'ok' check (status in ('ok', 'down')),
  consecutive_failures int not null default 0,
  down_since timestamptz,
  alerted_at timestamptz,
  last_ok_at timestamptz,
  version bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.service_health (service) values ('whatsapp');

create table public.service_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  service text not null default 'whatsapp',
  -- send_failed, health_check_failed, went_down, recovered, still_down_remind, team_alert_failed
  kind text not null,
  -- where it happened: whatsapp-webhook, daily-jobs, auth-whatsapp-code, app-log
  source text,
  failure_kind text check (failure_kind in ('blocking', 'service', 'recipient')),
  code int,
  subcode int,
  -- Meta's error message, cut to 300 characters. Never a phone number or a token.
  detail text
);
create index service_events_recent on public.service_events (service, created_at desc);

alter table public.service_health enable row level security;
alter table public.service_events enable row level security;
-- No policies: only the service role (edge functions) reads or writes these.

-- What the sign-in page may know: is WhatsApp down, and since when. Nothing else.
create or replace function public.whatsapp_status()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('down', status = 'down', 'since', down_since)
  from public.service_health where service = 'whatsapp';
$$;
revoke all on function public.whatsapp_status() from public;
grant execute on function public.whatsapp_status() to anon, authenticated, service_role;

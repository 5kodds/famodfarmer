-- Weekly owner summaries (PRD F10): one row per farm per week, written before sending,
-- so a retried or repeated hourly run never sends the same summary twice.
create table public.weekly_summaries (
  farm_id uuid not null references public.farms(id) on delete cascade,
  week_end date not null,
  sent_to int not null default 0,
  created_at timestamptz not null default now(),
  primary key (farm_id, week_end)
);
alter table public.weekly_summaries enable row level security;
-- No policies: only the scheduled job (service role) reads or writes it.

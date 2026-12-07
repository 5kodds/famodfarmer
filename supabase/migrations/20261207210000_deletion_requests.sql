-- "Delete my data" requests sent to the bot on WhatsApp (privacy policy: carried out within 30 days).
create table public.deletion_requests (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  member_id uuid references public.farm_members(id) on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
alter table public.deletion_requests enable row level security;
-- No policies: only the bot (service role) and the people running FamodFarmer read this table.

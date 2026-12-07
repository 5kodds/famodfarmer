-- Run the daily-jobs function at five past every hour. It decides per farm, on the farm's clock,
-- whether it's time to send reminders or check for missed logs.
-- The shared secret lives in Vault: select vault.create_secret('<same value as CRON_SECRET>', 'cron_secret');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'famodfarmer-daily-jobs',
  '5 * * * *',
  $$
  select net.http_post(
    url := 'https://tanbghqwvkjwgrcgawlx.supabase.co/functions/v1/daily-jobs',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  ) where exists (select 1 from vault.decrypted_secrets where name = 'cron_secret');
  $$
);

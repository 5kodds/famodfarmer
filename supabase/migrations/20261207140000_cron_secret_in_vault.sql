-- The hourly schedule and the daily-jobs function share a secret that never leaves the database:
-- pg_cron sends it from Vault, and the function asks the database whether what it received matches.
create or replace function public.cron_secret_ok(given text)
returns boolean language sql stable security definer set search_path = public, vault as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'cron_secret' and decrypted_secret = given);
$$;
revoke all on function public.cron_secret_ok(text) from public, anon, authenticated;
grant execute on function public.cron_secret_ok(text) to service_role;

-- Generate the secret once (32 random bytes), unless it already exists.
select vault.create_secret(encode(gen_random_bytes(32), 'hex'), 'cron_secret', 'Shared by the hourly schedule and the daily-jobs function')
where not exists (select 1 from vault.secrets where name = 'cron_secret');

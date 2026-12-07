-- Running totals per flock, so the app can show birds alive without loading every log since the flock arrived.
-- security_invoker: the view follows the caller's row-level security on daily_logs.
create view public.flock_totals with (security_invoker = true) as
select flock_id, coalesce(sum(dead), 0)::int as dead_total, count(*)::int as days_logged, max(log_date) as last_log_date
from public.daily_logs
where flock_id is not null
group by flock_id;

grant select on public.flock_totals to authenticated;

import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageTitle } from '../components/Shell.tsx';
import { Icon } from '../components/Icon.tsx';
import { FlockList } from './Flocks.tsx';
import { Compare } from './Compare.tsx';
import { Vaccines } from './Vaccines.tsx';
import type { ApplyChange } from '../components/SaveSheet.tsx';
import { birdsAlive, clock, fmt, shortDate, today } from '../lib/stats.ts';
import { loadedSince } from '../lib/data.ts';
import {
  addMonths, fetchMonth, firstLogDate, groupByDay, monthLabel, monthOf, monthRange, sourceLabel, totals, type Month
} from '../lib/history.ts';
import type { Dashboard, LogRow } from '../lib/types.ts';

type Tab = 'logs' | 'flocks' | 'vaccines' | 'compare';
const TABS: Tab[] = ['logs', 'flocks', 'vaccines', 'compare'];
const TAB_LABEL: Record<Tab, string> = { logs: 'Logs', flocks: 'Flocks', vaccines: 'Vaccines', compare: 'Compare' };

/** Every log in one place, any month back to the first, each flock's trend, vaccines, and this period against the last. */
export function Records({ d, online, apply, onSaved }: { d: Dashboard; online: boolean; apply: ApplyChange; onSaved: () => void }) {
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab') as Tab | null;
  const tab: Tab = asked && TABS.includes(asked) ? asked : 'logs';
  const birds = d.flocks.reduce((s, f) => s + birdsAlive(f), 0);
  const select = (t: Tab) => setParams(t === 'logs' ? {} : { tab: t }, { replace: true });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const step = e.key === 'ArrowRight' ? 1 : TABS.length - 1;
      const next = TABS[(TABS.indexOf(tab) + step) % TABS.length];
      select(next);
      document.getElementById(`records-tab-${next}`)?.focus();
    }
  };

  return (
    <>
      <PageTitle lead="Farm" strong="records" meta={`${d.flocks.length} active ${d.flocks.length === 1 ? 'flock' : 'flocks'} · ${fmt(birds)} birds`} />
      <div className="ods-tabs ff-tabs-4" role="tablist" aria-label="Records" onKeyDown={onKey}>
        {TABS.map((t) => (
          <button key={t} id={`records-tab-${t}`} className="ods-tabs__tab" role="tab" type="button"
            aria-selected={tab === t} aria-controls={`records-panel-${t}`} tabIndex={tab === t ? 0 : -1}
            onClick={() => select(t)}>
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>
      <div className="ods-tabs__panel ff-panel" role="tabpanel" id={`records-panel-${tab}`} aria-labelledby={`records-tab-${tab}`} tabIndex={0}>
        {tab === 'logs' ? <LogHistory d={d} /> : tab === 'flocks' ? <FlockList d={d} />
          : tab === 'vaccines' ? <Vaccines d={d} online={online} apply={apply} onSaved={onSaved} /> : <Compare d={d} />}
      </div>
    </>
  );
}

type Load = { status: 'loading' } | { status: 'ready'; logs: LogRow[]; offline: boolean } | { status: 'error' };

function LogHistory({ d }: { d: Dashboard }) {
  const thisMonth = monthOf(today(d));
  const [month, setMonth] = useState<Month>(thisMonth);
  const [pen, setPen] = useState('all');
  const [first, setFirst] = useState<string | null>(null);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  // How far back the picker goes: the farm's first log.
  useEffect(() => {
    const oldestHere = d.logs.length ? d.logs[d.logs.length - 1].date : null;
    if (d.demo) { setFirst(oldestHere); return; }
    let live = true;
    firstLogDate(d.farm.id).then((f) => live && setFirst(f ?? oldestHere)).catch(() => live && setFirst(oldestHere));
    return () => { live = false; };
  }, [d.farm.id, d.demo, d.logs]);
  const firstMonth = first ? monthOf(first) : thisMonth;

  // The dashboard already holds the last 30 days (with logs still waiting for signal); older months come from the server.
  useEffect(() => {
    const { from, to } = monthRange(month);
    const inDashboard = d.logs.filter((l) => l.date >= from && l.date < to);
    if (d.demo || from >= loadedSince()) {
      setLoad({ status: 'ready', logs: inDashboard, offline: false });
      return;
    }
    let live = true;
    setLoad({ status: 'loading' });
    fetchMonth(d.farm.id, month)
      .then(({ logs, offline }) => {
        if (!live) return;
        const waiting = inDashboard.filter((l) => l.pending);
        setLoad({ status: 'ready', logs: [...waiting, ...logs], offline });
      })
      .catch(() => live && setLoad({ status: 'error' }));
    return () => { live = false; };
  }, [month, d.logs, d.demo, d.farm.id, attempt]);

  const penName = useMemo(() => new Map(d.houses.map((h) => [h.id, h.name])), [d.houses]);
  const logs = load.status === 'ready' ? load.logs.filter((l) => pen === 'all' || l.houseId === pen) : [];
  const sum = totals(logs);
  const days = groupByDay(logs, d.houses.map((h) => h.id));
  const label = monthLabel(month);

  return (
    <div className="ff-history">
      <div className="ff-history__controls">
        <div className="ff-month">
          <button className="ods-icon-button" data-variant="secondary" type="button" aria-label="Previous month"
            disabled={month <= firstMonth} onClick={() => setMonth(addMonths(month, -1))}>
            <Icon name="left" />
          </button>
          <div className="ods-input">
            <input type="month" aria-label="Month" value={month} min={firstMonth} max={thisMonth}
              onChange={(e) => e.target.value && setMonth(e.target.value > thisMonth ? thisMonth : e.target.value)} />
          </div>
          <button className="ods-icon-button" data-variant="secondary" type="button" aria-label="Next month"
            disabled={month >= thisMonth} onClick={() => setMonth(addMonths(month, 1))}>
            <Icon name="right" />
          </button>
        </div>
        <div className="ods-select">
          <select aria-label="Pen" value={pen} onChange={(e) => setPen(e.target.value)}>
            <option value="all">All pens</option>
            {d.houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </div>
      </div>

      <section className="ods-card" aria-labelledby="month-title">
        <h2 className="ods-card__title ff-card-title" id="month-title">{label}{pen === 'all' ? '' : ` · ${penName.get(pen)}`}</h2>
        <dl className="ff-figures">
          <div><dt>Logs</dt><dd>{load.status === 'ready' ? fmt(sum.logs) : '—'}</dd></div>
          <div><dt>Deaths</dt><dd>{fmt(sum.dead)}</dd></div>
          <div><dt>Feed</dt><dd>{sum.feedBags === null ? '—' : `${fmt(sum.feedBags, 1)} bags`}</dd></div>
          <div><dt>Eggs</dt><dd>{fmt(sum.eggs)}</dd></div>
        </dl>
      </section>

      {load.status === 'ready' && load.offline && (
        <div className="ods-alert" data-variant="info">
          <div className="ods-alert__content">
            <p className="ods-alert__body">No signal. This is the copy of {label} saved on this phone.</p>
          </div>
        </div>
      )}

      {load.status === 'loading' && (
        <div className="ods-card" aria-busy="true">
          <span className="ods-spinner" role="status"><span className="ods-spinner__label">Loading {label}</span></span>
        </div>
      )}

      {load.status === 'error' && (
        <div className="ods-alert" data-variant="warning" role="alert">
          <div className="ods-alert__content">
            <p className="ods-alert__title">Can't load {label}</p>
            <p className="ods-alert__body">Older months need signal the first time you open them.</p>
            <div className="ods-alert__actions">
              <button className="ods-button" data-variant="secondary" data-size="sm" type="button" onClick={() => setAttempt((a) => a + 1)}>
                <span className="ods-button__label">Try again</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {load.status === 'ready' && days.length === 0 && (
        <div className="ods-empty-state">
          <h3 className="ods-empty-state__title">No logs in {label}</h3>
          <p className="ods-empty-state__body">
            {month <= firstMonth ? 'This farm has no earlier logs.' : 'Use the arrows to look at another month.'}
          </p>
        </div>
      )}

      {days.map((day) => (
        <section className="ods-card ff-day" key={day.date} aria-labelledby={`day-${day.date}`}>
          <header className="ff-day__head">
            <h3 className="ff-day__title" id={`day-${day.date}`}>{shortDate(day.date, d.farm.timezone)}</h3>
            <span className="ff-row__meta">
              {pen === 'all' ? `${day.logs.length} of ${d.houses.length} ${d.houses.length === 1 ? 'pen' : 'pens'}` : ''}
            </span>
          </header>
          <ul className="ff-logs">
            {day.logs.map((l) => (
              <LogItem key={`${l.houseId}-${l.date}`} log={l} pen={penName.get(l.houseId) ?? 'Removed pen'} tz={d.farm.timezone} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function LogItem({ log, pen, tz }: { log: LogRow; pen: string; tz: string }) {
  return (
    <li className="ff-log">
      <div className="ff-log__head">
        <span className="ff-log__pen">{pen}</span>
        {log.pending && <span className="ods-badge" data-variant="warning">Waiting for signal</span>}
      </div>
      <p className="ff-log__meta">
        {log.loggedBy ?? '—'} · {log.pending ? 'not sent yet' : clock(log.updatedAt, tz)} · {sourceLabel(log.source)}
      </p>
      <dl className="ff-log__nums">
        <div><dt>Dead</dt><dd>{fmt(log.dead)}</dd></div>
        <div><dt>Feed</dt><dd>{log.feedBags === null ? '—' : `${fmt(log.feedBags, 1)} bags`}</dd></div>
        <div><dt>Eggs</dt><dd>{fmt(log.eggs)}</dd></div>
        {log.waterLitres !== null && <div><dt>Water</dt><dd>{fmt(log.waterLitres)} L</dd></div>}
      </dl>
      {log.notes && <p className="ff-log__notes">{log.notes}</p>}
    </li>
  );
}

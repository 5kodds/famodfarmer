import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, flockAgeDays, fmt, today } from '../lib/stats.ts';
import { loadedSince } from '../lib/data.ts';
import { fetchLastBatch, fetchRange, type PastFlock } from '../lib/history.ts';
import {
  compare, daysIn, FIGURE_LABEL, FIGURES, periods, read, readBatch, sentence, shortfall, show, SPAN_LABEL, SPANS,
  type Comparison, type Figure, type Span
} from '../lib/compare.ts';
import type { Dashboard, FlockRow, LogRow } from '../lib/types.ts';

type Load =
  | { status: 'loading' }
  | { status: 'ready'; logs: LogRow[]; offline: boolean; last?: PastFlock | null; lastLogs?: LogRow[] }
  | { status: 'error' };

const KIND = { layer: 'Layers', broiler: 'Broilers' } as const;
const dayName = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

/** Records → Compare (PRD F17): one figure for one pen, this period against the one before. */
export function Compare({ d }: { d: Dashboard }) {
  const pens = d.houses
    .map((h) => ({ h, f: d.flocks.find((f) => f.houseId === h.id) }))
    .filter((x): x is { h: typeof x.h; f: FlockRow } => !!x.f);
  const [penId, setPenId] = useState(pens[0]?.h.id ?? '');
  const pen = pens.find((p) => p.h.id === penId) ?? pens[0];
  const kind = pen?.f.kind ?? 'layer';
  const [figure, setFigure] = useState<Figure>(FIGURES[kind][0]);
  const [span, setSpan] = useState<Span>('week');
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const day = today(d);

  // A layer figure picked on a broiler pen (or the other way round) falls back to the first that fits.
  const fig = FIGURES[kind].includes(figure) ? figure : FIGURES[kind][0];
  const sp = SPANS[kind].includes(span) ? span : 'week';
  const batchFig = fig === 'deaths' || fig === 'feedPerBird' ? fig : 'deaths';

  useEffect(() => {
    if (!pen) return;
    let live = true;
    const pending = d.logs.filter((l) => l.pending);
    const from = sp === 'batch' ? pen.f.startDate : periods(sp, day).before.from;
    const fromDashboard = d.demo || from >= loadedSince();
    setLoad({ status: 'loading' });
    const logsP = fromDashboard
      ? Promise.resolve({ logs: d.logs, offline: false })
      : fetchRange(d.farm.id, from, day).then((r) => ({ ...r, logs: [...pending, ...r.logs] }));
    const lastP: Promise<{ last: PastFlock | null; lastLogs: LogRow[] } | null> = sp !== 'batch'
      ? Promise.resolve(null)
      : d.demo
        ? Promise.resolve({ last: null, lastLogs: [] })
        : fetchLastBatch(d.farm.id, pen.f.houseId, pen.f.startDate).then(async (last) => {
          if (!last) return { last, lastLogs: [] };
          const age = flockAgeDays(pen.f, day);
          const r = await fetchRange(d.farm.id, last.startDate, addDays(last.startDate, age));
          return { last, lastLogs: r.logs };
        });
    Promise.all([logsP, lastP])
      .then(([l, b]) => live && setLoad({ status: 'ready', logs: l.logs, offline: l.offline, ...(b ?? {}) }))
      .catch(() => live && setLoad({ status: 'error' }));
    return () => { live = false; };
  }, [pen?.h.id, pen?.f.startDate, sp, day, d.logs, d.demo, d.farm.id, attempt]);

  const result = useMemo(() => {
    if (!pen || load.status !== 'ready') return null;
    if (sp === 'batch') {
      if (!load.last) return { none: true as const };
      const age = flockAgeDays(pen.f, day);
      const lastFlock: FlockRow = { ...load.last, breed: null, deadTotal: 0 };
      const c = compare(batchFig, 'batch', readBatch(batchFig, pen.f, load.logs, age), readBatch(batchFig, lastFlock, load.lastLogs ?? [], age));
      const labels = { now: `this batch`, before: `for the last batch at day ${age}` };
      const short = { now: `This batch, day ${age}`, before: `Last batch, day ${age}` };
      return { c, labels, short, beforeDays: age + 1, week: null };
    }
    const p = periods(sp, day);
    const c = compare(fig, sp, read(fig, pen.f, load.logs, p.now), read(fig, pen.f, load.logs, p.before));
    return {
      c, labels: { now: p.now.label, before: p.before.label }, short: { now: p.now.short, before: p.before.short },
      beforeDays: daysIn(p.before), week: sp === 'week' ? p : null
    };
  }, [pen, load, sp, fig, batchFig, day]);

  if (!pen) {
    return (
      <div className="ods-empty-state">
        <h3 className="ods-empty-state__title">No flocks to compare</h3>
        <p className="ods-empty-state__body">Add a flock to a pen first.</p>
        <div className="ods-empty-state__actions">
          <Link className="ods-button" data-variant="secondary" to="/farm"><span className="ods-button__label">Farm set-up</span></Link>
        </div>
      </div>
    );
  }

  const shownFig = sp === 'batch' ? batchFig : fig;
  const figures = sp === 'batch' ? (['deaths', 'feedPerBird'] as Figure[]) : FIGURES[kind];

  return (
    <div className="ff-history">
      <div className="ff-compare__controls">
        <div className="ods-select">
          <select aria-label="Pen" value={pen.h.id} onChange={(e) => setPenId(e.target.value)}>
            {pens.map((p) => <option key={p.h.id} value={p.h.id}>{p.h.name} · {KIND[p.f.kind]}</option>)}
          </select>
        </div>
        <div className="ods-chip-group" role="group" aria-label="Figure">
          {figures.map((f) => (
            <button key={f} type="button" className="ods-chip" aria-pressed={shownFig === f} onClick={() => setFigure(f)}>
              {FIGURE_LABEL[f]}
            </button>
          ))}
        </div>
        <div className="ods-chip-group" role="group" aria-label="Periods">
          {SPANS[kind].map((s) => (
            <button key={s} type="button" className="ods-chip" aria-pressed={sp === s} onClick={() => setSpan(s)}>
              {s === 'batch' ? 'This batch vs last, same age' : SPAN_LABEL[s]}
            </button>
          ))}
        </div>
      </div>

      {load.status === 'loading' && (
        <div className="ods-card" aria-busy="true">
          <span className="ods-spinner" role="status"><span className="ods-spinner__label">Loading logs to compare</span></span>
        </div>
      )}

      {load.status === 'error' && (
        <div className="ods-alert" data-variant="warning" role="alert">
          <div className="ods-alert__content">
            <p className="ods-alert__title">Can't load the logs to compare</p>
            <p className="ods-alert__body">Older logs need signal the first time you open them.</p>
            <div className="ods-alert__actions">
              <button className="ods-button" data-variant="secondary" data-size="sm" type="button" onClick={() => setAttempt((a) => a + 1)}>
                <span className="ods-button__label">Try again</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {load.status === 'ready' && load.offline && (
        <div className="ods-alert" data-variant="info">
          <div className="ods-alert__content">
            <p className="ods-alert__body">No signal. These are the logs saved on this phone.</p>
          </div>
        </div>
      )}

      {result && 'none' in result && (
        <div className="ods-empty-state">
          <h3 className="ods-empty-state__title">No earlier batch in {pen.h.name}</h3>
          <p className="ods-empty-state__body">Batch compare starts with the next batch in this pen. Compare weeks for now.</p>
          <div className="ods-empty-state__actions">
            <button className="ods-button" data-variant="secondary" type="button" onClick={() => setSpan('week')}>
              <span className="ods-button__label">Compare weeks</span>
            </button>
          </div>
        </div>
      )}

      {result && !('none' in result) && !result.c.change && (
        <div className="ods-empty-state">
          <h3 className="ods-empty-state__title">Not enough logs to compare</h3>
          <p className="ods-empty-state__body">{shortfall(result.c, result.short, result.beforeDays)}</p>
          {sp === 'week' && (
            <div className="ods-empty-state__actions">
              <button className="ods-button" data-variant="secondary" type="button" onClick={() => setSpan('month')}>
                <span className="ods-button__label">Compare months instead</span>
              </button>
            </div>
          )}
        </div>
      )}

      {result && !('none' in result) && result.c.change && (
        <Result c={result.c} pen={pen.h.name} labels={result.labels} short={result.short} week={result.week} />
      )}

      <p className="ff-compare__note">
        Compared as rates, so a flock that has lost birds is not made to look worse.
        {kind === 'broiler' ? ' Batches are compared at the same age.' : ''}
      </p>
    </div>
  );
}

const BADGE = { better: 'success', worse: 'danger', same: undefined, up: undefined, down: undefined } as const;
const WORD = { better: 'Better', worse: 'Worse', same: 'Same', up: 'Up', down: 'Down' } as const;

function Result({ c, pen, labels, short, week }: {
  c: Comparison; pen: string; labels: { now: string; before: string }; short: { now: string; before: string };
  week: ReturnType<typeof periods> | null;
}) {
  const change = c.change!;
  const value = (v: number | null) => (v === null ? '—' : show(c.figure, c.span, v));
  const perDay = c.figure === 'deaths' && c.span !== 'batch';
  const note = (birds: number | null) =>
    birds === null ? null : (
      <p className="ff-figures__note">{perDay ? 'a day · ' : ''}{fmt(birds)} {birds === 1 ? 'bird' : 'birds'} lost</p>
    );
  return (
    <section className="ods-card ff-compare" aria-labelledby="compare-verdict">
      <div className="ff-compare__head">
        <span className="ff-compare__delta">{change.text}</span>
        <span className="ods-badge" data-variant={BADGE[change.verdict]}>{WORD[change.verdict]}</span>
      </div>
      <p className="ff-compare__verdict" id="compare-verdict">{sentence(c, pen, labels)}</p>
      <dl className="ff-figures ff-figures--two">
        <div><dt>{short.now}</dt><dd>{value(c.now.value)}</dd>{note(c.now.birds)}</div>
        <div><dt>{short.before}</dt><dd>{value(c.before.value)}</dd>{note(c.before.birds)}</div>
      </dl>
      {week && <DayByDay c={c} week={week} />}
    </section>
  );
}

function DayByDay({ c, week }: { c: Comparison; week: ReturnType<typeof periods> }) {
  const cell = (m: Map<string, number>, date: string) => {
    const v = m.get(date);
    return v === undefined ? '—' : show(c.figure, c.span, v);
  };
  return (
    <div className="ods-table-wrap">
      <table className="ods-table">
        <caption className="ff-compare__caption">Day by day, {FIGURE_LABEL[c.figure].toLowerCase()}</caption>
        <thead>
          <tr><th scope="col">Day</th><th scope="col" className="ods-table__number">Last 7 days</th><th scope="col" className="ods-table__number">Same day, week before</th></tr>
        </thead>
        <tbody>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const now = addDays(week.now.from, i);
            const before = addDays(week.before.from, i);
            return (
              <tr key={now}>
                <th scope="row">{dayName(now)}</th>
                <td className="ods-table__number">{cell(c.now.daily, now)}</td>
                <td className="ods-table__number">{cell(c.before.daily, before)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

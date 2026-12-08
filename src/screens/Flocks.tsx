import { birdsAlive, flockAgeDays, fmt, houseSeries, penWeek, today } from '../lib/stats.ts';
import type { Dashboard, FlockRow, HouseRow } from '../lib/types.ts';

/** Each flock's trend over the last 14 days (PRD F7). Shown on the Records page's Flocks tab. */
export function FlockList({ d }: { d: Dashboard }) {
  const flocks = d.houses
    .map((h) => ({ house: h, flock: d.flocks.find((f) => f.houseId === h.id) }))
    .filter((x): x is { house: HouseRow; flock: FlockRow } => !!x.flock);

  return (
    <>
      {flocks.length === 0 && (
        <div className="ods-empty-state">
          <h2 className="ods-empty-state__title">No active flocks</h2>
          <p className="ods-empty-state__body">Flocks appear here once they are added to a pen.</p>
        </div>
      )}
      {flocks.map(({ house, flock }) => (
        <FlockCard key={flock.id} d={d} house={house} flock={flock} />
      ))}
    </>
  );
}

function FlockCard({ d, house, flock }: { d: Dashboard; house: HouseRow; flock: FlockRow }) {
  const day = today(d);
  const alive = birdsAlive(flock);
  const age = flockAgeDays(flock, day);
  const mortality = (flock.deadTotal / flock.birdsStart) * 100;
  const deaths = houseSeries(d, house.id, (l) => l.dead);
  const feed = houseSeries(d, house.id, (l) => l.feedKg, 7);
  const week = penWeek(d, house.id, alive);
  const avg = (xs: { value: number | null }[]) => {
    const v = xs.map((x) => x.value).filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const avgFeed = avg(feed);
  const titleId = `flock-${flock.id}`;

  return (
    <section className="ods-card ff-flock" aria-labelledby={titleId}>
      <header className="ff-flock__head">
        <h2 className="ods-card__title" id={titleId}>{house.name}</h2>
        <span className="ods-badge" data-variant="accent">{flock.kind === 'layer' ? 'Layers' : 'Broilers'}</span>
      </header>
      <p className="ff-flock__meta">
        {flock.breed ? `${flock.breed} · ` : ''}
        {flock.kind === 'broiler' ? `Day ${age}` : `Week ${Math.floor(age / 7)}`} · started {fmt(flock.birdsStart)} birds ·
        {' '}{fmt(mortality, 1)}% lost to date
      </p>

      <dl className="ff-figures">
        <div><dt>Birds alive</dt><dd>{fmt(alive)}</dd></div>
        {flock.kind === 'layer' && (
          <div><dt>Laying rate, 7 days</dt><dd>{week.layingRate === null ? '—' : `${fmt(week.layingRate, 1)}%`}</dd></div>
        )}
        {flock.kind === 'layer'
          ? <div><dt>Feed per egg</dt><dd>{week.feedPerEgg === null ? '—' : `${fmt(week.feedPerEgg)} g`}</dd></div>
          : <div><dt>Feed per bird</dt><dd>{avgFeed !== null && alive ? `${fmt((avgFeed * 1000) / alive)} g` : '—'}</dd></div>}
        <div>
          <dt>Deaths, 7 days</dt>
          <dd>{week.weekMortality === null ? '—' : `${fmt(week.weekMortality, 2)}%`}</dd>
          {week.weekDead !== null && <p className="ff-figures__note">{fmt(week.weekDead)} birds</p>}
        </div>
        {flock.kind === 'broiler' && <div><dt>Feed, 7-day avg</dt><dd>{fmt(avgFeed)} kg</dd></div>}
      </dl>

      <DeathChart houseName={house.name} series={deaths} />
    </section>
  );
}

/** Deaths per day, last 14 days. Today's bar is highlighted; every value is printed, so colour is never the only cue. */
function DeathChart({ houseName, series }: { houseName: string; series: { date: string; value: number | null }[] }) {
  const max = Math.max(1, ...series.map((s) => s.value ?? 0));
  const logged = series.filter((s) => s.value !== null);
  const total = logged.reduce((a, s) => a + (s.value ?? 0), 0);
  return (
    <figure className="ff-chart">
      <figcaption className="ff-chart__caption">Deaths per day, last 14 days</figcaption>
      <div
        className="ff-chart__bars"
        role="img"
        aria-label={`${houseName}: ${total} deaths over the last 14 days. ${series.map((s) => `${s.date.slice(5)}: ${s.value ?? 'no log'}`).join(', ')}.`}
      >
        {series.map((s, i) => (
          <div className="ff-chart__col" key={s.date} data-highlight={i === series.length - 1 ? '' : undefined}>
            <span className="ff-chart__value" aria-hidden="true">{s.value ?? ''}</span>
            <span
              className="ff-chart__bar"
              data-missing={s.value === null ? '' : undefined}
              style={{ blockSize: `${s.value === null ? 4 : Math.max(4, (s.value / max) * 64)}px` }}
              aria-hidden="true"
            />
          </div>
        ))}
      </div>
    </figure>
  );
}

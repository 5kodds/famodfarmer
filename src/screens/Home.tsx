import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon.tsx';
import { PageTitle } from '../components/Shell.tsx';
import { StatTile, type Sentiment } from '../components/StatTile.tsx';
import { BOT_NUMBER } from '../lib/supabase.ts';
import { birdsAlive, clock, farmTrend, feedPerBird, fmt, housesToday, shortDate, SOURCE_LABEL, today, type HouseState } from '../lib/stats.ts';
import type { Dashboard } from '../lib/types.ts';

const STATE_BADGE: Record<HouseState, { variant: string; word: string }> = {
  healthy: { variant: 'success', word: 'Healthy' },
  alert: { variant: 'danger', word: 'Alert' },
  watch: { variant: 'warning', word: 'Watch' },
  late: { variant: 'warning', word: 'Late' },
  not_yet: { variant: 'neutral', word: 'Not yet' },
  empty: { variant: 'neutral', word: 'Empty' }
};

/** Today's farm at a glance (PRD F7): the one place an absent owner checks each evening. */
export function Home({ d }: { d: Dashboard }) {
  const day = today(d);
  const houses = housesToday(d);
  const active = houses.filter((h) => h.flock);
  const logged = active.filter((h) => h.log);
  const birds = d.flocks.reduce((s, f) => s + birdsAlive(f), 0);
  const topAlert = d.alerts.find((a) => a.status === 'open' && a.severity === 'danger') ??
    d.alerts.find((a) => a.status === 'open' && a.severity === 'warning');

  const dead = farmTrend(d, (l) => l.dead);
  const hasLayers = d.flocks.some((f) => f.kind === 'layer');
  const layerHouses = d.flocks.filter((f) => f.kind === 'layer').map((f) => f.houseId);
  const eggs = farmTrend(d, (l) => l.eggs, layerHouses);
  const feedKind = hasLayers ? 'layer' : 'broiler';
  const feed = feedPerBird(d, feedKind);

  const deadSentiment: Sentiment =
    dead.today === null || dead.avg7 === null ? 'neutral'
      : dead.today >= Math.max(dead.avg7 * 2, dead.avg7 + 3) ? 'negative'
        : dead.today > dead.avg7 ? 'warning' : 'positive';
  const eggSentiment: Sentiment =
    eggs.today === null || eggs.avg7 === null ? 'neutral' : eggs.today < eggs.avg7 * 0.95 ? 'warning' : 'positive';
  const feedSentiment: Sentiment =
    feed.today === null || feed.avg7 === null ? 'neutral' : feed.today < feed.avg7 * 0.85 ? 'warning' : 'positive';

  const logHref = BOT_NUMBER ? `https://wa.me/${BOT_NUMBER}` : null;
  const late = active.filter((h) => h.state === 'late').map((h) => h.house.name);

  return (
    <>
      <PageTitle
        lead="Your flock,"
        strong="today"
        meta={`${shortDate(day, d.farm.timezone)} · ${active.length} ${active.length === 1 ? 'house' : 'houses'} · ${fmt(birds)} birds`}
      />

      <div className="ff-actions">
        {logHref ? (
          <a className="ods-button" data-size="lg" data-width="full" href={logHref} target="_blank" rel="noreferrer">
            <Icon name="log" className="ods-button__icon" />
            <span className="ods-button__label">Log today on WhatsApp</span>
          </a>
        ) : (
          <Link className="ods-button" data-size="lg" data-width="full" to="/farm#logging">
            <Icon name="log" className="ods-button__icon" />
            <span className="ods-button__label">Log today</span>
          </Link>
        )}
      </div>

      {topAlert && (
        <div className="ods-alert" data-variant={topAlert.severity === 'danger' ? 'danger' : 'warning'}>
          <div className="ods-alert__content">
            <p className="ods-alert__title">{topAlert.title}</p>
            <p className="ods-alert__body">{topAlert.body}</p>
            <p className="ods-alert__body"><Link className="ods-link" to="/alerts">See the alert</Link></p>
          </div>
        </div>
      )}

      <div className="ff-tiles">
        <StatTile
          label="Dead today"
          value={fmt(dead.today)}
          unit="birds"
          sentiment={deadSentiment}
          delta={dead.avg7 !== null ? <>{dead.today !== null && dead.today > dead.avg7 ? '▲' : '▼'} <span className="ods-stat__context">7-day avg {fmt(dead.avg7, 1)}</span></> : null}
          spoken={`Dead today, ${fmt(dead.today)} birds${dead.avg7 !== null ? `, against a 7-day average of ${fmt(dead.avg7, 1)}` : ''}.`}
        />
        {hasLayers ? (
          <StatTile
            label="Eggs today"
            value={fmt(eggs.today)}
            sentiment={eggSentiment}
            delta={eggs.avg7 !== null ? <>{eggs.today !== null && eggs.today >= eggs.avg7 ? '▲' : '▼'} <span className="ods-stat__context">7-day avg {fmt(eggs.avg7)}</span></> : null}
            spoken={`Eggs today, ${fmt(eggs.today)}${eggs.avg7 !== null ? `, against a 7-day average of ${fmt(eggs.avg7)}` : ''}.`}
          />
        ) : (
          <StatTile label="Birds alive" value={fmt(birds)} spoken={`Birds alive, ${fmt(birds)}.`} />
        )}
        <StatTile
          label={`Feed per ${feedKind === 'layer' ? 'layer' : 'bird'}`}
          value={fmt(feed.today)}
          unit="g"
          sentiment={feedSentiment}
          delta={feed.avg7 !== null ? <span className="ods-stat__context">7-day avg {fmt(feed.avg7)} g</span> : null}
          spoken={`Feed per ${feedKind} today, ${fmt(feed.today)} grams${feed.avg7 !== null ? `, against a 7-day average of ${fmt(feed.avg7)} grams` : ''}.`}
        />
        <StatTile
          label="Houses logged"
          value={String(logged.length)}
          unit={`of ${active.length}`}
          sentiment={late.length ? 'warning' : logged.length === active.length ? 'positive' : 'neutral'}
          delta={late.length ? `${late.join(', ')} not yet` : logged.length === active.length ? 'All logged' : null}
          spoken={`${logged.length} of ${active.length} houses logged today${late.length ? `. Still waiting for ${late.join(', ')}` : ''}.`}
        />
      </div>

      <section className="ods-card ff-list" data-size="sm" aria-labelledby="today-logs">
        <h2 className="ods-visually-hidden" id="today-logs">Today's logs</h2>
        <ul className="ff-rows">
          {houses.map(({ house, log, state }) => (
            <li className="ff-row" key={house.id}>
              <div className="ff-row__text">
                <span className="ff-row__title">{house.name}</span>
                <span className="ff-row__meta">
                  {log
                    ? `${log.loggedBy ?? 'Logged'} · ${SOURCE_LABEL[log.source]} · ${clock(log.updatedAt, d.farm.timezone)}`
                    : state === 'empty' ? 'No flock in this house' : `No log yet · reminder at ${d.farm.reminderTime}`}
                </span>
              </div>
              <span className="ods-badge" data-variant={STATE_BADGE[state].variant}>{STATE_BADGE[state].word}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

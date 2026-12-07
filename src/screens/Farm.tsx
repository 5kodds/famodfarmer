import { Icon } from '../components/Icon.tsx';
import { PageTitle } from '../components/Shell.tsx';
import { BOT_NUMBER } from '../lib/supabase.ts';
import { birdsAlive, fmt } from '../lib/stats.ts';
import type { Dashboard, Role } from '../lib/types.ts';

const ROLE: Record<Role, string> = { owner: 'Owner', manager: 'Manager', hand: 'Farm hand' };

const phone = (p: string) => (p.startsWith('234') ? `0${p.slice(3)}` : `+${p}`);

/** The farm's set-up: houses, team and how logging works. Read-only in this first version. */
export function Farm({ d, onSignOut }: { d: Dashboard; onSignOut: () => void }) {
  return (
    <>
      <PageTitle lead="Your" strong="farm" meta={[d.farm.name, d.farm.location].filter(Boolean).join(' · ')} />

      <section className="ods-card ff-list" data-size="sm" aria-labelledby="houses-h">
        <h2 className="ods-card__title ff-card-title" id="houses-h">Houses</h2>
        <ul className="ff-rows">
          {d.houses.map((h) => {
            const f = d.flocks.find((x) => x.houseId === h.id);
            return (
              <li className="ff-row" key={h.id}>
                <div className="ff-row__text">
                  <span className="ff-row__title">{h.name}</span>
                  <span className="ff-row__meta">{f ? `${f.kind === 'layer' ? 'Layers' : 'Broilers'} · ${fmt(birdsAlive(f))} birds` : 'Empty'}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="ods-card ff-list" data-size="sm" aria-labelledby="team-h">
        <h2 className="ods-card__title ff-card-title" id="team-h">Team</h2>
        <ul className="ff-rows">
          {d.members.map((m) => (
            <li className="ff-row" key={m.id}>
              <div className="ff-row__text">
                <span className="ff-row__title">{m.name}{m.isMe ? ' (you)' : ''}</span>
                <span className="ff-row__meta">{phone(m.phone)}</span>
              </div>
              <span className="ods-badge">{ROLE[m.role]}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="ods-card" data-size="sm" id="logging" aria-labelledby="logging-h">
        <h2 className="ods-card__title ff-card-title" id="logging-h">How logging works</h2>
        <ol className="ff-steps">
          <li>At {d.farm.reminderTime} each day, farm hands get a WhatsApp reminder.</li>
          <li>They send one voice note: house, deaths, feed and eggs. English or Pidgin.</li>
          <li>FamodFarmer reads it back. They reply 1 to save or 2 to fix it.</li>
          <li>If a number looks wrong, you get an alert here and on WhatsApp.</li>
        </ol>
        {BOT_NUMBER && (
          <p className="ff-row__meta">
            <Icon name="chat" size={14} /> FamodFarmer on WhatsApp: <a className="ods-link" href={`https://wa.me/${BOT_NUMBER}`}>+{BOT_NUMBER}</a>
          </p>
        )}
      </section>

      {!d.demo && (
        <div className="ff-actions">
          <button className="ods-button" data-variant="secondary" type="button" onClick={onSignOut}>
            <Icon name="logout" className="ods-button__icon" />
            <span className="ods-button__label">Sign out</span>
          </button>
        </div>
      )}
    </>
  );
}

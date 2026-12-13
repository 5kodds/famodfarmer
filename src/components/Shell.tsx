import { NavLink } from 'react-router-dom';
import type { ReactNode } from 'react';
import { Icon, Mark, type IconName } from './Icon.tsx';
import { clock } from '../lib/stats.ts';
import type { Dashboard } from '../lib/types.ts';
import { leaveDemo, supabase } from '../lib/supabase.ts';

const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/log', label: 'Log', icon: 'log' },
  { to: '/records', label: 'Records', icon: 'records' },
  { to: '/alerts', label: 'Alerts', icon: 'alert' },
  { to: '/farm', label: 'Farm', icon: 'farm' }
];

/** ODS app shell: sidebar from 768 px, floating bottom bar on phones. */
export function Shell({ d, online, waiting = 0, children }: { d: Dashboard; online: boolean; waiting?: number; children: ReactNode }) {
  const openAlerts = d.alerts.filter((a) => a.status === 'open' && a.severity !== 'info').length;
  return (
    <div className="ods-shell">
      <a className="ods-shell__skip" href="#main">Skip to content</a>
      <nav className="ods-sidebar" id="ff-nav" aria-label="Main">
        <div className="ods-sidebar__brand">
          <Mark size={28} />
          <span className="ods-sidebar__brand-name">FamodFarmer</span>
        </div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end className="ods-sidebar__item">
            <Icon name={n.icon} className="ods-sidebar__icon" />
            <span className="ods-sidebar__label">{n.label}</span>
            {n.to === '/alerts' && openAlerts > 0 && <span className="ods-sidebar__count">{openAlerts}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="ods-shell__main">
        <main className="ods-shell__content" id="main" tabIndex={-1}>
          <div className="ff-topbar">
            <Mark size={32} />
            <span className="ff-topbar__farm">{d.farm.name}</span>
            <SyncChip d={d} online={online} waiting={waiting} />
          </div>
          {d.demo && supabase && (
            <div className="ods-alert ff-demo-note" data-variant="info">
              <div className="ods-alert__content">
                <p className="ods-alert__title">This is a sample farm</p>
                <p className="ods-alert__body">The numbers are made up, and nothing you change is saved.</p>
                <div className="ods-alert__actions">
                  <button className="ods-button" data-variant="secondary" data-size="sm" type="button" onClick={leaveDemo}>
                    <span className="ods-button__label">Sign in to your farm</span>
                  </button>
                </div>
              </div>
            </div>
          )}
          {children}
        </main>
      </div>
      <nav className="ods-bottom-bar" aria-label="Main" data-labels="visible">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end className="ods-bottom-bar__item">
            <Icon name={n.icon} />
            <span className="ods-bottom-bar__label">{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function SyncChip({ d, online, waiting }: { d: Dashboard; online: boolean; waiting: number }) {
  const time = clock(d.syncedAt, d.farm.timezone);
  if (d.demo) {
    return <span className="ods-badge" data-variant="accent">Sample data</span>;
  }
  if (waiting > 0) {
    return (
      <NavLink to="/log" className="ff-chip" data-offline>
        <Icon name="offline" size={14} />{waiting} {waiting === 1 ? 'log' : 'logs'} waiting
      </NavLink>
    );
  }
  return online ? (
    <span className="ff-chip"><Icon name="sync" size={14} />Synced {time}</span>
  ) : (
    // Offline is a normal state: neutral when nothing is waiting (design system 1.1, decision D2).
    <span className="ff-chip"><Icon name="offline" size={14} />Offline · {time}</span>
  );
}

export function PageTitle({ lead, strong, meta }: { lead: string; strong: string; meta?: ReactNode }) {
  return (
    <div className="ff-title">
      <h1 className="ff-title__text">
        {lead} <strong>{strong}</strong>
      </h1>
      {meta && <p className="ff-title__meta">{meta}</p>}
    </div>
  );
}

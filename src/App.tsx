import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { Shell } from './components/Shell.tsx';
import { cachedDashboard, clearCache, loadDashboard, markAlertHandled } from './lib/data.ts';
import { demoDashboard } from './lib/demo.ts';
import { applyLocal, localId, send, type Change } from './lib/setup.ts';
import { flushOutbox, queueLog, readOutbox, withQueued, type QueuedLog } from './lib/outbox.ts';
import type { AppLogInput } from '../supabase/functions/_shared/core/applog.ts';
import { Log } from './screens/Log.tsx';
import { DEMO, supabase } from './lib/supabase.ts';
import type { Dashboard } from './lib/types.ts';
import { Alerts } from './screens/Alerts.tsx';
import { Farm } from './screens/Farm.tsx';
import { Records } from './screens/Records.tsx';
import { Home } from './screens/Home.tsx';
import { SignIn } from './screens/SignIn.tsx';

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    addEventListener('online', up);
    addEventListener('offline', down);
    return () => {
      removeEventListener('online', up);
      removeEventListener('offline', down);
    };
  }, []);
  return online;
}

type State =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'no-farm' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; d: Dashboard };

export function App() {
  const online = useOnline();
  const [session, setSession] = useState<Session | null | undefined>(DEMO ? null : undefined);
  const [state, setState] = useState<State>(() => (DEMO ? { kind: 'ready', d: demoDashboard() } : { kind: 'loading' }));
  const [queued, setQueued] = useState<QueuedLog[]>(() => (DEMO ? [] : readOutbox()));

  // Logs typed in the app wait on the phone; keep the list in step with storage.
  useEffect(() => {
    const sync = () => setQueued(readOutbox());
    addEventListener('ff-outbox', sync);
    addEventListener('storage', sync);
    return () => {
      removeEventListener('ff-outbox', sync);
      removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (DEMO || !supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(async () => {
    if (DEMO) return;
    try {
      const d = await loadDashboard();
      setState(d ? { kind: 'ready', d } : { kind: 'no-farm' });
    } catch (e) {
      // No signal: keep showing the last copy saved on the phone.
      const cached = cachedDashboard();
      if (cached) setState({ kind: 'ready', d: cached });
      else setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  useEffect(() => {
    if (DEMO || session === undefined) return;
    if (session === null) {
      setState({ kind: 'signed-out' });
      return;
    }
    const cached = cachedDashboard();
    if (cached) setState({ kind: 'ready', d: cached });
    refresh();
  }, [session, refresh]);

  // Send waiting logs, then fetch again, when the signal comes back or the app comes to the front.
  const sync = useCallback(async () => {
    try {
      await flushOutbox();
    } finally {
      await refresh();
    }
  }, [refresh]);

  useEffect(() => {
    if (DEMO || !session) return;
    const onVisible = () => document.visibilityState === 'visible' && sync();
    if (online) sync();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [online, session, sync]);

  const handle = async (id: string, note: string) => {
    if (state.kind !== 'ready') return;
    if (!state.d.demo) await markAlertHandled(id, note);
    const alerts = state.d.alerts.map((a) =>
      a.id === id ? { ...a, status: 'handled' as const, handledNote: note.trim() || null } : a
    );
    setState({ kind: 'ready', d: { ...state.d, alerts } });
  };

  // Farm set-up changes: sent to the database, or kept on the phone for the sample farm.
  const apply = useCallback(async (c: Change): Promise<string | null> => {
    if (state.kind !== 'ready') return null;
    if (state.d.demo) {
      const id = localId();
      setState((prev) => (prev.kind === 'ready' ? { kind: 'ready', d: applyLocal(prev.d, c, id) } : prev));
      return id;
    }
    return send(c, state.d.farm.id);
  }, [state]);

  // A log typed in the app: on the sample farm it goes straight in; otherwise it queues and sends when it can.
  const logInApp = (l: AppLogInput) => {
    if (state.kind !== 'ready') return;
    if (state.d.demo) {
      const d = state.d;
      const row = {
        houseId: l.houseId, date: l.date, dead: l.dead, feedBags: l.feedBags,
        feedKg: l.feedBags === null ? null : l.feedBags * d.farm.feedBagKg, waterLitres: l.waterLitres, eggs: l.eggs,
        notes: l.notes, source: 'app_form' as const, loggedBy: d.members.find((m) => m.isMe)?.name ?? null,
        updatedAt: new Date().toISOString()
      };
      const logs = [row, ...d.logs.filter((x) => !(x.houseId === l.houseId && x.date === l.date))];
      setState({ kind: 'ready', d: { ...d, logs } });
      return;
    }
    queueLog(l);
    if (online) sync();
  };

  const signOut = async () => {
    clearCache();
    await supabase?.auth.signOut();
  };

  if (state.kind === 'signed-out') return <SignIn />;
  if (state.kind === 'loading') {
    return (
      <main className="ff-center" id="main">
        <span className="ods-spinner" role="status"><span className="ods-spinner__label">Loading your farm</span></span>
      </main>
    );
  }
  if (state.kind === 'no-farm' || state.kind === 'error') {
    return (
      <main className="ff-center" id="main">
        <div className="ods-empty-state">
          <h1 className="ods-empty-state__title">
            {state.kind === 'no-farm' ? "Your number isn't on a farm yet" : "We couldn't load your farm"}
          </h1>
          <p className="ods-empty-state__body">
            {state.kind === 'no-farm'
              ? 'Ask the farm owner to add your phone number, then sign in again.'
              : 'Check your signal and try again.'}
          </p>
          <div className="ods-empty-state__actions">
            <button className="ods-button" type="button" onClick={state.kind === 'no-farm' ? signOut : refresh}>
              <span className="ods-button__label">{state.kind === 'no-farm' ? 'Sign out' : 'Try again'}</span>
            </button>
          </div>
        </div>
      </main>
    );
  }

  const d = state.d.demo ? state.d : withQueued(state.d, queued, state.d.members.find((m) => m.isMe)?.name ?? null);
  const waiting = queued.filter((q) => !q.error).length;
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <Shell d={d} online={online} waiting={waiting}>
        <Routes>
          <Route path="/" element={<Home d={d} />} />
          <Route path="/log" element={<Log d={d} online={online} queued={queued} onQueue={logInApp} />} />
          <Route path="/records" element={<Records d={d} />} />
          <Route path="/flocks" element={<Navigate to="/records?tab=flocks" replace />} />
          <Route path="/alerts" element={<Alerts d={d} onHandle={handle} />} />
          <Route path="/farm" element={<Farm d={d} online={online || d.demo} apply={apply} onSaved={refresh} onSignOut={signOut} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </BrowserRouter>
  );
}

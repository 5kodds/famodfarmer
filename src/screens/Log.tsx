import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Field } from '../components/Sheet.tsx';
import { PageTitle } from '../components/Shell.tsx';
import { appLogProblems, type AppLogField, type AppLogInput } from '../../supabase/functions/_shared/core/applog.ts';
import { dropLog, newClientId, type QueuedLog } from '../lib/outbox.ts';
import { addDays, fmt, shortDate, SOURCE_LABEL, today } from '../lib/stats.ts';
import type { Dashboard, LogRow } from '../lib/types.ts';

const EGGS_PER_CRATE = 30;

/** "" → null (not mentioned); anything else → a number, or NaN so the check can complain. */
const parse = (s: string): number | null => (s.trim() === '' ? null : Number(s.replace(/,/g, '')));

function describe(l: Pick<LogRow, 'dead' | 'feedBags' | 'eggs'> & { feedKg?: number | null }): string {
  const parts = [
    l.dead !== null ? `${fmt(l.dead)} dead` : null,
    l.feedBags !== null ? `${fmt(l.feedBags, 1)} bags` : l.feedKg != null ? `${fmt(l.feedKg)} kg feed` : null,
    l.eggs !== null ? `${fmt(l.eggs)} eggs` : null
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'a note only';
}

/**
 * Log the day's numbers in the app (PRD F3): for the days WhatsApp won't send.
 * Works with no signal: the log waits on the phone and sends itself later.
 */
export function Log({ d, online, queued, onQueue }: {
  d: Dashboard;
  online: boolean;
  queued: QueuedLog[];
  onQueue: (l: AppLogInput) => void;
}) {
  const day = today(d);
  const days = [{ date: day, label: 'Today' }, { date: addDays(day, -1), label: 'Yesterday' }];
  const withBirds = d.houses.filter((h) => d.flocks.some((f) => f.houseId === h.id));
  const loggedOn = (houseId: string, date: string) => d.logs.find((l) => l.houseId === houseId && l.date === date) ?? null;
  const firstOpen = withBirds.find((h) => !loggedOn(h.id, day)) ?? withBirds[0];

  const [houseId, setHouseId] = useState(firstOpen?.id ?? '');
  const [date, setDate] = useState(day);
  const [dead, setDead] = useState('');
  const [bags, setBags] = useState('');
  const [crates, setCrates] = useState('');
  const [loose, setLoose] = useState('');
  const [water, setWater] = useState('');
  const [notes, setNotes] = useState('');
  const [problems, setProblems] = useState<Partial<Record<AppLogField, string>>>({});
  const [status, setStatus] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  const flock = d.flocks.find((f) => f.houseId === houseId);
  const layers = flock?.kind === 'layer';
  const existing = loggedOn(houseId, date);
  const house = d.houses.find((h) => h.id === houseId);

  const eggs = useMemo(() => {
    const c = parse(crates);
    const l = parse(loose);
    if (c === null && l === null) return null;
    return (c ?? 0) * EGGS_PER_CRATE + (l ?? 0);
  }, [crates, loose]);

  const clear = (f: AppLogField) => (problems[f] || problems.empty) && setProblems({ ...problems, [f]: undefined, empty: undefined });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const log: AppLogInput = {
      clientId: newClientId(), houseId, date,
      dead: parse(dead), feedBags: parse(bags), eggs: layers ? eggs : null, waterLitres: parse(water),
      notes: notes.trim() || null
    };
    const p = appLogProblems(log, day);
    setProblems(p);
    const first = (Object.keys(p) as AppLogField[])[0];
    if (first) {
      const target = first === 'empty' ? 'dead' : first === 'eggs' ? 'crates' : first;
      setTimeout(() => (formRef.current?.querySelector(`[data-field="${target}"]`) as HTMLElement | null)?.focus(), 0);
      return;
    }
    onQueue(log);
    setStatus(online || d.demo
      ? `${house?.name} saved for ${date === day ? 'today' : 'yesterday'}.`
      : `${house?.name} saved on this phone. It will send by itself when there's signal.`);
    setDead(''); setBags(''); setCrates(''); setLoose(''); setWater(''); setNotes('');
    const next = withBirds.find((h) => h.id !== houseId && !loggedOn(h.id, date));
    if (next) setHouseId(next.id);
    // Bring the confirmation into view: on a phone the Save button is at the bottom.
    formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  if (!withBirds.length) {
    return (
      <>
        <PageTitle lead="Log" strong="today" />
        <div className="ods-empty-state">
          <h2 className="ods-empty-state__title">No pens with birds yet</h2>
          <p className="ods-empty-state__body">Add a flock to a pen on the Farm page, then log its numbers here.</p>
        </div>
      </>
    );
  }

  return (
    <>
      <PageTitle lead="Log" strong="today" meta="For days WhatsApp won't send. Works with no signal." />

      {queued.length > 0 && (
        <section className="ods-card ff-list" data-size="sm" aria-labelledby="waiting-h">
          <h2 className="ods-card__title ff-card-title" id="waiting-h">
            {queued.some((q) => !q.error) ? 'Waiting for signal' : 'Not saved'}
          </h2>
          <ul className="ff-rows">
            {queued.map((q) => (
              <li className="ff-row" key={q.clientId}>
                <div className="ff-row__text">
                  <span className="ff-row__title">{d.houses.find((h) => h.id === q.houseId)?.name ?? 'Pen'} · {shortDate(q.date, d.farm.timezone)}</span>
                  <span className="ff-row__meta">{describe(q)}</span>
                  {q.error && <span className="ff-row__meta ff-row__error">{q.error}</span>}
                </div>
                {q.error ? (
                  <button className="ods-button" data-variant="ghost" data-size="sm" type="button" onClick={() => dropLog(q.clientId)}>
                    <span className="ods-button__label">Remove</span>
                  </button>
                ) : (
                  <span className="ods-badge" data-variant="warning">Waiting</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <form className="ods-card ff-form" data-size="sm" noValidate onSubmit={submit} ref={formRef} aria-labelledby="log-h">
        <h2 className="ods-visually-hidden" id="log-h">Today's numbers</h2>
        <p className="ods-visually-hidden" role="status">{status}</p>
        {status && (
          <div className="ods-alert" data-variant="success">
            <div className="ods-alert__content"><p className="ods-alert__body">{status}</p></div>
          </div>
        )}

        <Field id="log-house" label="Pen" error={problems.house}>
          {(desc, inv) => (
            <div className="ods-select">
              <select id="log-house" data-field="house" value={houseId} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setHouseId(e.target.value); setStatus(''); }}>
                {withBirds.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}{loggedOn(h.id, date) ? ' (logged)' : ''}</option>
                ))}
              </select>
            </div>
          )}
        </Field>

        <fieldset className="ff-fieldset">
          <legend className="ff-fieldset__legend">Day</legend>
          <div className="ods-radio-group ff-inline-radios">
            {days.map((x) => (
              <label className="ods-radio" key={x.date}>
                <input type="radio" className="ods-radio__input" name="day" data-field="date" checked={date === x.date}
                  onChange={() => { setDate(x.date); setStatus(''); }} />
                <span className="ods-radio__label">{x.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {existing && (
          <div className="ods-alert" data-variant="info">
            <div className="ods-alert__content">
              <p className="ods-alert__body">
                {house?.name} already has {existing.pending ? 'a log waiting to send' : `a log from ${SOURCE_LABEL[existing.source] === "App" ? "the app" : SOURCE_LABEL[existing.source].toLowerCase()}`}: {describe(existing)}. Saving replaces it.
              </p>
            </div>
          </div>
        )}

        {problems.empty && (
          <div className="ods-alert" data-variant="danger" role="alert">
            <div className="ods-alert__content"><p className="ods-alert__body">{problems.empty}</p></div>
          </div>
        )}

        <div className="ff-fields-2">
          <Field id="log-dead" label="Dead birds" error={problems.dead}>
            {(desc, inv) => (
              <div className="ods-input">
                <input id="log-dead" data-field="dead" inputMode="numeric" value={dead} aria-describedby={desc} aria-invalid={inv}
                  onChange={(e) => { setDead(e.target.value.replace(/[^\d]/g, '')); clear('dead'); }} />
              </div>
            )}
          </Field>
          <Field id="log-bags" label="Bags of feed" error={problems.feedBags}>
            {(desc, inv) => (
              <div className="ods-input">
                <input id="log-bags" data-field="feedBags" inputMode="decimal" value={bags} aria-describedby={desc} aria-invalid={inv}
                  onChange={(e) => { setBags(e.target.value.replace(/[^\d.]/g, '')); clear('feedBags'); }} />
              </div>
            )}
          </Field>
        </div>

        {layers && (
          <fieldset className="ff-fieldset">
            <legend className="ff-fieldset__legend">Eggs picked</legend>
            <div className="ff-fields-2">
              <Field id="log-crates" label="Crates" hint={`${EGGS_PER_CRATE} eggs each`} error={problems.eggs}>
                {(desc, inv) => (
                  <div className="ods-input">
                    <input id="log-crates" data-field="crates" inputMode="numeric" value={crates} aria-describedby={desc} aria-invalid={inv}
                      onChange={(e) => { setCrates(e.target.value.replace(/[^\d]/g, '')); clear('eggs'); }} />
                  </div>
                )}
              </Field>
              <Field id="log-loose" label="Loose eggs" hint="Not in a full crate">
                {(desc) => (
                  <div className="ods-input">
                    <input id="log-loose" inputMode="numeric" value={loose} aria-describedby={desc}
                      onChange={(e) => { setLoose(e.target.value.replace(/[^\d]/g, '')); clear('eggs'); }} />
                  </div>
                )}
              </Field>
            </div>
            {eggs !== null && <p className="ff-row__meta">{fmt(eggs)} eggs in all.</p>}
          </fieldset>
        )}

        <Field id="log-water" label="Water" optional error={problems.waterLitres}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="log-water" data-field="waterLitres" inputMode="decimal" value={water} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setWater(e.target.value.replace(/[^\d.]/g, '')); clear('waterLitres'); }} />
              <span className="ods-input__suffix" aria-hidden="true">litres</span>
            </div>
          )}
        </Field>

        <Field id="log-notes" label="Note" optional hint="Sick birds, vaccine given, a problem with water or feed." error={problems.notes}>
          {(desc, inv) => (
            <div className="ods-textarea">
              <textarea id="log-notes" data-field="notes" rows={2} maxLength={500} value={notes} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setNotes(e.target.value); clear('notes'); }} />
            </div>
          )}
        </Field>

        <button className="ods-button" data-size="lg" data-width="full" type="submit">
          <span className="ods-button__label">Save {house?.name}</span>
        </button>
        {!online && !d.demo && <p className="ff-row__meta">No signal now. Saving keeps it on this phone until there is.</p>}
      </form>
    </>
  );
}

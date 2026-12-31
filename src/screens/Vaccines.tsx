import { useState, type FormEvent } from 'react';
import { Problem, SaveFooter, useSave, type ApplyChange, type SheetProps } from '../components/SaveSheet.tsx';
import { Field, Sheet } from '../components/Sheet.tsx';
import { daysUntil } from '../../supabase/functions/_shared/core/vaccines.ts';
import { canManage, check, type Change } from '../lib/setup.ts';
import { addDays, flockAgeDays, shortDate, today } from '../lib/stats.ts';
import type { Dashboard, VaccineRow } from '../lib/types.ts';

/** Names only, to save typing. Which vaccine and when is for the farm's vet or hatchery. */
const COMMON = ['Newcastle (Lasota)', 'Newcastle (Komarov)', 'Gumboro', "Marek's", 'Fowl pox', 'Infectious bronchitis', 'Fowl typhoid', 'Fowl cholera'];
const REPEATS = [4, 6, 8, 10, 12, 26];

type Editing = null | { kind: 'plan'; vaccine: VaccineRow | null } | { kind: 'give'; vaccine: VaccineRow };

/** Each flock's vaccines (PRD F9): overdue, coming up and given. Owners and managers plan and record; hands can look. */
export function Vaccines({ d, online, apply, onSaved }: { d: Dashboard; online: boolean; apply: ApplyChange; onSaved: () => void }) {
  const [editing, setEditing] = useState<Editing>(null);
  const [status, setStatus] = useState('');
  const day = today(d);
  const manage = canManage(d);
  const pen = (id: string) => d.houses.find((h) => h.id === id)?.name ?? 'Removed pen';
  const activeFlocks = new Set(d.flocks.map((f) => f.id));

  const planned = d.vaccines.filter((v) => !v.givenOn && activeFlocks.has(v.flockId)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const given = d.vaccines.filter((v) => v.givenOn).sort((a, b) => b.givenOn!.localeCompare(a.givenOn!));
  const groups = [
    { id: 'late', title: 'Overdue', rows: planned.filter((v) => v.dueDate < day) },
    { id: 'next', title: 'Coming up', rows: planned.filter((v) => v.dueDate >= day) }
  ].filter((g) => g.rows.length);

  const close = () => setEditing(null);
  const saved = (message: string) => {
    setEditing(null);
    setStatus(message);
    onSaved();
  };
  const add = () => { setStatus(''); setEditing({ kind: 'plan', vaccine: null }); };
  const sheetProps = { d, online, apply, onClose: close, onSaved: saved };

  if (!d.flocks.length && !given.length) {
    return (
      <div className="ods-empty-state">
        <h2 className="ods-empty-state__title">No flocks yet</h2>
        <p className="ods-empty-state__body">Add a flock to a pen on the Farm page, then plan its vaccines here.</p>
      </div>
    );
  }

  return (
    <div className="ff-history">
      <p className="ods-visually-hidden" role="status">{status}</p>
      {status && (
        <div className="ods-alert" data-variant="success">
          <div className="ods-alert__content"><p className="ods-alert__body">{status}</p></div>
        </div>
      )}
      {!planned.length && !given.length ? (
        <div className="ods-empty-state">
          <h2 className="ods-empty-state__title">No vaccines yet</h2>
          <p className="ods-empty-state__body">
            {manage
              ? "Add the dates from your vet or hatchery. We'll remind you on WhatsApp before each one."
              : 'The farm owner or manager adds them here.'}
          </p>
          {manage && (
            <div className="ods-empty-state__actions">
              <button className="ods-button" type="button" onClick={add}><span className="ods-button__label">Add a vaccine</span></button>
            </div>
          )}
        </div>
      ) : (
        manage && d.flocks.length > 0 && (
          <button className="ods-button" data-size="lg" data-width="full" type="button" onClick={add}>
            <span className="ods-button__label">Add a vaccine</span>
          </button>
        )
      )}

      {groups.map((g) => (
        <section className="ods-card ff-list" data-size="sm" key={g.id} aria-labelledby={`vaccines-${g.id}`}>
          <h2 className="ods-card__title ff-card-title" id={`vaccines-${g.id}`}>{g.title}</h2>
          <ul className="ff-rows">
            {g.rows.map((v) => {
              const due = dueBadge(daysUntil(v.dueDate, day));
              return (
                <li className="ff-vaccine" key={v.id}>
                  <div className="ff-vaccine__head">
                    <span className="ff-row__title">{v.name}</span>
                    <span className="ods-badge" data-variant={due.variant}>{due.word}</span>
                  </div>
                  <span className="ff-row__meta">
                    {pen(v.houseId)} · due {shortDate(v.dueDate)}{v.repeatWeeks ? ` · every ${weeks(v.repeatWeeks)}` : ''}
                  </span>
                  {manage && (
                    <div className="ff-actions">
                      <button className="ods-button" data-variant="secondary" data-size="sm" type="button"
                        aria-label={`Mark ${v.name} in ${pen(v.houseId)} as given`} onClick={() => setEditing({ kind: 'give', vaccine: v })}>
                        <span className="ods-button__label">Mark as given</span>
                      </button>
                      <button className="ods-button" data-variant="ghost" data-size="sm" type="button"
                        aria-label={`Edit ${v.name} in ${pen(v.houseId)}`} onClick={() => setEditing({ kind: 'plan', vaccine: v })}>
                        <span className="ods-button__label">Edit</span>
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {given.length > 0 && (
        <section className="ods-card ff-list" data-size="sm" aria-labelledby="vaccines-given">
          <h2 className="ods-card__title ff-card-title" id="vaccines-given">Given</h2>
          <ul className="ff-rows">
            {given.map((v) => (
              <li className="ff-row" key={v.id}>
                <div className="ff-row__text">
                  <span className="ff-row__title">{v.name}</span>
                  <span className="ff-row__meta">
                    {[pen(v.houseId), shortDate(v.givenOn!), v.batch ? `batch ${v.batch}` : null, v.recordedBy].filter(Boolean).join(' · ')}
                  </span>
                  {v.note && <span className="ff-row__meta">{v.note}</span>}
                </div>
                {manage && (
                  <button className="ods-button" data-variant="ghost" data-size="sm" type="button"
                    aria-label={`Edit ${v.name} given in ${pen(v.houseId)}`} onClick={() => setEditing({ kind: 'give', vaccine: v })}>
                    <span className="ods-button__label">Edit</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {manage && (planned.length > 0 || given.length > 0) && (
        <p className="ff-row__meta">Follow the plan from your vet or hatchery. FamodFarmer keeps the dates; it doesn't choose vaccines.</p>
      )}

      {editing?.kind === 'plan' && <PlanSheet {...sheetProps} vaccine={editing.vaccine} />}
      {editing?.kind === 'give' && <GiveSheet {...sheetProps} vaccine={editing.vaccine} />}
    </div>
  );
}

const weeks = (n: number) => (n === 1 ? 'week' : `${n} weeks`);

function dueBadge(days: number): { variant: string; word: string } {
  if (days < 0) return { variant: 'danger', word: days === -1 ? '1 day late' : `${-days} days late` };
  const word = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
  return { variant: days <= 3 ? 'warning' : 'neutral', word };
}

/** What the person sees after recording one, naming the next date when it repeats. */
function givenMessage(name: string, givenOn: string, repeatWeeks: number | null): string {
  return repeatWeeks ? `${name} saved. Next one is due ${shortDate(addDays(givenOn, repeatWeeks * 7))}.` : `${name} saved as given.`;
}

/** Two taps to remove, as on the Farm page. */
function RemoveButton({ busy, onRemove }: { busy: boolean; onRemove: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <button className="ods-button ff-footer-start" data-variant={sure ? 'danger' : 'ghost'} type="button" disabled={busy}
      onClick={() => (sure ? onRemove() : setSure(true))}>
      <span className="ods-button__label">{sure ? 'Yes, remove' : 'Remove'}</span>
    </button>
  );
}

function PlanSheet({ d, online, apply, onClose, onSaved, vaccine }: SheetProps & { vaccine: VaccineRow | null }) {
  const day = today(d);
  const [flockId, setFlockId] = useState(vaccine?.flockId ?? d.flocks[0]?.id ?? '');
  const [name, setName] = useState(vaccine?.name ?? '');
  const [done, setDone] = useState(false);
  const [date, setDate] = useState(vaccine?.dueDate ?? '');
  const [repeat, setRepeat] = useState(vaccine?.repeatWeeks ?? 0);
  const s = useSave(online);
  const flock = d.flocks.find((f) => f.id === flockId);
  const age = flock && date ? flockAgeDays(flock, date) : null;
  const options = [...new Set([...REPEATS, ...(repeat ? [repeat] : [])])].sort((a, b) => a - b);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const repeatWeeks = repeat || null;
    const c: Change = done
      ? { type: 'giveVaccine', vaccineId: null, flockId, name, repeatWeeks, givenOn: date, batch: '', note: '' }
      : { type: 'planVaccine', vaccineId: vaccine?.id ?? null, flockId, name, dueDate: date, repeatWeeks };
    if (!s.ok(check(c, d, day))) return;
    if (await s.run(async () => { await apply(c); })) {
      onSaved(done ? givenMessage(name.trim(), date, repeatWeeks) : `${name.trim()} saved, due ${shortDate(date)}.`);
    }
  };
  const remove = async () => {
    if (await s.run(async () => { await apply({ type: 'removeVaccine', vaccineId: vaccine!.id }); })) onSaved(`${vaccine!.name} removed.`);
  };

  return (
    <Sheet open title={vaccine ? 'Edit vaccine' : 'Add a vaccine'} onClose={onClose} onSubmit={submit} busy={s.busy}
      footer={<SaveFooter busy={s.busy} onClose={onClose} extra={vaccine ? <RemoveButton busy={s.busy} onRemove={remove} /> : undefined} />}>
      <div className="ff-form" ref={s.formRef}>
        <Problem error={s.error} online={online} />
        <Field id="vac-pen" label="Pen">
          {(desc) => (
            <div className="ods-select">
              <select id="vac-pen" value={flockId} aria-describedby={desc} onChange={(e) => setFlockId(e.target.value)}>
                {d.houses.map((h) => {
                  const f = d.flocks.find((x) => x.houseId === h.id);
                  return f && <option key={f.id} value={f.id}>{h.name} ({f.kind === 'layer' ? 'layers' : 'broilers'})</option>;
                })}
              </select>
            </div>
          )}
        </Field>
        <Field id="vac-name" label="Vaccine" hint="Pick one or type the name your vet uses." error={s.problems.name}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="vac-name" data-field="name" list="vac-names" autoComplete="off" value={name} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setName(e.target.value); s.clear('name'); }} />
              <datalist id="vac-names">{COMMON.map((n) => <option key={n} value={n} />)}</datalist>
            </div>
          )}
        </Field>
        {!vaccine && (
          <fieldset className="ff-fieldset">
            <legend className="ff-fieldset__legend">Has it been given?</legend>
            <div className="ods-radio-group ff-inline-radios">
              {[false, true].map((x) => (
                <label className="ods-radio" key={String(x)}>
                  <input type="radio" className="ods-radio__input" name="vac-done" checked={done === x}
                    onChange={() => { setDone(x); s.clear('date'); }} />
                  <span className="ods-radio__label">{x ? 'Already given' : 'Not yet'}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Field id="vac-date" label={done ? 'Date given' : 'Date due'} error={s.problems.date}
          hint={age === null ? undefined : age < 0 ? 'Before this flock went in.' : age <= 60 ? `Day ${age} for this flock.` : `Week ${Math.floor(age / 7)} for this flock.`}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="vac-date" data-field="date" type="date" max={done ? day : undefined} value={date} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setDate(e.target.value); s.clear('date'); }} />
            </div>
          )}
        </Field>
        <Field id="vac-repeat" label="Repeat" hint="When you mark it as given, the next date is set for you.">
          {(desc) => (
            <div className="ods-select">
              <select id="vac-repeat" value={repeat} aria-describedby={desc} onChange={(e) => setRepeat(Number(e.target.value))}>
                <option value={0}>Doesn't repeat</option>
                {options.map((n) => <option key={n} value={n}>Every {weeks(n)}</option>)}
              </select>
            </div>
          )}
        </Field>
      </div>
    </Sheet>
  );
}

function GiveSheet({ d, online, apply, onClose, onSaved, vaccine }: SheetProps & { vaccine: VaccineRow }) {
  const day = today(d);
  const correcting = !!vaccine.givenOn;
  const [date, setDate] = useState(vaccine.givenOn ?? day);
  const [batch, setBatch] = useState(vaccine.batch ?? '');
  const [note, setNote] = useState(vaccine.note ?? '');
  const s = useSave(online);
  const next = !correcting && vaccine.repeatWeeks && date ? addDays(date, vaccine.repeatWeeks * 7) : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const c: Change = {
      type: 'giveVaccine', vaccineId: vaccine.id, flockId: vaccine.flockId, name: vaccine.name, repeatWeeks: vaccine.repeatWeeks,
      givenOn: date, batch, note
    };
    if (!s.ok(check(c, d, day))) return;
    if (await s.run(async () => { await apply(c); })) {
      onSaved(correcting ? `${vaccine.name} updated.` : givenMessage(vaccine.name, date, vaccine.repeatWeeks));
    }
  };
  const remove = async () => {
    if (await s.run(async () => { await apply({ type: 'removeVaccine', vaccineId: vaccine.id }); })) onSaved(`${vaccine.name} removed.`);
  };

  return (
    <Sheet open title={correcting ? 'Edit record' : 'Mark as given'} onClose={onClose} onSubmit={submit} busy={s.busy}
      description={`${vaccine.name} · ${d.houses.find((h) => h.id === vaccine.houseId)?.name ?? 'Removed pen'}`}
      footer={<SaveFooter busy={s.busy} onClose={onClose} extra={correcting ? <RemoveButton busy={s.busy} onRemove={remove} /> : undefined} />}>
      <div className="ff-form" ref={s.formRef}>
        <Problem error={s.error} online={online} />
        <Field id="give-date" label="Date given" error={s.problems.date}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="give-date" data-field="date" type="date" max={day} value={date} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setDate(e.target.value); s.clear('date'); }} />
            </div>
          )}
        </Field>
        <Field id="give-batch" label="Batch number" optional hint="On the vial. Useful if something goes wrong." error={s.problems.batch}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="give-batch" data-field="batch" autoComplete="off" value={batch} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setBatch(e.target.value); s.clear('batch'); }} />
            </div>
          )}
        </Field>
        <Field id="give-note" label="Note" optional error={s.problems.note}>
          {(desc, inv) => (
            <div className="ods-textarea">
              <textarea id="give-note" data-field="note" rows={2} maxLength={300} value={note} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setNote(e.target.value); s.clear('note'); }} />
            </div>
          )}
        </Field>
        {next && (
          <div className="ods-alert" data-variant="info">
            <div className="ods-alert__content"><p className="ods-alert__body">The next one will be due {shortDate(next)}.</p></div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

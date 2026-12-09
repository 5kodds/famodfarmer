import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from '../components/Icon.tsx';
import { Field, Sheet } from '../components/Sheet.tsx';
import { Feedback } from '../components/Feedback.tsx';
import { PageTitle } from '../components/Shell.tsx';
import { BOT_NUMBER } from '../lib/supabase.ts';
import { birdsAlive, fmt, shortDate } from '../lib/stats.ts';
import {
  assignableRoles, canEditMember, canManage, canRemoveMember, check, displayPhone, errorText, houseHasLogs,
  type Change, type Problems
} from '../lib/setup.ts';
import type { Dashboard, FlockRow, HouseRow, MemberRow, Role } from '../lib/types.ts';

const ROLE: Record<Role, string> = { owner: 'Owner', manager: 'Manager', hand: 'Farm hand' };
const ROLE_HINT: Record<Role, string> = {
  owner: 'Sees everything and changes anything.',
  manager: 'Sees everything, sets up pens and farm hands.',
  hand: 'Sends the daily log on WhatsApp.'
};

/** Applies one change and returns the id of anything new. Throws on failure. */
export type ApplyChange = (c: Change) => Promise<string | null>;

type Editing = null | { kind: 'farm' } | { kind: 'house'; houseId: string | null } | { kind: 'member'; memberId: string | null };

/** The farm's set-up (PRD F2): houses and flocks, team, reminder time. Owners and managers can change it. */
export function Farm({ d, online, apply, onSaved, onSignOut }: {
  d: Dashboard;
  online: boolean;
  apply: ApplyChange;
  onSaved: () => void;
  onSignOut: () => void;
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const [status, setStatus] = useState('');
  const manage = canManage(d);
  const close = () => setEditing(null);
  const saved = (message: string) => {
    setEditing(null);
    setStatus(message);
    onSaved();
  };

  const sheetProps = { d, online, apply, onClose: close, onSaved: saved };

  return (
    <>
      <PageTitle lead="Your" strong="farm" meta={[d.farm.name, d.farm.location].filter(Boolean).join(' · ')} />
      <p className="ods-visually-hidden" role="status">{status}</p>

      <section className="ods-card ff-list" data-size="sm" aria-labelledby="houses-h">
        <CardHead id="houses-h" title="Pens">
          {manage && (
            <button className="ods-button" data-variant="secondary" data-size="sm" type="button"
              onClick={() => setEditing({ kind: 'house', houseId: null })}>
              <span className="ods-button__label">Add pen</span>
            </button>
          )}
        </CardHead>
        {d.houses.length === 0 ? (
          <p className="ff-row__meta">No pens yet. Add one for each pen you log separately.</p>
        ) : (
          <ul className="ff-rows">
            {d.houses.map((h) => {
              const f = d.flocks.find((x) => x.houseId === h.id);
              return (
                <li className="ff-row" key={h.id}>
                  <div className="ff-row__text">
                    <span className="ff-row__title">{h.name}</span>
                    <span className="ff-row__meta">{flockSummary(f)}</span>
                  </div>
                  {manage && (
                    <button className="ods-button" data-variant="ghost" data-size="sm" type="button"
                      aria-label={`Edit ${h.name}`} onClick={() => setEditing({ kind: 'house', houseId: h.id })}>
                      <span className="ods-button__label">Edit</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="ods-card ff-list" data-size="sm" aria-labelledby="team-h">
        <CardHead id="team-h" title="Team">
          {manage && (
            <button className="ods-button" data-variant="secondary" data-size="sm" type="button"
              onClick={() => setEditing({ kind: 'member', memberId: null })}>
              <span className="ods-button__label">Add person</span>
            </button>
          )}
        </CardHead>
        <ul className="ff-rows">
          {d.members.map((m) => (
            <li className="ff-row" key={m.id}>
              <div className="ff-row__text">
                <span className="ff-row__title">{m.name}{m.isMe ? ' (you)' : ''}</span>
                <span className="ff-row__meta">{displayPhone(m.phone)} · {m.lang === 'pcm' ? 'Pidgin' : 'English'}</span>
              </div>
              <span className="ods-badge" data-variant={m.role === 'hand' ? undefined : 'accent'}>{ROLE[m.role]}</span>
              {canEditMember(d.myRole, m) && (
                <button className="ods-button" data-variant="ghost" data-size="sm" type="button"
                  aria-label={`Edit ${m.name}`} onClick={() => setEditing({ kind: 'member', memberId: m.id })}>
                  <span className="ods-button__label">Edit</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="ods-card" data-size="sm" id="logging" aria-labelledby="logging-h">
        <CardHead id="logging-h" title="How logging works">
          {manage && (
            <button className="ods-button" data-variant="ghost" data-size="sm" type="button"
              aria-label="Edit farm details and reminder time" onClick={() => setEditing({ kind: 'farm' })}>
              <span className="ods-button__label">Edit</span>
            </button>
          )}
        </CardHead>
        <ol className="ff-steps">
          <li>At {d.farm.reminderTime} each day, farm hands get a WhatsApp reminder.</li>
          <li>They send one voice note: pen, deaths, feed and eggs. English or Pidgin.</li>
          <li>FamodFarmer reads it back. They reply 1 to save or 2 to fix it.</li>
          <li>If a number looks wrong, you get an alert here and on WhatsApp.</li>
        </ol>
        <p className="ff-row__meta">A bag of feed counts as {fmt(d.farm.feedBagKg)} kg.</p>
        {BOT_NUMBER && (
          <p className="ff-row__meta">
            <Icon name="chat" size={14} /> FamodFarmer on WhatsApp: <a className="ods-link" href={`https://wa.me/${BOT_NUMBER}`}>+{BOT_NUMBER}</a>
          </p>
        )}
      </section>

      <Feedback demo={d.demo} screen="farm" />

      {!d.demo && (
        <div className="ff-actions">
          <button className="ods-button" data-variant="secondary" type="button" onClick={onSignOut}>
            <Icon name="logout" className="ods-button__icon" />
            <span className="ods-button__label">Sign out</span>
          </button>
        </div>
      )}

      {editing?.kind === 'farm' && <FarmSheet {...sheetProps} />}
      {editing?.kind === 'house' && (
        <HouseSheet {...sheetProps} house={d.houses.find((h) => h.id === editing.houseId) ?? null} />
      )}
      {editing?.kind === 'member' && (
        <MemberSheet {...sheetProps} member={d.members.find((m) => m.id === editing.memberId) ?? null} />
      )}
    </>
  );
}

function CardHead({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="ff-card-head">
      <h2 className="ods-card__title ff-card-title" id={id}>{title}</h2>
      {children}
    </div>
  );
}

function flockSummary(f: FlockRow | undefined): string {
  if (!f) return 'Empty';
  const kind = f.kind === 'layer' ? 'Layers' : 'Broilers';
  return `${kind}${f.breed ? ` (${f.breed})` : ''} · ${fmt(birdsAlive(f))} birds · since ${shortDate(f.startDate)}`;
}

// ---------- Shared sheet plumbing ----------
interface SheetProps {
  d: Dashboard;
  online: boolean;
  apply: ApplyChange;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Saving state, problems per field and the error banner for one sheet. */
function useSave(online: boolean) {
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  /** Shows problems and moves focus to the first one. Returns true when there are none. */
  const ok = (p: Problems) => {
    setProblems(p);
    const first = Object.keys(p)[0];
    if (first) setTimeout(() => (formRef.current?.querySelector(`[data-field="${first}"]`) as HTMLElement | null)?.focus(), 0);
    return !first;
  };

  const run = async (steps: () => Promise<void>) => {
    if (!online) {
      setError("You're offline. Changes to the set-up need signal.");
      return false;
    }
    setBusy(true);
    setError(null);
    try {
      await steps();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const clear = (field: string) => problems[field] && setProblems({ ...problems, [field]: undefined });
  return { busy, problems, error, ok, run, clear, formRef };
}

function SaveFooter({ busy, onClose, extra, label = 'Save' }: { busy: boolean; onClose: () => void; extra?: ReactNode; label?: string }) {
  return (
    <>
      {extra}
      <button className="ods-button" data-variant="secondary" type="button" onClick={onClose} disabled={busy}>
        <span className="ods-button__label">Cancel</span>
      </button>
      <button className="ods-button" type="submit" aria-busy={busy || undefined}>
        {busy && <span className="ods-button__spinner" aria-hidden="true" />}
        <span className="ods-button__label">{busy ? 'Saving…' : label}</span>
      </button>
    </>
  );
}

function Problem({ error, online }: { error: string | null; online: boolean }) {
  if (error) {
    return (
      <div className="ods-alert" data-variant="danger" role="alert">
        <div className="ods-alert__content"><p className="ods-alert__body">{error}</p></div>
      </div>
    );
  }
  if (!online) {
    return (
      <div className="ods-alert" data-variant="warning">
        <div className="ods-alert__content"><p className="ods-alert__body">You're offline. You can look, but saving needs signal.</p></div>
      </div>
    );
  }
  return null;
}

// ---------- Farm details ----------
function FarmSheet({ d, online, apply, onClose, onSaved }: SheetProps) {
  const [name, setName] = useState(d.farm.name);
  const [location, setLocation] = useState(d.farm.location ?? '');
  const [time, setTime] = useState(d.farm.reminderTime);
  const [bag, setBag] = useState(String(d.farm.feedBagKg));
  const s = useSave(online);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const c: Change = { type: 'farm', name, location, reminderTime: time, feedBagKg: Number(bag) };
    if (!s.ok(check(c, d))) return;
    if (await s.run(async () => { await apply(c); })) onSaved('Farm details saved.');
  };

  return (
    <Sheet open title="Farm details" onClose={onClose} onSubmit={submit} busy={s.busy}
      footer={<SaveFooter busy={s.busy} onClose={onClose} />}>
      <div className="ff-form" ref={s.formRef}>
        <Problem error={s.error} online={online} />
        <Field id="farm-name" label="Farm name" error={s.problems.name}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="farm-name" data-field="name" value={name} autoComplete="organization" aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setName(e.target.value); s.clear('name'); }} />
            </div>
          )}
        </Field>
        <Field id="farm-loc" label="Town or state" optional>
          {(desc) => (
            <div className="ods-input">
              <input id="farm-loc" value={location} aria-describedby={desc} placeholder="Ogun State" onChange={(e) => setLocation(e.target.value)} />
            </div>
          )}
        </Field>
        <Field id="farm-time" label="Daily reminder" hint="When farm hands get the WhatsApp reminder to log." error={s.problems.reminderTime}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="farm-time" data-field="reminderTime" type="time" step={900} value={time} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setTime(e.target.value); s.clear('reminderTime'); }} />
            </div>
          )}
        </Field>
        <Field id="farm-bag" label="Feed bag size" hint="Used to turn bags into kg for the feed numbers." error={s.problems.feedBagKg}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="farm-bag" data-field="feedBagKg" inputMode="decimal" value={bag} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setBag(e.target.value.replace(/[^\d.]/g, '')); s.clear('feedBagKg'); }} />
              <span className="ods-input__suffix" aria-hidden="true">kg</span>
            </div>
          )}
        </Field>
      </div>
    </Sheet>
  );
}

// ---------- A house and its flock ----------
type FlockMode = 'none' | 'edit' | 'new' | 'close';

function HouseSheet({ d, online, apply, onClose, onSaved, house }: SheetProps & { house: HouseRow | null }) {
  const flock = house ? d.flocks.find((f) => f.houseId === house.id) : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const [name, setName] = useState(house?.name ?? `House ${d.houses.length + 1}`);
  const [mode, setMode] = useState<FlockMode>(flock ? 'edit' : house ? 'none' : 'new');
  const [kind, setKind] = useState<'layer' | 'broiler'>(flock?.kind ?? 'layer');
  const [breed, setBreed] = useState(flock?.breed ?? '');
  const [start, setStart] = useState(flock?.startDate ?? today);
  const [birds, setBirds] = useState(flock ? String(flock.birdsStart) : '');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const s = useSave(online);

  const startNew = () => {
    setMode('new');
    setBreed('');
    setStart(today);
    setBirds('');
  };

  const flockFields = { kind, breed, startDate: start, birds: Number(birds.replace(/,/g, '')) };
  const flockChanged = !!flock && (flock.kind !== kind || (flock.breed ?? '') !== breed.trim() ||
    flock.startDate !== start || String(flock.birdsStart) !== birds.replace(/,/g, ''));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const houseChange: Change = { type: 'house', houseId: house?.id ?? null, name };
    const flockCheck: Change | null = mode === 'new' ? { type: 'startFlock', houseId: '', ...flockFields }
      : mode === 'edit' && flockChanged ? { type: 'updateFlock', flockId: flock!.id, ...flockFields } : null;
    if (!s.ok({ ...check(houseChange, d), ...(flockCheck ? check(flockCheck, d) : {}) })) return;

    const done = await s.run(async () => {
      let houseId = house?.id ?? null;
      if (!house || name.trim() !== house.name) houseId = (await apply(houseChange)) ?? houseId;
      if (!houseId) throw new Error('not_found');
      if (mode === 'new') await apply({ type: 'startFlock', houseId, ...flockFields });
      else if (mode === 'edit' && flockChanged) await apply({ type: 'updateFlock', flockId: flock!.id, ...flockFields });
      else if (mode === 'close' && flock) await apply({ type: 'closeFlock', flockId: flock.id });
    });
    if (done) onSaved(`${name.trim()} saved.`);
  };

  const remove = async () => {
    if (!house) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    if (await s.run(async () => { await apply({ type: 'removeHouse', houseId: house.id }); })) onSaved(`${house.name} removed.`);
  };

  const canRemove = !!house && !houseHasLogs(d, house.id);

  return (
    <Sheet open title={house ? house.name : 'Add a pen'} onClose={onClose} onSubmit={submit} busy={s.busy}
      description={house ? undefined : 'One for each pen your farm hands report on separately.'}
      footer={<SaveFooter busy={s.busy} onClose={onClose} extra={canRemove ? (
        <button className="ods-button ff-footer-start" data-variant={confirmRemove ? 'danger' : 'ghost'} type="button"
          onClick={remove} disabled={s.busy}>
          <span className="ods-button__label">{confirmRemove ? `Yes, remove ${house!.name}` : 'Remove pen'}</span>
        </button>
      ) : undefined} />}>
      <div className="ff-form" ref={s.formRef}>
        <Problem error={s.error} online={online} />
        <Field id="house-name" label="Name" hint='What farm hands call it on WhatsApp, like "Pen 2" or "Pen A".' error={s.problems.name}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="house-name" data-field="name" value={name} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setName(e.target.value); s.clear('name'); }} />
            </div>
          )}
        </Field>
        {house && !canRemove && (
          <p className="ff-row__meta">This pen has logs, so it can't be removed. You can rename it, or mark its flock as gone below.</p>
        )}

        <fieldset className="ff-fieldset">
          <legend className="ff-fieldset__legend">
            {mode === 'new' ? (flock ? 'New flock' : 'Birds in this pen') : mode === 'close' ? 'Flock' : 'Birds in this pen'}
          </legend>

          {mode === 'none' && (
            <>
              <p className="ff-row__meta">This pen is empty.</p>
              <div className="ff-actions">
                <button className="ods-button" data-variant="secondary" data-size="sm" type="button" onClick={startNew}>
                  <span className="ods-button__label">Add a flock</span>
                </button>
              </div>
            </>
          )}

          {mode === 'close' && flock && (
            <>
              <div className="ods-alert" data-variant="info">
                <div className="ods-alert__content">
                  <p className="ods-alert__body">
                    The {flock.kind === 'layer' ? 'layers' : 'broilers'} from {shortDate(flock.startDate)} will be marked as gone and the pen as empty. Their logs stay.
                  </p>
                </div>
              </div>
              <div className="ff-actions">
                <button className="ods-button" data-variant="ghost" data-size="sm" type="button" onClick={() => setMode('edit')}>
                  <span className="ods-button__label">Keep the flock</span>
                </button>
              </div>
            </>
          )}

          {(mode === 'edit' || mode === 'new') && (
            <>
              {mode === 'new' && flock && (
                <p className="ff-row__meta">Saving closes the current flock. Its logs stay.</p>
              )}
              <div className="ods-radio-group" role="radiogroup" aria-label="Type of birds">
                {(['layer', 'broiler'] as const).map((k) => (
                  <label className="ods-radio" key={k}>
                    <input type="radio" className="ods-radio__input" name="kind" checked={kind === k} onChange={() => setKind(k)} />
                    <span className="ods-radio__label">{k === 'layer' ? 'Layers' : 'Broilers'}</span>
                  </label>
                ))}
              </div>
              <Field id="flock-birds" label="Birds that went in" error={s.problems.birds}>
                {(desc, inv) => (
                  <div className="ods-input">
                    <input id="flock-birds" data-field="birds" inputMode="numeric" value={birds} placeholder="1,000"
                      aria-describedby={desc} aria-invalid={inv}
                      onChange={(e) => { setBirds(e.target.value.replace(/[^\d,]/g, '')); s.clear('birds'); }} />
                  </div>
                )}
              </Field>
              <Field id="flock-start" label="Date they went in" error={s.problems.startDate}>
                {(desc, inv) => (
                  <div className="ods-input">
                    <input id="flock-start" data-field="startDate" type="date" max={today} value={start} aria-describedby={desc} aria-invalid={inv}
                      onChange={(e) => { setStart(e.target.value); s.clear('startDate'); }} />
                  </div>
                )}
              </Field>
              <Field id="flock-breed" label="Breed" optional>
                {(desc) => (
                  <div className="ods-input">
                    <input id="flock-breed" value={breed} placeholder={kind === 'layer' ? 'Isa Brown' : 'Cobb 500'}
                      aria-describedby={desc} onChange={(e) => setBreed(e.target.value)} />
                  </div>
                )}
              </Field>
              {mode === 'edit' && flock && (
                <div className="ff-actions">
                  <button className="ods-button" data-variant="secondary" data-size="sm" type="button" onClick={startNew}>
                    <span className="ods-button__label">New flock</span>
                  </button>
                  <button className="ods-button" data-variant="ghost" data-size="sm" type="button" onClick={() => setMode('close')}>
                    <span className="ods-button__label">Pen is empty now</span>
                  </button>
                </div>
              )}
              {mode === 'new' && (flock || house) && (
                <div className="ff-actions">
                  <button className="ods-button" data-variant="ghost" data-size="sm" type="button"
                    onClick={() => (flock ? setMode('edit') : setMode('none'))}>
                    <span className="ods-button__label">{flock ? 'Keep the current flock' : 'No birds yet'}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </fieldset>
      </div>
    </Sheet>
  );
}

// ---------- A person on the team ----------
function MemberSheet({ d, online, apply, onClose, onSaved, member }: SheetProps & { member: MemberRow | null }) {
  const roles = member?.isMe ? [member.role] : assignableRoles(d.myRole);
  const [name, setName] = useState(member?.name ?? '');
  const [phone, setPhone] = useState(member ? displayPhone(member.phone) : '');
  const [role, setRole] = useState<Role>(member?.role ?? 'hand');
  const [lang, setLang] = useState<'en' | 'pcm'>(member?.lang ?? 'en');
  const [reminders, setReminders] = useState(member?.getsReminders ?? true);
  const [alerts, setAlerts] = useState(member?.getsAlerts ?? (member ? member.role !== 'hand' : false));
  const [confirmRemove, setConfirmRemove] = useState(false);
  const s = useSave(online);

  const pickRole = (r: Role) => {
    setRole(r);
    // Sensible defaults for someone new: farm hands log, owners and managers get alerts.
    if (!member) {
      setReminders(r === 'hand');
      setAlerts(r !== 'hand');
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const c: Change = {
      type: 'member', memberId: member?.id ?? null, name, phone, role, lang, getsReminders: reminders, getsAlerts: alerts
    };
    if (!s.ok(check(c, d))) return;
    if (await s.run(async () => { await apply(c); })) onSaved(`${name.trim()} saved.`);
  };

  const remove = async () => {
    if (!member) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    if (await s.run(async () => { await apply({ type: 'removeMember', memberId: member.id }); })) onSaved(`${member.name} removed from the farm.`);
  };

  const removable = !!member && canRemoveMember(d.myRole, member);

  return (
    <Sheet open title={member ? member.name : 'Add a person'} onClose={onClose} onSubmit={submit} busy={s.busy}
      description={member ? undefined : 'They can use the WhatsApp bot straight away, and sign in to the app with this number.'}
      footer={<SaveFooter busy={s.busy} onClose={onClose} label={member ? 'Save' : 'Add'} extra={removable ? (
        <button className="ods-button ff-footer-start" data-variant={confirmRemove ? 'danger' : 'ghost'} type="button"
          onClick={remove} disabled={s.busy}>
          <span className="ods-button__label">{confirmRemove ? `Yes, remove ${member!.name}` : 'Remove from farm'}</span>
        </button>
      ) : undefined} />}>
      <div className="ff-form" ref={s.formRef}>
        <Problem error={s.error} online={online} />
        <Field id="m-name" label="Name" error={s.problems.name}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="m-name" data-field="name" value={name} autoComplete="off" aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setName(e.target.value); s.clear('name'); }} />
            </div>
          )}
        </Field>
        <Field id="m-phone" label="WhatsApp number" error={s.problems.phone}
          hint={member?.isMe ? "Ask another owner to change your own number." : 'The number they use for WhatsApp.'}>
          {(desc, inv) => (
            <div className="ods-input">
              <input id="m-phone" data-field="phone" type="tel" inputMode="tel" value={phone} placeholder="0803 123 4567"
                readOnly={member?.isMe} aria-describedby={desc} aria-invalid={inv}
                onChange={(e) => { setPhone(e.target.value); s.clear('phone'); }} />
            </div>
          )}
        </Field>

        <fieldset className="ff-fieldset">
          <legend className="ff-fieldset__legend">Role</legend>
          {roles.length > 1 ? (
            <div className="ods-radio-group" data-variant="card">
              {roles.map((r) => (
                <label className="ods-radio" key={r}>
                  <input type="radio" className="ods-radio__input" name="role" checked={role === r} onChange={() => pickRole(r)} />
                  <span className="ods-radio__label">{ROLE[r]}</span>
                  <span className="ods-radio__description">{ROLE_HINT[r]}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="ff-row__meta">{ROLE[role]}. {member?.isMe ? 'Ask another owner to change your role.' : ROLE_HINT[role]}</p>
          )}
        </fieldset>

        <fieldset className="ff-fieldset">
          <legend className="ff-fieldset__legend">The bot talks to them in</legend>
          <div className="ods-radio-group" role="radiogroup">
            {(['en', 'pcm'] as const).map((l) => (
              <label className="ods-radio" key={l}>
                <input type="radio" className="ods-radio__input" name="lang" checked={lang === l} onChange={() => setLang(l)} />
                <span className="ods-radio__label">{l === 'en' ? 'English' : 'Pidgin'}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* Reminders go to farm hands; alerts go to owners and managers (daily-jobs, alertRecipients). */}
        {role === 'hand' ? (
          <div className="ods-switch-row">
            <div className="ods-switch-row__text">
              <label className="ods-switch-row__label" htmlFor="m-rem">Daily reminder to log</label>
              <p className="ods-switch-row__description">On WhatsApp at {d.farm.reminderTime}.</p>
            </div>
            <input className="ods-switch" type="checkbox" role="switch" id="m-rem" checked={reminders} onChange={(e) => setReminders(e.target.checked)} />
          </div>
        ) : (
          <div className="ods-switch-row">
            <div className="ods-switch-row__text">
              <label className="ods-switch-row__label" htmlFor="m-alerts">Alerts on WhatsApp</label>
              <p className="ods-switch-row__description">When deaths jump, feed or eggs drop, or a log is missed. Also the Monday summary.</p>
            </div>
            <input className="ods-switch" type="checkbox" role="switch" id="m-alerts" checked={alerts} onChange={(e) => setAlerts(e.target.checked)} />
          </div>
        )}
      </div>
    </Sheet>
  );
}

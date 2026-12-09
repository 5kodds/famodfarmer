import { useRef, useState, type FormEvent } from 'react';
import { Mark } from '../components/Icon.tsx';
import { Field } from '../components/Sheet.tsx';
import { createFarm, emptyFarm, farmProblems, newPen, signupErrorText, type FarmDraft, type PenDraft, type PenKind } from '../lib/signup.ts';

const todayLocal = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });

/**
 * Shown to someone signed in whose number is on no farm: set one up and become its owner.
 * Farm hands are added afterwards on the Farm page.
 */
export function SetupFarm({ onDone, onSignOut }: { onDone: () => void; onSignOut: () => void }) {
  const [f, setF] = useState<FarmDraft>(emptyFarm);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const today = todayLocal();

  const set = (patch: Partial<FarmDraft>) => setF((x) => ({ ...x, ...patch }));
  const setPen = (i: number, patch: Partial<PenDraft>) =>
    setF((x) => ({ ...x, pens: x.pens.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = farmProblems(f, today);
    setProblems(found);
    setError(null);
    if (Object.keys(found).length) {
      // Move focus to the first field with a problem.
      setTimeout(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    setBusy(true);
    try {
      await createFarm(f);
      onDone();
    } catch (err) {
      setError(signupErrorText(err));
      setBusy(false);
    }
  };

  return (
    <main className="ff-signin" id="main">
      <div className="ods-card ff-signin__card ff-setup">
        <div className="ff-signin__brand"><Mark size={40} /><span>Famod<strong>Farmer</strong></span></div>
        <div>
          <h1 className="ff-signin__title">Set up your <strong>farm</strong></h1>
          <p className="ff-row__meta">
            Two minutes. You'll be the owner. Add your farm hands after, on the Farm page.
            If you work on someone else's farm, ask the owner to add your number instead.
          </p>
        </div>

        <form ref={formRef} onSubmit={submit} noValidate>
          <Field id="owner" label="Your name" error={problems.ownerName}>
            {(describedBy, invalid) => (
              <div className="ods-input">
                <input id="owner" autoComplete="name" value={f.ownerName} onChange={(e) => set({ ownerName: e.target.value })}
                  aria-describedby={describedBy} aria-invalid={invalid} />
              </div>
            )}
          </Field>
          <Field id="farm" label="Farm name" error={problems.farmName}>
            {(describedBy, invalid) => (
              <div className="ods-input">
                <input id="farm" value={f.farmName} onChange={(e) => set({ farmName: e.target.value })}
                  aria-describedby={describedBy} aria-invalid={invalid} />
              </div>
            )}
          </Field>
          <Field id="location" label="Town and state" optional hint="For example: Eruwa, Oyo">
            {(describedBy) => (
              <div className="ods-input">
                <input id="location" value={f.location} onChange={(e) => set({ location: e.target.value })} aria-describedby={describedBy} />
              </div>
            )}
          </Field>
          <Field id="reminder" label="Evening reminder" hint="When your farm hands get the reminder to send the day's numbers."
            error={problems.reminder}>
            {(describedBy, invalid) => (
              <div className="ods-input">
                <input id="reminder" type="time" value={f.reminder} onChange={(e) => set({ reminder: e.target.value })}
                  aria-describedby={describedBy} aria-invalid={invalid} />
              </div>
            )}
          </Field>

          <h2 className="ff-setup__heading">Your pens</h2>
          <p className="ff-row__meta ff-setup__lead">
            One for each pen your farm hands report on separately. Use the names they use.
          </p>
          {problems.pens && <p className="ods-field__message" role="alert">{problems.pens}</p>}

          {f.pens.map((pen, i) => (
            <fieldset className="ff-fieldset ff-setup__pen" key={i}>
              <legend className="ods-field__label">{pen.name.trim() || `Pen ${i + 1}`}</legend>
              <Field id={`pen-${i}-name`} label="Name" error={problems[`pen-${i}-name`]}>
                {(describedBy, invalid) => (
                  <div className="ods-input">
                    <input id={`pen-${i}-name`} value={pen.name} onChange={(e) => setPen(i, { name: e.target.value })}
                      aria-describedby={describedBy} aria-invalid={invalid} />
                  </div>
                )}
              </Field>
              <Field id={`pen-${i}-kind`} label="Birds in it now">
                {() => (
                  <div className="ods-select">
                    <select id={`pen-${i}-kind`} value={pen.kind} onChange={(e) => setPen(i, { kind: e.target.value as PenKind })}>
                      <option value="layer">Layers</option>
                      <option value="broiler">Broilers</option>
                      <option value="none">Empty for now</option>
                    </select>
                  </div>
                )}
              </Field>
              {pen.kind !== 'none' && (
                <div className="ff-fields-2">
                  <Field id={`pen-${i}-birds`} label="Birds that went in" error={problems[`pen-${i}-birds`]}>
                    {(describedBy, invalid) => (
                      <div className="ods-input">
                        <input id={`pen-${i}-birds`} inputMode="numeric" value={pen.birds}
                          onChange={(e) => setPen(i, { birds: e.target.value.replace(/[^\d]/g, '') })}
                          aria-describedby={describedBy} aria-invalid={invalid} />
                      </div>
                    )}
                  </Field>
                  <Field id={`pen-${i}-startDate`} label="Date they went in" error={problems[`pen-${i}-startDate`]}>
                    {(describedBy, invalid) => (
                      <div className="ods-input">
                        <input id={`pen-${i}-startDate`} type="date" max={today} value={pen.startDate}
                          onChange={(e) => setPen(i, { startDate: e.target.value })}
                          aria-describedby={describedBy} aria-invalid={invalid} />
                      </div>
                    )}
                  </Field>
                </div>
              )}
              {f.pens.length > 1 && (
                <button className="ods-button" data-variant="ghost" data-size="sm" type="button"
                  onClick={() => setF((x) => ({ ...x, pens: x.pens.filter((_, j) => j !== i) }))}>
                  <span className="ods-button__label">Remove {pen.name.trim() || 'this pen'}</span>
                </button>
              )}
            </fieldset>
          ))}

          {f.pens.length < 20 && (
            <button className="ods-button" data-variant="secondary" type="button"
              onClick={() => setF((x) => ({ ...x, pens: [...x.pens, newPen(x.pens.length + 1)] }))}>
              <span className="ods-button__label">Add another pen</span>
            </button>
          )}

          {error && (
            <div className="ods-alert" data-variant="danger" role="alert">
              <div className="ods-alert__content"><p className="ods-alert__body">{error}</p></div>
            </div>
          )}

          <button className="ods-button" data-size="lg" data-width="full" type="submit" aria-busy={busy || undefined}>
            {busy && <span className="ods-button__spinner" aria-hidden="true" />}
            <span className="ods-button__label">{busy ? 'Setting up…' : 'Set up my farm'}</span>
          </button>
          <button className="ods-button" data-variant="ghost" data-width="full" type="button" onClick={onSignOut}>
            <span className="ods-button__label">Sign out</span>
          </button>
        </form>
      </div>
    </main>
  );
}

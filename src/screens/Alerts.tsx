import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageTitle } from '../components/Shell.tsx';
import { shortDate } from '../lib/stats.ts';
import type { AlertRow, Dashboard } from '../lib/types.ts';

const SEVERITY_WORD = { danger: 'Alert', warning: 'Watch', info: 'To do' } as const;

/** Open and handled alerts (PRD flow 2): the owner acts, then marks the alert handled with a note. */
export function Alerts({ d, onHandle }: { d: Dashboard; onHandle: (id: string, note: string) => Promise<void> }) {
  const open = d.alerts.filter((a) => a.status === 'open');
  const handled = d.alerts.filter((a) => a.status === 'handled');
  const canHandle = d.myRole === 'owner' || d.myRole === 'manager';
  const houseName = (id: string | null) => d.houses.find((h) => h.id === id)?.name ?? null;

  return (
    <>
      <PageTitle lead="Your" strong="alerts" meta={open.length ? `${open.length} open` : 'Nothing open'} />
      {open.length === 0 && (
        <div className="ods-empty-state">
          <h2 className="ods-empty-state__title">All clear</h2>
          <p className="ods-empty-state__body">When numbers in a pen look wrong, the alert shows here and on WhatsApp.</p>
        </div>
      )}
      {open.map((a) => (
        <AlertCard key={a.id} a={a} house={houseName(a.houseId)} tz={d.farm.timezone} canHandle={canHandle} onHandle={onHandle} />
      ))}
      {handled.length > 0 && (
        <>
          <h2 className="ff-section">Handled</h2>
          {handled.map((a) => (
            <AlertCard key={a.id} a={a} house={houseName(a.houseId)} tz={d.farm.timezone} canHandle={false} onHandle={onHandle} />
          ))}
        </>
      )}
    </>
  );
}

function AlertCard(props: {
  a: AlertRow; house: string | null; tz: string; canHandle: boolean;
  onHandle: (id: string, note: string) => Promise<void>;
}) {
  const { a } = props;
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = `alert-${a.id}`;
  const noteId = `note-${a.id}`;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await props.onHandle(a.id, note);
      setWriting(false);
    } catch {
      setError("Couldn't save. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ods-card ff-alert-card" data-size="sm" data-status={a.status} aria-labelledby={titleId}>
      <div className="ff-alert-card__head">
        <span className="ods-badge" data-variant={a.status === 'handled' ? 'success' : a.severity}>
          {a.status === 'handled' ? 'Handled' : SEVERITY_WORD[a.severity]}
        </span>
        <span className="ff-row__meta">{shortDate(a.date, props.tz)}{props.house ? ` · ${props.house}` : ''}</span>
      </div>
      <h2 className="ff-alert-card__title" id={titleId}>{a.title}</h2>
      <p className="ff-alert-card__body">{a.body}</p>
      {a.kind === 'vaccination_due' && a.status === 'open' && (
        <p className="ff-alert-card__body"><Link className="ods-link" to="/records?tab=vaccines">See vaccines</Link></p>
      )}
      {a.handledNote && <p className="ff-alert-card__note"><strong>Note:</strong> {a.handledNote}</p>}

      {props.canHandle && a.status === 'open' && !writing && (
        <div className="ff-actions">
          <button className="ods-button" data-variant="secondary" type="button" onClick={() => setWriting(true)}>
            <span className="ods-button__label">Mark handled</span>
          </button>
        </div>
      )}
      {writing && (
        <div className="ff-handle">
          <div className="ods-field">
            <label className="ods-field__label" htmlFor={noteId}>
              What did you do? <span className="ods-field__optional">(optional)</span>
            </label>
            <div className="ods-textarea">
              <textarea id={noteId} rows={2} value={note} onChange={(e) => setNote(e.target.value)}
                aria-describedby={error ? `${noteId}-msg` : undefined} aria-invalid={error ? true : undefined} />
            </div>
            {error && <p className="ods-field__message" id={`${noteId}-msg`}>{error}</p>}
          </div>
          <div className="ff-actions">
            <button className="ods-button" type="button" onClick={save} aria-busy={busy || undefined}>
              {busy && <span className="ods-button__spinner" aria-hidden="true" />}
              <span className="ods-button__label">{busy ? 'Saving…' : 'Save'}</span>
            </button>
            <button className="ods-button" data-variant="ghost" type="button" onClick={() => setWriting(false)}>
              <span className="ods-button__label">Cancel</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

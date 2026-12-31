// What every edit sheet shares: saving state, problems per field, the error banner and the footer buttons.
import { useRef, useState, type ReactNode } from 'react';
import { errorText, type Change, type Problems } from '../lib/setup.ts';
import type { Dashboard } from '../lib/types.ts';

/** Applies one change and returns the id of anything new. Throws on failure. */
export type ApplyChange = (c: Change) => Promise<string | null>;

export interface SheetProps {
  d: Dashboard;
  online: boolean;
  apply: ApplyChange;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Saving state, problems per field and the error banner for one sheet. */
export function useSave(online: boolean) {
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

export function SaveFooter({ busy, onClose, extra, label = 'Save' }: { busy: boolean; onClose: () => void; extra?: ReactNode; label?: string }) {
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

export function Problem({ error, online }: { error: string | null; online: boolean }) {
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

import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';

/**
 * An ODS dialog: a centred dialog on wide screens, a bottom sheet on phones (ODS handles the switch).
 * Native <dialog> gives focus trapping, Escape to close and the backdrop for free.
 */
export function Sheet({
  title, description, open, onClose, onSubmit, children, footer, busy
}: {
  title: string;
  description?: string;
  open: boolean;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
  footer: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="ods-dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={onClose}
      onCancel={(e) => { if (busy) e.preventDefault(); }}
    >
      {open && (
        <form noValidate onSubmit={onSubmit} aria-busy={busy || undefined}>
          <header className="ods-dialog__header">
            <h2 className="ods-dialog__title" id={titleId}>{title}</h2>
            {description && <p className="ods-dialog__description" id={descId}>{description}</p>}
            <button className="ods-icon-button ods-dialog__close" type="button" aria-label="Close" onClick={onClose} disabled={busy}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
                strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M18 6L6 18M6 6l12 12" /></svg>
            </button>
          </header>
          <div className="ods-dialog__body">{children}</div>
          <footer className="ods-dialog__footer">{footer}</footer>
        </form>
      )}
    </dialog>
  );
}

/** A labelled ODS text field with hint and error, wired up for screen readers. */
export function Field({
  id, label, hint, error, optional, children
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  children: (describedBy: string | undefined, invalid: true | undefined) => ReactNode;
}) {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-msg` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="ods-field">
      <label className="ods-field__label" htmlFor={id}>
        {label} {optional && <span className="ods-field__optional">(optional)</span>}
      </label>
      {hint && <p className="ods-field__hint" id={`${id}-hint`}>{hint}</p>}
      {children(ids, error ? true : undefined)}
      {error && <p className="ods-field__message" id={`${id}-msg`}>{error}</p>}
    </div>
  );
}

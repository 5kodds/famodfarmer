import { useState, type FormEvent } from 'react';
import { sendFeedback, signupErrorText } from '../lib/signup.ts';

const RATINGS = [
  { value: 1, label: 'Not useful' },
  { value: 3, label: 'Somewhat' },
  { value: 5, label: 'Very useful' }
];

/** "Tell us what you think": goes straight to the FamodFarmer team. */
export function Feedback({ demo, screen }: { demo: boolean; screen: string }) {
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'sent' } | { kind: 'error'; text: string }>({ kind: 'idle' });
  const [invalid, setInvalid] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      setInvalid(true);
      document.getElementById('feedback-text')?.focus();
      return;
    }
    setInvalid(false);
    setState({ kind: 'sending' });
    try {
      await sendFeedback(message, rating, screen);
      setMessage('');
      setRating(null);
      setState({ kind: 'sent' });
    } catch (err) {
      setState({ kind: 'error', text: signupErrorText(err) });
    }
  };

  return (
    <section className="ods-card" id="feedback" aria-labelledby="feedback-title">
      <header className="ods-card__header">
        <h2 className="ods-card__title" id="feedback-title">Tell us what you think</h2>
      </header>
      <p className="ff-row__meta">What works, what's confusing, what you need. It goes straight to the FamodFarmer team.</p>
      {demo ? (
        <p className="ff-row__meta">Sign in to your farm to send feedback.</p>
      ) : (
        <form className="ff-form" onSubmit={submit} noValidate>
          <fieldset className="ff-fieldset">
            <legend className="ods-field__label">How useful is FamodFarmer so far? <span className="ods-field__optional">(optional)</span></legend>
            <div className="ff-inline-radios">
              {RATINGS.map((r) => (
                <label className="ods-radio" key={r.value}>
                  <input type="radio" className="ods-radio__input" name="feedback-rating" checked={rating === r.value}
                    onChange={() => setRating(r.value)} />
                  <span className="ods-radio__label">{r.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="ods-field">
            <label className="ods-field__label" htmlFor="feedback-text">Your feedback</label>
            <div className="ods-textarea">
              <textarea id="feedback-text" rows={4} maxLength={2000} value={message}
                onChange={(e) => { setMessage(e.target.value); if (state.kind !== 'sending') setState({ kind: 'idle' }); }}
                aria-invalid={invalid || undefined} aria-describedby={invalid ? 'feedback-msg' : undefined} />
            </div>
            {invalid && <p className="ods-field__message" id="feedback-msg">Write a few words first.</p>}
          </div>
          {state.kind === 'sent' && (
            <div className="ods-alert" data-variant="success" role="status">
              <div className="ods-alert__content"><p className="ods-alert__body">Thank you ✅ We read every message.</p></div>
            </div>
          )}
          {state.kind === 'error' && (
            <div className="ods-alert" data-variant="danger" role="alert">
              <div className="ods-alert__content"><p className="ods-alert__body">{state.text}</p></div>
            </div>
          )}
          <button className="ods-button" type="submit" aria-busy={state.kind === 'sending' || undefined}>
            {state.kind === 'sending' && <span className="ods-button__spinner" aria-hidden="true" />}
            <span className="ods-button__label">{state.kind === 'sending' ? 'Sending…' : 'Send feedback'}</span>
          </button>
        </form>
      )}
    </section>
  );
}

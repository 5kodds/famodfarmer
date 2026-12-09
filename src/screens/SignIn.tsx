import { useRef, useState, type FormEvent } from 'react';
import { Mark } from '../components/Icon.tsx';
import { BOT_NUMBER, supabase } from '../lib/supabase.ts';

/** "08012345678", "+234 801 234 5678" or "2348012345678" → "+2348012345678". */
export function toE164(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  if (/^0[789][01]\d{8}$/.test(digits)) return `+234${digits.slice(1)}`;
  if (/^234[789][01]\d{8}$/.test(digits)) return `+${digits}`;
  if (input.trim().startsWith('+') && /^\d{8,15}$/.test(digits)) return `+${digits}`;
  return null;
}

/** Sign in with a phone number and a one-time code (PRD F1). The code arrives on WhatsApp (auth-whatsapp-code hook). */
export function SignIn() {
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const phoneRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const e164 = toE164(phone);

  const sendCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!e164) {
      setError('Enter a Nigerian mobile number, like 0801 234 5678, or a number starting with +.');
      phoneRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await supabase!.auth.signInWithOtp({ phone: e164 });
    setBusy(false);
    if (error) {
      setError(
        "We couldn't send a code. Use the number your farm added. Setting up a new farm? Send \"hi\" to FamodFarmer on WhatsApp first, then try again."
      );
      return;
    }
    setStep('code');
    setTimeout(() => codeRef.current?.focus(), 0);
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit code.');
      codeRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await supabase!.auth.verifyOtp({ phone: e164!, token: code.trim(), type: 'sms' });
    setBusy(false);
    if (error) {
      setError('That code is wrong or has expired. Try again, or ask for a new code.');
      codeRef.current?.focus();
    }
  };

  const fieldId = step === 'phone' ? 'phone' : 'code';
  return (
    <main className="ff-signin" id="main">
      <div className="ods-card ff-signin__card">
        <div className="ff-signin__brand"><Mark size={40} /><span>Famod<strong>Farmer</strong></span></div>
        <h1 className="ff-signin__title">Farm records that <strong>talk back</strong></h1>

        {step === 'phone' ? (
          <form onSubmit={sendCode} noValidate>
            <div className="ods-field">
              <label className="ods-field__label" htmlFor={fieldId}>Your phone number</label>
              <p className="ods-field__hint" id="phone-hint">The number your farm added, or your own to set up a farm. We'll send a code on WhatsApp.</p>
              <div className="ods-input">
                <input ref={phoneRef} id={fieldId} type="tel" inputMode="tel" autoComplete="tel" value={phone}
                  onChange={(e) => setPhone(e.target.value)} placeholder="0801 234 5678"
                  aria-describedby={`phone-hint${error ? ' form-msg' : ''}`} aria-invalid={error ? true : undefined} />
              </div>
              {error && <p className="ods-field__message" id="form-msg">{error}</p>}
            </div>
            <button className="ods-button" data-size="lg" data-width="full" type="submit" aria-busy={busy || undefined}>
              {busy && <span className="ods-button__spinner" aria-hidden="true" />}
              <span className="ods-button__label">{busy ? 'Sending…' : 'Send code'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={verify} noValidate>
            <div className="ods-field">
              <label className="ods-field__label" htmlFor={fieldId}>Code</label>
              <p className="ods-field__hint" id="code-hint">We sent a 6-digit code to {e164} on WhatsApp.</p>
              <div className="ods-input">
                <input ref={codeRef} id={fieldId} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  aria-describedby={`code-hint${error ? ' form-msg' : ''}`} aria-invalid={error ? true : undefined} />
              </div>
              {error && <p className="ods-field__message" id="form-msg">{error}</p>}
            </div>
            <button className="ods-button" data-size="lg" data-width="full" type="submit" aria-busy={busy || undefined}>
              {busy && <span className="ods-button__spinner" aria-hidden="true" />}
              <span className="ods-button__label">{busy ? 'Checking…' : 'Sign in'}</span>
            </button>
            <button className="ods-button" data-variant="ghost" data-width="full" type="button"
              onClick={() => { setStep('phone'); setCode(''); setError(null); }}>
              <span className="ods-button__label">Use another number</span>
            </button>
          </form>
        )}
        {step === 'phone' && (
          <div className="ff-signin__new">
            <p className="ff-signin__new-title">New farm?</p>
            <ol className="ff-steps">
              <li>
                Send <strong>hi</strong> to FamodFarmer on WhatsApp
                {BOT_NUMBER ? <>: <a className="ods-link" href={`https://wa.me/${BOT_NUMBER}?text=hi`}>+{BOT_NUMBER}</a></> : '.'}
              </li>
              <li>Enter your number here and type the code it sends you.</li>
              <li>Add your farm and pens. Free while we test.</li>
            </ol>
          </div>
        )}
        <p className="ff-signin__demo"><a className="ods-link" href={`${import.meta.env.BASE_URL}?demo`}>See a sample farm</a></p>
      </div>
    </main>
  );
}

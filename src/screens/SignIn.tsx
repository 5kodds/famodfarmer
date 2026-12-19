import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Mark } from '../components/Icon.tsx';
import { BOT_NUMBER, supabase } from '../lib/supabase.ts';
import { messageUsFirst, whatsappDown } from '../../supabase/functions/_shared/core/messages.ts';

/** What went wrong when asking for a code, read from the sign-in hook's message (auth-whatsapp-code). */
export function codeProblem(message: string | undefined): 'message_us_first' | 'whatsapp_down' | 'other' {
  if (message?.includes(messageUsFirst())) return 'message_us_first';
  if (message?.includes(whatsappDown())) return 'whatsapp_down';
  return 'other';
}

/** The number the bot's welcome link fills in (?phone=234…), shown as the person would type it. */
export function phoneFromLink(search: string): string {
  const digits = (new URLSearchParams(search).get('phone') ?? '').replace(/\D/g, '');
  return /^234[789][01]\d{8}$/.test(digits) ? `0${digits.slice(3)}` : '';
}

const HI_LINK = BOT_NUMBER ? `https://wa.me/${BOT_NUMBER}?text=hi` : null;

/** A button that opens WhatsApp with "hi" already typed: one tap to start sign-up. */
function SendHiButton() {
  if (!HI_LINK) return null;
  return (
    <a className="ods-button" data-variant="secondary" data-width="full" href={HI_LINK} target="_blank" rel="noopener">
      <span className="ods-button__label">Send "hi" on WhatsApp</span>
    </a>
  );
}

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
  const [phone, setPhone] = useState(() => phoneFromLink(location.search));
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'message_us_first' | 'whatsapp_down' | 'other' | null>(null);
  const [down, setDown] = useState(false);
  const phoneRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const e164 = toE164(phone);

  // Is WhatsApp down? Then say so before anyone waits for a code that can't come.
  const checkStatus = async () => {
    const { data } = await supabase!.rpc('whatsapp_status');
    setDown(data?.down === true);
  };
  useEffect(() => {
    void checkStatus().catch(() => undefined);
    // The number came from the bot's welcome link: take it out of the address bar.
    if (new URLSearchParams(location.search).has('phone')) history.replaceState(null, '', location.pathname);
  }, []);

  const sendCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!e164) {
      setError('Enter a Nigerian mobile number, like 0801 234 5678, or a number starting with +.');
      phoneRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    setProblem(null);
    const { error } = await supabase!.auth.signInWithOtp({ phone: e164 });
    setBusy(false);
    if (error) {
      const kind = codeProblem(error.message);
      setProblem(kind);
      if (kind === 'whatsapp_down') setDown(true);
      setError(
        kind === 'message_us_first' ? 'We need a "hi" from this number on WhatsApp before we can send a code. Tap the button below, send it, wait for our welcome message, then tap Send code again.'
          : kind === 'whatsapp_down' ? "We can't send codes while WhatsApp is down."
            : "We couldn't send a code. Use the number your farm added. Setting up a new farm? Send \"hi\" on WhatsApp first (button below), then try again."
      );
      void checkStatus().catch(() => undefined);
      return;
    }
    setDown(false);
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

        {down && (
          <div className="ods-alert" data-variant="warning" role="status">
            <div className="ods-alert__content">
              <p className="ods-alert__title">WhatsApp is down right now</p>
              <p className="ods-alert__body">
                We can't send sign-in codes or reply on WhatsApp. We're fixing it, and your farm records are safe. Please try again later.
              </p>
            </div>
          </div>
        )}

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
            {problem === 'message_us_first' && <SendHiButton />}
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
                Send <strong>hi</strong> to FamodFarmer on WhatsApp{BOT_NUMBER ? <> (+{BOT_NUMBER})</> : ''} and wait for our welcome message.
              </li>
              <li>Come back within a day, enter your number here and type the code it sends you.</li>
              <li>Add your farm and pens. Free while we test.</li>
            </ol>
            {problem !== 'message_us_first' && <SendHiButton />}
          </div>
        )}
        <p className="ff-signin__demo"><a className="ods-link" href={`${import.meta.env.BASE_URL}?demo`}>See a sample farm</a> · <a className="ods-link" href={`${import.meta.env.BASE_URL}pricing/`}>See prices</a></p>
      </div>
    </main>
  );
}

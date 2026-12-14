import { useEffect, useState, type CSSProperties } from 'react';
// The official FamodFarmer lockup from the brand files, used as-is (never redrawn).
import lockup from '../assets/brand/famodfarmer-lockup.svg';
import { Icon, type IconName } from './Icon.tsx';
import { markSplashSeen, splashMode, type SplashMode } from '../lib/splash.ts';

// Brand intro shown over the app while it starts. The app loads underneath and is never blocked:
// the overlay only covers it, removes itself after ~3 s, and any tap or key skips it.
// Timing lives in app.css (.ff-splash); this file only decides whether it plays.

const FARM_PHOTO = `${import.meta.env.BASE_URL}splash/farm.webp`;
const PLAY_MS = 3200;
const STILL_MS = 1400;
const FADE_MS = 350;

// Layout follows the approved concept (FamodFarmer_Mobile_Splash_Concept.png), drawn on a
// 360 × 690 phone screen: the hub sits just above the middle and gently curved lines run out
// to crops, poultry, fish and records.
const HUB = { x: 187, y: 331 };
const NODES: { icon: IconName; x: number; y: number; bend: [number, number] }[] = [
  { icon: 'sprout', x: 86, y: 166, bend: [168, 226] },
  { icon: 'hen', x: 320, y: 186, bend: [268, 300] },
  { icon: 'fish', x: 47, y: 442, bend: [128, 424] },
  { icon: 'chart', x: 320, y: 469, bend: [232, 446] }
];
const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(2)}%`;

export function Splash() {
  const [mode] = useState<SplashMode>(splashMode);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(mode === 'off');
  const [photo, setPhoto] = useState(true);

  useEffect(() => {
    if (mode === 'off') return;
    markSplashSeen();
    const stay = mode === 'still' ? STILL_MS : PLAY_MS;
    const t1 = setTimeout(() => setLeaving(true), stay);
    const t2 = setTimeout(() => setGone(true), stay + FADE_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') skip();
    };
    addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      removeEventListener('keydown', onKey);
    };
  }, [mode]);

  function skip() {
    setLeaving(true);
    setTimeout(() => setGone(true), FADE_MS);
  }

  if (gone) return null;

  return (
    <button
      type="button"
      className={`ff-splash ff-splash--${mode}${leaving ? ' is-leaving' : ''}`}
      onClick={skip}
      aria-label="FamodFarmer. Your farm, one connected system. Tap to continue."
    >
      <span className="ff-splash__blob ff-splash__blob--top" aria-hidden="true" />
      <span className="ff-splash__blob ff-splash__blob--bottom" aria-hidden="true" />
      <span className="ff-splash__seed" aria-hidden="true" />

      {mode === 'full' && (
        <>
          <span className="ff-splash__scene ff-splash__scene--brand" aria-hidden="true">
            <img className="ff-splash__lockup" src={lockup} alt="" width={355} height={64} />
          </span>

          <span className="ff-splash__scene ff-splash__scene--farm" aria-hidden="true">
            {photo && (
              <img className="ff-splash__photo" src={FARM_PHOTO} alt="" decoding="async" onError={() => setPhoto(false)} />
            )}
            <span className="ff-splash__shade" />
            <span className="ff-splash__net">
              <svg className="ff-splash__lines" viewBox="0 0 360 690" preserveAspectRatio="none">
                <path className="ff-splash__ray" d={`M${HUB.x} ${HUB.y}H318`} pathLength={1} style={{ '--i': 4 } as CSSProperties} />
                {NODES.map((n, i) => (
                  <path
                    key={n.icon}
                    d={`M${HUB.x} ${HUB.y}Q${n.bend[0]} ${n.bend[1]} ${n.x} ${n.y}`}
                    pathLength={1}
                    style={{ '--i': i } as CSSProperties}
                  />
                ))}
              </svg>
              <span className="ff-splash__hub" style={{ left: pct(HUB.x, 360), top: pct(HUB.y, 690) }} />
              {NODES.map((n, i) => (
                <span
                  key={n.icon}
                  className="ff-splash__node"
                  style={{ left: pct(n.x, 360), top: pct(n.y, 690), '--i': i } as CSSProperties}
                >
                  <Icon name={n.icon} size={20} />
                </span>
              ))}
            </span>
            <span className="ff-splash__caption">
              Every part of your farm, <em>connected.</em>
            </span>
          </span>
        </>
      )}

      <span className="ff-splash__scene ff-splash__scene--promise">
        <img className="ff-splash__lockup ff-splash__lockup--small" src={lockup} alt="" width={355} height={64} />
        <span className="ff-splash__title">
          Your farm.
          <br />
          One connected system.
        </span>
        <span className="ff-splash__rule" aria-hidden="true" />
        <span className="ff-splash__verbs">Record. Monitor. Understand. Grow.</span>
        <span className="ff-splash__card">
          <WhatsAppMark />
          <span>Capture farm activities on WhatsApp. We turn them into useful records and insights.</span>
        </span>
      </span>
    </button>
  );
}

// WhatsApp's mark, used only to show it as one way in (as in the approved concept).
function WhatsAppMark() {
  return (
    <svg className="ff-splash__wa" viewBox="0 0 32 32" width={30} height={30} aria-hidden="true">
      <path
        fill="#25D366"
        d="M16 3C8.8 3 3 8.7 3 15.8c0 2.5.7 4.9 2 6.9L3.1 29l6.5-1.8c1.9 1 4.1 1.6 6.4 1.6 7.2 0 13-5.7 13-12.9S23.2 3 16 3z"
      />
      <path
        fill="#fff"
        d="M23.3 19.6c-.3.9-1.8 1.7-2.5 1.8-.6.1-1.4.1-2.3-.1-.5-.2-1.2-.4-2.1-.8-3.7-1.6-6.1-5.3-6.3-5.6-.2-.2-1.5-2-1.5-3.8 0-1.8.9-2.7 1.3-3.1.3-.3.7-.4 1-.4h.7c.2 0 .5-.1.8.6.3.7 1 2.5 1.1 2.7.1.2.1.4 0 .6-.1.2-.2.4-.4.6l-.6.7c-.2.2-.4.4-.2.8.2.4 1 1.6 2.1 2.6 1.4 1.3 2.6 1.7 3 1.9.4.2.6.2.8-.1.2-.3 1-1.1 1.2-1.5.3-.4.5-.3.9-.2.4.1 2.3 1.1 2.7 1.3.4.2.7.3.8.4.1.2.1.9-.2 1.7z"
      />
    </svg>
  );
}

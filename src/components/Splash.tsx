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

// Where the connection points sit on the farm photo, in % of the screen.
const NODES: { icon: IconName; x: number; y: number }[] = [
  { icon: 'sprout', x: 24, y: 28 },
  { icon: 'flock', x: 77, y: 22 },
  { icon: 'fish', x: 21, y: 68 },
  { icon: 'chart', x: 79, y: 63 }
];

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
              <svg className="ff-splash__lines">
                {NODES.map((n, i) => (
                  <line
                    key={n.icon}
                    x1="50%"
                    y1="46%"
                    x2={`${n.x}%`}
                    y2={`${n.y}%`}
                    pathLength={1}
                    style={{ '--i': i } as CSSProperties}
                  />
                ))}
              </svg>
              <span className="ff-splash__hub" />
              {NODES.map((n, i) => (
                <span
                  key={n.icon}
                  className="ff-splash__node"
                  style={{ left: `${n.x}%`, top: `${n.y}%`, '--i': i } as CSSProperties}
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
          <Icon name="chat" size={22} />
          <span>Capture farm activities on WhatsApp. We turn them into useful records and insights.</span>
        </span>
      </span>
    </button>
  );
}

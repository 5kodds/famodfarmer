// Lucide-style icons (1.8 px stroke, round caps), as the ODS look asks. Decorative unless labelled by their control.
const PATHS = {
  home: 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  flock: 'M16 7h.01M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.3-2.3L2 20M20 7l2 .5-2 .5M10 18v3M14 17.8V21M7 18a6 6 0 0 0 3.8-10.6',
  alert: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  farm: 'M2 20h20M4 20V10l8-6 8 6v10M10 20v-6h4v6',
  log: 'M8 2h8v4H8zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 14l2 2 4-4',
  sync: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  offline: 'M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.8M19 13a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.2-2.7M22 8.8A15 15 0 0 0 11 4.6M12 20h.01',
  mic: 'M9 3h6v11H9zM5 11a7 7 0 0 0 14 0M12 18v3',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  check: 'M20 6L9 17l-5-5',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  hen: 'M14.5 5.2c.4-1.2 1.8-1.6 2.7-.8M18.5 9.5 21 10.5l-2.5 1M12.5 9.5a3.5 3.5 0 0 1 6-2.4M18.5 9.5c0 5.2-3 9.5-7.5 9.5-4 0-7-2.8-7-6.8 0-1.4.4-2.6 1-3.5 1.2 2.3 3.6 3.6 6 3.1M15.8 8.3h.01M10 19v2.2M13 18.6v2.6',
  chat: 'M7.9 20A9 9 0 1 0 4 16.1L2 22z',
  records: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  sprout: 'M7 20h10M12 20v-8M12 12c0-4 2.5-6.5 7-7 0 4.5-2.5 7-7 7zM12 14c0-3-2-5-6-5.5 0 3.5 2 5.5 6 5.5z',
  fish: 'M2 12c2.6-4 6.6-6 10.6-6 2.4 0 4.4 1.4 5.4 3.2L22 6v12l-4-3.2c-1 1.8-3 3.2-5.4 3.2-4 0-8-2-10.6-6zM7 11h.01',
  chart: 'M3 3v18h18M7.5 16v-3M12 16V9M16.5 16v-6',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 18l6-6-6-6'
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className, size = 20 }: { name: IconName; className?: string; size?: number }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The FamodFarmer mark: a leaf shaped like a speech bubble. Colours follow the light/dark brand files. */
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg className="ff-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path className="ff-mark__leaf" d="M34 6C49.5 6 58 15.5 58 30.5C58 45.5 47.5 56 32.5 56H10V33.5C10 17.5 19.5 6 34 6Z" />
      <path className="ff-mark__vein" d="M19 47C26 38.5 33.5 30 45 19.5" fill="none" strokeWidth="4" strokeLinecap="round" />
      <path className="ff-mark__vein" d="M29.5 36V27.5M37 28.5H45.5" fill="none" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

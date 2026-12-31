export type Role = 'owner' | 'manager' | 'hand';

export interface Farm {
  id: string;
  name: string;
  location: string | null;
  timezone: string;
  reminderTime: string; // "18:00"
  feedBagKg: number;
}

export interface HouseRow {
  id: string;
  name: string;
  sort: number;
}

export interface FlockRow {
  id: string;
  houseId: string;
  kind: 'broiler' | 'layer';
  breed: string | null;
  startDate: string;
  birdsStart: number;
  /** Deaths logged since the flock started. */
  deadTotal: number;
}

export interface LogRow {
  houseId: string;
  date: string;
  dead: number | null;
  feedBags: number | null;
  feedKg: number | null;
  waterLitres: number | null;
  eggs: number | null;
  notes: string | null;
  source: 'whatsapp_voice' | 'whatsapp_text' | 'app_form';
  loggedBy: string | null;
  updatedAt: string;
  /** Typed in the app and still waiting for signal to send. */
  pending?: boolean;
}

export interface AlertRow {
  id: string;
  houseId: string | null;
  kind: 'mortality_high' | 'feed_drop' | 'eggs_drop' | 'missed_log' | 'vaccination_due';
  severity: 'danger' | 'warning' | 'info';
  title: string;
  body: string;
  date: string;
  status: 'open' | 'handled';
  handledNote: string | null;
  createdAt: string;
}

/** A vaccine for one flock: planned (`givenOn` null) or given. */
export interface VaccineRow {
  id: string;
  flockId: string;
  houseId: string;
  name: string;
  dueDate: string;
  repeatWeeks: number | null;
  givenOn: string | null;
  batch: string | null;
  note: string | null;
  recordedBy: string | null;
}

export interface MemberRow {
  id: string;
  name: string;
  phone: string;
  role: Role;
  lang: 'en' | 'pcm';
  getsReminders: boolean;
  getsAlerts: boolean;
  isMe: boolean;
}

/** Everything the owner screens show for one farm. */
export interface Dashboard {
  farm: Farm;
  houses: HouseRow[];
  flocks: FlockRow[];
  logs: LogRow[]; // last 30 days, newest first
  alerts: AlertRow[];
  /** Planned vaccines of active flocks, and everything given. */
  vaccines: VaccineRow[];
  members: MemberRow[];
  myRole: Role;
  syncedAt: string;
  demo: boolean;
}

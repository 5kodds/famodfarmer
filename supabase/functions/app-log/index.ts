// Logs typed in the app (PRD F3). The phone queues them with no signal and sends them here when it can.
// The caller is the signed-in person (their Supabase session token); they can only log for farms they are on.
// JWT verification is off at the gateway because this function checks the token itself (auth.getUser).
import { processAppLogs, type AppLogInput } from '../_shared/core/applog.ts';
import type { Member } from '../_shared/core/bot.ts';
import { serviceClient, supabaseStore } from '../_shared/supabase-store.ts';
import { whatsappChannel } from '../_shared/whatsapp.ts';

const db = serviceClient();
const deps = { store: supabaseStore(db), channel: whatsappChannel(db, 'app-log') };

// The app runs on another origin (GitHub Pages), so the browser asks first.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const { data: auth } = token ? await db.auth.getUser(token) : { data: { user: null } };
  const user = auth.user;
  if (!user) return json({ error: 'not signed in' }, 401);

  let body: { logs?: unknown[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad request' }, 400);
  }
  const logs: AppLogInput[] = (Array.isArray(body.logs) ? body.logs : []).slice(0, 50).map((x) => {
    const l = (x ?? {}) as Record<string, unknown>;
    return {
      clientId: String(l.clientId ?? ''), houseId: String(l.houseId ?? ''), date: String(l.date ?? ''),
      dead: num(l.dead), feedBags: num(l.feedBags), eggs: num(l.eggs), waterLitres: num(l.waterLitres), notes: str(l.notes)
    };
  });

  const result = await processAppLogs(logs, {
    house: async (id) => {
      const { data } = await db.from('houses').select('farm_id, name').eq('id', id).maybeSingle();
      return data ? { farmId: data.farm_id, name: data.name } : null;
    },
    member: async (farmId) => {
      const { data: m } = await db.from('farm_members').select('id, farm_id, name, phone, role, lang')
        .eq('farm_id', farmId).eq('user_id', user.id).maybeSingle();
      return m ? ({ id: m.id, farmId: m.farm_id, name: m.name, phone: m.phone, role: m.role, lang: m.lang } as Member) : null;
    }
  }, deps, new Date());
  return json(result);
});

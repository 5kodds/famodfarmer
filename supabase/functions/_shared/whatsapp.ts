// WhatsApp through Meta's Cloud API. Swapping provider means writing another Channel like this one.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import type { Channel, Inbound } from './core/bot.ts';
import { reportWhatsApp, type HealthSource } from './health.ts';

const API = `https://graph.facebook.com/${Deno.env.get('WHATSAPP_API_VERSION') ?? 'v23.0'}`;
const token = () => Deno.env.get('WHATSAPP_TOKEN') ?? '';
const phoneNumberId = () => Deno.env.get('WHATSAPP_PHONE_NUMBER_ID') ?? '';
const TEMPLATE_LANG = Deno.env.get('WHATSAPP_TEMPLATE_LANG') ?? 'en';
const WINDOW_MS = 24 * 3600 * 1000;

/** Check Meta's X-Hub-Signature-256 header against the raw request body. */
export async function verifySignature(rawBody: string, header: string | null): Promise<boolean> {
  const secret = Deno.env.get('WHATSAPP_APP_SECRET');
  if (!secret || !header?.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody)));
  const expected = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
  const given = header.slice('sha256='.length);
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export interface WaMessage {
  id: string;
  from: string;
  type: string;
  text?: { body: string };
  audio?: { id: string };
  voice?: { id: string };
  image?: { id: string; caption?: string };
  interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
  button?: { text: string };
  /** Present when the farm hand used WhatsApp's "reply" on one of our messages. */
  context?: { id: string };
}

/** Pull the incoming messages out of a webhook payload (status updates are skipped). */
export function messagesFrom(payload: unknown): WaMessage[] {
  const out: WaMessage[] = [];
  const p = payload as { entry?: { changes?: { value?: { messages?: WaMessage[] } }[] }[] };
  for (const e of p.entry ?? []) for (const c of e.changes ?? []) for (const m of c.value?.messages ?? []) out.push(m);
  return out;
}

export function toInbound(m: WaMessage): Inbound {
  return { ...inboundOf(m), messageId: m.id, contextId: m.context?.id } as Inbound;
}

function inboundOf(m: WaMessage): Inbound {
  const phone = m.from;
  if (m.type === 'reaction') return { phone, kind: 'reaction' };
  if (m.type === 'text' && m.text) return { phone, kind: 'text', text: m.text.body };
  if (m.type === 'button' && m.button) return { phone, kind: 'text', text: m.button.text };
  if (m.type === 'interactive' && m.interactive) {
    return { phone, kind: 'text', text: m.interactive.button_reply?.title ?? m.interactive.list_reply?.title ?? '' };
  }
  if (m.type === 'audio' && (m.audio || m.voice)) return { phone, kind: 'audio', mediaId: (m.audio ?? m.voice)!.id };
  if (m.type === 'image' && m.image) return { phone, kind: 'image', mediaId: m.image.id, caption: m.image.caption };
  return { phone, kind: 'other' };
}

/** Error 131056: too many messages to the same person too fast (about 1 every 6 s, bursts allowed). */
const PAIR_RATE_LIMIT = 131056;

interface PostResult { id: string | null; code: number | null; subcode: number | null; message: string | null }

async function post(body: Record<string, unknown>, attempt = 0): Promise<PostResult> {
  let res: Response;
  let json: any;
  try {
    res = await fetch(`${API}/${phoneNumberId()}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...body })
    });
    json = await res.json().catch(() => ({}));
  } catch (e) {
    console.error('WhatsApp send failed: network', (e as Error).name);
    return { id: null, code: null, subcode: null, message: 'network error' };
  }
  // Meta's advice: retry after 4^x seconds (1 s, then 4 s).
  if (!res.ok && json?.error?.code === PAIR_RATE_LIMIT && attempt < 2) {
    await new Promise((r) => setTimeout(r, 4 ** attempt * 1000));
    return post(body, attempt + 1);
  }
  if (!res.ok) {
    console.error('WhatsApp send failed', res.status, JSON.stringify(json));
    return { id: null, code: json?.error?.code ?? null, subcode: json?.error?.error_subcode ?? null, message: json?.error?.message ?? `HTTP ${res.status}` };
  }
  return { id: json?.messages?.[0]?.id ?? null, code: null, subcode: null, message: null };
}

/** Error 132001: no approved template with this name in this language. */
const TEMPLATE_MISSING = 132001;

/** Sends messages and reports every outcome to the health monitor (health.ts). */
function sender(db: SupabaseClient, source: HealthSource) {
  const report = async (r: PostResult) => {
    await reportWhatsApp(db, r.id ? { ok: true, via: 'send' } : { ok: false, via: 'send', code: r.code, subcode: r.subcode, message: r.message }, source);
    return r.id;
  };
  return {
    send: async (body: Record<string, unknown>) => report(await post(body)),
    /**
     * Sends a template. WhatsApp Manager offers both "English" (en) and "English (US)" (en_US), and a template made
     * in one doesn't exist in the other, so on "template doesn't exist" the other English code is tried once.
     */
    sendTemplate: async (to: string, template: Record<string, unknown>) => {
      const first = await post({ to, type: 'template', template: { ...template, language: { code: TEMPLATE_LANG } } });
      if (first.id || first.code !== TEMPLATE_MISSING || !TEMPLATE_LANG.startsWith('en')) return report(first);
      const other = TEMPLATE_LANG === 'en' ? 'en_US' : 'en';
      return report(await post({ to, type: 'template', template: { ...template, language: { code: other } } }));
    }
  };
}

/**
 * Asks Meta whether our number can send (Health Status API). Run hourly by daily-jobs, so an outage is noticed
 * even on a quiet day with nothing to send.
 */
export async function checkWhatsApp(db: SupabaseClient): Promise<{ ok: boolean; detail: string }> {
  let result: { ok: true } | { ok: false; code: number | null; subcode: number | null; message: string | null };
  try {
    const res = await fetch(`${API}/${phoneNumberId()}?fields=health_status`, { headers: { Authorization: `Bearer ${token()}` } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      result = { ok: false, code: json?.error?.code ?? null, subcode: json?.error?.error_subcode ?? null, message: json?.error?.message ?? `HTTP ${res.status}` };
    } else if (json?.health_status?.can_send_message === 'BLOCKED') {
      const why = (json.health_status.entities ?? []).flatMap((e: any) => e.errors ?? []).map((e: any) => e.error_description).filter(Boolean);
      result = { ok: false, code: 368, subcode: null, message: `Meta health status: BLOCKED. ${why.join(' ')}`.trim() };
    } else {
      result = { ok: true };
    }
  } catch (e) {
    result = { ok: false, code: null, subcode: null, message: `network error (${(e as Error).name})` };
  }
  await reportWhatsApp(db, result.ok ? { ok: true, via: 'health_check' } : { ...result, via: 'health_check' }, 'daily-jobs');
  return { ok: result.ok, detail: result.ok ? 'ok' : result.message ?? 'failed' };
}

/**
 * Send a web app sign-in code. Inside the 24-hour window it's a plain message; outside it, Meta only allows an
 * approved Authentication template (ff_login_code, "Copy code" button). The code itself is never logged.
 * Returns false when WhatsApp refused the message.
 */
export async function sendLoginCode(db: SupabaseClient, phone: string, code: string, text: string): Promise<boolean> {
  const { send, sendTemplate } = sender(db, 'auth-whatsapp-code');
  const { data } = await db.from('wa_contacts').select('last_inbound_at').eq('phone', phone).maybeSingle();
  const inWindow = !!data && Date.now() - new Date(data.last_inbound_at).getTime() < WINDOW_MS - 5 * 60 * 1000;
  const template = Deno.env.get('WHATSAPP_LOGIN_TEMPLATE') ?? 'ff_login_code';
  const id = inWindow
    ? await send({ to: phone, type: 'text', text: { body: text, preview_url: false } })
    : await sendTemplate(phone, {
      name: template,
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }
      ]
    });
  await db.from('wa_messages').insert({
    direction: 'out', phone, kind: inWindow ? 'login_code' : `template:${template}`, body: 'Sign-in code (not stored)',
    wa_message_id: id, payload: null
  });
  return id !== null;
}

export function whatsappChannel(db: SupabaseClient, source: HealthSource = 'whatsapp-webhook'): Channel {
  const { send, sendTemplate } = sender(db, source);
  // The farm is recorded so a reply to this message (e.g. to a reminder) can be matched to its farm.
  const log = async (phone: string, kind: string, text: string, id: string | null, payload?: unknown, farmId?: string) => {
    await db.from('wa_messages').insert({
      direction: 'out', phone, kind, body: text, wa_message_id: id, payload: payload ?? null, farm_id: farmId ?? null
    });
  };

  const inWindow = async (phone: string) => {
    const { data } = await db.from('wa_contacts').select('last_inbound_at').eq('phone', phone).maybeSingle();
    return !!data && Date.now() - new Date(data.last_inbound_at).getTime() < WINDOW_MS - 5 * 60 * 1000;
  };

  return {
    async reply(phone, text, farmId) {
      const id = await send({ to: phone, type: 'text', text: { body: text, preview_url: false } });
      await log(phone, 'text', text, id, undefined, farmId);
    },

    async notify(phone, text, template, farmId) {
      if (await inWindow(phone)) {
        const id = await send({ to: phone, type: 'text', text: { body: text, preview_url: false } });
        await log(phone, 'text', text, id, undefined, farmId);
        return;
      }
      const id = await sendTemplate(phone, {
        name: template.name,
        components: [{ type: 'body', parameters: template.params.map((t) => ({ type: 'text', text: t.slice(0, 1000) })) }]
      });
      await log(phone, `template:${template.name}`, text, id, template, farmId);
    },

    async download(mediaId) {
      const meta = await fetch(`${API}/${mediaId}`, { headers: { Authorization: `Bearer ${token()}` } });
      if (!meta.ok) throw new Error(`media lookup failed: ${meta.status}`);
      const { url, mime_type } = await meta.json();
      const file = await fetch(url, { headers: { Authorization: `Bearer ${token()}` } });
      if (!file.ok) throw new Error(`media download failed: ${file.status}`);
      return { bytes: new Uint8Array(await file.arrayBuffer()), mime: mime_type ?? file.headers.get('content-type') ?? 'application/octet-stream' };
    }
  };
}

// Supabase Auth "Send SMS" hook: sends the web app sign-in code on WhatsApp instead of SMS (PRD F1).
// Supabase Auth calls this when someone asks for a code; it's signed with the hook secret (SEND_SMS_HOOK_SECRET).
// Numbers on a farm get a code. A new number (someone setting up a farm) gets one only if it has messaged the bot
// in the last 24 hours: that's their WhatsApp opt-in, the code goes as a free normal message, and strangers
// can't run up message costs.
// Deploy with JWT verification off: the hook signature is the check.
import { loginCode, messageUsFirst, whatsappDown } from '../_shared/core/messages.ts';
import { verifyWebhook } from '../_shared/core/webhook-signature.ts';
import { serviceClient } from '../_shared/supabase-store.ts';
import { sendLoginCode } from '../_shared/whatsapp.ts';

const db = serviceClient();

const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ error: { http_code: status, message } }), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

async function whatsappIsDown(): Promise<boolean> {
  const { data } = await db.from('service_health').select('status').eq('service', 'whatsapp').maybeSingle();
  return data?.status === 'down';
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail(405, 'method not allowed');
  const body = await req.text();
  const ok = await verifyWebhook(Deno.env.get('SEND_SMS_HOOK_SECRET'), {
    'webhook-id': req.headers.get('webhook-id'),
    'webhook-timestamp': req.headers.get('webhook-timestamp'),
    'webhook-signature': req.headers.get('webhook-signature')
  }, body);
  if (!ok) return fail(401, 'bad signature');

  const payload = JSON.parse(body) as { user?: { phone?: string }; sms?: { otp?: string } };
  const phone = (payload.user?.phone ?? '').replace(/\D/g, '');
  const code = payload.sms?.otp ?? '';
  if (!phone || !/^\d{6}$/.test(code)) return fail(400, 'missing phone or code');

  const { data: member, error } = await db.from('farm_members').select('id').eq('phone', phone).limit(1).maybeSingle();
  if (error) {
    console.error('member lookup failed', error.message);
    return fail(500, "We couldn't send a code just now. Try again in a minute.");
  }
  if (!member) {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count, error: e2 } = await db.from('wa_messages').select('id', { count: 'exact', head: true })
      .eq('phone', phone).eq('direction', 'in').gte('created_at', since);
    if (e2) {
      console.error('message lookup failed', e2.message);
      return fail(500, "We couldn't send a code just now. Try again in a minute.");
    }
    if (!count) {
      // During an outage their "hi" can't reach us either, so "send hi first" would send them in circles.
      if (await whatsappIsDown()) return fail(503, whatsappDown());
      return fail(403, messageUsFirst());
    }
  }

  const sent = await sendLoginCode(db, phone, code, loginCode(code));
  if (!sent) {
    // While WhatsApp is down (health.ts), say so plainly instead of "try again in a minute".
    if (await whatsappIsDown()) return fail(503, whatsappDown());
    return fail(502, "WhatsApp didn't accept the message. Please try again in a few minutes.");
  }
  // Supabase Auth needs a JSON body with a Content-Type, even on success, or it reports the hook as failed.
  return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
});

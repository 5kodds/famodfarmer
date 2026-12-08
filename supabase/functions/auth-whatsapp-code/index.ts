// Supabase Auth "Send SMS" hook: sends the web app sign-in code on WhatsApp instead of SMS (PRD F1).
// Supabase Auth calls this when someone asks for a code; it's signed with the hook secret (SEND_SMS_HOOK_SECRET).
// Only numbers already on a farm get a code, so strangers can't run up message costs.
// Deploy with JWT verification off: the hook signature is the check.
import { loginCode, notOnAFarm } from '../_shared/core/messages.ts';
import { verifyWebhook } from '../_shared/core/webhook-signature.ts';
import { serviceClient } from '../_shared/supabase-store.ts';
import { sendLoginCode } from '../_shared/whatsapp.ts';

const db = serviceClient();

const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ error: { http_code: status, message } }), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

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
  if (!member) return fail(403, notOnAFarm());

  const sent = await sendLoginCode(db, phone, code, loginCode(code));
  if (!sent) return fail(502, "WhatsApp didn't accept the message. Try again in a minute.");
  // Supabase Auth needs a JSON body with a Content-Type, even on success, or it reports the hook as failed.
  return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
});

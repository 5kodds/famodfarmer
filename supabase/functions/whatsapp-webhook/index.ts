// WhatsApp webhook: Meta calls this for every message a farm hand sends to the bot.
// Deploy with JWT verification off (Meta can't send a Supabase JWT); requests are checked with the app secret instead.
/// <reference path="../_shared/edge-runtime.d.ts" />
import { handleInbound } from '../_shared/core/bot.ts';
import { aiReader } from '../_shared/ai.ts';
import { serviceClient, supabaseStore } from '../_shared/supabase-store.ts';
import { messagesFrom, toInbound, verifySignature, whatsappChannel, type WaMessage } from '../_shared/whatsapp.ts';

const db = serviceClient();
const deps = { store: supabaseStore(db), channel: whatsappChannel(db), reader: aiReader };

async function process(m: WaMessage) {
  // Meta retries webhooks; the unique message id makes each message count once.
  const { error } = await db.from('wa_messages').insert({
    direction: 'in', phone: m.from, wa_message_id: m.id, kind: m.type,
    body: m.text?.body ?? m.image?.caption ?? null, payload: m
  });
  if (error) {
    if (error.code === '23505') return; // already handled
    console.error('could not record message', error.message);
  }
  await db.from('wa_contacts').upsert({ phone: m.from, last_inbound_at: new Date().toISOString() });
  try {
    await handleInbound(toInbound(m), deps);
  } catch (e) {
    console.error('handling failed', m.id, e);
    await deps.channel.reply(m.from, 'Sorry, something went wrong on our side. Please send it again in a few minutes.');
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  // Meta's one-time check when the webhook URL is saved.
  if (req.method === 'GET') {
    const ok = url.searchParams.get('hub.mode') === 'subscribe' &&
      url.searchParams.get('hub.verify_token') === Deno.env.get('WHATSAPP_VERIFY_TOKEN');
    return ok ? new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 }) : new Response('forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });

  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get('x-hub-signature-256')))) {
    return new Response('bad signature', { status: 401 });
  }
  const messages = messagesFrom(JSON.parse(raw));
  // Answer Meta straight away; reading a voice note takes a few seconds and runs after the response.
  EdgeRuntime.waitUntil(Promise.all(messages.map(process)));
  return new Response('ok', { status: 200 });
});

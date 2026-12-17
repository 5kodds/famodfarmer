import { describe, expect, it } from 'vitest';
import { signWebhook, verifyWebhook } from '../supabase/functions/_shared/core/webhook-signature.ts';
import { loginCode } from '../supabase/functions/_shared/core/messages.ts';

// Test secret in Supabase's format: "v1,whsec_" + base64 key.
const SECRET = `v1,whsec_${btoa('a test secret of 32 bytes length!')}`;
const NOW = 1_796_680_000;
const body = JSON.stringify({ user: { phone: '2348012345678' }, sms: { otp: '123456' } });

async function headers(at = NOW, secret = SECRET) {
  return {
    'webhook-id': 'msg_1',
    'webhook-timestamp': String(at),
    'webhook-signature': await signWebhook(secret, 'msg_1', String(at), body)
  };
}

describe('Auth hook signature', () => {
  it('accepts a correctly signed, recent request', async () => {
    expect(await verifyWebhook(SECRET, await headers(), body, NOW)).toBe(true);
  });

  it('matches the Standard Webhooks reference signature', async () => {
    // Example from the Standard Webhooks spec (secret, id, timestamp, payload → signature).
    const sig = await signWebhook(
      'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw', 'msg_p5jXN8AQM9LWM0D4loKWxJek', '1614265330', '{"test": 2432232314}'
    );
    expect(sig).toBe('v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=');
  });

  it('rejects a changed body, a wrong secret, an old timestamp and missing headers', async () => {
    const h = await headers();
    expect(await verifyWebhook(SECRET, h, body.replace('123456', '654321'), NOW)).toBe(false);
    expect(await verifyWebhook(`v1,whsec_${btoa('another secret')}`, h, body, NOW)).toBe(false);
    expect(await verifyWebhook(SECRET, await headers(NOW - 600), body, NOW)).toBe(false);
    expect(await verifyWebhook(SECRET, { ...h, 'webhook-signature': null }, body, NOW)).toBe(false);
    expect(await verifyWebhook(undefined, h, body, NOW)).toBe(false);
    expect(await verifyWebhook('not base64 !!', h, body, NOW)).toBe(false);
  });

  it('accepts any one of several signatures (secret rotation)', async () => {
    const h = await headers();
    expect(await verifyWebhook(SECRET, { ...h, 'webhook-signature': `v1,old= ${h['webhook-signature']}` }, body, NOW)).toBe(true);
  });
});

describe('sign-in code message', () => {
  it('puts the code first and stays within 3 lines', () => {
    const text = loginCode('482913');
    expect(text.startsWith('482913 ')).toBe(true);
    expect(text.split('\n').length).toBeLessThanOrEqual(3);
  });
});

describe('Sign-in screen helpers', async () => {
  const { codeProblem, phoneFromLink } = await import('../src/screens/SignIn.tsx');
  const { messageUsFirst, whatsappDown } = await import('../supabase/functions/_shared/core/messages.ts');

  it('recognises the hook\'s "send hi first" and "WhatsApp is down" answers', () => {
    expect(codeProblem(messageUsFirst())).toBe('message_us_first');
    expect(codeProblem(`Error: ${whatsappDown()}`)).toBe('whatsapp_down');
    expect(codeProblem('Error sending SMS')).toBe('other');
    expect(codeProblem(undefined)).toBe('other');
  });

  it('fills in the number from the welcome link, and only a valid Nigerian number', () => {
    expect(phoneFromLink('?phone=2348099999999')).toBe('08099999999');
    expect(phoneFromLink('?phone=12345')).toBe('');
    expect(phoneFromLink('')).toBe('');
  });
});

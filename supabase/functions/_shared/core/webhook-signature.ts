// Standard Webhooks signatures (https://www.standardwebhooks.com), as Supabase Auth hooks send them.
// Signed content is "<webhook-id>.<webhook-timestamp>.<raw body>", HMAC-SHA256 with the base64 secret
// that follows "v1,whsec_" in the hook secret. Web Crypto only, so it runs in Deno, browsers and Node.

const TOLERANCE_SECONDS = 5 * 60;

function fromBase64(s: string): ArrayBuffer {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The secret's key bytes: accepts "v1,whsec_<base64>", "whsec_<base64>" or plain base64. */
function keyBytes(secret: string): ArrayBuffer {
  return fromBase64(secret.trim().replace(/^v1,/, '').replace(/^whsec_/, ''));
}

export async function signWebhook(secret: string, id: string, timestamp: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', keyBytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${timestamp}.${body}`));
  return `v1,${toBase64(new Uint8Array(mac))}`;
}

/**
 * True when the headers carry a valid, recent signature of `body`.
 * `headers` uses lower-case names: webhook-id, webhook-timestamp, webhook-signature.
 */
export async function verifyWebhook(
  secret: string | undefined,
  headers: Record<string, string | null | undefined>,
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<boolean> {
  const id = headers['webhook-id'];
  const timestamp = headers['webhook-timestamp'];
  const signatures = headers['webhook-signature'];
  if (!secret || !id || !timestamp || !signatures) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > TOLERANCE_SECONDS) return false;
  let expected: string;
  try {
    expected = await signWebhook(secret, id, timestamp, body);
  } catch {
    return false; // secret isn't valid base64
  }
  // The header can hold several space-separated signatures (during secret rotation).
  return signatures.split(' ').some((s) => sameText(s, expected));
}

// Gemini: one model both listens to the voice note and reads the numbers. Two ways in:
//  - GEMINI_API_KEY: a Gemini API key from Google AI Studio (has a free tier; on the free tier Google may use
//    the content to improve its products, so turn on billing in AI Studio before real farms join).
//  - GCP_SERVICE_ACCOUNT_JSON: a Google Cloud service account key, for Vertex AI (billed to the Cloud project).
// If both are set, Vertex is used. Optional: GEMINI_MODEL, and GCP_LOCATION for Vertex.
import type { Reader } from './core/bot.ts';
import { answerRules } from './core/facts.ts';
import type { Lang } from './core/types.ts';
import { normaliseParse, systemPrompt } from './core/parse.ts';

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
}

const MODEL = () => Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.8-flash';
const LOCATION = () => Deno.env.get('GCP_LOCATION') ?? 'global';

const useVertex = () => !!Deno.env.get('GCP_SERVICE_ACCOUNT_JSON');
const apiKey = () => Deno.env.get('GEMINI_API_KEY')?.trim();

export function hasGemini(): boolean {
  return useVertex() || !!apiKey();
}

function account(): ServiceAccount {
  const raw = Deno.env.get('GCP_SERVICE_ACCOUNT_JSON');
  if (!raw) throw new Error('GCP_SERVICE_ACCOUNT_JSON is not set');
  const sa = JSON.parse(raw) as ServiceAccount;
  if (!sa.client_email || !sa.private_key || !sa.project_id) throw new Error('GCP_SERVICE_ACCOUNT_JSON is not a service account key');
  return sa;
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = (s: string) => b64url(new TextEncoder().encode(s));

/** Standard base64 for binary data, in chunks so long voice notes don't overflow the call stack. */
function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

let cached: { token: string; expires: number } | null = null;

/** A short-lived Google access token from the service account (signed JWT exchanged at Google's token endpoint). */
async function accessToken(): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const sa = account();
  const now = Math.floor(Date.now() / 1000);
  const header = b64urlText(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64urlText(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${b64url(sig)}`
    })
  });
  if (!res.ok) throw new Error(`Google token failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  cached = { token: json.access_token, expires: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return cached.token;
}

/** Where to send the request, and how to sign it: Vertex with a service account, or the Gemini API with a key. */
async function endpoint(): Promise<{ url: string; headers: Record<string, string> }> {
  if (useVertex()) {
    const sa = account();
    const loc = LOCATION();
    const host = loc === 'global' ? 'aiplatform.googleapis.com' : `${loc}-aiplatform.googleapis.com`;
    return {
      url: `https://${host}/v1/projects/${sa.project_id}/locations/${loc}/publishers/google/models/${MODEL()}:generateContent`,
      headers: { Authorization: `Bearer ${await accessToken()}` }
    };
  }
  const key = apiKey();
  if (!key) throw new Error('Neither GCP_SERVICE_ACCOUNT_JSON nor GEMINI_API_KEY is set');
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${MODEL()}:generateContent`,
    headers: { 'x-goog-api-key': key }
  };
}

/** Google answers 503 ("high demand") or 429 now and then; these usually clear within seconds. */
const RETRY_DELAYS_MS = [1500, 4000];

async function generate(body: Record<string, unknown>): Promise<string> {
  const { url, headers } = await endpoint();
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    res = await fetch(url, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (res.ok || ![429, 500, 503].includes(res.status) || attempt >= RETRY_DELAYS_MS.length) break;
    await res.body?.cancel();
    await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
  }
  if (!res.ok) throw new Error(`Gemini failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  const parts = json?.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p: { text?: string }) => p.text ?? '').join('').trim();
}

/** Word-for-word transcript of a WhatsApp voice note (Ogg/Opus). */
async function transcribe(audio: Uint8Array, mime: string): Promise<string> {
  return await generate({
    contents: [{
      role: 'user',
      parts: [
        { inlineData: { mimeType: mime.split(';')[0], data: base64(audio) } },
        {
          text: 'This is a WhatsApp voice note from a poultry farm hand in Nigeria, often in Nigerian Pidgin, sometimes with Yoruba, Hausa or Igbo words. ' +
            'Write down exactly what is said, word for word, in the words used. Do not translate, summarise or add anything. ' +
            'Words you will often hear: pen, house, birds, die, dead, bags of feed, crates, eggs, water, vaccine, Oga. ' +
            'In a Nigerian accent "birds" can sound like "beds": write "birds" when it is about the flock. ' +
            'If nothing can be heard, reply with nothing.'
        }
      ]
    }],
    generationConfig: { temperature: 0 }
  });
}

// The same fields as the record_farm_log tool, in Gemini's schema format (same on Vertex and the Gemini API).
const num = { type: 'NUMBER', nullable: true };
const LOG_SCHEMA = {
  type: 'OBJECT',
  properties: {
    entries: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          house: { type: 'STRING', nullable: true },
          dead: num,
          feed_bags: num,
          feed_kg: num,
          water_litres: num,
          eggs: num,
          notes: { type: 'STRING', nullable: true }
        },
        required: ['house', 'dead', 'feed_bags', 'feed_kg', 'water_litres', 'eggs', 'notes']
      }
    },
    language: { type: 'STRING', enum: ['en', 'pcm'] },
    unclear: { type: 'ARRAY', items: { type: 'STRING' } }
  },
  required: ['entries', 'language', 'unclear']
};

/** Read the farm numbers into the fixed log fields, as JSON in the shape above. */
async function parse(text: string, houseNames: string[], today: string) {
  const out = await generate({
    systemInstruction: {
      parts: [{
        text: systemPrompt(houseNames, today).replace(
          'Always answer by calling record_farm_log.',
          'Answer only with JSON: entries (house, dead, feed_bags, feed_kg, water_litres, eggs, notes), language (en or pcm) and unclear.'
        )
      }]
    },
    contents: [{ role: 'user', parts: [{ text: text.slice(0, 4000) }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: LOG_SCHEMA }
  });
  let raw: unknown = null;
  try {
    raw = JSON.parse(out);
  } catch {
    console.error('Gemini returned something that is not JSON', out.slice(0, 200));
  }
  return normaliseParse(raw);
}

/** Words a short answer from the farm facts. */
async function answer(question: string, facts: string, lang: Lang): Promise<string> {
  return await generate({
    systemInstruction: { parts: [{ text: `${answerRules(lang)}\n\nFARM FACTS\n${facts}` }] },
    contents: [{ role: 'user', parts: [{ text: question.slice(0, 1000) }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 300 }
  });
}

export const geminiReader: Reader = { transcribe, parse, answer };

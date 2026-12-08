// Speech to text and reading the numbers. Both sit behind the Reader interface, so either can be swapped.
//  - Hearing voice notes: Gemini when GEMINI_API_KEY or GCP_SERVICE_ACCOUNT_JSON is set (Claude's API takes no
//    audio), otherwise any OpenAI-compatible speech-to-text endpoint.
//  - Reading the numbers: Claude when ANTHROPIC_API_KEY is set, otherwise Gemini. If Claude fails (no credit,
//    an outage), Gemini reads them instead, so a farm hand never waits on one provider.
import type { Reader } from './core/bot.ts';
import { LOG_TOOL, normaliseParse, systemPrompt } from './core/parse.ts';
import { answerRules } from './core/facts.ts';
import type { Lang } from './core/types.ts';
import { geminiReader, hasGemini } from './gemini.ts';

/**
 * Speech to text through any OpenAI-compatible /audio/transcriptions endpoint
 * (OpenAI, Groq and others offer one). Configure with STT_API_URL, STT_API_KEY and STT_MODEL.
 * WhatsApp voice notes arrive as Ogg/Opus, which these endpoints accept.
 */
async function transcribe(audio: Uint8Array, mime: string): Promise<string> {
  const url = Deno.env.get('STT_API_URL') ?? 'https://api.openai.com/v1/audio/transcriptions';
  const key = Deno.env.get('STT_API_KEY');
  if (!key) throw new Error('STT_API_KEY is not set');
  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mpeg') ? 'mp3' : mime.includes('mp4') || mime.includes('m4a') ? 'm4a' : 'ogg';
  const form = new FormData();
  form.append('file', new Blob([audio.slice()], { type: mime.split(';')[0] }), `voice.${ext}`);
  form.append('model', Deno.env.get('STT_MODEL') ?? 'whisper-1');
  // A hint with farm words helps the model with Pidgin and Nigerian accents.
  form.append('prompt', 'Poultry farm daily report from Nigeria, often in Pidgin: house, pen, birds die, dead, bags of feed, crates, eggs, water, vaccine, Oga.');
  const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form });
  if (!res.ok) throw new Error(`transcription failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  return String(json.text ?? '');
}

/** Claude reads the transcript into the fixed log fields by calling the record_farm_log tool. */
async function parse(text: string, houseNames: string[], today: string) {
  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set');
  const workspace = Deno.env.get('ANTHROPIC_WORKSPACE_ID')?.trim();
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
      // Needed only for an organisation key that isn't tied to one workspace.
      ...(workspace ? { 'anthropic-workspace-id': workspace } : {})
    },
    body: JSON.stringify({
      model: Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-haiku-5-5',
      max_tokens: 1024,
      system: systemPrompt(houseNames, today),
      tools: [LOG_TOOL],
      tool_choice: { type: 'tool', name: LOG_TOOL.name },
      messages: [{ role: 'user', content: text.slice(0, 4000) }]
    })
  });
  if (!res.ok) throw new Error(`parse failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  const call = (json.content ?? []).find((c: { type: string }) => c.type === 'tool_use');
  return normaliseParse(call?.input);
}

/** Claude words a short answer from the farm facts. */
async function answer(question: string, facts: string, lang: Lang): Promise<string> {
  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set');
  const workspace = Deno.env.get('ANTHROPIC_WORKSPACE_ID')?.trim();
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json',
      ...(workspace ? { 'anthropic-workspace-id': workspace } : {})
    },
    body: JSON.stringify({
      model: Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-haiku-5-5',
      max_tokens: 300,
      system: `${answerRules(lang)}\n\nFARM FACTS\n${facts}`,
      messages: [{ role: 'user', content: question.slice(0, 1000) }]
    })
  });
  if (!res.ok) throw new Error(`answer failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  return (json.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('').trim();
}

const hasClaude = () => Boolean(Deno.env.get('ANTHROPIC_API_KEY')?.trim());

/** Picks the provider at call time, so changing secrets needs no redeploy. */
export const aiReader: Reader = {
  transcribe: (audio, mime) => (hasGemini() ? geminiReader.transcribe(audio, mime) : transcribe(audio, mime)),
  parse: async (text, houses, today) => {
    if (!hasClaude()) return geminiReader.parse(text, houses, today);
    try {
      return await parse(text, houses, today);
    } catch (e) {
      if (!hasGemini()) throw e;
      console.error('Claude could not read the log, using Gemini instead:', e instanceof Error ? e.message : e);
      return geminiReader.parse(text, houses, today);
    }
  },
  answer: async (question, facts, lang) => {
    if (!hasClaude()) return geminiReader.answer(question, facts, lang);
    try {
      return await answer(question, facts, lang);
    } catch (e) {
      if (!hasGemini()) throw e;
      console.error('Claude could not answer, using Gemini instead:', e instanceof Error ? e.message : e);
      return geminiReader.answer(question, facts, lang);
    }
  }
};

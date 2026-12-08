// Turning a farm hand's words into log entries (PRD F5).
// The language model only reads; a person always confirms before anything is saved.
import type { Lang, ParseResult, ParsedEntry } from './types.ts';

/** The tool the model must call. Forcing a tool call gives us JSON in a fixed shape. */
export const LOG_TOOL = {
  name: 'record_farm_log',
  description: "Record the numbers from a poultry farm hand's daily report, one entry per pen (or house) mentioned.",
  input_schema: {
    type: 'object',
    properties: {
      entries: {
        type: 'array',
        description: 'One entry per house or pen mentioned. Empty if the message has no farm numbers.',
        items: {
          type: 'object',
          properties: {
            house: { type: ['string', 'null'], description: 'The house or pen exactly as named, e.g. "Pen 2". null if not said.' },
            dead: { type: ['number', 'null'], description: 'Birds that died today. 0 if they said none died. null if not mentioned.' },
            feed_bags: { type: ['number', 'null'], description: 'Bags of feed used today, if given in bags.' },
            feed_kg: { type: ['number', 'null'], description: 'Feed used today in kilograms, if given in kg.' },
            water_litres: { type: ['number', 'null'], description: 'Water used today in litres.' },
            eggs: { type: ['number', 'null'], description: 'Eggs collected today, as single eggs. Convert crates at 30 eggs per crate.' },
            notes: { type: ['string', 'null'], description: 'What the farm hand reported that is not a number (sick birds, vaccination given, problems), in plain short English. Never remarks about the transcript. null if nothing.' }
          },
          required: ['house', 'dead', 'feed_bags', 'feed_kg', 'water_litres', 'eggs', 'notes']
        }
      },
      language: { type: 'string', enum: ['en', 'pcm'], description: 'pcm if the report is mostly in Nigerian Pidgin, otherwise en.' },
      unclear: {
        type: 'array',
        items: { type: 'string' },
        description: 'Short phrases for anything you could not read with confidence, e.g. "the feed number for Pen 3".'
      }
    },
    required: ['entries', 'language', 'unclear']
  }
} as const;

export function systemPrompt(houseNames: string[], today: string): string {
  return [
    "You read daily reports from poultry farm hands in Nigeria and record the numbers. Reports come as WhatsApp voice-note transcripts or typed messages, in English, Nigerian Pidgin, or a mix, sometimes with Yoruba, Hausa or Igbo words.",
    `Today is ${today}. This farm's pens are: ${houseNames.join(', ') || 'not set up yet'}.`,
    'Rules:',
    '- Only record numbers the farm hand actually said. Never guess or fill in a number. If a field is not mentioned, use null.',
    '- "None die", "nothing die", "no death" means dead = 0.',
    '- Pidgin words: "die", "don die", "kpai" = dead; "bag" or "bags" = bags of feed; "crate" = 30 eggs; "Oga" = the owner.',
    '- Spoken numbers can be in words ("five", "three hundred and ten", "two crates and ten") or in Yoruba/Hausa/Igbo; convert them to digits.',
    '- If one number could belong to two fields and you cannot tell which, leave both null and add it to unclear.',
    '- Keep each pen separate. Farm hands may say "pen" or "house" for the same thing. If no pen is named, use null for house.',
    '- Write the pen as the farm hand said it ("pen one", "Eruwa"). Never swap it for a different pen on the list because the said one is missing.',
    '- Speech-to-text often writes "birds" as "beds" or "bed": "two beds die", "two dead beds" and "two beds added" mean 2 birds dead.',
    '- Notes are only what the farm hand reported that is not a number (sick birds, vaccine given, a problem), short and plain. Never your own remarks about the transcript, words or names: put doubts in unclear. Never add advice, a diagnosis or a medicine dose.',
    '- language is pcm only when the report is mostly in Nigerian Pidgin. English with a Pidgin word or two ("Oga", "na") is en.',
    'Always answer by calling record_farm_log.'
  ].join('\n');
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? n : null;
};
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 500) : null);

/** Check and clean what the model returned. Anything malformed becomes "not mentioned", never a made-up value. */
export function normaliseParse(raw: unknown): ParseResult {
  const r = (raw ?? {}) as Record<string, unknown>;
  const lang: Lang = r.language === 'pcm' ? 'pcm' : 'en';
  const unclear = Array.isArray(r.unclear) ? r.unclear.map(str).filter((s): s is string => !!s).slice(0, 5) : [];
  const entries: ParsedEntry[] = (Array.isArray(r.entries) ? r.entries : [])
    .map((e: unknown) => {
      const x = (e ?? {}) as Record<string, unknown>;
      const dead = num(x.dead);
      return {
        houseLabel: str(x.house),
        dead: dead === null ? null : Math.round(dead),
        feedBags: num(x.feed_bags),
        feedKg: num(x.feed_kg),
        waterLitres: num(x.water_litres),
        eggs: num(x.eggs) === null ? null : Math.round(num(x.eggs) as number),
        notes: str(x.notes)
      };
    })
    .filter((e) => [e.dead, e.feedBags, e.feedKg, e.waterLitres, e.eggs, e.notes].some((v) => v !== null))
    .slice(0, 20);
  return { entries, lang, unclear };
}

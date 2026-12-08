# CLAUDE.md: working on FamodFarmer

Public repo, built in public. Never commit secrets, pilot farm names, phone numbers or interview notes.

## Product rules
- Nothing the AI reads is saved until a person confirms it ("1 Yes / 2 Fix").
- Alerts say what changed, where, and the next step. Never a diagnosis, never a drug dose. Titles under 40 characters.
- Bot messages: at most 3 lines, numbers first, English or Nigerian Pidgin to match the farm hand, at most one emoji (✅ 👋 ⚠️).
- `null` means "not mentioned"; 0 is a real answer. Show missing values as an em dash.
- Low-end Android, weak signal: keep the first load small, cache for offline, compress photos.

## Code rules
- `supabase/functions/_shared/core/` stays pure TypeScript with no imports outside `core/`: it runs in Deno, the browser and Vitest.
- New bot behaviour gets a conversation test in `tests/bot.test.ts`; alert-rule changes get cases in `tests/core.test.ts`.
- UI uses ODS semantic tokens and ODS components only (`--ods-color-*`, `.ods-button`…), never raw colours. Product-only parts are `ff-*` classes in `src/styles/app.css`. Check light and dark mode at 390 px.
- `src/styles/ods/` is copied from the ODS build: don't edit it by hand. The `famodfarmer` theme should move into the ODS repo.
- Schema changes are new files in `supabase/migrations/`, applied to project `tanbghqwvkjwgrcgawlx`.

## Commands
```bash
npm test && npm run build
cd supabase/functions && deno check whatsapp-webhook/index.ts daily-jobs/index.ts auth-whatsapp-code/index.ts app-log/index.ts
```

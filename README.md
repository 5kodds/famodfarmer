# FamodFarmer

**Farm records that talk back.** Farm hands log the day with one WhatsApp voice note, in English or Nigerian Pidgin. FamodFarmer reads it back for a yes or a fix, saves it, and warns the farm owner when the numbers look wrong.

Built in public for commercial poultry farms in Nigeria, on cheap Android phones with weak signal and expensive data. Follow along on X: [@OlaseniOtusanya](https://x.com/OlaseniOtusanya).

**Try it:** [5kodds.github.io/famodfarmer/?demo](https://5kodds.github.io/famodfarmer/?demo) (sample farm, works on any phone).

> Status: Phase 1, in build. The WhatsApp bot and the owner dashboard are ready for the first pilot farms. Fields, alert rules and prices will change after the pilot interviews.

## How it works

```
Farm hand ──voice note──▶ WhatsApp ──▶ whatsapp-webhook ──▶ Gemini hears it ──▶ and reads the numbers
    ▲                                                                                   │
    └───── "Pen 2: 5 dead, 4 bags feed, 310 eggs. Na so? Reply 1 Yes, 2 Fix." ◀───────┘
                │ 1
                ▼
         daily_logs ──▶ alert rules ──▶ owner gets "⚠️ Mortality is up in Pen 2" on WhatsApp
                │
                ▼
     Owner dashboard (PWA): today, flocks, alerts, farm
```

- **Nothing is saved until a person confirms it.** The AI only reads; the farm hand says yes or fixes it.
- **Alerts compare each pen with its own normal** (its last 7 days), so a big farm and a small farm are judged fairly. No diagnoses, no drug doses: alerts say what changed and point to the vet.
- **Works offline.** The dashboard is a PWA: the app and the last numbers stay on the phone.


### Ask your farm (owners and managers)
An owner or manager can text the bot a question, like "did pen 3 log yet?" or "how many eggs this week?". Code works out the facts from the records (who logged today and yesterday, each pen's last 7 days against the 7 before, this month and last month, the last 14 days of logs, open alerts), and the AI only words a 3-line answer from them, in English or Pidgin. It never diagnoses or names a medicine. Nothing is saved. Farm hands' messages are always read as reports.

## What's here

| Path | What it is |
| --- | --- |
| `src/` | Owner dashboard: React + TypeScript on the Olaseni Design System (ODS) with the `famodfarmer` theme. Home, Flocks, Alerts, Farm, sign-in by phone. |
| `supabase/functions/_shared/core/` | The bot's logic, with no outside dependencies: reading replies, matching pens, alert rules, vaccine reminders, every message in English and Pidgin, and the conversation itself. |
| `supabase/functions/whatsapp-webhook/` | Receives WhatsApp messages from Meta's Cloud API. |
| `supabase/functions/daily-jobs/` | Runs hourly: evening reminders, missed-log alerts, vaccine reminders, Monday summary. |
| `supabase/functions/app-log/` | Saves logs typed in the app, including ones queued on the phone with no signal. |
| `supabase/functions/auth-whatsapp-code/` | Supabase Auth's Send SMS hook: sends app sign-in codes on WhatsApp. |
| `supabase/migrations/` | Database schema with row-level security: each farm sees only its own data. |
| `supabase/scripts/add-farm.sql` | Template for adding a pilot farm, its pens, flocks and team. |
| `tests/` | Unit tests, including whole WhatsApp conversations run against a fake farm. |

## Run it

```bash
npm install
npm run dev          # http://localhost:5173, shows the sample farm until .env.local is set
npm test             # 88 tests: alert rules, pen matching, Pidgin replies, full conversations
npm run build
```

Copy `.env.example` to `.env.local` to connect to the Supabase project. Add `?demo` to any address to see the sample farm "Adeyemi Farms" instead.

## Going live: what's left to switch on

The database is set up (Supabase project `tanbghqwvkjwgrcgawlx`, London). These steps need the owner's accounts:

1. **WhatsApp (Meta Cloud API).** Create a Meta app with WhatsApp, get a phone number, a permanent token and the app secret. Point the webhook at `https://tanbghqwvkjwgrcgawlx.supabase.co/functions/v1/whatsapp-webhook` with your verify token, and subscribe to `messages`.
2. **Message templates.** WhatsApp only allows free text within 24 hours of the farm's last message. Outside that window the bot uses templates, to create in WhatsApp Manager (language English):
   - `ff_alert` (Utility): `Farm log alert: {{1}}. {{2}} This alert is about today's log for your farm on FamodFarmer.`
   - `ff_log_reminder` (Utility): `Hello {{1}}, today's log for your farm has not been received yet. Please send one voice note with the pen, deaths, feed and eggs.`
   - `ff_weekly_summary` (Utility): `Your FamodFarmer summary for the week to {{1}}: {{2}}. {{3}} Open the FamodFarmer app to see the full numbers.`
   - `ff_login_code` (Authentication, "Copy code" button): Meta writes the text.
3. **Function secrets** (Supabase → Edge Functions → Secrets): `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, plus the AI keys: `ANTHROPIC_API_KEY` (Claude reads the numbers) and `GEMINI_API_KEY` from Google AI Studio, or `GCP_SERVICE_ACCOUNT_JSON` for Vertex AI (Gemini hears voice notes, since Claude's API takes no audio, and reads the numbers whenever Claude is missing or fails). Without Gemini, `STT_API_KEY` sets any OpenAI-compatible speech-to-text endpoint. See `.env.example`.
4. **Schedule.** Already running: pg_cron calls `daily-jobs` at five past every hour with a secret the database generated and keeps in Vault.
5. **Deploys.** Add a `SUPABASE_ACCESS_TOKEN` repository secret on GitHub (a project-scoped Supabase token). After that, every push to `main` runs the tests and deploys all the functions.
6. **Sign-in codes on WhatsApp.** Supabase → Authentication → Auth Hooks → Send SMS hook (HTTPS) → `https://tanbghqwvkjwgrcgawlx.supabase.co/functions/v1/auth-whatsapp-code`; save its secret as the function secret `SEND_SMS_HOOK_SECRET`. Turn on the Phone provider (the SMS provider fields are ignored while the hook is on), OTP length 6, expiry 600 seconds. Only numbers already on a farm get a code.
7. **Pilot farms.** Fill in `supabase/scripts/add-farm.sql` for the first owner and run it; the owner adds pens, flocks and farm hands in the app.

## Design

UI is built only from ODS semantic tokens and components (`src/styles/ods/`, built from the ODS repo at commit `60bdeb5`), with the FamodFarmer theme in `src/styles/famodfarmer-theme.css`: leaf green `#1F6B3A` (dark mode `#6FD08C`). Light and dark mode, 44 px touch targets, visible focus, and every chart value printed so colour never carries meaning alone.

## Roadmap

1. **Farm log** (now): daily poultry logs and alerts, exporter supplier-farm pilot, 12-week pilot.
2. **Voice adviser**: crop and livestock advice, photo hints, Yoruba, Hausa and Igbo voice.
3. **Smart-farm OS**: drone images, flock counting, sensors.

Each phase starts only when the one before it is paying for itself.

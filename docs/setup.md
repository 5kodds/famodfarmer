# Setting up FamodFarmer

Everything needed to run the app, find your way around the code and connect the live services. The product story is in the [README](../README.md).

## Run it

```bash
npm install
npm run dev          # http://localhost:5173, shows the sample farm until .env.local is set
npm test             # alert rules, pen matching, Pidgin replies, full conversations
npm run build
```

Copy `.env.example` to `.env.local` to connect to the Supabase project. Add `?demo` to any address to see the sample farm "Adeyemi Farms" instead.

## What's here

| Path | What it is |
| --- | --- |
| `src/` | Owner dashboard: React + TypeScript on the Olaseni Design System (ODS) with the `famodfarmer` theme. Home, Flocks, Alerts, Farm, sign-in by phone. |
| `supabase/functions/_shared/core/` | The bot's logic, with no outside dependencies: reading replies, matching pens, alert rules, every message in English and Pidgin, and the conversation itself. |
| `supabase/functions/whatsapp-webhook/` | Receives WhatsApp messages from Meta's Cloud API. |
| `supabase/functions/daily-jobs/` | Runs hourly: evening reminders, missed-log alerts, vaccinations due, Monday summary. |
| `supabase/functions/app-log/` | Saves logs typed in the app, including ones queued on the phone with no signal. |
| `supabase/functions/auth-whatsapp-code/` | Supabase Auth's Send SMS hook: sends app sign-in codes on WhatsApp. |
| `supabase/migrations/` | Database schema with row-level security: each farm sees only its own data. |
| `supabase/scripts/add-farm.sql` | Template for adding a pilot farm, its pens, flocks and team. |
| `tests/` | Unit tests, including whole WhatsApp conversations run against a fake farm. |

## Going live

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

# WhatsApp Business Platform: notes for FamodFarmer

What matters to this project from Meta's platform overview (read 8 Dec 2026), and what we learned the hard way.

## Rules that shape the product
- **24-hour window.** Outside 24 hours since a person's last message, only approved templates can be sent. Reminders, alerts, sign-in codes and the weekly summary all fall back to templates (`ff_log_reminder`, `ff_alert`, `ff_login_code`, `ff_weekly_summary`).
- **Opt-in before templates.** Meta requires opt-in that names the business and says why we'll message. The owner adds a person in the app, the person sends "hi", and the bot's first reply says "This is FamodFarmer. Each evening I'll remind you…". Keep that wording.
- **Pair rate limit.** About 1 message every 6 seconds to the same person, with bursts up to 45 that borrow from later. Error 131056 means slow down; `whatsapp.ts` retries after 1 s and 4 s, as Meta advises.
- **Messaging limits.** A cap on how many different people we can message outside the window per 24 hours, set per business portfolio. Fine for the pilot; business verification raises it.
- **Templates have quality ratings.** Low-quality (blocked or reported) templates get throttled. Keep them short, useful and expected.
- **Accounts.** A WhatsApp account holds the phone number; a Messaging account holds templates and billing. Both sit in the business portfolio.

## Lessons from testing (7–8 Dec)
- **App must be Live (Published).** In Development mode Meta only delivers messages from people with a role on the app. The farm hand's "hi" was silently dropped until the app was published.
- **Template language codes.** "English" is `en`, "English (US)" is `en_US`, and they are different templates. Error 132001 means "no approved template with this name in this language". The bot now tries the other English once.
- **Tokens.** The API Setup page only makes temporary tokens (about 24 hours) and always looks empty. The permanent token comes from Business Settings → System users, with expiry "Never".
- **Template category.** Utility templates must read as account updates. "Category does not match" came from a header and marketing-sounding words.

## Links
- Overview: https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started
- Webhooks: https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview
- Templates: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview
- Opt-in: https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in
- Error codes: https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes

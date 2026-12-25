# FamodFarmer

**Farm records by voice note.** A farm hand sends one WhatsApp voice note in English or Nigerian Pidgin. FamodFarmer reads it back, saves it once they say yes, and warns the farm owner when the numbers look wrong.

**[Try the sample farm](https://5kodds.github.io/famodfarmer/?demo)** · **[Message the WhatsApp bot](https://wa.me/2349110201191)** · **[See pricing](https://5kodds.github.io/famodfarmer/pricing/)**

<p>
  <img src="docs/media/app-home.png" width="260" alt="Home screen: today's deaths, eggs and feed for three pens, with an alert that mortality is up in Pen 2">
  <img src="docs/media/app-alerts.png" width="260" alt="Alerts screen: mortality is up in Pen 2, and a vaccine is due tomorrow in Pen 1">
  <img src="docs/media/app-records.png" width="260" alt="Records screen for the sample farm">
</p>

*Sample data, not a real farm.*

## The problem

On a commercial poultry farm, a bad day shows up in the numbers first: more deaths, less feed eaten, fewer eggs. FamodFarmer is built for farms where those numbers sit in a notebook at the pen and the owner is somewhere else, so the warning can arrive too late.

Asking a farm hand to install an app, type into forms and stay online won't fix that. FamodFarmer starts from what they already have: WhatsApp, a cheap Android phone and a weak signal.

## How it works

```
Farm hand:    🎤 voice note
FamodFarmer:  Pen 2: 5 dead, 4 bags feed, 310 eggs. Na so? Reply 1 Yes, 2 Fix.
Farm hand:    1
Owner gets:   ⚠️ Mortality is up in Pen 2. 5 dead today. The 7-day average is 1.
```

- **Farm hands** log the day on WhatsApp. There's no app to install.
- **Owners and managers** see every pen in the app, get alerts on WhatsApp, and can text questions like "how many eggs this week?"

## My role

I'm [Olaseni Otusanya](https://olaseniotusanya.site), founder and product lead. FamodFarmer is a product of The Golden Lereve Ltd. I led it from idea to live product:

- **Product:** chose commercial poultry as the first market, set the scope and the roadmap, and set the pricing.
- **Research:** set up interviews for poultry farms and a cassava exporter, and keep a [public list of assumptions](docs/assumptions.md) to confirm or change with real farms.
- **Design:** created the Olaseni Design System (ODS) that the app is built on, and directed the app, the brand and the bot's voice.
- **Delivery:** took the WhatsApp bot and the web app live, with tests and automatic deploys behind them.

## Decisions that shaped it

| Decision | Why |
| --- | --- |
| **WhatsApp first, app second** | Farm hands already use it. The app is for the people who read the numbers. |
| **Nothing is saved until a person confirms it** | AI can mishear. A wrong death count is worse than one extra reply. |
| **Each pen is compared with its own last 7 days** | One fixed limit would be wrong for either a big farm or a small one. |
| **No diagnoses and no drug doses** | Alerts say what changed and point to the vet. |
| **Built for no signal** | Logs wait on the phone and send when signal returns. |
| **Every plan has every feature** | Farms pay by flock size, not to unlock tools. |

## Under the hood

- **App:** React and TypeScript, installable from the browser, with Android and iOS versions in progress using Capacitor.
- **Backend:** Supabase database, sign-in and edge functions. Row-level security keeps each farm's data separate.
- **AI:** Gemini hears the voice notes. Claude reads the numbers, with Gemini as the backup.
- **Messaging:** WhatsApp Cloud API for logs, alerts, weekly summaries and sign-in codes.
- **Quality:** 143 automated tests, including full WhatsApp conversations in English and Pidgin.

To run it or connect your own services, see the [setup guide](docs/setup.md).

## Status and what's next

The bot and the web app are live and free to try. FamodFarmer is taking on its first [founding farms](https://5kodds.github.io/famodfarmer/pricing/).

1. **Farm log (now):** daily poultry records and alerts, then a pilot with a cassava exporter's supplier farms.
2. **Voice adviser:** crop and livestock advice, photo hints, and Yoruba, Hausa and Igbo voice.
3. **Smart farm:** drone images, flock counting and sensors.

Each phase starts only when the one before it is paying for itself.

---

Built in public. Follow along on X: [@OlaseniOtusanya](https://x.com/OlaseniOtusanya)

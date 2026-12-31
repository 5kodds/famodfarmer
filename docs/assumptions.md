# Working assumptions

The pilot interviews (Google Forms for poultry farms and the exporter) are still out. So we don't stall, we build on the defaults below and change them when the answers come back. Each line says what we assumed and where it lives in the code, so a change is quick.

No interview notes, farm names or phone numbers go in this file. It is a public repo.

| # | Question the interviews answer | What we assume for now | Where it lives |
|---|---|---|---|
| 1 | Who sends the daily numbers? | A farm hand, on their own phone, by WhatsApp voice note in the evening. | Bot, daily-jobs |
| 2 | What time do they finish for the day? | 6 pm farm time. Owners can change it per farm. | `farms.reminder_time` |
| 3 | How many pens, and how are they named? | 2 to 10 pens per farm, called "Pen 1", "Pen A" and so on. Farmers say "pen", so the bot and app say "pen" (the code and database still say `houses`); "house" said by a farm hand still matches. One flock per pen at a time. | `houses`, `matchHouse()` |
| 4 | Which birds? | Layers and broilers, both. Layers report eggs; broilers don't. | `flocks.kind` |
| 5 | How is feed counted? | In bags, 25 kg each, unless the owner changes the bag size. | `farms.feed_bag_kg` |
| 6 | How are eggs counted? | In crates of 30, or single eggs. Stored as single eggs. | Reader prompt |
| 7 | Language? | English or Nigerian Pidgin, mixed with Yoruba, Hausa or Igbo words. The bot answers in the language it was spoken to in. | `bot_lang` |
| 8 | Who sees the dashboard? | The owner and one manager. Farm hands use WhatsApp only, though they can sign in to see their farm. | Roles |
| 9 | Who can change the farm set-up? | Owners change anything. Managers change the farm, pens, flocks and farm hands, but not owners or other managers. Nobody changes their own role or phone. | `save_member()` and friends |
| 10 | What counts as worrying? | Deaths at twice the 7-day average (and 3+ birds above it), or 0.5% of the flock in a day; feed under 80% of normal; eggs under 90% of normal. | `ALERT_RULES` |
| 11 | When is a log "missed"? | No log 2 hours after the reminder. | `MISSED_LOG_DELAY_HOURS` |
| 12 | Who gets alerts? | Owners and managers, on WhatsApp and in the app. Each person can switch alerts and reminders off. | `farm_members.gets_alerts`, `gets_reminders` |
| 13 | Signal? | Weak or none at times. The app keeps the last copy and says when it was synced; changes to the set-up need signal. | `data.ts` cache |
| 14 | Phones? | Low-end Android with WhatsApp. Nigerian numbers typed as 080…, or international with +. | `normalisePhone()` |
| 15 | Exporter's suppliers | Not built yet. Waiting for the exporter to agree terms. | — |
| 16 | What is "a week" when comparing? | The last 7 days (today included) against the 7 days before, so there is always a full week to compare. Changed from Monday–Sunday on 13 Dec. | `periods()` |
| 17 | How many logs make a fair comparison? | Logs on at least 4 days in each period (each batch, for broilers). | `MIN_DAYS` |
| 18 | What does Compare say? | One plain sentence, numbers first: "Laying rate in Pen 2 fell from 81.6% in the 7 days before to 78.7% in the last 7 days." No advice; alerts give the next step. Rates, not totals: laying %, deaths a day as % of the flock, feed per egg, feed per bird; broiler batches at the same age. | `sentence()`, `compare.ts` |
| 19 | When do owners want vaccine reminders? | 7 am farm time: 3 days before, the day before, on the day, then 1, 3 and 7 days late. After that it only shows as overdue in the app. One message per pen. | `REMIND_DAYS`, `vaccines.ts` |
| 20 | Where does the vaccine plan come from? | The farm's own vet or hatchery. The app never suggests a vaccine or a date; the owner or manager types them in and marks them as given. | Records → Vaccines |

## When answers come back
1. Mark each row confirmed or changed, with the date.
2. Change the code where the last column points, with a test.
3. Note the change in the release post on X.

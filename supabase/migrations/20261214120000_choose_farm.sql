-- "Which farm is this for?": someone whose number is on more than one farm can send a log that fits
-- either farm. The bot then holds the message as a pending entry in this new state until they answer
-- with a farm number or name (see supabase/functions/_shared/core/bot.ts, route()).
alter type public.pending_status add value if not exists 'choosing_farm';

-- Replies to our messages (WhatsApp "reply") are matched to a farm through wa_messages.farm_id,
-- which outbound reminders, alerts, summaries and read-backs now record. wa_message_id is already
-- unique (and so indexed), so no new index is needed.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Null when the app runs without a backend: it then shows sample data only. */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;

/** The bot's WhatsApp number, digits only, for "Log today". */
export const BOT_NUMBER = (import.meta.env.VITE_BOT_WHATSAPP_NUMBER as string | undefined)?.replace(/\D/g, '') || null;

/** Sample data is shown with ?demo in the address (remembered for the visit), or when no backend is configured. */
function demoMode(): boolean {
  if (!supabase) return true;
  try {
    if (new URLSearchParams(location.search).has('demo')) sessionStorage.setItem('ff-demo', '1');
    return sessionStorage.getItem('ff-demo') === '1';
  } catch {
    return new URLSearchParams(location.search).has('demo');
  }
}
export const DEMO = demoMode();

/** Leaves the sample farm: forgets it for this visit and opens the real app (sign-in if needed). */
export function leaveDemo(): void {
  try {
    sessionStorage.removeItem('ff-demo');
  } catch {
    /* storage blocked: the plain address below is enough */
  }
  location.href = import.meta.env.BASE_URL;
}

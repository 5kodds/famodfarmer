// The Supabase Edge Runtime global used to keep work going after the response is sent.
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

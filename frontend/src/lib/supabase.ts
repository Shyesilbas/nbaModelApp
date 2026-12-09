import { createClient } from "@supabase/supabase-js";

/**
 * Supabase client for sign-in and the pick'em game. The URL and publishable key are public by design:
 * what a browser may read or write is decided by the row-level security rules in
 * `supabase/migrations/0001_pickem.sql`. The secret key never reaches the browser.
 */
const URL = import.meta.env.VITE_SUPABASE_URL || "https://ajxbgonnqdthlfuvaecq.supabase.co";
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_JK38nBKNStLsmSqsc-lDgA_37TWxtib";

export const supabase = createClient(URL, KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

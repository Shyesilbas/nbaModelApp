import { useSyncExternalStore } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { fetchBalance } from "../api/pickem";

/**
 * Signed-in user and their display name, kept in one module-level store (not React context) and read
 * with `useAuth()`. Sign-in is an e-mail link: Supabase sends it, the link opens the site signed in.
 */

export interface Profile {
  id: string;
  display_name: string;
}

export interface AuthState {
  /** false until the stored session has been read. */
  ready: boolean;
  session: Session | null;
  /** null when signed out, or signed in without a display name yet. */
  profile: Profile | null;
  profileLoaded: boolean;
  /** The sign-in window is open (opened from anywhere, e.g. a pick button while signed out). */
  signInOpen: boolean;
  /** Coins of the signed-in user; null while unknown. */
  balance: number | null;
}

let state: AuthState = { ready: false, session: null, profile: null, profileLoaded: false, signInOpen: false, balance: null };
const listeners = new Set<() => void>();
const set = (next: Partial<AuthState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

export async function refreshBalance(): Promise<void> {
  const userId = state.session?.user.id;
  if (!userId) return;
  try {
    const balance = await fetchBalance();
    if (state.session?.user.id === userId) set({ balance });
  } catch {
    // The balance stays unknown; picks still work and refresh it.
  }
}

async function loadProfile(userId: string) {
  refreshBalance();
  const { data } = await supabase.from("profiles").select("id, display_name").eq("id", userId).maybeSingle();
  if (state.session?.user.id === userId) set({ profile: (data as Profile | null) ?? null, profileLoaded: true });
}

let started = false;
function start() {
  if (started) return;
  started = true;
  supabase.auth.getSession().then(({ data }) => {
    set({ ready: true, session: data.session });
    if (data.session) loadProfile(data.session.user.id);
    else set({ profileLoaded: true });
  });
  supabase.auth.onAuthStateChange((_event, session) => {
    const changed = session?.user.id !== state.session?.user.id;
    set({ ready: true, session, ...(changed ? { profile: null, profileLoaded: !session, balance: null } : {}) });
    // Supabase advises against awaiting its own calls inside this callback.
    if (session && changed) setTimeout(() => loadProfile(session.user.id), 0);
  });
}

const subscribe = (listener: () => void) => {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useAuth(): AuthState {
  return useSyncExternalStore(subscribe, () => state);
}

/** The page to come back to from the e-mail link (works on localhost and on the Pages site). */
const redirectTo = () => `${window.location.origin}${import.meta.env.BASE_URL}`;

export async function sendSignInLink(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
  if (error) throw new Error(error.message);
}

export async function signInWithGoogle(): Promise<void> {
  const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
  if (error) throw new Error(error.message);
}

/** Signs in with the ID token from Google's own button; `nonce` is the raw value whose hash Google saw. */
export async function signInWithGoogleIdToken(token: string, nonce: string): Promise<void> {
  const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token, nonce });
  if (error) throw new Error(error.message);
}

export function openSignIn(open = true): void {
  set({ signInOpen: open });
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

/** Creates or renames the signed-in user's profile. */
export async function saveDisplayName(name: string): Promise<void> {
  const userId = state.session?.user.id;
  if (!userId) throw new Error("Not signed in");
  const clean = name.trim();
  const { error } = state.profile
    ? await supabase.from("profiles").update({ display_name: clean }).eq("id", userId)
    : await supabase.from("profiles").insert({ id: userId, display_name: clean });
  if (error) {
    throw new Error(error.code === "23505" ? "taken" : error.message);
  }
  set({ profile: { id: userId, display_name: clean }, profileLoaded: true });
}

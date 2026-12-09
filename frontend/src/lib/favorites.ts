import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "./supabase";
import { openSignIn, useAuth } from "./auth";

/**
 * The signed-in user's favorite players and teams (Supabase `favorites`), shared by every star
 * button and the profile page. Loaded once per user; adds and removes update the store at once and
 * roll back if the database refuses.
 */

export type FavoriteKind = "player" | "team";

export interface Favorite {
  kind: FavoriteKind;
  ref: string;
  name: string | null;
  created_at: string;
}

interface FavState {
  userId: string | null;
  loaded: boolean;
  error: string | null;
  items: Favorite[];
}

let state: FavState = { userId: null, loaded: false, error: null, items: [] };
const listeners = new Set<() => void>();
const set = (patch: Partial<FavState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

async function load(userId: string): Promise<void> {
  set({ userId, loaded: false, error: null, items: [] });
  const { data, error } = await supabase
    .from("favorites")
    .select("kind, ref, name, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (state.userId !== userId) return;
  set({ loaded: true, error: error?.message ?? null, items: (data ?? []) as Favorite[] });
}

export function reloadFavorites(): void {
  if (state.userId) void load(state.userId);
}

export function useFavorites() {
  const auth = useAuth();
  const userId = auth.session?.user.id ?? null;
  const snap = useSyncExternalStore(subscribe, () => state);

  useEffect(() => {
    if (userId && state.userId !== userId) void load(userId);
    if (!userId && state.userId) set({ userId: null, loaded: false, error: null, items: [] });
  }, [userId]);

  const mine = snap.userId === userId && userId != null;
  const items = mine ? snap.items : [];
  return {
    signedIn: userId != null,
    loaded: mine && snap.loaded,
    error: mine ? snap.error : null,
    items,
    isFavorite: (kind: FavoriteKind, ref: string | number) => items.some((f) => f.kind === kind && f.ref === String(ref)),
  };
}

/** Adds or removes a favorite; opens sign-in when signed out. Resolves to the new state. */
export async function toggleFavorite(kind: FavoriteKind, ref: string | number, name: string | null): Promise<boolean> {
  const userId = state.userId;
  if (!userId) {
    openSignIn();
    return false;
  }
  const key = String(ref);
  const exists = state.items.some((f) => f.kind === kind && f.ref === key);
  const before = state.items;
  if (exists) {
    set({ items: before.filter((f) => !(f.kind === kind && f.ref === key)) });
    const { error } = await supabase.from("favorites").delete().eq("user_id", userId).eq("kind", kind).eq("ref", key);
    if (error) set({ items: before, error: error.message });
    return Boolean(error);
  }
  set({ items: [...before, { kind, ref: key, name, created_at: new Date().toISOString() }] });
  const { error } = await supabase.from("favorites").insert({ user_id: userId, kind, ref: key, name });
  if (error) set({ items: before, error: /too many/i.test(error.message) ? "limit" : error.message });
  return !error;
}

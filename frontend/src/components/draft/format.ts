import type { DraftGame } from "../../api/draft";

export const num = (n: number, tr: boolean, digits = 1) =>
  n.toLocaleString(tr ? "tr-TR" : "en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const mult = (m: number, tr: boolean) => `${num(m, tr, 1)}x`;

export const tipTime = (iso: string, tr: boolean) =>
  new Intl.DateTimeFormat(tr ? "tr-TR" : "en-US", {
    timeZone: "Europe/Istanbul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));

export const dayLabel = (isoDay: string, tr: boolean) =>
  new Intl.DateTimeFormat(tr ? "tr-TR" : "en-US", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${isoDay}T12:00:00Z`),
  );

/** "vs CHA" at home, "@ CHA" away. */
export const matchup = (team: string, game: DraftGame | undefined) =>
  !game ? "" : game.home === team ? `vs ${game.away}` : `@ ${game.home}`;

/** High multipliers (2.0x and up) are the page's highlighted value. */
export const multTone = (m: number) => (m >= 2 ? "text-accent-blue" : "text-text-primary");

export const DRAFT_ERRORS: Record<string, [string, string]> = {
  started: ["Bu oyuncunun maçı başladı.", "This player's game has started."],
  full: ["Kadron dolu. Eklemek için önce bir oyuncu çıkar.", "Your lineup is full. Remove a player first."],
  pool: ["Bu oyuncu bugünün havuzunda değil.", "This player is not in today's pool."],
  exists: ["Bu oyuncu zaten kadronda.", "This player is already in your lineup."],
  locked: ["Maçı başladığı için çıkarılamaz.", "Locked: his game has started."],
};

/**
 * Coin prize tiers by percentile of the day's lineups; a tier holds ranks up to ceil(entrants x share).
 * Same table as `settle_draft_prizes` in supabase/migrations/0006.
 */
export const PRIZE_TIERS: { share: number; coins: number }[] = [
  { share: 0.01, coins: 100 },
  { share: 0.05, coins: 50 },
  { share: 0.1, coins: 30 },
  { share: 0.2, coins: 20 },
  { share: 0.5, coins: 10 },
];

/** Coins for `rank` of `entrants` (0 below the top half). */
export const prizeFor = (rank: number, entrants: number) =>
  PRIZE_TIERS.find((t) => rank <= Math.ceil(entrants * t.share))?.coins ?? 0;

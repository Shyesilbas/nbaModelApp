import type { PlayerEntryRole, ShotZoneKey } from "./livePlayerStats";

export interface Photo {
  playerId: number;
  src: string | null;
}

export type ViewTab = "overview" | "breakdown" | "log";
export type LogFilter = "all" | "scoring" | "shots";

export const ZONE_TR: Record<ShotZoneKey, string> = {
  rim: "Potaya yakın (0-1,5 m)",
  paint: "Boyalı alan (1,5-4,5 m)",
  midrange: "Orta mesafe (4,5-7 m)",
  three: "Üçlük (7+ m)",
};

export const ZONE_EN: Record<ShotZoneKey, string> = {
  rim: "At the rim (0-4 ft)",
  paint: "In the paint (5-14 ft)",
  midrange: "Mid-range (15-22 ft)",
  three: "Three-point",
};

export const pctText = (made: number, att: number): string => (att > 0 ? `${((made / att) * 100).toFixed(1)}%` : "—");
export const pctNum = (made: number, att: number): number => (att > 0 ? Math.min(100, (made / att) * 100) : 0);
export const ratioPct = (value: number | null): string => (value != null ? `${(value * 100).toFixed(1)}%` : "—");
export const signed = (n: number | null): string => (n == null ? "—" : n > 0 ? `+${n}` : String(n));

export const periodShort = (p: number, tr: boolean): string =>
  p <= 4 ? (tr ? `${p}.Ç` : `Q${p}`) : tr ? (p === 5 ? "UZ" : `${p - 4}.UZ`) : p === 5 ? "OT" : `${p - 4}OT`;

export const formatElapsedStamp = (sec: number, tr: boolean): string => {
  const s = Math.max(0, Math.round(sec));
  let period: number;
  let rem: number;
  if (s <= 2880) {
    period = Math.min(4, Math.floor(s / 720) + 1);
    if (s > 0 && s % 720 === 0) {
      period = s / 720;
      rem = 0;
    } else {
      rem = 720 - (s % 720);
    }
  } else {
    const otSec = s - 2880;
    period = 5 + Math.floor((otSec - 1) / 300);
    const inOt = otSec - (period - 5) * 300;
    rem = Math.max(0, 300 - inOt);
  }
  const m = Math.floor(rem / 60);
  const r = rem % 60;
  return `${periodShort(period, tr)} ${m}:${String(r).padStart(2, "0")}`;
};

export const roleLabel = (role: PlayerEntryRole, tr: boolean): string => {
  switch (role) {
    case "assist":
      return tr ? "Asist" : "Assist";
    case "block":
      return tr ? "Blok" : "Block";
    case "rebound":
      return tr ? "Ribaund" : "Rebound";
    case "steal":
      return tr ? "Top çalma" : "Steal";
    case "subIn":
      return tr ? "Oyuna girdi" : "Subbed in";
    case "subOut":
      return tr ? "Oyundan çıktı" : "Subbed out";
    default:
      return "";
  }
};

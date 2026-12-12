import { fmtPct } from "../player/format";
import { formatRank, type PlayerRankKey, type PlayerRankRow, type TeamRankKey, type TeamRankRow } from "../../lib/leagueRanks";
import type { ShareStatGroup } from "../../lib/shareCard";

/** Stats shown in the team and player "Season stats" cards; the share cards draw the same rows. */

export interface TeamStatDef {
  key: TeamRankKey;
  short: [string, string]; // [tr, en]
  long: [string, string];
  pct?: boolean;
}

export const TEAM_OFFENSE: TeamStatDef[] = [
  { key: "PTS", short: ["Sayı", "PPG"], long: ["Maç başı sayı", "Points per game"] },
  { key: "FG_PCT", short: ["FG%", "FG%"], long: ["Saha içi isabet", "Field goal %"], pct: true },
  { key: "FG3_PCT", short: ["3P%", "3P%"], long: ["Üçlük isabeti", "Three-point %"], pct: true },
  { key: "FT_PCT", short: ["FT%", "FT%"], long: ["Serbest atış isabeti", "Free throw %"], pct: true },
  { key: "AST", short: ["Asist", "AST"], long: ["Maç başı asist", "Assists per game"] },
  { key: "TOV", short: ["Top kaybı", "TO"], long: ["Maç başı top kaybı", "Turnovers per game"] },
];

export const TEAM_DEFENSE: TeamStatDef[] = [
  { key: "OPP_PTS", short: ["Yenen sayı", "OPPG"], long: ["Maç başı yenen sayı", "Opponent points per game"] },
  { key: "OPP_FG_PCT", short: ["Rakip FG%", "OFG%"], long: ["Rakibin saha içi isabeti", "Opponent field goal %"], pct: true },
  { key: "OPP_FG3_PCT", short: ["Rakip 3P%", "O3P%"], long: ["Rakibin üçlük isabeti", "Opponent three-point %"], pct: true },
  { key: "BLK", short: ["Blok", "BLK"], long: ["Maç başı blok", "Blocks per game"] },
  { key: "STL", short: ["Top çalma", "STL"], long: ["Maç başı top çalma", "Steals per game"] },
  { key: "REB", short: ["Ribaund", "REB"], long: ["Maç başı ribaund", "Rebounds per game"] },
];

export const TEAM_ALL = [...TEAM_OFFENSE, ...TEAM_DEFENSE];

export const fmtTeamStat = (def: TeamStatDef, v: number | null | undefined) =>
  v == null ? "—" : def.pct ? fmtPct(v) : v.toFixed(1);

export interface PlayerStatDef {
  key: PlayerRankKey;
  short: [string, string]; // [tr, en]
  long: [string, string];
  kind?: "pct" | "int" | "signed";
}

export const PLAYER_BASIC: PlayerStatDef[] = [
  { key: "G", short: ["Maç", "G"], long: ["Oynanan maç", "Games played"], kind: "int" },
  { key: "PTS", short: ["Sayı", "PTS"], long: ["Maç başı sayı", "Points per game"] },
  { key: "REB", short: ["Ribaund", "REB"], long: ["Maç başı ribaund", "Rebounds per game"] },
  { key: "AST", short: ["Asist", "AST"], long: ["Maç başı asist", "Assists per game"] },
  { key: "STL", short: ["Top çalma", "STL"], long: ["Maç başı top çalma", "Steals per game"] },
  { key: "BLK", short: ["Blok", "BLK"], long: ["Maç başı blok", "Blocks per game"] },
  { key: "TOV", short: ["Top kaybı", "TO"], long: ["Maç başı top kaybı", "Turnovers per game"] },
];

export const PLAYER_SHOOTING: PlayerStatDef[] = [
  { key: "MIN", short: ["Dakika", "MIN"], long: ["Maç başı dakika", "Minutes per game"] },
  { key: "FG_PCT", short: ["FG%", "FG%"], long: ["Saha içi isabet", "Field goal %"], kind: "pct" },
  { key: "FG3_PCT", short: ["3P%", "3P%"], long: ["Üçlük isabeti", "Three-point %"], kind: "pct" },
  { key: "FG3A", short: ["3PA", "3PA"], long: ["Maç başı üçlük denemesi", "Three-point attempts per game"] },
  { key: "FT_PCT", short: ["FT%", "FT%"], long: ["Serbest atış isabeti", "Free throw %"], kind: "pct" },
  { key: "FTA", short: ["FTA", "FTA"], long: ["Maç başı serbest atış", "Free throw attempts per game"] },
  { key: "PLUS_MINUS", short: ["+/-", "+/-"], long: ["Maç başı artı/eksi", "Plus/minus per game"], kind: "signed" },
];

export const PLAYER_ALL = [...PLAYER_BASIC, ...PLAYER_SHOOTING];

export function fmtPlayerStat(def: PlayerStatDef, v: number | null | undefined): string {
  if (v == null) return "—";
  if (def.kind === "pct") return fmtPct(v);
  if (def.kind === "int") return String(v);
  if (def.kind === "signed") return `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
  return v.toFixed(1);
}

const rankOf = (rank: number | null | undefined, tr: boolean) => (rank == null ? null : formatRank(rank, tr));

/** Offense and defense rows with league ranks for the team share card. */
export function teamShareGroups(row: TeamRankRow, tr: boolean): ShareStatGroup[] {
  const items = (defs: TeamStatDef[]) =>
    defs.map((d) => ({ label: d.short[tr ? 0 : 1], value: fmtTeamStat(d, row.values[d.key]), rank: rankOf(row.ranks[d.key], tr) }));
  return [
    { title: tr ? "Hücum" : "Offense", items: items(TEAM_OFFENSE) },
    { title: tr ? "Savunma" : "Defense", items: items(TEAM_DEFENSE) },
  ];
}

/** The two player stat rows with league ranks for the player share card. */
export function playerShareGroups(row: PlayerRankRow, tr: boolean): ShareStatGroup[] {
  const items = (defs: PlayerStatDef[]) =>
    defs.map((d) => ({ label: d.short[tr ? 0 : 1], value: fmtPlayerStat(d, row.values[d.key]), rank: rankOf(row.ranks[d.key], tr) }));
  return [
    { title: tr ? "Temel" : "Basics", items: items(PLAYER_BASIC) },
    { title: tr ? "Şut ve dakika" : "Shooting and minutes", items: items(PLAYER_SHOOTING) },
  ];
}

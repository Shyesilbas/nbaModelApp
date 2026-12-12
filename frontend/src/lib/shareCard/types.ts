export type ShareFormat = "landscape" | "portrait";
export type ShareTheme = "light" | "dark";

export interface DraftSharePayload {
  kind: "draft";
  dateLabel: string;
  players: {
    playerId?: number;
    name: string;
    team: string;
    matchup?: string;
    multiplier: number;
    weighted?: number | null;
    fp?: number | null;
  }[];
  totalPoints?: number | null;
  rank?: number | null;
  entrants?: number | null;
  prize?: number | null;
  shareUrl?: string;
}

export interface StatPickSharePayload {
  kind: "stat-pick";
  dateLabel: string;
  picks: {
    statLabel: string;
    playerId?: number;
    playerName: string;
    team: string;
    target: number;
    multiplier: number;
    actual?: number | null;
    hit?: boolean | null;
  }[];
  hits?: number | null;
  totalPicks: number;
  coins?: number | null;
  shareUrl?: string;
}

export interface PickemSharePayload {
  kind: "pickem";
  dateLabel: string;
  awayTeam: string;
  homeTeam: string;
  awayName: string;
  homeName: string;
  market: "winner" | "spread";
  pickedTeamAbbr: string;
  pickedTeamName: string;
  line?: number | null;
  odds: number;
  stake: number;
  payout?: number | null;
  status: "pending" | "won" | "lost" | "void";
  finalScore?: string | null;
  shareUrl?: string;
}

export interface ModelPredictionSharePayload {
  kind: "model-prediction";
  dateLabel: string;
  awayTeam: string;
  homeTeam: string;
  awayName: string;
  homeName: string;
  homeWinProb: number;
  awayWinProb: number;
  predHomeScore: number;
  predAwayScore: number;
  shareUrl?: string;
}

export interface PlayerCompareSharePayload {
  kind: "player-compare";
  season: string;
  p1: {
    playerId?: number;
    name: string;
    team: string;
    wins: number;
  };
  p2: {
    playerId?: number;
    name: string;
    team: string;
    wins: number;
  };
  /** Every stat row; the share window lets the user switch rows off before drawing. */
  rows: {
    /** Stable id for the on/off switch. */
    key: string;
    label: string;
    v1: string;
    v2: string;
    winner: 1 | 2 | 0;
  }[];
  shareUrl?: string;
}

export interface GameScoreSharePayload {
  kind: "game-score";
  dateLabel: string;
  statusLabel: string;
  awayTeam: string;
  homeTeam: string;
  awayName: string;
  homeName: string;
  awayScore: number;
  homeScore: number;
  awayRecord?: string | null;
  homeRecord?: string | null;
  quarters?: { label: string; away: number | string; home: number | string }[];
  topPerformers?: { side: "away" | "home"; playerId?: number; name: string; team?: string; line: string }[];
  shareUrl?: string;
}

/** A titled row of season stats with league ranks, as on the team and player pages. */
export interface ShareStatGroup {
  title: string;
  items: { label: string; value: string; /** Formatted league rank ("22." / "22nd"), null when not ranked. */ rank: string | null }[];
}

export interface PlayerProfileSharePayload {
  kind: "player-profile";
  season: string;
  playerId: number;
  name: string;
  team: string;
  teamName: string;
  position?: string | null;
  bio?: string | null;
  gamesPlayed?: number | null;
  stats: { label: string; value: string }[];
  /** Season stats with league ranks; drawn instead of `stats` when present. */
  statGroups?: ShareStatGroup[];
  shareUrl?: string;
}

export interface TeamProfileSharePayload {
  kind: "team-profile";
  season: string;
  team: string;
  teamName: string;
  conference?: string | null;
  record?: string | null;
  streak?: string | null;
  stats: { label: string; value: string }[];
  /** Offense and defense with league ranks; drawn instead of `stats` when present. */
  statGroups?: ShareStatGroup[];
  leaders: { playerId?: number; name: string; line: string }[];
  shareUrl?: string;
}

export interface TradeSharePayload {
  kind: "trade";
  dateLabel: string;
  sides: {
    team: string;
    teamName: string;
    players: { playerId?: number; name: string }[];
    assets: string[];
  }[];
  shareUrl?: string;
}

export type ShareCardPayload =
  | DraftSharePayload
  | StatPickSharePayload
  | PickemSharePayload
  | ModelPredictionSharePayload
  | PlayerCompareSharePayload
  | GameScoreSharePayload
  | PlayerProfileSharePayload
  | TeamProfileSharePayload
  | TradeSharePayload;

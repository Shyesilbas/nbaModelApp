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
  rows: {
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

export type ShareCardPayload =
  | DraftSharePayload
  | StatPickSharePayload
  | PickemSharePayload
  | ModelPredictionSharePayload
  | PlayerCompareSharePayload
  | GameScoreSharePayload;

export interface TeamInfo {
  name: string;
  abbr: string;
  color: string;
}

export const INJURY_TONE: Record<string, string> = {
  Out: "text-status-error-text",
  Doubtful: "text-status-warning-text",
  Questionable: "text-status-warning-text",
  Probable: "text-text-secondary",
  Available: "text-status-success-text",
};

import { formatInjuryReason, statusLabel } from "../../lib/injuryReason";
import type { PlayerInjury } from "./useDraft";

const TONE: Record<string, { dot: string; text: string }> = {
  Out: { dot: "bg-status-error", text: "text-status-error-text" },
  Doubtful: { dot: "bg-status-warning", text: "text-status-warning-text" },
  Questionable: { dot: "bg-status-warning", text: "text-status-warning-text" },
};

/** Official injury report status next to a player (dot plus text); nothing when he is not listed. */
export default function InjuryTag({ injury, tr }: { injury: PlayerInjury | undefined; tr: boolean }) {
  if (!injury || injury.status === "Available") return null;
  const tone = TONE[injury.status] ?? { dot: "bg-text-tertiary", text: "text-text-tertiary" };
  const reason = injury.reason ? formatInjuryReason(injury.reason, tr) : "";
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${tone.text}`} title={reason || undefined}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden />
      {statusLabel(injury.status, tr)}
    </span>
  );
}

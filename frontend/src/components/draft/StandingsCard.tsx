import { Trophy } from "lucide-react";
import { Card, Skeleton } from "../common";
import { LINEUP_SIZE, type DraftState } from "./useDraft";
import { num, prizeFor } from "./format";

const TOP = 10;

/** The day's standings: top ten plus the user's own row when it falls below. */
export default function StandingsCard({ draft, tr }: { draft: DraftState; tr: boolean }) {
  const { board, boardLoaded, userId } = draft;
  // Equal points share a rank, as in the prize payout.
  const rankOf = (points: number) => board.filter((x) => x.points > points).length + 1;
  const mineIndex = board.findIndex((r) => r.user_id === userId);
  const rows = board.slice(0, TOP).map((r) => ({ r, rank: rankOf(r.points) }));
  if (mineIndex >= TOP) rows.push({ r: board[mineIndex], rank: rankOf(board[mineIndex].points) });

  return (
    <Card padding="none">
      <div className="flex items-baseline justify-between gap-3 px-5 pb-3 pt-5">
        <h2 className="text-lg font-semibold text-text-primary">{tr ? "Günün sıralaması" : "Today's standings"}</h2>
        {board.length > 0 && (
          <span className="text-xs tabular-nums text-text-tertiary">
            {board.length} {tr ? "kadro" : board.length === 1 ? "lineup" : "lineups"}
          </span>
        )}
      </div>
      {!boardLoaded ? (
        <div className="space-y-3 px-5 pb-5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      ) : board.length === 0 ? (
        <div className="flex items-start gap-3 border-t border-border-light px-5 py-4">
          <Trophy size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-text-tertiary" aria-hidden />
          <p className="text-sm text-text-secondary">
            {tr
              ? "Kadrolar ilk maç başlayınca görünür; puanlar maç boyunca 30 saniyede bir canlı güncellenir."
              : "Lineups show once the first game tips off; points update live every 30 seconds during games."}
          </p>
        </div>
      ) : (
        <>
        <ol className="divide-y divide-border-light border-t border-border-light">
          {rows.map(({ r, rank }) => {
            const mine = r.user_id === userId;
            return (
              <li key={r.user_id} className={`flex items-center gap-3 px-5 py-2.5 text-sm ${mine ? "bg-accent-blue-50" : ""}`}>
                <span className={`w-6 shrink-0 tabular-nums ${rank <= 3 ? "font-semibold text-text-primary" : "text-text-tertiary"}`}>{rank}</span>
                <span className={`min-w-0 flex-1 truncate font-medium ${mine ? "text-accent-blue-800" : "text-text-primary"}`}>{r.display_name}</span>
                <span className="shrink-0 text-xs tabular-nums text-text-tertiary">
                  {r.scored}/{LINEUP_SIZE}
                </span>
                <span className="w-14 shrink-0 text-right font-semibold tabular-nums text-text-primary">{num(r.points, tr)}</span>
                <span className="w-12 shrink-0 text-right text-xs tabular-nums text-status-success-text">
                  {prizeFor(rank, board.length) > 0 ? `+${prizeFor(rank, board.length)}` : ""}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="border-t border-border-light px-5 py-3 text-xs text-text-tertiary">
          {tr
            ? "Sağdaki coin, şu anki sıraya göre ödüldür; gün bitince ilk yarıya ödenir."
            : "The coins on the right are the prize at the current rank, paid to the top half when the day is over."}
        </p>
        </>
      )}
    </Card>
  );
}

import { Trophy } from "lucide-react";
import { Badge, Card, EmptyState, InlineError, SegmentedControl, Skeleton } from "../common";
import type { LeaderRow, ModelRecord } from "../../api/pickem";
import { useLanguage } from "../../context/useLanguage";

export type LeaderboardScope = "week" | "season";

const pctNum = (correct: number, graded: number) => (graded > 0 ? Math.round((correct / graded) * 100) : 0);
const pctText = (correct: number, graded: number) => (graded > 0 ? `${pctNum(correct, graded)}%` : "-");

export interface LeaderboardCardProps {
  scope: LeaderboardScope;
  onScopeChange: (scope: LeaderboardScope) => void;
  loading: boolean;
  error: string | null;
  rows: LeaderRow[];
  model: ModelRecord | null;
  myId?: string;
  onRetry: () => void;
  onOpenFixtures?: () => void;
}

export function LeaderboardCard({
  scope,
  onScopeChange,
  loading,
  error,
  rows,
  model,
  myId,
  onRetry,
  onOpenFixtures,
}: LeaderboardCardProps) {
  const { language } = useLanguage();
  const tr = language === "tr";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel={tr ? "Dönem" : "Period"}
          value={scope}
          onChange={onScopeChange}
          items={[
            { id: "week", label: tr ? "Bu hafta" : "This week" },
            { id: "season", label: tr ? "Sezon" : "Season" },
          ]}
        />

        {model && model.graded > 0 && (
          <p className="text-xs tabular-nums text-text-secondary">
            {tr ? "Model (sezon)" : "Model (season)"}:{" "}
            <span className="font-semibold text-text-primary">
              {model.correct}/{model.graded} ({pctText(model.correct, model.graded)})
            </span>
          </p>
        )}
      </div>

      {loading ? (
        <Card padding="none">
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        </Card>
      ) : error ? (
        <InlineError
          title={tr ? "Puan tablosu yüklenemedi" : "Leaderboard failed to load"}
          message={error}
          onRetry={onRetry}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Trophy size={20} strokeWidth={1.5} />}
          title={tr ? "Henüz sonuçlanan tahmin yok" : "No graded picks yet"}
          description={
            tr
              ? "Tahminler maç bitince sayılır. Fikstürde bir maç seç, sonuç gelince burada görünürsün."
              : "Picks count once the game is final. Pick a game in Fixtures and you appear here after the result."
          }
          actionLabel={onOpenFixtures ? (tr ? "Fikstüre git" : "Open Fixtures") : undefined}
          onAction={onOpenFixtures}
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div
            tabIndex={0}
            role="region"
            aria-label={tr ? "Puan tablosu" : "Leaderboard"}
            className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
          >
            <table className="w-full min-w-96 text-sm">
              <thead>
                <tr className="border-b border-border-light bg-background-secondary text-xs text-text-tertiary">
                  <th scope="col" className="w-12 px-4 py-2.5 text-left font-medium">
                    #
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-left font-medium">
                    {tr ? "Oyuncu" : "Player"}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    {tr ? "Doğru" : "Correct"}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    {tr ? "İsabet" : "Accuracy"}
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    {tr ? "Model (aynı maçlar)" : "Model (same games)"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light">
                {rows.map((r, i) => {
                  const rank = i + 1;
                  const isMe = r.user_id === myId;
                  const diff = r.correct - r.model_correct;
                  const rate = pctNum(r.correct, r.graded);
                  const rankClass =
                    rank === 1
                      ? "font-semibold text-accent-blue"
                      : rank <= 3
                        ? "font-semibold text-text-primary"
                        : "text-text-tertiary";

                  return (
                    <tr
                      key={r.user_id}
                      className={`transition-colors ${
                        isMe ? "bg-accent-blue-50" : "hover:bg-background-tertiary"
                      }`}
                    >
                      <td className={`px-4 py-3 tabular-nums ${rankClass}`}>{rank}</td>
                      <th scope="row" className="px-3 py-3 text-left font-medium text-text-primary">
                        <span className="inline-flex flex-wrap items-center gap-2">
                          <span>{r.display_name}</span>
                          {isMe && (
                            <Badge variant="primary" size="sm">
                              {tr ? "Sen" : "You"}
                            </Badge>
                          )}
                        </span>
                      </th>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <span className="font-medium text-text-primary">{r.correct}</span>
                        <span className="text-text-tertiary">/{r.graded}</span>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-background-tertiary sm:inline-block">
                            <span
                              className="block h-full rounded-full bg-accent-blue transition-all duration-300"
                              style={{ width: `${rate}%` }}
                            />
                          </span>
                          <span className="w-10 font-medium text-text-primary">{pctText(r.correct, r.graded)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <span className="text-text-secondary">
                          {r.model_correct}/{r.model_graded}
                        </span>
                        {r.model_graded > 0 && (
                          <span
                            className={`ml-2 inline-block min-w-7 text-right font-medium ${
                              diff > 0
                                ? "text-status-success-text"
                                : diff < 0
                                  ? "text-status-error-text"
                                  : "text-text-tertiary"
                            }`}
                          >
                            {diff > 0 ? `+${diff}` : diff === 0 ? "0" : diff}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

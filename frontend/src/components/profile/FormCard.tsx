import { Card, Skeleton } from "../common";
import type { BetHistoryRow } from "../../api/pickem";
import type { DraftDayResult } from "../../api/draft";
import type { StatPickDaySummary, StatPickHit } from "../../api/statPick";
import { STAT_NAME } from "../statpick/labels";
import { usWeekStart } from "../../lib/usWeek";
import { hitRate, pickStreaks, weekForm } from "./personalForm";

interface Props {
  /** null while loading. */
  data: { picks: BetHistoryRow[]; drafts: DraftDayResult[]; statDays: StatPickDaySummary[]; bestHit: StatPickHit | null; at: number } | null;
  tr: boolean;
  onOpenPlayer: (playerId: number) => void;
}

const SUCCESS = "text-status-success-text";
const ERROR = "text-status-error-text";

/** Pick streak, this week against last week, and the rarest stat pick that hit. */
export function FormCard({ data, tr, onOpenPlayer }: Props) {
  const locale = tr ? "tr-TR" : "en-US";
  const int = (n: number) => n.toLocaleString(locale);
  const mult = (n: number) => `${n.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}x`;
  const dateFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const pct = (n: number | null) => (n == null ? "-" : tr ? `%${n}` : `${n}%`);

  if (!data) {
    return (
      <Card padding="none">
        <div className="grid divide-y divide-border-light sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2 px-5 py-4">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-16" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))}
        </div>
      </Card>
    );
  }

  const now = new Date(data.at);
  const streak = pickStreaks(data.picks);
  const week = weekForm(usWeekStart(0, now), data.picks, data.drafts, data.statDays);
  const last = weekForm(usWeekStart(1, now), data.picks, data.drafts, data.statDays);
  const rate = hitRate(week.won, week.lost);
  const lastRate = hitRate(last.won, last.lost);
  const trend = rate != null && lastRate != null && rate !== lastRate ? (rate > lastRate ? SUCCESS : ERROR) : "text-text-primary";
  const best = data.bestHit;

  return (
    <Card padding="none">
      <div className="grid divide-y divide-border-light sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4">
          <p className="text-xs text-text-tertiary">{tr ? "Tahmin serisi" : "Pick streak"}</p>
          {streak.settled === 0 ? (
            <>
              <p className="mt-1 text-xl font-semibold text-text-primary">-</p>
              <p className="mt-1 text-sm text-text-tertiary">
                {tr ? "İlk tahminin sonuçlanınca başlar." : "Starts when your first pick is settled."}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 flex items-baseline gap-2">
                <span className={`text-xl font-semibold tabular-nums ${streak.current > 0 ? SUCCESS : "text-text-primary"}`}>
                  {int(streak.current)}
                </span>
                <span className="text-sm text-text-secondary">{tr ? "üst üste doğru" : "correct in a row"}</span>
              </p>
              <p className="mt-1 text-sm tabular-nums text-text-tertiary">
                {streak.current === 0 ? (tr ? "Son tahmin tutmadı · " : "Last pick missed · ") : ""}
                {tr ? `En uzun seri ${int(streak.best)}` : `Longest ${int(streak.best)}`}
              </p>
            </>
          )}
        </div>

        <div className="px-5 py-4">
          <p className="text-xs text-text-tertiary">{tr ? "Bu hafta" : "This week"}</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-semibold tabular-nums text-text-primary">
              {week.won + week.lost > 0 ? `${week.won}-${week.lost}` : "-"}
            </span>
            {rate != null && <span className={`text-sm font-medium tabular-nums ${trend}`}>{pct(rate)}</span>}
            {week.coins !== 0 && (
              <span className={`ml-auto text-sm font-medium tabular-nums ${week.coins > 0 ? SUCCESS : ERROR}`}>
                {week.coins > 0 ? "+" : ""}
                {int(week.coins)} coin
              </span>
            )}
          </p>
          <dl className="mt-1 space-y-0.5 text-sm tabular-nums text-text-tertiary">
            <div>
              <dt className="inline">{tr ? "Geçen hafta " : "Last week "}</dt>
              <dd className="inline">{last.won + last.lost > 0 ? `${last.won}-${last.lost} · ${pct(lastRate)}` : "-"}</dd>
            </div>
            <div>
              <dt className="inline">{tr ? "İstatistik " : "Stat picks "}</dt>
              <dd className="inline">
                {week.statPicks > 0 ? (tr ? `${week.statHits}/${week.statPicks} hedef` : `${week.statHits}/${week.statPicks} targets`) : "-"}
              </dd>
            </div>
            <div>
              <dt className="inline">{tr ? "Draft " : "Draft "}</dt>
              <dd className="inline">
                {week.draftDays > 0
                  ? tr
                    ? `${week.draftDays} gün${week.bestRank ? `, en iyi ${week.bestRank}.` : ""}`
                    : `${week.draftDays} ${week.draftDays === 1 ? "day" : "days"}${week.bestRank ? `, best #${week.bestRank}` : ""}`
                  : "-"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="px-5 py-4">
          <p className="text-xs text-text-tertiary">{tr ? "En değerli hedef" : "Rarest hit"}</p>
          {best ? (
            <>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-semibold tabular-nums text-accent-blue">{mult(best.multiplier)}</span>
                <span className="text-sm text-text-secondary">{tr ? "çarpanla tuttu" : "multiplier"}</span>
              </p>
              <p className="mt-1 text-sm text-text-tertiary">
                <button
                  type="button"
                  onClick={() => onOpenPlayer(best.player_id)}
                  className="rounded-sm font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                >
                  {best.name}
                </button>
                <span className="tabular-nums">
                  {" · "}
                  {int(best.value)} {STAT_NAME[best.stat][tr ? 0 : 1].toLocaleLowerCase(locale)} ({tr ? "hedef" : "target"} {best.target}+) ·{" "}
                  {dateFmt.format(new Date(`${best.game_date}T12:00:00Z`))}
                </span>
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 text-xl font-semibold text-text-primary">-</p>
              <p className="mt-1 text-sm text-text-tertiary">
                {tr ? "Tuttuğun ilk istatistik hedefi burada görünür." : "Your first stat pick that hits shows here."}
              </p>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

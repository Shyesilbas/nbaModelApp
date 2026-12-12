import type { ReactNode } from "react";
import { Card, Skeleton } from "../common";
import type { BetHistoryRow } from "../../api/pickem";
import type { DraftDayResult } from "../../api/draft";
import type { StatPickDaySummary, StatPickHit } from "../../api/statPick";
import { STAT_NAME } from "../statpick/labels";
import { usWeekStart } from "../../lib/usWeek";
import {
  draftStreak,
  draftWeek,
  hitRate,
  pickStreak,
  pickWeek,
  statStreak,
  statWeek,
  usToday,
  type Streak,
} from "./personalForm";

interface Props {
  /** null while loading. */
  data: { picks: BetHistoryRow[]; drafts: DraftDayResult[]; statDays: StatPickDaySummary[]; bestHit: StatPickHit | null; at: number } | null;
  tr: boolean;
  onOpenPlayer: (playerId: number) => void;
}

const SUCCESS = "text-status-success-text";
const ERROR = "text-status-error-text";

/** One block per game (predictions, daily draft, stat picks) with the same rows: streak, this week, last week, coins. */
export function FormCard({ data, tr, onOpenPlayer }: Props) {
  const locale = tr ? "tr-TR" : "en-US";
  const int = (n: number) => n.toLocaleString(locale);
  const pct = (n: number | null) => (n == null ? "" : tr ? ` · %${n}` : ` · ${n}%`);
  const coins = (n: number) => (
    <span className={n > 0 ? SUCCESS : n < 0 ? ERROR : undefined}>
      {n > 0 ? "+" : ""}
      {int(n)} coin
    </span>
  );
  const streakText = (s: Streak, unit: [string, string]): ReactNode =>
    s.settled === 0 ? (
      "-"
    ) : (
      <>
        <span className={s.current > 0 ? `font-semibold ${SUCCESS}` : "font-semibold"}>
          {int(s.current)} {unit[tr ? 0 : 1]}
        </span>
        <span className="text-text-tertiary"> · {tr ? `en uzun ${int(s.best)}` : `best ${int(s.best)}`}</span>
      </>
    );

  if (!data) {
    return (
      <Card padding="none">
        <div className="grid divide-y divide-border-light lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-3 px-5 py-4">
              <Skeleton className="h-4 w-28" />
              {[0, 1, 2, 3].map((j) => (
                <Skeleton key={j} className="h-4 w-full" />
              ))}
            </div>
          ))}
        </div>
      </Card>
    );
  }

  const now = new Date(data.at);
  const thisMonday = usWeekStart(0, now);
  const lastMonday = usWeekStart(1, now);

  const pick = { streak: pickStreak(data.picks), week: pickWeek(thisMonday, data.picks), last: pickWeek(lastMonday, data.picks) };
  const draft = {
    streak: draftStreak(data.drafts, usToday(now)),
    week: draftWeek(thisMonday, data.drafts),
    last: draftWeek(lastMonday, data.drafts),
  };
  const stat = { streak: statStreak(data.statDays), week: statWeek(thisMonday, data.statDays), last: statWeek(lastMonday, data.statDays) };

  const pickRecord = (w: { won: number; lost: number }) => (w.won + w.lost > 0 ? `${w.won}-${w.lost}${pct(hitRate(w.won, w.lost))}` : "-");
  const draftDays = (w: { days: number; bestRank: number | null }) =>
    w.days === 0
      ? "-"
      : tr
        ? `${w.days} gün${w.bestRank ? ` · en iyi ${w.bestRank}.` : ""}`
        : `${w.days} ${w.days === 1 ? "day" : "days"}${w.bestRank ? ` · best #${w.bestRank}` : ""}`;
  const statHits = (w: { hits: number; picks: number }) =>
    w.picks === 0 ? "-" : tr ? `${w.hits}/${w.picks} hedef tuttu` : `${w.hits}/${w.picks} targets hit`;
  const best = data.bestHit;

  return (
    <Card padding="none">
      <div className="grid divide-y divide-border-light lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        <GameBlock
          title={tr ? "Tahmin Oyunu" : "Predictions"}
          rows={[
            [tr ? "Doğru serisi" : "Correct streak", streakText(pick.streak, ["tahmin", "picks"])],
            [tr ? "Bu hafta" : "This week", pickRecord(pick.week)],
            [tr ? "Geçen hafta" : "Last week", pickRecord(pick.last)],
            [tr ? "Haftalık coin" : "Coins this week", pick.week.won + pick.week.lost > 0 ? coins(pick.week.coins) : "-"],
          ]}
        />
        <GameBlock
          title={tr ? "Günlük Draft" : "Daily Draft"}
          rows={[
            [tr ? "Ödül serisi" : "Prize streak", streakText(draft.streak, ["gün", "days"])],
            [tr ? "Bu hafta" : "This week", draftDays(draft.week)],
            [tr ? "Geçen hafta" : "Last week", draftDays(draft.last)],
            [tr ? "Haftalık coin" : "Coins this week", draft.week.days > 0 ? coins(draft.week.coins) : "-"],
          ]}
        />
        <GameBlock
          title={tr ? "İstatistik Tahmini" : "Stat Picks"}
          rows={[
            [tr ? "Ödül serisi" : "Prize streak", streakText(stat.streak, ["gün", "days"])],
            [tr ? "Bu hafta" : "This week", statHits(stat.week)],
            [tr ? "Geçen hafta" : "Last week", statHits(stat.last)],
            [tr ? "Haftalık coin" : "Coins this week", stat.week.picks > 0 ? coins(stat.week.coins) : "-"],
          ]}
          footer={
            <>
              <p className="text-text-tertiary">{tr ? "En yüksek çarpanla tutan hedef" : "Hit with the highest multiplier"}</p>
              {best ? (
                <p className="mt-0.5 tabular-nums text-text-primary">
                  <span className="font-semibold">
                    {best.multiplier.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}x
                  </span>
                  {" · "}
                  <button
                    type="button"
                    onClick={() => onOpenPlayer(best.player_id)}
                    className="rounded-sm underline-offset-2 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                  >
                    {best.name}
                  </button>
                  <span className="text-text-tertiary">
                    {" · "}
                    {int(best.value)} {STAT_NAME[best.stat][tr ? 0 : 1].toLocaleLowerCase(locale)} ({tr ? "hedef" : "target"} {best.target}+)
                  </span>
                </p>
              ) : (
                <p className="mt-0.5 text-text-tertiary">-</p>
              )}
            </>
          }
        />
      </div>
    </Card>
  );
}

function GameBlock({ title, rows, footer }: { title: string; rows: [string, ReactNode][]; footer?: ReactNode }) {
  return (
    <div className="px-5 py-4">
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      <dl className="mt-3 space-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 text-sm">
            <dt className="shrink-0 text-text-tertiary">{label}</dt>
            <dd className="min-w-0 text-right tabular-nums text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      {footer && <div className="mt-3 border-t border-border-light pt-3 text-sm">{footer}</div>}
    </div>
  );
}

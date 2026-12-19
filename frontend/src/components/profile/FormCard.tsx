import type { ReactNode } from "react";
import { Card, Skeleton } from "../common";
import type { BetHistoryRow, SlipHistoryRow } from "../../api/pickem";
import type { DraftDayPrize } from "../../api/draft";
import type { StatPickHit, StatResult } from "../../api/statPick";
import { STAT_NAME } from "../statpick/labels";
import { dayIn, usWeekStart } from "../../lib/dates";
import { SEASON_START_DATE } from "../../lib/constants";
import { draftForm, hitRate, pickForm, statForm, type Streak } from "./personalForm";

export interface FormData {
  /** All winner and handicap picks. */
  picks: BetHistoryRow[];
  /** All multi-game slips. */
  slips?: SlipHistoryRow[];
  /** Every draft day with its prize. */
  draftDays: DraftDayPrize[];
  /** Every settled stat pick day. */
  statResults: StatResult[];
  bestHit: StatPickHit | null;
  at: number;
}

interface Props {
  /** null while loading. */
  data: FormData | null;
  tr: boolean;
  onOpenPlayer: (playerId: number) => void;
}

const SUCCESS = "text-status-success-text";
const ERROR = "text-status-error-text";

type Cell = ReactNode;
/** A row of a block's table: label, then this week, this season, all time. */
type Row = [string, Cell, Cell, Cell];

/** One block per game (predictions, daily draft, stat picks): the streak, then this week, this season and all time side by side. */
export function FormCard({ data, tr, onOpenPlayer }: Props) {
  const locale = tr ? "tr-TR" : "en-US";
  const int = (n: number) => n.toLocaleString(locale);
  const coins = (n: number, any: boolean): Cell =>
    any ? (
      <span className={n > 0 ? SUCCESS : n < 0 ? ERROR : undefined}>
        {n > 0 ? "+" : ""}
        {int(n)}
      </span>
    ) : (
      "-"
    );
  const count = (n: number, any: boolean): Cell => (any ? int(n) : "-");
  const odds = (n: number | null): Cell => (n == null ? "-" : n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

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
  const pick = pickForm(data.picks, thisMonday, SEASON_START_DATE, data.slips ?? []);
  const draft = draftForm(data.draftDays, dayIn(now), thisMonday, SEASON_START_DATE);
  const stat = statForm(data.statResults, thisMonday, SEASON_START_DATE);
  const best = data.bestHit;

  const pickRows = (): Row[] => {
    const cols = [pick.week, pick.season, pick.all];
    const any = (r: (typeof cols)[number]) => r.won + r.lost > 0;
    const rate = (r: (typeof cols)[number]) => {
      const h = hitRate(r.won, r.lost);
      return h == null ? "-" : tr ? `%${h}` : `${h}%`;
    };
    return [
      [tr ? "Doğru-yanlış" : "Won-lost", ...cols.map((r) => (any(r) ? `${r.won}-${r.lost}` : "-"))] as Row,
      [tr ? "İsabet" : "Hit rate", ...cols.map(rate)] as Row,
      [tr ? "Ort. oran, tutan" : "Avg odds, won", ...cols.map((r) => odds(r.wonOdds))] as Row,
      [tr ? "Ort. oran, yatan" : "Avg odds, lost", ...cols.map((r) => odds(r.lostOdds))] as Row,
      ["Coin", ...cols.map((r) => coins(r.coins, any(r)))] as Row,
    ];
  };

  const draftRows = (): Row[] => {
    const cols = [draft.week, draft.season, draft.all];
    return [
      [tr ? "Oynanan gün" : "Days played", ...cols.map((r) => count(r.days, r.days > 0))] as Row,
      [tr ? "Ödül alınan gün" : "Prize days", ...cols.map((r) => count(r.prizeDays, r.days > 0))] as Row,
      ["Coin", ...cols.map((r) => coins(r.coins, r.days > 0))] as Row,
    ];
  };

  const statRows = (): Row[] => {
    const cols = [stat.week, stat.season, stat.all];
    return [
      ...[4, 3, 2, 1, 0].map(
        (h) => [tr ? `${h}/4 hedef` : `${h}/4 targets`, ...cols.map((r) => count(r.byHits[h], r.days > 0))] as Row,
      ),
      ["Coin", ...cols.map((r) => coins(r.coins, r.days > 0))] as Row,
    ];
  };

  return (
    <Card padding="none">
      <div className="grid divide-y divide-border-light lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        <GameBlock
          title={tr ? "Tahmin Oyunu" : "Predictions"}
          streak={<StreakLine s={pick.streak} label={tr ? "doğru tahmin üst üste" : "correct picks in a row"} tr={tr} />}
          rows={pickRows()}
          tr={tr}
        />
        <GameBlock
          title={tr ? "Günlük Draft" : "Daily Draft"}
          streak={<StreakLine s={draft.streak} label={tr ? "gün üst üste ödül" : "prize days in a row"} tr={tr} />}
          rows={draftRows()}
          tr={tr}
        />
        <GameBlock
          title={tr ? "İstatistik Tahmini" : "Stat Picks"}
          streak={<StreakLine s={stat.streak} label={tr ? "gün üst üste ödül" : "prize days in a row"} tr={tr} />}
          rows={statRows()}
          tr={tr}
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

function StreakLine({ s, label, tr }: { s: Streak; label: string; tr: boolean }) {
  if (s.settled === 0) return <p className="text-sm text-text-tertiary">{tr ? "Henüz sonuçlanan oyun yok." : "Nothing settled yet."}</p>;
  return (
    <p className="text-sm tabular-nums">
      <span className={`font-semibold ${s.current > 0 ? SUCCESS : "text-text-primary"}`}>{s.current}</span>{" "}
      <span className="text-text-secondary">{label}</span>
      <span className="text-text-tertiary">
        {" · "}
        {tr ? `en uzun ${s.best}` : `best ${s.best}`}
      </span>
    </p>
  );
}

function GameBlock({
  title,
  streak,
  rows,
  tr,
  footer,
}: {
  title: string;
  streak: ReactNode;
  rows: Row[];
  tr: boolean;
  footer?: ReactNode;
}) {
  return (
    <div className="px-5 py-4">
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      <div className="mt-1">{streak}</div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-xs text-text-tertiary">
              <th scope="col" className="pb-1.5 pr-2 text-left font-normal">
                <span className="sr-only">{tr ? "Metrik" : "Metric"}</span>
              </th>
              <th scope="col" className="whitespace-nowrap pb-1.5 pl-2 text-right font-normal">
                {tr ? "Bu hafta" : "This week"}
              </th>
              <th scope="col" className="whitespace-nowrap pb-1.5 pl-2 text-right font-normal">
                {tr ? "Bu sezon" : "This season"}
              </th>
              <th scope="col" className="whitespace-nowrap pb-1.5 pl-2 text-right font-normal">
                {tr ? "Tümü" : "All time"}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-light">
            {rows.map(([label, ...cells]) => (
              <tr key={label}>
                <th scope="row" className="py-1.5 pr-2 text-left font-normal text-text-tertiary">
                  {label}
                </th>
                {cells.map((c, i) => (
                  <td
                    key={i}
                    className={`whitespace-nowrap py-1.5 pl-2 text-right ${i === 2 ? "font-medium text-text-primary" : "text-text-secondary"}`}
                  >
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer && <div className="mt-3 border-t border-border-light pt-3 text-sm">{footer}</div>}
    </div>
  );
}

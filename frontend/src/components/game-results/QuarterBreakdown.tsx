import { useState } from "react";
import PlayerPhoto from "../PlayerPhoto";
import { Tabs } from "../common";
import {
  EMPTY_QUARTER_LINE,
  formatSeconds,
  sumPeriods,
  type GameQuarters,
  type QuarterStatLine,
} from "./quarters";
import { boxLabel } from "./utils";
import { useLanguage } from "../../context/useLanguage";
import { calcFantasyPoints } from "../../lib/fantasyPoints";

export function PeriodTabs({
  periods,
  value,
  onChange,
  totalLabel,
}: {
  periods: { period: number; label: string }[];
  value: number | "total";
  onChange: (v: number | "total") => void;
  totalLabel: string;
}) {
  const items = [
    { id: "total", label: totalLabel },
    ...periods.map((p) => ({ id: String(p.period), label: p.label })),
  ];
  return (
    <Tabs
      variant="segmented"
      ariaLabel={totalLabel}
      activeKey={String(value)}
      onChange={(id) => onChange(id === "total" ? "total" : Number(id))}
      items={items}
    />
  );
}

const made = (m: number, a: number) => (a > 0 ? `${m}/${a}` : "—");

/** One team's players for a single period, sorted by points. */
export function QuarterPlayerTable({
  data,
  team,
  period,
  nameById,
  onSelectPlayer,
}: {
  data: GameQuarters;
  team: string;
  period: number;
  nameById?: Record<number, string>;
  onSelectPlayer?: (id: number) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const showMin = Boolean(data.minutes_available);
  const rows = data.players
    .filter((p) => p.team === team && p.periods[String(period)])
    .map((p) => ({ p, s: p.periods[String(period)] }))
    .filter(({ s }) => (s.sec ?? 0) > 0 || s.pts + s.reb + s.ast + s.stl + s.blk + s.tov + s.fga + s.fta > 0)
    .sort(
      (a, b) =>
        b.s.pts - a.s.pts || b.s.reb + b.s.ast - (a.s.reb + a.s.ast) || (b.s.sec ?? 0) - (a.s.sec ?? 0)
    );

  if (rows.length === 0) return <p className="py-4 text-xs text-text-muted">—</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border text-text-secondary">
            <th className="py-2 pr-3 text-left font-medium">{tr ? "Oyuncu" : "Player"}</th>
            {showMin && <th className="px-2 py-2 text-right font-normal text-text-muted">{boxLabel("MIN", tr)}</th>}
            {["PTS", "REB", "AST"].map((h) => (
              <th key={h} className="px-2 py-2 text-right font-medium text-text-primary">{boxLabel(h, tr)}</th>
            ))}
            {["FG", "3P", "FT", "STL", "BLK", "TOV", "PF"].map((h) => (
              <th key={h} className="px-2 py-2 text-right font-normal text-text-muted">{boxLabel(h, tr)}</th>
            ))}
            <th className="px-2 py-2 text-right font-medium text-text-primary">FP</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border-light">
          {rows.map(({ p, s }) => (
            <tr key={p.player_id} className="hover:bg-background-tertiary">
              <td className="py-2 pr-3">
                <button
                  type="button"
                  disabled={!onSelectPlayer}
                  onClick={() => onSelectPlayer?.(p.player_id)}
                  className="flex cursor-pointer items-center gap-2 text-left disabled:cursor-default"
                >
                  <PlayerPhoto playerId={p.player_id} name={nameById?.[p.player_id] ?? p.name} size={24} />
                  <span className="text-sm text-text-primary">{nameById?.[p.player_id] ?? p.name}</span>
                </button>
              </td>
              {showMin && (
                <td className="px-2 py-2 text-right tabular-nums text-text-muted">{formatSeconds(s.sec)}</td>
              )}
              <td className="px-2 py-2 text-right text-sm font-semibold tabular-nums text-text-primary">{s.pts}</td>
              <td className="px-2 py-2 text-right text-sm font-semibold tabular-nums text-text-primary">{s.reb}</td>
              <td className="px-2 py-2 text-right text-sm font-semibold tabular-nums text-text-primary">{s.ast}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{made(s.fgm, s.fga)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{made(s.fg3m, s.fg3a)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{made(s.ftm, s.fta)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{s.stl}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{s.blk}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{s.tov}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{s.pf}</td>
              <td className="px-2 py-2 text-right font-medium tabular-nums text-text-primary">{calcFantasyPoints(s)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A single player's line split by period tabs, defaulting to the game total. */
export function PlayerQuarterTable({ data, playerId }: { data: GameQuarters; playerId: number }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [selectedPeriod, setSelectedPeriod] = useState<number | "total">("total");
  const player = data.players.find((p) => p.player_id === playerId);
  if (!player) return null;
  const showMin = Boolean(data.minutes_available);
  const activePeriod =
    selectedPeriod !== "total" && data.periods.some((p) => p.period === selectedPeriod)
      ? selectedPeriod
      : "total";
  const periodMeta = activePeriod === "total" ? null : data.periods.find((p) => p.period === activePeriod) ?? null;
  const label = periodMeta ? periodMeta.label : tr ? "Toplam" : "Total";
  const s: QuarterStatLine = periodMeta
    ? (player.periods[String(periodMeta.period)] ?? EMPTY_QUARTER_LINE)
    : sumPeriods(player);
  const isTotal = !periodMeta;

  return (
    <div className="space-y-3">
      <PeriodTabs
        periods={data.periods}
        value={activePeriod}
        onChange={setSelectedPeriod}
        totalLabel={tr ? "Toplam" : "Total"}
      />
      <div
        role="tabpanel"
        aria-label={`${tr ? "Periyot bazında performans" : "Quarter breakdown"}: ${label}`}
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
      >
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-text-secondary">
              <th className="py-2 pr-3 text-left font-medium">{tr ? "Periyot" : "Period"}</th>
              {showMin && <th className="px-2 py-2 text-right font-normal text-text-muted">{boxLabel("MIN", tr)}</th>}
              {["PTS", "REB", "AST"].map((h) => (
                <th key={h} className="px-2 py-2 text-right font-medium text-text-primary">{boxLabel(h, tr)}</th>
              ))}
              {["FG", "3P", "FT", "STL", "BLK", "TOV", "PF"].map((h) => (
                <th key={h} className="px-2 py-2 text-right font-normal text-text-muted">{boxLabel(h, tr)}</th>
              ))}
              <th className="px-2 py-2 text-right font-medium text-text-primary">FP</th>
            </tr>
          </thead>
          <tbody>
            <tr className={isTotal ? "font-semibold" : ""}>
              <td className="py-2 pr-3 text-sm text-text-primary">{label}</td>
              {showMin && (
                <td className="px-2 py-2 text-right tabular-nums text-text-muted">{formatSeconds(s.sec ?? 0)}</td>
              )}
              <td className="px-2 py-2 text-right text-sm font-semibold tabular-nums text-text-primary">{s.pts}</td>
              <td className="px-2 py-2 text-right text-sm font-semibold tabular-nums text-text-primary">{s.reb}</td>
              <td className="px-2 py-2 text-right text-sm font-semibold tabular-nums text-text-primary">{s.ast}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{made(s.fgm, s.fga)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{made(s.fg3m, s.fg3a)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{made(s.ftm, s.fta)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{s.stl}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{s.blk}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{s.tov}</td>
              <td className="px-2 py-2 text-right tabular-nums text-text-muted">{s.pf}</td>
              <td className="px-2 py-2 text-right font-medium tabular-nums text-text-primary">{calcFantasyPoints(s)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

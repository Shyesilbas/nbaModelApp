import { useId, useMemo, useState } from "react";
import { Card, Tabs } from "../common";
import { useLanguage } from "../../context/useLanguage";
import type { LiveShotPoint } from "./livePlayerStats";
import { periodLabel, shotTitle } from "./playText";

type ShotFilter = "all" | "made" | "missed";

const toSvgX = (x: number) => Math.max(10, Math.min(490, x * 10));
// ESPN puts the rim at y = 1 (dunks sit there, and stated shot distances fit a hoop at y = 1),
// while the drawn rim is 5.25 ft from the baseline; shift so the two rims line up.
const ESPN_RIM_Y = 1;
const toSvgY = (y: number) => Math.max(10, Math.min(460, (y - ESPN_RIM_Y + 5.25) * 10));

export function LiveShotChart({
  title,
  shots,
  showShooter = false,
  onSelectAthlete,
}: {
  title: string;
  shots: LiveShotPoint[];
  showShooter?: boolean;
  onSelectAthlete?: (athleteId: string) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const patternId = useId();
  const [filter, setFilter] = useState<ShotFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const visible = useMemo(() => {
    if (filter === "made") return shots.filter((s) => s.made);
    if (filter === "missed") return shots.filter((s) => !s.made);
    return shots;
  }, [shots, filter]);

  const madeCount = useMemo(() => shots.filter((s) => s.made).length, [shots]);
  const pct = shots.length > 0 ? `${((madeCount / shots.length) * 100).toFixed(1)}%` : "—";
  const selected = useMemo(
    () => visible.find((s) => s.id === selectedId) ?? null,
    [visible, selectedId],
  );

  return (
    <Card padding="none">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
        <div className="flex items-baseline gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
          <span className="text-xs tabular-nums text-text-tertiary">
            {madeCount}/{shots.length} ({pct})
          </span>
        </div>
        {shots.length > 0 && (
          <Tabs<ShotFilter>
            variant="segmented"
            ariaLabel={tr ? "Şut filtresi" : "Shot filter"}
            activeKey={filter}
            onChange={(k) => {
              setFilter(k);
              setSelectedId(null);
            }}
            items={[
              { id: "all", label: tr ? "Tümü" : "All" },
              { id: "made", label: tr ? "İsabet" : "Made" },
              { id: "missed", label: tr ? "Kaçan" : "Missed" },
            ]}
          />
        )}
      </div>

      {shots.length === 0 ? (
        <p className="border-t border-border-light px-4 py-6 text-sm text-text-secondary sm:px-5">
          {tr ? "Henüz koordinatlı şut yok." : "No plotted shots yet."}
        </p>
      ) : (
        <div className="border-t border-border-light px-4 py-4 sm:px-5">
          <div className="mx-auto max-w-md">
            <svg
              viewBox="-16 -16 532 502"
              role="img"
              aria-label={title}
              className="w-full rounded border border-border-light"
            >
              <defs>
                {/* Alternating maple hardwood planks */}
                <pattern id={patternId} width="24" height="80" patternUnits="userSpaceOnUse">
                  <rect width="24" height="80" fill="var(--court-wood)" />
                  <rect x="0" y="0" width="12" height="40" fill="var(--court-plank)" />
                  <rect x="12" y="40" width="12" height="40" fill="var(--court-plank)" />
                  <line x1="0" y1="0" x2="0" y2="80" stroke="var(--court-apron)" strokeWidth="0.4" strokeOpacity="0.25" />
                  <line x1="12" y1="0" x2="12" y2="80" stroke="var(--court-apron)" strokeWidth="0.4" strokeOpacity="0.25" />
                </pattern>
              </defs>

              {/* Outer court apron & hardwood floor */}
              <rect x={-16} y={-16} width={532} height={502} fill="var(--court-apron)" />
              <rect x={0} y={0} width={500} height={470} fill={`url(#${patternId})`} />

              {/* Painted key / lane (16 ft x 19 ft) */}
              <rect x={170} y={0} width={160} height={190} fill="var(--court-paint)" />

              {/* Official NBA court lines (10 units = 1 foot, baseline y=0, hoop (250, 52.5)) */}
              <g fill="none" stroke="var(--court-line)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                {/* Outer court boundary */}
                <rect x={0} y={0} width={500} height={470} strokeWidth={2.5} />
                {/* Paint / key border */}
                <rect x={170} y={0} width={160} height={190} />
                {/* Inner lane box lines (12 ft wide) */}
                <line x1={190} y1={0} x2={190} y2={190} strokeWidth={1.25} strokeOpacity={0.65} />
                <line x1={310} y1={0} x2={310} y2={190} strokeWidth={1.25} strokeOpacity={0.65} />
                {/* Lane hash marks (rebounder blocks at 7, 8, 11, 14 ft from baseline) */}
                <line x1={162} y1={70} x2={170} y2={70} strokeWidth={2.5} />
                <line x1={162} y1={80} x2={170} y2={80} strokeWidth={2.5} />
                <line x1={162} y1={110} x2={170} y2={110} strokeWidth={2.5} />
                <line x1={162} y1={140} x2={170} y2={140} strokeWidth={2.5} />
                <line x1={330} y1={70} x2={338} y2={70} strokeWidth={2.5} />
                <line x1={330} y1={80} x2={338} y2={80} strokeWidth={2.5} />
                <line x1={330} y1={110} x2={338} y2={110} strokeWidth={2.5} />
                <line x1={330} y1={140} x2={338} y2={140} strokeWidth={2.5} />
                {/* Free throw circle: solid lower arc, dashed upper arc */}
                <path d="M 190 190 A 60 60 0 0 0 310 190" />
                <path d="M 190 190 A 60 60 0 0 1 310 190" strokeDasharray="6 6" />
                {/* Restricted area 4-ft arc */}
                <path d="M 210 52.5 A 40 40 0 0 0 290 52.5" />
                {/* Three-point line */}
                <path d="M 30 0 L 30 142 A 237.5 237.5 0 0 0 470 142 L 470 0" strokeWidth={2.25} />
                {/* Sideline hash marks (28 ft from baseline) */}
                <line x1={0} y1={280} x2={14} y2={280} />
                <line x1={486} y1={280} x2={500} y2={280} />
                {/* Half-court outer & inner center circles */}
                <path d="M 190 470 A 60 60 0 0 1 310 470" />
                <path d="M 230 470 A 20 20 0 0 1 270 470" />
                {/* Backboard & neck */}
                <line x1={220} y1={40} x2={280} y2={40} strokeWidth={3} />
                <line x1={250} y1={40} x2={250} y2={45} strokeWidth={2.5} />
              </g>

              {/* Basketball rim */}
              <circle cx={250} cy={52.5} r={7.5} fill="none" stroke="var(--court-rim)" strokeWidth={2.5} />

              {/* Shot marks (missed first, made on top so makes stay legible) */}
              {visible
                .filter((s) => !s.made)
                .map((s) => {
                  const cx = toSvgX(s.x);
                  const cy = toSvgY(s.y);
                  const isSel = s.id === selected?.id;
                  const r = isSel ? 7 : 5;
                  return (
                    <g
                      key={s.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${s.athleteName ? `${s.athleteName} ` : ""}${shotTitle(s.shot, false, s.blocked, s.distance, tr)}`}
                      onClick={() => setSelectedId((cur) => (cur === s.id ? null : s.id))}
                      onKeyDown={(ev) => {
                        if (ev.key === "Enter" || ev.key === " ") {
                          ev.preventDefault();
                          setSelectedId((cur) => (cur === s.id ? null : s.id));
                        }
                      }}
                      className="cursor-pointer"
                    >
                      <circle cx={cx} cy={cy} r={11} className="fill-transparent" />
                      {isSel && <circle cx={cx} cy={cy} r={10} className="fill-none stroke-accent-blue" strokeWidth={2} />}
                      <line x1={cx - r} y1={cy - r} x2={cx + r} y2={cy + r} className="stroke-status-error-text" strokeWidth={isSel ? 2.5 : 2} strokeLinecap="round" />
                      <line x1={cx + r} y1={cy - r} x2={cx - r} y2={cy + r} className="stroke-status-error-text" strokeWidth={isSel ? 2.5 : 2} strokeLinecap="round" />
                    </g>
                  );
                })}

              {visible
                .filter((s) => s.made)
                .map((s) => {
                  const cx = toSvgX(s.x);
                  const cy = toSvgY(s.y);
                  const isSel = s.id === selected?.id;
                  return (
                    <g
                      key={s.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${s.athleteName ? `${s.athleteName} ` : ""}${shotTitle(s.shot, true, false, s.distance, tr)}`}
                      onClick={() => setSelectedId((cur) => (cur === s.id ? null : s.id))}
                      onKeyDown={(ev) => {
                        if (ev.key === "Enter" || ev.key === " ") {
                          ev.preventDefault();
                          setSelectedId((cur) => (cur === s.id ? null : s.id));
                        }
                      }}
                      className="cursor-pointer"
                    >
                      <circle cx={cx} cy={cy} r={11} className="fill-transparent" />
                      {isSel && <circle cx={cx} cy={cy} r={10} className="fill-none stroke-accent-blue" strokeWidth={2} />}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isSel ? 6.5 : 5.5}
                        className="fill-status-success-text stroke-background-primary"
                        strokeWidth={1.5}
                      />
                    </g>
                  );
                })}
            </svg>

            {/* Legend */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-text-tertiary">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-status-success-text" aria-hidden="true" />
                  {tr ? "İsabet" : "Made"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-semibold text-status-error-text" aria-hidden="true">×</span>
                  {tr ? "Kaçan" : "Missed"}
                </span>
              </div>
              <span>{tr ? "Detay için şuta tıkla" : "Tap a shot for details"}</span>
            </div>

            {/* Selected shot detail bar */}
            {selected && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-light pt-2.5 text-xs">
                <div className="space-y-0.5">
                  <p className={`font-medium ${selected.made ? "text-status-success-text" : "text-status-error-text"}`}>
                    {shotTitle(selected.shot, selected.made, selected.blocked, selected.distance, tr)}
                  </p>
                  <p className="tabular-nums text-text-secondary">
                    {showShooter && selected.athleteName && (
                      <>
                        {onSelectAthlete && selected.athleteId ? (
                          <button
                            type="button"
                            onClick={() => onSelectAthlete(selected.athleteId!)}
                            className="cursor-pointer font-medium text-text-primary underline-offset-2 hover:text-accent-blue hover:underline"
                          >
                            {selected.athleteName}
                          </button>
                        ) : (
                          <span className="font-medium text-text-primary">{selected.athleteName}</span>
                        )}
                        {" · "}
                      </>
                    )}
                    {periodLabel(selected.period, tr)} {selected.clock}
                  </p>
                </div>
                <span
                  className={`font-semibold tabular-nums ${
                    selected.made ? "text-status-success-text" : "text-status-error-text"
                  }`}
                >
                  {selected.made ? `+${selected.three ? 3 : 2}` : selected.blocked ? (tr ? "Blok" : "Blocked") : tr ? "Kaçtı" : "Missed"}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

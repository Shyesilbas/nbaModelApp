import { useMemo, useRef, useState } from "react";
import { Card, ChartPoint, ChartTooltip } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { periodStart, type LiveGameDetail, type LivePlay } from "../../api/liveGame";
import { periodLabel, playSentence } from "./playText";

interface Point {
  play: LivePlay;
  home: number;
}

/**
 * ESPN's home win probability, play by play, over game time. Hover or drag across the plot to read
 * any moment; the latest point is a tappable mark.
 */
export function WinProbabilityChart({ game, teamName }: { game: LiveGameDetail; teamName: (id: string | null) => string }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const plotRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);

  const points = useMemo<Point[]>(() => {
    const byId = new Map(game.plays.map((p) => [p.id, p]));
    return game.winProbability
      .map((w) => ({ play: byId.get(w.playId), home: w.home }))
      .filter((p): p is Point => p.play != null)
      // ESPN lists some plays out of game-time order (late-logged fouls, reviews): drawn in list order the
      // line ran backwards across the chart. Game time first, then ESPN's sequence for plays at one clock.
      .sort((a, b) => a.play.elapsed - b.play.elapsed || a.play.sequence - b.play.sequence);
  }, [game]);

  if (points.length < 2) {
    return (
      <Card padding="md" className="space-y-1">
        <h2 className="text-lg font-semibold text-text-primary">{tr ? "Kazanma şansı" : "Win chance"}</h2>
        <p className="text-xs text-text-secondary">
          {tr ? "Maç başlayınca her oyunla birlikte çizilecek." : "Drawn play by play once the game starts."}
        </p>
      </Card>
    );
  }

  const lastPeriod = Math.max(4, points[points.length - 1].play.period);
  const total = periodStart(lastPeriod) + (lastPeriod <= 4 ? 720 : 300);
  const x = (p: Point) => (p.play.elapsed / total) * 100;
  const y = (p: Point) => p.home * 100; // percent from the bottom
  const line = points.map((p) => `${x(p).toFixed(2)},${(100 - y(p)).toFixed(2)}`).join(" ");
  const last = points[points.length - 1];
  const { home, away } = game;
  const favorite = last.home >= 0.5 ? home : away;
  const favoritePct = Math.round((last.home >= 0.5 ? last.home : 1 - last.home) * 100);
  const quarterMarks = Array.from({ length: lastPeriod - 1 }, (_, i) => (periodStart(i + 2) / total) * 100);

  const pickNearest = (clientX: number) => {
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const target = ((clientX - rect.left) / rect.width) * total;
    let best = 0;
    for (let i = 1; i < points.length; i += 1) {
      if (Math.abs(points[i].play.elapsed - target) < Math.abs(points[best].play.elapsed - target)) best = i;
    }
    setActive(best);
  };

  const shown = active != null ? points[active] : null;
  const pct = (n: number) => (tr ? `%${n}` : `${n}%`);
  const pctLabel = (p: Point) => {
    const h = Math.round(p.home * 100);
    return `${home.abbr} ${pct(h)}, ${away.abbr} ${pct(100 - h)}`;
  };

  return (
    <Card padding="md" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-text-primary">
          {tr ? "Kazanma şansı" : "Win chance"}
        </h2>
        <p className="text-sm tabular-nums text-text-secondary">
          {game.status.state === "in" && (
            <span className="font-semibold text-text-primary">
              {favorite.abbr} {tr ? `%${favoritePct}` : `${favoritePct}%`}
            </span>
          )}
        </p>
        <p className="w-full text-xs text-text-secondary">
          {tr ? `Çizgi yukarıdayken ${teamName(home.id)} önde. Kaynak: ESPN` : `Line up: ${teamName(home.id)} favored. Source: ESPN`}
        </p>
      </div>
      <figure className="m-0" role="img" aria-label={`${tr ? "Kazanma şansı" : "Win chance"}: ${pctLabel(last)}`}>
        <div className="flex gap-2">
          <div className="flex h-44 flex-col justify-between text-right text-xs tabular-nums text-text-secondary" aria-hidden="true">
            <span>{home.abbr}</span>
            <span>{pct(50)}</span>
            <span>{away.abbr}</span>
          </div>
          <div
            ref={plotRef}
            className="relative h-44 flex-1 touch-none border-b border-l border-border"
            onPointerMove={(e) => pickNearest(e.clientX)}
            onPointerDown={(e) => pickNearest(e.clientX)}
            onPointerLeave={() => setActive(null)}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
              <line x1="0" x2="100" y1="50" y2="50" className="stroke-border-light" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              {quarterMarks.map((m) => (
                <line key={m} x1={m} x2={m} y1="0" y2="100" className="stroke-border-light" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
              ))}
              <polyline points={line} fill="none" className="stroke-accent-blue" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              {shown && (
                <line x1={x(shown)} x2={x(shown)} y1="0" y2="100" className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              )}
            </svg>
            <ChartPoint
              xPct={x(shown ?? last)}
              yPct={y(shown ?? last)}
              active={shown != null}
              emphasized
              label={pctLabel(shown ?? last)}
              onActivate={() => setActive(active ?? points.length - 1)}
              onDeactivate={() => setActive(null)}
            />
            {shown && (
              <ChartTooltip xPct={x(shown)} yPct={y(shown)}>
                <p className="text-xs tabular-nums text-text-tertiary">
                  {periodLabel(shown.play.period, tr)} · {shown.play.clock} · {away.abbr} {shown.play.awayScore} - {shown.play.homeScore} {home.abbr}
                </p>
                <p className="mt-1 text-sm text-text-primary">{playSentence(shown.play, game.athletes, teamName, tr)}</p>
                <p className="mt-1.5 border-t border-border-light pt-1.5 text-xs font-medium tabular-nums text-accent-blue">{pctLabel(shown)}</p>
              </ChartTooltip>
            )}
          </div>
        </div>
        <div className="mt-1.5 flex pl-10 text-xs tabular-nums text-text-secondary" aria-hidden="true">
          {Array.from({ length: lastPeriod }, (_, i) => (
            <span key={i} className="text-center" style={{ width: `${((i < 4 ? 720 : 300) / total) * 100}%` }}>
              {periodLabel(i + 1, tr)}
            </span>
          ))}
        </div>
      </figure>
    </Card>
  );
}

import { useState } from "react";
import type { SeasonAverages } from "../player/types";
import { one, pct } from "./metrics";

interface Axis {
  key: string;
  label: string;
  v1: number;
  v2: number;
  /** Upper bound for scaling the radar (0..100). */
  cap: number;
  fmt: (v: number) => string;
}

const CX = 140;
const CY = 122;
const R = 82;
const RINGS = [0.33, 0.66, 1];

const polar = (angleRad: number, radius: number): [number, number] => [
  CX + Math.cos(angleRad) * radius,
  CY + Math.sin(angleRad) * radius,
];

/** Six-axis dual-player SVG archetype radar in team colors with interactive axis readout. */
export function CompareRadar({
  s1,
  s2,
  name1,
  name2,
  color1,
  color2,
  tr,
}: {
  s1: SeasonAverages | null;
  s2: SeasonAverages | null;
  name1: string;
  name2: string;
  color1: string;
  color2: string;
  tr: boolean;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  if (!s1 || !s2) return null;

  const def1 = (s1.STL ?? 0) + (s1.BLK ?? 0);
  const def2 = (s2.STL ?? 0) + (s2.BLK ?? 0);

  const axes: Axis[] = [
    { key: "pts", label: tr ? "Skor" : "Scoring", v1: s1.PTS ?? 0, v2: s2.PTS ?? 0, cap: Math.max(32, s1.PTS ?? 0, s2.PTS ?? 0), fmt: one },
    { key: "ast", label: tr ? "Asist" : "Playmaking", v1: s1.AST ?? 0, v2: s2.AST ?? 0, cap: Math.max(10, s1.AST ?? 0, s2.AST ?? 0), fmt: one },
    { key: "reb", label: tr ? "Ribaund" : "Rebounding", v1: s1.REB ?? 0, v2: s2.REB ?? 0, cap: Math.max(12, s1.REB ?? 0, s2.REB ?? 0), fmt: one },
    { key: "def", label: tr ? "Savunma" : "Defense", v1: def1, v2: def2, cap: Math.max(3.5, def1, def2), fmt: one },
    { key: "fg", label: "FG%", v1: s1.FG_PCT ?? 0, v2: s2.FG_PCT ?? 0, cap: 0.65, fmt: pct },
    { key: "fg3", label: "3P%", v1: s1.FG3_PCT ?? 0, v2: s2.FG3_PCT ?? 0, cap: 0.48, fmt: pct },
  ];

  const angleOf = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
  const norm = (val: number, cap: number) => Math.max(0.08, Math.min(1, cap > 0 ? val / cap : 0));

  const polygonPoints = (vals: number[]) =>
    vals
      .map((v, i) => {
        const [x, y] = polar(angleOf(i), R * v);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const p1Norm = axes.map((a) => norm(a.v1, a.cap));
  const p2Norm = axes.map((a) => norm(a.v2, a.cap));
  const activeAxis = activeIdx != null ? axes[activeIdx] : null;

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 280 244"
        className="h-56 w-full max-w-xs select-none"
        role="img"
        aria-label={tr ? `${name1} ve ${name2} profil radarı` : `${name1} vs ${name2} profile radar`}
      >
        {/* Concentric hexagon guide rings */}
        {RINGS.map((scale) => (
          <polygon
            key={scale}
            points={axes
              .map((_, i) => {
                const [x, y] = polar(angleOf(i), R * scale);
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(" ")}
            fill="none"
            stroke="var(--color-border-light)"
            strokeWidth={1}
          />
        ))}

        {/* Spoke lines */}
        {axes.map((axis, i) => {
          const [x, y] = polar(angleOf(i), R);
          return (
            <line
              key={axis.key}
              x1={CX}
              y1={CY}
              x2={x}
              y2={y}
              stroke="var(--color-border-light)"
              strokeWidth={1}
            />
          );
        })}

        {/* Player 1 polygon */}
        <polygon
          points={polygonPoints(p1Norm)}
          fill={color1}
          fillOpacity={0.16}
          stroke={color1}
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {/* Player 2 polygon */}
        <polygon
          points={polygonPoints(p2Norm)}
          fill={color2}
          fillOpacity={0.16}
          stroke={color2}
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {/* Vertex dots */}
        {axes.map((axis, i) => {
          const [x1, y1] = polar(angleOf(i), R * p1Norm[i]);
          const [x2, y2] = polar(angleOf(i), R * p2Norm[i]);
          const hi = activeIdx === i;
          return (
            <g key={axis.key}>
              <circle cx={x1} cy={y1} r={hi ? 4 : 2.75} fill={color1} />
              <circle cx={x2} cy={y2} r={hi ? 4 : 2.75} fill={color2} />
            </g>
          );
        })}

        {/* Interactive axis labels */}
        {axes.map((axis, i) => {
          const ang = angleOf(i);
          const [lx, ly] = polar(ang, R + 20);
          const cos = Math.cos(ang);
          const anchor = Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end";
          const hi = activeIdx === i;
          return (
            <text
              key={axis.key}
              x={lx}
              y={ly + 3}
              textAnchor={anchor}
              tabIndex={0}
              onMouseEnter={() => setActiveIdx(i)}
              onMouseLeave={() => setActiveIdx(null)}
              onFocus={() => setActiveIdx(i)}
              onBlur={() => setActiveIdx(null)}
              onClick={() => setActiveIdx((cur) => (cur === i ? null : i))}
              className="cursor-pointer text-xs outline-none"
              fill={hi ? "var(--color-text-primary)" : "var(--color-text-secondary)"}
              fontWeight={hi ? 600 : 500}
            >
              {axis.label}
            </text>
          );
        })}
      </svg>

      {/* Legend or active axis readout */}
      <div className="mt-1 flex min-h-5 flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs">
        {activeAxis ? (
          <p className="flex items-center gap-2 tabular-nums">
            <span className="font-medium text-text-secondary">{activeAxis.label}:</span>
            <span className="inline-flex items-center gap-1 font-semibold text-text-primary">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color1 }} aria-hidden="true" />
              {activeAxis.fmt(activeAxis.v1)}
            </span>
            <span className="text-text-muted">vs</span>
            <span className="inline-flex items-center gap-1 font-semibold text-text-primary">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color2 }} aria-hidden="true" />
              {activeAxis.fmt(activeAxis.v2)}
            </span>
          </p>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 text-text-secondary">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color1 }} aria-hidden="true" />
              <span className="font-medium text-text-primary">{name1}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-text-secondary">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color2 }} aria-hidden="true" />
              <span className="font-medium text-text-primary">{name2}</span>
            </span>
          </>
        )}
      </div>
    </div>
  );
}

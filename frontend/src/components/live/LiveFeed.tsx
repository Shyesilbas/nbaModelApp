import { useMemo, useRef, useState, type ReactNode } from "react";
import { Button, Card } from "../common";
import TeamLogo from "../TeamLogo";
import PlayerPhoto from "../PlayerPhoto";
import { useLanguage } from "../../context/useLanguage";
import { useTheme } from "../../context/useTheme";
import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";
import { getTeamShortName, readableTeamColor } from "../../lib/nbaTeams";
import { buildFeed, type FeedEntry, type FeedPerson } from "./feed";
import { LivePlayerGameView } from "./LivePlayerGameView";
import { playSentence, shotTitle, TURNOVER_TR } from "./playText";

const PAGE = 50;

interface Photo {
  playerId: number;
  src: string | null;
}

const quarterLabel = (period: number, tr: boolean) =>
  period <= 4
    ? tr ? `${period}. Çeyrek` : `Q${period}`
    : tr ? `UZ${period > 5 ? period - 4 : ""}` : `OT${period > 5 ? period - 4 : ""}`;

const quarterShort = (period: number, tr: boolean) =>
  period <= 4
    ? tr ? `${period}Ç` : `Q${period}`
    : tr ? `UZ${period > 5 ? period - 4 : ""}` : `OT${period > 5 ? period - 4 : ""}`;

/** Play-by-play feed with selectable quarter tabs, team-colored possession rail, and high-contrast play rows. */
export function LiveFeed({
  game,
  freshIds,
  photoFor,
  onSelectAthlete,
}: {
  game: LiveGameDetail;
  freshIds: Set<string>;
  photoFor: (a: LiveAthlete | undefined) => Photo;
  onSelectAthlete?: (athleteId: string) => void;
}) {
  const { language } = useLanguage();
  const { theme } = useTheme();
  const tr = language === "tr";
  const [selectedPeriod, setSelectedPeriod] = useState<number | "all">("all");
  const [scoringOnly, setScoringOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const entries = useMemo(() => buildFeed(game), [game]);
  const periods = useMemo(() => {
    const set = new Set<number>();
    for (const e of entries) {
      if (e.period > 0) set.add(e.period);
    }
    return [...set].sort((a, b) => a - b);
  }, [entries]);

  const activePeriod =
    selectedPeriod !== "all" && periods.includes(selectedPeriod) ? selectedPeriod : "all";

  const activeAthleteId = !onSelectAthlete && selectedAthleteId && game.athletes[selectedAthleteId] ? selectedAthleteId : null;

  const openPlayer = (id: string) => {
    if (!game.athletes[id]) return;
    if (onSelectAthlete) {
      onSelectAthlete(id);
      return;
    }
    setSelectedAthleteId(id);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const filtered = useMemo(() => {
    const list = entries.filter((e) => {
      if (activePeriod !== "all" && e.period !== activePeriod) return false;
      if (scoringOnly && e.points <= 0) return false;
      return true;
    });
    return [...list].reverse();
  }, [entries, activePeriod, scoringOnly]);

  const visible = filtered.slice(0, limit);

  if (activeAthleteId) {
    return (
      <div ref={topRef}>
        <LivePlayerGameView
          game={game}
          entries={entries}
          athleteId={activeAthleteId}
          photoFor={photoFor}
          onBack={() => setSelectedAthleteId(null)}
          onSelectAthlete={openPlayer}
        />
      </div>
    );
  }

  const team = (teamId: string | null) =>
    teamId === game.home.id ? game.home : teamId === game.away.id ? game.away : null;
  const teamName = (teamId: string | null) => {
    const t = team(teamId);
    return t ? getTeamShortName(t.abbr, t.name) : "";
  };
  const athlete = (id: string | null | undefined) => (id ? game.athletes[id] : undefined);
  const nameOf = (id: string | null | undefined) => athlete(id)?.shortName ?? "";

  const playerButton = (id: string | null | undefined, strong = true) => {
    if (!id) return null;
    const label = nameOf(id);
    if (!label) return null;
    return (
      <button
        type="button"
        onClick={() => openPlayer(id)}
        className={`cursor-pointer text-text-primary underline-offset-2 transition-colors hover:text-accent-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
          strong ? "font-semibold" : "font-medium"
        }`}
      >
        {label}
      </button>
    );
  };

  const photoButton = (id: string, size: number) => {
    const a = athlete(id);
    const ph = photoFor(a);
    return (
      <button
        type="button"
        onClick={() => openPlayer(id)}
        aria-label={nameOf(id) || (tr ? "Oyuncu detayını aç" : "Open player details")}
        className="shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
      >
        <PlayerPhoto playerId={ph.playerId} src={ph.src} name={a?.name ?? ""} size={size} />
      </button>
    );
  };

  const inlinePerson = (label: string, who: FeedPerson, stat?: string) => (
    <span className="inline-flex items-baseline gap-1">
      <span className="text-text-secondary">{label}:</span>
      {who.athleteId ? (
        playerButton(who.athleteId, false)
      ) : (
        <span className="font-medium text-text-primary">{teamName(who.teamId)}</span>
      )}
      {stat && <span className="tabular-nums text-text-secondary">({stat})</span>}
    </span>
  );

  const joinParts = (parts: (ReactNode | null | false | undefined)[]) => {
    const clean = parts.filter(Boolean);
    if (clean.length === 0) return null;
    return (
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-text-secondary">
        {clean.map((part, idx) => (
          <span key={idx} className="inline-flex items-baseline gap-2">
            {idx > 0 && <span className="text-text-muted" aria-hidden="true">·</span>}
            {part}
          </span>
        ))}
      </div>
    );
  };

  const reboundPart = (e: Extract<FeedEntry, { kind: "shot" | "freeThrows" }>) => {
    const r = e.rebound;
    if (!r) return null;
    const label = r.offensive ? (tr ? "Hücum rib." : "Off. reb") : tr ? "Ribaund" : "Reb";
    return inlinePerson(label, r, r.athleteId ? String(r.counts.oreb + r.counts.dreb) : undefined);
  };

  const renderPlayBody = (
    e: FeedEntry,
  ): { visual: ReactNode; title: ReactNode; tag: ReactNode; details: ReactNode; scored: boolean } => {
    const t = team(e.teamId);
    const teamAvatar = t ? (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center">
        <TeamLogo abbr={t.abbr} size={22} />
      </span>
    ) : (
      <span className="h-8 w-8 shrink-0" />
    );

    if (e.kind === "shot") {
      const c = e.actor.counts;
      const action = shotTitle(e.shot, e.made, Boolean(e.block), e.distance, tr);
      const actorEl = e.actor.athleteId ? playerButton(e.actor.athleteId) : <span className="font-semibold text-text-primary">{teamName(e.teamId)}</span>;
      const lineStat = e.actor.athleteId ? (
        <span className="tabular-nums">
          {c.pts} {tr ? "sayı" : "pts"}, {c.fgm}/{c.fga} {tr ? "şut" : "FG"}
          {e.three ? `, ${c.fg3m}/${c.fg3a} 3PT` : ""}
        </span>
      ) : null;
      return {
        visual: e.actor.athleteId ? photoButton(e.actor.athleteId, 32) : teamAvatar,
        title: (
          <span className="text-sm text-text-primary">
            {actorEl}
            <span className="mx-1.5 text-text-muted">·</span>
            <span className={e.made ? "font-semibold text-text-primary" : "font-medium text-text-primary"}>{action}</span>
          </span>
        ),
        tag: e.made ? (
          <span className="shrink-0 text-sm font-bold tabular-nums text-status-success-text">+{e.points}</span>
        ) : null,
        details: joinParts([
          e.assist && inlinePerson(tr ? "Asist" : "Ast", e.assist, String(e.assist.counts.ast)),
          e.andOne &&
            inlinePerson(
              tr ? "Faul atışı" : "And-1",
              e.actor,
              e.andOne.made ? (tr ? "isabet" : "made") : tr ? "kaçtı" : "missed",
            ),
          e.block && inlinePerson(tr ? "Blok" : "Blk", e.block, String(e.block.counts.blk)),
          reboundPart(e),
          lineStat,
        ]),
        scored: e.made,
      };
    }

    if (e.kind === "freeThrows") {
      const c = e.actor.counts;
      const label = e.technical
        ? tr ? "Teknik serbest atış" : "Technical FT"
        : tr ? "Serbest atış" : "Free throws";
      const actorEl = e.actor.athleteId ? playerButton(e.actor.athleteId) : <span className="font-semibold text-text-primary">{teamName(e.teamId)}</span>;
      const lineStat = e.actor.athleteId ? (
        <span className="tabular-nums">
          {c.pts} {tr ? "sayı" : "pts"}, {c.ftm}/{c.fta} {tr ? "SA" : "FT"}
        </span>
      ) : null;
      return {
        visual: e.actor.athleteId ? photoButton(e.actor.athleteId, 32) : teamAvatar,
        title: (
          <span className="text-sm text-text-primary">
            {actorEl}
            <span className="mx-1.5 text-text-muted">·</span>
            <span className="font-medium text-text-primary">
              {label} ({e.made}/{e.attempts})
            </span>
          </span>
        ),
        tag: e.made > 0 ? (
          <span className="shrink-0 text-sm font-bold tabular-nums text-status-success-text">+{e.points}</span>
        ) : null,
        details: joinParts([reboundPart(e), lineStat]),
        scored: e.made > 0,
      };
    }

    if (e.kind === "turnover") {
      const detail = tr
        ? TURNOVER_TR.find(([re]) => re.test(e.label))?.[1]
        : e.label.replace(/\s*turnover\s*/i, " ").replace(/\s+/g, " ").trim().toLowerCase();
      const actorEl = e.actor?.athleteId ? playerButton(e.actor.athleteId) : <span className="font-semibold text-text-primary">{teamName(e.teamId)}</span>;
      return {
        visual: e.actor?.athleteId ? photoButton(e.actor.athleteId, 32) : teamAvatar,
        title: (
          <span className="text-sm text-text-primary">
            {actorEl}
            <span className="mx-1.5 text-text-muted">·</span>
            <span className="font-medium text-status-error-text">
              {tr ? "Top kaybı" : "Turnover"}
            </span>
            {detail && <span className="text-text-secondary"> ({detail})</span>}
          </span>
        ),
        tag: null,
        details: joinParts([
          e.steal && inlinePerson(tr ? "Top çalma" : "Stl", e.steal, String(e.steal.counts.stl)),
          e.actor?.athleteId && (
            <span className="tabular-nums">
              {e.actor.counts.tov} {tr ? "TK" : "TOV"}
            </span>
          ),
        ]),
        scored: false,
      };
    }

    // Fouls, substitutions, timeouts, period events
    let noteContent: ReactNode;
    if (e.kind === "substitution") {
      const renderList = (ids: string[]) =>
        ids.filter((id) => nameOf(id)).map((id, idx) => (
          <span key={`${id}-${idx}`}>
            {idx > 0 ? ", " : ""}
            {playerButton(id, false)}
          </span>
        ));
      noteContent = tr ? (
        <>
          <span className="font-medium text-text-primary">{teamName(e.teamId)} değişiklik:</span> {renderList(e.inIds)} girdi
          {e.outIds.length > 0 && (
            <>
              , {renderList(e.outIds)} çıktı
            </>
          )}
        </>
      ) : (
        <>
          <span className="font-medium text-text-primary">{teamName(e.teamId)} sub:</span> {renderList(e.inIds)} in
          {e.outIds.length > 0 && (
            <>
              , {renderList(e.outIds)} out
            </>
          )}
        </>
      );
    } else {
      const text = playSentence(e.play, game.athletes, teamName, tr);
      const pf =
        e.kind === "foul" && e.actor?.athleteId && !/technical/i.test(e.play.type)
          ? e.actor.counts.pf
          : null;
      const pfSuffix =
        pf != null ? (
          <span
            className={
              pf >= 5
                ? "font-semibold text-status-error-text"
                : pf === 4
                  ? "font-medium text-status-warning-text"
                  : "text-text-secondary"
            }
          >
            {tr ? ` (${pf}. faul)` : ` (${pf} PF)`}
          </span>
        ) : null;
      const actorName = e.actor?.athleteId ? nameOf(e.actor.athleteId) : "";
      if (e.actor?.athleteId && actorName && text.startsWith(actorName)) {
        noteContent = (
          <>
            {playerButton(e.actor.athleteId, false)}
            {text.slice(actorName.length)}
            {pfSuffix}
          </>
        );
      } else {
        noteContent = (
          <>
            {text}
            {pfSuffix}
          </>
        );
      }
    }

    return {
      visual: teamAvatar,
      title: <span className="text-xs text-text-secondary">{noteContent}</span>,
      tag: null,
      details: null,
      scored: false,
    };
  };

  return (
    <div ref={topRef} className="space-y-3">
      {/* Quarter tabs + scoring filter toolbar */}
      {periods.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label={tr ? "Çeyrek seçimi" : "Quarter filter"}
            className="flex items-center gap-1 overflow-x-auto"
          >
            <button
              type="button"
              aria-pressed={activePeriod === "all"}
              onClick={() => {
                setSelectedPeriod("all");
                setLimit(PAGE);
              }}
              className={`inline-flex h-9 shrink-0 cursor-pointer items-center rounded px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 ${
                activePeriod === "all"
                  ? "bg-primary font-semibold text-text-inverse"
                  : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary"
              }`}
            >
              {tr ? "Tümü" : "All"}
            </button>
            {periods.map((p) => {
              const active = activePeriod === p;
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedPeriod(p);
                    setLimit(PAGE);
                  }}
                  className={`inline-flex h-9 shrink-0 cursor-pointer items-center rounded px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 ${
                    active
                      ? "bg-primary font-semibold text-text-inverse"
                      : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary"
                  }`}
                >
                  {quarterLabel(p, tr)}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={scoringOnly}
            onClick={() => {
              setScoringOnly((v) => !v);
              setLimit(PAGE);
            }}
            className={`inline-flex h-9 shrink-0 cursor-pointer items-center rounded px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 ${
              scoringOnly
                ? "bg-accent-blue-50 font-semibold text-accent-blue-800"
                : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary"
            }`}
          >
            {tr ? "Sadece sayılar" : "Scoring only"}
          </button>
        </div>
      )}

      <Card padding="none" className="overflow-hidden">
        {visible.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-text-secondary">
            {entries.length === 0
              ? tr ? "Henüz oyun yok. İlk hücum başlayınca burada görünecek." : "No plays yet. They appear here from tip-off."
              : tr ? "Bu filtrede hareket yok." : "No plays match this filter."}
          </p>
        ) : (
          <ol className="divide-y divide-border">
            {visible.map((row) => {
              const { visual, title, tag, details } = renderPlayBody(row);
              const isFresh = row.playIds.some((id) => freshIds.has(id));
              const t = team(row.teamId);
              const barColor = t ? readableTeamColor(t.abbr, theme) : undefined;
              const awayScored = row.points > 0 && row.teamId === game.away.id;
              const homeScored = row.points > 0 && row.teamId === game.home.id;
              return (
                <li
                  key={row.id}
                  style={barColor ? { borderLeftColor: barColor } : undefined}
                  className={`flex items-start gap-3 border-l-4 px-3.5 py-3 transition-colors duration-150 sm:px-4 ${
                    !barColor ? "border-l-transparent" : ""
                  } ${isFresh ? "bg-accent-blue-50" : "bg-background-primary"}`}
                >
                  {/* Fixed scoreboard rail: clock + period + score */}
                  <div className="w-16 shrink-0 pt-0.5 tabular-nums sm:w-20">
                    <div className="flex items-baseline gap-1 text-xs font-medium text-text-primary">
                      {activePeriod === "all" && (
                        <span className="text-text-secondary">{quarterShort(row.period, tr)}</span>
                      )}
                      <span>{row.clock}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-text-secondary">
                      <span className={awayScored ? "font-bold text-text-primary" : ""}>{row.awayScore}</span>
                      <span>-</span>
                      <span className={homeScored ? "font-bold text-text-primary" : ""}>{row.homeScore}</span>
                    </div>
                  </div>

                  {/* Actor photo or team logo */}
                  <div className="pt-0.5">{visual}</div>

                  {/* Play text + compact inline details */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">{title}</div>
                      {tag}
                    </div>
                    {details}
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {filtered.length > limit && (
          <div className="flex justify-center border-t border-border-light py-2.5">
            <Button variant="ghost" size="sm" onClick={() => setLimit((n) => n + PAGE)}>
              {tr ? `Daha fazla göster (${filtered.length - limit})` : `Show more (${filtered.length - limit})`}
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

import { useMemo, useRef, useState, type ReactNode } from "react";
import { Button, Card, Tabs } from "../common";
import TeamLogo from "../TeamLogo";
import PlayerPhoto from "../PlayerPhoto";
import { useLanguage } from "../../context/useLanguage";
import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";
import { getTeamShortName } from "../../lib/nbaTeams";
import { buildFeed, type FeedEntry, type FeedPerson } from "./feed";
import { LivePlayerGameView } from "./LivePlayerGameView";
import { periodLabel, playSentence, shotTitle, TURNOVER_TR } from "./playText";
import { FeedScore } from "./FeedScore";

const PAGE = 30;
type Filter = "all" | "scoring";

interface Photo {
  playerId: number;
  src: string | null;
}

/** Newest first, one entry per action, with the photo and the player's numbers as they stood then. */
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
  const tr = language === "tr";
  const [filter, setFilter] = useState<Filter>("all");
  const [periodFilter, setPeriodFilter] = useState<string>("all");
  const [limit, setLimit] = useState(PAGE);
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const entries = useMemo(() => buildFeed(game), [game]);
  const periods = useMemo(
    () => [...new Set(entries.map((e) => e.period))].sort((a, b) => a - b),
    [entries],
  );
  const activePeriod = periodFilter !== "all" && periods.includes(Number(periodFilter)) ? periodFilter : "all";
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

  const shown = useMemo(() => {
    let list = entries;
    if (activePeriod !== "all") {
      const pNum = Number(activePeriod);
      list = list.filter((e) => e.period === pNum);
    }
    if (filter === "scoring") list = list.filter((e) => e.points > 0);
    return [...list].reverse();
  }, [entries, filter, activePeriod]);
  const visible = shown.slice(0, limit);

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

  const photo = (id: string | null | undefined, size: number) => {
    const a = athlete(id);
    const ph = photoFor(a);
    return <PlayerPhoto playerId={ph.playerId} src={ph.src} name={a?.name ?? ""} size={size} />;
  };

  const playerButton = (id: string | null | undefined) => {
    if (!id) return null;
    const label = nameOf(id);
    if (!label) return null;
    return (
      <button
        type="button"
        onClick={() => openPlayer(id)}
        className="cursor-pointer font-medium text-text-primary underline-offset-2 transition-colors hover:text-accent-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
      >
        {label}
      </button>
    );
  };

  const photoButton = (id: string, size: number) => (
    <button
      type="button"
      onClick={() => openPlayer(id)}
      aria-label={nameOf(id) || (tr ? "Oyuncu detayını aç" : "Open player details")}
      className="shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
    >
      {photo(id, size)}
    </button>
  );

  const sideLine = (label: string, who: FeedPerson, value: string) => (
    <p className="flex items-center gap-2 text-xs text-text-secondary">
      {who.athleteId ? photoButton(who.athleteId, 20) : who.teamId && <TeamLogo abbr={team(who.teamId)?.abbr ?? ""} size={20} />}
      <span>
        {label}:{" "}
        {who.athleteId ? (
          playerButton(who.athleteId)
        ) : (
          <span className="font-medium text-text-primary">{teamName(who.teamId)}</span>
        )}
        {value && <span className="tabular-nums"> ({value})</span>}
      </span>
    </p>
  );

  const reboundLine = (e: Extract<FeedEntry, { kind: "shot" | "freeThrows" }>) => {
    const r = e.rebound;
    if (!r) return null;
    const kind = r.offensive ? (tr ? "hücum" : "offensive") : tr ? "savunma" : "defensive";
    return sideLine(
      `${tr ? "Ribaund" : "Rebound"}, ${kind}`,
      r,
      r.athleteId ? `${r.counts.oreb + r.counts.dreb} ${tr ? "rib" : "reb"}` : "",
    );
  };

  const meta = (e: FeedEntry) => {
    const t = team(e.teamId);
    return (
      <p className="flex items-center gap-1.5 text-xs tabular-nums text-text-tertiary">
        {t && <TeamLogo abbr={t.abbr} size={14} />}
        <span>
          <FeedScore entry={e} away={game.away} home={game.home} /> · {periodLabel(e.period, tr)} {e.clock}
        </span>
      </p>
    );
  };

  const card = (e: FeedEntry, actorId: string | null, title: string, accent: boolean, status: string, lines: ReactNode) => (
    <div className="flex items-start gap-3">
      {actorId ? photoButton(actorId, 40) : <TeamLogo abbr={team(e.teamId)?.abbr ?? ""} size={40} />}
      <div className="min-w-0 flex-1 space-y-1">
        {meta(e)}
        <div className="flex items-baseline justify-between gap-3">
          <p className={`text-sm font-semibold ${accent ? "text-accent-blue" : "text-text-primary"}`}>{title}</p>
          <span className={`shrink-0 text-sm tabular-nums ${accent ? "font-semibold text-accent-blue" : "text-text-tertiary"}`}>
            {status}
          </span>
        </div>
        {lines}
      </div>
    </div>
  );

  const renderEntry = (e: FeedEntry) => {
    if (e.kind === "shot") {
      const c = e.actor.counts;
      const name = shotTitle(e.shot, e.made, Boolean(e.block), e.distance, tr);
      const status = e.made ? `+${e.points}` : "";
      return card(
        e,
        e.actor.athleteId,
        name,
        e.made,
        status,
        <>
          <p className="text-sm text-text-secondary">
            {e.actor.athleteId ? (
              <>
                {playerButton(e.actor.athleteId)}
                <span className="tabular-nums">
                  {" "}· {c.pts} {tr ? "sayı" : "pts"} · {c.fgm}/{c.fga} {tr ? "şut" : "FG"}
                  {e.three && ` · ${c.fg3m}/${c.fg3a} ${tr ? "üçlük" : "3PT"}`}
                </span>
              </>
            ) : (
              <span className="font-medium text-text-primary">{teamName(e.teamId)}</span>
            )}
          </p>
          {e.assist && sideLine(tr ? "Asist" : "Assist", e.assist, `${e.assist.counts.ast} ast`)}
          {e.andOne &&
            sideLine(
              tr ? "Faulle birlikte serbest atış" : "And-one free throw",
              e.actor,
              e.andOne.made ? (tr ? "soktu" : "made") : tr ? "kaçırdı" : "missed",
            )}
          {e.block && sideLine(tr ? "Blok" : "Block", e.block, `${e.block.counts.blk} ${tr ? "blok" : "blk"}`)}
          {reboundLine(e)}
        </>,
      );
    }
    if (e.kind === "freeThrows") {
      const c = e.actor.counts;
      const title = `${e.technical ? (tr ? "Teknik faul atışı" : "Technical free throw") : tr ? "Serbest atış" : "Free throws"} ${e.made}/${e.attempts}`;
      return card(
        e,
        e.actor.athleteId,
        title,
        e.made > 0,
        e.made > 0 ? `+${e.points}` : tr ? "Kaçtı" : "Missed",
        <>
          <p className="text-sm text-text-secondary">
            {e.actor.athleteId ? (
              <>
                {playerButton(e.actor.athleteId)}
                <span className="tabular-nums">
                  {" "}· {c.pts} {tr ? "sayı" : "pts"} · {c.ftm}/{c.fta} {tr ? "serbest atış" : "FT"}
                </span>
              </>
            ) : (
              <span className="font-medium text-text-primary">{teamName(e.teamId)}</span>
            )}
          </p>
          {reboundLine(e)}
        </>,
      );
    }
    if (e.kind === "turnover") {
      const detail = tr
        ? TURNOVER_TR.find(([re]) => re.test(e.label))?.[1]
        : e.label.replace(/\s*turnover\s*/i, " ").replace(/\s+/g, " ").trim().toLowerCase();
      const title = `${tr ? "Top kaybı" : "Turnover"}${detail ? ` · ${detail}` : ""}`;
      return card(
        e,
        e.actor?.athleteId ?? null,
        title,
        false,
        "",
        <>
          <p className="text-sm text-text-secondary">
            {e.actor?.athleteId ? (
              playerButton(e.actor.athleteId)
            ) : (
              <span className="font-medium text-text-primary">{teamName(e.teamId)}</span>
            )}
            {e.actor?.athleteId && (
              <span className="tabular-nums">
                {" "}· {e.actor.counts.tov} {tr ? "top kaybı" : "turnovers"}
              </span>
            )}
          </p>
          {e.steal && sideLine(tr ? "Top çalma" : "Steal", e.steal, `${e.steal.counts.stl} ${tr ? "top çalma" : "stl"}`)}
        </>,
      );
    }

    // Short notes: fouls, timeouts, substitutions, period ends.
    let noteContent: ReactNode;
    if (e.kind === "substitution") {
      const renderList = (ids: string[]) =>
        ids.filter((id) => nameOf(id)).map((id, idx) => (
          <span key={`${id}-${idx}`}>
            {idx > 0 ? ", " : ""}
            {playerButton(id)}
          </span>
        ));
      noteContent = tr ? (
        <>
          {teamName(e.teamId)} değişiklik: {renderList(e.inIds)} girdi
          {e.outIds.length > 0 && (
            <>
              ; {renderList(e.outIds)} çıktı
            </>
          )}
        </>
      ) : (
        <>
          {teamName(e.teamId)} substitution: {renderList(e.inIds)} in
          {e.outIds.length > 0 && (
            <>
              ; {renderList(e.outIds)} out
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
                  : ""
            }
          >
            {tr ? ` (${pf}. faul)` : ` (${pf} ${pf === 1 ? "foul" : "fouls"})`}
          </span>
        ) : null;
      const actorName = e.actor?.athleteId ? nameOf(e.actor.athleteId) : "";
      if (e.actor?.athleteId && actorName && text.startsWith(actorName)) {
        noteContent = (
          <>
            {playerButton(e.actor.athleteId)}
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
    return (
      <div className="flex items-center gap-3">
        <span className="w-10 shrink-0 text-xs tabular-nums text-text-tertiary">{e.clock}</span>
        <span className="flex w-5 shrink-0 justify-center">
          {team(e.teamId) && <TeamLogo abbr={team(e.teamId)!.abbr} size={16} />}
        </span>
        <span className="min-w-0 flex-1 text-xs text-text-secondary">{noteContent}</span>
      </div>
    );
  };

  const rows: (FeedEntry | { divider: number; key: string })[] = [];
  visible.forEach((e, i) => {
    if (i === 0 || visible[i - 1].period !== e.period) rows.push({ divider: e.period, key: `d${e.period}-${i}` });
    rows.push(e);
  });
  const isCard = (e: FeedEntry) => e.kind === "shot" || e.kind === "freeThrows" || e.kind === "turnover";

  return (
    <div ref={topRef}>
      <Card padding="none">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
        <h2 className="text-sm font-semibold text-text-primary">{tr ? "Maç akışı" : "Game feed"}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {periods.length > 1 && (
            <Tabs<string>
              variant="segmented"
              ariaLabel={tr ? "Periyot filtresi" : "Period filter"}
              activeKey={activePeriod}
              onChange={(k) => {
                setPeriodFilter(k);
                setLimit(PAGE);
              }}
              items={[
                { id: "all", label: tr ? "Tümü" : "All" },
                ...periods.map((p) => ({
                  id: String(p),
                  label: p <= 4 ? (tr ? `${p}.Ç` : `Q${p}`) : tr ? (p === 5 ? "UZ" : `${p - 4}.UZ`) : p === 5 ? "OT" : `${p - 4}OT`,
                })),
              ]}
            />
          )}
          <Tabs<Filter>
            variant="segmented"
            ariaLabel={tr ? "Akış filtresi" : "Feed filter"}
            activeKey={filter}
            onChange={(k) => {
              setFilter(k);
              setLimit(PAGE);
            }}
            items={[
              { id: "all", label: tr ? "Tümü" : "All" },
              { id: "scoring", label: tr ? "Sayılar" : "Scoring" },
            ]}
          />
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="px-4 py-6 text-sm text-text-secondary sm:px-5">
          {tr ? "Henüz oyun yok. İlk hücum başlayınca burada görünecek." : "No plays yet. They appear here from tip-off."}
        </p>
      ) : (
        <ol className="mt-3">
          {rows.map((row) =>
            "divider" in row ? (
              <li
                key={row.key}
                className="border-y border-border-light bg-background-secondary px-4 py-1.5 text-xs font-medium text-text-tertiary sm:px-5"
              >
                {periodLabel(row.divider, tr)}
              </li>
            ) : (
              <li
                key={row.id}
                className={`border-b border-border-light px-4 transition-colors duration-150 last:border-b-0 sm:px-5 ${
                  isCard(row) ? "py-3" : "py-2"
                } ${row.playIds.some((id) => freshIds.has(id)) ? "bg-accent-blue-50" : ""}`}
              >
                {renderEntry(row)}
              </li>
            ),
          )}
        </ol>
      )}
      {shown.length > limit && (
        <div className="border-t border-border-light px-4 py-3 sm:px-5">
          <Button variant="ghost" size="sm" onClick={() => setLimit((n) => n + PAGE)}>
            {tr ? `Daha fazla göster (${shown.length - limit})` : `Show more (${shown.length - limit})`}
          </Button>
        </div>
      )}
      </Card>
    </div>
  );
}

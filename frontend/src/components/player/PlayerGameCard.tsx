import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { Button, Card, Skeleton } from "../common";
import { PlayerQuarterTable } from "../game-results/QuarterBreakdown";
import { useGameQuarters } from "../game-results/quarters";
import { TEAM_NAME_BY_ABBR, isKnownTeamAbbr } from "../../lib/nbaTeams";
import { useLanguage } from "../../context/useLanguage";
import { boxFantasyPoints } from "../../lib/fantasyPoints";
import { loadFinishedEspnGame, matchEspnAthleteId } from "../../lib/finishedEspn";
import { buildFeed } from "../live/feed";
import { LivePlayerGameView } from "../live/LivePlayerGameView";
import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";

export interface PlayerGameInfo {
  GAME_ID: string;
  GAME_DATE: string | null;
  SEASON: string;
  TEAM_ABBREVIATION?: string | null;
  MATCHUP: string | null;
  WL: string | null;
  SEASON_TYPE: string | null;
  IS_PLAYOFF: boolean;
  DID_NOT_PLAY: boolean;
  HOME_TEAM_ABBREVIATION: string | null;
  HOME_SCORE: number | null;
  AWAY_TEAM_ABBREVIATION: string | null;
  AWAY_SCORE: number | null;
  MIN?: number | null;
  PTS?: number | null;
  REB?: number | null;
  AST?: number | null;
  STL?: number | null;
  BLK?: number | null;
  TOV?: number | null;
  FGM?: number | null;
  FGA?: number | null;
  FG3M?: number | null;
  FG3A?: number | null;
  FTM?: number | null;
  FTA?: number | null;
  PLUS_MINUS?: number | null;
}

const shots = (m?: number | null, a?: number | null) => (m != null && a != null ? `${m}/${a}` : "—");

export default function PlayerGameCard({
  game,
  playerId,
  playerName,
  onClose,
  onOpenGame,
}: {
  game: PlayerGameInfo | null;
  playerId: number;
  playerName: string;
  onClose: () => void;
  onOpenGame: (gameId: string) => void;
}) {
  const { language, formatDate } = useLanguage();
  const tr = language === "tr";

  const canLoadEspn = Boolean(
    game && !game.DID_NOT_PLAY && game.GAME_DATE && game.HOME_TEAM_ABBREVIATION && game.AWAY_TEAM_ABBREVIATION
  );
  const espnKey = canLoadEspn && game ? `${game.GAME_ID}|${game.GAME_DATE?.slice(0, 10)}` : "";
  const [espnState, setEspnState] = useState<{ key: string; detail: LiveGameDetail | null } | null>(null);
  const [athleteOverride, setAthleteOverride] = useState<{ key: string; id: string } | null>(null);

  useEffect(() => {
    if (!canLoadEspn || !game || !espnKey) return;
    const ctrl = new AbortController();
    // Optional enrichment: archived games unavailable on ESPN fall back to the box-score summary below.
    loadFinishedEspnGame(
      game.GAME_ID,
      String(game.GAME_DATE),
      String(game.HOME_TEAM_ABBREVIATION),
      String(game.AWAY_TEAM_ABBREVIATION),
      ctrl.signal,
    ).then(
      (detail) => {
        if (!ctrl.signal.aborted) setEspnState({ key: espnKey, detail });
      },
      () => {
        if (!ctrl.signal.aborted) setEspnState({ key: espnKey, detail: null });
      },
    );
    return () => ctrl.abort();
  }, [canLoadEspn, espnKey, game]);

  const espnLoading = canLoadEspn && espnState?.key !== espnKey;
  const espnDetail = espnState?.key === espnKey ? espnState.detail : null;
  const entries = useMemo(() => (espnDetail ? buildFeed(espnDetail) : []), [espnDetail]);

  const away = game ? !game.MATCHUP?.includes("vs.") : false;
  const ownTeamAbbr = game
    ? (game.TEAM_ABBREVIATION ?? (away ? game.AWAY_TEAM_ABBREVIATION : game.HOME_TEAM_ABBREVIATION) ?? "")
    : "";

  const matchedAthleteId = useMemo(
    () => (espnDetail ? matchEspnAthleteId(espnDetail, playerName, ownTeamAbbr) : null),
    [espnDetail, playerName, ownTeamAbbr]
  );

  const activeAthleteId =
    athleteOverride && athleteOverride.key === espnKey && espnDetail?.athletes[athleteOverride.id]
      ? athleteOverride.id
      : matchedAthleteId;

  const needsFallbackQuarters = Boolean(game && !espnLoading && !(espnDetail && activeAthleteId));
  const { data: quarterData, loading: quarterLoading } = useGameQuarters(
    needsFallbackQuarters ? game?.GAME_ID : undefined,
    needsFallbackQuarters ? game?.SEASON : undefined,
  );

  if (!game) return null;

  if (espnLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} leftIcon={<ArrowLeft size={15} strokeWidth={1.5} />}>
            {tr ? "Maç günlüğüne dön" : "Back to game log"}
          </Button>
          <button
            type="button"
            onClick={() => onOpenGame(game.GAME_ID)}
            className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-accent-blue hover:underline"
          >
            {tr ? "Maç detayını aç" : "Open game details"}
            <ChevronRight size={14} strokeWidth={1.5} />
          </button>
        </div>
        <Skeleton className="h-28 w-full rounded" />
        <Skeleton className="h-72 w-full rounded" />
      </div>
    );
  }

  if (espnDetail && activeAthleteId) {
    const photoFor = (a: LiveAthlete | undefined) => {
      if (!a) return { playerId: 0, src: null };
      if (a.id === matchedAthleteId) return { playerId, src: a.headshot };
      return { playerId: 0, src: a.headshot };
    };
    return (
      <LivePlayerGameView
        game={espnDetail}
        entries={entries}
        athleteId={activeAthleteId}
        photoFor={photoFor}
        backLabel={tr ? "Maç günlüğüne dön" : "Back to game log"}
        hideProfileLink={activeAthleteId === matchedAthleteId}
        headerAction={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenGame(game.GAME_ID)}
            rightIcon={<ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />}
          >
            {tr ? "Maç detayını aç" : "Open game details"}
          </Button>
        }
        onBack={onClose}
        onSelectAthlete={(id) => setAthleteOverride({ key: espnKey, id })}
      />
    );
  }

  const oppAbbr = (away ? game.HOME_TEAM_ABBREVIATION : game.AWAY_TEAM_ABBREVIATION) ?? "";
  const ownScore = away ? game.AWAY_SCORE : game.HOME_SCORE;
  const oppScore = away ? game.HOME_SCORE : game.AWAY_SCORE;
  const oppName = isKnownTeamAbbr(oppAbbr) ? TEAM_NAME_BY_ABBR[oppAbbr] : oppAbbr;
  const date = game.GAME_DATE ? formatDate(game.GAME_DATE) : "";
  const result = game.WL === "W" ? (tr ? "Galibiyet" : "Win") : game.WL === "L" ? (tr ? "Mağlubiyet" : "Loss") : "";
  const resultTone = game.WL === "W" ? "text-status-success-text" : game.WL === "L" ? "text-status-error-text" : "text-text-muted";

  const fp = boxFantasyPoints(game);
  const line = [
    { k: "MIN", v: game.MIN != null ? Math.round(game.MIN) : "—" },
    { k: "PTS", v: game.PTS ?? "—", strong: true },
    { k: "REB", v: game.REB ?? "—", strong: true },
    { k: "AST", v: game.AST ?? "—", strong: true },
    { k: "FG", v: shots(game.FGM, game.FGA) },
    { k: "3P", v: shots(game.FG3M, game.FG3A) },
    { k: "FT", v: shots(game.FTM, game.FTA) },
    { k: "+/-", v: game.PLUS_MINUS != null ? `${game.PLUS_MINUS > 0 ? "+" : ""}${game.PLUS_MINUS}` : "—" },
    { k: "FP", v: fp ?? "—", accent: true },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onClose} leftIcon={<ArrowLeft size={15} strokeWidth={1.5} />}>
          {tr ? "Maç günlüğüne dön" : "Back to game log"}
        </Button>
        <button
          type="button"
          onClick={() => onOpenGame(game.GAME_ID)}
          className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-accent-blue hover:underline"
        >
          {tr ? "Maç detayını aç" : "Open game details"}
          <ChevronRight size={14} strokeWidth={1.5} />
        </button>
      </div>

      <Card padding="md" className="space-y-5">
        <div className="flex items-center gap-4">
          <PlayerPhoto playerId={playerId} name={playerName} size={56} className="shrink-0 border border-border" />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-text-primary">{playerName}</h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-text-secondary">
              {oppAbbr && <TeamLogo abbr={oppAbbr} name="" size={18} />}
              <span>{away ? `@ ${oppName}` : oppName}</span>
            </p>
            <p className="mt-0.5 text-xs text-text-muted">
              {[date, game.IS_PLAYOFF ? "Playoff" : game.SEASON_TYPE === "Pre Season" ? (tr ? "Hazırlık" : "Preseason") : null]
                .filter(Boolean)
                .join(" · ")}
              {ownScore != null && oppScore != null && (
                <>
                  {" · "}
                  <span className={`font-semibold ${resultTone}`}>{result}</span>{" "}
                  <span className="tabular-nums">
                    {ownScore} – {oppScore}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        {game.DID_NOT_PLAY ? (
          <p className="text-sm text-text-secondary">{tr ? "Bu maçta oynamadı." : "Did not play in this game."}</p>
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-9">
              {line.map((s) => (
                <div key={s.k}>
                  <dt className="text-xs text-text-muted">{s.k}</dt>
                  <dd
                    className={`tabular-nums ${
                      s.strong
                        ? "text-lg font-semibold text-text-primary"
                        : s.accent
                          ? "text-sm font-semibold text-accent-blue"
                          : "text-sm text-text-primary"
                    }`}
                  >
                    {s.v}
                  </dd>
                </div>
              ))}
            </dl>

            <section aria-label={tr ? "Periyot bazında performans" : "Quarter breakdown"} className="border-t border-border-light pt-4">
              <h3 className="mb-2 text-xs text-text-muted">
                {tr ? "Periyot bazında performans" : "Quarter breakdown"}
              </h3>
              {quarterLoading ? (
                <Skeleton className="h-28 w-full rounded" />
              ) : quarterData && quarterData.players.some((p) => p.player_id === playerId) ? (
                <PlayerQuarterTable data={quarterData} playerId={playerId} />
              ) : (
                <p className="text-xs text-text-muted">
                  {tr
                    ? "Bu maç için periyot verisi yok."
                    : "Quarter breakdown is not available for this archived game."}
                </p>
              )}
            </section>
          </>
        )}
      </Card>
    </div>
  );
}

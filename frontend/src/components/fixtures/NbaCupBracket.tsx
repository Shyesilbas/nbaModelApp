import React, { useMemo } from "react";
import { Trophy } from "lucide-react";
import TeamLogo from "../TeamLogo";
import { EmptyState } from "../common";
import { getTeamShortName } from "../../lib/nbaTeams";
import { EAST_TEAMS } from "../../lib/teamRecords";
import { fmtTipoffTR } from "../game-results/utils";
import { useLanguage } from "../../context/useLanguage";
import type { GameFeedRow } from "../../types/gameFeed";

interface CupBracketData {
  eastQf: (GameFeedRow | null)[];
  westQf: (GameFeedRow | null)[];
  eastSf: GameFeedRow | null;
  westSf: GameFeedRow | null;
  finalGame: GameFeedRow | null;
  totalGames: number;
}

const QF_RE = /^002\d{2}0120[1-4]$/;
const SF_RE = /^002\d{2}012(29|30)$/;
const FINAL_RE = /^006/;

function isCompleted(g: GameFeedRow): boolean {
  return (
    g.GAME_STATUS === "Final" ||
    g.GAME_STATUS === "FINAL" ||
    Boolean(g.WINNER_TEAM_ABBREVIATION) ||
    ((Number(g.HOME_SCORE) || 0) > 0 && (Number(g.AWAY_SCORE) || 0) > 0)
  );
}

function getWinner(g: GameFeedRow | null): string | null {
  if (!g || !isCompleted(g)) return null;
  if (g.WINNER_TEAM_ABBREVIATION) return g.WINNER_TEAM_ABBREVIATION;
  const h = Number(g.HOME_SCORE) || 0;
  const a = Number(g.AWAY_SCORE) || 0;
  if (h === a) return null;
  return h > a ? g.HOME_TEAM_ABBREVIATION : g.AWAY_TEAM_ABBREVIATION;
}

function getConference(g: GameFeedRow): "East" | "West" {
  return EAST_TEAMS.has(g.HOME_TEAM_ABBREVIATION) || EAST_TEAMS.has(g.AWAY_TEAM_ABBREVIATION) ? "East" : "West";
}

function extractCupBracket(games: GameFeedRow[]): CupBracketData {
  const eastQf: GameFeedRow[] = [];
  const westQf: GameFeedRow[] = [];
  let eastSf: GameFeedRow | null = null;
  let westSf: GameFeedRow | null = null;
  let finalGame: GameFeedRow | null = null;

  const sorted = [...games].sort((a, b) => (a.GAME_ID ?? "").localeCompare(b.GAME_ID ?? ""));

  for (const g of sorted) {
    const id = g.GAME_ID ?? "";
    if (FINAL_RE.test(id) || g.SEASON_TYPE === "NBA Cup") {
      finalGame = g;
    } else if (SF_RE.test(id)) {
      if (getConference(g) === "East") eastSf = g;
      else westSf = g;
    } else if (QF_RE.test(id)) {
      if (getConference(g) === "East") eastQf.push(g);
      else westQf.push(g);
    }
  }

  const totalGames =
    eastQf.length + westQf.length + (eastSf ? 1 : 0) + (westSf ? 1 : 0) + (finalGame ? 1 : 0);

  return {
    eastQf: [eastQf[0] ?? null, eastQf[1] ?? null],
    westQf: [westQf[0] ?? null, westQf[1] ?? null],
    eastSf,
    westSf,
    finalGame,
    totalGames,
  };
}

interface MatchCardProps {
  game: GameFeedRow | null;
  roundLabel: string;
  fallbackTeams?: [string | null, string | null];
  isFinal?: boolean;
  onOpenGame?: (gameId: string) => void;
  onSelectTeam?: (abbr: string) => void;
}

const CupMatchCard: React.FC<MatchCardProps> = ({
  game,
  roundLabel,
  fallbackTeams,
  isFinal = false,
  onOpenGame,
  onSelectTeam,
}) => {
  const { language, formatDate } = useLanguage();
  const tr = language === "tr";

  const done = game ? isCompleted(game) : false;
  const winner = getWinner(game);

  const topAbbr = game?.AWAY_TEAM_ABBREVIATION ?? fallbackTeams?.[0] ?? null;
  const botAbbr = game?.HOME_TEAM_ABBREVIATION ?? fallbackTeams?.[1] ?? null;
  const topScore = done ? game?.AWAY_SCORE : null;
  const botScore = done ? game?.HOME_SCORE : null;

  const dateText = game?.GAME_DATE ? formatDate(game.GAME_DATE) : null;
  const tipoff = !done && game?.GAME_START_UTC ? fmtTipoffTR(game.GAME_START_UTC) : null;

  const statusText = done
    ? tr
      ? "Final"
      : "Final"
    : tipoff
      ? `${dateText ?? ""} · ${tipoff}`
      : dateText ?? (tr ? "Bekleniyor" : "TBD");

  const renderTeamRow = (abbr: string | null, score: number | null | undefined) => {
    const isWin = Boolean(done && abbr && winner === abbr);
    const isLoss = Boolean(done && abbr && winner && winner !== abbr);

    if (!abbr) {
      return (
        <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-text-muted">
          <div className="flex items-center gap-2">
            <span className="h-5 w-5 rounded-full border border-dashed border-border" aria-hidden="true" />
            <span>{tr ? "Belirlenmedi" : "TBD"}</span>
          </div>
          <span className="tabular-nums">-</span>
        </div>
      );
    }

    return (
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2 ${
          isWin ? "bg-accent-blue-50" : ""
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <TeamLogo abbr={abbr} name={abbr} size={20} className="shrink-0" />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectTeam?.(abbr);
            }}
            className={`truncate text-left text-xs transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
              isWin
                ? "font-semibold text-text-primary"
                : isLoss
                  ? "font-normal text-text-tertiary"
                  : "font-medium text-text-primary"
            }`}
          >
            {getTeamShortName(abbr, abbr)}
          </button>
        </div>
        <span
          className={`shrink-0 text-xs tabular-nums ${
            isWin
              ? "font-semibold text-status-success-text"
              : isLoss
                ? "font-normal text-text-tertiary"
                : "font-medium text-text-secondary"
          }`}
        >
          {score != null ? Math.round(Number(score)) : "-"}
        </span>
      </div>
    );
  };

  const cardBody = (
    <div
      className={`overflow-hidden rounded border bg-background-primary shadow-sm transition-colors ${
        isFinal
          ? "border-accent-blue"
          : game
            ? "border-border-light hover:border-border-hover"
            : "border-border-light"
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border-light bg-background-secondary px-3 py-1.5 text-xs">
        <span className={`font-medium ${isFinal ? "text-text-primary" : "text-text-secondary"}`}>
          {roundLabel}
        </span>
        <span className="truncate tabular-nums text-text-tertiary">{statusText}</span>
      </div>
      <div className="divide-y divide-border-light">
        {renderTeamRow(topAbbr, topScore)}
        {renderTeamRow(botAbbr, botScore)}
      </div>
      {isFinal && game?.ARENA && (
        <div className="border-t border-border-light px-3 py-1.5 text-center text-xs text-text-tertiary">
          {game.ARENA}
        </div>
      )}
    </div>
  );

  if (game && onOpenGame) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenGame(game.GAME_ID)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenGame(game.GAME_ID);
          }
        }}
        className="cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
      >
        {cardBody}
      </div>
    );
  }

  return cardBody;
};

interface NbaCupBracketProps {
  games: GameFeedRow[];
  season: string;
  onOpenGame?: (gameId: string) => void;
  onSelectTeam?: (abbr: string) => void;
}

export const NbaCupBracket: React.FC<NbaCupBracketProps> = ({
  games,
  season,
  onOpenGame,
  onSelectTeam,
}) => {
  const { language } = useLanguage();
  const tr = language === "tr";

  const bracket = useMemo(() => extractCupBracket(games), [games]);

  if (bracket.totalGames === 0) {
    return (
      <EmptyState
        icon={<Trophy size={28} strokeWidth={1.5} />}
        title={tr ? `${season} NBA Cup henüz başlamadı` : `${season} NBA Cup has not started yet`}
        description={
          tr
            ? "Eleme turu maçları Aralık ayında fikstüre eklendiğinde kupa yolu burada otomatik olarak görünür."
            : "The knockout bracket appears here automatically once December elimination games are scheduled."
        }
      />
    );
  }

  const eastSfFallback: [string | null, string | null] = [
    getWinner(bracket.eastQf[0]),
    getWinner(bracket.eastQf[1]),
  ];
  const westSfFallback: [string | null, string | null] = [
    getWinner(bracket.westQf[0]),
    getWinner(bracket.westQf[1]),
  ];
  const finalFallback: [string | null, string | null] = [
    getWinner(bracket.eastSf),
    getWinner(bracket.westSf),
  ];
  const champion = getWinner(bracket.finalGame);

  return (
    <div className="space-y-5">
      {/* Header & Champion Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-border-light bg-background-primary px-4 py-3 shadow-sm">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">
            {season} NBA Cup
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            {tr
              ? "Tek maçlı eleme turu. Maç kartına tıklayarak detay ve tahmin sayfasını açabilirsin."
              : "Single-elimination knockout rounds. Click any matchup to open game details and predictions."}
          </p>
        </div>

        {champion ? (
          <button
            type="button"
            onClick={() => onSelectTeam?.(champion)}
            className="inline-flex items-center gap-2 rounded border border-accent-blue bg-accent-blue-50 px-3 py-1.5 text-xs font-semibold text-accent-blue-800 transition-colors hover:bg-background-tertiary"
          >
            <Trophy size={14} strokeWidth={1.5} aria-hidden="true" />
            <TeamLogo abbr={champion} name={champion} size={18} />
            <span>
              {getTeamShortName(champion, champion)} · {tr ? "Şampiyon" : "Champion"}
            </span>
          </button>
        ) : (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-accent-blue" aria-hidden="true" />
            <span>
              {bracket.finalGame
                ? tr
                  ? "Final bekleniyor"
                  : "Championship set"
                : tr
                  ? "Eleme turları sürüyor"
                  : "Knockout rounds in progress"}
            </span>
          </div>
        )}
      </div>

      {/* Desktop Symmetric Bracket (lg+) */}
      <div className="hidden lg:block">
        <div className="grid grid-cols-5 items-center gap-0">
          {/* Column 1: East Quarterfinals */}
          <div className="space-y-3">
            <p className="px-1 text-xs font-medium text-text-tertiary">
              {tr ? "Doğu · Çeyrek Final" : "East · Quarterfinals"}
            </p>
            <div className="space-y-6">
              <CupMatchCard
                game={bracket.eastQf[0]}
                roundLabel={tr ? "Çeyrek Final 1" : "Quarterfinal 1"}
                onOpenGame={onOpenGame}
                onSelectTeam={onSelectTeam}
              />
              <CupMatchCard
                game={bracket.eastQf[1]}
                roundLabel={tr ? "Çeyrek Final 2" : "Quarterfinal 2"}
                onOpenGame={onOpenGame}
                onSelectTeam={onSelectTeam}
              />
            </div>
          </div>

          {/* Column 2: East Semifinal with bracket connector */}
          <div className="flex items-center">
            <div className="flex h-36 w-5 shrink-0 flex-col justify-center" aria-hidden="true">
              <div className="h-full border-y border-r border-border" />
            </div>
            <div className="h-px w-3 shrink-0 bg-border" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="px-1 text-xs font-medium text-text-tertiary">
                {tr ? "Doğu · Yarı Final" : "East · Semifinal"}
              </p>
              <CupMatchCard
                game={bracket.eastSf}
                roundLabel={tr ? "Doğu Yarı Final" : "East Semifinal"}
                fallbackTeams={eastSfFallback}
                onOpenGame={onOpenGame}
                onSelectTeam={onSelectTeam}
              />
            </div>
            <div className="h-px w-4 shrink-0 bg-border" aria-hidden="true" />
          </div>

          {/* Column 3: NBA Cup Championship */}
          <div className="space-y-2 px-1">
            <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-text-primary">
              <Trophy size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>{tr ? "NBA Cup Finali" : "NBA Cup Final"}</span>
            </div>
            <CupMatchCard
              game={bracket.finalGame}
              roundLabel={tr ? "Şampiyonluk Maçı" : "Championship"}
              fallbackTeams={finalFallback}
              isFinal
              onOpenGame={onOpenGame}
              onSelectTeam={onSelectTeam}
            />
          </div>

          {/* Column 4: West Semifinal with bracket connector */}
          <div className="flex items-center">
            <div className="h-px w-4 shrink-0 bg-border" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="px-1 text-right text-xs font-medium text-text-tertiary">
                {tr ? "Batı · Yarı Final" : "West · Semifinal"}
              </p>
              <CupMatchCard
                game={bracket.westSf}
                roundLabel={tr ? "Batı Yarı Final" : "West Semifinal"}
                fallbackTeams={westSfFallback}
                onOpenGame={onOpenGame}
                onSelectTeam={onSelectTeam}
              />
            </div>
            <div className="h-px w-3 shrink-0 bg-border" aria-hidden="true" />
            <div className="flex h-36 w-5 shrink-0 flex-col justify-center" aria-hidden="true">
              <div className="h-full border-y border-l border-border" />
            </div>
          </div>

          {/* Column 5: West Quarterfinals */}
          <div className="space-y-3">
            <p className="px-1 text-right text-xs font-medium text-text-tertiary">
              {tr ? "Batı · Çeyrek Final" : "West · Quarterfinals"}
            </p>
            <div className="space-y-6">
              <CupMatchCard
                game={bracket.westQf[0]}
                roundLabel={tr ? "Çeyrek Final 1" : "Quarterfinal 1"}
                onOpenGame={onOpenGame}
                onSelectTeam={onSelectTeam}
              />
              <CupMatchCard
                game={bracket.westQf[1]}
                roundLabel={tr ? "Çeyrek Final 2" : "Quarterfinal 2"}
                onOpenGame={onOpenGame}
                onSelectTeam={onSelectTeam}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Mobile & Tablet Stacked Progression (< lg) */}
      <div className="space-y-6 lg:hidden">
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 px-1 text-xs font-semibold text-text-primary">
            <Trophy size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>{tr ? "NBA Cup Finali" : "NBA Cup Final"}</span>
          </div>
          <CupMatchCard
            game={bracket.finalGame}
            roundLabel={tr ? "Şampiyonluk Maçı" : "Championship"}
            fallbackTeams={finalFallback}
            isFinal
            onOpenGame={onOpenGame}
            onSelectTeam={onSelectTeam}
          />
        </section>

        <section className="space-y-2">
          <p className="px-1 text-xs font-medium text-text-tertiary">
            {tr ? "Yarı Finaller" : "Semifinals"}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CupMatchCard
              game={bracket.eastSf}
              roundLabel={tr ? "Doğu Yarı Final" : "East Semifinal"}
              fallbackTeams={eastSfFallback}
              onOpenGame={onOpenGame}
              onSelectTeam={onSelectTeam}
            />
            <CupMatchCard
              game={bracket.westSf}
              roundLabel={tr ? "Batı Yarı Final" : "West Semifinal"}
              fallbackTeams={westSfFallback}
              onOpenGame={onOpenGame}
              onSelectTeam={onSelectTeam}
            />
          </div>
        </section>

        <section className="space-y-2">
          <p className="px-1 text-xs font-medium text-text-tertiary">
            {tr ? "Çeyrek Finaller" : "Quarterfinals"}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CupMatchCard
              game={bracket.eastQf[0]}
              roundLabel={tr ? "Doğu ÇF 1" : "East QF 1"}
              onOpenGame={onOpenGame}
              onSelectTeam={onSelectTeam}
            />
            <CupMatchCard
              game={bracket.eastQf[1]}
              roundLabel={tr ? "Doğu ÇF 2" : "East QF 2"}
              onOpenGame={onOpenGame}
              onSelectTeam={onSelectTeam}
            />
            <CupMatchCard
              game={bracket.westQf[0]}
              roundLabel={tr ? "Batı ÇF 1" : "West QF 1"}
              onOpenGame={onOpenGame}
              onSelectTeam={onSelectTeam}
            />
            <CupMatchCard
              game={bracket.westQf[1]}
              roundLabel={tr ? "Batı ÇF 2" : "West QF 2"}
              onOpenGame={onOpenGame}
              onSelectTeam={onSelectTeam}
            />
          </div>
        </section>
      </div>
    </div>
  );
};

import { useEffect, useRef, useState, useMemo } from "react";
import { X, Clock } from "lucide-react";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { EmptyState, InlineError, Skeleton } from "../common";
import { loadPrivateApi } from "../../lib/dataCache";
import { CURRENT_SEASON } from "../../lib/constants";
import type { TeamInfo } from "./types";
import { useLanguage } from "../../context/useLanguage";

export interface PlayerMatchupData {
  player_id: number | string;
  player_name: string;
  position_group: string;
  predicted_pts: number;
  predicted_reb: number;
  predicted_ast: number;
  predicted_pra: number;
  raw_pts?: number;
  scale_factor?: number;
  status?: "ACTIVE" | "RESTRICTED" | "QUESTIONABLE" | "DOUBTFUL" | "OUT" | "DNP";
  predicted_min?: number;
}

interface PlayerMatchupModalProps {
  player: PlayerMatchupData | null;
  teamInfo: TeamInfo;
  opponentInfo: TeamInfo;
  gameDate?: string;
  season?: string;
  onClose: () => void;
}

interface GameRow {
  GAME_ID: string;
  GAME_DATE: string;
  MATCHUP?: string;
  HOME_TEAM_ABBREVIATION?: string | null;
  AWAY_TEAM_ABBREVIATION?: string | null;
  WL?: string;
  MIN?: number;
  PTS?: number;
  REB?: number;
  AST?: number;
  PRA?: number;
  FGM?: number;
  FGA?: number;
  FG_PCT?: number;
  FG3M?: number;
  PLUS_MINUS?: number;
  DID_NOT_PLAY?: boolean;
  SEASON_TYPE?: string;
}

interface SeasonAverages {
  PTS?: number;
  REB?: number;
  AST?: number;
  MIN?: number;
  FG_PCT?: number;
  GAMES_PLAYED?: number;
}

const EMPTY_GAMES: GameRow[] = [];
const DEFAULT_MODAL_ERROR = "__PLAYER_MODAL_LOAD_ERROR__";

export function PlayerMatchupModal({
  player,
  teamInfo,
  opponentInfo,
  gameDate,
  season = CURRENT_SEASON,
  onClose,
}: PlayerMatchupModalProps) {
  const { language, formatDate } = useLanguage();
  const tr = language === "tr";
  const [result, setResult] = useState<{
    key: string;
    games: GameRow[];
    seasonAverages: SeasonAverages | null;
    error: string | null;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestKey = player ? `${player.player_id}|${season}|${reloadKey}` : "";
  const loading = player != null && result?.key !== requestKey;
  const games = result?.key === requestKey ? result.games : EMPTY_GAMES;
  const seasonAverages = result?.key === requestKey ? result.seasonAverages : null;
  const rawError = result?.key === requestKey ? result.error : null;
  const error =
    rawError === DEFAULT_MODAL_ERROR
      ? tr
        ? "Oyuncu verisi yüklenemedi."
        : "Failed to load player data."
      : rawError;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isOpen = player != null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.setAttribute("closedby", "any");
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Fallback click-outside light-dismiss where `closedby="any"` is unsupported (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen || "closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, [isOpen]);

  // Fetch player game logs and season averages
  useEffect(() => {
    if (!player) return;

    let isMounted = true;
    const playerId = String(player.player_id);

    const fetchPlayerData = async () => {
      try {
        const payload = await loadPrivateApi<{
          player_id: string;
          games: Record<string, GameRow[]>;
          averages: Record<string, SeasonAverages>;
        }>(`/frontend-data-api/players/${encodeURIComponent(playerId)}`);

        if (!isMounted) return;

        // Recent form comes from the current season only; preseason games stay out, as in the model inputs
        const playedGames = (payload.games?.[season] ?? []).filter(
          (g) => !g.DID_NOT_PLAY && g.SEASON_TYPE !== "Pre Season"
        );
        playedGames.sort((a, b) => b.GAME_DATE.localeCompare(a.GAME_DATE));

        setResult({
          key: requestKey,
          games: playedGames,
          seasonAverages: payload.averages?.[season] ?? null,
          error: null,
        });
      } catch (err) {
        if (!isMounted) return;
        setResult({
          key: requestKey,
          games: [],
          seasonAverages: null,
          error: err instanceof Error && err.message ? err.message : DEFAULT_MODAL_ERROR,
        });
      }
    };

    fetchPlayerData();

    return () => {
      isMounted = false;
    };
  }, [player, season, requestKey]);

  // Filter strictly prior games before the target gameDate (pre-game boundary)
  const recentGames = useMemo(() => {
    if (!games || games.length === 0) return [];
    let filtered = games;
    if (gameDate) {
      filtered = filtered.filter((g) => g.GAME_DATE < gameDate);
    }
    return filtered.slice(0, 5);
  }, [games, gameDate]);

  // Compute last 5 averages
  const stats5 = useMemo(() => {
    if (recentGames.length === 0) return null;
    const count = recentGames.length;
    const pts = recentGames.reduce((acc, g) => acc + (g.PTS || 0), 0) / count;
    const reb = recentGames.reduce((acc, g) => acc + (g.REB || 0), 0) / count;
    const ast = recentGames.reduce((acc, g) => acc + (g.AST || 0), 0) / count;
    const min = recentGames.reduce((acc, g) => acc + (g.MIN || 0), 0) / count;
    const pra = pts + reb + ast;
    // Made over attempted across the games, the same rule as the season averages.
    const fgm = recentGames.reduce((acc, g) => acc + (g.FGM || 0), 0);
    const fga = recentGames.reduce((acc, g) => acc + (g.FGA || 0), 0);
    const fgPct = fga > 0 ? fgm / fga : 0;

    return { pts, reb, ast, min, pra, fgPct, count };
  }, [recentGames]);

  // Synthesize narrative scouting commentary
  const narrative = useMemo(() => {
    if (!player) return [];
    const parts: string[] = [];

    const ptsProj = player.predicted_pts;
    const ptsSeason = seasonAverages?.PTS || 0;

    if (stats5 && stats5.count >= 1) {
      const diffPct = ptsSeason > 0 ? ((ptsProj - ptsSeason) / ptsSeason) * 100 : 0;
      const formDiff = ((stats5.pts - ptsSeason) / Math.max(ptsSeason, 1)) * 100;

      let trendWord = tr ? "istikrarlı bir çizgide" : "at a consistent pace";
      if (formDiff > 10) trendWord = tr ? "belirgin bir yükseliş trendinde (sıcak form)" : "in an ascending hot-streak";
      else if (formDiff < -10) trendWord = tr ? "son dönemde hafif bir düşüş grafiğinde" : "in a slight recent cooldown";

      if (tr) {
        parts.push(
          `Son ${stats5.count} maçında ortalama ${stats5.pts.toFixed(1)} sayı, ${stats5.reb.toFixed(1)} ribaund ve ${stats5.ast.toFixed(1)} asist (` +
            `${stats5.min.toFixed(1)} dk, %${((stats5.fgPct || 0) * 100).toFixed(0)} FG) ile ${trendWord} oynuyor. Sezon ortalaması ise ${ptsSeason.toFixed(1)} PTS.`
        );
      } else {
        parts.push(
          `Averaging ${stats5.pts.toFixed(1)} PTS, ${stats5.reb.toFixed(1)} REB, and ${stats5.ast.toFixed(1)} AST (` +
            `${stats5.min.toFixed(1)} MIN, ${((stats5.fgPct || 0) * 100).toFixed(0)}% FG) over the last ${stats5.count} games, performing ${trendWord}. Season benchmark is ${ptsSeason.toFixed(1)} PTS.`
        );
      }

      const uncertain = player.status === "QUESTIONABLE" || player.status === "DOUBTFUL";
      const minProj = player.predicted_min;
      const vsSeason = Math.abs(diffPct) >= 5
        ? tr
          ? `, sezon ortalamasının %${Math.abs(diffPct).toFixed(0)} ${diffPct > 0 ? "üstünde" : "altında"}`
          : `, ${Math.abs(diffPct).toFixed(0)}% ${diffPct > 0 ? "above" : "below"} his season average`
        : tr
          ? ", sezon ortalamasına yakın"
          : ", close to his season average";
      parts.push(tr ? `Model bu maç için ${ptsProj.toFixed(1)} sayı öngörüyor${vsSeason}.` : `The model projects ${ptsProj.toFixed(1)} PTS${vsSeason}.`);
      // Minutes are the main driver of a player's line; for an uncertain player they are an expected value, so not shown
      if (!uncertain && minProj != null && minProj > 0) {
        const dMin = minProj - stats5.min;
        const minNote = Math.abs(dMin) >= 3
          ? tr
            ? `son ${stats5.count} maçtaki ${stats5.min.toFixed(1)} dakikadan ${dMin > 0 ? "fazla" : "az"}`
            : `${dMin > 0 ? "more" : "fewer"} than his ${stats5.min.toFixed(1)} over the last ${stats5.count}`
          : tr
            ? "son maçlarıyla aynı düzeyde"
            : "in line with his recent games";
        parts.push(tr ? `Beklenen süre ${minProj.toFixed(1)} dakika, ${minNote}.` : `Expected playing time is ${minProj.toFixed(1)} minutes, ${minNote}.`);
      }
    } else if (!seasonAverages) {
      parts.push(
        tr
          ? "Bu sezon için henüz oynanmış maç verisi yok; projeksiyon önceki sezonlardaki role ve güncel kadro bağlamına dayanır."
          : "No games recorded yet for this season; projections rely on historical role depth and roster environment."
      );
    } else {
      parts.push(
        tr
          ? `Sezon genelinde ${ptsSeason.toFixed(1)} sayı, ${seasonAverages?.REB?.toFixed(1) || 0} ribaund ve ${seasonAverages?.AST?.toFixed(1) || 0} asist ortalamasına sahip.`
          : `Holding season-long averages of ${ptsSeason.toFixed(1)} PTS, ${seasonAverages?.REB?.toFixed(1) || 0} REB, and ${seasonAverages?.AST?.toFixed(1) || 0} AST.`
      );
    }

    if (player.status === "QUESTIONABLE" || player.status === "DOUBTFUL") {
      parts.push(
        tr
          ? `Resmi raporda ${player.status === "DOUBTFUL" ? "şüpheli" : "belirsiz"}; değerler oynarsa beklenen çizgidir. Oynamazsa payı takım arkadaşlarına dağıtılmıştır.`
          : `Listed ${player.status === "DOUBTFUL" ? "doubtful" : "questionable"}; the line assumes he plays. His share is spread to teammates in case he sits.`
      );
    }

    if (player.scale_factor && player.raw_pts && player.scale_factor < 0.97) {
      parts.push(
        tr
          ? `Oyuncu modelinin ham tahmini ${player.raw_pts.toFixed(1)} sayıydı; oyuncuların toplamı takımın beklenen skoruna uysun diye ${player.predicted_pts.toFixed(1)} sayıya indirildi.`
          : `The player model alone said ${player.raw_pts.toFixed(1)} PTS; it was lowered to ${player.predicted_pts.toFixed(1)} so the roster adds up to the projected team score.`
      );
    }

    return parts;
  }, [player, stats5, seasonAverages, tr]);

  if (!player) return null;

  const statusText =
    player.status === "OUT"
      ? { text: "OUT", cls: "text-status-error-text" }
      : player.status === "RESTRICTED"
        ? { text: tr ? "Kısıtlı" : "Restricted", cls: "text-status-warning-text" }
        : player.status === "DOUBTFUL"
          ? { text: tr ? "Şüpheli" : "Doubtful", cls: "text-status-warning-text" }
          : player.status === "QUESTIONABLE"
            ? { text: tr ? "Belirsiz" : "Questionable", cls: "text-status-warning-text" }
            : null;

  const projection = [
    { unit: "PTS", val: player.predicted_pts, strong: true },
    { unit: "REB", val: player.predicted_reb, strong: false },
    { unit: "AST", val: player.predicted_ast, strong: false },
    { unit: "PRA", val: player.predicted_pra, strong: true },
  ];

  const compareRows = stats5
    ? [
        { metric: "PTS", season: seasonAverages?.PTS, l5: stats5.pts, model: player.predicted_pts },
        { metric: "REB", season: seasonAverages?.REB, l5: stats5.reb, model: player.predicted_reb },
        { metric: "AST", season: seasonAverages?.AST, l5: stats5.ast, model: player.predicted_ast },
        {
          metric: "PRA",
          season: (seasonAverages?.PTS || 0) + (seasonAverages?.REB || 0) + (seasonAverages?.AST || 0),
          l5: stats5.pra,
          model: player.predicted_pra,
        },
      ]
    : [];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="player-matchup-title"
      onClose={onClose}
      className="m-auto w-11/12 max-w-2xl overflow-y-auto rounded-md border border-border bg-background-primary p-0 text-text-primary shadow-md"
    >
      <div className="sticky top-0 z-sticky flex items-start justify-between gap-4 border-b border-border-light bg-background-primary px-5 py-5 sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <PlayerPhoto
            playerId={player.player_id}
            name={player.player_name}
            size={64}
            className="shrink-0 rounded-full border border-border"
          />
          <div className="min-w-0">
            <h2 id="player-matchup-title" className="truncate text-xl font-semibold leading-tight text-text-primary">
              {player.player_name}
            </h2>
            <p className="mt-1 text-xs text-text-secondary">
              {[player.position_group, `${teamInfo.abbr} vs ${opponentInfo.abbr}`].filter(Boolean).join(" · ")}
              {statusText && <span className={`font-medium ${statusText.cls}`}> · {statusText.text}</span>}
            </p>
          </div>
        </div>

        <button
          type="button"
          autoFocus
          onClick={() => dialogRef.current?.close()}
          aria-label={tr ? "Kapat" : "Close"}
          title={tr ? "Kapat (Esc)" : "Close (Esc)"}
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded border border-border text-text-secondary hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
        >
          <X size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-8 p-5 sm:p-6">
        <section aria-label={tr ? "Model projeksiyonu" : "Model projection"}>
          <h3 className="text-xs font-medium text-text-muted">{tr ? "Model projeksiyonu" : "Model projection"}</h3>
          <dl className="mt-2 grid grid-cols-4 divide-x divide-border-light">
            {projection.map((s) => (
              <div key={s.unit} className="px-3 first:pl-0">
                <dd
                  className={`text-2xl font-semibold tabular-nums sm:text-3xl ${
                    s.strong ? "text-text-primary" : "text-text-secondary"
                  }`}
                >
                  {s.val?.toFixed(1)}
                </dd>
                <dt className="mt-0.5 text-xs text-text-muted">{s.unit}</dt>
              </div>
            ))}
          </dl>
        </section>

        <section aria-label={tr ? "Maç ve form analizi" : "Matchup and form analysis"}>
          <h3 className="text-sm font-semibold text-text-primary">{tr ? "Özet" : "Summary"}</h3>
          {loading ? (
            <div className="mt-2 space-y-2" aria-busy="true">
              <Skeleton variant="text" />
              <Skeleton variant="text" />
              <Skeleton variant="text" className="w-2/3" />
            </div>
          ) : (
            <div className="mt-2 space-y-2 text-sm leading-relaxed text-text-secondary">
              {narrative.map((paragraph, i) => (
                <p key={i} className="m-0">
                  {paragraph}
                </p>
              ))}
            </div>
          )}
        </section>

        <section aria-label={tr ? "İstatistiksel karşılaştırma" : "Statistical comparison"}>
          <h3 className="text-sm font-semibold text-text-primary">{tr ? "Model, form ve sezon" : "Model, form and season"}</h3>
          {loading ? (
            <Skeleton className="mt-2 h-32 w-full" />
          ) : stats5 ? (
            <div className="mt-2 overflow-x-auto rounded border border-border">
              <table className="w-full text-xs">
                <thead className="whitespace-nowrap border-b border-border bg-background-tertiary text-text-secondary">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left font-medium">
                      <span className="sr-only">{tr ? "Metrik" : "Metric"}</span>
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">{tr ? "Sezon" : "Season"}</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      {tr ? `Son ${stats5.count}` : `Last ${stats5.count}`}
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium text-text-primary">Model</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">{tr ? "Fark" : "Diff"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-light tabular-nums">
                  {compareRows.map((row) => {
                    const base = row.season ?? row.l5;
                    const diff = base ? row.model - base : 0;
                    const tone =
                      diff > 0.5 ? "text-status-success-text" : diff < -0.5 ? "text-status-error-text" : "text-text-muted";
                    return (
                      <tr key={row.metric}>
                        <th scope="row" className="px-3 py-2.5 text-left font-medium text-text-primary">
                          {row.metric}
                        </th>
                        <td className="px-3 py-2.5 text-right text-text-secondary">
                          {row.season != null ? row.season.toFixed(1) : "–"}
                        </td>
                        <td className="px-3 py-2.5 text-right text-text-secondary">{row.l5.toFixed(1)}</td>
                        <td className="px-3 py-2.5 text-right text-sm font-semibold text-text-primary">
                          {row.model.toFixed(1)}
                        </td>
                        <td className={`px-3 py-2.5 text-right font-medium ${tone}`}>
                          {diff > 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>

        <section aria-label={tr ? "Son maçlar" : "Recent games"}>
          <h3 className="text-sm font-semibold text-text-primary">
            {tr ? "Son maçlar" : "Recent games"}
            {!loading && !error ? ` (${recentGames.length})` : ""}
          </h3>
          {loading ? (
            <div className="mt-2 space-y-2" aria-busy="true">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : error ? (
            <div className="mt-2">
              <InlineError
                title={tr ? "Oyuncu verisi yüklenemedi" : "Failed to load player data"}
                message={error}
                onRetry={() => setReloadKey((k) => k + 1)}
              />
            </div>
          ) : recentGames.length === 0 ? (
            <div className="mt-2">
              <EmptyState
                title={tr ? "Maç kaydı yok" : "No games recorded"}
                description={
                  tr ? "Bu sezon için oynanmış maç kaydı bulunamadı." : "No played game records found for this season."
                }
                icon={<Clock size={32} strokeWidth={1.5} />}
                className="p-6 sm:p-6"
              />
            </div>
          ) : (
            <div className="mt-2 overflow-x-auto rounded border border-border">
              <table className="w-full min-w-max text-xs">
                <thead className="whitespace-nowrap border-b border-border bg-background-tertiary text-text-secondary">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left font-medium">{tr ? "Maç" : "Game"}</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">{tr ? "Dk" : "Min"}</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium text-text-primary">PTS</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">REB</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">AST</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">FG%</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">+/-</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-light tabular-nums">
                  {recentGames.map((g) => {
                    const away = Boolean(g.MATCHUP?.includes("@"));
                    const oppAbbr =
                      (away ? g.HOME_TEAM_ABBREVIATION : g.AWAY_TEAM_ABBREVIATION) ||
                      g.MATCHUP?.split(/\s+(?:@|vs\.?)\s+/i)[1]?.trim() ||
                      null;
                    return (
                    <tr key={g.GAME_ID ?? g.GAME_DATE}>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {oppAbbr ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-text-primary">
                            <TeamLogo abbr={oppAbbr} name="" size={18} />
                            <span>{away ? `@ ${oppAbbr}` : oppAbbr}</span>
                          </span>
                        ) : (
                          <span className="font-medium text-text-primary">{g.MATCHUP || "–"}</span>
                        )}
                        <span className="block text-text-muted">
                          {formatDate(g.GAME_DATE)}
                          {g.WL && (
                            <span
                              className={`font-medium ${g.WL === "W" ? "text-status-success-text" : "text-status-error-text"}`}
                            >
                              {" "}
                              · {g.WL}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-right text-text-secondary">{g.MIN ?? "–"}</td>
                      <td className="px-2 py-2.5 text-right font-semibold text-text-primary">{g.PTS ?? "–"}</td>
                      <td className="px-2 py-2.5 text-right text-text-secondary">{g.REB ?? "–"}</td>
                      <td className="px-2 py-2.5 text-right text-text-secondary">{g.AST ?? "–"}</td>
                      <td className="px-2 py-2.5 text-right text-text-secondary">
                        {g.FG_PCT != null ? `${(g.FG_PCT * 100).toFixed(0)}%` : "–"}
                      </td>
                      <td className="px-3 py-2.5 text-right text-text-secondary">
                        {g.PLUS_MINUS != null ? (g.PLUS_MINUS > 0 ? `+${g.PLUS_MINUS}` : g.PLUS_MINUS) : "–"}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </dialog>
  );
}

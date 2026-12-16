import { useEffect, useState } from "react";
import { Card, EmptyState, InlineError, SegmentedControl, Skeleton } from "../common";
import { normalizeGameFullPrediction, predictGameFull, type NormalizedPrediction } from "../../api/predictions";
import { NBA_TEAMS } from "../../lib/nbaTeams";
import { CURRENT_SEASON } from "../../lib/constants";
import { useLanguage } from "../../context/useLanguage";
import { MatchupTacticalHub } from "./MatchupTacticalHub";
import { ModelExplanationSection } from "./ModelExplanationSection";
import { PlayerSpotlight } from "./PlayerSpotlight";
import { InjuryReportPanel } from "./InjuryReportPanel";
import { InjuryReportStamp } from "./InjuryReportStamp";
import { confidenceLabel } from "./confidence";

type Section = "overview" | "explanation" | "players";

const teamInfo = (abbr: string) =>
  NBA_TEAMS.find((t) => t.abbr === abbr) || { abbr, name: abbr, color: NBA_TEAMS[0]?.color || "" };

/**
 * "Prediction" tab of an upcoming game's detail page: the model's call for this matchup (overview,
 * rationale, player projections), loaded once when the tab opens.
 */
export function GamePredictionPanel({ home, away, date }: { home: string; away: string; date: string }) {
  const { t, language } = useLanguage();
  const tr = language === "tr";
  const [section, setSection] = useState<Section>("overview");
  const [reloadKey, setReloadKey] = useState(0);
  const key = `${home}|${away}|${date}|${reloadKey}`;
  const [state, setState] = useState<{ key: string; result: NormalizedPrediction | null; error: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    predictGameFull({ home_team_id: home, away_team_id: away, prediction_date: date }).then(
      (data) => !cancelled && setState({ key, result: normalizeGameFullPrediction(data, home, away, date), error: null }),
      (err) => !cancelled && setState({ key, result: null, error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, home, away, date]);

  const current = state?.key === key ? state : null;
  if (!current) {
    return (
      <Card padding="none">
        <div className="space-y-4 p-5" aria-busy="true">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </Card>
    );
  }
  if (current.error || !current.result) {
    return (
      <InlineError
        title={tr ? "Tahmin yüklenemedi" : "Prediction failed to load"}
        message={current.error ?? ""}
        onRetry={() => setReloadKey((k) => k + 1)}
      />
    );
  }

  const result = current.result;
  const homeInfo = teamInfo(home);
  const awayInfo = teamInfo(away);
  const winnerAbbr = result.win_probability?.predicted_winner || result.predicted_winner;
  const winnerInfo = winnerAbbr ? teamInfo(winnerAbbr) : null;
  const predMargin = result.score_prediction?.predicted_margin;
  const scoreLeader = predMargin == null ? null : predMargin >= 0 ? homeInfo.abbr : awayInfo.abbr;
  const modelsSplit = Boolean(winnerAbbr && scoreLeader && scoreLeader !== winnerAbbr);

  return (
    <Card padding="none">
      <WinSplit result={result} homeInfo={homeInfo} awayInfo={awayInfo} />
      {modelsSplit && winnerAbbr && scoreLeader && predMargin != null && (
        <div className="border-b border-border-light px-4 py-3 sm:px-5">
          <div className="flex items-start gap-2.5 border-l-2 border-status-info pl-3">
            <div className="space-y-0.5">
              <p className="m-0 text-sm font-medium text-text-primary">{tr ? "Başabaş maç" : "Toss-up game"}</p>
              <p className="m-0 text-xs leading-relaxed text-text-secondary">
                {tr
                  ? `Kazanma modeli ${winnerAbbr} tarafını, skor modeli ise ${scoreLeader} tarafını ${Math.abs(predMargin).toFixed(1)} sayı önde görüyor. Kazanan tahmini kazanma modelinden gelir.`
                  : `The win model favors ${winnerAbbr}, while the score model has ${scoreLeader} ahead by ${Math.abs(predMargin).toFixed(1)} points. The pick comes from the win model.`}
              </p>
            </div>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light px-4 py-3 sm:px-5">
        <SegmentedControl
          ariaLabel={tr ? "Tahmin bölümleri" : "Prediction sections"}
          value={section}
          onChange={setSection}
          items={[
            { id: "overview", label: tr ? "Genel bakış" : "Overview" },
            { id: "explanation", label: tr ? "Gerekçe" : "Rationale" },
            { id: "players", label: tr ? "Oyuncular" : "Players" },
          ]}
        />
        <InjuryReportStamp published={result.injury_report?.published_et} mode="used" />
      </div>
      <div className="space-y-5 p-4 sm:p-5 lg:p-6">
        {section === "overview" && (
          <>
            {result.win_probability && !result.win_probability.error && winnerInfo && (
              <MatchupTacticalHub result={result} homeInfo={homeInfo} awayInfo={awayInfo} winnerInfo={winnerInfo} />
            )}
            <p className="border-t border-border-light pt-3 text-xs leading-relaxed text-text-tertiary">{t.predictions.disclaimerText}</p>
          </>
        )}
        {section === "explanation" && <ModelExplanationSection result={result} homeInfo={homeInfo} awayInfo={awayInfo} />}
        {section === "players" &&
          (result.player_predictions && !result.player_predictions.error ? (
            <div className="space-y-5">
              <InjuryReportPanel report={result.injury_report} homeInfo={homeInfo} awayInfo={awayInfo} />
              <PlayerSpotlight players={result.player_predictions} homeInfo={homeInfo} awayInfo={awayInfo} gameDate={date} season={CURRENT_SEASON} />
            </div>
          ) : (
            <EmptyState
              compact
              title={tr ? "Oyuncu projeksiyonu yok" : "No player projections"}
              description={tr ? "Bu tahmin için oyuncu projeksiyonları oluşturulamadı." : "Player projections could not be generated for this prediction."}
            />
          ))}
      </div>
    </Card>
  );
}

type Info = ReturnType<typeof teamInfo>;

/** Both teams' win chances with a split bar, then the expected score, margin and pace. */
function WinSplit({ result, homeInfo, awayInfo }: { result: NormalizedPrediction; homeInfo: Info; awayInfo: Info }) {
  const { t, language } = useLanguage();
  const tr = language === "tr";
  const win = result.win_probability;
  if (!win || win.error || win.home_win_probability == null) return null;
  const homeProb = win.home_win_probability;
  const awayProb = win.away_win_probability ?? 1 - homeProb;
  const pct = (p: number) => (tr ? `%${(p * 100).toFixed(1)}` : `${(p * 100).toFixed(1)}%`);
  const score = result.score_prediction;
  const pts = (v?: number) => (v == null ? "-" : v.toFixed(0));
  const margin = score?.predicted_margin;
  const marginTeam = (margin ?? 0) >= 0 ? homeInfo.abbr : awayInfo.abbr;
  const homeFav = homeProb >= awayProb;
  const confidence = confidenceLabel(win.confidence_bucket, tr);

  const side = (info: Info, p: number, fav: boolean, alignEnd: boolean) => (
    <div className={alignEnd ? "text-right" : ""}>
      <p className="text-xs text-text-tertiary">{info.abbr}</p>
      <p className={`text-3xl font-semibold tabular-nums ${fav ? "text-text-primary" : "text-text-tertiary"}`}>{pct(p)}</p>
    </div>
  );

  return (
    <div className="space-y-3 border-b border-border-light px-4 py-4 sm:px-5">
      <div className="flex items-end justify-between gap-4">
        {side(awayInfo, awayProb, !homeFav, false)}
        <div className="pb-1 text-center">
          <p className="text-xs text-text-tertiary">{tr ? "Kazanma olasılığı" : "Win probability"}</p>
          <p className="mt-0.5 text-xs tabular-nums text-text-muted">
            {confidence}
            {win.model_version ? ` · Model ${win.model_version}` : ""}
          </p>
        </div>
        {side(homeInfo, homeProb, homeFav, true)}
      </div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-background-tertiary" aria-hidden>
        <div style={{ width: `${awayProb * 100}%`, backgroundColor: awayInfo.color }} className="h-full" />
        <div style={{ width: `${homeProb * 100}%`, backgroundColor: homeInfo.color }} className="h-full" />
      </div>
      {score && score.predicted_home_score != null && (
        <p className="text-center text-sm tabular-nums text-text-secondary">
          {t.predictions.expectedScore}:{" "}
          <span className="font-semibold text-text-primary">
            {awayInfo.abbr} {pts(score.predicted_away_score)} - {pts(score.predicted_home_score)} {homeInfo.abbr}
          </span>
          {margin != null && ` · ${marginTeam} +${Math.abs(margin).toFixed(1)}`}
          {score.predicted_pace != null && ` · ${t.predictions.expectedPace} ${score.predicted_pace.toFixed(1)}`}
        </p>
      )}
    </div>
  );
}

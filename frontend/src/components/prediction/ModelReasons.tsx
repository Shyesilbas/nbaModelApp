import { useState } from "react";
import TeamLogo from "../TeamLogo";
import { Button } from "../common";
import { useLanguage } from "../../context/useLanguage";
import type { NormalizedPrediction } from "../../types/prediction";
import { formatFeatureInsight, mergeStrength, withStrengthContext } from "./featureLabels";
import { confidenceLabel } from "./confidence";
import { ModelExplanationSection } from "./ModelExplanationSection";
import type { TeamInfo } from "./types";

const SHOWN = 4;

const strength = (share: number, tr: boolean) =>
  share >= 0.3 ? (tr ? "çok etkili" : "major") : share >= 0.12 ? (tr ? "etkili" : "moderate") : tr ? "az etkili" : "minor";

/** Why the win model leans its way: its strongest reasons in plain words, the numbers behind a button. */
export function ModelReasons({ result, homeInfo, awayInfo }: { result: NormalizedPrediction; homeInfo: TeamInfo; awayInfo: TeamInfo }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [technical, setTechnical] = useState(false);
  const win = result.win_probability;
  const winner = win?.predicted_winner || result.predicted_winner;
  const favorite = winner === homeInfo.abbr || winner === homeInfo.name ? homeInfo : awayInfo;
  const explained = result.explanation?.win_probability;
  const context = withStrengthContext(explained?.context, explained?.features);

  const impacts = mergeStrength(explained?.features ?? [])
    // A back-to-back flag of 0 means nobody is tired; its baseline contribution is not a reason.
    .filter((f) => Math.abs(f.contribution) > 0.0001 && !(/(^|_)IS_B2B$/.test(f.feature_name) && f.value === 0))
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  const total = impacts.reduce((sum, f) => sum + Math.abs(f.contribution), 0) || 1;

  const score = result.score_prediction;
  const margin = score?.predicted_margin;
  const scoreLeader = margin == null ? null : margin >= 0 ? homeInfo : awayInfo;
  const facts: [string, string | undefined][] = [
    [tr ? "Güven" : "Confidence", confidenceLabel(win?.confidence_bucket, tr)],
    [tr ? "Beklenen fark" : "Expected margin", scoreLeader && margin != null ? `${scoreLeader.abbr} +${Math.abs(margin).toFixed(1)}` : undefined],
    [tr ? "Beklenen tempo" : "Expected pace", score?.predicted_pace?.toFixed(1)],
    [`${awayInfo.abbr} ${tr ? "hücum" : "offense"}`, score?.predicted_away_off_rtg?.toFixed(1)],
    [`${homeInfo.abbr} ${tr ? "hücum" : "offense"}`, score?.predicted_home_off_rtg?.toFixed(1)],
    [tr ? "Sürüm" : "Version", win?.model_version],
  ];

  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-text-primary">
        {tr ? `Model neden ${favorite.name} diyor?` : `Why does the model pick the ${favorite.name}?`}
      </h2>
      {scoreLeader && scoreLeader.abbr !== favorite.abbr && margin != null && (
        <p className="text-sm text-text-secondary">
          {tr
            ? `Başabaş bir maç: skor modeli ${scoreLeader.name} takımını ${Math.abs(margin).toFixed(1)} sayı önde görüyor. Kazanan tahmini kazanma modelinden gelir.`
            : `A toss-up: the score model has the ${scoreLeader.name} ahead by ${Math.abs(margin).toFixed(1)}. The pick comes from the win model.`}
        </p>
      )}
      {impacts.length === 0 ? (
        <p className="py-2 text-sm text-text-secondary">
          {tr ? "Bu maç için sebepler hesaplanmadı." : "No reasons were computed for this game."}
        </p>
      ) : (
        <ul className="divide-y divide-border-light">
          {impacts.slice(0, SHOWN).map((f) => {
            const info = formatFeatureInsight(f.feature_name, f.value, f.influence ?? "NEUTRAL", homeInfo, awayInfo, context, language);
            const team = info.neutralBadge ? null : f.influence === "FAVORS_HOME" ? homeInfo : f.influence === "FAVORS_AWAY" ? awayInfo : null;
            return (
              <li key={f.feature_name} className="flex items-center gap-3 py-3">
                <span className="w-7 shrink-0">{team && <TeamLogo abbr={team.abbr} name={team.name} size={28} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-text-primary">{info.title}</span>
                  <span className="block text-xs text-text-secondary">{info.insight}</span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-text-secondary">{strength(Math.abs(f.contribution) / total, tr)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <Button variant="ghost" size="md" aria-expanded={technical} onClick={() => setTechnical((v) => !v)} className="-ml-3.5">
        {technical ? (tr ? "Teknik ayrıntıları gizle" : "Hide technical details") : tr ? "Teknik ayrıntılar" : "Technical details"}
      </Button>
      {technical && (
        <div className="space-y-6 pt-2">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            {facts.map(
              ([label, value]) =>
                value && (
                  <div key={label}>
                    <dt className="text-xs text-text-secondary">{label}</dt>
                    <dd className="text-sm font-semibold tabular-nums text-text-primary">{value}</dd>
                  </div>
                ),
            )}
          </dl>
          <ModelExplanationSection result={result} homeInfo={homeInfo} awayInfo={awayInfo} />
        </div>
      )}
    </section>
  );
}

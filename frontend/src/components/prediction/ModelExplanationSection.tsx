import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import TeamLogo from "../TeamLogo";
import { Tabs } from "../common";
import type { TeamInfo } from "./types";
import { formatFeatureInsight, mergeStrength, withStrengthContext, type ExplanationContext } from "./featureLabels";
import { useLanguage } from "../../context/useLanguage";
import type { FeatureImpact, PredictionExplanation } from "../../types/prediction";

// Tek bir sebep: lehine olan takım solda, açıklama ortada, etki payı sağda
function ReasonRow({
  feature,
  rank,
  totalImpact,
  homeInfo,
  awayInfo,
  showTech,
  ctx,
}: {
  feature: FeatureImpact;
  rank: number;
  totalImpact: number;
  homeInfo: TeamInfo;
  awayInfo: TeamInfo;
  showTech: boolean;
  ctx?: ExplanationContext;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const formatted = formatFeatureInsight(
    feature.feature_name,
    feature.value,
    feature.influence ?? "NEUTRAL",
    homeInfo,
    awayInfo,
    ctx,
    language,
    feature.source
  );
  const influence = formatted.neutralBadge ? "NEUTRAL" : feature.influence;
  const team = influence === "FAVORS_HOME" ? homeInfo : influence === "FAVORS_AWAY" ? awayInfo : null;
  const share = Math.round((Math.abs(feature.contribution) / totalImpact) * 100);

  return (
    <li className="grid grid-cols-[auto_1fr_auto] items-start gap-x-4 gap-y-1 py-4">
      <span className="w-5 pt-0.5 text-right text-xs font-semibold tabular-nums text-text-muted">{rank}</span>

      <div className="min-w-0">
        <h4 className="text-sm font-semibold text-text-primary">{formatted.title}</h4>
        <p className="mt-1 text-sm leading-relaxed text-text-secondary">{formatted.insight}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-xs text-text-muted">
          <span>{formatted.category}</span>
          {formatted.simpleValue && <span className="tabular-nums text-text-secondary">{formatted.simpleValue}</span>}
        </p>
        {showTech && (
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-l-2 border-border-light pl-2.5 text-xs tabular-nums text-text-secondary">
            <span>{tr ? "Değişken" : "Feature"}: <strong>{feature.feature_name}</strong></span>
            <span>{tr ? "Ham değer" : "Raw value"}: <strong>{feature.value}</strong></span>
            <span>
              {feature.source
                ? (tr ? "Katkı (sayı)" : "Contribution (pts)")
                : (tr ? "Katkı (log-odds)" : "Contribution (log-odds)")}:{" "}
              <strong className={feature.contribution >= 0 ? "text-status-success-text" : "text-status-error-text"}>
                {feature.contribution >= 0 ? "+" : ""}
                {feature.contribution.toFixed(feature.source ? 2 : 4)}
              </strong>
            </span>
          </p>
        )}
      </div>

      <div className="flex w-24 shrink-0 flex-col items-end gap-1.5 text-right">
        {team ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-text-primary">
            <TeamLogo abbr={team.abbr} name={team.name} size={20} />
            {team.abbr}
          </span>
        ) : (
          <span className="text-xs text-text-muted">{tr ? "Nötr" : "Neutral"}</span>
        )}
        <div className="h-1 w-full overflow-hidden rounded-full bg-background-tertiary" aria-hidden="true">
          <div className="h-full rounded-full bg-accent-blue" style={{ width: `${share}%` }} />
        </div>
        <span className="text-xs tabular-nums text-text-muted">
          {tr ? "Etki" : "Impact"} %{share}
        </span>
      </div>
    </li>
  );
}

type PredictionResult = {
  explanation?: PredictionExplanation | null;
  score_prediction?: {
    predicted_pace?: number | null;
    predicted_home_off_rtg?: number | null;
    predicted_away_off_rtg?: number | null;
  };
  win_probability?: {
    predicted_winner?: string;
    home_win_probability?: number;
    away_win_probability?: number;
  };
};

export function ModelExplanationSection({
  result,
  homeInfo,
  awayInfo,
}: {
  result: PredictionResult | null | undefined;
  homeInfo: TeamInfo;
  awayInfo: TeamInfo;
}) {
  const { language } = useLanguage();
  const [activeTab, setActiveTab] = useState<"win" | "score">("win");
  const [showTechDetails, setShowTechDetails] = useState(false);

  const explanation = result?.explanation;

  // Yorgunluk bayragi 0 ise kimse yorgun degil; baseline kaymasindan gelen katki sebep olarak gosterilmez
  const isInactiveRestFlag = (f: FeatureImpact) =>
    (f.feature_name === "IS_B2B" || f.feature_name === "OPP_IS_B2B") && f.value === 0;

  // Kazanma olasiligi modelinin one cikan en onemli 5 sebebi; birbirine cok bagli guc olculeri tek sebep olur
  const winFeatures = useMemo(() => mergeStrength(explanation?.win_probability?.features ?? []), [explanation]);
  const winTop5 = useMemo(() => {
    return [...winFeatures]
      .filter((f) => Math.abs(f.contribution) > 0.0001 && !isInactiveRestFlag(f))
      .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
      .slice(0, 5);
  }, [winFeatures]);

  // Skor modelinin one cikan en onemli 5 sebebi. Alt modellerin katkilari farkli birimlerde (skor farki sayi,
  // hucum 100 pozisyon basina sayi, tempo pozisyon); hepsi tahmini sayiya cevrilir ki karsilastirilabilsin.
  const scorePred = result?.score_prediction;
  const scoreTop5 = useMemo(() => {
    const score = explanation?.score_prediction;
    if (!score) return [];
    const pace = scorePred?.predicted_pace ?? 100;
    const rtgSum = (scorePred?.predicted_home_off_rtg ?? 112) + (scorePred?.predicted_away_off_rtg ?? 112);
    const tag = (list: FeatureImpact[] | undefined, source: FeatureImpact["source"], toPoints: number) =>
      (list ?? []).map((f) => ({ ...f, source, contribution: f.contribution * toPoints }));
    const combined: FeatureImpact[] = [
      ...tag(mergeStrength(score.margin_features ?? []), "margin", 1),
      ...tag(score.pace_features, "pace", rtgSum / 100),
      ...tag(score.home_rtg_features, "home_rtg", pace / 100),
      ...tag(score.away_rtg_features, "away_rtg", pace / 100),
    ];
    return [...combined]
      .filter((f) => Math.abs(f.contribution) > 0.0001 && !isInactiveRestFlag(f))
      .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
      .slice(0, 5);
  }, [explanation, scorePred]);

  const winContext = useMemo<ExplanationContext | undefined>(
    () => withStrengthContext(explanation?.win_probability?.context, explanation?.win_probability?.features),
    [explanation]
  );
  const activeFeatures = activeTab === "win" ? winTop5 : scoreTop5;

  const totalImpact = useMemo(() => {
    return activeFeatures.reduce((sum, f) => sum + Math.abs(f.contribution), 0) || 1;
  }, [activeFeatures]);



  if (!explanation || (!winTop5.length && !scoreTop5.length)) {
    return (
      <div className="rounded border border-border-light bg-background-primary shadow-sm p-6 text-center">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded border border-border bg-background-secondary text-text-secondary mb-3">
          <Info size={18} />
        </div>
        <h3 className="text-sm font-semibold text-text-primary">
          {language === "tr" ? "Model açıklaması bulunamadı" : "Model explanation not available"}
        </h3>
        <p className="mt-1 text-xs text-text-secondary leading-relaxed">
          {language === "tr"
            ? "Bu maç için etken analizi verisi üretilmedi. Ana tahmin sonuçları geçerlidir."
            : "Feature explanation factors are not generated for this match. Primary prediction results remain valid."}
        </p>
      </div>
    );
  }

  // Ozet metni olustur
  const winnerName = result?.win_probability?.predicted_winner;
  const isHomeWinner = winnerName === homeInfo.name || winnerName === homeInfo.abbr;
  const favoredTeam = isHomeWinner ? homeInfo : awayInfo;

  const top1Insight = activeFeatures[0]
    ? formatFeatureInsight(
      activeFeatures[0].feature_name,
      activeFeatures[0].value,
      activeFeatures[0].influence ?? "NEUTRAL",
      homeInfo,
      awayInfo,
      winContext,
      language,
      activeFeatures[0].source
    )
    : null;

  const top2Insight = activeFeatures[1]
    ? formatFeatureInsight(
      activeFeatures[1].feature_name,
      activeFeatures[1].value,
      activeFeatures[1].influence ?? "NEUTRAL",
      homeInfo,
      awayInfo,
      winContext,
      language,
      activeFeatures[1].source
    )
    : null;

  const tr = language === "tr";

  return (
    <section className="space-y-5">
      {top1Insight && top2Insight && (
        <div className="flex items-start gap-4">
          {activeTab === "win" && (
            <TeamLogo abbr={favoredTeam.abbr} name={favoredTeam.name} size={44} />
          )}
          <div className="min-w-0">
            <p className="text-xs text-text-muted">
              {activeTab === "win"
                ? (tr ? "Modelin özeti" : "Model summary")
                : (tr ? "Skor ve tempo özeti" : "Score and pace summary")}
            </p>
            <p className="mt-0.5 text-base leading-relaxed text-text-primary">
              {activeTab === "win" ? (
                tr ? (
                  <>
                    Model <strong>{favoredTeam.name}</strong> tarafını tutuyor; en belirleyici nedenler{" "}
                    <strong>{top1Insight.title}</strong> ve <strong>{top2Insight.title}</strong>.
                  </>
                ) : (
                  <>
                    The model leans <strong>{favoredTeam.name}</strong>, mainly because of{" "}
                    <strong>{top1Insight.title}</strong> and <strong>{top2Insight.title}</strong>.
                  </>
                )
              ) : tr ? (
                <>
                  Skor ve tempo tahmininde en belirleyici etkenler{" "}
                  <strong>{top1Insight.title}</strong> ve <strong>{top2Insight.title}</strong>.
                </>
              ) : (
                <>
                  The top drivers of the score and pace projection are{" "}
                  <strong>{top1Insight.title}</strong> and <strong>{top2Insight.title}</strong>.
                </>
              )}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border-light">
        <Tabs
          ariaLabel={tr ? "Sebep kategorileri" : "Driver categories"}
          activeKey={activeTab}
          onChange={setActiveTab}
          bordered={false}
          items={[
            { id: "win" as const, label: tr ? "Kazanma tercihi" : "Win probability" },
            ...(scoreTop5.length > 0 ? [{ id: "score" as const, label: tr ? "Skor ve tempo" : "Score and pace" }] : []),
          ]}
        />
        <button
          type="button"
          onClick={() => setShowTechDetails((prev) => !prev)}
          aria-pressed={showTechDetails}
          className="pb-2 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary cursor-pointer"
        >
          {showTechDetails
            ? (tr ? "Teknik verileri gizle" : "Hide technical details")
            : (tr ? "Teknik verileri göster" : "Show technical details")}
        </button>
      </div>

      <ol className="divide-y divide-border-light">
        {activeFeatures.map((feature, index) => (
          <ReasonRow
            key={`${feature.feature_name}-${index}`}
            feature={feature}
            rank={index + 1}
            totalImpact={totalImpact}
            homeInfo={homeInfo}
            awayInfo={awayInfo}
            showTech={showTechDetails}
            ctx={winContext}
          />
        ))}
      </ol>
    </section>
  );
}

import { useMemo } from "react";
import { Card } from "../common";
import { useLanguage } from "../../context/useLanguage";
import type { MarginTracking } from "./MarginBands";

export interface BootstrapCi {
  mean_diff: number;
  ci_low: number;
  ci_high: number;
  n: number;
}

export interface GroupSummary {
  games: number;
  accuracy?: number;
  brier?: number;
  mae_total?: number;
  mae_margin?: number;
  elo_games?: number;
  elo_brier?: number;
  elo_accuracy?: number;
  baseline_games?: number;
  base_mae_total?: number;
  base_mae_margin?: number;
  brier_vs_elo?: BootstrapCi | null;
  total_vs_last10?: BootstrapCi | null;
  margin_vs_last10?: BootstrapCi | null;
  margin_tracking?: MarginTracking | null;
}

export interface Evaluation {
  production_release: string;
  current_live: GroupSummary;
  /** WIN calls of every release serving today's WIN model (re-promoted unchanged WIN keeps its record). */
  win_current_live?: GroupSummary;
  win_releases?: string[];
  by_version: (GroupSummary & { version: string; origin: "live" | "backfill" })[];
}

type Verdict = "better" | "worse" | "unclear";

const versionSortNum = (v: string): number => {
  const m = v.match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
};

/**
 * Error differences are model minus baseline, so an interval entirely below zero means the model is
 * better. Without an interval, a gap smaller than `noise` counts as no clear difference.
 */
function verdictOf(diff: number | undefined, ci: BootstrapCi | null | undefined, lowerIsBetter: boolean, noise: number): Verdict {
  if (ci) {
    if (ci.ci_high < 0) return lowerIsBetter ? "better" : "worse";
    if (ci.ci_low > 0) return lowerIsBetter ? "worse" : "better";
    return "unclear";
  }
  if (diff == null || Math.abs(diff) < noise) return "unclear";
  return (diff < 0) === lowerIsBetter ? "better" : "worse";
}

const VERDICT_TONE: Record<Verdict, string> = {
  better: "text-status-success-text",
  worse: "text-status-error-text",
  unclear: "text-text-secondary",
};

interface Question {
  key: string;
  question: string;
  explain: string;
  model: string;
  baseline: string;
  baselineName: string;
  verdict: Verdict | null;
  interval?: string;
}

/** "Does the model beat simple rules?": each comparison as a plain question with a one-line answer. */
export function BaselineComparison({ evaluation }: { evaluation: Evaluation }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const locale = tr ? "tr-TR" : "en-US";
  const s = evaluation.current_live;
  const w = evaluation.win_current_live?.games ? evaluation.win_current_live : s;
  const n = (v: number | undefined, digits: number) =>
    v == null ? "-" : v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const pct = (v: number | undefined) => (v == null ? "-" : tr ? `%${n(v * 100, 1)}` : `${n(v * 100, 1)}%`);
  const sub = (a?: number, b?: number) => (a == null || b == null ? undefined : a - b);
  const range = (ci: BootstrapCi | null | undefined, digits: number) =>
    ci ? `${tr ? "Fark aralığı" : "Range of the gap"}: ${n(ci.ci_low, digits)} / ${n(ci.ci_high, digits)}` : undefined;

  const elo = tr ? "Basit güç sıralaması (Elo)" : "Simple strength rating (Elo)";
  const last10 = tr ? "Son 10 maç ortalaması" : "Last-10-games average";
  const questions: Question[] = [
    {
      key: "acc",
      question: tr ? "Kazananı kim daha sık biliyor?" : "Who picks the winner more often?",
      explain: tr ? "Doğru bilinen maçların oranı; yüksek olan daha iyi." : "Share of games picked right; higher is better.",
      model: pct(w.accuracy),
      baseline: pct(w.elo_accuracy),
      baselineName: elo,
      verdict: w.accuracy == null ? null : verdictOf(sub(w.accuracy, w.elo_accuracy), undefined, false, 0.02),
    },
    {
      key: "brier",
      question: tr ? "Kazanma yüzdeleri ne kadar isabetli?" : "How accurate are the win percentages?",
      explain: tr
        ? "Model %70 dediğinde takım gerçekten 10 maçın 7'sini kazanıyor mu? Hata puanı; düşük olan daha iyi."
        : "When the model says 70%, does the team really win 7 of 10? Error score; lower is better.",
      model: n(w.brier, 3),
      baseline: n(w.elo_brier, 3),
      baselineName: elo,
      verdict: w.brier == null ? null : verdictOf(sub(w.brier, w.elo_brier), w.brier_vs_elo, true, 0.005),
      interval: range(w.brier_vs_elo, 3),
    },
    {
      key: "total",
      question: tr ? "Toplam sayıyı kim daha yakın tahmin ediyor?" : "Who gets closer on total points?",
      explain: tr ? "Tahmin ile gerçek toplam skor arasındaki ortalama fark, sayı olarak." : "Average miss on the combined score, in points.",
      model: s.mae_total == null ? "-" : `±${n(s.mae_total, 1)}`,
      baseline: s.base_mae_total == null ? "-" : `±${n(s.base_mae_total, 1)}`,
      baselineName: last10,
      verdict: s.mae_total == null ? null : verdictOf(sub(s.mae_total, s.base_mae_total), s.total_vs_last10, true, 0.5),
      interval: range(s.total_vs_last10, 2),
    },
    {
      key: "margin",
      question: tr ? "Skor farkını kim daha yakın tahmin ediyor?" : "Who gets closer on the margin?",
      explain: tr ? "Tahmin edilen ve gerçek fark arasındaki ortalama sapma, sayı olarak." : "Average miss on the winning margin, in points.",
      model: s.mae_margin == null ? "-" : `±${n(s.mae_margin, 1)}`,
      baseline: s.base_mae_margin == null ? "-" : `±${n(s.base_mae_margin, 1)}`,
      baselineName: last10,
      verdict: s.mae_margin == null ? null : verdictOf(sub(s.mae_margin, s.base_mae_margin), s.margin_vs_last10, true, 0.5),
      interval: range(s.margin_vs_last10, 2),
    },
  ];

  const verdicts = questions.map((q) => q.verdict).filter((v): v is Verdict => v != null);
  const better = verdicts.filter((v) => v === "better").length;
  const worse = verdicts.filter((v) => v === "worse").length;
  const summary =
    better === 0 && worse === 0
      ? tr
        ? "Şu ana kadar model, basit yöntemlerden belirgin şekilde ne iyi ne kötü. Fark ancak daha çok maçla netleşir."
        : "So far the model is neither clearly better nor clearly worse than the simple rules. More games will tell."
      : tr
        ? `Model ${better} soruda belirgin şekilde daha iyi, ${worse} soruda daha kötü; kalanlarda fark şans eseri olabilir.`
        : `The model is clearly better on ${better} and worse on ${worse}; elsewhere the gap may be luck.`;
  const verdictText: Record<Verdict, string> = tr
    ? { better: "Model daha iyi", worse: "Basit yöntem daha iyi", unclear: "Belirgin fark yok" }
    : { better: "Model is better", worse: "Simple rule is better", unclear: "No clear difference" };

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-border-light px-4 py-3">
        <h2 id="paper-baselines" className="text-sm font-semibold text-text-primary">
          {tr ? "Model basit yöntemleri geçiyor mu?" : "Does the model beat simple rules?"}
        </h2>
        <p className="mt-0.5 max-w-2xl text-xs text-text-secondary">
          {tr
            ? `Güncel sürümün (${evaluation.production_release}) maç başlamadan kaydettiği ${s.games} tahmin, herkesin yapabileceği iki basit hesapla karşılaştırıldı. İkisi de yalnızca maçtan önceki sonuçları kullanır.`
            : `The current release (${evaluation.production_release}) made ${s.games} calls before tip-off; they are compared with two rules anyone could use. Both only use results from before the game.`}
        </p>
      </div>

      {s.games === 0 ? (
        <p className="p-4 text-sm text-text-secondary">
          {tr ? "Bu sürümün henüz sonuçlanmış tahmini yok." : "No graded calls for this release yet."}
        </p>
      ) : (
        <>
          <p className="border-b border-border-light px-4 py-3 text-sm text-text-primary">{summary}</p>
          <ul className="divide-y divide-border-light">
            {questions.map((q) => (
              <li key={q.key} className="grid gap-2 px-4 py-3 sm:grid-cols-5 sm:items-center sm:gap-4">
                <div className="sm:col-span-2">
                  <p className="text-sm font-medium text-text-primary">{q.question}</p>
                  <p className="mt-0.5 text-xs text-text-tertiary">{q.explain}</p>
                </div>
                <div className="grid grid-cols-2 gap-3 tabular-nums sm:col-span-2">
                  <div>
                    <p className="text-xs text-text-muted">Model</p>
                    <p className="text-base font-semibold text-text-primary">{q.model}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs text-text-muted" title={q.baselineName}>
                      {q.baselineName}
                    </p>
                    <p className="text-base text-text-secondary">{q.baseline}</p>
                  </div>
                </div>
                {q.verdict && (
                  <p className={`text-sm font-medium ${VERDICT_TONE[q.verdict]}`} title={q.interval}>
                    {verdictText[q.verdict]}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

interface VersionRow {
  version: string;
  games: number;
  accuracy?: number;
  mae_total?: number;
  mae_margin?: number;
}

/** One row per model release: how its own calls did while it was live. */
export function VersionTable({ evaluation }: { evaluation: Evaluation }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const locale = tr ? "tr-TR" : "en-US";
  const n = (v: number | undefined, digits: number) =>
    v == null ? "-" : v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const rows = useMemo<VersionRow[]>(() => {
    const byVer = new Map<string, GroupSummary[]>();
    for (const item of evaluation.by_version) byVer.set(item.version, [...(byVer.get(item.version) ?? []), item]);
    if (evaluation.production_release && !byVer.has(evaluation.production_release)) {
      byVer.set(evaluation.production_release, []);
    }
    const weighted = (items: GroupSummary[], get: (x: GroupSummary) => number | undefined) => {
      let sum = 0;
      let w = 0;
      for (const it of items) {
        const v = get(it);
        if (v != null && it.games > 0) {
          sum += v * it.games;
          w += it.games;
        }
      }
      return w > 0 ? sum / w : undefined;
    };
    return Array.from(byVer.entries())
      .sort(([a], [b]) => versionSortNum(b) - versionSortNum(a))
      .map(([version, items]) => ({
        version,
        games: items.reduce((acc, i) => acc + i.games, 0),
        accuracy: weighted(items, (x) => x.accuracy),
        mae_total: weighted(items, (x) => x.mae_total),
        mae_margin: weighted(items, (x) => x.mae_margin),
      }));
  }, [evaluation.by_version, evaluation.production_release]);

  if (rows.length === 0) return null;
  const head = tr
    ? ["Sürüm", "Maç", "Kazananı bilme", "Toplam sayı sapması", "Skor farkı sapması"]
    : ["Release", "Games", "Winner picked", "Total points miss", "Margin miss"];

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-border-light px-4 py-3">
        <h2 className="text-sm font-semibold text-text-primary">{tr ? "Sürümlere göre sonuçlar" : "Results by release"}</h2>
        <p className="mt-0.5 max-w-2xl text-xs text-text-secondary">
          {tr
            ? "Model zaman zaman güncellenir. Her satır, o sürümün kullanıldığı dönemde yaptığı tahminlerin sonucudur; az maçlı sürümlerin sonucu şansa daha açıktır."
            : "The model is updated now and then. Each row is how that release did while it was in use; releases with few games are more down to luck."}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border-light text-xs font-medium text-text-tertiary">
            <tr>
              {head.map((h, i) => (
                <th key={h} scope="col" className={`whitespace-nowrap px-4 py-2.5 ${i > 0 ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-light">
            {rows.map((g) => {
              const current = g.version === evaluation.production_release;
              return (
                <tr key={g.version}>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <span className={current ? "font-semibold text-text-primary" : "text-text-secondary"}>{g.version}</span>
                    {current && <span className="ml-2 text-xs font-medium text-accent-blue">{tr ? "güncel" : "current"}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-text-secondary">{g.games}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-text-primary">
                    {g.accuracy == null ? "-" : tr ? `%${n(g.accuracy * 100, 1)}` : `${n(g.accuracy * 100, 1)}%`}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-text-secondary">
                    {g.mae_total == null ? "-" : `±${n(g.mae_total, 1)}`}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-text-secondary">
                    {g.mae_margin == null ? "-" : `±${n(g.mae_margin, 1)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

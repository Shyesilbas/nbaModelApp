import { ArrowRight } from "lucide-react";
import { Button, Modal } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { dayLabel, longDayLabel, tipTime } from "../../lib/dates";

interface ModelChangelogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface TransitionRow {
  label: string;
  from?: string;
  to: string;
  delta?: string;
  detail: string;
}

export function ModelChangelogModal({ isOpen, onClose }: ModelChangelogModalProps) {
  const { language, t } = useLanguage();
  const tr = language === "tr";

  const v18Date = `${longDayLabel("2026-12-17", tr)} · ${tipTime("2026-12-17T11:40:09Z", tr)}`;
  const v17Date = `${longDayLabel("2026-12-16", tr)} · ${tipTime("2026-12-16T19:47:33Z", tr)}`;
  const v16Date = `${longDayLabel("2026-12-16", tr)} · ${tipTime("2026-12-16T12:51:34Z", tr)}`;
  const v15Date = longDayLabel("2026-10-25", tr);

  const progressionSteps = [
    {
      version: "v15",
      date: dayLabel("2026-10-25", tr),
      focus: tr ? "PLAYER L1 medyan" : "PLAYER L1 median",
      active: false,
    },
    {
      version: "v16",
      date: `${dayLabel("2026-12-16", tr)} · ${tipTime("2026-12-16T12:51:34Z", tr)}`,
      focus: tr ? "PLAYER carry-forward" : "PLAYER carry-forward",
      active: false,
    },
    {
      version: "v17",
      date: `${dayLabel("2026-12-16", tr)} · ${tipTime("2026-12-16T19:47:33Z", tr)}`,
      focus: tr ? "SCORE artık sadeleştirme" : "SCORE residual cleanup",
      active: false,
    },
    {
      version: "v18",
      date: `${dayLabel("2026-12-17", tr)} · ${tipTime("2026-12-17T11:40:09Z", tr)}`,
      focus: tr ? "SCORE carry-forward" : "SCORE carry-forward",
      active: true,
    },
  ];

  const v18ScoreMetrics: TransitionRow[] = [
    {
      label: tr ? "Skor Farkı (Margin) MAE" : "Margin MAE",
      from: "10.94",
      to: "10.90",
      delta: "-0.04",
      detail: tr ? "Canlıya yakın · Son-10: 11.41 (5/5 sezon) · %80 kapsama: %79.7" : "Live-like · Last-10: 11.41 (5/5 seasons) · 80% cov: 79.7%",
    },
    {
      label: tr ? "Toplam Skor MAE" : "Total Points MAE",
      to: "14.84",
      detail: tr ? "Son-10: 14.95 (5/5 sezon, anlamlı) · %80 kapsama: %79.9" : "Last-10: 14.95 (5/5 seasons, sig.) · 80% cov: 79.9%",
    },
  ];

  const v18StableMetrics: TransitionRow[] = [
    {
      label: tr ? "WIN (1X2) Brier / AUC" : "WIN (1X2) Brier / AUC",
      to: "0.2094 / 0.7218",
      detail: tr ? "Saf Elo: 0.2157 (5/5 sezon) · v15'ten beri aynı model" : "Pure Elo: 0.2157 (5/5 seasons) · same model since v15",
    },
    {
      label: tr ? "PLAYER PTS / REB / AST" : "PLAYER PTS / REB / AST",
      to: "4.531 / 1.885 / 1.289",
      detail: tr ? "EMA-10: 4.632 / 1.927 / 1.332 (5/5 sezon)" : "EMA-10: 4.632 / 1.927 / 1.332 (5/5 seasons)",
    },
  ];

  const v17ScoreMetrics: TransitionRow[] = [
    {
      label: tr ? "Skor Farkı (Margin) MAE" : "Margin MAE",
      from: "10.85",
      to: "10.81",
      delta: "-0.04",
      detail: tr ? "Son-10: 11.41 (5/5 sezon) · %80 kapsama: %79.9" : "Last-10: 11.41 (5/5 seasons) · 80% cov: 79.9%",
    },
    {
      label: tr ? "Toplam Skor MAE" : "Total Points MAE",
      from: "14.87",
      to: "14.84",
      delta: "-0.03",
      detail: tr ? "Son-10: 14.95 (5/5 sezon, anlamlı) · %80 kapsama: %79.7" : "Last-10: 14.95 (5/5 seasons, sig.) · 80% cov: 79.7%",
    },
  ];

  const v16PlayerMetrics: TransitionRow[] = [
    {
      label: tr ? "Sayı (PTS) MAE" : "Points (PTS) MAE",
      from: "4.559",
      to: "4.531",
      delta: "-0.028",
      detail: tr ? "Canlıya yakın · EMA-10: 4.632" : "Live-like · EMA-10: 4.632",
    },
    {
      label: tr ? "Ribaund (REB) MAE" : "Rebounds (REB) MAE",
      from: "1.892",
      to: "1.885",
      delta: "-0.007",
      detail: tr ? "Canlıya yakın · EMA-10: 1.927" : "Live-like · EMA-10: 1.927",
    },
    {
      label: tr ? "Asist (AST) MAE" : "Assists (AST) MAE",
      from: "1.295",
      to: "1.289",
      delta: "-0.005",
      detail: tr ? "Canlıya yakın · EMA-10: 1.332" : "Live-like · EMA-10: 1.332",
    },
  ];

  const renderTransitions = (rows: TransitionRow[]) => (
    <dl className="mt-2.5 divide-y divide-border-light border-t border-border-light">
      {rows.map((m) => (
        <div key={m.label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-xs">
          <dt className="font-medium text-text-secondary">{m.label}</dt>
          <dd className="flex flex-wrap items-baseline justify-end gap-x-2 tabular-nums">
            {m.from && (
              <span className="inline-flex items-center gap-1 text-text-tertiary">
                <span>{m.from}</span>
                <ArrowRight className="h-3 w-3 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              </span>
            )}
            <span className="text-sm font-semibold text-text-primary">{m.to}</span>
            {m.delta && <span className="font-semibold text-status-success-text">{m.delta}</span>}
            <span className="text-text-tertiary">{m.detail}</span>
          </dd>
        </div>
      ))}
    </dl>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="xl"
      title={tr ? "Model Değişiklik Notları" : "Model Changelog"}
      description={
        tr
          ? "Sürümler arası geçişler ve 5 sezonluk expanding walk-forward (2021-22..2025-26, 6,276 maç) sonuçları."
          : "Release progression and 5-season expanding walk-forward results (2021-22..2025-26, 6,276 games)."
      }
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t.common.close}
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Progression strip */}
        <nav
          aria-label={tr ? "Sürüm geçiş özeti" : "Release progression"}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border-light pb-4"
        >
          {progressionSteps.map((step, idx) => (
            <div key={step.version} className="flex items-center gap-3">
              {idx > 0 && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-text-tertiary" strokeWidth={1.5} aria-hidden="true" />}
              <div className="flex flex-col">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={
                      step.active
                        ? "text-sm font-semibold text-accent-blue"
                        : "text-sm font-semibold text-text-secondary"
                    }
                  >
                    {step.version}
                  </span>
                  <span className="text-xs font-medium tabular-nums text-text-tertiary">{step.date}</span>
                </div>
                <span className="text-xs text-text-secondary">{step.focus}</span>
              </div>
            </div>
          ))}
        </nav>

        {/* Vertical release timeline */}
        <ol className="relative space-y-7 border-l border-border-light pl-6">
          {/* Release v18 */}
          <li className="relative space-y-4">
            <span
              className="absolute -left-6 -translate-x-1/2 top-1.5 h-2.5 w-2.5 rounded-full bg-accent-blue"
              aria-hidden="true"
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border-light pb-2.5">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h3 className="text-base font-semibold text-text-primary">v18</h3>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-text-tertiary tabular-nums">
                  <span>v17</span>
                  <ArrowRight className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span className="text-accent-blue">v18</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-blue">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent-blue" aria-hidden="true" />
                  {tr ? "Güncel sürüm" : "Current release"}
                </span>
              </div>
              <time dateTime="2026-12-17T11:40:09Z" className="text-sm font-semibold tabular-nums text-text-primary">
                {v18Date}
              </time>
            </div>

            {/* SCORE directly updated */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-sm font-semibold text-text-primary">
                  {tr ? "Skor ve Fark Modeli (SCORE)" : "Score & Margin Model (SCORE)"}
                </h4>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-status-success-text">
                  <span className="h-1.5 w-1.5 rounded-full bg-status-success" aria-hidden="true" />
                  {tr ? "Doğrudan güncellendi" : "Directly updated"}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-text-secondary">
                {tr
                  ? "SCORE eğitimindeki kadro ve rotasyon özellikleri maçın kendi kutu skoru yerine canlıdaki carry-forward (önceki maçta oynayan oynar) varsayımına geçirildi. Canlıya yakın fark MAE'si 10.94'ten 10.90'a indi (5/5 sezon); toplam skor son-10 baz çizgisini geçmeye devam ediyor."
                  : "Switched SCORE roster and rotation features in training from each game's box score to the live carry-forward default. Live-like Margin MAE improved from 10.94 to 10.90 (5/5 seasons), while Total MAE continues to beat the last-10 baseline in all 5 seasons."}
              </p>
              {renderTransitions(v18ScoreMetrics)}
            </div>

            {/* WIN & PLAYER unchanged */}
            <div className="space-y-1.5 pt-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-sm font-medium text-text-secondary">
                  {tr ? "WIN ve PLAYER Modelleri" : "WIN & PLAYER Models"}
                </h4>
                <span className="inline-flex items-center gap-1.5 text-xs text-text-tertiary">
                  <span className="h-1.5 w-1.5 rounded-full bg-text-muted" aria-hidden="true" />
                  {tr ? "Değişmedi (v17 korundu)" : "Unchanged (kept at v17)"}
                </span>
              </div>
              {renderTransitions(v18StableMetrics)}
            </div>
          </li>

          {/* Release v17 */}
          <li className="relative space-y-3">
            <span
              className="absolute -left-6 -translate-x-1/2 top-1.5 h-2.5 w-2.5 rounded-full bg-border"
              aria-hidden="true"
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border-light pb-2">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h3 className="text-base font-semibold text-text-secondary">v17</h3>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-text-tertiary tabular-nums">
                  <span>v16</span>
                  <ArrowRight className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>v17</span>
                </span>
              </div>
              <time dateTime="2026-12-16T19:47:33Z" className="text-sm font-medium tabular-nums text-text-secondary">
                {v17Date}
              </time>
            </div>
            <p className="text-sm leading-relaxed text-text-secondary">
              {tr
                ? "Fark modelindeki B2B ve dinlenme sinyallerini ikinci kez uydurup hatayı artıran OOF margin artık katmanı kaldırıldı. Toplam skor artık düzeltmesi yalnızca playoff göstergesiyle sınırlandı; toplam skor ilk kez 5/5 sezonda son-10 baz çizgisini istatistiksel olarak anlamlı biçimde geçti. Eğitim varsayılan olarak manifest sezonlarına kilitlendi."
                : "Retired the OOF margin residual layer that refit B2B and rest indicators already inside the margin model. Restricted the total residual correction to playoff games only, moving Total MAE significantly below the last-10 baseline in all 5 seasons. Trainer now defaults to manifest seasons."}
            </p>
            {renderTransitions(v17ScoreMetrics)}
          </li>

          {/* Release v16 */}
          <li className="relative space-y-3">
            <span
              className="absolute -left-6 -translate-x-1/2 top-1.5 h-2.5 w-2.5 rounded-full bg-border"
              aria-hidden="true"
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border-light pb-2">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h3 className="text-base font-semibold text-text-secondary">v16</h3>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-text-tertiary tabular-nums">
                  <span>v15</span>
                  <ArrowRight className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>v16</span>
                </span>
              </div>
              <time dateTime="2026-12-16T12:51:34Z" className="text-sm font-medium tabular-nums text-text-secondary">
                {v16Date}
              </time>
            </div>
            <p className="text-sm leading-relaxed text-text-secondary">
              {tr
                ? "PLAYER modelindeki üç takım rotasyon özelliği eğitimde maçın kendi kutu skoru yerine canlıdaki carry-forward (önceki maçta oynayan oynar) varsayımına geçirildi. WIN ve PLAYER eğitimleri varsayılan olarak manifest sezonlarına kilitlendi."
                : "Switched PLAYER team rotation features in training from each game's box score to the live carry-forward default. Locked WIN and PLAYER trainers to manifest seasons by default."}
            </p>
            {renderTransitions(v16PlayerMetrics)}
          </li>

          {/* Release v15 */}
          <li className="relative space-y-2">
            <span
              className="absolute -left-6 -translate-x-1/2 top-1.5 h-2.5 w-2.5 rounded-full bg-border"
              aria-hidden="true"
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border-light pb-2">
              <h3 className="text-base font-semibold text-text-secondary">v15</h3>
              <time dateTime="2026-10-25" className="text-sm font-medium tabular-nums text-text-secondary">
                {v15Date}
              </time>
            </div>
            <p className="text-sm leading-relaxed text-text-secondary">
              {tr
                ? "PLAYER modellerinde PTS, REB ve AST için ortak L1 (medyan) amaç fonksiyonu devreye alındı. WIN (11 özellik, v12) ve SCORE fark modeli (11 özellik, v13) ayrıştırılmış kadro rotasyon özellikleriyle aynı sürüm altında toplandı."
                : "Unified L1 (median) objectives adopted across PTS, REB, and AST in PLAYER. WIN (11 features, v12) and SCORE margin (11 features, v13) carried the decoupled roster rotation features under the same release."}
            </p>
          </li>
        </ol>
      </div>
    </Modal>
  );
}

import { Button, Modal } from "../common";
import { useLanguage } from "../../context/useLanguage";

interface ModelChangelogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface MetricRow {
  label: string;
  value: string;
  delta?: string;
  positive?: boolean;
  detail: string;
}

export function ModelChangelogModal({ isOpen, onClose }: ModelChangelogModalProps) {
  const { language, t } = useLanguage();
  const tr = language === "tr";

  const playerMetrics: MetricRow[] = [
    {
      label: tr ? "Sayı (PTS) MAE" : "Points (PTS) MAE",
      value: "4.531",
      delta: "-0.028",
      positive: true,
      detail: tr ? "v15 canlıya yakın: 4.559 · EMA-10: 4.632 (5/5 sezon)" : "v15 live-like: 4.559 · EMA-10: 4.632 (5/5 seasons)",
    },
    {
      label: tr ? "Ribaund (REB) MAE" : "Rebounds (REB) MAE",
      value: "1.885",
      delta: "-0.007",
      positive: true,
      detail: tr ? "v15 canlıya yakın: 1.892 · EMA-10: 1.927 (5/5 sezon)" : "v15 live-like: 1.892 · EMA-10: 1.927 (5/5 seasons)",
    },
    {
      label: tr ? "Asist (AST) MAE" : "Assists (AST) MAE",
      value: "1.289",
      delta: "-0.005",
      positive: true,
      detail: tr ? "v15 canlıya yakın: 1.295 · EMA-10: 1.332 (5/5 sezon)" : "v15 live-like: 1.295 · EMA-10: 1.332 (5/5 seasons)",
    },
  ];

  const winMetrics: MetricRow[] = [
    {
      label: "Brier",
      value: "0.2094",
      detail: tr ? "Saf Elo: 0.2157 (5/5 sezon) · Canlıya yakın: 0.2131" : "Pure Elo: 0.2157 (5/5 seasons) · Live-like: 0.2131",
    },
    {
      label: "ROC-AUC",
      value: "0.7218",
      detail: tr ? "Doğruluk: %66.5 · ECE: 0.0157 (6,276 maç)" : "Accuracy: 66.5% · ECE: 0.0157 (6,276 games)",
    },
  ];

  const scoreMetrics: MetricRow[] = [
    {
      label: tr ? "Skor Farkı (Margin) MAE" : "Margin MAE",
      value: "10.85",
      detail: tr ? "Son-10: 11.41 (5/5 sezon) · %80 kapsama: %79.8" : "Last-10: 11.41 (5/5 seasons) · 80% coverage: 79.8%",
    },
    {
      label: tr ? "Toplam Skor MAE" : "Total Points MAE",
      value: "14.87",
      detail: tr ? "Son-10: 14.95 (4/5 sezon) · %80 kapsama: %79.3" : "Last-10: 14.95 (4/5 seasons) · 80% coverage: 79.3%",
    },
  ];

  const renderMetricList = (rows: MetricRow[]) => (
    <dl className="mt-2.5 divide-y divide-border-light border-t border-border-light">
      {rows.map((m) => (
        <div key={m.label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2 text-xs">
          <dt className="font-medium text-text-secondary">{m.label}</dt>
          <dd className="flex flex-wrap items-baseline justify-end gap-x-2 tabular-nums">
            <span className="text-sm font-semibold text-text-primary">{m.value}</span>
            {m.delta && (
              <span className={m.positive ? "font-semibold text-status-success-text" : "text-text-secondary"}>
                {m.delta}
              </span>
            )}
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
          ? "v15'ten v16'ya geçişte etkilenen modeller ve 5 sezonluk walk-forward (2021-22..2025-26) metrikleri."
          : "Models updated in the v15 to v16 release and 5-season walk-forward (2021-22..2025-26) metrics."
      }
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t.common.close}
        </Button>
      }
    >
      <div className="space-y-5">
        {/* Release v16 */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
            <div className="flex items-baseline gap-2">
              <h3 className="text-sm font-semibold text-text-primary">v16</h3>
              <span className="text-xs font-medium text-accent-blue">{tr ? "güncel" : "current"}</span>
            </div>
            <span className="text-xs tabular-nums text-text-tertiary">2026-12-16</span>
          </div>

          {/* 1. PLAYER */}
          <div className="space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-sm font-semibold text-text-primary">
                {tr ? "Oyuncu Modeli (PLAYER — PTS / REB / AST)" : "Player Model (PLAYER — PTS / REB / AST)"}
              </h4>
              <span className="inline-flex items-center gap-1.5 text-xs text-status-success-text">
                <span className="h-1.5 w-1.5 rounded-full bg-status-success" aria-hidden="true" />
                {tr ? "Doğrudan güncellendi" : "Directly updated"}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-text-secondary">
              {tr
                ? "Üç takım rotasyon özelliği (eksik rotasyon dakikası, rotasyon sürekliliği, aktif kadro kalitesi) artık eğitimde maçın kendi kutu skoru yerine canlıdaki \"önceki maçta oynayan oynar\" (carry-forward) varsayımıyla kuruluyor. Canlıda resmi sakatlık raporları bunun üzerine eklenmeye devam ediyor."
                : "The three team rotation features (missing rotation minutes, rotation continuity, active lineup quality) now train on the live carry-forward default instead of each game's own box score. Official injury reports continue to override live serving on top of this."}
            </p>
            {renderMetricList(playerMetrics)}
          </div>

          {/* 2. WIN */}
          <div className="space-y-1 border-t border-border-light pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-sm font-semibold text-text-primary">
                {tr ? "Kazanma Olasılığı Modeli (WIN — 1X2)" : "Win Probability Model (WIN — 1X2)"}
              </h4>
              <span className="inline-flex items-center gap-1.5 text-xs text-text-tertiary">
                <span className="h-1.5 w-1.5 rounded-full bg-text-muted" aria-hidden="true" />
                {tr ? "Manifest ile yeniden eğitildi" : "Refit via manifest"}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-text-secondary">
              {tr
                ? "11 özellikli kalibrasyonsuz lojistik regresyon mimarisi korundu; v15 üst verisindeki eksik manifest bilgisi retrain pipeline üzerinden yeniden eğitimle tamamlandı ve kilitli sezon (2026-27) koruması varsayılan yapıldı."
                : "The 11-feature uncalibrated logistic regression architecture is unchanged; retraining through the manifest pipeline populated the missing v15 manifest metadata and enforced locked-season (2026-27) isolation by default."}
            </p>
            {renderMetricList(winMetrics)}
          </div>

          {/* 3. SCORE */}
          <div className="space-y-1 border-t border-border-light pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-sm font-semibold text-text-primary">
                {tr ? "Skor ve Fark Modeli (SCORE)" : "Score & Margin Model (SCORE)"}
              </h4>
              <span className="inline-flex items-center gap-1.5 text-xs text-text-tertiary">
                <span className="h-1.5 w-1.5 rounded-full bg-text-muted" aria-hidden="true" />
                {tr ? "Manifest ile yeniden eğitildi" : "Refit via manifest"}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-text-secondary">
              {tr
                ? "Ridge tempo, hücum reytingi, 11 özellikli fark modeli, OOF artık düzeltmesi ve %80 conformal tahmin bantları v16 sürümüyle yeniden üretildi; mimari ve özellik seti değişmedi."
                : "Ridge pace, offensive rating, 11-feature margin model, OOF residual corrections, and 80% conformal intervals were re-exported under v16 with the same architecture and feature set."}
            </p>
            {renderMetricList(scoreMetrics)}
          </div>
        </section>

        {/* Previous release v15 */}
        <section className="space-y-1.5 border-t border-border pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-secondary">v15</h3>
            <span className="text-xs tabular-nums text-text-tertiary">2026-10-25</span>
          </div>
          <p className="text-xs leading-relaxed text-text-secondary">
            {tr
              ? "PLAYER modellerinde PTS, REB ve AST için ortak L1 (medyan) amaç fonksiyonu devreye alındı. WIN (11 özellik, v12) ve SCORE fark modeli (11 özellik, v13) ayrıştırılmış kadro rotasyon özellikleriyle aynı sürüm altında toplandı."
              : "Unified L1 (median) objectives adopted across PTS, REB, and AST in PLAYER. WIN (11 features, v12) and SCORE margin (11 features, v13) carried the decoupled roster rotation features under the same release."}
          </p>
        </section>
      </div>
    </Modal>
  );
}

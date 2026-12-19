import { Button, Modal } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { dayLabel, longDayLabel, tipTime } from "../../lib/dates";

interface ModelChangelogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Text = [tr: string, en: string];

interface MetricRow {
  label: Text;
  before: string | null;
  after: string;
  delta: string | null;
}

interface ChangedModel {
  model: Text;
  rows: MetricRow[];
  note: Text;
}

interface Entry {
  id: string;
  title: Text;
  kind: "release" | "serving";
  /** ISO time of the change; a bare date shows no clock. */
  at: string;
  current?: boolean;
  summary: Text;
  changed: ChangedModel[];
  unchanged: Text;
  notAdopted?: Text[];
}

const LIVE: { model: string; state: Text; since: string }[] = [
  { model: "WIN", state: ["v15'ten beri aynı model", "Same model since v15"], since: "2026-10-25" },
  { model: "SCORE", state: ["v18", "v18"], since: "2026-12-17" },
  {
    model: "PLAYER",
    state: ["v16'dan beri aynı model, servis kuralı güncellendi", "Same model since v16, serving rule updated"],
    since: "2026-12-18",
  },
];

const ENTRIES: Entry[] = [
  {
    id: "v18-serving",
    title: ["v18 servis güncellemesi", "v18 serving update"],
    kind: "serving",
    at: "2026-12-18T12:32:46Z",
    summary: [
      "Bir oyuncu OUT olduğunda takım arkadaşlarına aktarılan sayı, ribaund ve asist payı artık onun son 10 takım maçında oynadığı maç oranıyla çarpılıyor. Haftalardır oynamayan bir oyuncunun payı zaten arkadaşlarının son maç ortalamalarında olduğu için eski kural bunu iki kez sayıyordu.",
      "When a player is OUT, the points, rebounds and assists handed to teammates are now multiplied by the share of the team's last 10 games he played. For a player out for weeks that usage is already in teammates' recent averages, so the old rule counted it twice.",
    ],
    changed: [
      {
        model: ["PLAYER · kullanım havuzu", "PLAYER · usage pool"],
        rows: [
          { label: ["Sayı (PTS) MAE", "Points (PTS) MAE"], before: "4.649", after: "4.640", delta: "-0.009" },
          { label: ["Ribaund (REB) MAE", "Rebounds (REB) MAE"], before: "1.991", after: "1.963", delta: "-0.028" },
          { label: ["Asist (AST) MAE", "Assists (AST) MAE"], before: "1.363", after: "1.353", delta: "-0.009" },
          { label: ["Takım sayısı sapması", "Team points bias"], before: "+11.3", after: "-0.8", delta: null },
        ],
        note: [
          "2025-26'nın 337 maçında canlı akış tekrarı, bu sezonu görmemiş modellerle. REB ve AST farkı anlamlı. Sapma: uzlaştırma öncesi takım toplamı eksi gerçek skor.",
          "Live-path replay over 337 games of 2025-26 with models that never saw that season. REB and AST gains are significant. Bias: team total before reconciliation minus the actual score.",
        ],
      },
    ],
    unchanged: ["Model dosyaları (WIN, SCORE, PLAYER) yeniden eğitilmedi.", "No model file (WIN, SCORE, PLAYER) was retrained."],
    notAdopted: [
      [
        "Şut haritası, şut kalitesi ve 4. çeyrek payı özellikleri: en iyi kazanç 0.004 MAE, 0.01 eşiğinin altında.",
        "Shot map, shot quality and 4th-quarter share features: best gain 0.004 MAE, below the 0.01 bar.",
      ],
      [
        "Daha geniş rotasyon kesimi: tüm listelenen oyuncularda PTS MAE +0.086 kötüleşti, mevcut kural kaldı.",
        "A wider rotation cut: PTS MAE worse by +0.086 over all listed players; the current rule stays.",
      ],
    ],
  },
  {
    id: "v18",
    title: ["v18", "v18"],
    kind: "release",
    at: "2026-12-17T11:40:09Z",
    current: true,
    summary: [
      "SCORE eğitimi, kadro ve rotasyon bilgisini maçın kendi kutu skorundan değil, canlıdaki varsayımdan (önceki maçta oynayan oynar) alacak şekilde yeniden yapıldı.",
      "SCORE was retrained with roster and rotation inputs taken from the live default (whoever played last game plays) instead of each game's own box score.",
    ],
    changed: [
      {
        model: ["SCORE", "SCORE"],
        rows: [{ label: ["Skor farkı MAE", "Margin MAE"], before: "10.94", after: "10.90", delta: "-0.04" }],
        note: [
          "Canlıya yakın ölçüm, 5/5 sezonda daha iyi. Toplam skor MAE 14.84 ile son-10 baz çizgisinin (14.95) altında kaldı.",
          "Live-like measurement, better in 5/5 seasons. Total MAE stays at 14.84, below the last-10 baseline (14.95).",
        ],
      },
    ],
    unchanged: ["WIN ve PLAYER modelleri.", "WIN and PLAYER models."],
  },
  {
    id: "v17",
    title: ["v17", "v17"],
    kind: "release",
    at: "2026-12-16T19:47:33Z",
    summary: [
      "SCORE fark modelinin üstündeki, aynı sinyalleri ikinci kez uyduran düzeltme katmanı kaldırıldı; toplam skor düzeltmesi yalnızca playoff maçlarına bırakıldı.",
      "Removed the correction layer on top of the SCORE margin model that refit signals the model already had; the total correction now applies to playoff games only.",
    ],
    changed: [
      {
        model: ["SCORE", "SCORE"],
        rows: [
          { label: ["Skor farkı MAE", "Margin MAE"], before: "10.85", after: "10.81", delta: "-0.04" },
          { label: ["Toplam skor MAE", "Total points MAE"], before: "14.87", after: "14.84", delta: "-0.03" },
        ],
        note: [
          "Son-10 baz çizgisi: fark 11.41, toplam 14.95. Toplam skor ilk kez 5/5 sezonda anlamlı biçimde daha iyi.",
          "Last-10 baseline: margin 11.41, total 14.95. Total is significantly better in all 5 seasons for the first time.",
        ],
      },
    ],
    unchanged: ["WIN ve PLAYER modelleri.", "WIN and PLAYER models."],
  },
  {
    id: "v16",
    title: ["v16", "v16"],
    kind: "release",
    at: "2026-12-16T12:51:34Z",
    summary: [
      "PLAYER eğitimi, takım rotasyon bilgisini maçın kendi kutu skorundan değil canlıdaki varsayımdan alacak şekilde yeniden yapıldı.",
      "PLAYER was retrained with team rotation inputs taken from the live default instead of each game's own box score.",
    ],
    changed: [
      {
        model: ["PLAYER", "PLAYER"],
        rows: [
          { label: ["Sayı (PTS) MAE", "Points (PTS) MAE"], before: "4.559", after: "4.531", delta: "-0.028" },
          { label: ["Ribaund (REB) MAE", "Rebounds (REB) MAE"], before: "1.892", after: "1.885", delta: "-0.007" },
          { label: ["Asist (AST) MAE", "Assists (AST) MAE"], before: "1.295", after: "1.289", delta: "-0.005" },
        ],
        note: [
          "Canlıya yakın ölçüm. Son 10 maç ortalaması (EMA-10) baz çizgisi: 4.632 / 1.927 / 1.332.",
          "Live-like measurement. Last-10 average (EMA-10) baseline: 4.632 / 1.927 / 1.332.",
        ],
      },
    ],
    unchanged: ["WIN ve SCORE modelleri.", "WIN and SCORE models."],
  },
  {
    id: "v15",
    title: ["v15", "v15"],
    kind: "release",
    at: "2026-10-25",
    summary: [
      "PLAYER modellerinde PTS, REB ve AST için ortak medyan (L1) hedefi devreye alındı. WIN modeli bu sürümden beri aynı.",
      "PLAYER adopted a shared median (L1) objective for PTS, REB and AST. The WIN model has not changed since this release.",
    ],
    changed: [],
    unchanged: ["SCORE modeli.", "SCORE model."],
  },
];

export function ModelChangelogContent() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const say = (text: Text) => (tr ? text[0] : text[1]);
  const when = (at: string) => (at.includes("T") ? `${longDayLabel(at.slice(0, 10), tr)} · ${tipTime(at, tr)}` : longDayLabel(at, tr));

  return (
    <div className="space-y-8">
        <section aria-labelledby="changelog-live" className="space-y-2">
          <h3 id="changelog-live" className="text-sm font-semibold text-text-primary">
            {tr ? "Şu an canlıda" : "Live now"}
          </h3>
          <dl className="divide-y divide-border-light border-t border-border-light">
            {LIVE.map((m) => (
              <div key={m.model} className="flex items-baseline gap-x-4 py-2 text-sm">
                <dt className="w-20 shrink-0 font-medium text-text-primary">{m.model}</dt>
                <dd className="flex flex-1 flex-col gap-x-4 gap-y-0.5 sm:flex-row sm:items-baseline sm:justify-between">
                  <span className="text-text-secondary">{say(m.state)}</span>
                  <span className="text-xs tabular-nums text-text-tertiary">
                    {tr ? "Son değişiklik" : "Last change"} {dayLabel(m.since, tr)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {ENTRIES.map((e) => (
          <article key={e.id} aria-labelledby={`changelog-${e.id}`} className="space-y-3 border-t border-border-light pt-6">
            <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 id={`changelog-${e.id}`} className="text-base font-semibold text-text-primary">
                  {say(e.title)}
                </h3>
                <span className="text-xs font-medium text-text-tertiary">
                  {e.kind === "release"
                    ? tr
                      ? "Yeni sürüm, model yeniden eğitildi"
                      : "New release, model retrained"
                    : tr
                      ? "Servis kuralı, yeniden eğitim yok"
                      : "Serving rule, no retrain"}
                </span>
                {e.current && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-blue">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent-blue" aria-hidden="true" />
                    {tr ? "Güncel sürüm" : "Current release"}
                  </span>
                )}
              </div>
              <time dateTime={e.at} className="text-xs tabular-nums text-text-tertiary">
                {when(e.at)}
              </time>
            </header>

            <p className="text-sm leading-relaxed text-text-secondary">{say(e.summary)}</p>

            {e.changed.map((c) => (
              <div key={say(c.model)} className="space-y-1.5">
                <h4 className="text-xs font-semibold text-text-primary">
                  {tr ? "Değişen" : "Changed"}: {say(c.model)}
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-border-light text-text-tertiary">
                        <th scope="col" className="py-1.5 pr-3 text-left font-medium">
                          {tr ? "Metrik" : "Metric"}
                        </th>
                        <th scope="col" className="px-3 py-1.5 text-right font-medium">
                          {tr ? "Önce" : "Before"}
                        </th>
                        <th scope="col" className="px-3 py-1.5 text-right font-medium">
                          {tr ? "Sonra" : "After"}
                        </th>
                        <th scope="col" className="py-1.5 pl-3 text-right font-medium">
                          {tr ? "Fark" : "Change"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-light">
                      {c.rows.map((r) => (
                        <tr key={say(r.label)}>
                          <th scope="row" className="py-1.5 pr-3 text-left font-normal text-text-secondary">
                            {say(r.label)}
                          </th>
                          <td className="px-3 py-1.5 text-right text-text-tertiary">{r.before ?? "-"}</td>
                          <td className="px-3 py-1.5 text-right font-semibold text-text-primary">{r.after}</td>
                          <td className="py-1.5 pl-3 text-right font-medium text-status-success-text">{r.delta ?? ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs leading-relaxed text-text-tertiary">{say(c.note)}</p>
              </div>
            ))}

            <p className="text-xs text-text-secondary">
              <span className="font-semibold text-text-primary">{tr ? "Değişmeyen" : "Unchanged"}:</span> {say(e.unchanged)}
            </p>

            {e.notAdopted && (
              <div className="space-y-1">
                <h4 className="text-xs font-semibold text-text-primary">{tr ? "Denendi, alınmadı" : "Tested, not adopted"}</h4>
                <ul className="list-disc space-y-0.5 pl-4 text-xs leading-relaxed text-text-secondary">
                  {e.notAdopted.map((n) => (
                    <li key={say(n)}>{say(n)}</li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        ))}
      </div>
  );
}

export function ModelChangelogModal({ isOpen, onClose }: ModelChangelogModalProps) {
  const { language, t } = useLanguage();
  const tr = language === "tr";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="xl"
      title={tr ? "Model Değişiklik Notları" : "Model Changelog"}
      description={
        tr
          ? "Her güncellemede neyin değiştiği ve neyin aynı kaldığı. Metrikler 5 sezonluk walk-forward testinden (2021-22..2025-26), düşük olan daha iyi."
          : "What changed and what stayed the same in each update. Metrics come from the 5-season walk-forward test (2021-22..2025-26); lower is better."
      }
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t.common.close}
        </Button>
      }
    >
      <ModelChangelogContent />
    </Modal>
  );
}

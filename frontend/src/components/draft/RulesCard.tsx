import { PRIZE_TIERS } from "./format";
import { ChevronDown } from "lucide-react";
import { Card } from "../common";

const SCORING: [string, string, string][] = [
  ["Sayı", "Point", "+1"],
  ["İsabetli şut", "Field goal made", "+2"],
  ["Atılan şut", "Field goal attempt", "-1"],
  ["Üçlük", "Three made", "+1"],
  ["Serbest atış isabet", "Free throw made", "+1"],
  ["Serbest atış deneme", "Free throw attempt", "-1"],
  ["Ribaund", "Rebound", "+1"],
  ["Asist", "Assist", "+2"],
  ["Top çalma", "Steal", "+4"],
  ["Blok", "Block", "+4"],
  ["Top kaybı", "Turnover", "-2"],
];

/** How the draft works: lineup, multiplier, lock and the ESPN points table. */
export default function RulesCard({ tr }: { tr: boolean }) {
  return (
    <Card padding="none">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-sm font-medium text-text-primary transition-colors hover:text-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus">
          {tr ? "Nasıl oynanır" : "How it works"}
          <ChevronDown size={16} strokeWidth={1.5} className="shrink-0 text-text-tertiary transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-4 border-t border-border-light px-5 py-4 text-sm text-text-secondary">
          <ul className="space-y-2">
            <li>{tr ? "Günün maçlarından pozisyon fark etmeksizin 5 oyuncu seç." : "Pick 5 players of any position from the day's games."}</li>
            <li>
              {tr
                ? "Oyuncunun puanı = ESPN fantezi puanı x çarpan. Çarpan 45 / son 15 maç ortalaması (1,0x ile 3,0x arası) ve oyuncuyu eklediğin anda sabitlenir."
                : "A player scores his ESPN fantasy points x his multiplier: 45 / his last-15 average (1.0x to 3.0x), fixed when you add him."}
            </li>
            <li>
              {tr
                ? "Her oyuncu kendi maçı başlayınca kilitlenir; maçı başlamamış oyuncuları değiştirebilirsin."
                : "Each player locks at his own tip-off; players whose game has not started can still be swapped."}
            </li>
          </ul>
          <div>
            <p className="mb-1 text-xs font-medium text-text-secondary">{tr ? "Günlük ödül (coin)" : "Daily prize (coins)"}</p>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-border-light">
                {PRIZE_TIERS.map((t, i) => (
                  <tr key={t.share}>
                    <td className="py-1.5">
                      {i === 0 ? (tr ? "İlk %1" : "Top 1%") : tr ? `İlk %${t.share * 100}` : `Top ${t.share * 100}%`}
                    </td>
                    <td className="py-1.5 text-right font-medium tabular-nums text-status-success-text">+{t.coins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-xs text-text-tertiary">
              {tr
                ? "Dilimler o günün kadro sayısına göre; eşit puan aynı sırayı alır. Günün birincisi her zaman ilk dilimdedir, ilk yarının altına ödül yok."
                : "Tiers follow the day's lineup count; equal points share a rank. The day's winner is always in the top tier; no prize below the top half."}
            </p>
          </div>
          <div>
          <p className="mb-1 text-xs font-medium text-text-secondary">{tr ? "Puanlama" : "Scoring"}</p>
          <table className="w-full text-xs">
            <tbody className="divide-y divide-border-light">
              {SCORING.map(([trLabel, enLabel, pts]) => (
                <tr key={enLabel}>
                  <td className="py-1.5">{tr ? trLabel : enLabel}</td>
                  <td
                    className={`py-1.5 text-right font-medium tabular-nums ${pts.startsWith("-") ? "text-status-error-text" : "text-status-success-text"}`}
                  >
                    {pts}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </details>
    </Card>
  );
}

import { useRef, useState } from "react";
import { ChevronDown, ListChecks } from "lucide-react";
import { Card, EmptyState, InlineError, PageHeader, Skeleton, Tabs } from "./common";
import { useLanguage } from "../context/useLanguage";
import { useStatPick } from "./statpick/useStatPick";
import PicksCard from "./statpick/PicksCard";
import PlayerPicker from "./statpick/PlayerPicker";
import { PICK_ERRORS } from "./statpick/labels";
import { dayLabel } from "./draft/format";
import type { StatKey } from "../api/statPick";

/** Stat picks: one player per target (25+ points, 7+ rebounds, 7+ assists, 3+ threes), coins for 3 or 4 hits. */
export default function StatPickTab() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const sp = useStatPick();
  const [active, setActive] = useState<StatKey>("pts");
  const pickerRef = useRef<HTMLElement>(null);
  const errorText = sp.error ? (PICK_ERRORS[sp.error]?.[tr ? 0 : 1] ?? sp.error) : null;

  const selectTarget = (stat: StatKey) => {
    setActive(stat);
    // Phones show the list below the card: bring it up.
    if (window.matchMedia("(max-width: 1279px)").matches) pickerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr ? "İstatistik Tahmini" : "Stat Picks"}
        subtitle={
          tr
            ? "Her hedef için bir oyuncu seç: 25+ sayı, 7+ ribaund, 7+ asist, 3+ üçlük. Sürpriz seçimlerin çarpanıyla 3 tutarsa 15–60, 4 tutarsa 50–200 coin."
            : "Pick one player per target: 25+ points, 7+ rebounds, 7+ assists, 3+ threes. With rarity multipliers, 3 hits pay 15–60 coins and 4 pay 50–200."
        }
        actions={
          <Tabs
            variant="segmented"
            ariaLabel={tr ? "Gün" : "Day"}
            activeKey={sp.dayKey}
            onChange={sp.setDayKey}
            items={[
              { id: "today", label: `${tr ? "Bugün" : "Today"} · ${dayLabel(sp.days.today, tr)}` },
              { id: "tomorrow", label: `${tr ? "Yarın" : "Tomorrow"} · ${dayLabel(sp.days.tomorrow, tr)}` },
            ]}
          />
        }
      />

      {sp.loading ? (
        <div className="grid gap-6 xl:grid-cols-5">
          <Skeleton className="h-96 w-full xl:col-span-2" />
          <Card padding="none" className="xl:col-span-3">
            <div className="space-y-4 p-4">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          </Card>
        </div>
      ) : sp.loadError ? (
        <InlineError title={tr ? "Oyuncular yüklenemedi" : "Players failed to load"} message={sp.loadError} onRetry={sp.retry} />
      ) : sp.pool.length === 0 ? (
        <EmptyState
          icon={<ListChecks size={20} strokeWidth={1.5} />}
          title={tr ? "Bu gün için oyuncu listesi yok" : "No players for this day"}
          description={
            tr
              ? "Bu tarihte maç yok ya da liste henüz hazırlanmadı. Liste her sabah bugün ve yarın için kurulur."
              : "There are no games on this date or the list is not ready yet. It is built every morning for today and tomorrow."
          }
        />
      ) : (
        // Phones and tablets: picks, player list, history. Wide screens: picks and history left, list right.
        <div className="flex flex-col gap-6 xl:grid xl:grid-cols-5 xl:items-start">
          <div className="contents xl:col-span-2 xl:block xl:space-y-4">
            <div className="order-1 space-y-4">
              <PicksCard sp={sp} active={active} onSelect={selectTarget} tr={tr} />
              {errorText && (
                <p role="alert" className="text-sm text-status-error-text">
                  {errorText}
                </p>
              )}
            </div>
            <div className="order-3 space-y-4">
              <HistoryCard sp={sp} tr={tr} />
              <RulesCard tr={tr} />
            </div>
          </div>
          <div className="order-2 min-w-0 xl:order-none xl:col-span-3">
            <PlayerPicker ref={pickerRef} sp={sp} active={active} onActive={setActive} tr={tr} />
          </div>
        </div>
      )}
    </div>
  );
}

function HistoryCard({ sp, tr }: { sp: ReturnType<typeof useStatPick>; tr: boolean }) {
  if (!sp.userId || sp.history.length === 0) return null;
  return (
    <Card padding="none">
      <h2 className="px-5 pb-2 pt-4 text-sm font-semibold text-text-primary">{tr ? "Önceki günler" : "Past days"}</h2>
      <ul className="divide-y divide-border-light border-t border-border-light">
        {sp.history.slice(0, 7).map((r) => (
          <li key={r.game_date} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm tabular-nums">
            <span className="text-text-secondary">{dayLabel(r.game_date, tr)}</span>
            <span className="flex items-center gap-4">
              <span className="text-text-primary">
                {r.hits}/{r.picks} {tr ? "tuttu" : "hit"}
              </span>
              <span className={`w-16 text-right font-medium ${r.coins > 0 ? "text-status-success-text" : "text-text-tertiary"}`}>
                {r.coins > 0 ? `+${r.coins}` : "-"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function RulesCard({ tr }: { tr: boolean }) {
  const rules = tr
    ? [
        "Her gün dört hedef var: 25+ sayı, 7+ ribaund, 7+ asist, 3+ üçlük. Her hedefe günün maçlarından bir oyuncu seç.",
        "Her hedef ayrı oyuncu ister; aynı oyuncuyu iki hedefe koyamazsın.",
        "Sürpriz çarpanı: Son 15 maç ortalaması hedefin %80'i ve üstündeki oyuncular 1,0x oynar. Daha düşük ortalamalı oyuncular karesel olarak 4,0x'e kadar çarpan alır.",
        "Seçim, oyuncunun maçı başlayınca kilitlenir. O zamana kadar değiştirebilir ya da çıkarabilirsin.",
        "Oyuncu maçta oynamazsa o hedef tutmamış sayılır. Maç ertelenirse seçim silinir.",
        "Seçtiğin maçların hepsi bitince yalnızca tutan seçimlerin ortalama çarpanı temel ödülle çarpılır: 3 tutarsa 15 x ort. çarpan (15–60), 4 tutarsa 50 x ort. çarpan (50–200 coin). Katılım ücretsiz.",
      ]
    : [
        "Every day has four targets: 25+ points, 7+ rebounds, 7+ assists, 3+ threes. Pick one player per target from the day's games.",
        "Each target needs a different player; the same player cannot fill two targets.",
        "Rarity multiplier: players averaging at least 80% of the target play at 1.0x. Lower averages scale quadratically up to 4.0x.",
        "A pick locks when the player's game tips off. Until then you can swap or remove it.",
        "A player who does not play misses. If the game is postponed, the pick is removed.",
        "Once all your picked games finish, only hitting picks set the average multiplier: 3 hits pay round(15 x avg mult) (15–60), 4 pay round(50 x avg mult) (50–200 coins). Free to play.",
      ];
  return (
    <Card padding="none">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-sm font-medium text-text-primary transition-colors hover:text-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus">
          {tr ? "Nasıl oynanır" : "How it works"}
          <ChevronDown size={16} strokeWidth={1.5} className="shrink-0 text-text-tertiary transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <ul className="space-y-2 border-t border-border-light px-5 py-4 text-sm text-text-secondary">
          {rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </details>
    </Card>
  );
}

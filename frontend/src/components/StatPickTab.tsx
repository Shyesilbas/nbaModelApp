import { useRef, useState } from "react";
import { ListChecks } from "lucide-react";
import { Card, EmptyState, InlineError, Skeleton, Tabs } from "./common";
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
    <div className="space-y-4">
      <div className="flex items-center justify-end">
        <h1 className="sr-only">{tr ? "İstatistik Tahmini" : "Stat Picks"}</h1>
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
      </div>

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
        // Phones and tablets: picks then player list. Wide screens: sticky picks on the left, scrollable list on the right.
        <div className="flex flex-col gap-6 xl:grid xl:grid-cols-5 xl:items-start">
          <aside className="order-1 space-y-4 xl:sticky xl:top-20 xl:order-none xl:col-span-2">
            <PicksCard sp={sp} active={active} onSelect={selectTarget} tr={tr} />
            {errorText && (
              <p role="alert" className="text-sm text-status-error-text">
                {errorText}
              </p>
            )}
          </aside>
          <div className="order-2 min-w-0 xl:order-none xl:col-span-3">
            <PlayerPicker ref={pickerRef} sp={sp} active={active} onActive={setActive} tr={tr} />
          </div>
        </div>
      )}
    </div>
  );
}

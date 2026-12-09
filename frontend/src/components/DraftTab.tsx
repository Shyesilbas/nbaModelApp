import { useState } from "react";
import { Users } from "lucide-react";
import { Card, EmptyState, InlineError, PageHeader, Skeleton, Tabs } from "./common";
import { useLanguage } from "../context/useLanguage";
import { useDraft, type DayKey } from "./draft/useDraft";
import GameStrip from "./draft/GameStrip";
import LineupPanel from "./draft/LineupPanel";
import PoolTable from "./draft/PoolTable";
import StandingsCard from "./draft/StandingsCard";
import RulesCard from "./draft/RulesCard";
import { DRAFT_ERRORS, dayLabel } from "./draft/format";

/** Daily draft: 5 players, ESPN fantasy points times a frozen multiplier, each locked at his tip-off. */
export default function DraftTab() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const draft = useDraft();
  const [gameFilter, setGameFilter] = useState<{ day: DayKey; id: string } | null>(null);
  const selectedGame = gameFilter?.day === draft.dayKey ? gameFilter.id : null;
  const errorText = draft.error ? (DRAFT_ERRORS[draft.error]?.[tr ? 0 : 1] ?? draft.error) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr ? "Günlük Draft" : "Daily Draft"}
        subtitle={
          tr
            ? "5 oyuncu seç, çarpanlarla puan topla. Yıldızlar 1,0x oynar; değerli oyuncuyu bulan öne geçer."
            : "Pick 5 players and score with multipliers. Stars play at 1.0x; finding value is how you win."
        }
        actions={
          <Tabs
            variant="segmented"
            ariaLabel={tr ? "Gün" : "Day"}
            activeKey={draft.dayKey}
            onChange={draft.setDayKey}
            items={[
              { id: "today", label: `${tr ? "Bugün" : "Today"} · ${dayLabel(draft.days.today, tr)}` },
              { id: "tomorrow", label: `${tr ? "Yarın" : "Tomorrow"} · ${dayLabel(draft.days.tomorrow, tr)}` },
            ]}
          />
        }
      />

      {draft.loading ? (
        <div className="grid gap-6 xl:grid-cols-5">
          <div className="space-y-3 xl:col-span-3">
            <div className="flex gap-2">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-14 w-36" />
              ))}
            </div>
            <Card padding="none">
              <div className="space-y-4 p-4">
                {Array.from({ length: 8 }, (_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            </Card>
          </div>
          <Skeleton className="h-96 w-full xl:col-span-2" />
        </div>
      ) : draft.loadError ? (
        <InlineError title={tr ? "Draft yüklenemedi" : "Draft failed to load"} message={draft.loadError} onRetry={draft.retry} />
      ) : draft.pool.length === 0 ? (
        <EmptyState
          icon={<Users size={20} strokeWidth={1.5} />}
          title={tr ? "Bu gün için oyuncu havuzu yok" : "No player pool for this day"}
          description={
            tr
              ? "Bu tarihte maç yok ya da havuz henüz hazırlanmadı. Havuz her sabah bugün ve yarın için kurulur."
              : "There are no games on this date or the pool is not ready yet. Pools are built every morning for today and tomorrow."
          }
        />
      ) : (
        // Phones and tablets: lineup, pool, standings. Wide screens: pool on the left, the rest beside it.
        <div className="flex flex-col gap-6 xl:grid xl:grid-cols-5 xl:items-start">
          <div className="order-2 min-w-0 space-y-4 xl:order-none xl:col-span-3">
            <GameStrip
              games={draft.games}
              gameState={draft.gameState}
              selected={selectedGame}
              onSelect={(id) => setGameFilter(id ? { day: draft.dayKey, id } : null)}
              tr={tr}
            />
            <PoolTable key={draft.dayKey} draft={draft} gameFilter={selectedGame} tr={tr} />
          </div>
          <aside className="contents xl:col-span-2 xl:block xl:space-y-4">
            <div className="order-1 space-y-4">
              <LineupPanel draft={draft} tr={tr} />
              {errorText && (
                <p role="alert" className="text-sm text-status-error-text">
                  {errorText}
                </p>
              )}
            </div>
            <div className="order-3 space-y-4">
              <StandingsCard draft={draft} tr={tr} />
              <RulesCard tr={tr} />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

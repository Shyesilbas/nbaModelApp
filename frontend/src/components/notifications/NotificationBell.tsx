import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { EmptyState, InlineError, Skeleton } from "../common";
import {
  fetchNotifications,
  loadSeenNotificationIds,
  saveSeenNotificationIds,
  type GameNotification,
  type NotificationTargetTab,
} from "../../api/notifications";
import { fmtLine } from "../../api/pickem";
import { refreshBalance, useAuth } from "../../lib/auth";
import { useLanguage } from "../../context/useLanguage";
import { NOTIFICATIONS_THROTTLE_MS } from "../../lib/refresh";

interface LoadedState {
  key: string;
  items: GameNotification[];
  error: string | null;
  at: number;
}


/**
 * Header notification bell for signed-in users: shows settled coin outcomes from
 * Pick'em (winner & handicap), Daily Draft prizes, and Stat Picks results.
 */
export function NotificationBell({ onNavigate }: { onNavigate?: (tab: NotificationTargetTab) => void }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const userId = auth.session?.user.id ?? null;

  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState<LoadedState | null>(null);
  const [seenIds, setSeenIds] = useState<Set<string>>(() => new Set());
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const requestKey = userId ? `${userId}|${reloadKey}` : null;

  useEffect(() => {
    if (!requestKey || !userId) return;
    let cancelled = false;
    fetchNotifications(userId).then(
      (items) => {
        if (cancelled) return;
        const seen = loadSeenNotificationIds(userId, items);
        setSeenIds(seen);
        setLoaded({ key: requestKey, items, error: null, at: Date.now() });
        if (items.some((it) => !seen.has(it.id) && it.coins !== 0)) {
          void refreshBalance();
        }
      },
      (err) => {
        if (cancelled) return;
        setLoaded({
          key: requestKey,
          items: [],
          error: err instanceof Error ? err.message : String(err),
          at: Date.now(),
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [requestKey, userId]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = requestKey && loaded?.key === requestKey ? loaded : null;
  const items = useMemo(() => current?.items ?? [], [current]);
  const unreadCount = useMemo(
    () => (current && !current.error ? items.filter((it) => !seenIds.has(it.id)).length : 0),
    [current, items, seenIds],
  );

  const locale = tr ? "tr-TR" : "en-US";
  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }),
    [locale],
  );

  if (!auth.ready || !userId) return null;

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next && current && Date.now() - current.at > NOTIFICATIONS_THROTTLE_MS) {
      setReloadKey((k) => k + 1);
    }
  };

  const markSeen = (ids: string[]) => {
    if (ids.length === 0) return;
    setSeenIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      saveSeenNotificationIds(userId, next);
      return next;
    });
  };

  const handleMarkAllRead = () => {
    markSeen(items.map((it) => it.id));
  };

  const handleSelectItem = (item: GameNotification) => {
    markSeen([item.id]);
    setOpen(false);
    onNavigate?.(item.tab);
  };

  const fmtInt = (n: number) => n.toLocaleString(locale);
  const fmtDec = (n: number) => n.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmtDay = (isoDate: string) => dateFmt.format(new Date(`${isoDate}T12:00:00Z`));

  const triggerLabel =
    unreadCount > 0
      ? tr
        ? `Bildirimler (${unreadCount} okunmamış)`
        : `Notifications (${unreadCount} unread)`
      : tr
        ? "Bildirimler"
        : "Notifications";

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={triggerLabel}
        onClick={toggleOpen}
        className="relative inline-flex h-8 w-8 items-center justify-center rounded border border-border bg-background-primary text-text-secondary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
      >
        <Bell size={16} strokeWidth={1.5} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-blue px-1 text-xs font-semibold tabular-nums text-text-inverse"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section
          id={panelId}
          aria-label={tr ? "Bildirimler" : "Notifications"}
          className="fixed inset-x-3 top-14 z-dropdown overflow-hidden rounded border border-border bg-background-primary shadow-md sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border-light px-4 py-3">
            <div className="flex items-baseline gap-2">
              <h2 className="text-sm font-semibold text-text-primary">{tr ? "Bildirimler" : "Notifications"}</h2>
              {unreadCount > 0 && (
                <span className="text-xs font-medium tabular-nums text-accent-blue">
                  {unreadCount} {tr ? "yeni" : "new"}
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-text-secondary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
              >
                <CheckCheck size={14} strokeWidth={1.5} aria-hidden="true" />
                {tr ? "Okundu say" : "Mark read"}
              </button>
            )}
          </div>

          {!current ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="space-y-1.5">
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              ))}
            </div>
          ) : current.error ? (
            <div className="p-4">
              <InlineError
                title={tr ? "Bildirimler yüklenemedi" : "Notifications failed to load"}
                message={current.error}
                onRetry={() => setReloadKey((k) => k + 1)}
              />
            </div>
          ) : items.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Bell size={20} strokeWidth={1.5} />}
                title={tr ? "Henüz bildirim yok" : "No notifications yet"}
                description={
                  tr
                    ? "Maç tahminlerin, Günlük Draft ödüllerin ve İstatistik Tahmini sonuçların sonuçlandıkça burada görünür."
                    : "Your settled game picks, Daily Draft prizes, and Stat Picks results will appear here."
                }
              />
            </div>
          ) : (
            <ul className="max-h-96 divide-y divide-border-light overflow-y-auto">
              {items.map((item) => {
                const unread = !seenIds.has(item.id);
                const copy = formatNotificationCopy(item, { tr, fmtInt, fmtDec, fmtDay });
                const coinClass =
                  item.coins > 0
                    ? "text-status-success-text"
                    : item.coins < 0
                      ? "text-status-error-text"
                      : "text-text-tertiary";
                const coinLabel =
                  item.coins > 0
                    ? `+${fmtInt(item.coins)}`
                    : item.coins < 0
                      ? `-${fmtInt(Math.abs(item.coins))}`
                      : "0";

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className="flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-background-tertiary focus-visible:bg-background-tertiary focus-visible:outline-none"
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${unread ? "bg-accent-blue" : "bg-transparent"}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm leading-snug text-text-primary ${unread ? "font-medium" : "font-normal"}`}>
                          {copy.title}
                        </span>
                        <span className="mt-0.5 block text-xs tabular-nums text-text-tertiary">{copy.subtitle}</span>
                      </span>
                      <span className={`shrink-0 pt-0.5 text-xs font-semibold tabular-nums ${coinClass}`}>
                        {coinLabel} coin
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function formatNotificationCopy(
  item: GameNotification,
  ctx: {
    tr: boolean;
    fmtInt: (n: number) => string;
    fmtDec: (n: number) => string;
    fmtDay: (iso: string) => string;
  },
): { title: string; subtitle: string } {
  const { tr, fmtInt, fmtDec, fmtDay } = ctx;
  const day = fmtDay(item.date);

  if (item.meta.kind === "draft") {
    const { rank, entrants, points } = item.meta;
    return {
      title: tr
        ? `Günlük Draft'tan ${fmtInt(item.coins)} coin kazandın`
        : `You won ${fmtInt(item.coins)} coins from Daily Draft`,
      subtitle: tr
        ? `${day} · ${rank}. sıra / ${entrants} · ${fmtDec(points)} puan`
        : `${day} · #${rank} of ${entrants} · ${fmtDec(points)} pts`,
    };
  }

  if (item.meta.kind === "stat") {
    const { hits, picks } = item.meta;
    return {
      title:
        item.coins > 0
          ? tr
            ? `İstatistik Tahmini'nden ${fmtInt(item.coins)} coin kazandın`
            : `You won ${fmtInt(item.coins)} coins from Stat Picks`
          : tr
            ? `İstatistik Tahmini sonuçlandı`
            : `Stat Picks settled`,
      subtitle: tr ? `${day} · ${hits}/${picks} tuttu` : `${day} · ${hits}/${picks} hit`,
    };
  }

  if (item.meta.kind === "slip") {
    const { legsCount, totalOdds, stake } = item.meta;
    const oddsText = `${totalOdds.toLocaleString(tr ? "tr-TR" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;
    return {
      title:
        item.outcome === "win"
          ? tr
            ? `${legsCount} maçlık kuponundan ${fmtInt(item.coins)} coin kazandın`
            : `You won ${fmtInt(item.coins)} coins from a ${legsCount}-game slip`
          : tr
            ? `${legsCount} maçlık kuponun tutmadı`
            : `Your ${legsCount}-game slip missed`,
      subtitle: `${day} · ${fmtInt(stake)} coin · ${oddsText}`,
    };
  }

  const { away, home, awayScore, homeScore, market, pick, line } = item.meta;
  const matchup = `${away} - ${home}`;
  const score = awayScore != null && homeScore != null ? `${away} ${awayScore}-${homeScore} ${home}` : matchup;
  const pickTag = market === "spread" && line != null ? `${pick} ${fmtLine(line)}` : pick;

  if (item.outcome === "win") {
    return {
      title:
        market === "spread"
          ? tr
            ? `${matchup} handikap tahmininden ${fmtInt(item.coins)} coin kazandın`
            : `You won ${fmtInt(item.coins)} coins from ${matchup} handicap`
          : tr
            ? `${matchup} maçı tahmininden ${fmtInt(item.coins)} coin kazandın`
            : `You won ${fmtInt(item.coins)} coins from ${matchup} prediction`,
      subtitle: `${day} · ${score} · ${pickTag}`,
    };
  }

  return {
    title:
      market === "spread"
        ? tr
          ? `${matchup} handikap tahminin tutmadı`
          : `${matchup} handicap pick missed`
        : tr
          ? `${matchup} maçı tahminin tutmadı`
          : `${matchup} prediction missed`,
    subtitle: `${day} · ${score} · ${pickTag}`,
  };
}

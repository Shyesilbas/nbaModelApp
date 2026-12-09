import { useEffect, useState } from "react";
import { ListChecks } from "lucide-react";
import { Card, EmptyState, InlineError, Skeleton } from "../common";
import TeamLogo from "../TeamLogo";
import { fetchMyHistory, type BetHistoryRow } from "../../api/pickem";
import { useAuth } from "../../lib/auth";
import { useLanguage } from "../../context/useLanguage";

type Status = "open" | "settling" | "won" | "lost";

const statusOf = (r: BetHistoryRow, now: number): Status =>
  r.winner ? (r.pick === r.winner ? "won" : "lost") : Date.parse(r.start_utc) <= now ? "settling" : "open";

const DOT: Record<Status, string> = {
  open: "bg-text-tertiary",
  settling: "bg-accent-blue",
  won: "bg-status-success",
  lost: "bg-status-error",
};

/** The signed-in user's picks on the "Modeli Yen" page: waiting, won or lost, with the coins. */
export function MyPicks() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const { session, balance } = useAuth();
  const userId = session?.user.id ?? null;
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; rows: BetHistoryRow[]; error: string | null; at: number } | null>(null);
  const key = userId ? `${userId}|${reloadKey}` : null;

  useEffect(() => {
    if (!key || !userId) return;
    let cancelled = false;
    fetchMyHistory(userId).then(
      (rows) => !cancelled && setLoaded({ key, rows, error: null, at: Date.now() }),
      (err) => !cancelled && setLoaded({ key, rows: [], error: err instanceof Error ? err.message : String(err), at: Date.now() }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, userId]);

  if (!userId) return null;
  const current = loaded?.key === key ? loaded : null;
  const fmtInt = (n: number) => n.toLocaleString(tr ? "tr-TR" : "en-US");
  const fmtOdds = (o: number) =>
    `${o.toLocaleString(tr ? "tr-TR" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;
  const dateFmt = new Intl.DateTimeFormat(tr ? "tr-TR" : "en-US", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const label: Record<Status, string> = tr
    ? { open: "Bekliyor", settling: "Sonuç bekleniyor", won: "Kazandı", lost: "Kaybetti" }
    : { open: "Waiting", settling: "Awaiting result", won: "Won", lost: "Lost" };

  const rows = current?.rows ?? [];
  const counts = { open: 0, settling: 0, won: 0, lost: 0 } as Record<Status, number>;
  let net = 0;
  rows.forEach((r) => {
    const st = statusOf(r, current?.at ?? 0);
    counts[st] += 1;
    if (st === "won") net += Math.floor(r.stake * r.odds) - r.stake;
    if (st === "lost") net -= r.stake;
  });

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-text-primary">{tr ? "Tahminlerim" : "My picks"}</h2>
        {current && !current.error && rows.length > 0 && (
          <p className="text-sm tabular-nums text-text-secondary">
            {counts.open + counts.settling} {tr ? "bekleyen" : "waiting"} · {counts.won} {tr ? "kazanılan" : "won"} · {counts.lost}{" "}
            {tr ? "kaybedilen" : "lost"} ·{" "}
            <span className={net > 0 ? "text-status-success-text" : net < 0 ? "text-status-error-text" : ""}>
              {net > 0 ? "+" : ""}
              {fmtInt(net)} coin
            </span>
            {balance != null && (
              <>
                {" · "}
                {tr ? "Bakiye" : "Balance"} <span className="font-medium text-text-primary">{fmtInt(balance)}</span>
              </>
            )}
          </p>
        )}
      </div>

      {!current ? (
        <Card padding="none">
          <div className="space-y-3 p-4">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        </Card>
      ) : current.error ? (
        <InlineError
          title={tr ? "Tahminler yüklenemedi" : "Picks failed to load"}
          message={current.error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          compact
          icon={<ListChecks size={20} strokeWidth={1.5} />}
          title={tr ? "Henüz tahmin yok" : "No picks yet"}
          description={
            tr
              ? "Fikstürde başlamamış bir maçın kartında takımını ve coin'ini seç."
              : "In Fixtures, choose a team and coins on a game that has not started."
          }
        />
      ) : (
        <Card padding="none">
          <ul className="divide-y divide-border-light">
            {rows.map((r) => {
              const st = statusOf(r, current.at);
              const payout = Math.floor(r.stake * r.odds);
              const scored = r.home_score != null && r.away_score != null;
              return (
                <li key={r.game_id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <TeamLogo abbr={r.pick} name={r.pick} size={28} className="shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-text-primary">
                        {r.away} @ {r.home}
                        {scored && (
                          <span className="ml-2 font-normal tabular-nums text-text-secondary">
                            {r.away_score}-{r.home_score}
                          </span>
                        )}
                      </p>
                      <p className="text-xs tabular-nums text-text-secondary">
                        {dateFmt.format(new Date(r.start_utc))} · {tr ? "Seçim" : "Pick"}{" "}
                        <span className="font-medium text-text-primary">{r.pick}</span> · {fmtInt(r.stake)} coin ·{" "}
                        {fmtOdds(r.odds)}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-sm">
                    <span className="inline-flex items-center gap-1.5 text-text-secondary">
                      <span className={`h-1.5 w-1.5 rounded-full ${DOT[st]}`} aria-hidden="true" />
                      {label[st]}
                    </span>
                    <span
                      className={`w-24 text-right font-medium tabular-nums ${
                        st === "won" ? "text-status-success-text" : st === "lost" ? "text-status-error-text" : "text-text-secondary"
                      }`}
                    >
                      {st === "won"
                        ? `+${fmtInt(payout - r.stake)}`
                        : st === "lost"
                          ? `-${fmtInt(r.stake)}`
                          : `${tr ? "en çok" : "up to"} ${fmtInt(payout)}`}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </section>
  );
}

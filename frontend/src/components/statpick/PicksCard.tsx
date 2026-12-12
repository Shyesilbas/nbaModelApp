import { Check, Lock, Plus, UserPlus, X } from "lucide-react";
import { Button, Card, ShareButton } from "../common";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import InjuryTag from "../draft/InjuryTag";
import { openSignIn } from "../../lib/auth";
import { STAT_PRIZES, statPickPayout, type StatKey } from "../../api/statPick";
import { matchup, mult, tipTime } from "../draft/format";
import { TARGET_LABEL } from "./labels";
import type { PickStatus, StatPickState } from "./useStatPick";

interface Props {
  sp: StatPickState;
  active: StatKey;
  onSelect: (stat: StatKey) => void;
  tr: boolean;
}

const STATUS: Record<Exclude<PickStatus, "empty" | "upcoming">, { dot: string; text: string; tr: string; en: string }> = {
  live: { dot: "bg-status-success", text: "text-text-secondary", tr: "Canlı", en: "Live" },
  hit: { dot: "bg-status-success", text: "text-status-success-text", tr: "Tuttu", en: "Hit" },
  miss: { dot: "bg-status-error", text: "text-status-error-text", tr: "Tutmadı", en: "Missed" },
};

/** The four targets with the chosen player, his value so far and the day's hit count. */
export default function PicksCard({ sp, active, onSelect, tr }: Props) {
  const { rows, userId, authReady, gameById, gameState, pending, remove, result } = sp;
  const pickedRows = rows.filter((r) => r.pick);
  const picked = pickedRows.length;
  const hits = rows.filter((r) => r.status === "hit").length;
  const started = rows.some((r) => r.status !== "empty" && r.status !== "upcoming");
  const fullPayout = picked === 4 ? statPickPayout(4, pickedRows.map((r) => r.multiplier)) : null;

  const summary = result
    ? tr
      ? `${result.hits}/${result.picks} tuttu${result.coins > 0 ? `, +${result.coins} coin kazandın.` : "; ödül için en az 3 gerekiyordu."}`
      : `${result.hits}/${result.picks} hit${result.coins > 0 ? `, you won ${result.coins} coins.` : "; 3 were needed for a prize."}`
    : started
      ? tr
        ? `Şu ana kadar ${hits} tuttu. Ödül tutan seçimlerin çarpanıyla çarpılır.`
        : `${hits} hit so far. Prize scales with the multiplier of your hitting picks.`
      : fullPayout != null
        ? tr
          ? `4/4 tutarsa tahmini ${fullPayout} coin (sürpriz çarpanlar dahil). Katılım ücretsiz.`
          : `4/4 pays an estimated ${fullPayout} coins (with rarity multipliers). Free to play.`
        : tr
          ? "3 tutarsa 15+, 4 tutarsa 50+ coin (sürpriz çarpanla 4x'e kadar). Katılım ücretsiz."
          : "3 hits pay 15+, 4 pay 50+ coins (up to 4x with rarity multipliers). Free to play.";

  return (
    <Card padding="none">
      <div className="p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-text-primary">{tr ? "Seçimlerim" : "My picks"}</h2>
          {userId && (
            <div className="flex items-center gap-2">
              {picked > 0 && (
                <ShareButton
                  compact
                  getPayload={() => {
                    const dayStr = sp.days[sp.dayKey];
                    const locale = tr ? "tr-TR" : "en-US";
                    const dateLabel = new Intl.DateTimeFormat(locale, {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(`${dayStr}T12:00:00Z`));
                    return {
                      kind: "stat-pick",
                      dateLabel,
                      picks: pickedRows.map((r) => ({
                        statLabel: TARGET_LABEL[r.stat][tr ? 0 : 1],
                        playerId: r.pick!.player_id,
                        playerName: r.player?.name ?? String(r.pick!.player_id),
                        team: r.player?.team ?? "",
                        target: r.target,
                        multiplier: r.multiplier,
                        actual: r.value,
                        hit: r.status === "hit" ? true : r.status === "miss" ? false : null,
                      })),
                      hits: result?.hits ?? (started ? hits : null),
                      totalPicks: result?.picks ?? picked,
                      coins: result?.coins ?? null,
                    };
                  }}
                />
              )}
              <span className="text-sm tabular-nums text-text-secondary">
                {started || result
                  ? `${result?.hits ?? hits}/${result?.picks ?? picked} ${tr ? "tuttu" : "hit"}`
                  : `${picked}/4 ${tr ? "seçildi" : "picked"}`}
              </span>
            </div>
          )}
        </div>
        {userId ? (
          <p className={`mt-1 text-sm ${result && result.coins > 0 ? "text-status-success-text" : "text-text-secondary"}`}>{summary}</p>
        ) : (
          <div className="mt-1 space-y-3">
            <p className="text-sm text-text-secondary">
              {tr
                ? "Her hedef için bir oyuncu seç. Katılım ücretsiz; 3 tutarsa 15, 4 tutarsa 50 coin."
                : "Pick one player per target. Free to play; 3 hits pay 15 coins, 4 pay 50."}
            </p>
            {authReady && (
              <Button variant="primary" leftIcon={<UserPlus size={16} strokeWidth={1.5} />} onClick={() => openSignIn()}>
                {tr ? "Giriş yap ve katıl" : "Sign in to play"}
              </Button>
            )}
          </div>
        )}
      </div>

      <ul className="divide-y divide-border-light border-t border-border-light">
        {rows.map((r) => {
          const label = TARGET_LABEL[r.stat][tr ? 0 : 1];
          const isActive = r.stat === active;
          const game = r.pick ? gameById.get(r.pick.game_id) : undefined;
          const state = r.pick ? gameState(r.pick.game_id) : "upcoming";
          const locked = Boolean(r.pick) && state !== "upcoming";
          const name = r.player?.name ?? (r.pick ? String(r.pick.player_id) : "");
          const tone = r.status === "empty" || r.status === "upcoming" ? null : STATUS[r.status];
          return (
            <li key={r.stat} className={`flex items-center gap-3 px-5 py-3 transition-colors ${isActive ? "bg-accent-blue-50" : ""}`}>
              <button
                type="button"
                onClick={() => onSelect(r.stat)}
                aria-pressed={isActive}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
              >
                {r.pick ? (
                  <div className="relative shrink-0">
                    <PlayerPhoto playerId={r.pick.player_id} name={name} size={40} />
                    {r.player && (
                      <span className="absolute -bottom-1 -right-1 rounded-full bg-background-primary p-0.5">
                        <TeamLogo abbr={r.player.team} size={16} />
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dashed border-border text-text-tertiary">
                    <Plus size={14} strokeWidth={1.5} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className={`block text-xs font-medium ${isActive ? "text-accent-blue-800" : "text-text-tertiary"}`}>
                    {label}
                    {r.pick && r.multiplier > 1.0 && (
                      <span className="ml-1.5 font-semibold tabular-nums text-accent-blue">{mult(r.multiplier, tr)}</span>
                    )}
                  </span>
                  {r.pick ? (
                    <>
                      <span className="line-clamp-2 text-sm font-medium text-text-primary">{name}</span>
                      {state === "upcoming" && <InjuryTag injury={sp.injuryOf(r.player)} tr={tr} />}
                      <span className="block text-xs tabular-nums text-text-tertiary">
                        {r.player ? `${r.player.team} ${matchup(r.player.team, game)}` : ""}
                        {state === "upcoming" && game ? ` · ${tipTime(game.start_utc, tr)}` : ""}
                      </span>
                    </>
                  ) : (
                    <span className="block text-sm text-text-tertiary">{tr ? "Oyuncu seç" : "Choose a player"}</span>
                  )}
                </span>
              </button>
              {r.pick && (
                <div className="w-16 shrink-0 text-right">
                  <p className="text-sm font-semibold tabular-nums text-text-primary">
                    {r.value ?? "-"}
                    <span className="font-normal text-text-tertiary">/{r.target}</span>
                  </p>
                  {tone ? (
                    <p className={`inline-flex items-center gap-1 text-xs font-medium ${tone.text}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden />
                      {tr ? tone.tr : tone.en}
                    </p>
                  ) : (
                    <div className="ml-auto mt-1 h-1 w-12 rounded-full bg-background-tertiary" aria-hidden />
                  )}
                </div>
              )}
              {r.pick &&
                (r.status === "hit" ? (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center text-status-success-text sm:h-8 sm:w-8">
                    <Check size={16} strokeWidth={1.5} aria-label={tr ? "Tuttu" : "Hit"} />
                  </span>
                ) : locked ? (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center text-text-tertiary sm:h-8 sm:w-8">
                    <Lock size={14} strokeWidth={1.5} aria-label={tr ? "Kilitli" : "Locked"} />
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={pending === r.stat}
                    onClick={() => remove(r.stat)}
                    aria-label={tr ? `${label}: ${name} çıkar` : `${label}: remove ${name}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded text-text-tertiary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-50 sm:h-8 sm:w-8"
                  >
                    <X size={16} strokeWidth={1.5} />
                  </button>
                ))}
            </li>
          );
        })}
      </ul>
      <p className="border-t border-border-light px-5 py-3 text-xs tabular-nums text-text-tertiary">
        {STAT_PRIZES.map((p) => (tr ? `${p.hits}/4: ${p.coins}+ coin` : `${p.hits}/4: ${p.coins}+ coins`)).join(" · ")}
        {tr ? " · çarpanla 4x'e kadar · 2/4 ve altı: ödül yok" : " · up to 4x with rarity · 2/4 or fewer: no prize"}
      </p>
    </Card>
  );
}

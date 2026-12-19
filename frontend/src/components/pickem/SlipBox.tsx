import { useEffect, useId, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, Layers, Trash2, X } from "lucide-react";
import { Button } from "../common";
import TeamLogo from "../TeamLogo";
import { MAX_SLIP_LEGS, fmtLine } from "../../api/pickem";
import { getTeamShortName } from "../../lib/nbaTeams";
import { openSignIn } from "../../lib/auth";
import { MIN_STAKE } from "./useGamePick";
import type { SlipState } from "./useSlip";

const QUICK_STAKES = [10, 50, 100, 500, 1000, 5000];

const SLIP_ERRORS: Record<string, [string, string]> = {
  closed: ["Kuponda başlamış bir maç var; onu çıkarıp tekrar dene.", "A game in your slip has started; remove it and retry."],
  unknown: ["Seçilen maçlardan biri oyunda bulunamadı.", "One of the selected games is not available yet."],
  "no-odds": ["Seçilen maçlardan biri için henüz oran yok.", "One of the selected games has no odds yet."],
  "min-stake": ["En az 5 coin oynanmalı.", "Minimum stake is 5 coins."],
  "max-stake": ["En fazla 20.000 coin oynanabilir.", "Maximum stake is 20,000 coins."],
  coins: ["Yeterli coin yok.", "Not enough coins."],
  exists: ["Bu maça zaten tekli tahmin yaptın.", "You already placed a single pick on this game."],
  "other-market": ["Bu maça diğer marketten tahminin var; maç başına tek bahis alınabilir.", "You already picked the other market on this game."],
  "dup-game": ["Aynı maça birden fazla bahis eklenemez.", "Only one selection per game is allowed."],
  "min-legs": ["Kupon için en az 2 maç gerekir.", "A slip requires at least 2 games."],
  "max-legs": ["Kuponda en fazla 20 maç olabilir.", "Maximum 20 games per slip."],
};

/**
 * Floating bottom-right chatbox-style prediction slip: collapses to a compact bar showing the
 * selection count and live combined odds, and expands on click to review legs, enter a stake,
 * and confirm a single pick or multi-game slip.
 */
export function SlipBox({
  slip,
  tr,
  onOpenMine,
}: {
  slip: SlipState;
  tr: boolean;
  onOpenMine?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const stakeId = useId();
  const hintId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const locale = tr ? "tr-TR" : "en-US";
  const fmtInt = (n: number) => n.toLocaleString(locale);
  const fmtOdds = (o: number) =>
    `${o.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;

  const count = slip.legs.length;

  return (
    <aside
      aria-label={tr ? "Tahmin kuponu" : "Prediction slip"}
      className={
        open
          ? "fixed bottom-16 left-3 right-3 z-dropdown sm:left-auto sm:right-4 sm:w-96 lg:bottom-5 lg:right-6"
          : "fixed bottom-16 right-4 z-dropdown lg:bottom-5 lg:right-6"
      }
    >
      <div className="overflow-hidden rounded border border-border bg-background-primary shadow-md">
        {/* Chatbox header / collapsed toggle bar */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={panelId}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
          >
            <Layers
              size={16}
              strokeWidth={1.5}
              className={`shrink-0 ${count > 0 ? "text-accent-blue" : "text-text-secondary"}`}
              aria-hidden="true"
            />
            <span className="text-sm font-semibold text-text-primary">{tr ? "Kupon" : "Slip"}</span>
            <span
              className={`rounded-sm px-1.5 py-0.5 text-xs font-medium tabular-nums ${
                count > 0 ? "bg-accent-blue-50 text-accent-blue-800" : "text-text-tertiary"
              }`}
            >
              {count}/{MAX_SLIP_LEGS}
            </span>
            {count > 0 && slip.totalOdds != null && (
              <span className="ml-auto pr-1 text-sm font-semibold tabular-nums text-accent-blue">
                {fmtOdds(slip.totalOdds)}
              </span>
            )}
            <span className={`shrink-0 text-text-tertiary ${count === 0 ? "ml-auto" : ""}`} aria-hidden="true">
              {open ? <ChevronDown size={16} strokeWidth={1.5} /> : <ChevronUp size={16} strokeWidth={1.5} />}
            </span>
          </button>

          {open && count > 0 && (
            <button
              type="button"
              onClick={slip.clear}
              aria-label={tr ? "Kuponu temizle" : "Clear slip"}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-text-tertiary transition-colors hover:bg-background-tertiary hover:text-status-error-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
            >
              <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </div>

        {!open && slip.limitNotice && (
          <p role="status" aria-live="polite" className="border-t border-border-light px-3.5 py-1.5 text-xs text-status-warning-text">
            {tr ? `En fazla ${MAX_SLIP_LEGS} maç eklenebilir.` : `Maximum ${MAX_SLIP_LEGS} games per slip.`}
          </p>
        )}

        {/* Collapsible body */}
        {open && (
          <div id={panelId} className="border-t border-border-light">
            {slip.lastSuccess && count === 0 ? (
              <div className="space-y-3 px-3.5 py-4" role="status" aria-live="polite">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 size={18} strokeWidth={1.5} className="mt-0.5 shrink-0 text-status-success-text" aria-hidden="true" />
                  <div className="min-w-0 space-y-0.5 text-sm">
                    <p className="font-medium text-text-primary">
                      {slip.lastSuccess.count > 1
                        ? tr
                          ? `${slip.lastSuccess.count} maçlık kupon onaylandı`
                          : `${slip.lastSuccess.count}-game slip confirmed`
                        : tr
                          ? "Tahmin onaylandı"
                          : "Pick confirmed"}
                    </p>
                    <p className="text-xs tabular-nums text-text-secondary">
                      {fmtInt(slip.lastSuccess.stake)} coin · {fmtOdds(slip.lastSuccess.totalOdds)} ·{" "}
                      {tr ? "Olası" : "Pays"} {fmtInt(slip.lastSuccess.payout)} coin
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {onOpenMine && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        slip.dismissSuccess();
                        setOpen(false);
                        onOpenMine();
                      }}
                    >
                      {tr ? "Tahminlerime git" : "View my picks"}
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={slip.dismissSuccess}>
                    {tr ? "Yeni kupon" : "New slip"}
                  </Button>
                </div>
              </div>
            ) : count === 0 ? (
              <div className="px-3.5 py-4 text-xs text-text-secondary">
                {tr
                  ? "Maç kartlarındaki Kazanan veya Handikap oranlarına tıklayarak kupon oluştur. Her maçtan yalnızca bir bahis seçilebilir (en fazla 20 maç)."
                  : "Tap Winner or Handicap odds on game cards to build a slip. Only one market per game is allowed (up to 20 games)."}
              </div>
            ) : (
              <>
                <ul className="max-h-64 divide-y divide-border-light overflow-y-auto" role="list">
                  {slip.legs.map((leg) => {
                    const teamName = getTeamShortName(leg.pick, leg.pick);
                    const opp = leg.pick === leg.home ? leg.away : leg.home;
                    const marketLabel =
                      leg.market === "spread"
                        ? tr
                          ? "Handikap"
                          : "Handicap"
                        : tr
                          ? "Kazanan"
                          : "Winner";
                    const pickLine = leg.market === "spread" && leg.liveLine != null ? ` ${fmtLine(leg.liveLine)}` : "";
                    return (
                      <li key={leg.gameId} className="flex items-center gap-2.5 px-3.5 py-2.5">
                        <TeamLogo abbr={leg.pick} name={teamName} size={20} className="shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-text-primary">
                            {teamName}
                            {pickLine && <span className="ml-1 tabular-nums text-accent-blue">{pickLine}</span>}
                          </p>
                          <p className="truncate text-xs text-text-tertiary">
                            {marketLabel} · {leg.pick === leg.home ? "vs" : "@"} {getTeamShortName(opp, opp)}
                            {leg.started && (
                              <span className="ml-1.5 font-medium text-status-error-text">
                                {tr ? "Başladı" : "Started"}
                              </span>
                            )}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-text-primary">
                          {leg.liveOdds != null ? fmtOdds(leg.liveOdds) : "-"}
                        </span>
                        <button
                          type="button"
                          onClick={() => slip.removeLeg(leg.gameId)}
                          aria-label={tr ? `${teamName} kupondan çıkar` : `Remove ${teamName} from slip`}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-text-tertiary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                        >
                          <X size={14} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {slip.limitNotice && (
                  <p role="status" aria-live="polite" className="border-t border-border-light px-3.5 py-2 text-xs text-status-warning-text">
                    {tr ? `Kuponda en fazla ${MAX_SLIP_LEGS} maç olabilir.` : `A slip can include at most ${MAX_SLIP_LEGS} games.`}
                  </p>
                )}

                {slip.singleAlreadyPicked && (
                  <p role="status" aria-live="polite" className="border-t border-border-light px-3.5 py-2 text-xs text-text-secondary">
                    {tr
                      ? "Bu maça tekli tahminin var. Kupon oluşturmak için en az 1 maç daha ekle."
                      : "You already have a single pick on this game. Add at least 1 more game to place a slip."}
                  </p>
                )}

                <form
                  className="space-y-2.5 border-t border-border-light px-3.5 py-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!slip.signedIn) {
                      openSignIn();
                      return;
                    }
                    void slip.submit();
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-text-secondary">
                      {count > 1
                        ? tr
                          ? `Toplam oran (${count} maç)`
                          : `Total odds (${count} games)`
                        : tr
                          ? "Oran"
                          : "Odds"}
                    </span>
                    <span className="text-base font-semibold tabular-nums text-accent-blue">
                      {slip.totalOdds != null ? fmtOdds(slip.totalOdds) : "-"}
                    </span>
                  </div>

                  {slip.signedIn && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor={stakeId} className="text-xs font-medium text-text-secondary">
                          {tr ? "Coin miktarı" : "Stake"}
                        </label>
                        <input
                          id={stakeId}
                          type="number"
                          inputMode="numeric"
                          min={MIN_STAKE}
                          max={slip.maxStake}
                          step={1}
                          value={slip.stakeText}
                          onChange={(e) => slip.setStakeText(e.target.value)}
                          aria-describedby={hintId}
                          className="h-9 w-24 rounded-sm border border-border bg-background-primary px-2 text-right text-sm tabular-nums text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={tr ? "Hazır miktarlar" : "Quick amounts"}>
                        {QUICK_STAKES.filter((v) => v <= slip.maxStake).map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => slip.setStakeText(String(v))}
                            aria-pressed={slip.stake === v}
                            className={`h-8 rounded-sm border px-2 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
                              slip.stake === v
                                ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
                                : "border-border text-text-secondary hover:border-accent-blue hover:text-text-primary"
                            }`}
                          >
                            {fmtInt(v)}
                          </button>
                        ))}
                        {slip.balance != null && slip.balance > 0 && (
                          <button
                            type="button"
                            onClick={() => slip.setStakeText(String(slip.maxStake))}
                            aria-pressed={slip.stake === slip.maxStake}
                            className={`h-8 rounded-sm border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
                              slip.stake === slip.maxStake
                                ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
                                : "border-border text-text-secondary hover:border-accent-blue hover:text-text-primary"
                            }`}
                          >
                            {slip.balance > slip.maxStake ? (tr ? "Maks" : "Max") : tr ? "Tümü" : "Max"}
                          </button>
                        )}
                      </div>

                      <div id={hintId} className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                        <span className="text-text-secondary">
                          {slip.potentialPayout != null ? (
                            <>
                              {tr ? "Olası kazanç" : "Pays"}{" "}
                              <span className="font-semibold text-text-primary">{fmtInt(slip.potentialPayout)} coin</span>
                            </>
                          ) : tr ? (
                            `${fmtInt(MIN_STAKE)} ile ${fmtInt(slip.maxStake)} arası`
                          ) : (
                            `From ${fmtInt(MIN_STAKE)} to ${fmtInt(slip.maxStake)}`
                          )}
                        </span>
                        {slip.balance != null && (
                          <span className="text-text-tertiary">
                            {tr ? "Bakiye" : "Balance"} {fmtInt(slip.balance)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {slip.errorCode && (
                    <p role="alert" className="text-xs text-status-error-text">
                      {SLIP_ERRORS[slip.errorCode]
                        ? SLIP_ERRORS[slip.errorCode][tr ? 0 : 1]
                        : tr
                          ? "Kupon kaydedilemedi."
                          : "Slip was not saved."}
                    </p>
                  )}

                  {slip.signedIn ? (
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      className="w-full"
                      disabled={!slip.canSubmit}
                    >
                      {slip.pending
                        ? tr
                          ? "Kaydediliyor..."
                          : "Confirming..."
                        : count > 1
                          ? tr
                            ? `Kuponu onayla (${count} maç)`
                            : `Confirm slip (${count} games)`
                          : tr
                            ? "Tahmini onayla"
                            : "Confirm pick"}
                    </Button>
                  ) : (
                    <Button type="button" variant="primary" size="sm" className="w-full" onClick={() => openSignIn()}>
                      {tr ? "Giriş yap ve onayla" : "Sign in to confirm"}
                    </Button>
                  )}

                  <p className="text-xs text-text-tertiary">
                    {tr ? "Onaydan sonra değiştirilemez." : "Final once confirmed."}
                  </p>
                </form>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

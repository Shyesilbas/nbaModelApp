import { X } from "lucide-react";
import { Button } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { fmtLine, pickPayout } from "../../api/pickem";
import { MIN_STAKE, type GamePick } from "./useGamePick";
import { TR_TZ } from "../../lib/dates";

const ERRORS: Record<string, [string, string]> = {
  closed: ["Maç başladı, tahminler kapandı.", "The game has started; picks are closed."],
  unknown: ["Bu maç oyuna henüz eklenmedi.", "This game is not in the game yet."],
  "no-odds": ["Bu maç için henüz oran yok.", "No odds for this game yet."],
  "min-stake": ["Maç başı en az 5 coin oynanmalı.", "Minimum stake is 5 coins per pick."],
  "max-stake": ["Maç başı en fazla 20.000 coin oynanabilir.", "Maximum stake is 20,000 coins per pick."],
  coins: ["Yeterli coin yok.", "Not enough coins."],
  "other-market": ["Bu maça diğer marketten tahminin var; maç başına tek bahis alınabilir.", "You already picked the other market on this game."],
  exists: ["Bu maça zaten tahmin yaptın.", "You already picked this game."],
};

const stop = (e: React.SyntheticEvent) => e.stopPropagation();
const QUICK_STAKES = [10, 50, 100, 500, 1000, 5000];

function useFmt() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const locale = tr ? "tr-TR" : "en-US";
  const dateTimeFmt = new Intl.DateTimeFormat(locale, {
    timeZone: TR_TZ,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return {
    tr,
    odds: (o: number) => `${o.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`,
    int: (n: number) => n.toLocaleString(locale),
    pct: (p: number) => `%${Math.round(p * 100)}`,
    pickedAt: (iso?: string | null) => {
      if (!iso) return null;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) ? dateTimeFmt.format(new Date(ms)) : null;
    },
  };
}

/**
 * Below the team rows: the model's win split before tip-off, the stake form after choosing a team,
 * and the placed pick with its payout or result.
 */
export function PickPanel({ gp, showSplit = true, inline = false }: { gp: GamePick; showSplit?: boolean; inline?: boolean }) {
  const f = useFmt();
  if (!gp.valid) return null;
  const { bet } = gp;
  // "GSW +2.5" for a handicap, the team alone for a winner pick.
  const label = (team: string, line: number | null | undefined) => (line == null ? team : `${team} ${fmtLine(line)}`);

  if (bet) {
    const payout = pickPayout(bet.stake, bet.odds);
    const right = gp.betWon;
    const pickedAt = f.pickedAt(bet.created_at);
    return (
      <div onClick={stop} className="space-y-1 text-xs">
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 text-text-secondary">
            {gp.market === "spread" ? (f.tr ? "Handikap" : "Handicap") : f.tr ? "Tahminin" : "Your pick"}{" "}
            <span className="font-medium text-text-primary">{label(bet.pick, bet.line)}</span>
            <span className="tabular-nums">
              {" · "}
              {f.int(bet.stake)} coin · {f.odds(bet.odds)}
            </span>
          </span>
          {right == null ? (
            gp.final ? (
              <span className="shrink-0 text-text-tertiary">{f.tr ? "Sonuç işleniyor" : "Paying out"}</span>
            ) : (
              <span className="shrink-0 tabular-nums text-text-secondary">
                {f.tr ? "Kazanırsan" : "Pays"} <span className="font-semibold text-text-primary">{f.int(payout)}</span>
              </span>
            )
          ) : (
            <span className={`shrink-0 font-semibold tabular-nums ${right ? "text-status-success-text" : "text-status-error-text"}`}>
              {right ? `+${f.int(payout - bet.stake)}` : `-${f.int(bet.stake)}`} coin
            </span>
          )}
        </div>
        {pickedAt && (
          <p className="tabular-nums text-text-tertiary">
            {f.tr ? `Tahmin zamanı: ${pickedAt}` : `You picked at ${pickedAt}`}
          </p>
        )}
      </div>
    );
  }

  if (gp.started) return null;

  if (!gp.priced) {
    return <p className="text-xs text-text-tertiary">{f.tr ? "Oranlar henüz açılmadı" : "Odds not open yet"}</p>;
  }

  const awayProb = 1 - (gp.homeProb ?? 0.5);
  const chosenOdds = gp.chosen ? gp.oddsOf(gp.chosen) : null;

  return (
    <div onClick={stop} className="space-y-3">
      {showSplit && gp.market === "ml" && gp.homeProb != null && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs tabular-nums text-text-tertiary">
            <span>
              {gp.away} {f.pct(awayProb)}
            </span>
            <span>{f.tr ? "Model" : "Model"}</span>
            <span>
              {f.pct(gp.homeProb ?? 0)} {gp.home}
            </span>
          </div>
          <div className="flex h-1 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            <span className="h-full rounded-full bg-text-secondary" style={{ width: `${awayProb * 100}%` }} />
            <span className="h-full flex-1 rounded-full bg-border" />
          </div>
        </div>
      )}

      {gp.chosen && chosenOdds != null && gp.signedIn && (
        <form
          className={`space-y-2 ${inline ? "" : "border-t border-border-light pt-3"}`}
          onSubmit={(e) => {
            e.preventDefault();
            void gp.submit();
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <label className="shrink-0 text-xs font-medium text-text-secondary" htmlFor={`stake-${gp.market}-${gp.gameId}`}>
              {label(gp.chosen, gp.lineOf(gp.chosen))}
            </label>
            <input
              id={`stake-${gp.market}-${gp.gameId}`}
              type="number"
              inputMode="numeric"
              min={MIN_STAKE}
              max={gp.maxStake}
              step={1}
              value={gp.stakeText}
              onChange={(e) => gp.setStakeText(e.target.value)}
              aria-label={`${label(gp.chosen, gp.lineOf(gp.chosen))} ${f.tr ? "için coin" : "coins"}`}
              className="h-10 w-20 shrink-0 rounded-sm border border-border bg-background-primary px-2 text-right text-sm tabular-nums text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8"
            />
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label={f.tr ? "Hazır miktarlar" : "Quick amounts"}>
              {QUICK_STAKES.filter((v) => v <= gp.maxStake).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => gp.setStakeText(String(v))}
                  aria-pressed={gp.stake === v}
                  className={`h-10 rounded-sm border px-2.5 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 ${
                    gp.stake === v
                      ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
                      : "border-border text-text-secondary hover:border-accent-blue hover:text-text-primary"
                  }`}
                >
                  {f.int(v)}
                </button>
              ))}
              {gp.balance != null && gp.balance > 0 && (
                <button
                  type="button"
                  onClick={() => gp.setStakeText(String(gp.maxStake))}
                  aria-pressed={gp.stake === gp.maxStake}
                  className={`h-10 rounded-sm border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 ${
                    gp.stake === gp.maxStake
                      ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
                      : "border-border text-text-secondary hover:border-accent-blue hover:text-text-primary"
                  }`}
                >
                  {gp.balance > gp.maxStake ? (f.tr ? "Maks" : "Max") : f.tr ? "Tümü" : "Max"}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1">
              <Button type="submit" variant="primary" size="sm" className="h-10 sm:h-8" disabled={!gp.stakeValid || gp.pending}>
                {gp.pending ? "..." : f.tr ? "Onayla" : "Confirm"}
              </Button>
              <button
                type="button"
                onClick={gp.cancel}
                aria-label={f.tr ? "Vazgeç" : "Cancel"}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm text-text-tertiary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 sm:w-8"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>
          </div>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-text-tertiary">
            <span>
              {gp.stakeValid ? (
                f.tr ? (
                  <>
                    Kazanırsan <span className="font-medium text-text-primary">{f.int(Math.floor(gp.stake * chosenOdds))} coin</span>
                  </>
                ) : (
                  <>
                    Pays <span className="font-medium text-text-primary">{f.int(Math.floor(gp.stake * chosenOdds))} coins</span>
                  </>
                )
              ) : f.tr ? (
                `${f.int(MIN_STAKE)} ile ${f.int(gp.maxStake)} arası`
              ) : (
                `From ${f.int(MIN_STAKE)} to ${f.int(gp.maxStake)}`
              )}
            </span>
            {gp.balance != null && (
              <span>
                {"· "}
                {f.tr ? "Bakiye" : "Balance"} {f.int(gp.balance)}
              </span>
            )}
            <span>
              {"· "}
              {f.tr ? "Onaydan sonra değiştirilemez." : "Final once confirmed."}
            </span>
          </p>
        </form>
      )}

      {gp.errorCode && (
        <p className="text-xs text-status-error-text">
          {ERRORS[gp.errorCode] ? ERRORS[gp.errorCode][f.tr ? 0 : 1] : f.tr ? "Tahmin kaydedilemedi." : "Pick was not saved."}
        </p>
      )}
    </div>
  );
}

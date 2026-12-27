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

const QUICK_STAKES = [10, 50, 100];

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
    pickedAt: (iso?: string | null) => {
      if (!iso) return null;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) ? dateTimeFmt.format(new Date(ms)) : null;
    },
  };
}

/** Under the odds buttons: the stake form after choosing a side, or the placed pick with its result. */
export function PickPanel({ gp }: { gp: GamePick }) {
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
      <div className="space-y-1 text-xs">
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

  const chosenOdds = gp.chosen ? gp.oddsOf(gp.chosen) : null;
  const quick = QUICK_STAKES.filter((v) => v < gp.maxStake);
  const stakeButton = (value: number, text: string) => (
    <button
      key={text}
      type="button"
      onClick={() => gp.setStakeText(String(value))}
      aria-pressed={gp.stake === value}
      className={`h-10 flex-1 rounded text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
        gp.stake === value ? "bg-primary text-text-inverse" : "bg-background-tertiary text-text-primary hover:bg-border"
      }`}
    >
      {text}
    </button>
  );
  const pays = f.int(Math.floor(gp.stake * (chosenOdds ?? 0)));

  return (
    <div className="space-y-3">
      {gp.chosen && chosenOdds != null && gp.signedIn && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void gp.submit();
          }}
        >
          <div className="flex gap-1.5" role="group" aria-label={f.tr ? "Hazır miktarlar" : "Quick amounts"}>
            {quick.map((v) => stakeButton(v, f.int(v)))}
            {gp.balance != null && gp.balance >= MIN_STAKE && stakeButton(gp.maxStake, gp.balance > gp.maxStake ? (f.tr ? "Maks" : "Max") : f.tr ? "Tümü" : "All")}
          </div>
          <label className="flex items-center justify-between gap-3 text-xs text-text-secondary">
            {f.tr ? "Başka miktar" : "Other amount"}
            <input
              type="number"
              inputMode="numeric"
              min={MIN_STAKE}
              max={gp.maxStake}
              step={1}
              value={gp.stakeText}
              onChange={(e) => gp.setStakeText(e.target.value)}
              className="h-10 w-28 rounded border border-border bg-background-page px-3 text-right text-sm tabular-nums text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
            />
          </label>
          <Button type="submit" size="lg" className="w-full tabular-nums" disabled={!gp.stakeValid} isLoading={gp.pending}>
            {gp.stakeValid
              ? f.tr
                ? `${f.int(gp.stake)} coin oyna, ${pays} kazan`
                : `Stake ${f.int(gp.stake)}, win ${pays} coins`
              : f.tr
                ? `${f.int(MIN_STAKE)} ile ${f.int(gp.maxStake)} arası`
                : `From ${f.int(MIN_STAKE)} to ${f.int(gp.maxStake)}`}
          </Button>
          <p className="text-xs tabular-nums text-text-secondary">
            {gp.balance != null && (f.tr ? `Bakiyen ${f.int(gp.balance)} coin. ` : `You have ${f.int(gp.balance)} coins. `)}
            {f.tr ? "Onayladıktan sonra değişmez." : "Final once confirmed."}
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

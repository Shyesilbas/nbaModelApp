import { forwardRef, useDeferredValue, useMemo, useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import { Button, Card, Input, SegmentedControl } from "../common";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import InjuryTag from "../draft/InjuryTag";
import { STAT_KEYS, STAT_TARGET, type StatKey, type StatPoolPlayer } from "../../api/statPick";
import { matchup, num, tipTime } from "../draft/format";
import { STAT_NAME, TARGET_LABEL } from "./labels";
import type { StatPickState } from "./useStatPick";

const PAGE = 30;

interface Props {
  sp: StatPickState;
  active: StatKey;
  onActive: (stat: StatKey) => void;
  tr: boolean;
}

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Players of the day's games that have not started, best average for the chosen target first. */
const PlayerPicker = forwardRef<HTMLElement, Props>(function PlayerPicker({ sp, active, onActive, tr }, ref) {
  const { pool, gameById, gameState, pickedFor, cooldownByPlayer, rows, pending, choose } = sp;
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const [shown, setShown] = useState(PAGE);
  const target = STAT_TARGET[active];
  const currentPick = rows.find((r) => r.stat === active)?.pick;

  const list = useMemo(() => {
    const q = fold(deferred.trim());
    const avg = (p: StatPoolPlayer) => p.avg[active] ?? -1;
    return pool
      .filter((p) => gameState(p.game_id) === "upcoming" && (!q || fold(p.name).includes(q) || p.team.toLowerCase() === q))
      .sort((a, b) => avg(b) - avg(a) || a.name.localeCompare(b.name));
  }, [pool, deferred, active, gameState]);

  const statName = STAT_NAME[active][tr ? 0 : 1];

  return (
    <section ref={ref} className="scroll-mt-20 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-semibold text-text-primary">
          {tr ? "Oyuncu seç" : "Choose a player"}{" "}
          <span className="text-sm font-normal text-text-tertiary">{TARGET_LABEL[active][tr ? 0 : 1]}</span>
        </h2>
        <SegmentedControl
          ariaLabel={tr ? "Hedef" : "Target"}
          value={active}
          onChange={(k) => {
            onActive(k);
            setShown(PAGE);
          }}
          items={STAT_KEYS.map((k) => ({ id: k, label: STAT_NAME[k][tr ? 0 : 1] }))}
        />
      </div>
      <Input
        placeholder={tr ? "Oyuncu veya takım ara" : "Search player or team"}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setShown(PAGE);
        }}
        leftIcon={<Search size={16} strokeWidth={1.5} />}
        aria-label={tr ? "Oyuncu veya takım ara" : "Search player or team"}
      />

      <Card padding="none">
        <div className="flex items-center justify-between border-b border-border-light bg-background-secondary px-4 py-2.5 text-xs text-text-tertiary">
          <span>{tr ? "Oyuncu" : "Player"}</span>
          <span className="pr-14">{tr ? `${statName} ort.` : `${statName} avg`}</span>
        </div>
        <ul className="divide-y divide-border-light">
          {list.slice(0, shown).map((p) => {
            const game = gameById.get(p.game_id);
            const usedFor = pickedFor.get(p.player_id);
            const isPick = usedFor === active;
            const cooldownDate = !isPick ? cooldownByPlayer.get(p.player_id) : undefined;
            const onCooldown = Boolean(cooldownDate);
            const avg = p.avg[active];
            return (
              <li key={p.player_id} className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${isPick ? "bg-accent-blue-50" : ""}`}>
                <div className="relative shrink-0">
                  <PlayerPhoto playerId={p.player_id} name={p.name} size={40} />
                  <span className="absolute -bottom-1 -right-1 rounded-full bg-background-primary p-0.5">
                    <TeamLogo abbr={p.team} size={16} />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-text-primary">
                    {p.name}
                    <InjuryTag injury={sp.injuryOf(p)} tr={tr} />
                  </p>
                  <p className="text-xs tabular-nums text-text-tertiary">
                    {p.team} {matchup(p.team, game)} · {game ? tipTime(game.start_utc, tr) : ""}
                    {usedFor && !isPick && <span className="text-accent-blue"> · {TARGET_LABEL[usedFor][tr ? 0 : 1]}</span>}
                    {onCooldown && !usedFor && (
                      <span className="text-text-secondary"> · {tr ? "Son 3 günde seçildi" : "Used in last 3 days"}</span>
                    )}
                  </p>
                </div>
                <span
                  className={`w-12 shrink-0 text-right text-sm font-semibold tabular-nums ${avg != null && avg >= target ? "text-accent-blue" : "text-text-primary"}`}
                >
                  {avg == null ? "-" : num(avg, tr)}
                </span>
                {isPick ? (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center text-accent-blue sm:h-8 sm:w-8">
                    <Check size={16} strokeWidth={1.5} aria-label={tr ? "Seçildi" : "Picked"} />
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={pending != null || Boolean(usedFor) || onCooldown}
                    onClick={() => choose(active, p)}
                    aria-label={tr ? `${p.name}: ${TARGET_LABEL[active][0]} için seç` : `Pick ${p.name} for ${TARGET_LABEL[active][1]}`}
                    title={
                      usedFor
                        ? tr
                          ? "Başka hedefte seçili"
                          : "Picked for another target"
                        : onCooldown
                          ? tr
                            ? "Son 3 günde seçildi"
                            : "Used in the last 3 days"
                          : undefined
                    }
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-border bg-background-primary text-text-secondary transition-colors hover:border-accent-blue hover:text-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:w-8"
                  >
                    <Plus size={16} strokeWidth={1.5} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {list.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-text-secondary">
            {query
              ? tr
                ? "Bu aramaya uyan oyuncu yok."
                : "No players match this search."
              : tr
                ? "Bu günün bütün maçları başladı."
                : "Every game of this day has started."}
          </p>
        )}
      </Card>
      {list.length > shown && (
        <Button variant="secondary" className="w-full" onClick={() => setShown((n) => n + PAGE)}>
          {tr ? `${list.length - shown} oyuncu daha` : `${list.length - shown} more players`}
        </Button>
      )}
      {currentPick && (
        <p className="text-xs text-text-tertiary">
          {tr
            ? "Başka bir oyuncu seçersen bu hedefteki seçimin onunla değişir (maçı başlamadıysa)."
            : "Choosing another player replaces your pick for this target (if his game has not started)."}
        </p>
      )}
    </section>
  );
});

export default PlayerPicker;

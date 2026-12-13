import { forwardRef, useDeferredValue, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Plus, Search } from "lucide-react";
import { Button, Card, Input, SegmentedControl } from "../common";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import InjuryTag from "../draft/InjuryTag";
import { STAT_KEYS, STAT_TARGET, statPickMultiplier, type StatKey, type StatPoolPlayer } from "../../api/statPick";
import { mult, num } from "../draft/format";
import { matchupText, tipTime } from "../../lib/dates";
import { STAT_NAME, TARGET_LABEL } from "./labels";
import type { StatPickState } from "./useStatPick";
import { foldText } from "../../lib/names";

const PAGE = 30;

interface Props {
  sp: StatPickState;
  active: StatKey;
  onActive: (stat: StatKey) => void;
  tr: boolean;
}

type SortKey = "avg" | "mult";
type SortDir = "desc" | "asc";

const fold = foldText;

/** Players of the day's games that have not started, sortable by average or rarity multiplier. */
const PlayerPicker = forwardRef<HTMLElement, Props>(function PlayerPicker({ sp, active, onActive, tr }, ref) {
  const { pool, gameById, gameState, pickedFor, rows, pending, choose } = sp;
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "avg", dir: "desc" });
  const [shown, setShown] = useState(PAGE);
  const target = STAT_TARGET[active];
  const currentPick = rows.find((r) => r.stat === active)?.pick;

  const toggleSort = (key: SortKey) => {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
    setShown(PAGE);
  };

  const list = useMemo(() => {
    const q = fold(deferred.trim());
    const avg = (p: StatPoolPlayer) => p.avg[active] ?? -1;
    const rarity = (p: StatPoolPlayer) => statPickMultiplier(active, p.avg[active]);
    const dir = sort.dir === "desc" ? 1 : -1;
    return pool
      .filter((p) => gameState(p.game_id) === "upcoming" && (!q || fold(p.name).includes(q) || p.team.toLowerCase() === q))
      .sort((a, b) => {
        if (sort.key === "mult") {
          return dir * (rarity(b) - rarity(a)) || avg(b) - avg(a) || a.name.localeCompare(b.name);
        }
        return dir * (avg(b) - avg(a)) || a.name.localeCompare(b.name);
      });
  }, [pool, deferred, active, gameState, sort]);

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

      <Card padding="none" className="overflow-hidden">
        <div className="overflow-y-auto" style={{ maxHeight: "min(74vh, 46rem)" }}>
          <div className="sticky top-0 z-sticky flex items-center justify-between border-b border-border-light bg-background-secondary px-4 py-2.5 text-xs text-text-tertiary">
          <span>{tr ? "Oyuncu" : "Player"}</span>
          <div className="flex items-center gap-3 pr-14">
            <button
              type="button"
              onClick={() => toggleSort("avg")}
              aria-pressed={sort.key === "avg"}
              className={`inline-flex w-16 items-center justify-end gap-1 rounded-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
                sort.key === "avg" ? "text-text-primary" : "hover:text-text-primary"
              }`}
            >
              <span>{tr ? `${statName} ort.` : `${statName} avg`}</span>
              {sort.key === "avg" &&
                (sort.dir === "desc" ? <ArrowDown size={12} strokeWidth={1.5} aria-hidden /> : <ArrowUp size={12} strokeWidth={1.5} aria-hidden />)}
            </button>
            <button
              type="button"
              onClick={() => toggleSort("mult")}
              aria-pressed={sort.key === "mult"}
              className={`inline-flex w-14 items-center justify-end gap-1 rounded-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
                sort.key === "mult" ? "text-text-primary" : "hover:text-text-primary"
              }`}
            >
              <span>{tr ? "Çarpan" : "Mult"}</span>
              {sort.key === "mult" &&
                (sort.dir === "desc" ? <ArrowDown size={12} strokeWidth={1.5} aria-hidden /> : <ArrowUp size={12} strokeWidth={1.5} aria-hidden />)}
            </button>
          </div>
        </div>
        <ul className="divide-y divide-border-light">
          {list.slice(0, shown).map((p) => {
            const game = gameById.get(p.game_id);
            const usedFor = pickedFor.get(p.player_id);
            const isPick = usedFor === active;
            const avg = p.avg[active];
            const rarity = statPickMultiplier(active, avg);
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
                    {p.team} {matchupText(p.team, game?.home, game?.away)} · {game ? tipTime(game.start_utc, tr) : ""}
                    {usedFor && !isPick && <span className="text-accent-blue"> · {TARGET_LABEL[usedFor][tr ? 0 : 1]}</span>}
                  </p>
                </div>
                <span
                  className={`w-12 shrink-0 text-right text-sm font-semibold tabular-nums ${avg != null && avg >= target ? "text-text-primary" : "text-text-secondary"}`}
                >
                  {avg == null ? "-" : num(avg, tr)}
                </span>
                <span
                  className={`w-11 shrink-0 text-right text-xs font-semibold tabular-nums ${rarity > 1.0 ? "text-accent-blue" : "text-text-tertiary"}`}
                >
                  {mult(rarity, tr)}
                </span>
                {isPick ? (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center text-accent-blue sm:h-8 sm:w-8">
                    <Check size={16} strokeWidth={1.5} aria-label={tr ? "Seçildi" : "Picked"} />
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={pending != null || Boolean(usedFor)}
                    onClick={() => choose(active, p)}
                    aria-label={tr ? `${p.name}: ${TARGET_LABEL[active][0]} için seç` : `Pick ${p.name} for ${TARGET_LABEL[active][1]}`}
                    title={usedFor ? (tr ? "Başka hedefte seçili" : "Picked for another target") : undefined}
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
        </div>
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

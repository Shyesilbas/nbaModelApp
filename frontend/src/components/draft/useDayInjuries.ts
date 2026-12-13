import { useEffect, useState } from "react";
import { loadPrivateApiFresh } from "../../lib/dataCache";
import { CURRENT_SEASON } from "../../lib/constants";
import { normName } from "../../lib/names";

/** One player's line in the official injury report of a game day. */
export interface PlayerInjury {
  status: string;
  reason: string;
}

type InjuryPayload = { players?: { team: string; player_name: string; player_id?: number | null; status: string; reason: string }[] };

/**
 * The official injury report of US game date `day`, reloaded when `refreshKey` changes. Returns a
 * lookup by NBA id, else by team and name (the report carries no id for some players).
 */
export function useDayInjuries(day: string, refreshKey: number) {
  const key = `${day}|${refreshKey}`;
  const [data, setData] = useState<{ key: string; players: NonNullable<InjuryPayload["players"]> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadPrivateApiFresh<InjuryPayload>(`/frontend-data-api/injuries?season=${CURRENT_SEASON}&date=${day}`).then(
      (d) => !cancelled && setData({ key, players: d?.players ?? [] }),
      () => !cancelled && setData((prev) => prev ?? { key, players: [] }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, day]);

  const byId = new Map<number, PlayerInjury>();
  const byName = new Map<string, PlayerInjury>();
  for (const r of data?.players ?? []) {
    const v = { status: r.status, reason: r.reason };
    if (r.player_id) byId.set(Number(r.player_id), v);
    byName.set(`${r.team}|${normName(r.player_name)}`, v);
  }
  return (p: { player_id: number; team: string; name: string } | undefined): PlayerInjury | undefined =>
    p ? byId.get(p.player_id) ?? byName.get(`${p.team}|${normName(p.name)}`) : undefined;
}

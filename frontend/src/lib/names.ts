/**
 * Player names in one place: folding for search boxes, and matching a name from one source (ESPN,
 * the injury report) to a player of another (the NBA store, the draft pool). The matching rule is
 * the settle job's (`cloudflare/live-relay/src/settle.js`), so the browser and the server agree.
 */

/** Lower case without accents (Turkish dotless i folds to i): for search boxes. */
export const foldText = (s: string): string =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/İ/g, "i").toLowerCase().trim();

const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv"]);

/** "Jaren Jackson Jr." and "jaren jackson" give the same key: no accents, case, punctuation or suffix. */
export function normName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/-/g, " ")
    .replace(/[^a-z ]/g, "")
    .split(/\s+/)
    .filter((w) => w && !SUFFIXES.has(w))
    .join(" ");
}

/**
 * The candidate called `name`: the same normalized name, else the only one with the same last name and
 * first initial. Callers narrow `candidates` to one team first.
 */
export function matchByName<T>(candidates: T[], name: string, nameOf: (c: T) => string): T | null {
  const n = normName(name);
  const exact = candidates.find((c) => normName(nameOf(c)) === n);
  if (exact) return exact;
  const parts = n.split(" ");
  if (parts.length < 2) return null;
  const last = parts[parts.length - 1];
  const loose = candidates.filter((c) => {
    const cn = normName(nameOf(c));
    return cn.split(" ").slice(-1)[0] === last && cn[0] === n[0];
  });
  return loose.length === 1 ? loose[0] : null;
}

/** Pool player on `team` called `name` (draft and stat pick pools). */
export const matchPoolPlayer = <T extends { team: string; name: string }>(pool: T[], team: string, name: string): T | null =>
  matchByName(
    pool.filter((p) => p.team === team),
    name,
    (p) => p.name,
  );

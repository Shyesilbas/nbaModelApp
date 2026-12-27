export interface RouteState {
  tab: string;
  /** Second page of a tab: `standings` or `cup` in game-results, `history` in profile. */
  view?: string | null;
  gameId?: string | null;
  detailTab?: string | null;
  athleteId?: string | null;
  playerId?: number | null;
  playerGameId?: string | null;
  team?: string | null;
  predictHome?: string | null;
  predictAway?: string | null;
  predictDate?: string | null;
  compareP1?: number | null;
  compareP2?: number | null;
}

// Track the in-app history depth via `history.state.__navIdx` so in-page Back buttons can use
// `window.history.back()` when a previous in-app page exists and fall back cleanly on direct links.
let currentNavIdx = 0;

if (typeof window !== "undefined") {
  const existing = window.history.state as { __navIdx?: unknown } | null;
  if (typeof existing?.__navIdx === "number") {
    currentNavIdx = existing.__navIdx;
  } else {
    window.history.replaceState({ ...(existing ?? {}), __navIdx: 0 }, "", window.location.href);
  }
  window.addEventListener("popstate", (event) => {
    const st = event.state as { __navIdx?: unknown } | null;
    if (typeof st?.__navIdx === "number") {
      currentNavIdx = st.__navIdx;
    }
  });
}

export function canGoBackInApp(): boolean {
  return currentNavIdx > 0;
}

export function goBackOr(fallback: Partial<RouteState>): void {
  if (canGoBackInApp()) {
    window.history.back();
  } else {
    navigateTo(fallback, true);
  }
}

export function parseUrlRoute(): RouteState {
  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname.replace(/\/+$/, "");
  const pathTab = path === "/privacy" ? "privacy" : path === "/terms" ? "terms" : null;
  const tab = pathTab || params.get("tab") || "game-results";
  const view = params.get("view");
  const gameId = params.get("gameId");
  const detailTab = params.get("detailTab");
  const athleteId = params.get("athleteId");
  const playerIdStr = params.get("playerId");
  const playerId = playerIdStr ? Number(playerIdStr) : null;
  const playerGameId = params.get("playerGameId");
  const team = params.get("team");
  const predictHome = params.get("predictHome");
  const predictAway = params.get("predictAway");
  const predictDate = params.get("predictDate");
  const c1Str = params.get("p1");
  const c2Str = params.get("p2");
  const compareP1 = c1Str ? Number(c1Str) : null;
  const compareP2 = c2Str ? Number(c2Str) : null;

  return {
    tab,
    view,
    gameId,
    detailTab,
    athleteId,
    playerId: playerId && !isNaN(playerId) ? playerId : null,
    playerGameId,
    team,
    predictHome,
    predictAway,
    predictDate,
    compareP1: compareP1 && !isNaN(compareP1) ? compareP1 : null,
    compareP2: compareP2 && !isNaN(compareP2) ? compareP2 : null,
  };
}

export function navigateTo(target: Partial<RouteState>, replace = false) {
  const current = parseUrlRoute();
  const nextTab = target.tab !== undefined ? target.tab : current.tab;
  const isSameTab = nextTab === current.tab;

  const params = new URLSearchParams();
  const view = target.view !== undefined ? target.view : isSameTab ? current.view : null;

  // 1. Only include tab parameter if it's not the default tab
  if (nextTab && nextTab !== "game-results") {
    params.set("tab", nextTab);
  }

  // 2. Strict entity scoping: Each tab only shows its own page entity in URL
  if (nextTab === "game-results") {
    const gameId = target.gameId !== undefined ? target.gameId : isSameTab ? current.gameId : null;
    const detailTab = target.detailTab !== undefined ? target.detailTab : isSameTab ? current.detailTab : null;
    const athleteId = target.athleteId !== undefined ? target.athleteId : isSameTab ? current.athleteId : null;
    if (gameId) {
      params.set("gameId", gameId);
      if (detailTab && detailTab !== "game") params.set("detailTab", detailTab);
      if (athleteId) params.set("athleteId", athleteId);
    } else if (view) {
      params.set("view", view);
    }
  } else if (nextTab === "profile") {
    if (view) params.set("view", view);
  } else if (nextTab === "player-profile") {
    const playerId = target.playerId !== undefined ? target.playerId : isSameTab ? current.playerId : null;
    const playerGameId = target.playerGameId !== undefined ? target.playerGameId : isSameTab ? current.playerGameId : null;
    if (playerId != null) {
      params.set("playerId", String(playerId));
      if (playerGameId) params.set("playerGameId", playerGameId);
    }
  } else if (nextTab === "team-explorer") {
    const team = target.team !== undefined ? target.team : isSameTab ? current.team : null;
    if (team) params.set("team", team);
  } else if (nextTab === "nba-prediction") {
    const pHome = target.predictHome !== undefined ? target.predictHome : isSameTab ? current.predictHome : null;
    const pAway = target.predictAway !== undefined ? target.predictAway : isSameTab ? current.predictAway : null;
    const pDate = target.predictDate !== undefined ? target.predictDate : isSameTab ? current.predictDate : null;
    if (pHome) params.set("predictHome", pHome);
    if (pAway) params.set("predictAway", pAway);
    if (pDate) params.set("predictDate", pDate);
  } else if (nextTab === "player-compare") {
    const p1 = target.compareP1 !== undefined ? target.compareP1 : isSameTab ? current.compareP1 : null;
    const p2 = target.compareP2 !== undefined ? target.compareP2 : isSameTab ? current.compareP2 : null;
    if (p1 != null) params.set("p1", String(p1));
    if (p2 != null) params.set("p2", String(p2));
  }

  const qs = params.toString();
  const isLegalPath = window.location.pathname === "/privacy" || window.location.pathname === "/terms";
  const nextUrl =
    nextTab === "privacy"
      ? "/privacy"
      : nextTab === "terms"
        ? "/terms"
        : `${isLegalPath ? "/" : window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;

  if (nextUrl === currentUrl) return;

  if (replace) {
    window.history.replaceState({ ...current, ...target, tab: nextTab, __navIdx: currentNavIdx }, "", nextUrl);
  } else {
    currentNavIdx += 1;
    window.history.pushState({ ...current, ...target, tab: nextTab, __navIdx: currentNavIdx }, "", nextUrl);
  }

  window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
}

export function updateUrlRoute(state: Partial<RouteState>, replace = false) {
  navigateTo(state, replace);
}

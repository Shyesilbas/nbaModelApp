import { useEffect, useState } from "react";
import { loadPrivateApiFresh } from "./dataCache";
import { STORE_SYNC_IDLE_MS, STORE_SYNC_RUNNING_MS } from "./refresh";
import { STATIC_DATA } from "./staticData";

// The local API can optionally pull the cloud morning sync and rebuild the frontend store in the
// background (src/api/services/data_sync.py, opt-in via NBA_AUTO_CATCH_UP=1). When enabled, pages
// reload their data when `storeBuiltAt` changes. When disabled (default locally and on STATIC_DATA),
// polling stops immediately so no background `/data-sync` requests loop.

interface DataSyncStatus {
  enabled: boolean;
  running: boolean;
  store_built_at: string | null;
}

// `NBA_AUTO_CATCH_UP` is read once at API startup; if disabled, skip further checks for this session.
let disabledForSession = false;

export function useDataSync(season: string | null | undefined) {
  const [state, setState] = useState<{ running: boolean; storeBuiltAt: string | null }>({
    running: false,
    storeBuiltAt: null,
  });

  useEffect(() => {
    if (STATIC_DATA || disabledForSession) return;
    let cancelled = false;
    let timer: number | undefined;
    const query = season ? `?season=${encodeURIComponent(season)}` : "";
    const poll = async () => {
      let running = false;
      let enabled = true;
      if (document.visibilityState !== "hidden") {
        try {
          const s = await loadPrivateApiFresh<DataSyncStatus>(`/frontend-data-api/data-sync${query}`);
          enabled = Boolean(s.enabled);
          running = enabled && Boolean(s.running);
          if (!enabled) disabledForSession = true;
          if (!cancelled) {
            setState((prev) =>
              prev.running === running && prev.storeBuiltAt === s.store_built_at
                ? prev
                : { running, storeBuiltAt: s.store_built_at }
            );
          }
        } catch {
          // status is a convenience; the page keeps working without it
        }
      }
      if (!cancelled && enabled) {
        timer = window.setTimeout(poll, running ? STORE_SYNC_RUNNING_MS : STORE_SYNC_IDLE_MS);
      }
    };
    poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [season]);

  return state;
}

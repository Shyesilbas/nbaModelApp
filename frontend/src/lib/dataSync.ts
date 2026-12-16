import { useEffect, useState } from "react";
import { loadPrivateApiFresh } from "./dataCache";
import { STORE_SYNC_IDLE_MS, STORE_SYNC_RUNNING_MS } from "./refresh";
import { STATIC_DATA } from "./staticData";

// The local API pulls the cloud morning sync and rebuilds the frontend store in the background
// (src/api/services/data_sync.py). Pages reload their data when `storeBuiltAt` changes.
// On the static site (STATIC_DATA) there is no background store builder, so polling is skipped.

interface DataSyncStatus {
  enabled: boolean;
  running: boolean;
  store_built_at: string | null;
}


export function useDataSync(season: string | null | undefined) {
  const [state, setState] = useState<{ running: boolean; storeBuiltAt: string | null }>({
    running: false,
    storeBuiltAt: null,
  });

  useEffect(() => {
    if (STATIC_DATA) return;
    let cancelled = false;
    let timer: number | undefined;
    const query = season ? `?season=${encodeURIComponent(season)}` : "";
    const poll = async () => {
      let running = false;
      if (document.visibilityState !== "hidden") {
        try {
          const s = await loadPrivateApiFresh<DataSyncStatus>(`/frontend-data-api/data-sync${query}`);
          running = Boolean(s.running);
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
      if (!cancelled) timer = window.setTimeout(poll, running ? STORE_SYNC_RUNNING_MS : STORE_SYNC_IDLE_MS);
    };
    poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [season]);

  return state;
}

import { useEffect, useRef } from 'react';

/**
 * Automatically invokes `onRefresh` (debounced) whenever a Supabase Realtime
 * event or local `portal:data-updated` mutation occurs for any of `tables`.
 */
export function useRealtimeRefresh(tables: string[], onRefresh: () => void, delayMs = 250) {
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const tablesKey = tables.slice().sort().join(',');

  useEffect(() => {
    let timer: number | null = null;
    const tableSet = new Set(tablesKey ? tablesKey.split(',') : []);

    const trigger = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        refreshRef.current();
      }, delayMs);
    };

    const onRealtime = (e: Event) => {
      const detail = (e as CustomEvent<{ table?: string }>).detail;
      if (!detail?.table || tableSet.size === 0 || tableSet.has(detail.table)) {
        trigger();
      }
    };

    const onLocalUpdate = () => {
      trigger();
    };

    window.addEventListener('portal:realtime-table', onRealtime);
    window.addEventListener('portal:data-updated', onLocalUpdate);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('portal:realtime-table', onRealtime);
      window.removeEventListener('portal:data-updated', onLocalUpdate);
    };
  }, [tablesKey, delayMs]);
}

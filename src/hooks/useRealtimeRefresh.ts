import { useEffect, useRef } from 'react';

/**
 * Automatically invokes `onRefresh` (debounced + jittered) whenever a Supabase Realtime
 * event or local `portal:data-updated` mutation occurs for any of `tables`.
 * Jitter prevents 200+ concurrent clients from hitting Supabase at the exact same millisecond.
 */
export function useRealtimeRefresh(tables: string[], onRefresh: () => void, delayMs = 350) {
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const tablesKey = tables.slice().sort().join(',');

  useEffect(() => {
    let timer: number | null = null;
    let pendingOnVisible = false;
    const tableSet = new Set(tablesKey ? tablesKey.split(',') : []);

    const trigger = (immediate = false) => {
      if (typeof document !== 'undefined' && document.hidden) {
        pendingOnVisible = true;
        return;
      }
      if (timer) window.clearTimeout(timer);
      const jitter = immediate ? 0 : Math.floor(Math.random() * 450);
      timer = window.setTimeout(() => {
        pendingOnVisible = false;
        refreshRef.current();
      }, immediate ? 80 : delayMs + jitter);
    };

    const onRealtime = (e: Event) => {
      const detail = (e as CustomEvent<{ table?: string }>).detail;
      if (!detail?.table || tableSet.size === 0 || tableSet.has(detail.table)) {
        trigger(false);
      }
    };

    const onLocalUpdate = () => {
      trigger(true);
    };

    const onVisibility = () => {
      if (!document.hidden && pendingOnVisible) {
        trigger(true);
      }
    };

    window.addEventListener('portal:realtime-table', onRealtime);
    window.addEventListener('portal:data-updated', onLocalUpdate);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('portal:realtime-table', onRealtime);
      window.removeEventListener('portal:data-updated', onLocalUpdate);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tablesKey, delayMs]);
}

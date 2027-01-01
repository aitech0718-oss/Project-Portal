import React, { useEffect, useState } from 'react';
import { Wrench, Clock, ShieldAlert, RefreshCw, LogOut, Timer } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

export interface MaintenanceState {
  id?: string;
  is_enabled: boolean;
  effectively_active: boolean;
  mode: 'immediate' | 'scheduled' | 'emergency';
  title: string;
  message: string;
  start_at: string | null;
  restore_at: string | null;
  auto_restore: boolean;
  permitted_user_ids: string[];
  is_exempt: boolean;
  updated_at?: string;
}

export function formatIST(iso: string | null): string {
  if (!iso) return 'To Be Announced';
  try {
    return (
      new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(iso)) + ' IST'
    );
  } catch {
    return iso;
  }
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

export function MaintenanceScreen({
  state,
  onRefresh,
}: {
  state: MaintenanceState;
  onRefresh?: () => void;
}) {
  const { signOut } = useAuth();
  const isEmergency = state.mode === 'emergency';

  const [remainingMs, setRemainingMs] = useState<number | null>(() => {
    if (!state.auto_restore || !state.restore_at) return null;
    return Math.max(0, new Date(state.restore_at).getTime() - Date.now());
  });

  useEffect(() => {
    if (!state.auto_restore || !state.restore_at) {
      setRemainingMs(null);
      return;
    }
    const targetMs = new Date(state.restore_at).getTime();
    if (Number.isNaN(targetMs)) {
      setRemainingMs(null);
      return;
    }
    let triggeredRestore = false;
    const tick = () => {
      const diff = Math.max(0, targetMs - Date.now());
      setRemainingMs(diff);
      if (diff === 0 && !triggeredRestore) {
        triggeredRestore = true;
        onRefresh?.();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [state.auto_restore, state.restore_at, onRefresh]);

  return (
    <div className="min-h-screen bg-[#FAF8FC] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-xl bg-white border border-[#E5E0EB] rounded-3xl p-6 sm:p-8 shadow-xl flex flex-col items-center text-center gap-5">
        <div
          className={`w-16 h-16 rounded-2xl flex items-center justify-center ${
            isEmergency ? 'bg-[#FEE2E2] text-[#B91C1C]' : 'bg-[#EFE2FA] text-[#681B91]'
          }`}
        >
          {isEmergency ? <ShieldAlert className="w-8 h-8" /> : <Wrench className="w-8 h-8" />}
        </div>

        <div className="flex flex-col gap-2">
          <span
            className={`self-center px-3 py-1 rounded-full text-label-sm font-bold uppercase tracking-wider ${
              isEmergency ? 'bg-[#FEE2E2] text-[#B91C1C]' : 'bg-[#EFE2FA] text-[#5B1682]'
            }`}
          >
            {isEmergency ? 'Emergency Maintenance' : state.mode === 'scheduled' ? 'Scheduled Maintenance' : 'Portal Maintenance'}
          </span>
          <h1 className="font-headline text-headline-md text-[#3B0764] font-bold">
            {state.title || 'Scheduled Portal Maintenance'}
          </h1>
          <p className="text-body-md text-[#4D4351] leading-relaxed">
            {state.message || 'The Project Allocation Portal is currently undergoing maintenance. Normal access will resume automatically.'}
          </p>
        </div>

        <div className="w-full rounded-2xl bg-[#F9F6FB] border border-[#E5E0EB] p-4 flex flex-col gap-3 text-left">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label-sm font-bold text-[#6B6370] inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#681B91]" /> Expected Restoration
            </span>
            <span className="font-mono text-label-sm font-bold text-[#3B0764]">
              {state.auto_restore && state.restore_at ? formatIST(state.restore_at) : 'Manual Restoration by Admin'}
            </span>
          </div>

          {remainingMs !== null && (
            <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#E5E0EB]">
              <span className="text-label-sm font-bold text-[#6B6370] inline-flex items-center gap-1.5">
                <Timer className="w-4 h-4 text-[#681B91]" /> Remaining Time
              </span>
              <span className="px-3 py-1 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-md font-bold tabular-nums">
                {remainingMs === 0 ? 'Restoring...' : formatRemaining(remainingMs)}
              </span>
            </div>
          )}

          {state.auto_restore && state.restore_at && (
            <p className="text-[11px] text-[#6B6370]">
              Access will automatically restore at the scheduled Asia/Kolkata time without requiring a page reload.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="px-5 py-2.5 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" /> Check Status
            </button>
          )}
          <button
            type="button"
            onClick={() => void signOut()}
            className="px-5 py-2.5 rounded-full border border-[#D9D2E3] text-[#3B0764] text-label-md font-bold hover:bg-[#F3EFF6] inline-flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

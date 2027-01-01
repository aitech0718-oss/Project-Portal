import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { ShieldAlert, Wrench, Clock, CheckCircle2, Power, Search, Users, AlertTriangle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingState } from '@/components/ui/EmptyState';
import { formatIST, type MaintenanceState } from '@/components/MaintenanceScreen';
import type { Profile } from '@/types/database';

function toISTInputValue(iso: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    const hh = get('hour') === '24' ? '00' : get('hour');
    return `${get('year')}-${get('month')}-${get('day')}T${hh}:${get('minute')}`;
  } catch {
    return '';
  }
}

function istInputToISO(val: string): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  let normalized = trimmed;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    normalized = `${trimmed}:00+05:30`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    normalized = `${trimmed}+05:30`;
  }
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function MaintenanceControlPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [state, setState] = useState<MaintenanceState | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [mode, setMode] = useState<'immediate' | 'scheduled' | 'emergency'>('immediate');
  const [title, setTitle] = useState('Scheduled Portal Maintenance');
  const [message, setMessage] = useState(
    'The Project Allocation Portal is currently undergoing maintenance. Normal access will resume automatically.'
  );
  const [startAtLocal, setStartAtLocal] = useState('');
  const [restoreAtLocal, setRestoreAtLocal] = useState('');
  const [autoRestore, setAutoRestore] = useState(true);
  const [permittedIds, setPermittedIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formInitialized, setFormInitialized] = useState(false);

  const load = useCallback(async (syncForm = false) => {
    const [mRes, pRes] = await Promise.all([
      supabase.rpc('get_effective_maintenance_state'),
      supabase.from('profiles').select('*').order('full_name'),
    ]);
    if (mRes.data) {
      const m = mRes.data as MaintenanceState;
      setState(m);
      if (!formInitialized || syncForm) {
        setMode(m.mode === 'scheduled' ? 'scheduled' : 'immediate');
        setTitle(m.title || 'Scheduled Portal Maintenance');
        setMessage(m.message || '');
        setStartAtLocal(toISTInputValue(m.start_at));
        setRestoreAtLocal(toISTInputValue(m.restore_at));
        setAutoRestore(m.auto_restore ?? true);
        setPermittedIds(Array.isArray(m.permitted_user_ids) ? m.permitted_user_ids : []);
        setFormInitialized(true);
      }
    }
    setProfiles((pRes.data || []) as Profile[]);
    setLoading(false);
  }, [formInitialized]);

  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useRealtimeRefresh(['maintenance_settings'], () => load(false));

  const filteredProfiles = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return profiles
      .filter((p) => {
        if (!q) return true;
        return (
          (p.full_name || '').toLowerCase().includes(q) ||
          (p.email || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [profiles, userSearch]);

  const togglePermitted = (uid: string) => {
    setPermittedIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]));
  };

  const applyMaintenance = async (enable: boolean, targetMode: 'immediate' | 'scheduled' | 'emergency') => {
    setValidationError(null);
    const startIso = targetMode === 'scheduled' ? istInputToISO(startAtLocal) : null;
    const restoreIso = autoRestore && restoreAtLocal ? istInputToISO(restoreAtLocal) : null;

    if (enable) {
      if (!title.trim()) {
        setValidationError('Maintenance Title is required.');
        return;
      }
      if (!message.trim()) {
        setValidationError('Maintenance Message is required.');
        return;
      }
      if (targetMode === 'scheduled' && !startIso) {
        setValidationError('Scheduled Maintenance requires a valid Start Date & Time in Asia/Kolkata (IST).');
        return;
      }
      if (autoRestore && restoreIso) {
        const restoreMs = new Date(restoreIso).getTime();
        if (targetMode === 'scheduled' && startIso && restoreMs <= new Date(startIso).getTime()) {
          setValidationError('Restoration Date & Time (IST) must be strictly after the Scheduled Start Date & Time.');
          return;
        }
        if (targetMode !== 'scheduled' && restoreMs <= Date.now()) {
          setValidationError('Restoration Date & Time (IST) must be in the future.');
          return;
        }
      }
    }

    setSaving(true);
    const { data, error } = await supabase.rpc('set_maintenance_mode', {
      p_is_enabled: enable,
      p_mode: targetMode,
      p_title: title.trim(),
      p_message: message.trim(),
      p_start_at: startIso,
      p_restore_at: restoreIso,
      p_auto_restore: autoRestore,
      p_permitted_user_ids: permittedIds,
    });
    setSaving(false);

    if (error) {
      const msg = error.message || 'Failed to update maintenance settings.';
      setValidationError(msg);
      toast.error('Maintenance Update Failed', msg);
      return;
    }

    if (user) {
      void logActivity({
        actorId: user.id,
        actorRole: 'admin',
        action: enable ? `maintenance_${targetMode}_enabled` : 'maintenance_disabled',
        entityType: 'maintenance_settings',
        details: { mode: targetMode, enabled: enable, start_at: startIso, restore_at: restoreIso },
      });
    }

    setState(data as MaintenanceState);
    toast.success(
      enable
        ? targetMode === 'emergency'
          ? 'Emergency Maintenance Activated'
          : targetMode === 'scheduled'
            ? 'Scheduled Maintenance Configured'
            : 'Maintenance Mode Enabled'
        : 'Maintenance Mode Disabled',
      enable
        ? 'Backend RLS restrictions and real-time screen lock are now synchronized.'
        : 'Normal portal access has been restored for all users.'
    );
    window.dispatchEvent(new Event('portal:data-updated'));
  };

  if (loading) return <LoadingState message="Loading Maintenance Control Centre..." />;

  const isEffective = Boolean(state?.effectively_active);
  const isScheduledPending = Boolean(state?.is_enabled && state?.mode === 'scheduled' && !state?.effectively_active);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Maintenance Control Centre</h1>
          <p className="text-body-md text-[#6B6370]">
            Enforce backend-level portal lock with Asia/Kolkata (IST) scheduling, automatic restoration, and permitted accounts.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <StatusBadge
            status={isEffective ? 'rejected' : isScheduledPending ? 'pending' : 'approved'}
            label={isEffective ? 'MAINTENANCE ACTIVE' : isScheduledPending ? 'SCHEDULED' : 'PORTAL NORMAL'}
          />
          {state?.is_enabled ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => applyMaintenance(false, mode)}
              className="px-4 py-2 rounded-full bg-[#15803D] text-white text-label-md font-bold hover:bg-[#166534] inline-flex items-center gap-1.5"
            >
              <Power className="w-4 h-4" /> Restore Normal Access
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => applyMaintenance(true, 'emergency')}
              className="px-4 py-2 rounded-full bg-[#B91C1C] text-white text-label-md font-bold hover:bg-[#991B1B] inline-flex items-center gap-1.5 shadow-sm"
            >
              <ShieldAlert className="w-4 h-4" /> Emergency Maintenance Now
            </button>
          )}
        </div>
      </div>

      {validationError && (
        <div className="p-4 rounded-2xl bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="text-label-md font-bold">Validation / Backend Error</p>
            <p className="text-body-sm mt-0.5">{validationError}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 flex flex-col gap-5">
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-title-md text-[#3B0764] font-bold inline-flex items-center gap-2">
                <Wrench className="w-4 h-4 text-[#681B91]" /> Maintenance Mode Configuration
              </h2>
              <span className="text-label-sm font-mono text-[#681B91] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                Asia/Kolkata (IST)
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {([
                ['immediate', 'Immediate Maintenance', 'Locks non-exempt users immediately'],
                ['scheduled', 'Scheduled Maintenance', 'Activates & restores on IST schedule'],
              ] as const).map(([m, lbl, desc]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setValidationError(null);
                    if (m === 'scheduled' && !startAtLocal) {
                      setStartAtLocal(toISTInputValue(new Date(Date.now() + 5 * 60000).toISOString()));
                    }
                  }}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    mode === m ? 'border-[#681B91] bg-[#FAF5FF]' : 'border-[#E5E0EB] bg-white hover:border-[#D8B4FE]'
                  }`}
                >
                  <p className="text-label-md font-bold text-[#3B0764]">{lbl}</p>
                  <p className="text-[11px] text-[#6B6370] mt-0.5">{desc}</p>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-label-md font-bold text-[#3B0764]">Maintenance Screen Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-[#D9D2E3] text-body-md text-[#3B0764]"
                placeholder="Scheduled Portal Maintenance"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-label-md font-bold text-[#3B0764]">Display Message</label>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-[#D9D2E3] text-body-md text-[#3B0764]"
                placeholder="Explain the maintenance reason and expected impact..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#F9F6FB] p-4 rounded-xl border border-[#E5E0EB]">
              {mode === 'scheduled' && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-label-sm font-bold text-[#5B1682]">Start Date &amp; Time (IST)</label>
                  <input
                    type="datetime-local"
                    value={startAtLocal}
                    onChange={(e) => setStartAtLocal(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white font-mono text-mono-sm"
                  />
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <label className="text-label-sm font-bold text-[#5B1682]">Expected Restoration (IST)</label>
                <input
                  type="datetime-local"
                  value={restoreAtLocal}
                  onChange={(e) => setRestoreAtLocal(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white font-mono text-mono-sm"
                />
              </div>
              <label className="sm:col-span-2 flex items-center gap-2.5 text-body-sm text-[#3B0764] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRestore}
                  onChange={(e) => setAutoRestore(e.target.checked)}
                  className="w-4 h-4 accent-[#681B91]"
                />
                Automatically restore normal access at restoration time (without requiring an active browser)
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => applyMaintenance(true, mode)}
                className="px-5 py-2.5 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center gap-2 disabled:opacity-50"
              >
                <Wrench className="w-4 h-4" />
                {saving
                  ? 'Applying...'
                  : mode === 'scheduled'
                    ? 'Schedule Maintenance'
                    : 'Enable Maintenance Mode'}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Permitted Accounts & Status */}
        <div className="xl:col-span-5 flex flex-col gap-5">
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-3">
            <h3 className="font-headline text-title-md text-[#3B0764] font-bold inline-flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#681B91]" /> Live Backend Status
            </h3>
            <div className="p-3 rounded-xl bg-[#F9F6FB] flex items-center justify-between text-body-sm">
              <span className="text-[#6B6370]">Admin Lockout Protection</span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] font-bold text-[11px]">
                Always Exempt
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#F9F6FB] flex items-center justify-between text-body-sm">
              <span className="text-[#6B6370]">Scheduled Start</span>
              <span className="font-mono font-bold text-[#3B0764]">{formatIST(state?.start_at || null)}</span>
            </div>
            <div className="p-3 rounded-xl bg-[#F9F6FB] flex items-center justify-between text-body-sm">
              <span className="text-[#6B6370]">Auto Restoration</span>
              <span className="font-mono font-bold text-[#3B0764]">{formatIST(state?.restore_at || null)}</span>
            </div>
          </div>

          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-headline text-title-md text-[#3B0764] font-bold inline-flex items-center gap-2">
                <Users className="w-4 h-4 text-[#681B91]" /> Permitted Accounts ({permittedIds.length})
              </h3>
              <button
                type="button"
                disabled={saving}
                onClick={() => applyMaintenance(Boolean(state?.is_enabled), mode)}
                className="px-3.5 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Permitted'}
              </button>
            </div>
            <p className="text-body-sm text-[#6B6370]">
              Administrators always retain access. Select additional accounts allowed during maintenance:
            </p>
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search faculty or students by name/email..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D9D2E3] text-body-sm"
              />
            </div>
            <div className="max-h-64 overflow-y-auto flex flex-col gap-1.5 pr-1">
              {filteredProfiles.map((p) => {
                const selected = permittedIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePermitted(p.id)}
                    className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                      selected ? 'border-[#681B91] bg-[#FAF5FF]' : 'border-[#E5E0EB] bg-white hover:bg-[#FAF8FC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-label-sm font-bold text-[#3B0764] truncate">{p.full_name}</p>
                      <p className="text-[11px] text-[#6B6370] truncate">{p.email}</p>
                    </div>
                    {selected && <CheckCircle2 className="w-4 h-4 text-[#681B91] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

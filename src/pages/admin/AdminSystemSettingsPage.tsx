import React, { useEffect, useState } from 'react';
import { Save, ShieldCheck, Sliders, BellRing, Database } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { LoadingState } from '@/components/ui/EmptyState';
import type { AcademicSettings } from '@/types/database';

interface AdminPolicyExtras {
  attendanceThresholdPct: number;
  strictLeaderSelectionWindow: boolean;
  autoPublishApprovedDocs: boolean;
  realtimeToastAlerts: boolean;
  auditRetentionDays: number;
}

const DEFAULT_EXTRAS: AdminPolicyExtras = {
  attendanceThresholdPct: 75,
  strictLeaderSelectionWindow: true,
  autoPublishApprovedDocs: true,
  realtimeToastAlerts: true,
  auditRetentionDays: 365,
};

export function AdminSystemSettingsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [settings, setSettings] = useState<AcademicSettings | null>(null);
  const [extras, setExtras] = useState<AdminPolicyExtras>(() => {
    try {
      const saved = localStorage.getItem('admin_system_policies');
      return saved ? { ...DEFAULT_EXTRAS, ...JSON.parse(saved) } : DEFAULT_EXTRAS;
    } catch {
      return DEFAULT_EXTRAS;
    }
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase
      .from('academic_settings')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        setSettings((data as AcademicSettings) || null);
        setLoading(false);
      });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings || !user) return;
    setSaving(true);
    localStorage.setItem('admin_system_policies', JSON.stringify(extras));
    const { error } = await supabase
      .from('academic_settings')
      .update({
        max_team_size: settings.max_team_size,
        allow_exclusive_projects: settings.allow_exclusive_projects,
        review_0_max: settings.review_0_max,
        review_1_max: settings.review_1_max,
        review_2_max: settings.review_2_max,
        review_3_max: settings.review_3_max,
        updated_by: user.id,
      })
      .eq('id', settings.id);
    setSaving(false);
    if (error) {
      toast.error('System Settings Update Failed', error.message);
    } else {
      void logActivity({
        actorId: user.id,
        actorRole: 'admin',
        action: 'admin_system_settings_updated',
        entityType: 'academic_settings',
        entityId: settings.id,
        details: {
          max_team_size: settings.max_team_size,
          allow_exclusive_projects: settings.allow_exclusive_projects,
          attendance_threshold: extras.attendanceThresholdPct,
        },
      });
      toast.success('Admin System Settings Saved');
    }
  };

  if (loading) return <LoadingState message="Loading Admin System Settings..." />;
  if (!settings) return null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Admin System Settings</h1>
        <p className="text-body-md text-[#6B6370]">
          Configure institutional evaluation scales, attendance compliance thresholds, security policies, and real-time sync rules.
        </p>
      </div>

      <form onSubmit={save} className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 flex flex-col gap-5">
          {/* 1. Evaluation & Team Rules */}
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <h2 className="font-headline text-title-md text-[#3B0764] font-bold inline-flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#681B91]" /> Academic &amp; Marking Scale
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#F9F6FB] rounded-xl p-4 flex flex-col gap-1.5">
                <label className="text-label-md font-bold text-[#3B0764]">Max Team Size</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={settings.max_team_size}
                  onChange={(e) => setSettings({ ...settings, max_team_size: Number(e.target.value) })}
                  className="px-3.5 py-2 rounded-lg border border-[#D9D2E3] bg-white font-mono text-mono-sm"
                />
              </div>
              <div className="bg-[#F9F6FB] rounded-xl p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-label-md font-bold text-[#3B0764]">Exclusive Project Locking</p>
                  <p className="text-body-sm text-[#6B6370]">Lock claimed projects to 1 team.</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.allow_exclusive_projects}
                  onChange={(e) => setSettings({ ...settings, allow_exclusive_projects: e.target.checked })}
                  className="w-5 h-5 accent-[#681B91]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {([
                ['review_0_max', '0th Review Max'],
                ['review_1_max', '1st Review Max'],
                ['review_2_max', '2nd Review Max'],
                ['review_3_max', '3rd Review Max'],
              ] as const).map(([key, label]) => (
                <div key={key} className="bg-[#F9F6FB] rounded-xl p-3.5 flex flex-col gap-1.5">
                  <label className="text-label-sm font-bold text-[#5B1682]">{label}</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={settings[key]}
                    onChange={(e) => setSettings({ ...settings, [key]: Number(e.target.value) })}
                    className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white font-mono text-mono-sm font-bold text-[#3B0764]"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 2. Security, Attendance & Sync Policies */}
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <h2 className="font-headline text-title-md text-[#3B0764] font-bold inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#681B91]" /> Security, Attendance &amp; Sync Policies
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#F9F6FB] rounded-xl p-4 flex flex-col gap-1.5">
                <label className="text-label-md font-bold text-[#3B0764]">Minimum Attendance Threshold (%)</label>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={extras.attendanceThresholdPct}
                  onChange={(e) => setExtras({ ...extras, attendanceThresholdPct: Number(e.target.value) })}
                  className="px-3.5 py-2 rounded-lg border border-[#D9D2E3] bg-white font-mono text-mono-sm"
                />
                <span className="text-[11px] text-[#6B6370]">Triggers Aware Alerts when student attendance drops below threshold.</span>
              </div>
              <div className="bg-[#F9F6FB] rounded-xl p-4 flex flex-col gap-1.5">
                <label className="text-label-md font-bold text-[#3B0764]">Audit Log Retention (Days)</label>
                <input
                  type="number"
                  min={30}
                  max={1095}
                  value={extras.auditRetentionDays}
                  onChange={(e) => setExtras({ ...extras, auditRetentionDays: Number(e.target.value) })}
                  className="px-3.5 py-2 rounded-lg border border-[#D9D2E3] bg-white font-mono text-mono-sm"
                />
                <span className="text-[11px] text-[#6B6370]">Retention window for compliance and audit exports.</span>
              </div>
            </div>
            <div className="flex flex-col gap-2.5">
              <label className="p-3.5 rounded-xl bg-[#F9F6FB] flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="text-label-md font-bold text-[#3B0764]">Strict Team-Leader-Only Selection Window</p>
                  <p className="text-body-sm text-[#6B6370]">Restrict login during live Project Selection window to Team Leaders &amp; Admin.</p>
                </div>
                <input
                  type="checkbox"
                  checked={extras.strictLeaderSelectionWindow}
                  onChange={(e) => setExtras({ ...extras, strictLeaderSelectionWindow: e.target.checked })}
                  className="w-5 h-5 accent-[#681B91]"
                />
              </label>
              <label className="p-3.5 rounded-xl bg-[#F9F6FB] flex items-center justify-between gap-3 cursor-pointer">
                <div className="flex items-start gap-2">
                  <BellRing className="w-4 h-4 text-[#681B91] mt-1 shrink-0" />
                  <div>
                    <p className="text-label-md font-bold text-[#3B0764]">Real-Time PWA Sync Alerts</p>
                    <p className="text-body-sm text-[#6B6370]">Broadcast instant Supabase realtime updates across active dashboards.</p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={extras.realtimeToastAlerts}
                  onChange={(e) => setExtras({ ...extras, realtimeToastAlerts: e.target.checked })}
                  className="w-5 h-5 accent-[#681B91]"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Right Summary */}
        <div className="xl:col-span-4 bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
          <h3 className="font-headline text-title-md text-[#3B0764] font-bold inline-flex items-center gap-2">
            <Database className="w-4 h-4 text-[#681B91]" /> System Summary
          </h3>
          <div className="flex flex-col gap-2 text-body-sm">
            <div className="p-3 rounded-xl bg-[#F7F5F9] flex justify-between">
              <span className="text-[#6B6370]">Total Review Scale</span>
              <span className="font-mono font-bold text-[#681B91]">
                {settings.review_0_max + settings.review_1_max + settings.review_2_max + settings.review_3_max} Marks
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#F7F5F9] flex justify-between">
              <span className="text-[#6B6370]">Attendance Alert Rule</span>
              <span className="font-mono font-bold text-[#3B0764]">&lt; {extras.attendanceThresholdPct}%</span>
            </div>
            <div className="p-3 rounded-xl bg-[#F7F5F9] flex justify-between">
              <span className="text-[#6B6370]">Audit Retention</span>
              <span className="font-mono font-bold text-[#3B0764]">{extras.auditRetentionDays} Days</span>
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-5 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Admin System Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}

import React, { useEffect, useState, useCallback } from 'react';
import { Save, Calendar, Clock, CheckCircle2, Lock } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { DateTimePicker } from '@/components/ui/DateTimePicker';
import { ConfirmDialog } from '@/components/ui/Modal';
import { LoadingState } from '@/components/ui/EmptyState';
import type { AcademicSettings, AcademicYear, ReviewSchedule } from '@/types/database';

export function CoordinatorPortalSettingsPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [settings, setSettings] = useState<AcademicSettings | null>(null);
  const [initialSettings, setInitialSettings] = useState<AcademicSettings | null>(null);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [setRes, yrRes] = await Promise.all([
      supabase.from('academic_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('academic_years').select('*').order('name', { ascending: false }),
    ]);
    const yrList = (yrRes.data || []) as AcademicYear[];
    setYears(yrList);
    if (setRes.data) {
      const loaded = setRes.data as AcademicSettings;
      setSettings(loaded);
      setInitialSettings(loaded);
    } else {
      const fallback: AcademicSettings = {
        id: '',
        academic_year_id: yrList[0]?.id || null,
        portal_open: true,
        project_priority_open: false,
        project_selection_open: true,
        submission_open: true,
        team_formation_open: false,
        min_team_size: 2,
        max_team_size: 3,
        allow_exclusive_projects: true,
        external_review_enabled: false,
        review_0_max: 25,
        review_1_max: 50,
        review_2_max: 50,
        review_3_max: 50,
        updated_at: new Date().toISOString(),
      };
      setSettings(fallback);
      setInitialSettings(fallback);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!settings || !user) return;
    setSaving(true);
    const payload = {
      portal_open: settings.portal_open,
      project_priority_open: Boolean(settings.project_priority_open),
      project_selection_open: settings.project_selection_open,
      project_selection_start: settings.project_selection_start || null,
      project_selection_end: settings.project_selection_end || null,
      submission_open: settings.submission_open,
      submission_deadline: settings.submission_deadline || null,
      team_formation_open: Boolean(settings.team_formation_open),
      team_formation_deadline: settings.team_formation_deadline || null,
      min_team_size: settings.min_team_size || 2,
      max_team_size: settings.max_team_size || 3,
      allow_exclusive_projects: settings.allow_exclusive_projects,
      external_review_enabled: Boolean(settings.external_review_enabled),
      academic_year_id: settings.academic_year_id || null,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    };
    const { error } = settings.id
      ? await supabase.from('academic_settings').update(payload).eq('id', settings.id)
      : await supabase.from('academic_settings').insert(payload);

    setSaving(false);
    setConfirmOpen(false);
    if (error) {
      toast.error('Save Failed', error.message);
    } else {
      // Send notifications whenever any portal window is opened or closed
      const windowDefs: Array<{
        key: keyof Pick<
          AcademicSettings,
          'portal_open' | 'team_formation_open' | 'project_priority_open' | 'project_selection_open' | 'submission_open'
        >;
        label: string;
        extra?: string;
      }> = [
        { key: 'portal_open', label: 'Master Portal' },
        { key: 'team_formation_open', label: 'Team Join / Formation' },
        { key: 'project_priority_open', label: 'Project View & Top-5 Priority Selection' },
        {
          key: 'project_selection_open',
          label: 'Project Selection Window',
          extra:
            settings.project_selection_start && settings.project_selection_end
              ? ` (${format(new Date(settings.project_selection_start), 'dd MMM yyyy, hh:mm a')} – ${format(new Date(settings.project_selection_end), 'dd MMM yyyy, hh:mm a')})`
              : '',
        },
        { key: 'submission_open', label: 'Review Submissions' },
      ];

      const notifRows = windowDefs
        .filter((w) => Boolean(initialSettings?.[w.key]) !== Boolean(settings[w.key]))
        .map((w) => {
          const opened = Boolean(settings[w.key]);
          return {
            title: `${w.label} ${opened ? 'Opened' : 'Closed'}`,
            message: `Admin has ${opened ? 'opened' : 'closed'} ${w.label}${opened && w.extra ? w.extra : ''}.`,
            category: 'announcement',
            target_role: null,
            created_by: user.id,
          };
        });

      if (notifRows.length > 0) {
        await supabase.from('notifications').insert(notifRows);
      }

      void logActivity({
        actorId: user.id,
        actorRole: 'admin',
        action: 'portal_settings_updated',
        entityType: 'academic_settings',
        details: {
          portal_open: settings.portal_open,
          team_formation_open: Boolean(settings.team_formation_open),
          project_priority_open: Boolean(settings.project_priority_open),
          project_selection_open: settings.project_selection_open,
          submission_open: settings.submission_open,
        },
      });

      window.dispatchEvent(new Event('portal:data-updated'));
      window.dispatchEvent(new CustomEvent('portal:realtime-table', { detail: { table: 'academic_settings' } }));
      toast.success('Portal Settings Saved');
      load();
    }
  };

  if (loading) return <LoadingState />;
  if (!settings) return null;

  const ToggleSwitch = ({
    checked,
    onChange,
    label,
  }: {
    checked: boolean;
    onChange: (next: boolean) => void;
    label: string;
  }) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2.5 self-start sm:self-center group"
    >
      <span className="text-label-md font-semibold text-[#3B0764]">{label}</span>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
          checked ? 'bg-[#681B91]' : 'bg-[#D6CFD9]'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );

  const fmtPreview = (iso?: string | null) => {
    if (!iso) return 'Not set';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Not set';
    return format(d, 'dd MMM yyyy • hh:mm a');
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Portal Settings</h1>
          <p className="text-body-md text-[#6B6370]">
            Enable or disable academic workflows and configure exact date/time windows.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <StatusBadge status={settings.portal_open ? 'open' : 'closed'} label={settings.portal_open ? 'PORTAL OPEN' : 'PORTAL CLOSED'} />
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="px-5 py-2 rounded-full bg-light-primary text-light-on-primary text-label-md font-bold hover:bg-[#521373] inline-flex items-center gap-2 shadow-sm"
          >
            <Save className="w-4 h-4" /> Save Settings
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 flex flex-col gap-5">
          {/* 1. Master Portal & Academic Year */}
          <div className="bg-light-surface border border-light-outline-variant rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Core</span>
                <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Master Portal &amp; Academic Year</h2>
                <p className="text-body-md text-[#6B6370]">Controls global student and faculty portal availability.</p>
              </div>
              <ToggleSwitch
                checked={settings.portal_open}
                onChange={(v) => setSettings({ ...settings, portal_open: v })}
                label={settings.portal_open ? 'Enabled' : 'Disabled'}
              />
            </div>

            <div className="bg-[#F9F6FB] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="text-label-lg text-[#3B0764]">Active Academic Year</label>
              <select
                value={settings.academic_year_id || ''}
                onChange={(e) => setSettings({ ...settings, academic_year_id: e.target.value })}
                className="px-3.5 py-2 rounded-lg border border-light-outline-variant bg-light-surface text-body-md sm:w-64"
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>{y.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* 2. Team Join / Formation Control */}
          <div className="bg-light-surface border border-light-outline-variant rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Student Teams</span>
                  <StatusBadge status={settings.team_formation_open ? 'open' : 'closed'} label={settings.team_formation_open ? 'OPEN' : 'CLOSED'} />
                </div>
                <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Team Join / Formation</h2>
                <p className="text-body-md text-[#6B6370]">Allow students to create draft teams, share join codes, and finalize their Team ID.</p>
              </div>
              <ToggleSwitch
                checked={Boolean(settings.team_formation_open)}
                onChange={(v) => setSettings({ ...settings, team_formation_open: v })}
                label={settings.team_formation_open ? 'Open' : 'Closed'}
              />
            </div>

            {settings.team_formation_open && (
              <div className="bg-[#F9F6FB] rounded-xl p-4 flex flex-col gap-3 border border-light-outline-variant/60">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <DateTimePicker
                    label="Team Formation Deadline"
                    labelClassName="text-label-md text-[#A16207]"
                    value={settings.team_formation_deadline}
                    onChange={(iso) => setSettings({ ...settings, team_formation_deadline: iso })}
                  />
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-[#3B0764]">Min Team Size</label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={settings.min_team_size ?? 2}
                      onChange={(e) => setSettings({ ...settings, min_team_size: Number(e.target.value) })}
                      className="px-3 py-2.5 rounded-xl border border-light-outline-variant bg-light-surface font-mono text-mono-sm"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-[#3B0764]">Max Team Size</label>
                    <input
                      type="number"
                      min={2}
                      max={6}
                      value={settings.max_team_size ?? 3}
                      onChange={(e) => setSettings({ ...settings, max_team_size: Number(e.target.value) })}
                      className="px-3 py-2.5 rounded-xl border border-light-outline-variant bg-light-surface font-mono text-mono-sm"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E0EB] text-label-sm">
                  <Clock className="w-3.5 h-3.5 text-[#681B91]" />
                  <span className="text-[#6B6370]">Selected Deadline:</span>
                  <span className="font-mono font-bold text-[#3B0764] bg-white px-2.5 py-0.5 rounded-full border border-[#E5E0EB]">
                    {fmtPreview(settings.team_formation_deadline)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 3A. Project View & Top-5 Priority Window */}
          <div className="bg-light-surface border border-light-outline-variant rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Priority</span>
                  <StatusBadge status={settings.project_priority_open ? 'open' : 'closed'} label={settings.project_priority_open ? 'OPEN' : 'CLOSED'} />
                </div>
                <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Project View &amp; Top-5 Priority Selection</h2>
                <p className="text-body-md text-[#6B6370]">Allow Team Leaders to preview projects and mark their top 5 preferred projects before selection opens.</p>
              </div>
              <ToggleSwitch
                checked={Boolean(settings.project_priority_open)}
                onChange={(v) => setSettings({ ...settings, project_priority_open: v })}
                label={settings.project_priority_open ? 'Open' : 'Closed'}
              />
            </div>
          </div>

          {/* 3. Project Selection Portal Control */}
          <div className="bg-light-surface border border-light-outline-variant rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FDE68A] text-[#78350F] text-label-sm font-bold">Allotment</span>
                  <StatusBadge status={settings.project_selection_open ? 'open' : 'closed'} label={settings.project_selection_open ? 'OPEN' : 'CLOSED'} />
                </div>
                <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Project Selection Window</h2>
                <p className="text-body-md text-[#6B6370]">
                  Exclusive Team Leader selection window. When open, all non-Team-Leader users are logged out; only Team Leaders and Admin can access the portal.
                </p>
              </div>
              <ToggleSwitch
                checked={settings.project_selection_open}
                onChange={(v) => setSettings({ ...settings, project_selection_open: v })}
                label={settings.project_selection_open ? 'Open' : 'Closed'}
              />
            </div>

            {settings.project_selection_open && (
              <div className="bg-[#F9F6FB] rounded-xl p-4 flex flex-col gap-3 border border-light-outline-variant/60">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <DateTimePicker
                    label="Selection Start"
                    value={settings.project_selection_start}
                    onChange={(iso) => setSettings({ ...settings, project_selection_start: iso })}
                  />
                  <DateTimePicker
                    label="Selection End / Deadline"
                    labelClassName="text-label-md text-[#A16207]"
                    value={settings.project_selection_end}
                    onChange={(iso) => setSettings({ ...settings, project_selection_end: iso })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E5E0EB] text-label-sm">
                  <span className="inline-flex items-center gap-1.5 text-[#6B6370]">
                    <Clock className="w-3.5 h-3.5 text-[#15803D]" /> Start:
                    <strong className="font-mono text-[#3B0764] bg-white px-2.5 py-0.5 rounded-full border border-[#E5E0EB]">
                      {fmtPreview(settings.project_selection_start)}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#6B6370]">
                    <Clock className="w-3.5 h-3.5 text-[#A16207]" /> End:
                    <strong className="font-mono text-[#3B0764] bg-white px-2.5 py-0.5 rounded-full border border-[#E5E0EB]">
                      {fmtPreview(settings.project_selection_end)}
                    </strong>
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 4. Review PDF Submissions Control */}
          <div className="bg-light-surface border border-light-outline-variant rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Reviews</span>
                  <StatusBadge status={settings.submission_open ? 'open' : 'closed'} label={settings.submission_open ? 'OPEN' : 'CLOSED'} />
                </div>
                <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Review PDF Submissions</h2>
                <p className="text-body-md text-[#6B6370]">Allow student teams to upload or replace review presentation PDFs.</p>
              </div>
              <ToggleSwitch
                checked={settings.submission_open}
                onChange={(v) => setSettings({ ...settings, submission_open: v })}
                label={settings.submission_open ? 'Open' : 'Closed'}
              />
            </div>

            {settings.submission_open && (
              <div className="bg-[#F9F6FB] rounded-xl p-4 flex flex-col gap-3 border border-light-outline-variant/60">
                <div className="sm:max-w-md">
                  <DateTimePicker
                    label="Submission Deadline"
                    labelClassName="text-label-md text-[#A16207]"
                    value={settings.submission_deadline}
                    onChange={(iso) => setSettings({ ...settings, submission_deadline: iso })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E0EB] text-label-sm">
                  <Clock className="w-3.5 h-3.5 text-[#681B91]" />
                  <span className="text-[#6B6370]">Submission Cutoff:</span>
                  <span className="font-mono font-bold text-[#3B0764] bg-white px-2.5 py-0.5 rounded-full border border-[#E5E0EB]">
                    {fmtPreview(settings.submission_deadline)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Summary & Window Preview */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <h3 className="font-headline text-title-md text-[#3B0764] font-bold">Live Portal Summary</h3>
            <div className="flex flex-col gap-2.5">
              {[
                { label: 'Master Portal', open: settings.portal_open, sub: years.find((y) => y.id === settings.academic_year_id)?.name || 'Default Year' },
                { label: 'Team Formation', open: Boolean(settings.team_formation_open), sub: `${settings.min_team_size ?? 2}–${settings.max_team_size ?? 3} members • ${fmtPreview(settings.team_formation_deadline)}` },
                { label: 'Project Selection', open: settings.project_selection_open, sub: `${fmtPreview(settings.project_selection_start)} → ${fmtPreview(settings.project_selection_end)}` },
                { label: 'Review Submissions', open: settings.submission_open, sub: fmtPreview(settings.submission_deadline) },
              ].map((item) => (
                <div key={item.label} className="p-3.5 rounded-xl bg-[#F7F5F9] flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-label-md font-bold text-[#3B0764]">{item.label}</p>
                    <p className="text-body-sm text-[#6B6370] mt-0.5 break-words">{item.sub}</p>
                  </div>
                  {item.open ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-bold inline-flex items-center gap-1 shrink-0">
                      <CheckCircle2 className="w-3 h-3" /> Open
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-[11px] font-bold inline-flex items-center gap-1 shrink-0">
                      <Lock className="w-3 h-3" /> Closed
                    </span>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="w-full py-2.5 px-5 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4" /> Save Portal Settings
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleSave}
        loading={saving}
        title="Confirm Portal Settings"
        message="Apply these portal availability and deadline changes across all student, supervisor, and reviewer workspaces?"
        confirmLabel="Apply Settings"
      />
    </div>
  );
}

export function CoordinatorSystemSettingsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [settings, setSettings] = useState<AcademicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.from('academic_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle().then(({ data }) => {
      setSettings((data as AcademicSettings) || null);
      setLoading(false);
    });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings || !user) return;
    setSaving(true);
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
    if (error) toast.error('Update Failed', error.message);
    else toast.success('System & Marking Configuration Saved');
  };

  if (loading) return <LoadingState />;
  if (!settings) return null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">System Settings &amp; Marking Rules</h1>
        <p className="text-body-md text-[#6B6370]">
          Admin-level academic rules, team capacity limits, project exclusivity, and review maximum marks.
        </p>
      </div>

      <form onSubmit={save} className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 flex flex-col gap-5">
          {/* Team & Project Rules */}
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Capacity &amp; Rules</span>
                <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Team Size &amp; Project Exclusivity</h2>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#F9F6FB] rounded-xl p-4 flex flex-col gap-1.5">
                <label className="text-label-md font-bold text-[#3B0764]">Max Team Size</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={settings.max_team_size}
                  onChange={(e) => setSettings({ ...settings, max_team_size: Number(e.target.value) })}
                  className="px-3.5 py-2.5 rounded-lg border border-light-outline-variant bg-white font-mono text-mono-sm"
                />
                <span className="text-body-sm text-[#6B6370]">Maximum students permitted in a finalized team.</span>
              </div>
              <div className="bg-[#F9F6FB] rounded-xl p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-label-md font-bold text-[#3B0764]">Exclusive Projects</p>
                  <p className="text-body-sm text-[#6B6370] mt-0.5">Lock each project to a single team once claimed.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.allow_exclusive_projects}
                  onClick={() => setSettings({ ...settings, allow_exclusive_projects: !settings.allow_exclusive_projects })}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                    settings.allow_exclusive_projects ? 'bg-[#681B91]' : 'bg-[#D6CFD9]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                      settings.allow_exclusive_projects ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Review Marking Maximums */}
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
            <div>
              <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Evaluation Scale</span>
              <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Review Stage Maximum Marks</h2>
              <p className="text-body-sm text-[#6B6370]">Configure maximum marks for 0th, 1st, 2nd, and 3rd reviews.</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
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
                    className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white font-mono text-mono-sm font-bold text-[#3B0764]"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Summary Column */}
        <div className="xl:col-span-4 bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
          <h3 className="font-headline text-title-md text-[#3B0764] font-bold">Configuration Summary</h3>
          <div className="flex flex-col gap-2.5">
            <div className="p-3 rounded-xl bg-[#F7F5F9] flex items-center justify-between">
              <span className="text-label-md text-[#6B6370]">Max Team Size</span>
              <span className="font-mono font-bold text-[#3B0764]">{settings.max_team_size} Students</span>
            </div>
            <div className="p-3 rounded-xl bg-[#F7F5F9] flex items-center justify-between">
              <span className="text-label-md text-[#6B6370]">Exclusive Locking</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${settings.allow_exclusive_projects ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEE2E2] text-[#B91C1C]'}`}>
                {settings.allow_exclusive_projects ? 'Enforced' : 'Off'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#F7F5F9] flex items-center justify-between">
              <span className="text-label-md text-[#6B6370]">Total Review Marks</span>
              <span className="font-mono font-bold text-[#681B91]">
                {settings.review_0_max + settings.review_1_max + settings.review_2_max + settings.review_3_max}
              </span>
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-5 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function CoordinatorCalendarPage() {
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from('review_schedules').select('*').order('scheduled_date').then(({ data }) => {
      setSchedules((data || []) as ReviewSchedule[]);
      setLoading(false);
    });
  }, []);

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Academic Calendar</h1>
        <p className="text-body-md text-light-on-surface-variant">Institutional review milestones and submission dates.</p>
      </div>
      <div className="flex flex-col gap-3">
        {schedules.map((s) => (
          <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded bg-light-primary-container text-light-primary flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <p className="text-label-lg text-light-on-surface">Stage {s.stage}: {s.title}</p>
                <p className="text-body-md text-light-on-surface-variant">
                  {format(new Date(s.scheduled_date), 'dd MMM yyyy')} &bull; {s.venue || 'TBA'}
                </p>
              </div>
            </div>
            <StatusBadge status={s.status} />
          </div>
        ))}
      </div>
    </div>
  );
}

import React, { useEffect, useState, useCallback } from 'react';
import { Save, Calendar } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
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
      setSettings(setRes.data as AcademicSettings);
    } else {
      setSettings({
        id: '',
        academic_year_id: yrList[0]?.id || null,
        portal_open: true,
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
      });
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
    if (error) toast.error('Save Failed', error.message);
    else {
      toast.success('Portal Settings Saved');
      load();
    }
  };

  if (loading) return <LoadingState />;
  if (!settings) return null;

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Portal Settings</h1>
          <p className="text-body-md text-[#6B6370]">
            Enable or disable academic workflows and configure the exact rules for each active stage.
          </p>
        </div>
        <StatusBadge status={settings.portal_open ? 'open' : 'closed'} label={settings.portal_open ? 'PORTAL OPEN' : 'PORTAL CLOSED'} />
      </div>

      {/* 1. Master Portal & Academic Year */}
      <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Core</span>
            <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Master Portal &amp; Academic Year</h2>
            <p className="text-body-md text-[#6B6370]">Controls global student and faculty portal availability.</p>
          </div>
          <label className="inline-flex items-center gap-2.5 cursor-pointer self-start sm:self-center">
            <span className="text-label-md text-light-on-surface">{settings.portal_open ? 'Enabled' : 'Disabled'}</span>
            <input
              type="checkbox"
              checked={settings.portal_open}
              onChange={(e) => setSettings({ ...settings, portal_open: e.target.checked })}
              className="w-5 h-5 text-light-primary rounded"
            />
          </label>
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
      <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Student Teams</span>
              <StatusBadge status={settings.team_formation_open ? 'open' : 'closed'} label={settings.team_formation_open ? 'OPEN' : 'CLOSED'} />
            </div>
            <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Team Join / Formation</h2>
            <p className="text-body-md text-[#6B6370]">Allow students to create draft teams, share join codes, and finalize their Team ID.</p>
          </div>
          <label className="inline-flex items-center gap-2.5 cursor-pointer self-start sm:self-center">
            <span className="text-label-md text-light-on-surface">{settings.team_formation_open ? 'Open' : 'Closed'}</span>
            <input
              type="checkbox"
              checked={Boolean(settings.team_formation_open)}
              onChange={(e) => setSettings({ ...settings, team_formation_open: e.target.checked })}
              className="w-5 h-5 text-light-primary rounded"
            />
          </label>
        </div>

        {settings.team_formation_open && (
          <div className="bg-[#F9F6FB] rounded-xl p-4 grid grid-cols-1 lg:grid-cols-3 gap-4 border border-light-outline-variant/60">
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
        )}
      </div>

      {/* 3. Project Selection Portal Control */}
      <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#FDE68A] text-[#78350F] text-label-sm font-bold">Allotment</span>
              <StatusBadge status={settings.project_selection_open ? 'open' : 'closed'} label={settings.project_selection_open ? 'OPEN' : 'CLOSED'} />
            </div>
            <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Project Selection Window</h2>
            <p className="text-body-md text-[#6B6370]">Allow finalized teams to claim available capstone projects.</p>
          </div>
          <label className="inline-flex items-center gap-2.5 cursor-pointer self-start sm:self-center">
            <span className="text-label-md text-light-on-surface">{settings.project_selection_open ? 'Open' : 'Closed'}</span>
            <input
              type="checkbox"
              checked={settings.project_selection_open}
              onChange={(e) => setSettings({ ...settings, project_selection_open: e.target.checked })}
              className="w-5 h-5 text-light-primary rounded"
            />
          </label>
        </div>

        {settings.project_selection_open && (
          <div className="bg-[#F9F6FB] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4 border border-light-outline-variant/60">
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
        )}
      </div>

      {/* 4. Review PDF Submissions Control */}
      <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Reviews</span>
              <StatusBadge status={settings.submission_open ? 'open' : 'closed'} label={settings.submission_open ? 'OPEN' : 'CLOSED'} />
            </div>
            <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">Review PDF Submissions</h2>
            <p className="text-body-md text-[#6B6370]">Allow student teams to upload or replace review presentation PDFs.</p>
          </div>
          <label className="inline-flex items-center gap-2.5 cursor-pointer self-start sm:self-center">
            <span className="text-label-md text-light-on-surface">{settings.submission_open ? 'Open' : 'Closed'}</span>
            <input
              type="checkbox"
              checked={settings.submission_open}
              onChange={(e) => setSettings({ ...settings, submission_open: e.target.checked })}
              className="w-5 h-5 text-light-primary rounded"
            />
          </label>
        </div>

        {settings.submission_open && (
          <div className="bg-[#F9F6FB] rounded-xl p-4 border border-light-outline-variant/60 sm:max-w-md">
            <DateTimePicker
              label="Submission Deadline"
              labelClassName="text-label-md text-[#A16207]"
              value={settings.submission_deadline}
              onChange={(iso) => setSettings({ ...settings, submission_deadline: iso })}
            />
          </div>
        )}
      </div>

      {/* 5. External Reviewer Control */}
      <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Evaluation Panel</span>
            <StatusBadge
              status={settings.external_review_enabled ? 'open' : 'closed'}
              label={settings.external_review_enabled ? 'ENABLED' : 'DISABLED'}
            />
          </div>
          <h2 className="font-headline text-title-md text-[#3B0764] mt-1.5">External Reviewer Evaluation</h2>
          <p className="text-body-md text-[#6B6370]">
            Supervisor and Internal Reviewer are always required. Enable this only when an External Reviewer is also needed.
          </p>
        </div>
        <label className="inline-flex items-center gap-2.5 cursor-pointer self-start sm:self-center">
          <span className="text-label-md text-light-on-surface">{settings.external_review_enabled ? 'Enabled' : 'Disabled'}</span>
          <input
            type="checkbox"
            checked={Boolean(settings.external_review_enabled)}
            onChange={(e) => setSettings({ ...settings, external_review_enabled: e.target.checked })}
            className="w-5 h-5 text-light-primary rounded"
          />
        </label>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="px-6 py-3 rounded-full bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-2 shadow-sm"
        >
          <Save className="w-4 h-4" /> Save Portal Settings
        </button>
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
    <div className="flex flex-col gap-6 max-w-3xl">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">System Settings &amp; Permissions</h1>
        <p className="text-body-md text-light-on-surface-variant">Coordinator-only academic rules, team limits, and marking configuration.</p>
      </div>
      <form onSubmit={save} className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-light-on-surface">Max Team Size</label>
            <input
              type="number"
              min={1}
              max={8}
              value={settings.max_team_size}
              onChange={(e) => setSettings({ ...settings, max_team_size: Number(e.target.value) })}
              className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md"
            />
          </div>
          <label className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low flex items-center justify-between cursor-pointer self-end">
            <span className="text-label-md text-light-on-surface">Enforce Exclusive Projects</span>
            <input
              type="checkbox"
              checked={settings.allow_exclusive_projects}
              onChange={(e) => setSettings({ ...settings, allow_exclusive_projects: e.target.checked })}
              className="w-4 h-4 text-light-primary rounded"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {([
            ['review_0_max', '0th Review Max'],
            ['review_1_max', '1st Review Max'],
            ['review_2_max', '2nd Review Max'],
            ['review_3_max', '3rd Review Max'],
          ] as const).map(([key, label]) => (
            <div key={key} className="flex flex-col gap-1">
              <label className="text-label-md text-light-on-surface-variant">{label}</label>
              <input
                type="number"
                value={settings[key]}
                onChange={(e) => setSettings({ ...settings, [key]: Number(e.target.value) })}
                className="px-3 py-2 rounded border border-light-outline-variant font-mono text-mono-sm"
              />
            </div>
          ))}
        </div>
        <div className="flex justify-end pt-2">
          <button type="submit" disabled={saving} className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg">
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

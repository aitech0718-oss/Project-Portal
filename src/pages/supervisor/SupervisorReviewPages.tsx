import React, { useEffect, useState, useCallback } from 'react';
import { Calendar, Eye, Download, ShieldAlert } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getSignedFileUrl } from '@/services/storageService';
import { MarksEntryPanel } from '@/components/MarksEntryPanel';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PdfPreviewModal } from '@/components/ui/Modal';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Team, ReviewSchedule, ReviewSubmission, ReviewMarks } from '@/types/database';

function useSupervisedTeams() {
  const { faculty } = useAuth();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!faculty) {
      setLoading(false);
      return;
    }
    supabase
      .from('supervisor_allocations')
      .select('team:teams(*)')
      .eq('faculty_id', faculty.id)
      .then(({ data }) => {
        setTeams(((data || []) as unknown as Array<{ team: Team }>).map((a) => a.team).filter(Boolean));
        setLoading(false);
      });
  }, [faculty]);

  return { teams, loading };
}

export function SupervisorReviewManagementPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { teams, loading: teamsLoading } = useSupervisedTeams();
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);

  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [title, setTitle] = useState('');
  const [scheduledDate, setScheduledDate] = useState('');
  const [venue, setVenue] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(() => {
    supabase.from('review_schedules').select('*').order('scheduled_date').then(({ data }) => {
      const rows = ((data || []) as ReviewSchedule[]).filter(
        (s) => Boolean(s.scheduled_date) && (!s.review_type || s.review_type === 'supervisor' || s.review_type === 'general')
      );
      setSchedules(rows);
    });
    if (teams.length) {
      if (!selectedTeamId) setSelectedTeamId(teams[0].id);
      supabase
        .from('review_marks')
        .select('*')
        .in('team_id', teams.map((t) => t.id))
        .eq('evaluator_role', 'supervisor')
        .then(({ data }) => setMarks((data || []) as ReviewMarks[]));
    }
  }, [teams, selectedTeamId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduledDate) {
      toast.error('Date Required', 'You cannot schedule a review without a valid date.');
      return;
    }
    const team = teams.find((t) => t.id === selectedTeamId);
    setSaving(true);
    const { error } = await supabase.from('review_schedules').insert({
      stage,
      title: title.trim() || `Supervisor Stage ${stage} Review — ${team?.team_code || 'Team'}`,
      scheduled_date: scheduledDate,
      start_time: '09:30:00',
      end_time: '16:30:00',
      venue: venue.trim() || 'TBA',
      review_type: 'supervisor',
      team_id: team?.id || null,
      created_by: user?.id,
    });
    if (!error && team) {
      await supabase.from('notifications').insert({
        title: `Supervisor Scheduled Stage ${stage} Review`,
        message: `${team.team_code} review on ${scheduledDate} at ${venue.trim() || 'TBA'}.`,
        category: 'review',
        target_role: 'student',
        target_team_id: team.id,
        created_by: user?.id,
      });
    }
    setSaving(false);
    if (error) toast.error('Schedule Failed', error.message);
    else {
      toast.success('Review Scheduled', 'Team has been notified.');
      setTitle('');
      setScheduledDate('');
      setVenue('');
      loadData();
    }
  };

  if (teamsLoading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Review Management &amp; Scheduling</h1>
        <p className="text-body-md text-[#6B6370]">Schedule reviews for your supervised teams (date required) and track evaluation progress.</p>
      </div>

      <form onSubmit={handleSchedule} className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div className="flex flex-col gap-1">
          <label className="text-label-sm text-[#3B0764]">Team</label>
          <select value={selectedTeamId} onChange={(e) => setSelectedTeamId(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-light-surface text-body-md">
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.team_code}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-label-sm text-[#3B0764]">Stage</label>
          <select value={stage} onChange={(e) => setStage(Number(e.target.value) as 0 | 1 | 2 | 3)} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-light-surface text-body-md">
            <option value={0}>0th Review</option>
            <option value={1}>1st Review</option>
            <option value={2}>2nd Review</option>
            <option value={3}>3rd Review</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-label-sm text-[#A16207]">Review Date *</label>
          <input type="date" required value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-label-sm text-[#3B0764]">Title / Venue</label>
          <input type="text" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Venue or Meet link" className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
        </div>
        <button type="submit" disabled={saving || teams.length === 0} className="py-2.5 px-4 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] disabled:opacity-50">
          {saving ? 'Saving...' : 'Schedule Review'}
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {schedules.map((s) => {
          const completed = marks.filter((m) => m.stage === s.stage && m.is_submitted).length;
          return (
            <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                    Stage {s.stage}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#F3E8FF] text-[#681B91] text-label-sm font-semibold">
                    {s.review_type === 'supervisor' ? 'Supervisor Review' : 'General Review'}
                  </span>
                </div>
                <StatusBadge status={s.status} />
              </div>
              <h2 className="font-headline text-title-md text-[#3B0764] mt-1">{s.title}</h2>
              <p className="text-body-md text-[#A16207] font-bold flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-light-primary" />
                {format(new Date(s.scheduled_date), 'dd MMM yyyy')} &bull; <span className="font-normal text-[#6B6370]">{s.venue || 'TBA'}</span>
              </p>
              <p className="text-label-md text-[#3B0764] mt-2">
                Evaluated: {completed} / {teams.length} teams
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SupervisorSubmissionsPage() {
  const { teams, loading: teamsLoading } = useSupervisedTeams();
  const toast = useToast();
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [teamFilter, setTeamFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const load = useCallback(async () => {
    if (!teams.length) return;
    const { data } = await supabase
      .from('review_submissions')
      .select('*, team:teams(*)')
      .in('team_id', teams.map((t) => t.id))
      .order('updated_at', { ascending: false });
    setSubmissions(
      ((data || []) as ReviewSubmission[]).filter(
        (s) => !s.review_type || s.review_type === 'supervisor' || s.review_type === 'general'
      )
    );
  }, [teams]);

  useEffect(() => {
    load();
  }, [load]);

  if (teamsLoading) return <LoadingState />;

  const filtered = submissions.filter((s) => {
    const okTeam = teamFilter === 'all' || s.team_id === teamFilter;
    const okStage = stageFilter === 'all' || String(s.stage) === stageFilter;
    return okTeam && okStage;
  });

  const openPreview = async (sub: ReviewSubmission) => {
    try {
      const url = await getSignedFileUrl('review-submissions', sub.file_path);
      setPreviewTitle(`${sub.team?.team_code} — Stage ${sub.stage}`);
      setPreviewUrl(url);
      setPreviewOpen(true);
    } catch (err) {
      toast.error('Preview Failed', err instanceof Error ? err.message : 'Unable to open PDF.');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Student Submissions</h1>
        <p className="text-body-md text-light-on-surface-variant">Preview and download review PDFs uploaded by your supervised teams.</p>
      </div>

      <div className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row gap-3">
        <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
          <option value="all">All Supervised Teams</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>{t.team_code} — {t.team_name}</option>
          ))}
        </select>
        <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
          <option value="all">All Review Stages</option>
          <option value="0">0th Review</option>
          <option value="1">1st Review</option>
          <option value="2">2nd Review</option>
          <option value="3">3rd Review</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No Submissions Found" description="No PDF submissions match the selected filters." />
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((s) => (
            <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-mono-sm text-light-primary font-bold">{s.team?.team_code}</span>
                  <span className="text-label-md text-light-on-surface-variant">Stage {s.stage}</span>
                  <StatusBadge status={s.status} />
                </div>
                <p className="text-label-lg text-light-on-surface mt-1">{s.file_name}</p>
                <p className="text-label-sm text-light-outline">
                  v{s.version} &bull; {format(new Date(s.updated_at), 'dd MMM yyyy, hh:mm a')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openPreview(s)}
                  className="px-3 py-2 rounded border border-light-outline-variant text-label-md text-light-primary hover:bg-light-surface-container inline-flex items-center gap-1.5"
                >
                  <Eye className="w-4 h-4" /> Preview
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const url = await getSignedFileUrl('review-submissions', s.file_path);
                    window.open(url, '_blank');
                  }}
                  className="px-3 py-2 rounded bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" /> Download
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title={previewTitle} url={previewUrl} />
    </div>
  );
}

export function SupervisorMarksPage() {
  const { teams, loading } = useSupervisedTeams();
  if (loading) return <LoadingState />;
  return (
    <MarksEntryPanel
      teams={teams}
      evaluatorRole="supervisor"
      title="Supervisor Marks"
      subtitle="Enter supervisor evaluation marks for 0th, 1st, 2nd, and 3rd reviews. Stored separately from reviewer marks."
    />
  );
}

export function SupervisorInternalMarksPage() {
  const { user } = useAuth();
  const [internalTeams, setInternalTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    supabase
      .from('reviewer_allocations')
      .select('team:teams(*)')
      .eq('reviewer_id', user.id)
      .eq('reviewer_type', 'internal')
      .then(({ data }) => {
        setInternalTeams(((data || []) as unknown as Array<{ team: Team }>).map((r) => r.team).filter(Boolean));
        setLoading(false);
      });
  }, [user]);

  if (loading) return <LoadingState />;
  if (internalTeams.length === 0) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="No Internal Reviewer Assignment"
        description="You are only permitted to enter Internal Reviewer marks for teams explicitly assigned to you as Internal Reviewer by the Coordinator."
      />
    );
  }

  return (
    <MarksEntryPanel
      teams={internalTeams}
      evaluatorRole="internal_reviewer"
      title="Internal Reviewer Marks"
      subtitle="Enter Internal Reviewer evaluation marks for your assigned teams. Kept strictly separate from Supervisor marks."
    />
  );
}

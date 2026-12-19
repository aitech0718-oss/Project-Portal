import React, { useEffect, useState, useCallback } from 'react';
import { Calendar, Lock, Unlock, Eye, CheckCircle2, Download } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getSignedFileUrl } from '@/services/storageService';
import { exportToCsv, exportPrintPdf } from '@/services/exportService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PdfPreviewModal } from '@/components/ui/Modal';
import { LoadingState } from '@/components/ui/EmptyState';
import type { ReviewSchedule, ReviewMarks, ReviewSubmission, Team, TeamMemberWithStudent } from '@/types/database';

export function CoordinatorReviewSchedulingPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [reviewType, setReviewType] = useState<'supervisor' | 'internal_reviewer' | 'external_reviewer' | 'general'>('general');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [venue, setVenue] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase.from('review_schedules').select('*').order('stage');
    setSchedules((data || []) as ReviewSchedule[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) return;
    const { error } = await supabase.from('review_schedules').insert({
      stage,
      title: title.trim(),
      scheduled_date: date,
      start_time: '09:30:00',
      end_time: '16:30:00',
      venue: venue.trim() || 'TBA',
      review_type: reviewType,
      created_by: user?.id,
    });
    if (error) toast.error('Schedule Failed', error.message);
    else {
      await supabase.from('notifications').insert({
        title: `Review Scheduled: Stage ${stage}`,
        message: `${title.trim()} scheduled on ${date} at ${venue.trim() || 'TBA'}.`,
        category: 'review',
        created_by: user?.id,
      });
      toast.success('Review Scheduled & Users Notified');
      setTitle('');
      setDate('');
      setVenue('');
      load();
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Review Scheduling</h1>
        <p className="text-body-md text-light-on-surface-variant">Configure 0th, 1st, 2nd, and 3rd review schedules and notify participants.</p>
      </div>

      <form onSubmit={handleSave} className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div className="flex flex-col gap-1">
          <label className="text-label-md">Review Track</label>
          <select value={reviewType} onChange={(e) => setReviewType(e.target.value as 'supervisor' | 'internal_reviewer' | 'external_reviewer' | 'general')} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
            <option value="supervisor">Supervisor Review</option>
            <option value="internal_reviewer">Internal Reviewer</option>
            <option value="external_reviewer">External Reviewer</option>
            <option value="general">General</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-label-md">Stage</label>
          <select value={stage} onChange={(e) => setStage(Number(e.target.value) as 0 | 1 | 2 | 3)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
            <option value={0}>0th Review</option>
            <option value={1}>1st Review</option>
            <option value={2}>2nd Review</option>
            <option value={3}>3rd Review</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-label-md">Title</label>
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Review title" className="px-3 py-2 rounded border border-light-outline-variant text-body-md" />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-label-md">Date &amp; Venue</label>
          <div className="flex gap-2">
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="w-1/2 px-2 py-2 rounded border border-light-outline-variant text-body-md" />
            <input type="text" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Venue" className="w-1/2 px-2 py-2 rounded border border-light-outline-variant text-body-md" />
          </div>
        </div>
        <button type="submit" className="py-2 px-4 rounded bg-light-primary text-light-on-primary text-label-lg">
          Schedule &amp; Notify
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {schedules.map((s) => (
          <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-xl p-4 shadow-card flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-mono-sm text-light-primary">Stage {s.stage}</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-semibold">
                  {s.review_type === 'supervisor'
                    ? 'Supervisor Review'
                    : s.review_type === 'internal_reviewer'
                      ? 'Internal Reviewer'
                      : s.review_type === 'external_reviewer'
                        ? 'External Reviewer'
                        : 'General'}
                </span>
              </div>
              <p className="text-label-lg text-light-on-surface mt-1">{s.title}</p>
              <p className="text-body-md text-light-on-surface-variant flex items-center gap-1.5 mt-0.5">
                <Calendar className="w-4 h-4" /> {format(new Date(s.scheduled_date), 'dd MMM yyyy')} &bull; {s.venue}
              </p>
            </div>
            <StatusBadge status={s.status} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CoordinatorStudentMarksPage() {
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [viewMode, setViewMode] = useState<'team' | 'student'>('student');
  const [teams, setTeams] = useState<Team[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);
  const [externalEnabled, setExternalEnabled] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('review_marks').select('*').eq('is_submitted', true),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))'),
      supabase.from('academic_settings').select('external_review_enabled').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    ]).then(([tRes, mRes, memRes, setRes]) => {
      setTeams((tRes.data || []) as Team[]);
      setMarks((mRes.data || []) as ReviewMarks[]);
      setMembers((memRes.data || []) as TeamMemberWithStudent[]);
      setExternalEnabled(Boolean((setRes.data as { external_review_enabled?: boolean } | null)?.external_review_enabled));
      setLoading(false);
    });
  }, []);

  if (loading) return <LoadingState />;

  const exportTeamWise = () => {
    const rows = teams.map((t) => {
      const s0 = marks.filter((m) => m.team_id === t.id && m.stage === 0).reduce((a, b) => a + b.total_marks, 0);
      const s1 = marks.filter((m) => m.team_id === t.id && m.stage === 1).reduce((a, b) => a + b.total_marks, 0);
      const s2 = marks.filter((m) => m.team_id === t.id && m.stage === 2).reduce((a, b) => a + b.total_marks, 0);
      const s3 = marks.filter((m) => m.team_id === t.id && m.stage === 3).reduce((a, b) => a + b.total_marks, 0);
      return {
        TeamCode: t.team_code,
        TeamName: t.team_name,
        Section: t.section || 'A',
        Review0_Total: s0,
        Review1_Total: s1,
        Review2_Total: s2,
        Review3_Total: s3,
        GrandTotal: s0 + s1 + s2 + s3,
      };
    });
    exportToCsv('marks_team_wise', rows);
  };

  const exportReviewWise = () => {
    const rows = teams.map((t) => {
      const sup = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'supervisor');
      const intR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'internal_reviewer');
      const extR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'external_reviewer');
      return {
        Stage: `Review ${stage}`,
        TeamCode: t.team_code,
        TeamName: t.team_name,
        Supervisor: sup ? `${sup.total_marks}/${sup.max_marks}` : '0',
        InternalReviewer: intR ? `${intR.total_marks}/${intR.max_marks}` : '0',
        ExternalReviewer: extR ? `${extR.total_marks}/${extR.max_marks}` : '0',
      };
    });
    exportToCsv(`marks_review_${stage}_wise`, rows);
  };

  const exportStudentWise = () => {
    const teamMap = new Map(teams.map((t) => [t.id, t]));
    const rows = members.map((m) => {
      const t = teamMap.get(m.team_id);
      const sup = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'supervisor');
      const intR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'internal_reviewer');
      const extR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'external_reviewer');
      return {
        RegisterNumber: m.student?.register_number || '',
        StudentName: m.student?.profile?.full_name || '',
        Section: m.student?.section || t?.section || 'A',
        TeamCode: t?.team_code || '',
        Stage: `Review ${stage}`,
        Supervisor: sup?.total_marks ?? 0,
        InternalReviewer: intR?.total_marks ?? 0,
        ExternalReviewer: extR?.total_marks ?? 0,
      };
    });
    exportToCsv(`marks_student_wise_review_${stage}`, rows);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Student Marks Overview</h1>
          <p className="text-body-md text-light-on-surface-variant">Separate columns for Supervisor, Internal Reviewer, and External Reviewer marks.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={exportTeamWise} className="px-3 py-2 rounded-full border border-light-outline-variant text-label-sm hover:bg-light-surface-container inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Team-wise CSV
          </button>
          <button type="button" onClick={exportReviewWise} className="px-3 py-2 rounded-full border border-light-outline-variant text-label-sm hover:bg-light-surface-container inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Review-wise CSV
          </button>
          <button type="button" onClick={exportStudentWise} className="px-3 py-2 rounded-full border border-light-primary text-light-primary text-label-sm hover:bg-light-primary hover:text-light-on-primary inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Student-wise CSV
          </button>
          <button
            type="button"
            onClick={() => {
              if (viewMode === 'student') {
                const teamMap = new Map(teams.map((t) => [t.id, t]));
                exportPrintPdf(
                  `Stage ${stage} Student-Wise Marks Report`,
                  'Team marks allocated to each individual student member',
                  ['Register No', 'Student Name', 'Team', 'Supervisor', 'Internal', 'External', 'Average'],
                  members.map((m) => {
                    const t = teamMap.get(m.team_id);
                    const sup = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'supervisor');
                    const intR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'internal_reviewer');
                    const extR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'external_reviewer');
                    const vals = [sup?.total_marks, intR?.total_marks, extR?.total_marks].filter((v): v is number => typeof v === 'number');
                    const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';
                    return [
                      m.student?.register_number || '—',
                      m.student?.profile?.full_name || 'Student',
                      t ? `${t.team_code} (${t.team_name})` : '—',
                      sup ? `${sup.total_marks}/${sup.max_marks}` : '—',
                      intR ? `${intR.total_marks}/${intR.max_marks}` : '—',
                      extR ? `${extR.total_marks}/${extR.max_marks}` : '—',
                      avg,
                    ];
                  })
                );
              } else {
                exportPrintPdf(
                  `Stage ${stage} Team-Wise Marks Report`,
                  'Supervisor, Internal & External Reviewer Evaluation Summary',
                  ['Team Code', 'Team Name', 'Supervisor', 'Internal', 'External'],
                  teams.map((t) => {
                    const sup = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'supervisor');
                    const intR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'internal_reviewer');
                    const extR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'external_reviewer');
                    return [
                      t.team_code,
                      t.team_name,
                      sup ? `${sup.total_marks}/${sup.max_marks}` : '—',
                      intR ? `${intR.total_marks}/${intR.max_marks}` : '—',
                      extR ? `${extR.total_marks}/${extR.max_marks}` : '—',
                    ];
                  })
                );
              }
            }}
            className="px-3.5 py-2 rounded-full bg-light-primary text-light-on-primary text-label-sm inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Print PDF
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {([0, 1, 2, 3] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStage(st)}
              className={`px-4 py-1.5 rounded-full text-label-md transition-colors ${
                stage === st
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container'
              }`}
            >
              {st === 0 ? '0th Review (25)' : `${st}${st === 1 ? 'st' : st === 2 ? 'nd' : 'rd'} Review (50)`}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-full bg-[#F3EFF6] p-1">
          <button
            type="button"
            onClick={() => setViewMode('student')}
            className={`px-3.5 py-1 rounded-full text-label-sm font-bold transition-colors ${
              viewMode === 'student' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
            }`}
          >
            Student-Wise (Allocated)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('team')}
            className={`px-3.5 py-1 rounded-full text-label-sm font-bold transition-colors ${
              viewMode === 'team' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
            }`}
          >
            Team-Wise
          </button>
        </div>
      </div>

      <div className="bg-light-surface border border-light-outline-variant rounded-xl overflow-x-auto shadow-card">
        {viewMode === 'student' ? (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-label-md text-light-on-surface-variant">
                <th className="px-4 py-3">Register No</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">Supervisor Marks</th>
                <th className="px-4 py-3">Internal Reviewer Marks</th>
                {externalEnabled && <th className="px-4 py-3">External Reviewer Marks</th>}
                <th className="px-4 py-3">Average</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60">
              {members.map((m) => {
                const t = teams.find((x) => x.id === m.team_id);
                const sup = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'supervisor');
                const intR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'internal_reviewer');
                const extR = externalEnabled ? marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'external_reviewer') : undefined;
                const vals = [sup?.total_marks, intR?.total_marks, extR?.total_marks].filter((v): v is number => typeof v === 'number');
                const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';

                return (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-mono text-mono-sm text-light-primary">{m.student?.register_number || '—'}</td>
                    <td className="px-4 py-3 text-label-lg text-light-on-surface">{m.student?.profile?.full_name || 'Student'}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-mono-sm text-light-primary">{t?.team_code || '—'}</span>
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-sm">{sup ? `${sup.total_marks}/${sup.max_marks}` : '—'}</td>
                    <td className="px-4 py-3 font-mono text-mono-sm">{intR ? `${intR.total_marks}/${intR.max_marks}` : '—'}</td>
                    {externalEnabled && <td className="px-4 py-3 font-mono text-mono-sm">{extR ? `${extR.total_marks}/${extR.max_marks}` : '—'}</td>}
                    <td className="px-4 py-3 font-mono text-mono-sm font-bold text-light-primary">{avg}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-label-md text-light-on-surface-variant">
              <th className="px-4 py-3">Team</th>
              <th className="px-4 py-3">Supervisor Marks</th>
              <th className="px-4 py-3">Internal Reviewer Marks</th>
              <th className="px-4 py-3">External Reviewer Marks</th>
              <th className="px-4 py-3">Average</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/60">
            {teams.map((t) => {
              const sup = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'supervisor');
              const intR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'internal_reviewer');
              const extR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'external_reviewer');
              const vals = [sup?.total_marks, intR?.total_marks, extR?.total_marks].filter((v): v is number => typeof v === 'number');
              const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';

              return (
                <tr key={t.id}>
                  <td className="px-4 py-3">
                    <span className="font-mono text-mono-sm text-light-primary">{t.team_code}</span>
                    <span className="block text-body-md text-light-on-surface-variant">{t.team_name}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-mono-sm">{sup ? `${sup.total_marks}/${sup.max_marks}` : '—'}</td>
                  <td className="px-4 py-3 font-mono text-mono-sm">{intR ? `${intR.total_marks}/${intR.max_marks}` : '—'}</td>
                  <td className="px-4 py-3 font-mono text-mono-sm">{extR ? `${extR.total_marks}/${extR.max_marks}` : '—'}</td>
                  <td className="px-4 py-3 font-mono text-mono-sm font-bold text-light-primary">{avg}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        )}
      </div>
    </div>
  );
}

export function CoordinatorMarksAuditPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('review_marks').select('*, team:teams(*)').order('stage');
    setMarks((data || []) as ReviewMarks[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleFinalize = async (m: ReviewMarks) => {
    const next = !m.is_finalized;
    const { error } = await supabase
      .from('review_marks')
      .update({
        is_finalized: next,
        finalized_by: next ? user?.id : null,
        finalized_at: next ? new Date().toISOString() : null,
      })
      .eq('id', m.id);
    if (error) toast.error('Audit Action Failed', error.message);
    else {
      toast.success(next ? 'Marks Finalized & Locked' : 'Marks Unlocked for Audit');
      load();
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Marks Audit &amp; Finalization</h1>
        <p className="text-body-md text-light-on-surface-variant">Verify totals and lock or unlock evaluation marks for academic audit.</p>
      </div>
      <div className="flex flex-col gap-3">
        {marks.map((m) => (
          <div key={m.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-mono-sm text-light-primary">{m.team?.team_code}</span>
                <span className="text-label-md">Stage {m.stage}</span>
                <StatusBadge status={m.is_finalized ? 'finalized' : m.is_submitted ? 'submitted' : 'pending'} />
              </div>
              <p className="text-body-md text-light-on-surface-variant mt-1">
                Role: {m.evaluator_role.replace('_', ' ')} &bull; Score: <strong className="font-mono">{m.total_marks}/{m.max_marks}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggleFinalize(m)}
              className={`px-3.5 py-2 rounded text-label-md inline-flex items-center gap-1.5 ${
                m.is_finalized
                  ? 'border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container'
                  : 'bg-light-primary text-light-on-primary hover:bg-[#521373]'
              }`}
            >
              {m.is_finalized ? <><Unlock className="w-4 h-4" /> Unlock</> : <><Lock className="w-4 h-4" /> Finalize</>}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CoordinatorSubmissionManagementPage() {
  const toast = useToast();
  const [subs, setSubs] = useState<ReviewSubmission[]>([]);
  const [stageFilter, setStageFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('review_submissions').select('*, team:teams(*)').order('updated_at', { ascending: false });
    setSubs((data || []) as ReviewSubmission[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (id: string, status: ReviewSubmission['status']) => {
    const { error } = await supabase.from('review_submissions').update({ status }).eq('id', id);
    if (error) toast.error('Status Update Failed', error.message);
    else {
      toast.success('Submission Status Updated');
      load();
    }
  };

  if (loading) return <LoadingState />;
  const filtered = stageFilter === 'all' ? subs : subs.filter((s) => String(s.stage) === stageFilter);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Submission Management</h1>
          <p className="text-body-md text-light-on-surface-variant">Review, approve, or request revisions for all uploaded team PDFs.</p>
        </div>
        <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md self-start">
          <option value="all">All Stages</option>
          <option value="0">0th Review</option>
          <option value="1">1st Review</option>
          <option value="2">2nd Review</option>
          <option value="3">3rd Review</option>
        </select>
      </div>

      <div className="flex flex-col gap-3">
        {filtered.map((s) => (
          <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-mono-sm text-light-primary">{s.team?.team_code}</span>
                <span className="text-label-md">Stage {s.stage}</span>
                <StatusBadge status={s.status} />
              </div>
              <p className="text-label-lg text-light-on-surface mt-1">{s.file_name}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const url = await getSignedFileUrl('review-submissions', s.file_path);
                  setPreviewUrl(url);
                  setPreviewOpen(true);
                }}
                className="px-3 py-1.5 rounded border border-light-outline-variant text-label-md text-light-primary inline-flex items-center gap-1"
              >
                <Eye className="w-4 h-4" /> Preview
              </button>
              <button
                type="button"
                onClick={() => updateStatus(s.id, 'approved')}
                className="px-3 py-1.5 rounded bg-success text-on-success text-label-md inline-flex items-center gap-1"
              >
                <CheckCircle2 className="w-4 h-4" /> Approve
              </button>
              <button
                type="button"
                onClick={() => updateStatus(s.id, 'revision_requested')}
                className="px-3 py-1.5 rounded bg-warning text-on-warning text-label-md"
              >
                Request Revision
              </button>
            </div>
          </div>
        ))}
      </div>

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Submission PDF" url={previewUrl} />
    </div>
  );
}

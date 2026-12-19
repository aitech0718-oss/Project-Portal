import React, { useEffect, useState, useCallback } from 'react';
import { Calendar, Eye, Download, ShieldAlert, Plus, CheckCircle2 } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getSignedFileUrl } from '@/services/storageService';
import { MarksEntryPanel } from '@/components/MarksEntryPanel';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal, PdfPreviewModal } from '@/components/ui/Modal';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Team, TeamMemberWithStudent, ReviewSchedule, ReviewSubmission, ReviewMarks, Meeting } from '@/types/database';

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
  const [sessions, setSessions] = useState<Meeting[]>([]);

  const [sessionTeamId, setSessionTeamId] = useState('');
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionDate, setSessionDate] = useState('');
  const [sessionTime, setSessionTime] = useState('10:00');
  const [sessionLocation, setSessionLocation] = useState('');
  const [sessionAgenda, setSessionAgenda] = useState('');
  const [savingSession, setSavingSession] = useState(false);

  const [completingSession, setCompletingSession] = useState<Meeting | null>(null);
  const [sessionMembers, setSessionMembers] = useState<TeamMemberWithStudent[]>([]);
  const [sessionAttendance, setSessionAttendance] = useState<Record<string, 'present' | 'absent' | 'late' | 'excused'>>({});
  const [sessionComments, setSessionComments] = useState('');
  const [savingComplete, setSavingComplete] = useState(false);

  const loadData = useCallback(() => {
    supabase.from('review_schedules').select('*').order('stage').then(({ data }) => {
      const rows = ((data || []) as ReviewSchedule[]).filter((s) => Boolean(s.scheduled_date));
      setSchedules(rows);
    });
    if (teams.length) {
      if (!sessionTeamId) setSessionTeamId(teams[0].id);
      const ids = teams.map((t) => t.id);
      supabase
        .from('review_marks')
        .select('*')
        .in('team_id', ids)
        .eq('evaluator_role', 'supervisor')
        .then(({ data }) => setMarks((data || []) as ReviewMarks[]));
      supabase
        .from('meetings')
        .select('*')
        .in('team_id', ids)
        .order('meeting_date', { ascending: false })
        .then(({ data }) => setSessions((data || []) as Meeting[]));
    }
  }, [teams, sessionTeamId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleScheduleSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !sessionTeamId || !sessionDate) return;
    const team = teams.find((t) => t.id === sessionTeamId);
    setSavingSession(true);
    const isoDate = new Date(`${sessionDate}T${sessionTime || '10:00'}:00`).toISOString();
    const { error } = await supabase.from('meetings').insert({
      team_id: sessionTeamId,
      title: sessionTitle.trim() || `Project Monitoring Session — ${team?.team_code || ''}`,
      agenda: sessionAgenda.trim() || 'Progress review and technical guidance (no marks)',
      meeting_date: isoDate,
      location_or_link: sessionLocation.trim() || 'Department Cabin / Online',
      status: 'scheduled',
      created_by: user.id,
    });
    if (!error && team) {
      await supabase.from('notifications').insert({
        title: 'Project Monitoring Session Scheduled',
        message: `Supervisor scheduled a progress check for ${team.team_code} on ${sessionDate} at ${sessionLocation.trim() || 'Department Cabin'}.`,
        category: 'instruction',
        target_role: 'student',
        target_team_id: team.id,
        created_by: user.id,
      });
    }
    setSavingSession(false);
    if (error) toast.error('Schedule Failed', error.message);
    else {
      toast.success('Monitoring Session Scheduled', 'Students have been notified.');
      setSessionTitle('');
      setSessionAgenda('');
      setSessionLocation('');
      setSessionDate('');
      loadData();
    }
  };

  const openCompletePopup = async (m: Meeting) => {
    setCompletingSession(m);
    setSessionComments(m.notes || '');
    const { data } = await supabase
      .from('team_members')
      .select('*, student:students(*, profile:profiles(*))')
      .eq('team_id', m.team_id);
    const mems = (data || []) as TeamMemberWithStudent[];
    setSessionMembers(mems);
    const initial: Record<string, 'present' | 'absent' | 'late' | 'excused'> = {};
    mems.forEach((mem) => {
      initial[mem.student_id] = m.attendance_records?.[mem.student_id] || 'present';
    });
    setSessionAttendance(initial);
  };

  const handleCompleteSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingSession) return;
    setSavingComplete(true);
    const { error } = await supabase
      .from('meetings')
      .update({
        status: 'completed',
        notes: sessionComments.trim() || 'Progress checked',
        attendance_records: sessionAttendance,
      })
      .eq('id', completingSession.id);
    setSavingComplete(false);
    if (error) toast.error('Update Failed', error.message);
    else {
      toast.success('Monitoring Session Completed', 'Progress comments and monitoring attendance saved.');
      setCompletingSession(null);
      loadData();
    }
  };

  if (teamsLoading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Monitoring Sessions &amp; Review Schedule</h1>
        <p className="text-body-md text-[#6B6370]">
          Schedule informal project monitoring sessions (progress check only, no marks) and view official Coordinator review dates.
        </p>
      </div>

      {/* Supervisor Project Monitoring Session Form */}
      <form onSubmit={handleScheduleSession} className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-md text-[#3B0764]">Schedule Project Monitoring Session</h2>
            <p className="text-body-md text-[#6B6370]">Guide your assigned teams and monitor project progress without assigning marks.</p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Progress Only</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-[#3B0764]">Team</label>
            <select value={sessionTeamId} onChange={(e) => setSessionTeamId(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md">
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.team_code} — {t.team_name}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-[#3B0764]">Session Title</label>
            <input type="text" value={sessionTitle} onChange={(e) => setSessionTitle(e.target.value)} placeholder="e.g. Week 4 Progress Check" className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-[#A16207]">Date &amp; Time *</label>
            <div className="flex gap-2">
              <input type="date" required value={sessionDate} onChange={(e) => setSessionDate(e.target.value)} className="w-3/5 px-2.5 py-2 rounded-lg border border-light-outline-variant text-body-md" />
              <input type="time" value={sessionTime} onChange={(e) => setSessionTime(e.target.value)} className="w-2/5 px-2 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-[#3B0764]">Venue / Meet Link</label>
            <input type="text" value={sessionLocation} onChange={(e) => setSessionLocation(e.target.value)} placeholder="Lab / Google Meet" className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <input
            type="text"
            value={sessionAgenda}
            onChange={(e) => setSessionAgenda(e.target.value)}
            placeholder="Progress agenda / topics to check..."
            className="flex-1 px-3 py-2 rounded-lg border border-light-outline-variant text-body-md"
          />
          <button
            type="submit"
            disabled={savingSession || teams.length === 0}
            className="px-5 py-2.5 rounded-full bg-light-primary text-white text-label-md font-bold hover:bg-[#521373] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            {savingSession ? 'Scheduling...' : 'Schedule Monitoring'}
          </button>
        </div>
      </form>

      {/* Scheduled Monitoring Sessions */}
      {sessions.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-[#3B0764]">My Scheduled Monitoring Sessions</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sessions.map((m) => {
              const t = teams.find((x) => x.id === m.team_id);
              return (
                <div key={m.id} className="bg-white border border-[#E5E0EB] rounded-xl p-4 shadow-card flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                        {t?.team_code || 'Team'}
                      </span>
                      <StatusBadge status={m.status} />
                    </div>
                    <p className="text-label-lg text-[#3B0764] mt-2">{m.title}</p>
                    {m.agenda && <p className="text-body-md text-[#6B6370] mt-0.5">{m.agenda}</p>}
                    <p className="text-label-md text-[#A16207] mt-1.5">
                      {format(new Date(m.meeting_date), 'dd MMM yyyy, hh:mm a')} &bull; <span className="text-[#6B6370]">{m.location_or_link || 'TBA'}</span>
                    </p>
                    {m.notes && (
                      <p className="text-body-md text-[#3B0764] bg-[#F9F6FB] p-2.5 rounded-lg mt-2 border border-[#E5E0EB]">
                        <strong>Progress Notes:</strong> {m.notes}
                      </p>
                    )}
                    {m.attendance_records && Object.keys(m.attendance_records).length > 0 && (
                      <p className="text-label-sm text-[#15803D] font-bold mt-1.5">
                        Monitoring Attendance: {Object.values(m.attendance_records).filter((v) => v === 'present' || v === 'late').length} / {Object.keys(m.attendance_records).length} Present
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openCompletePopup(m)}
                    className="self-start px-3.5 py-1.5 rounded-full border border-[#15803D] text-[#15803D] text-label-sm font-bold hover:bg-[#DCFCE7] inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {m.status === 'completed' ? 'View / Edit Progress & Attendance' : 'Complete & Record Attendance'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Official Coordinator Review Schedules */}
      <div className="flex flex-col gap-3">
        <h2 className="font-headline text-title-md text-[#3B0764]">Official Coordinator Review Schedule</h2>
        {schedules.length === 0 ? (
          <EmptyState title="No Reviews Scheduled Yet" description="Review schedules published by the Coordinator will appear here." />
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {schedules.map((s) => {
            const completed = marks.filter((m) => m.stage === s.stage && m.is_submitted).length;
            return (
              <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                    Stage {s.stage}
                  </span>
                  <StatusBadge status={s.status} />
                </div>
                <h3 className="font-headline text-title-md text-[#3B0764] mt-1">{s.title}</h3>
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
        )}
      </div>

      {/* Complete Monitoring Session Popup */}
      <Modal
        open={Boolean(completingSession)}
        onClose={() => setCompletingSession(null)}
        title={`Complete Monitoring Session — ${completingSession?.title || ''}`}
        subtitle="Record separate monitoring attendance (not mixed with 4 main review attendance) and progress comments."
        size="lg"
      >
        <form onSubmit={handleCompleteSession} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label className="text-label-md text-[#3B0764] font-bold">Monitoring Attendance</label>
            {sessionMembers.map((mem) => (
              <div key={mem.id} className="p-3 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <p className="text-label-md text-[#3B0764]">{mem.student?.profile?.full_name || 'Student'}</p>
                  <p className="font-mono text-label-sm text-[#5B1682]">{mem.student?.register_number}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['present', 'absent', 'late', 'excused'] as const).map((st) => {
                    const active = sessionAttendance[mem.student_id] === st;
                    const cls =
                      st === 'present'
                        ? active ? 'bg-[#16A34A] text-white border-[#16A34A]' : 'bg-white text-[#15803D] border-[#BBF7D0]'
                        : st === 'absent'
                          ? active ? 'bg-[#DC2626] text-white border-[#DC2626]' : 'bg-white text-[#B91C1C] border-[#FECACA]'
                          : st === 'late'
                            ? active ? 'bg-[#D97706] text-white border-[#D97706]' : 'bg-white text-[#B45309] border-[#FDE68A]'
                            : active ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-white text-[#1D4ED8] border-[#BFDBFE]';
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setSessionAttendance((prev) => ({ ...prev, [mem.student_id]: st }))}
                        className={`px-3 py-1 rounded-full text-label-sm font-bold capitalize border ${cls}`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-label-md text-[#3B0764] font-bold">Progress Comments</label>
            <textarea
              rows={3}
              required
              value={sessionComments}
              onChange={(e) => setSessionComments(e.target.value)}
              placeholder="Summarize project progress, blockers, and next steps..."
              className="px-3.5 py-2.5 rounded-xl border border-[#D9D2E3] text-body-md"
            />
          </div>

          <button
            type="submit"
            disabled={savingComplete}
            className="py-2.5 px-5 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] disabled:opacity-50"
          >
            {savingComplete ? 'Saving...' : 'Mark Done & Save Monitoring'}
          </button>
        </form>
      </Modal>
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
    setSubmissions((data || []) as ReviewSubmission[]);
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

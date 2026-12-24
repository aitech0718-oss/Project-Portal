import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, Eye, Download, ShieldAlert, Plus, CheckCircle2, Trash2, Edit3, FileText } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getSignedFileUrl } from '@/services/storageService';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { exportToExcel, exportPrintPdf } from '@/services/exportService';
import { fetchTeamCoordinatorMap, matchesTeamCoordinatorSchedule } from '@/lib/schedules';
import { MarksEntryPanel } from '@/components/MarksEntryPanel';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ConfirmDialog, Modal, PdfPreviewModal } from '@/components/ui/Modal';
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
  const [monTeamFilter, setMonTeamFilter] = useState<string>('all');
  const [viewTab, setViewTab] = useState<'monitoring' | 'reviews'>('monitoring');

  const [sessionTeamId, setSessionTeamId] = useState('');
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionDate, setSessionDate] = useState('');
  const [sessionTime, setSessionTime] = useState('10:00');
  const [sessionLocation, setSessionLocation] = useState('');
  const [sessionAgenda, setSessionAgenda] = useState('');
  const [savingSession, setSavingSession] = useState(false);

  const [managingSession, setManagingSession] = useState<Meeting | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('10:00');
  const [editLocation, setEditLocation] = useState('');
  const [editAgenda, setEditAgenda] = useState('');
  const [editStatus, setEditStatus] = useState<Meeting['status']>('scheduled');
  const [editPublished, setEditPublished] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Meeting | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [docPreviewTitle, setDocPreviewTitle] = useState('');
  const [docPreviewOpen, setDocPreviewOpen] = useState(false);

  const [completingSession, setCompletingSession] = useState<Meeting | null>(null);
  const [sessionMembers, setSessionMembers] = useState<TeamMemberWithStudent[]>([]);
  const [sessionAttendance, setSessionAttendance] = useState<Record<string, 'present' | 'absent' | 'late' | 'excused'>>({});
  const [sessionComments, setSessionComments] = useState('');
  const [savingComplete, setSavingComplete] = useState(false);

  const loadData = useCallback(async () => {
    const ids = teams.map((t) => t.id);
    const [schRes, tcMap] = await Promise.all([
      supabase.from('review_schedules').select('*').order('stage'),
      ids.length ? fetchTeamCoordinatorMap(ids) : Promise.resolve({} as Record<string, string>),
    ]);
    const coordIds = new Set(Object.values(tcMap));
    const rows = ((schRes.data || []) as ReviewSchedule[]).filter(
      (s) => Boolean(s.scheduled_date) && s.is_published !== false && Array.from(coordIds).some((cid) => matchesTeamCoordinatorSchedule(s, cid))
    );
    setSchedules(rows);
    if (teams.length) {
      if (!sessionTeamId) setSessionTeamId(teams[0].id);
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

  const handleScheduleSession = async (e: React.FormEvent, publishNow = true) => {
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
      is_published: publishNow,
      created_by: user.id,
    });
    if (!error && team && publishNow) {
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
      toast.success(
        publishNow ? 'Monitoring Session Published' : 'Saved as Draft',
        publishNow ? 'Students have been notified.' : 'Saved as draft. Publish when ready for students to view.'
      );
      void logActivity({
        actorId: user.id,
        actorRole: 'supervisor',
        action: publishNow ? 'monitoring_published' : 'monitoring_drafted',
        entityType: 'meetings',
        details: { team_id: sessionTeamId, title: sessionTitle.trim() || 'Monitoring Session' },
      });
      setSessionTitle('');
      setSessionAgenda('');
      setSessionLocation('');
      setSessionDate('');
      loadData();
    }
  };

  const togglePublishSession = async (m: Meeting) => {
    const nextPub = m.is_published === false;
    const { error } = await supabase.from('meetings').update({ is_published: nextPub }).eq('id', m.id);
    if (error) {
      toast.error('Update Failed', error.message);
      return;
    }
    if (nextPub && user) {
      await supabase.from('notifications').insert({
        title: 'Project Monitoring Session Scheduled',
        message: `Supervisor published "${m.title}" scheduled on ${format(new Date(m.meeting_date), 'dd MMM yyyy')}.`,
        category: 'instruction',
        target_role: 'student',
        target_team_id: m.team_id,
        created_by: user.id,
      });
      toast.success('Monitoring Session Published', 'Students can now view this session.');
      void logActivity({
        actorId: user?.id,
        actorRole: 'supervisor',
        action: 'monitoring_published',
        entityType: 'meetings',
        entityId: m.id,
        details: { title: m.title },
      });
    } else {
      toast.success('Moved to Draft', 'Hidden from students until published.');
      void logActivity({
        actorId: user?.id,
        actorRole: 'supervisor',
        action: 'monitoring_unpublished',
        entityType: 'meetings',
        entityId: m.id,
        details: { title: m.title },
      });
    }
    loadData();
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

  const openManagePopup = (m: Meeting) => {
    setManagingSession(m);
    setEditTitle(m.title);
    const dt = new Date(m.meeting_date);
    setEditDate(format(dt, 'yyyy-MM-dd'));
    setEditTime(format(dt, 'HH:mm'));
    setEditLocation(m.location_or_link || '');
    setEditAgenda(m.agenda || '');
    setEditStatus(m.status);
    setEditPublished(m.is_published !== false);
  };

  const handleUpdateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingSession || !editDate) return;
    setSavingEdit(true);
    const isoDate = new Date(`${editDate}T${editTime || '10:00'}:00`).toISOString();
    const { error } = await supabase
      .from('meetings')
      .update({
        title: editTitle.trim() || managingSession.title,
        agenda: editAgenda.trim() || null,
        meeting_date: isoDate,
        location_or_link: editLocation.trim() || null,
        status: editStatus,
        is_published: editPublished,
      })
      .eq('id', managingSession.id);
    setSavingEdit(false);
    if (error) toast.error('Update Failed', error.message);
    else {
      toast.success('Schedule Updated', 'Monitoring session schedule updated.');
      void logActivity({
        actorId: user?.id,
        actorRole: 'supervisor',
        action: 'monitoring_updated',
        entityType: 'meetings',
        entityId: managingSession.id,
        details: { title: editTitle.trim() || managingSession.title, is_published: editPublished },
      });
      setManagingSession(null);
      loadData();
    }
  };

  const handleDeleteSession = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const { error } = await supabase.from('meetings').delete().eq('id', deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
    setManagingSession(null);
    if (error) toast.error('Delete Failed', error.message);
    else {
      toast.success('Session Deleted', 'Monitoring session removed.');
      void logActivity({
        actorId: user?.id,
        actorRole: 'supervisor',
        action: 'monitoring_deleted',
        entityType: 'meetings',
        entityId: deleteTarget.id,
        details: { title: deleteTarget.title },
      });
      loadData();
    }
  };

  const openSessionDocPreview = async (m: Meeting) => {
    if (!m.document_path) return;
    try {
      const url = await getSignedFileUrl('review-submissions', m.document_path);
      setDocPreviewTitle(`${m.title} — ${m.document_name || 'Document'}`);
      setDocPreviewUrl(url);
      setDocPreviewOpen(true);
    } catch (err) {
      toast.error('Preview Unavailable', err instanceof Error ? err.message : 'Could not load document.');
    }
  };

  if (teamsLoading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Monitoring Sessions &amp; Review Schedule</h1>
          <p className="text-body-md text-[#6B6370]">
            Switch between your Monitoring Sessions (progress check, edit/delete/attendance) and Official Coordinator Review Dates.
          </p>
        </div>
        <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full self-start">
          <button
            type="button"
            onClick={() => setViewTab('monitoring')}
            className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
              viewTab === 'monitoring' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
            }`}
          >
            Monitoring Sessions ({sessions.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('reviews')}
            className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
              viewTab === 'reviews' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
            }`}
          >
            Official Review Schedule ({schedules.length})
          </button>
        </div>
      </div>

      {viewTab === 'monitoring' ? (
        <>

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
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingSession || teams.length === 0}
              onClick={(e) => handleScheduleSession(e, false)}
              className="px-4 py-2.5 rounded-full border border-[#681B91] text-[#681B91] text-label-md font-bold hover:bg-[#FAF5FF] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
            >
              Save as Draft
            </button>
            <button
              type="submit"
              disabled={savingSession || teams.length === 0}
              className="px-5 py-2.5 rounded-full bg-light-primary text-white text-label-md font-bold hover:bg-[#521373] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              {savingSession ? 'Publishing...' : 'Publish Monitoring'}
            </button>
          </div>
        </div>
      </form>

      {/* Scheduled Monitoring Sessions */}
      {sessions.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-headline text-title-md text-[#3B0764]">My Scheduled Monitoring Sessions</h2>
            <select
              value={monTeamFilter}
              onChange={(e) => setMonTeamFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-[#D9D2E3] bg-white text-body-md text-[#3B0764] self-start sm:self-auto"
            >
              <option value="all">All Assigned Teams ({sessions.length})</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.team_code} — {t.team_name} ({sessions.filter((s) => s.team_id === t.id).length})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sessions
              .filter((m) => monTeamFilter === 'all' || m.team_id === monTeamFilter)
              .map((m) => {
              const t = teams.find((x) => x.id === m.team_id);
              return (
                <div
                  key={m.id}
                  onClick={() => openManagePopup(m)}
                  className="cursor-pointer bg-white border border-[#E5E0EB] hover:border-[#681B91] rounded-xl p-4 shadow-card flex flex-col justify-between gap-3 transition-all"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                          {t?.team_code || 'Team'}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-label-sm font-bold ${
                            m.is_published === false ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-[#DCFCE7] text-[#15803D]'
                          }`}
                        >
                          {m.is_published === false ? 'Draft' : 'Published'}
                        </span>
                      </div>
                      <StatusBadge status={m.status} />
                    </div>
                    <p className="text-label-lg text-[#3B0764] mt-2">{m.title}</p>
                    {m.agenda && <p className="text-body-md text-[#6B6370] mt-0.5">{m.agenda}</p>}
                    <p className="text-label-md text-[#A16207] mt-1.5">
                      {format(new Date(m.meeting_date), 'dd MMM yyyy, hh:mm a')} &bull; <span className="text-[#6B6370]">{m.location_or_link || 'TBA'}</span>
                    </p>
                    {m.document_name && (
                      <div className="mt-2 p-2 rounded-lg bg-[#F9F6FB] border border-[#E5E0EB] flex items-center justify-between gap-2">
                        <span className="text-label-sm text-[#3B0764] truncate inline-flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-[#681B91]" />
                          {m.document_name}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openSessionDocPreview(m);
                          }}
                          className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold hover:bg-[#681B91] hover:text-white shrink-0"
                        >
                          View PDF
                        </button>
                      </div>
                    )}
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
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openCompletePopup(m);
                      }}
                      className="px-3.5 py-1.5 rounded-full border border-[#15803D] text-[#15803D] text-label-sm font-bold hover:bg-[#DCFCE7] inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {m.status === 'completed' ? 'Progress & Attendance' : 'Complete & Attendance'}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePublishSession(m);
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-label-sm font-bold inline-flex items-center gap-1 ${
                        m.is_published === false
                          ? 'bg-[#681B91] text-white hover:bg-[#521373]'
                          : 'border border-[#D9D2E3] text-[#6B6370] hover:bg-[#FAF5FF]'
                      }`}
                    >
                      {m.is_published === false ? 'Publish' : 'Unpublish'}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openManagePopup(m);
                      }}
                      className="px-3.5 py-1.5 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#EFE2FA] inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit / Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
        </>
      ) : (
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
      )}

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
      {/* Manage / Edit / Delete Monitoring Session Popup */}
      <Modal
        open={Boolean(managingSession)}
        onClose={() => setManagingSession(null)}
        title={`Manage Schedule — ${managingSession?.title || ''}`}
        subtitle="Update session details, view student-uploaded PDF, or delete this monitoring session."
        size="md"
      >
        {managingSession && (
          <form onSubmit={handleUpdateSession} className="flex flex-col gap-3.5">
            {managingSession.document_path && (
              <div className="p-3 rounded-xl bg-[#F9F6FB] border border-[#E5E0EB] flex items-center justify-between gap-2">
                <span className="text-label-md text-[#3B0764] truncate inline-flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[#681B91]" />
                  {managingSession.document_name}
                </span>
                <button
                  type="button"
                  onClick={() => openSessionDocPreview(managingSession)}
                  className="px-3 py-1 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold hover:bg-[#681B91] hover:text-white shrink-0"
                >
                  View Document
                </button>
              </div>
            )}
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Session Title</label>
              <input type="text" required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-label-sm text-[#3B0764]">Date</label>
                <input type="date" required value={editDate} onChange={(e) => setEditDate(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-label-sm text-[#3B0764]">Time</label>
                <input type="time" value={editTime} onChange={(e) => setEditTime(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-label-sm text-[#3B0764]">Venue / Meet Link</label>
                <input type="text" value={editLocation} onChange={(e) => setEditLocation(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-label-sm text-[#3B0764]">Status</label>
                <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as Meeting['status'])} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md">
                  <option value="scheduled">Scheduled</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Agenda</label>
              <textarea rows={2} value={editAgenda} onChange={(e) => setEditAgenda(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <label className="flex items-center gap-2 text-label-md text-[#3B0764] cursor-pointer">
              <input
                type="checkbox"
                checked={editPublished}
                onChange={(e) => setEditPublished(e.target.checked)}
                className="w-4 h-4 accent-[#681B91]"
              />
              Published (visible to Students)
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant">
              <button
                type="button"
                onClick={() => setDeleteTarget(managingSession)}
                className="px-4 py-2 rounded-full border border-[#DC2626] text-[#DC2626] text-label-md font-bold hover:bg-[#FEE2E2] inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                Delete Schedule
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Update Schedule'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteSession}
        loading={deleting}
        variant="danger"
        title="Delete Monitoring Schedule?"
        message={`Remove "${deleteTarget?.title}"? This action cannot be undone.`}
        confirmLabel="Delete"
      />

      <PdfPreviewModal open={docPreviewOpen} onClose={() => setDocPreviewOpen(false)} title={docPreviewTitle} url={docPreviewUrl} mimeType="application/pdf" />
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

  useRealtimeRefresh(['review_submissions', 'teams'], load);

  if (teamsLoading) return <LoadingState />;

  const filtered = submissions.filter((s) => {
    const okTeam = teamFilter === 'all' || s.team_id === teamFilter;
    const okStage = stageFilter === 'all' || String(s.stage) === stageFilter;
    return okTeam && okStage;
  });

  const groupedByTeam = Array.from(
    filtered.reduce((map, s) => {
      const list = map.get(s.team_id) || [];
      list.push(s);
      map.set(s.team_id, list);
      return map;
    }, new Map<string, ReviewSubmission[]>())
  ).sort((a, b) => (a[1][0]?.team?.team_code || '').localeCompare(b[1][0]?.team?.team_code || ''));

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Student Submissions</h1>
          <p className="text-body-md text-[#6B6370]">Team-wise review PDFs uploaded by your supervised teams.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportToExcel(
                'supervisor-student-submissions',
                'Supervisor Student Submissions',
                ['Team Code', 'Team Name', 'Stage', 'File Name', 'Version', 'Status', 'Updated'],
                filtered.map((s) => [
                  s.team?.team_code || '',
                  s.team?.team_name || '',
                  `Stage ${s.stage}`,
                  s.file_name,
                  `v${s.version}`,
                  s.status.toUpperCase(),
                  format(new Date(s.updated_at), 'dd MMM yyyy, hh:mm a'),
                ])
              )
            }
            className="px-3.5 py-2 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportPrintPdf(
                'Supervisor Student Submissions',
                `Team-wise Submissions (${filtered.length})`,
                ['Team Code', 'Team Name', 'Stage', 'File Name', 'Status'],
                filtered.map((s) => [
                  s.team?.team_code || '',
                  s.team?.team_name || '',
                  `Stage ${s.stage}`,
                  s.file_name,
                  s.status.toUpperCase(),
                ])
              )
            }
            className="px-3.5 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#E5E0EB] rounded-xl p-4 shadow-card flex flex-col sm:flex-row gap-3">
        <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-md">
          <option value="all">All Supervised Teams ({teams.length})</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>{t.team_code} — {t.team_name}</option>
          ))}
        </select>
        <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-md">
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
        <div className="flex flex-col gap-6">
          {/* Separate Coordinator-Verified Uploads Section */}
          {(() => {
            const verifiedList = filtered.filter((s) => s.status === 'approved');
            const pendingList = filtered.filter((s) => s.status !== 'approved');
            const renderSubCard = (s: ReviewSubmission) => (
              <div key={s.id} className="bg-[#FCFAFD] border border-[#E5E0EB] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                      {s.team?.team_code || 'Team'}
                    </span>
                    <span className="text-label-md font-semibold text-[#3B0764]">Stage {s.stage}</span>
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-label-lg text-[#3B0764] mt-1">{s.file_name}</p>
                  <p className="text-label-sm text-[#6B6370]">
                    {s.team?.team_name || 'Team'} &bull; v{s.version} &bull; {format(new Date(s.updated_at), 'dd MMM yyyy, hh:mm a')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openPreview(s)}
                    className="px-3 py-1.5 rounded-full border border-[#D9D2E3] bg-white text-label-md text-[#681B91] font-semibold hover:bg-[#FAF5FF] inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-4 h-4" /> Preview
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const url = await getSignedFileUrl('review-submissions', s.file_path);
                      window.open(url, '_blank');
                    }}
                    className="px-3 py-1.5 rounded-full bg-[#681B91] text-white text-label-md font-semibold hover:bg-[#521373] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" /> Download
                  </button>
                </div>
              </div>
            );
            return (
              <>
                <div className="bg-white border border-[#86EFAC] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#DCFCE7]">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                        Verified by Coordinator
                      </span>
                      <h2 className="font-headline text-title-sm text-[#3B0764]">Coordinator-Verified Submissions</h2>
                    </div>
                    <span className="text-label-sm font-bold text-[#15803D]">{verifiedList.length}</span>
                  </div>
                  {verifiedList.length === 0 ? (
                    <p className="text-body-sm text-[#6B6370]">No Coordinator-verified uploads yet.</p>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {verifiedList.sort((a, b) => a.stage - b.stage).map(renderSubCard)}
                    </div>
                  )}
                </div>

                {pendingList.length > 0 && (
                  <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#F0EBF4]">
                      <h2 className="font-headline text-title-sm text-[#3B0764]">Awaiting Coordinator Verification / Revisions</h2>
                      <span className="text-label-sm font-bold text-[#6B6370]">{pendingList.length}</span>
                    </div>
                    <div className="flex flex-col gap-2.5">
                      {pendingList.sort((a, b) => a.stage - b.stage).map(renderSubCard)}
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title={previewTitle} url={previewUrl} />
    </div>
  );
}

export function SupervisorMarksPage() {
  const { teams, loading } = useSupervisedTeams();
  const [searchParams] = useSearchParams();
  const paramTeamId = searchParams.get('teamId') || undefined;
  const paramStageRaw = searchParams.get('stage');
  const paramStage = paramStageRaw !== null && [0, 1, 2, 3].includes(Number(paramStageRaw))
    ? (Number(paramStageRaw) as 0 | 1 | 2 | 3)
    : undefined;
  if (loading) return <LoadingState />;
  return (
    <MarksEntryPanel
      teams={teams}
      evaluatorRole="supervisor"
      title="Supervisor Marks"
      subtitle="Enter supervisor evaluation marks for 0th, 1st, 2nd, and 3rd reviews. Stored separately from reviewer marks."
      initialTeamId={paramTeamId}
      initialStage={paramStage}
    />
  );
}

export function SupervisorInternalMarksPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const paramTeamId = searchParams.get('teamId') || undefined;
  const paramStageRaw = searchParams.get('stage');
  const paramStage = paramStageRaw !== null && [0, 1, 2, 3].includes(Number(paramStageRaw))
    ? (Number(paramStageRaw) as 0 | 1 | 2 | 3)
    : undefined;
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
      initialTeamId={paramTeamId}
      initialStage={paramStage}
    />
  );
}

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, Save, Lock, Edit3, CheckCircle2, Clock, MapPin, Users, Calendar } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Team, TeamMemberWithStudent, AttendanceRecord, ReviewSchedule, Project } from '@/types/database';

export function ReviewerAttendancePage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const paramTeamId = searchParams.get('teamId') || '';
  const paramDate = searchParams.get('date') || '';
  const toast = useToast();

  const [viewTab, setViewTab] = useState<'review' | 'team'>('review');
  const [teams, setTeams] = useState<Team[]>([]);
  const [projectMap, setProjectMap] = useState<Record<string, Project>>({});
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [allAttendance, setAllAttendance] = useState<AttendanceRecord[]>([]);
  const [teamMembersMap, setTeamMembersMap] = useState<Record<string, TeamMemberWithStudent[]>>({});
  const [teamSelectedSchedule, setTeamSelectedSchedule] = useState<Record<string, string>>({});

  // Modal state for Mark / Edit Attendance
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState('');
  const [modalSubtitle, setModalSubtitle] = useState('');
  const [modalDate, setModalDate] = useState('');
  const [modalTeamIds, setModalTeamIds] = useState<string[]>([]);
  const [modalStatuses, setModalStatuses] = useState<Record<string, 'present' | 'absent'>>({});
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    const [allocRes, schRes] = await Promise.all([
      supabase.from('reviewer_allocations').select('team:teams(*)').eq('reviewer_id', user.id),
      supabase.from('review_schedules').select('*').order('stage'),
    ]);
    const rawList = ((allocRes.data || []) as unknown as Array<{ team: Team | null }>)
      .map((a) => a.team)
      .filter((t): t is Team => Boolean(t && t.is_finalized));
    const list = Array.from(new Map(rawList.map((t) => [t.id, t])).values()).sort((a, b) =>
      a.team_code.localeCompare(b.team_code)
    );
    setTeams(list);

    const pubSch = ((schRes.data || []) as ReviewSchedule[]).filter(
      (s) => Boolean(s.scheduled_date) && s.status !== 'cancelled' && s.is_published !== false
    );
    setSchedules(pubSch);

    if (list.length > 0) {
      const teamIds = list.map((t) => t.id);
      const [attRes, memRes, projRes] = await Promise.all([
        supabase
          .from('attendance')
          .select('*')
          .in('team_id', teamIds)
          .eq('evaluator_role', 'internal_reviewer'),
        supabase.from('team_members').select('*, student:students(*, profile:profiles(*))').in('team_id', teamIds),
        supabase.from('project_allocations').select('team_id, project:projects(*)').in('team_id', teamIds),
      ]);
      setAllAttendance((attRes.data || []) as AttendanceRecord[]);
      const map: Record<string, TeamMemberWithStudent[]> = {};
      ((memRes.data || []) as TeamMemberWithStudent[]).forEach((m) => {
        if (!map[m.team_id]) map[m.team_id] = [];
        map[m.team_id].push(m);
      });
      setTeamMembersMap(map);

      const pMap: Record<string, Project> = {};
      ((projRes.data || []) as unknown as Array<{ team_id: string; project?: Project }>).forEach((pa) => {
        if (pa.project) pMap[pa.team_id] = pa.project;
      });
      setProjectMap(pMap);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['attendance', 'review_schedules', 'team_members', 'reviewer_allocations'], load);

  const uniquePublishedReviews = useMemo(() => {
    const byStage = new Map<number, ReviewSchedule>();
    schedules.forEach((s) => {
      if (!byStage.has(s.stage)) byStage.set(s.stage, s);
    });
    return Array.from(byStage.values()).sort((a, b) => a.stage - b.stage);
  }, [schedules]);

  const totalStudentsCount = useMemo(
    () => teams.reduce((acc, t) => acc + (teamMembersMap[t.id]?.length || 0), 0),
    [teams, teamMembersMap]
  );

  const openAttendanceModal = (targetTeams: Team[], sch: ReviewSchedule) => {
    const nextStatuses: Record<string, 'present' | 'absent'> = {};
    targetTeams.forEach((t) => {
      (teamMembersMap[t.id] || []).forEach((m) => {
        const existing = allAttendance.find(
          (a) => a.team_id === t.id && a.student_id === m.student_id && a.attendance_date === sch.scheduled_date
        );
        nextStatuses[`${t.id}::${m.student_id}`] = existing?.status === 'absent' ? 'absent' : 'present';
      });
    });
    setModalTeamIds(targetTeams.map((t) => t.id));
    setModalDate(sch.scheduled_date);
    setModalTitle(
      targetTeams.length === 1
        ? `${targetTeams[0].team_code} — Stage ${sch.stage} Attendance`
        : `Stage ${sch.stage} — Full Student Attendance`
    );
    setModalSubtitle(`${sch.title} • ${format(new Date(sch.scheduled_date), 'dd MMM yyyy')}${sch.venue ? ` • ${sch.venue}` : ''}`);
    setModalStatuses(nextStatuses);
    setModalOpen(true);
  };

  useEffect(() => {
    if (!loading && paramTeamId && paramDate && teams.length > 0 && uniquePublishedReviews.length > 0) {
      const t = teams.find((x) => x.id === paramTeamId);
      const s = uniquePublishedReviews.find((x) => x.scheduled_date === paramDate);
      if (t && s) {
        openAttendanceModal([t], s);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, paramTeamId, paramDate]);

  const saveModalAttendance = async () => {
    if (!user || !modalDate || modalTeamIds.length === 0) return;
    setSaving(true);
    const rows: Array<{
      team_id: string;
      student_id: string;
      attendance_date: string;
      evaluator_role: string;
      status: 'present' | 'absent';
      marked_by: string;
    }> = [];
    modalTeamIds.forEach((tid) => {
      (teamMembersMap[tid] || []).forEach((m) => {
        rows.push({
          team_id: tid,
          student_id: m.student_id,
          attendance_date: modalDate,
          evaluator_role: 'internal_reviewer',
          status: modalStatuses[`${tid}::${m.student_id}`] || 'present',
          marked_by: user.id,
        });
      });
    });
    const { error } = await supabase.from('attendance').upsert(rows, {
      onConflict: 'team_id,student_id,attendance_date,evaluator_role',
    });
    setSaving(false);
    if (error) {
      toast.error('Failed to Save Attendance', error.message);
    } else {
      const presCnt = rows.filter((r) => r.status === 'present').length;
      void logActivity({
        actorId: user.id,
        actorRole: 'reviewer',
        action: 'attendance_marked',
        entityType: 'attendance',
        entityId: modalTeamIds[0],
        details: { date: modalDate, role: 'reviewer', present: presCnt, total: rows.length },
      });
      toast.success('Attendance Saved', `Saved Present/Absent for ${rows.length} student(s).`);
      setModalOpen(false);
      window.dispatchEvent(new Event('portal:data-updated'));
      load();
    }
  };

  if (loading) return <LoadingState message="Loading reviewer attendance..." />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Reviewer Attendance</h1>
          <p className="text-body-md text-[#6B6370]">
            Mark Present / Absent attendance for published review stages across your allotted teams.
          </p>
        </div>
        <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full self-start">
          <button
            type="button"
            onClick={() => setViewTab('review')}
            className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
              viewTab === 'review' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
            }`}
          >
            Review-wise ({uniquePublishedReviews.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('team')}
            className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
              viewTab === 'team' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
            }`}
          >
            Team-wise ({teams.length})
          </button>
        </div>
      </div>

      {teams.length === 0 ? (
        <EmptyState icon={Users} title="No Allotted Teams" description="No finalized teams are assigned to you yet." />
      ) : uniquePublishedReviews.length === 0 ? (
        <EmptyState icon={Lock} title="No Published Reviews" description="Published review schedules will appear here for attendance." />
      ) : viewTab === 'review' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {uniquePublishedReviews.map((sch) => {
            const recs = allAttendance.filter((a) => a.attendance_date === sch.scheduled_date);
            const presentCnt = recs.filter((r) => r.status === 'present' || r.status === 'late').length;
            const absentCnt = recs.filter((r) => r.status === 'absent').length;
            const markedCnt = recs.length;
            const isMarked = markedCnt > 0;
            const stageLabel = sch.stage === 0 ? '0th Review' : `${sch.stage}${sch.stage === 1 ? 'st' : sch.stage === 2 ? 'nd' : 'rd'} Review`;
            return (
              <div key={sch.id} className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                      {stageLabel}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        isMarked ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]'
                      }`}
                    >
                      {markedCnt} / {totalStudentsCount} Marked
                    </span>
                  </div>
                  <h2 className="font-headline text-title-md text-[#3B0764] font-bold">{sch.title}</h2>
                  <div className="flex flex-wrap items-center gap-3 text-body-sm text-[#6B6370]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#3B0764]">
                      <Calendar className="w-3.5 h-3.5 text-[#681B91]" />
                      {format(new Date(sch.scheduled_date), 'dd MMM yyyy')}
                    </span>
                    {sch.start_time && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#681B91]" />
                        {sch.start_time.slice(0, 5)}{sch.end_time ? ` – ${sch.end_time.slice(0, 5)}` : ''}
                      </span>
                    )}
                    {sch.venue && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#681B91]" />
                        {sch.venue}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="px-3 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                      Present: {presentCnt}
                    </span>
                    <span className="px-3 py-1 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-label-sm font-bold">
                      Absent: {absentCnt}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openAttendanceModal(teams, sch)}
                  className="w-full py-2.5 px-4 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center justify-center gap-2"
                >
                  {isMarked ? <Edit3 className="w-4 h-4" /> : <CalendarCheck className="w-4 h-4" />}
                  {isMarked ? 'Edit Attendance' : 'Mark Attendance'}
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {teams.map((t) => {
            const proj = projectMap[t.id];
            const mems = teamMembersMap[t.id] || [];
            const selSchId = teamSelectedSchedule[t.id] || uniquePublishedReviews[0]?.id;
            const sch = uniquePublishedReviews.find((s) => s.id === selSchId) || uniquePublishedReviews[0];
            const recs = sch
              ? allAttendance.filter((a) => a.team_id === t.id && a.attendance_date === sch.scheduled_date)
              : [];
            const presentCnt = recs.filter((r) => r.status === 'present' || r.status === 'late').length;
            const absentCnt = recs.filter((r) => r.status === 'absent').length;
            const isMarked = recs.length > 0;
            return (
              <div key={t.id} className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                      {t.team_code}
                    </span>
                    <span className="font-mono text-label-sm font-bold text-[#681B91]">
                      {proj?.project_code || 'No Project'}
                    </span>
                  </div>
                  <div>
                    <h2 className="font-headline text-title-md text-[#3B0764] font-bold">{t.team_name}</h2>
                    <p className="text-body-sm text-[#6B6370] line-clamp-1">
                      {proj?.title || 'Project not claimed yet'}
                    </p>
                  </div>
                  <select
                    value={sch?.id || ''}
                    onChange={(e) => setTeamSelectedSchedule((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    className="px-3 py-2 rounded-xl border border-[#D9D2E3] bg-[#FAF8FC] text-body-sm text-[#3B0764] font-semibold"
                  >
                    {uniquePublishedReviews.map((s) => (
                      <option key={s.id} value={s.id}>
                        Stage {s.stage} — {format(new Date(s.scheduled_date), 'dd MMM yyyy')}
                      </option>
                    ))}
                  </select>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                      Present: {presentCnt}
                    </span>
                    <span className="px-3 py-1 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-label-sm font-bold">
                      Absent: {absentCnt}
                    </span>
                    <span className="text-label-sm text-[#6B6370] ml-auto">
                      {recs.length}/{mems.length} Marked
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!sch}
                  onClick={() => sch && openAttendanceModal([t], sch)}
                  className="w-full py-2.5 px-4 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center justify-center gap-2 disabled:opacity-45"
                >
                  {isMarked ? <Edit3 className="w-4 h-4" /> : <CalendarCheck className="w-4 h-4" />}
                  {isMarked ? 'Edit Attendance' : 'Mark Attendance'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={modalTitle}
        subtitle={modalSubtitle}
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#D9D2E3] text-label-md font-bold text-[#3B0764] hover:bg-[#F3EFF6]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={saveModalAttendance}
              className="px-5 py-2 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Attendance'}
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 max-h-[65vh] overflow-y-auto pr-1">
          {modalTeamIds.map((tid) => {
            const t = teams.find((x) => x.id === tid);
            const mems = (teamMembersMap[tid] || []).sort((a, b) =>
              (a.student?.register_number || '').localeCompare(b.student?.register_number || '')
            );
            return (
              <div key={tid} className="p-3.5 rounded-2xl bg-[#FAF8FC] border border-[#E5E0EB] flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-label-md font-bold text-[#681B91]">
                    {t?.team_code} — {t?.team_name}
                  </span>
                  <span className="text-[11px] text-[#6B6370]">{mems.length} member(s)</span>
                </div>
                {mems.map((m) => {
                  const key = `${tid}::${m.student_id}`;
                  const cur = modalStatuses[key] || 'present';
                  return (
                    <div
                      key={m.id}
                      className="p-3 rounded-xl bg-white border border-[#E5E0EB] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div>
                        <p className="text-label-md font-bold text-[#3B0764]">{m.student?.profile?.full_name || 'Student'}</p>
                        <p className="font-mono text-[11px] text-[#681B91]">{m.student?.register_number}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setModalStatuses((prev) => ({ ...prev, [key]: 'present' }))}
                          className={`px-4 py-1.5 rounded-full text-label-sm font-bold border transition-colors inline-flex items-center gap-1 ${
                            cur === 'present'
                              ? 'bg-[#15803D] text-white border-[#15803D]'
                              : 'bg-white text-[#15803D] border-[#86EFAC] hover:bg-[#DCFCE7]'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Present
                        </button>
                        <button
                          type="button"
                          onClick={() => setModalStatuses((prev) => ({ ...prev, [key]: 'absent' }))}
                          className={`px-4 py-1.5 rounded-full text-label-sm font-bold border transition-colors ${
                            cur === 'absent'
                              ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                              : 'bg-white text-[#B91C1C] border-[#FECACA] hover:bg-[#FEE2E2]'
                          }`}
                        >
                          Absent
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}

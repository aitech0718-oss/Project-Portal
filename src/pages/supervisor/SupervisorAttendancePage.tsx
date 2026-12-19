import React, { useEffect, useState, useCallback } from 'react';
import { CalendarCheck, Save, Lock, Eye, Edit3, CheckCircle2, MessageSquare } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { LoadingState } from '@/components/ui/EmptyState';
import type { Team, TeamMemberWithStudent, AttendanceRecord, ReviewSchedule, Meeting } from '@/types/database';

export function SupervisorAttendancePage() {
  const { faculty, user } = useAuth();
  const toast = useToast();

  const [teams, setTeams] = useState<Team[]>([]);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [allAttendance, setAllAttendance] = useState<AttendanceRecord[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [teamMembersMap, setTeamMembersMap] = useState<Record<string, TeamMemberWithStudent[]>>({});
  const [attTab, setAttTab] = useState<'review' | 'monitoring'>('review');
  const [editingMeeting, setEditingMeeting] = useState<Meeting | null>(null);
  const [meetingAtt, setMeetingAtt] = useState<Record<string, 'present' | 'absent' | 'late' | 'excused'>>({});
  const [meetingNotes, setMeetingNotes] = useState('');
  const [savingMeeting, setSavingMeeting] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [date, setDate] = useState('');
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);
  const [statuses, setStatuses] = useState<Record<string, AttendanceRecord['status']>>({});
  const [history, setHistory] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [viewPopupOpen, setViewPopupOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const loadBase = useCallback(async () => {
    if (!faculty) {
      setLoading(false);
      return;
    }
    const [allocRes, schRes] = await Promise.all([
      supabase.from('supervisor_allocations').select('team:teams(*)').eq('faculty_id', faculty.id),
      supabase.from('review_schedules').select('*').order('scheduled_date', { ascending: false }),
    ]);
    const list = ((allocRes.data || []) as unknown as Array<{ team: Team }>).map((a) => a.team).filter(Boolean);
    setTeams(list);
    if (list.length > 0 && !selectedTeamId) setSelectedTeamId(list[0].id);

    const schList = ((schRes.data || []) as ReviewSchedule[]).filter(
      (s) =>
        Boolean(s.scheduled_date) &&
        s.status !== 'cancelled' &&
        (!s.review_type || s.review_type === 'supervisor' || s.review_type === 'general') &&
        (s.scheduled_date <= todayStr || s.status === 'ongoing')
    );
    setSchedules(schList);

    if (list.length > 0 && user) {
      const teamIds = list.map((t) => t.id);
      const [attRes, mtgRes, memRes] = await Promise.all([
        supabase.from('attendance').select('*').in('team_id', teamIds).eq('marked_by', user.id),
        supabase.from('meetings').select('*').in('team_id', teamIds).order('meeting_date', { ascending: false }),
        supabase.from('team_members').select('*, student:students(*, profile:profiles(*))').in('team_id', teamIds),
      ]);
      setAllAttendance((attRes.data || []) as AttendanceRecord[]);
      setMeetings((mtgRes.data || []) as Meeting[]);
      const map: Record<string, TeamMemberWithStudent[]> = {};
      ((memRes.data || []) as TeamMemberWithStudent[]).forEach((m) => {
        if (!map[m.team_id]) map[m.team_id] = [];
        map[m.team_id].push(m);
      });
      setTeamMembersMap(map);
    }
    setLoading(false);
  }, [faculty, selectedTeamId, todayStr]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const teamSchedules = schedules.filter((s) => !s.team_id || s.team_id === selectedTeamId);

  useEffect(() => {
    if (teamSchedules.length > 0) {
      if (!date || !teamSchedules.some((s) => s.scheduled_date === date)) {
        setDate(teamSchedules[0].scheduled_date);
      }
    } else {
      setDate('');
    }
  }, [teamSchedules, date]);

  const loadTeamData = useCallback(async () => {
    if (!selectedTeamId || !user) return;
    const [mRes, hRes] = await Promise.all([
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))').eq('team_id', selectedTeamId),
      supabase
        .from('attendance')
        .select('*, student:students(*, profile:profiles(*))')
        .eq('team_id', selectedTeamId)
        .eq('marked_by', user.id)
        .order('attendance_date', { ascending: false })
        .limit(30),
    ]);
    const mems = (mRes.data || []) as TeamMemberWithStudent[];
    setMembers(mems);
    const hist = (hRes.data || []) as AttendanceRecord[];
    setHistory(hist);

    const next: Record<string, AttendanceRecord['status']> = {};
    mems.forEach((m) => {
      const existing = date ? hist.find((h) => h.student_id === m.student_id && h.attendance_date === date) : undefined;
      next[m.student_id] = existing?.status || 'present';
    });
    setStatuses(next);
  }, [selectedTeamId, date, user]);

  useEffect(() => {
    setEditMode(false);
    loadTeamData();
  }, [loadTeamData]);

  const saveAttendance = async () => {
    if (!user || !selectedTeamId || members.length === 0 || !date) return;
    setSaving(true);
    const rows = members.map((m) => ({
      team_id: selectedTeamId,
      student_id: m.student_id,
      attendance_date: date,
      status: statuses[m.student_id] || 'present',
      marked_by: user.id,
    }));
    const { error } = await supabase.from('attendance').upsert(rows, {
      onConflict: 'team_id,student_id,attendance_date',
    });
    setSaving(false);
    setConfirmOpen(false);
    if (error) toast.error('Failed to Save Attendance', error.message);
    else {
      toast.success('Attendance Saved', `Recorded review attendance for ${date}.`);
      setEditMode(false);
      loadTeamData();
      loadBase();
    }
  };

  const openMeetingAttModal = (m: Meeting) => {
    setEditingMeeting(m);
    const mems = teamMembersMap[m.team_id] || [];
    const next: Record<string, 'present' | 'absent' | 'late' | 'excused'> = {};
    mems.forEach((mem) => {
      next[mem.student_id] = m.attendance_records?.[mem.student_id] || 'present';
    });
    setMeetingAtt(next);
    setMeetingNotes(m.notes || '');
  };

  const saveMeetingAttendance = async () => {
    if (!editingMeeting) return;
    setSavingMeeting(true);
    const { error } = await supabase
      .from('meetings')
      .update({
        attendance_records: meetingAtt,
        notes: meetingNotes.trim() || null,
      })
      .eq('id', editingMeeting.id);
    setSavingMeeting(false);
    if (error) {
      toast.error('Failed to Save Monitoring Attendance', error.message);
    } else {
      toast.success('Monitoring Attendance Saved', 'Updated monitoring session attendance and notes.');
      setEditingMeeting(null);
      loadBase();
    }
  };

  if (loading) return <LoadingState message="Loading attendance module..." />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Attendance Management</h1>
          <p className="text-body-md text-[#6B6370]">
            Main Review attendance and Supervisor Monitoring Session attendance are managed separately.
          </p>
        </div>
        <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full self-start">
          <button
            type="button"
            onClick={() => setAttTab('review')}
            className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
              attTab === 'review' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
            }`}
          >
            Main Review Attendance
          </button>
          <button
            type="button"
            onClick={() => setAttTab('monitoring')}
            className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
              attTab === 'monitoring' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
            }`}
          >
            Monitoring Sessions ({meetings.length})
          </button>
        </div>
      </div>

      {attTab === 'monitoring' ? (
        <div className="flex flex-col gap-4">
          {meetings.length === 0 ? (
            <div className="bg-white border border-[#E5E0EB] rounded-xl p-8 text-center text-body-md text-[#6B6370]">
              No monitoring sessions scheduled yet for your assigned teams.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {meetings.map((m) => {
                const team = teams.find((t) => t.id === m.team_id);
                const mems = teamMembersMap[m.team_id] || [];
                const recs = m.attendance_records || {};
                const markedCount = Object.keys(recs).length;
                return (
                  <div key={m.id} className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                            {team?.team_code || 'Team'}
                          </span>
                          <StatusBadge status={m.status} />
                        </div>
                        <h3 className="text-title-md text-[#3B0764] mt-1.5">{m.title}</h3>
                        <p className="text-body-sm text-[#6B6370]">
                          {format(new Date(m.meeting_date), 'dd MMM yyyy, hh:mm a')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openMeetingAttModal(m)}
                        className="px-3.5 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        {markedCount > 0 ? 'Edit Attendance' : 'Mark Attendance'}
                      </button>
                    </div>
                    {mems.length > 0 && (
                      <div className="border-t border-[#F0EBF4] pt-2.5 flex flex-col gap-1.5">
                        {mems.map((mem) => {
                          const st = recs[mem.student_id];
                          return (
                            <div key={mem.id} className="flex items-center justify-between text-body-sm">
                              <span className="text-[#3B0764]">
                                {mem.student?.profile?.full_name || 'Student'}{' '}
                                <span className="font-mono text-mono-sm text-[#6B6370]">({mem.student?.register_number})</span>
                              </span>
                              {st ? <StatusBadge status={st} /> : <span className="text-label-sm text-[#6B6370]">Pending</span>}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {m.notes && (
                      <div className="p-2.5 rounded-lg bg-[#FAF5FF] border border-[#E9D5FF] text-body-sm text-[#4C1D95] flex items-start gap-2">
                        <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        <span>{m.notes}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>

      {/* Team-wise Attendance Summary */}
      {teams.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map((t) => {
            const tRecs = allAttendance.filter((a) => a.team_id === t.id);
            const presentCount = tRecs.filter((a) => a.status === 'present' || a.status === 'late').length;
            const pct = tRecs.length > 0 ? Math.round((presentCount / tRecs.length) * 100) : 0;
            const active = t.id === selectedTeamId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTeamId(t.id)}
                className={`text-left bg-white border rounded-xl p-4 shadow-card transition-all ${
                  active ? 'border-[#681B91] ring-2 ring-[#681B91]/15' : 'border-[#E5E0EB] hover:border-[#681B91]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                    {t.team_code}
                  </span>
                  <span className="text-label-sm font-bold text-[#15803D] bg-[#DCFCE7] px-2.5 py-0.5 rounded-full">
                    {tRecs.length > 0 ? `${pct}% Present` : 'No Logs'}
                  </span>
                </div>
                <p className="text-label-lg text-[#3B0764] mt-2 truncate">{t.team_name}</p>
                <p className="text-body-md text-[#6B6370] mt-0.5">
                  {presentCount} / {tRecs.length} review records present
                </p>
              </button>
            );
          })}
        </div>
      )}

      <div className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col gap-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-[#3B0764]">Select Team</label>
            <select
              value={selectedTeamId}
              onChange={(e) => setSelectedTeamId(e.target.value)}
              className="px-3.5 py-2.5 rounded-lg border border-light-outline-variant bg-white text-body-md"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.team_code} — {t.team_name}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-[#3B0764]">Scheduled Review Date</label>
            {teamSchedules.length > 0 ? (
              <select
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-3.5 py-2.5 rounded-lg border border-light-outline-variant bg-white text-body-md"
              >
                {teamSchedules.map((s) => (
                  <option key={s.id} value={s.scheduled_date}>
                    {format(new Date(s.scheduled_date), 'dd MMM yyyy')} — Stage {s.stage} ({s.title})
                  </option>
                ))}
              </select>
            ) : (
              <div className="px-3.5 py-2.5 rounded-lg border border-[#FDE047] bg-[#FEF9C3] text-[#854D0E] text-body-md flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>No active scheduled review date available yet.</span>
              </div>
            )}
          </div>
        </div>

        {(() => {
          const dateRecords = date ? history.filter((h) => h.attendance_date === date) : [];
          const isAttendanceSaved = Boolean(date && dateRecords.length > 0);
          const presentCnt = dateRecords.filter((r) => r.status === 'present').length;
          const absentCnt = dateRecords.filter((r) => r.status === 'absent').length;
          const lateCnt = dateRecords.filter((r) => r.status === 'late').length;
          const excusedCnt = dateRecords.filter((r) => r.status === 'excused').length;

          const statusStyle = (st: AttendanceRecord['status'], active: boolean) => {
            if (st === 'present') {
              return active
                ? 'bg-[#16A34A] text-white border-[#16A34A] shadow-xs'
                : 'bg-white text-[#15803D] border-[#BBF7D0] hover:bg-[#F0FDF4]';
            }
            if (st === 'absent') {
              return active
                ? 'bg-[#DC2626] text-white border-[#DC2626] shadow-xs'
                : 'bg-white text-[#B91C1C] border-[#FECACA] hover:bg-[#FEF2F2]';
            }
            if (st === 'late') {
              return active
                ? 'bg-[#D97706] text-white border-[#D97706] shadow-xs'
                : 'bg-white text-[#B45309] border-[#FDE68A] hover:bg-[#FFFBEB]';
            }
            return active
              ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
              : 'bg-white text-[#1D4ED8] border-[#BFDBFE] hover:bg-[#EFF6FF]';
          };

          if (isAttendanceSaved && !editMode) {
            return (
              <div className="p-4 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                        Attendance Saved
                      </span>
                      <span className="font-mono text-label-sm font-bold text-[#3B0764]">
                        {format(new Date(date), 'dd MMM yyyy')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-label-sm">
                      <span className="text-[#15803D] font-bold">Present: {presentCnt}</span>
                      <span className="text-[#DC2626] font-bold">Absent: {absentCnt}</span>
                      <span className="text-[#D97706] font-bold">Late: {lateCnt}</span>
                      <span className="text-[#2563EB] font-bold">Excused: {excusedCnt}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewPopupOpen(true)}
                    className="px-4 py-2 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-md font-bold hover:bg-light-primary hover:text-white transition-colors inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-4 h-4" />
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditMode(true)}
                    className="px-4 py-2 rounded-full border border-light-primary text-light-primary text-label-md font-bold hover:bg-light-primary hover:text-white transition-colors inline-flex items-center gap-1.5"
                  >
                    <Edit3 className="w-4 h-4" />
                    Edit
                  </button>
                </div>
              </div>
            );
          }

          return (
            <>
              <div className="flex flex-col gap-2.5">
                {members.map((m) => (
                  <div key={m.id} className="p-3.5 rounded-xl border border-light-outline-variant bg-light-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-label-lg text-[#3B0764]">{m.student?.profile?.full_name}</p>
                      <p className="font-mono text-mono-sm text-light-primary">{m.student?.register_number}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['present', 'absent', 'late', 'excused'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={!date}
                          onClick={() => setStatuses((prev) => ({ ...prev, [m.student_id]: st }))}
                          className={`px-3.5 py-1.5 rounded-full text-label-md font-semibold capitalize border transition-colors disabled:opacity-50 ${statusStyle(
                            st,
                            statuses[m.student_id] === st
                          )}`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                {isAttendanceSaved && (
                  <button
                    type="button"
                    onClick={() => setEditMode(false)}
                    className="px-4 py-2.5 rounded-full border border-light-outline-variant text-label-md text-[#3B0764] hover:bg-light-surface-container"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  disabled={members.length === 0 || !date}
                  onClick={() => setConfirmOpen(true)}
                  className="px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  Save Attendance
                </button>
              </div>
            </>
          );
        })()}
      </div>

      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card">
        <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2 mb-3">
          <CalendarCheck className="w-5 h-5 text-light-primary" />
          Recent Attendance History
        </h2>
        {history.length === 0 ? (
          <p className="text-body-md text-light-on-surface-variant">No attendance records yet for this team.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-label-md text-light-on-surface-variant">
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Student</th>
                  <th className="py-2 pr-4">Register No</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 pr-4 text-body-md">{format(new Date(h.attendance_date), 'dd MMM yyyy')}</td>
                    <td className="py-2.5 pr-4 text-body-md">{h.student?.profile?.full_name}</td>
                    <td className="py-2.5 pr-4 font-mono text-mono-sm">{h.student?.register_number}</td>
                    <td className="py-2.5"><StatusBadge status={h.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

        </>
      )}

      <Modal
        open={Boolean(editingMeeting)}
        onClose={() => setEditingMeeting(null)}
        title={`Monitoring Attendance — ${teams.find((t) => t.id === editingMeeting?.team_id)?.team_code || ''}`}
        subtitle={editingMeeting ? `${editingMeeting.title} • ${format(new Date(editingMeeting.meeting_date), 'dd MMM yyyy, hh:mm a')}` : undefined}
        size="md"
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingMeeting(null)}
              className="px-4 py-2 rounded-full border border-[#E5E0EB] text-[#6B6370] text-label-md font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingMeeting}
              onClick={saveMeetingAttendance}
              className="px-4 py-2 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] disabled:opacity-50"
            >
              {savingMeeting ? 'Saving...' : 'Save Attendance'}
            </button>
          </div>
        }
      >
        {editingMeeting && (
          <div className="flex flex-col gap-4">
            {(teamMembersMap[editingMeeting.team_id] || []).map((mem) => {
              const cur = meetingAtt[mem.student_id] || 'present';
              return (
                <div key={mem.id} className="p-3 rounded-xl border border-[#E5E0EB] bg-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div>
                    <p className="text-label-lg text-[#3B0764]">{mem.student?.profile?.full_name || 'Student'}</p>
                    <p className="font-mono text-mono-sm text-[#5B1682]">{mem.student?.register_number || '—'}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['present', 'absent', 'late', 'excused'] as const).map((st) => {
                      const active = cur === st;
                      const activeCls =
                        st === 'present'
                          ? 'bg-[#15803D] text-white border-[#15803D]'
                          : st === 'absent'
                          ? 'bg-[#DC2626] text-white border-[#DC2626]'
                          : st === 'late'
                          ? 'bg-[#D97706] text-white border-[#D97706]'
                          : 'bg-[#2563EB] text-white border-[#2563EB]';
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setMeetingAtt((prev) => ({ ...prev, [mem.student_id]: st }))}
                          className={`px-3 py-1 rounded-full text-label-sm font-bold border capitalize transition-colors ${
                            active ? activeCls : 'bg-white text-[#6B6370] border-[#E5E0EB] hover:bg-[#FAF7FC]'
                          }`}
                        >
                          {st}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <div className="flex flex-col gap-1.5">
              <label className="text-label-md text-[#3B0764]">Session Notes / Comments</label>
              <textarea
                rows={3}
                value={meetingNotes}
                onChange={(e) => setMeetingNotes(e.target.value)}
                placeholder="Progress summary or remarks..."
                className="px-3.5 py-2.5 rounded-lg border border-light-outline-variant bg-white text-body-md"
              />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={viewPopupOpen}
        onClose={() => setViewPopupOpen(false)}
        title={`Attendance — ${teams.find((t) => t.id === selectedTeamId)?.team_code || ''}`}
        subtitle={date ? `Scheduled Review Date: ${format(new Date(date), 'dd MMM yyyy')}` : undefined}
        size="md"
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setViewPopupOpen(false);
                setEditMode(true);
              }}
              className="px-4 py-2 rounded-full border border-light-primary text-light-primary text-label-md font-bold hover:bg-light-primary hover:text-white inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-4 h-4" />
              Edit Attendance
            </button>
            <button
              type="button"
              onClick={() => setViewPopupOpen(false)}
              className="px-4 py-2 rounded-full bg-light-primary text-white text-label-md font-bold hover:bg-[#521373]"
            >
              Close
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-2.5">
          {history
            .filter((h) => h.attendance_date === date)
            .map((h) => (
              <div key={h.id} className="p-3 rounded-xl border border-[#E5E0EB] bg-white flex items-center justify-between gap-3">
                <div>
                  <p className="text-label-lg text-[#3B0764]">{h.student?.profile?.full_name || 'Student'}</p>
                  <p className="font-mono text-mono-sm text-[#5B1682]">{h.student?.register_number || '—'}</p>
                </div>
                <StatusBadge status={h.status} />
              </div>
            ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={saveAttendance}
        loading={saving}
        title="Confirm Attendance"
        message={`Save attendance records for ${members.length} student(s) on ${date}?`}
        confirmLabel="Confirm & Save"
      />
    </div>
  );
}

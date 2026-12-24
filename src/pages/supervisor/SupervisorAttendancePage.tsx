import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, Save, Lock, Eye, Edit3, CheckCircle2, BarChart3 } from 'lucide-react';
import { format } from 'date-fns';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { LoadingState } from '@/components/ui/EmptyState';
import type { Team, TeamMemberWithStudent, AttendanceRecord, ReviewSchedule, Meeting } from '@/types/database';

export function SupervisorAttendancePage() {
  const { faculty, user } = useAuth();
  const [searchParams] = useSearchParams();
  const paramTeamId = searchParams.get('teamId') || '';
  const paramDate = searchParams.get('date') || '';
  const toast = useToast();

  const [teams, setTeams] = useState<Team[]>([]);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [allAttendance, setAllAttendance] = useState<AttendanceRecord[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [teamMembersMap, setTeamMembersMap] = useState<Record<string, TeamMemberWithStudent[]>>({});
  const [attTab, setAttTab] = useState<'review' | 'monitoring'>('review');
  const [selectedMeetingId, setSelectedMeetingId] = useState('');
  const [monEditMode, setMonEditMode] = useState(false);
  const [monViewOpen, setMonViewOpen] = useState(false);
  const [monConfirmOpen, setMonConfirmOpen] = useState(false);
  const [meetingAtt, setMeetingAtt] = useState<Record<string, 'present' | 'absent' | 'late' | 'excused'>>({});
  const [savingMeeting, setSavingMeeting] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState(paramTeamId);
  const [date, setDate] = useState(paramDate);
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
    const activeTeamId = selectedTeamId || list[0]?.id || '';
    if (list.length > 0 && !selectedTeamId) setSelectedTeamId(list[0].id);

    const schList = ((schRes.data || []) as ReviewSchedule[]).filter(
      (s) =>
        Boolean(s.scheduled_date) &&
        s.status !== 'cancelled' &&
        (!s.review_type || s.review_type === 'supervisor' || s.review_type === 'general') &&
        (s.scheduled_date <= todayStr || s.status === 'ongoing')
    );
    setSchedules(schList);
    if (!date && activeTeamId) {
      const firstSch = schList.find((s) => !s.team_id || s.team_id === activeTeamId);
      if (firstSch) setDate(firstSch.scheduled_date);
    }

    if (list.length > 0 && user) {
      const teamIds = list.map((t) => t.id);
      const [attRes, mtgRes, memRes] = await Promise.all([
        supabase.from('attendance').select('*').in('team_id', teamIds).eq('evaluator_role', 'supervisor'),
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
        .eq('evaluator_role', 'supervisor')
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

  useRealtimeRefresh(['attendance', 'meetings', 'review_schedules', 'team_members'], loadTeamData);

  const saveAttendance = async () => {
    if (!user || !selectedTeamId || members.length === 0 || !date) return;
    setSaving(true);
    const rows = members.map((m) => ({
      team_id: selectedTeamId,
      student_id: m.student_id,
      attendance_date: date,
      evaluator_role: 'supervisor',
      status: statuses[m.student_id] || 'present',
      marked_by: user.id,
    }));
    const { error } = await supabase.from('attendance').upsert(rows, {
      onConflict: 'team_id,student_id,attendance_date,evaluator_role',
    });
    setSaving(false);
    setConfirmOpen(false);
    if (error) toast.error('Failed to Save Attendance', error.message);
    else {
      const teamCode = teams.find((t) => t.id === selectedTeamId)?.team_code || '';
      const presentCnt = rows.filter((r) => r.status === 'present' || r.status === 'late').length;
      void logActivity({
        actorId: user.id,
        actorRole: 'supervisor',
        action: 'attendance_marked',
        entityType: 'attendance',
        entityId: selectedTeamId,
        details: { team_code: teamCode, date, role: 'supervisor', present: presentCnt, total: rows.length },
      });
      toast.success('Attendance Saved', `Recorded review attendance for ${date}.`);
      window.dispatchEvent(new Event('portal:data-updated'));
      setEditMode(false);
      loadTeamData();
      loadBase();
    }
  };

  const teamMeetings = meetings.filter((m) => m.team_id === selectedTeamId);
  const activeMeeting = teamMeetings.find((m) => m.id === selectedMeetingId) || teamMeetings[0] || null;

  useEffect(() => {
    if (teamMeetings.length > 0) {
      if (!selectedMeetingId || !teamMeetings.some((m) => m.id === selectedMeetingId)) {
        setSelectedMeetingId(teamMeetings[0].id);
      }
    } else {
      setSelectedMeetingId('');
    }
  }, [selectedTeamId, meetings.length]);

  useEffect(() => {
    setMonEditMode(false);
    if (!activeMeeting) return;
    const mems = teamMembersMap[activeMeeting.team_id] || [];
    const next: Record<string, 'present' | 'absent' | 'late' | 'excused'> = {};
    mems.forEach((mem) => {
      next[mem.student_id] = activeMeeting.attendance_records?.[mem.student_id] || 'present';
    });
    setMeetingAtt(next);
  }, [activeMeeting?.id, selectedTeamId, meetings]);

  const saveMeetingAttendance = async () => {
    if (!activeMeeting) return;
    setSavingMeeting(true);
    const { error } = await supabase
      .from('meetings')
      .update({
        attendance_records: meetingAtt,
      })
      .eq('id', activeMeeting.id);
    setSavingMeeting(false);
    setMonConfirmOpen(false);
    if (error) {
      toast.error('Failed to Save Monitoring Attendance', error.message);
    } else {
      toast.success('Monitoring Attendance Saved', `Recorded attendance for ${activeMeeting.title}.`);
      setMonEditMode(false);
      loadBase();
    }
  };

  const statusBtnStyle = (st: AttendanceRecord['status'], active: boolean) => {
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

  // Charts data (Team-wise & Student-wise)
  const recordedTeamMeetings = teamMeetings.filter(
    (m) => m.attendance_records && Object.keys(m.attendance_records).length > 0
  );

  const teamChartData = teams.map((t) => {
    if (attTab === 'review') {
      const tRecs = allAttendance.filter((a) => a.team_id === t.id);
      const pres = tRecs.filter((a) => a.status === 'present' || a.status === 'late').length;
      return {
        name: t.team_code,
        pct: tRecs.length > 0 ? Math.round((pres / tRecs.length) * 100) : 0,
      };
    }
    const tMtgs = meetings.filter(
      (m) => m.team_id === t.id && m.attendance_records && Object.keys(m.attendance_records).length > 0
    );
    const vals = tMtgs.flatMap((m) => Object.values(m.attendance_records || {}));
    const pres = vals.filter((v) => v === 'present' || v === 'late').length;
    return {
      name: t.team_code,
      pct: vals.length > 0 ? Math.round((pres / vals.length) * 100) : 0,
    };
  });

  const selectedMems = teamMembersMap[selectedTeamId] || members;
  const studentChartData = selectedMems.map((mem) => {
    if (attTab === 'review') {
      const sRecs = history.filter((h) => h.student_id === mem.student_id);
      const pres = sRecs.filter((a) => a.status === 'present' || a.status === 'late').length;
      return {
        name: (mem.student?.profile?.full_name || mem.student?.register_number || 'Student').split(' ')[0],
        pct: sRecs.length > 0 ? Math.round((pres / sRecs.length) * 100) : 0,
      };
    }
    const vals = recordedTeamMeetings
      .map((m) => m.attendance_records?.[mem.student_id])
      .filter(Boolean);
    const pres = vals.filter((v) => v === 'present' || v === 'late').length;
    return {
      name: (mem.student?.profile?.full_name || mem.student?.register_number || 'Student').split(' ')[0],
      pct: vals.length > 0 ? Math.round((pres / vals.length) * 100) : 0,
    };
  });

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
            Monitoring Sessions ({meetings.filter((m) => m.attendance_records && Object.keys(m.attendance_records).length > 0).length})
          </button>
        </div>
      </div>

      {/* Team-wise & Student-wise Attendance Graphs */}
      {teams.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-[#EFE2FA] text-[#681B91] flex items-center justify-center shrink-0">
                  <BarChart3 className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-label-lg font-bold text-[#3B0764]">Team-wise Attendance</p>
                  <p className="text-label-sm text-[#6B6370]">{attTab === 'review' ? 'Main Reviews' : 'Monitoring Sessions'}</p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                Avg {teamChartData.length > 0 ? Math.round(teamChartData.reduce((s, d) => s + d.pct, 0) / teamChartData.length) : 0}%
              </span>
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={teamChartData} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#EFEAF4" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#3B0764', fontWeight: 600 }} />
                  <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#6B6370' }} unit="%" />
                  <Tooltip
                    cursor={{ fill: '#FAF5FF' }}
                    contentStyle={{ borderRadius: 12, border: '1px solid #E5E0EB', boxShadow: '0 8px 20px rgba(59,7,100,0.08)', fontSize: 12 }}
                    formatter={(v) => [`${v}%`, 'Present']}
                  />
                  <Bar dataKey="pct" fill="#681B91" maxBarSize={36} radius={[8, 8, 0, 0]} background={{ fill: '#F6F2FA', radius: 8 }} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-[#EFE2FA] text-[#5B1682] flex items-center justify-center shrink-0">
                  <BarChart3 className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-label-lg font-bold text-[#3B0764]">Student-wise Attendance</p>
                  <p className="text-label-sm text-[#6B6370]">{teams.find((t) => t.id === selectedTeamId)?.team_code || 'Team'}</p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] font-mono text-label-sm font-bold">
                Avg {studentChartData.length > 0 ? Math.round(studentChartData.reduce((s, d) => s + d.pct, 0) / studentChartData.length) : 0}%
              </span>
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={studentChartData} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#EFEAF4" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#3B0764', fontWeight: 600 }} />
                  <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#6B6370' }} unit="%" />
                  <Tooltip
                    cursor={{ fill: '#FAF5FF' }}
                    contentStyle={{ borderRadius: 12, border: '1px solid #E5E0EB', boxShadow: '0 8px 20px rgba(59,7,100,0.08)', fontSize: 12 }}
                    formatter={(v) => [`${v}%`, 'Present']}
                  />
                  <Bar dataKey="pct" fill="#7E22CE" maxBarSize={36} radius={[8, 8, 0, 0]} background={{ fill: '#F6F2FA', radius: 8 }} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {attTab === 'monitoring' ? (
        <>
          {/* Team-wise Monitoring Attendance Summary */}
          {teams.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {teams.map((t) => {
                const tMtgs = meetings.filter(
                  (m) => m.team_id === t.id && m.attendance_records && Object.keys(m.attendance_records).length > 0
                );
                const vals = tMtgs.flatMap((m) => Object.values(m.attendance_records || {}));
                const presentCount = vals.filter((v) => v === 'present' || v === 'late').length;
                const pct = vals.length > 0 ? Math.round((presentCount / vals.length) * 100) : 0;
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
                        {vals.length > 0 ? `${pct}% Present` : 'No Logs'}
                      </span>
                    </div>
                    <p className="text-label-lg text-[#3B0764] mt-2 truncate">{t.team_name}</p>
                    <p className="text-body-md text-[#6B6370] mt-0.5">
                      {presentCount} / {vals.length} session records present
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {/* Mark / Edit Monitoring Attendance Card (same UI as Main Review) */}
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
                <label className="text-label-lg text-[#3B0764]">Monitoring Session (Date &amp; Title)</label>
                {teamMeetings.length > 0 ? (
                  <select
                    value={activeMeeting?.id || ''}
                    onChange={(e) => setSelectedMeetingId(e.target.value)}
                    className="px-3.5 py-2.5 rounded-lg border border-light-outline-variant bg-white text-body-md"
                  >
                    {teamMeetings.map((m) => (
                      <option key={m.id} value={m.id}>
                        {format(new Date(m.meeting_date), 'dd MMM yyyy')} — {m.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="px-3.5 py-2.5 rounded-lg border border-[#FDE047] bg-[#FEF9C3] text-[#854D0E] text-body-md flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>No monitoring sessions created for this team yet.</span>
                  </div>
                )}
              </div>
            </div>

            {activeMeeting && (() => {
              const mems = teamMembersMap[activeMeeting.team_id] || [];
              const savedRecs = activeMeeting.attendance_records || {};
              const isSaved = Object.keys(savedRecs).length > 0;
              const presentCnt = Object.values(savedRecs).filter((s) => s === 'present').length;
              const absentCnt = Object.values(savedRecs).filter((s) => s === 'absent').length;
              const lateCnt = Object.values(savedRecs).filter((s) => s === 'late').length;
              const excusedCnt = Object.values(savedRecs).filter((s) => s === 'excused').length;

              if (isSaved && !monEditMode) {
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
                            {format(new Date(activeMeeting.meeting_date), 'dd MMM yyyy')} • {activeMeeting.title}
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
                        onClick={() => setMonViewOpen(true)}
                        className="px-4 py-2 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-md font-bold hover:bg-light-primary hover:text-white transition-colors inline-flex items-center gap-1.5"
                      >
                        <Eye className="w-4 h-4" />
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => setMonEditMode(true)}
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
                    {mems.map((m) => (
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
                              onClick={() => setMeetingAtt((prev) => ({ ...prev, [m.student_id]: st }))}
                              className={`px-3.5 py-1.5 rounded-full text-label-md font-semibold capitalize border transition-colors ${statusBtnStyle(
                                st,
                                meetingAtt[m.student_id] === st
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
                    {isSaved && (
                      <button
                        type="button"
                        onClick={() => setMonEditMode(false)}
                        className="px-4 py-2.5 rounded-full border border-light-outline-variant text-label-md text-[#3B0764] hover:bg-light-surface-container"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={mems.length === 0}
                      onClick={() => setMonConfirmOpen(true)}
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

          {/* Date-wise & Session-wise Monitoring Attendance Logs ONLY */}
          <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card">
            <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2 mb-3">
              <CalendarCheck className="w-5 h-5 text-light-primary" />
              Date-wise &amp; Session-wise Monitoring Attendance
            </h2>
            {recordedTeamMeetings.length === 0 ? (
              <p className="text-body-md text-light-on-surface-variant">No monitoring attendance recorded yet for this team.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-light-outline-variant text-label-md text-light-on-surface-variant">
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Session</th>
                      <th className="py-2 pr-4">Student</th>
                      <th className="py-2 pr-4">Register No</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant/60">
                    {recordedTeamMeetings.flatMap((m) =>
                      (teamMembersMap[m.team_id] || []).map((mem) => {
                        const st = m.attendance_records?.[mem.student_id];
                        if (!st) return null;
                        return (
                          <tr key={`${m.id}-${mem.student_id}`}>
                            <td className="py-2.5 pr-4 text-body-md whitespace-nowrap">{format(new Date(m.meeting_date), 'dd MMM yyyy')}</td>
                            <td className="py-2.5 pr-4 text-body-md text-[#3B0764] font-medium">{m.title}</td>
                            <td className="py-2.5 pr-4 text-body-md">{mem.student?.profile?.full_name}</td>
                            <td className="py-2.5 pr-4 font-mono text-mono-sm">{mem.student?.register_number}</td>
                            <td className="py-2.5"><StatusBadge status={st} /></td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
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

      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="font-headline text-title-md text-[#3B0764] flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-[#681B91]" />
            Review-wise Team Attendance (Team ID Order)
          </h2>
          <span className="text-label-sm text-[#6B6370]">
            {date ? `Scheduled Date: ${format(new Date(date), 'dd MMM yyyy')}` : 'Select a review schedule above'}
          </span>
        </div>
        {(() => {
          const sortedTeams = [...teams].sort((a, b) => a.team_code.localeCompare(b.team_code));
          const roster = sortedTeams.flatMap((t) =>
            (teamMembersMap[t.id] || []).map((mem) => {
              const rec = date
                ? allAttendance.find(
                    (a) => a.team_id === t.id && a.student_id === mem.student_id && a.attendance_date === date
                  )
                : undefined;
              return {
                key: `${t.id}-${mem.student_id}`,
                teamCode: t.team_code,
                name: mem.student?.profile?.full_name || 'Student',
                regNo: mem.student?.register_number || '—',
                status: (rec?.status || 'pending') as AttendanceRecord['status'] | 'pending',
              };
            })
          );
          if (roster.length === 0) {
            return <p className="text-body-md text-[#6B6370]">No team members found.</p>;
          }
          return (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E0EB] text-label-sm text-[#6B6370] uppercase">
                    <th className="py-2 pr-4">Team ID</th>
                    <th className="py-2 pr-4">Register No</th>
                    <th className="py-2 pr-4">Student</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAF4] text-body-sm">
                  {roster.map((r) => (
                    <tr key={r.key}>
                      <td className="py-2.5 pr-4 font-mono font-bold text-[#681B91]">{r.teamCode}</td>
                      <td className="py-2.5 pr-4 font-mono text-[#6B6370]">{r.regNo}</td>
                      <td className="py-2.5 pr-4 font-medium text-[#3B0764]">{r.name}</td>
                      <td className="py-2.5">
                        <StatusBadge status={r.status} label={r.status === 'pending' ? 'Not Marked' : undefined} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}
      </div>

        </>
      )}

      <Modal
        open={monViewOpen}
        onClose={() => setMonViewOpen(false)}
        title={`Monitoring Attendance — ${teams.find((t) => t.id === selectedTeamId)?.team_code || ''}`}
        subtitle={activeMeeting ? `${activeMeeting.title} • ${format(new Date(activeMeeting.meeting_date), 'dd MMM yyyy')}` : undefined}
        size="md"
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMonViewOpen(false);
                setMonEditMode(true);
              }}
              className="px-4 py-2 rounded-full border border-light-primary text-light-primary text-label-md font-bold hover:bg-light-primary hover:text-white inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-4 h-4" />
              Edit Attendance
            </button>
            <button
              type="button"
              onClick={() => setMonViewOpen(false)}
              className="px-4 py-2 rounded-full bg-light-primary text-white text-label-md font-bold hover:bg-[#521373]"
            >
              Close
            </button>
          </div>
        }
      >
        {activeMeeting && (
          <div className="flex flex-col gap-2.5">
            {(teamMembersMap[activeMeeting.team_id] || []).map((mem) => {
              const st = activeMeeting.attendance_records?.[mem.student_id];
              return (
                <div key={mem.id} className="p-3 rounded-xl border border-[#E5E0EB] bg-white flex items-center justify-between gap-3">
                  <div>
                    <p className="text-label-lg text-[#3B0764]">{mem.student?.profile?.full_name || 'Student'}</p>
                    <p className="font-mono text-mono-sm text-[#5B1682]">{mem.student?.register_number || '—'}</p>
                  </div>
                  {st ? <StatusBadge status={st} /> : <span className="text-label-sm text-[#6B6370]">Not Marked</span>}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={monConfirmOpen}
        onClose={() => setMonConfirmOpen(false)}
        onConfirm={saveMeetingAttendance}
        loading={savingMeeting}
        title="Confirm Monitoring Attendance"
        message={`Save monitoring attendance for ${(teamMembersMap[activeMeeting?.team_id || ''] || []).length} student(s) in "${activeMeeting?.title || ''}"?`}
        confirmLabel="Confirm & Save"
      />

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

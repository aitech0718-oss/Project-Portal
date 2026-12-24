import React, { useEffect, useState, useCallback } from 'react';
import { CalendarCheck, Download, BarChart3 } from 'lucide-react';
import { format } from 'date-fns';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, LabelList } from 'recharts';
import { supabase } from '@/lib/supabase';
import { useAssignedTeamIds } from '@/hooks/useAssignedTeamIds';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { fetchTeamCoordinatorMap, matchesTeamCoordinatorSchedule } from '@/lib/schedules';
import { exportToExcel, exportPrintPdf } from '@/services/exportService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { AttendanceRecord, Meeting, ReviewSchedule, Team, TeamMemberWithStudent } from '@/types/database';

export function PortalAttendanceOverviewPage() {
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const [attTab, setAttTab] = useState<'review' | 'monitoring'>('review');
  const [teams, setTeams] = useState<Team[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [membersMap, setMembersMap] = useState<Record<string, TeamMemberWithStudent[]>>({});
  const [teamCoordMap, setTeamCoordMap] = useState<Record<string, string>>({});
  const [teamFilter, setTeamFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [rosterOrder, setRosterOrder] = useState<'roll' | 'team'>('roll');
  const [rosterStatusFilter, setRosterStatusFilter] = useState<'all' | 'marked' | 'unmarked'>('all');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (scopeLoading) return;
    const [tRes, aRes, sRes, mRes, memRes, tcMap] = await Promise.all([
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('attendance').select('*, student:students(*, profile:profiles(*))').order('attendance_date', { ascending: false }),
      supabase.from('review_schedules').select('*').order('stage'),
      supabase.from('meetings').select('*').order('meeting_date', { ascending: false }),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))'),
      fetchTeamCoordinatorMap(),
    ]);
    const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);
    setTeams(((tRes.data || []) as Team[]).filter((t) => allow(t.id)));
    setAttendance(((aRes.data || []) as AttendanceRecord[]).filter((a) => allow(a.team_id)));
    setSchedules(((sRes.data || []) as ReviewSchedule[]).filter((s) => Boolean(s.scheduled_date)));
    setMeetings(((mRes.data || []) as Meeting[]).filter((m) => allow(m.team_id) && m.attendance_records && Object.keys(m.attendance_records).length > 0));
    setTeamCoordMap(tcMap);
    const map: Record<string, TeamMemberWithStudent[]> = {};
    ((memRes.data || []) as TeamMemberWithStudent[]).forEach((mem) => {
      if (!allow(mem.team_id)) return;
      if (!map[mem.team_id]) map[mem.team_id] = [];
      map[mem.team_id].push(mem);
    });
    setMembersMap(map);
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    if (scopeLoading) return;
    setLoading(true);
    load();
  }, [scopeLoading, load]);

  useRealtimeRefresh(['attendance', 'meetings', 'teams', 'team_members', 'review_schedules'], load);

  if (scopeLoading || loading) return <LoadingState message="Loading attendance overview..." />;

  const getMatchedStage = (dateStr: string, tid: string) =>
    schedules.find((s) => s.scheduled_date === dateStr && matchesTeamCoordinatorSchedule(s, teamCoordMap[tid]));

  const visibleTeams = teamFilter === 'all' ? teams : teams.filter((t) => t.id === teamFilter);
  const visibleReviewAtt = attendance.filter((a) => {
    if (teamFilter !== 'all' && a.team_id !== teamFilter) return false;
    if (stageFilter !== 'all') {
      const matched = getMatchedStage(a.attendance_date, a.team_id);
      if (!matched || String(matched.stage) !== stageFilter) return false;
    }
    return true;
  });
  const visibleMeetings = teamFilter === 'all' ? meetings : meetings.filter((m) => m.team_id === teamFilter);

  const selectedTeamMembers = teamFilter !== 'all' ? membersMap[teamFilter] || [] : [];
  const chartData =
    teamFilter !== 'all'
      ? selectedTeamMembers.map((mem) => {
          const fullName = mem.student?.profile?.full_name || mem.student?.register_number || 'Student';
          const shortName = fullName.split(' ')[0];
          if (attTab === 'review') {
            const recs = visibleReviewAtt.filter((a) => a.student_id === mem.student_id);
            const pres = recs.filter((a) => a.status === 'present' || a.status === 'late').length;
            return { name: shortName, pct: recs.length > 0 ? Math.round((pres / recs.length) * 100) : 0 };
          }
          const vals = visibleMeetings.map((m) => m.attendance_records?.[mem.student_id]).filter(Boolean);
          const pres = vals.filter((v) => v === 'present' || v === 'late').length;
          return { name: shortName, pct: vals.length > 0 ? Math.round((pres / vals.length) * 100) : 0 };
        })
      : visibleTeams.map((t) => {
          if (attTab === 'review') {
            const recs = visibleReviewAtt.filter((a) => a.team_id === t.id);
            const pres = recs.filter((a) => a.status === 'present' || a.status === 'late').length;
            return { name: t.team_code, pct: recs.length > 0 ? Math.round((pres / recs.length) * 100) : 0 };
          }
          const vals = visibleMeetings
            .filter((m) => m.team_id === t.id)
            .flatMap((m) => Object.values(m.attendance_records || {}));
          const pres = vals.filter((v) => v === 'present' || v === 'late').length;
          return { name: t.team_code, pct: vals.length > 0 ? Math.round((pres / vals.length) * 100) : 0 };
        });

  const handleExportExcel = () => {
    if (attTab === 'review') {
      exportToExcel(
        'main_review_attendance',
        'Main Review Attendance Report',
        ['Team Code', 'Date', 'Register Number', 'Student Name', 'Status'],
        visibleReviewAtt.map((a) => [
          teams.find((t) => t.id === a.team_id)?.team_code || '',
          a.attendance_date,
          a.student?.register_number || '',
          a.student?.profile?.full_name || '',
          a.status.toUpperCase(),
        ])
      );
    } else {
      const rows = visibleMeetings.flatMap((m) =>
        (membersMap[m.team_id] || []).flatMap((mem) => {
          const st = m.attendance_records?.[mem.student_id];
          if (!st) return [];
          return [[
            teams.find((t) => t.id === m.team_id)?.team_code || '',
            format(new Date(m.meeting_date), 'yyyy-MM-dd'),
            m.title,
            mem.student?.register_number || '',
            mem.student?.profile?.full_name || '',
            st.toUpperCase(),
          ]];
        })
      );
      exportToExcel(
        'monitoring_session_attendance',
        'Monitoring Session Attendance Report',
        ['Team Code', 'Date', 'Session', 'Register Number', 'Student Name', 'Status'],
        rows
      );
    }
  };

  const handleExportPdf = () => {
    if (attTab === 'review') {
      exportPrintPdf(
        'Main Review Attendance Report',
        `Filtered Records (${visibleReviewAtt.length})`,
        ['Team Code', 'Date', 'Register No', 'Student Name', 'Status'],
        visibleReviewAtt.map((a) => [
          teams.find((t) => t.id === a.team_id)?.team_code || '',
          a.attendance_date,
          a.student?.register_number || '',
          a.student?.profile?.full_name || '',
          a.status.toUpperCase(),
        ])
      );
    } else {
      const rows = visibleMeetings.flatMap((m) =>
        (membersMap[m.team_id] || []).flatMap((mem) => {
          const st = m.attendance_records?.[mem.student_id];
          if (!st) return [];
          return [[
            teams.find((t) => t.id === m.team_id)?.team_code || '',
            format(new Date(m.meeting_date), 'yyyy-MM-dd'),
            m.title,
            mem.student?.register_number || '',
            mem.student?.profile?.full_name || '',
            st.toUpperCase(),
          ]];
        })
      );
      exportPrintPdf(
        'Monitoring Session Attendance Report',
        `Filtered Sessions (${visibleMeetings.length})`,
        ['Team Code', 'Date', 'Session', 'Register No', 'Student Name', 'Status'],
        rows
      );
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">
            {isCoordinatorScoped ? 'Assigned Teams Attendance' : 'Portal Attendance Monitor'}
          </h1>
          <p className="text-body-md text-[#6B6370]">
            {isCoordinatorScoped
              ? 'Monitor Main Review & Monitoring Session attendance for your assigned teams.'
              : 'Monitor Main Review & Monitoring Session attendance across all teams.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full">
            <button
              type="button"
              onClick={() => setAttTab('review')}
              className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
                attTab === 'review' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
              }`}
            >
              Main Review Attendance
            </button>
            <button
              type="button"
              onClick={() => setAttTab('monitoring')}
              className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
                attTab === 'monitoring' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
              }`}
            >
              Monitoring Sessions ({meetings.length})
            </button>
          </div>
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="px-3.5 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {teams.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="No Teams Found"
          description={isCoordinatorScoped ? 'No teams have been assigned to you by the Admin yet.' : 'No teams exist yet.'}
        />
      ) : (
        <>
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-[#EFE2FA] text-[#681B91] flex items-center justify-center shrink-0">
                  <BarChart3 className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-label-lg font-bold text-[#3B0764]">
                    {teamFilter !== 'all' ? 'Student-wise Attendance (%)' : 'Team-wise Attendance (%)'}
                  </p>
                  <p className="text-label-sm text-[#6B6370]">
                    {attTab === 'review' ? 'Main Reviews' : 'Monitoring Sessions'}
                    {stageFilter !== 'all' && attTab === 'review' ? ` • Stage ${stageFilter}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {attTab === 'review' && (
                  <select
                    value={stageFilter}
                    onChange={(e) => setStageFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-light-outline-variant bg-white text-body-md"
                  >
                    <option value="all">All Reviews</option>
                    <option value="0">0th Review</option>
                    <option value="1">1st Review</option>
                    <option value="2">2nd Review</option>
                    <option value="3">3rd Review</option>
                  </select>
                )}
                <select
                  value={teamFilter}
                  onChange={(e) => setTeamFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-light-outline-variant bg-white text-body-md"
                >
                  <option value="all">All Teams ({teams.length})</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>{t.team_code} — {t.team_name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 18, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#EFEAF4" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#3B0764', fontWeight: 600 }} />
                  <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#6B6370' }} unit="%" />
                  <Tooltip
                    cursor={{ fill: '#FAF5FF' }}
                    contentStyle={{ borderRadius: 12, border: '1px solid #E5E0EB', fontSize: 12 }}
                    formatter={(v) => [`${v}%`, 'Present']}
                  />
                  <Bar dataKey="pct" maxBarSize={40} radius={[8, 8, 0, 0]} background={{ fill: '#F6F2FA', radius: 8 }}>
                    {chartData.map((entry, idx) => (
                      <Cell key={`cell-${idx}`} fill={entry.pct >= 75 ? '#681B91' : entry.pct > 0 ? '#D97706' : '#D6CFD9'} />
                    ))}
                    <LabelList dataKey="pct" position="top" formatter={(v: number) => `${v}%`} style={{ fontSize: 11, fill: '#3B0764', fontWeight: 700 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card">
            <h2 className="font-headline text-title-md text-[#3B0764] mb-3">
              {attTab === 'review' ? 'Main Review Attendance Logs' : 'Date-wise & Session-wise Monitoring Attendance'}
            </h2>
            {attTab === 'review' ? (
              <div className="flex flex-col gap-5">
                {(() => {
                  const targetStage = stageFilter === 'all' ? null : Number(stageFilter);
                  const rosterRows = visibleTeams.flatMap((t) =>
                    (membersMap[t.id] || []).map((mem) => {
                      const stuRecs = visibleReviewAtt.filter((a) => a.team_id === t.id && a.student_id === mem.student_id);
                      const latest = stuRecs[0] || null;
                      const matchedSch = latest ? getMatchedStage(latest.attendance_date, t.id) : null;
                      return {
                        key: `${t.id}-${mem.student_id}`,
                        teamCode: t.team_code,
                        section: mem.student?.section || t.section || 'A',
                        regNo: mem.student?.register_number || '—',
                        name: mem.student?.profile?.full_name || 'Student',
                        stageLabel: targetStage !== null ? `Stage ${targetStage}` : matchedSch ? `Stage ${matchedSch.stage}` : '—',
                        dateLabel: latest ? format(new Date(latest.attendance_date), 'dd MMM yyyy') : '—',
                        status: (latest?.status || 'pending') as AttendanceRecord['status'] | 'pending',
                      };
                    })
                  )
                    .filter((r) => {
                      if (rosterStatusFilter === 'marked') return r.status !== 'pending';
                      if (rosterStatusFilter === 'unmarked') return r.status === 'pending';
                      return true;
                    })
                    .sort((a, b) =>
                      rosterOrder === 'roll'
                        ? a.regNo.localeCompare(b.regNo) || a.teamCode.localeCompare(b.teamCode)
                        : a.teamCode.localeCompare(b.teamCode) || a.regNo.localeCompare(b.regNo)
                    );
                  const presentCnt = rosterRows.filter((r) => r.status === 'present' || r.status === 'late').length;
                  const absentCnt = rosterRows.filter((r) => r.status === 'absent').length;
                  const pendingCnt = rosterRows.filter((r) => r.status === 'pending').length;
                  return (
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-label-md font-bold text-[#3B0764]">
                          Full Section Review-wise Roster ({rosterRows.length} Students)
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-label-sm font-bold">
                          <div className="inline-flex bg-[#F3ECF8] p-0.5 rounded-full">
                            <button
                              type="button"
                              onClick={() => setRosterOrder('roll')}
                              className={`px-2.5 py-1 rounded-full text-label-sm font-bold ${
                                rosterOrder === 'roll' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
                              }`}
                            >
                              Roll No Order
                            </button>
                            <button
                              type="button"
                              onClick={() => setRosterOrder('team')}
                              className={`px-2.5 py-1 rounded-full text-label-sm font-bold ${
                                rosterOrder === 'team' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
                              }`}
                            >
                              Team ID Order
                            </button>
                          </div>
                          <select
                            value={rosterStatusFilter}
                            onChange={(e) => setRosterStatusFilter(e.target.value as 'all' | 'marked' | 'unmarked')}
                            className="px-2.5 py-1 rounded-lg border border-[#D9D2E3] bg-white text-label-sm text-[#3B0764]"
                          >
                            <option value="all">All ({rosterRows.length})</option>
                            <option value="marked">Marked Only</option>
                            <option value="unmarked">Not Marked</option>
                          </select>
                          <span className="px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#15803D]">Present: {presentCnt}</span>
                          <span className="px-2.5 py-1 rounded-full bg-[#FEE2E2] text-[#B91C1C]">Absent: {absentCnt}</span>
                          <span className="px-2.5 py-1 rounded-full bg-[#F3EFF6] text-[#6B6370]">Not Marked: {pendingCnt}</span>
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-[#E5E0EB] text-label-sm text-[#6B6370] uppercase">
                              <th className="py-2 pr-3">Sec</th>
                              <th className="py-2 pr-3">Team</th>
                              <th className="py-2 pr-3">Register No</th>
                              <th className="py-2 pr-3">Student Name</th>
                              <th className="py-2 pr-3">Review</th>
                              <th className="py-2 pr-3">Date</th>
                              <th className="py-2">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5E0EB]/60">
                            {rosterRows.map((r) => (
                              <tr key={r.key}>
                                <td className="py-2 pr-3 text-label-sm font-bold text-[#5B1682]">{r.section}</td>
                                <td className="py-2 pr-3 font-mono text-mono-sm text-[#5B1682] font-bold">{r.teamCode}</td>
                                <td className="py-2 pr-3 font-mono text-mono-sm">{r.regNo}</td>
                                <td className="py-2 pr-3 text-body-md">{r.name}</td>
                                <td className="py-2 pr-3 text-label-sm font-semibold text-[#681B91]">{r.stageLabel}</td>
                                <td className="py-2 pr-3 text-body-sm text-[#6B6370] whitespace-nowrap">{r.dateLabel}</td>
                                <td className="py-2"><StatusBadge status={r.status} label={r.status === 'pending' ? 'Not Marked' : undefined} /></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : visibleMeetings.length === 0 ? (
              <p className="text-body-md text-[#6B6370]">No monitoring attendance recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E0EB] text-label-sm text-[#6B6370] uppercase">
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Team</th>
                      <th className="py-2 pr-4">Session</th>
                      <th className="py-2 pr-4">Student</th>
                      <th className="py-2 pr-4">Register No</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E0EB]/60">
                    {visibleMeetings.flatMap((m) =>
                      (membersMap[m.team_id] || []).map((mem) => {
                        const st = m.attendance_records?.[mem.student_id];
                        if (!st) return null;
                        return (
                          <tr key={`${m.id}-${mem.student_id}`}>
                            <td className="py-2.5 pr-4 text-body-md whitespace-nowrap">{format(new Date(m.meeting_date), 'dd MMM yyyy')}</td>
                            <td className="py-2.5 pr-4 font-mono text-mono-sm text-[#5B1682] font-bold">
                              {visibleTeams.find((t) => t.id === m.team_id)?.team_code || '—'}
                            </td>
                            <td className="py-2.5 pr-4 text-body-md font-medium text-[#3B0764]">{m.title}</td>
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
      )}
    </div>
  );
}

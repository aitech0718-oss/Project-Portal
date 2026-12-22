import React, { useEffect, useState, useCallback } from 'react';
import { CalendarCheck, Calendar, Download } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { fetchTeamCoordinatorMap, matchesTeamCoordinatorSchedule } from '@/lib/schedules';
import { exportToExcel, exportPrintPdf } from '@/services/exportService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { AttendanceRecord, ReviewSchedule, Meeting, TeamMemberWithStudent } from '@/types/database';

export function StudentAttendancePage() {
  const { teamId, student } = useAuth();
  const [tab, setTab] = useState<'review' | 'monitoring'>('review');
  const [viewMode, setViewMode] = useState<'mine' | 'team'>('mine');
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    const [aRes, sRes, mRes, memRes, tcMap] = await Promise.all([
      supabase
        .from('attendance')
        .select('*, student:students(*, profile:profiles(*))')
        .eq('team_id', teamId)
        .order('attendance_date', { ascending: false }),
      supabase.from('review_schedules').select('*').order('scheduled_date', { ascending: false }),
      supabase
        .from('meetings')
        .select('*')
        .eq('team_id', teamId)
        .order('meeting_date', { ascending: false }),
      supabase
        .from('team_members')
        .select('*, student:students(*, profile:profiles(*))')
        .eq('team_id', teamId),
      fetchTeamCoordinatorMap([teamId]),
    ]);
    const teamCoordId = tcMap[teamId];
    setAttendance((aRes.data || []) as AttendanceRecord[]);
    setSchedules(((sRes.data || []) as ReviewSchedule[]).filter((s) => Boolean(s.scheduled_date) && s.is_published !== false && matchesTeamCoordinatorSchedule(s, teamCoordId)));
    setMeetings(((mRes.data || []) as Meeting[]).filter((m) => m.is_published !== false));
    setMembers((memRes.data || []) as TeamMemberWithStudent[]);
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['attendance', 'review_schedules', 'meetings', 'team_members'], load);

  if (loading) return <LoadingState message="Loading attendance records..." />;

  const myAttendance = attendance.filter((a) => a.student_id === student?.id);
  const activeReviewList = viewMode === 'mine' ? myAttendance : attendance;
  const reviewPresent = activeReviewList.filter((a) => a.status === 'present' || a.status === 'late').length;
  const reviewPct = activeReviewList.length > 0 ? Math.round((reviewPresent / activeReviewList.length) * 100) : 0;

  const recordedMeetings = meetings.filter(
    (m) => m.attendance_records && Object.keys(m.attendance_records).length > 0
  );
  const monActiveValues =
    viewMode === 'mine'
      ? recordedMeetings.map((m) => (student?.id ? m.attendance_records?.[student.id] : undefined)).filter(Boolean)
      : recordedMeetings.flatMap((m) => Object.values(m.attendance_records || {}));
  const monPresent = monActiveValues.filter((st) => st === 'present' || st === 'late').length;
  const monPct = monActiveValues.length > 0 ? Math.round((monPresent / monActiveValues.length) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Attendance</h1>
          <p className="text-body-md text-[#6B6370]">
            Switch between your Main 4 Review Attendance and Supervisor Monitoring Session Attendance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <div className="inline-flex rounded-full bg-[#F3EFF6] p-1">
            <button
              type="button"
              onClick={() => setTab('review')}
              className={`px-4 py-1.5 rounded-full text-label-sm font-bold transition-colors ${
                tab === 'review' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
              }`}
            >
              Main Review Attendance
            </button>
            <button
              type="button"
              onClick={() => setTab('monitoring')}
              className={`px-4 py-1.5 rounded-full text-label-sm font-bold transition-colors ${
                tab === 'monitoring' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
              }`}
            >
              Monitoring Sessions
            </button>
          </div>
          <button
            type="button"
            disabled={activeReviewList.length === 0}
            onClick={() =>
              exportToExcel(
                'student-attendance-report',
                'Student Review Attendance',
                ['Date', 'Student Name', 'Register No', 'Status'],
                activeReviewList.map((a) => [
                  a.attendance_date,
                  a.student?.profile?.full_name || 'Student',
                  a.student?.register_number || '—',
                  a.status.toUpperCase(),
                ])
              )
            }
            className="px-3 py-1.5 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            disabled={activeReviewList.length === 0}
            onClick={() =>
              exportPrintPdf(
                'Student Review Attendance Report',
                `Attendance Percentage: ${reviewPct}% (${reviewPresent}/${activeReviewList.length})`,
                ['Date', 'Student Name', 'Register No', 'Status'],
                activeReviewList.map((a) => [
                  a.attendance_date,
                  a.student?.profile?.full_name || 'Student',
                  a.student?.register_number || '—',
                  a.status.toUpperCase(),
                ])
              )
            }
            className="px-3 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {!teamId ? (
        <EmptyState icon={CalendarCheck} title="No Team Found" description="Create or join a team to view your review and monitoring attendance." />
      ) : tab === 'review' ? (
        <div className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-title-md text-[#3B0764]">Main 4 Reviews — Scheduled Date Attendance</h2>
              <p className="text-body-md text-[#6B6370]">Attendance recorded during 0th, 1st, 2nd, and 3rd reviews.</p>
            </div>
            <div className="flex items-center gap-2">
              {activeReviewList.length > 0 && (
                <span className="px-3 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                  {reviewPct}% Present
                </span>
              )}
              <div className="inline-flex rounded-full bg-[#F3EFF6] p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('mine')}
                  className={`px-3 py-1 rounded-full text-label-sm font-bold transition-colors ${
                    viewMode === 'mine' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
                  }`}
                >
                  My Attendance
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('team')}
                  className={`px-3 py-1 rounded-full text-label-sm font-bold transition-colors ${
                    viewMode === 'team' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
                  }`}
                >
                  Team Logs
                </button>
              </div>
            </div>
          </div>

          {activeReviewList.length === 0 ? (
            <p className="text-body-md text-[#6B6370]">No review attendance recorded yet.</p>
          ) : viewMode === 'mine' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {myAttendance.map((a) => {
                const matchedSch = schedules.find((s) => s.scheduled_date === a.attendance_date);
                return (
                  <div key={a.id} className="p-3.5 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-label-sm font-bold text-[#5B1682]">
                        {format(new Date(a.attendance_date), 'dd MMM yyyy')}
                      </p>
                      <p className="text-label-md text-[#3B0764] truncate mt-0.5">
                        {matchedSch ? `Stage ${matchedSch.stage} • ${matchedSch.title}` : 'Scheduled Review'}
                      </p>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E0EB] text-label-sm text-[#6B6370] uppercase">
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Member</th>
                    <th className="py-2 pr-4">Register No</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0EB]/60">
                  {attendance.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-4 text-body-md font-bold text-[#3B0764] whitespace-nowrap">
                        {format(new Date(a.attendance_date), 'dd MMM yyyy')}
                      </td>
                      <td className="py-2.5 pr-4 text-body-md text-[#3B0764]">{a.student?.profile?.full_name || 'Student'}</td>
                      <td className="py-2.5 pr-4 font-mono text-mono-sm text-[#5B1682]">{a.student?.register_number || '—'}</td>
                      <td className="py-2.5"><StatusBadge status={a.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-title-md text-[#3B0764]">Monitoring Sessions — Date &amp; Session-wise Attendance</h2>
              <p className="text-body-md text-[#6B6370]">Only recorded monitoring session attendance is shown below (separate from Main 4 Reviews).</p>
            </div>
            <div className="flex items-center gap-2">
              {monActiveValues.length > 0 && (
                <span className="px-3 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                  {monPct}% Present
                </span>
              )}
              <div className="inline-flex rounded-full bg-[#F3EFF6] p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('mine')}
                  className={`px-3 py-1 rounded-full text-label-sm font-bold transition-colors ${
                    viewMode === 'mine' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
                  }`}
                >
                  My Attendance
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('team')}
                  className={`px-3 py-1 rounded-full text-label-sm font-bold transition-colors ${
                    viewMode === 'team' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
                  }`}
                >
                  Team Logs
                </button>
              </div>
            </div>
          </div>

          {recordedMeetings.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title="No Monitoring Attendance Recorded Yet"
              description="Date-wise and session-wise monitoring attendance will appear here once marked by your Supervisor."
            />
          ) : viewMode === 'mine' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {recordedMeetings.map((m) => {
                const myMonitoringStatus = student?.id ? m.attendance_records?.[student.id] : undefined;
                return (
                  <div key={m.id} className="p-3.5 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-label-sm font-bold text-[#5B1682]">
                        {format(new Date(m.meeting_date), 'dd MMM yyyy')}
                      </p>
                      <p className="text-label-md text-[#3B0764] truncate mt-0.5">{m.title}</p>
                    </div>
                    {myMonitoringStatus ? (
                      <StatusBadge status={myMonitoringStatus} />
                    ) : (
                      <span className="text-label-sm text-[#6B6370]">Not Marked</span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E0EB] text-label-sm text-[#6B6370] uppercase">
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Session</th>
                    <th className="py-2 pr-4">Member</th>
                    <th className="py-2 pr-4">Register No</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E0EB]/60">
                  {recordedMeetings.flatMap((m) =>
                    members.map((mem) => {
                      const st = m.attendance_records?.[mem.student_id];
                      if (!st) return null;
                      return (
                        <tr key={`${m.id}-${mem.student_id}`}>
                          <td className="py-2.5 pr-4 text-body-md font-bold text-[#3B0764] whitespace-nowrap">
                            {format(new Date(m.meeting_date), 'dd MMM yyyy')}
                          </td>
                          <td className="py-2.5 pr-4 text-body-md text-[#3B0764] font-medium">{m.title}</td>
                          <td className="py-2.5 pr-4 text-body-md text-[#3B0764]">{mem.student?.profile?.full_name || 'Student'}</td>
                          <td className="py-2.5 pr-4 font-mono text-mono-sm text-[#5B1682]">{mem.student?.register_number || '—'}</td>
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
      )}
    </div>
  );
}

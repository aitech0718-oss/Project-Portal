import React, { useEffect, useState } from 'react';
import { CalendarCheck, Calendar, MapPin, Link as LinkIcon } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { AttendanceRecord, ReviewSchedule, Meeting } from '@/types/database';

export function StudentAttendancePage() {
  const { teamId, student } = useAuth();
  const [tab, setTab] = useState<'review' | 'monitoring'>('review');
  const [viewMode, setViewMode] = useState<'mine' | 'team'>('mine');
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    Promise.all([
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
    ]).then(([aRes, sRes, mRes]) => {
      setAttendance((aRes.data || []) as AttendanceRecord[]);
      setSchedules(((sRes.data || []) as ReviewSchedule[]).filter((s) => Boolean(s.scheduled_date)));
      setMeetings((mRes.data || []) as Meeting[]);
      setLoading(false);
    });
  }, [teamId]);

  if (loading) return <LoadingState message="Loading attendance records..." />;

  const myAttendance = attendance.filter((a) => a.student_id === student?.id);
  const activeReviewList = viewMode === 'mine' ? myAttendance : attendance;
  const reviewPresent = activeReviewList.filter((a) => a.status === 'present' || a.status === 'late').length;
  const reviewPct = activeReviewList.length > 0 ? Math.round((reviewPresent / activeReviewList.length) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Attendance</h1>
          <p className="text-body-md text-[#6B6370]">
            Switch between your Main 4 Review Attendance and Supervisor Monitoring Session Attendance.
          </p>
        </div>

        <div className="inline-flex rounded-full bg-[#F3EFF6] p-1 self-start">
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
            Monitoring Sessions ({meetings.length})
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
        <div className="flex flex-col gap-4">
          {meetings.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title="No Monitoring Sessions Scheduled"
              description="Supervisor project monitoring sessions and their separate attendance will appear here."
            />
          ) : (
            meetings.map((m) => {
              const myMonitoringStatus = student?.id ? m.attendance_records?.[student.id] : undefined;
              return (
                <div key={m.id} className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-headline text-title-md text-[#3B0764]">{m.title}</h2>
                    <div className="flex items-center gap-2">
                      {myMonitoringStatus && <StatusBadge status={myMonitoringStatus} label={`Attendance: ${myMonitoringStatus}`} />}
                      <StatusBadge status={m.status} />
                    </div>
                  </div>
                  <p className="text-body-md text-[#6B6370]">{m.notes || m.agenda || 'Project progress monitoring session'}</p>
                  <div className="flex flex-wrap items-center gap-4 text-label-md text-[#A16207] font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-[#681B91]" />
                      {format(new Date(m.meeting_date), 'dd MMM yyyy, hh:mm a')}
                    </span>
                    {m.location_or_link && (
                      <span className="inline-flex items-center gap-1.5 text-[#6B6370] font-normal">
                        {m.location_or_link.startsWith('http') ? <LinkIcon className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
                        {m.location_or_link}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

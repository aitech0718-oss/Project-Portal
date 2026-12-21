import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, UserCheck, Calendar, FileCheck, ClipboardList, ArrowRight } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { StatCard } from '@/components/ui/StatCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingState } from '@/components/ui/EmptyState';
import type { Team, ReviewSchedule, ReviewSubmission, AttendanceRecord } from '@/types/database';

export function SupervisorDashboard() {
  const { profile, faculty } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [teams, setTeams] = useState<Team[]>([]);
  const [studentCount, setStudentCount] = useState(0);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);

  const load = useCallback(async () => {
    if (!faculty) {
      setLoading(false);
      return;
    }
    const { data: allocs } = await supabase
      .from('supervisor_allocations')
      .select('team:teams(*)')
      .eq('faculty_id', faculty.id);

    const teamList = ((allocs || []) as unknown as Array<{ team: Team }>).map((a) => a.team).filter(Boolean);
    setTeams(teamList);
    const teamIds = teamList.map((t) => t.id);

    const [schRes, memRes, subRes, attRes] = await Promise.all([
      supabase.from('review_schedules').select('*').order('stage'),
      teamIds.length ? supabase.from('team_members').select('id', { count: 'exact', head: true }).in('team_id', teamIds) : Promise.resolve({ count: 0 }),
      teamIds.length ? supabase.from('review_submissions').select('*, team:teams(*)').in('team_id', teamIds).order('uploaded_at', { ascending: false }) : Promise.resolve({ data: [] }),
      teamIds.length ? supabase.from('attendance').select('*').in('team_id', teamIds) : Promise.resolve({ data: [] }),
    ]);

    const teamIdSet = new Set(teamIds);
    setSchedules(((schRes.data || []) as ReviewSchedule[]).filter((s) => Boolean(s.scheduled_date) && s.is_published !== false && Boolean(s.team_id) && teamIdSet.has(s.team_id!)));
    setStudentCount(memRes.count || 0);
    setSubmissions((subRes.data || []) as ReviewSubmission[]);
    setAttendance((attRes.data || []) as AttendanceRecord[]);
    setLoading(false);
  }, [faculty]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  useRealtimeRefresh(
    ['supervisor_allocations', 'teams', 'team_members', 'review_schedules', 'review_submissions', 'attendance'],
    load
  );

  if (loading) return <LoadingState message="Loading supervisor workspace..." />;

  const presentCount = attendance.filter((a) => a.status === 'present').length;
  const attendancePct = attendance.length ? Math.round((presentCount / attendance.length) * 100) : 0;
  const pendingSubs = submissions.filter((s) => s.status === 'submitted').length;

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 sm:p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-label-md text-light-primary uppercase">Supervisor Workspace</p>
          <h1 className="font-headline text-headline-md text-light-on-surface mt-0.5">
            Welcome, {profile?.full_name || 'Supervisor'}
          </h1>
          <p className="text-body-md text-light-on-surface-variant mt-1">
            {faculty?.designation} &bull; {faculty?.department}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/supervisor/attendance')}
            className="px-4 py-2 rounded border border-light-outline-variant text-label-md text-light-on-surface hover:bg-light-surface-container"
          >
            Mark Attendance
          </button>
          <button
            type="button"
            onClick={() => navigate('/supervisor/marks')}
            className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373]"
          >
            Enter Supervisor Marks
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard title="Assigned Teams" value={teams.length} icon={Users} tone="purple" onClick={() => navigate('/supervisor/my-teams')} />
        <StatCard title="Total Students" value={studentCount} icon={UserCheck} tone="neutral" />
        <StatCard title="Pending Submissions" value={pendingSubs} subtitle="Awaiting review" icon={FileCheck} tone="warning" onClick={() => navigate('/supervisor/submissions')} />
        <StatCard title="Attendance Rate" value={`${attendancePct}%`} subtitle={`${attendance.length} logs recorded`} icon={ClipboardList} tone="success" onClick={() => navigate('/supervisor/attendance')} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-md text-light-on-surface">Supervised Teams</h2>
            <button type="button" onClick={() => navigate('/supervisor/my-teams')} className="text-label-md text-light-primary hover:underline inline-flex items-center gap-1">
              View All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {teams.length === 0 ? (
            <p className="text-body-md text-light-on-surface-variant">No teams assigned yet.</p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {teams.slice(0, 5).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigate(`/supervisor/team-details/${t.id}`)}
                  className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary text-left flex items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-mono text-mono-sm text-light-primary font-bold">{t.team_code}</span>
                    <p className="text-label-lg text-light-on-surface">{t.team_name}</p>
                  </div>
                  <StatusBadge status={t.status} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2">
            <Calendar className="w-4 h-4 text-light-primary" />
            Upcoming Review Schedule
          </h2>
          {schedules.map((s) => (
            <div key={s.id} className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-2">
              <div>
                <p className="text-label-lg text-light-on-surface">Stage {s.stage}: {s.title}</p>
                <p className="text-body-md text-light-on-surface-variant">
                  {format(new Date(s.scheduled_date), 'dd MMM yyyy')} &bull; {s.venue || 'TBA'}
                </p>
              </div>
              <StatusBadge status={s.status} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

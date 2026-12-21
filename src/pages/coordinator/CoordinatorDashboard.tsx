import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GraduationCap,
  Users,
  FolderKanban,
  UserCheck,
  ClipboardCheck,
  AlertTriangle,
  FileCheck,
  Settings,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { supabase } from '@/lib/supabase';
import { useAssignedTeamIds } from '@/hooks/useAssignedTeamIds';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { StatCard } from '@/components/ui/StatCard';
import { LoadingState } from '@/components/ui/EmptyState';

export function CoordinatorDashboard() {
  const navigate = useNavigate();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const basePrefix = isCoordinatorScoped ? '/coordinator' : '/admin';
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    students: 0,
    teams: 0,
    projects: 0,
    supervisors: 0,
    reviewers: 0,
    allocatedTeams: 0,
    submissions: 0,
    marksSubmitted: 0,
  });
  const [stageChart, setStageChart] = useState<Array<{ stage: string; submissions: number; evaluations: number }>>([]);

  const load = useCallback(async () => {
    if (scopeLoading) return;
    const allow = (tid?: string | null) => !isCoordinatorScoped || (tid ? (assignedTeamIds || []).includes(tid) : false);
    const [stu, tm, prj, fac, rev, alloc, sub, mrk, memRes] = await Promise.all([
      supabase.from('students').select('id', { count: 'exact', head: true }),
      supabase.from('teams').select('id'),
      supabase.from('projects').select('id', { count: 'exact', head: true }),
      supabase.from('faculty').select('id', { count: 'exact', head: true }),
      supabase.from('reviewer_accounts').select('id', { count: 'exact', head: true }),
      supabase.from('project_allocations').select('team_id'),
      supabase.from('review_submissions').select('team_id, stage'),
      supabase.from('review_marks').select('team_id, stage, is_submitted'),
      isCoordinatorScoped ? supabase.from('team_members').select('team_id, student_id') : Promise.resolve({ data: [] }),
    ]);

    const teamRows = ((tm.data || []) as Array<{ id: string }>).filter((t) => allow(t.id));
    const allocRows = ((alloc.data || []) as Array<{ team_id: string }>).filter((a) => allow(a.team_id));
    const subRows = ((sub.data || []) as Array<{ team_id: string; stage: number }>).filter((s) => allow(s.team_id));
    const mrkRows = ((mrk.data || []) as Array<{ team_id: string; stage: number; is_submitted: boolean }>).filter((m) => allow(m.team_id));
    const memRows = ((memRes.data || []) as Array<{ team_id: string; student_id: string }>).filter((m) => allow(m.team_id));

    setStats({
      students: isCoordinatorScoped ? new Set(memRows.map((m) => m.student_id)).size : stu.count || 0,
      teams: teamRows.length,
      projects: isCoordinatorScoped ? allocRows.length : prj.count || 0,
      supervisors: fac.count || 0,
      reviewers: rev.count || 0,
      allocatedTeams: allocRows.length,
      submissions: subRows.length,
      marksSubmitted: mrkRows.filter((m) => m.is_submitted).length,
    });

    setStageChart(
      [0, 1, 2, 3].map((st) => ({
        stage: `Stage ${st}`,
        submissions: subRows.filter((s) => s.stage === st).length,
        evaluations: mrkRows.filter((m) => m.stage === st && m.is_submitted).length,
      }))
    );
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    if (scopeLoading) return;
    setLoading(true);
    load();
  }, [scopeLoading, load]);

  useRealtimeRefresh(
    ['teams', 'team_members', 'project_allocations', 'review_submissions', 'review_marks', 'coordinator_allocations'],
    load
  );

  if (scopeLoading || loading) return <LoadingState message="Loading analytics..." />;

  const teamsWithoutProjects = Math.max(0, stats.teams - stats.allocatedTeams);

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 sm:p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-label-md text-light-primary uppercase">
            {isCoordinatorScoped ? 'Coordinator Control Center (Assigned Teams)' : 'Admin Portal Control Center'}
          </p>
          <h1 className="font-headline text-headline-md text-light-on-surface mt-0.5">
            {isCoordinatorScoped ? 'Assigned Teams Academic Overview' : 'Complete Portal Administration Overview'}
          </h1>
          <p className="text-body-md text-light-on-surface-variant mt-1">
            {isCoordinatorScoped
              ? 'Monitor your assigned teams, review schedules, upload verification, attendance, and marks.'
              : 'Manage portal settings, coordinator accounts, panel allocations, schedules, and overall marks finalization.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate(`${basePrefix}/${isCoordinatorScoped ? 'teams' : 'coordinators'}`)}
            className="px-3.5 py-2 rounded border border-light-primary text-light-primary text-label-md hover:bg-light-primary-container inline-flex items-center gap-1.5"
          >
            <UserCheck className="w-4 h-4" /> {isCoordinatorScoped ? 'Assigned Teams' : 'Coordinators'}
          </button>
          {!isCoordinatorScoped && (
            <>
              <button
                type="button"
                onClick={() => navigate('/admin/portal-settings')}
                className="px-3.5 py-2 rounded border border-light-outline-variant text-label-md text-light-on-surface hover:bg-light-surface-container inline-flex items-center gap-1.5"
              >
                <Settings className="w-4 h-4" /> Portal Settings
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin/bulk-import')}
                className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373]"
              >
                Bulk Import CSV
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard title={isCoordinatorScoped ? 'Assigned Students' : 'Total Students'} value={stats.students} icon={GraduationCap} tone="purple" onClick={() => navigate(`${basePrefix}/students`)} />
        <StatCard title={isCoordinatorScoped ? 'Assigned Teams' : 'Total Teams'} value={stats.teams} subtitle={`${stats.allocatedTeams} with projects`} icon={Users} tone="neutral" onClick={() => navigate(`${basePrefix}/teams`)} />
        <StatCard title={isCoordinatorScoped ? 'Assigned Projects' : 'Total Projects'} value={stats.projects} icon={FolderKanban} tone="purple" onClick={() => navigate(`${basePrefix}/projects`)} />
        <StatCard title="Teams Without Projects" value={teamsWithoutProjects} icon={AlertTriangle} tone={teamsWithoutProjects > 0 ? 'warning' : 'success'} onClick={() => navigate(`${basePrefix}/teams-without-projects`)} />
        <StatCard title="Attendance Monitor" value="View" subtitle="Reviews & Monitoring" icon={UserCheck} tone="neutral" onClick={() => navigate(`${basePrefix}/attendance`)} />
        <StatCard title="Reviewers" value={stats.reviewers} icon={ClipboardCheck} tone="purple" onClick={() => navigate(isCoordinatorScoped ? '/coordinator/teams' : '/admin/reviewer-allocation')} />
        <StatCard title="PDF Submissions" value={stats.submissions} icon={FileCheck} tone="success" onClick={() => navigate(`${basePrefix}/submissions`)} />
        <StatCard title="Marks Submitted" value={stats.marksSubmitted} icon={ClipboardCheck} tone="success" onClick={() => navigate(`${basePrefix}/marks-audit`)} />
      </div>

      <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 sm:p-6 shadow-card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-headline text-title-md text-[#3B0764]">Review Stage Submissions vs Evaluations</h2>
            <p className="text-body-md text-[#6B6370]">Live comparison of uploaded review PDFs and submitted marks across stages 0–3.</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Submissions</span>
            <span className="px-3 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">Evaluations</span>
          </div>
        </div>
        <div className="h-72 w-full bg-[#F9F6FB] rounded-xl p-3 border border-light-outline-variant/60">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stageChart} barGap={6}>
              <defs>
                <linearGradient id="gradPurple" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#681B91" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#9333EA" stopOpacity={0.75} />
                </linearGradient>
                <linearGradient id="gradGreen" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#15803D" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#22C55E" stopOpacity={0.75} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5DCEB" vertical={false} />
              <XAxis dataKey="stage" tick={{ fontSize: 12, fill: '#3B0764', fontWeight: 700 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#6B6370' }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: '#EFE2FA', opacity: 0.35 }}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#D0C2D2',
                  borderRadius: '12px',
                  boxShadow: '0 10px 25px -5px rgba(104, 27, 145, 0.12)',
                  fontSize: '13px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
              <Bar dataKey="submissions" name="PDF Submissions" fill="url(#gradPurple)" radius={[6, 6, 0, 0]} maxBarSize={36} />
              <Bar dataKey="evaluations" name="Marks Submitted" fill="url(#gradGreen)" radius={[6, 6, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

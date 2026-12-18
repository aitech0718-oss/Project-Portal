import React, { useEffect, useState } from 'react';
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
import { StatCard } from '@/components/ui/StatCard';
import { LoadingState } from '@/components/ui/EmptyState';

export function CoordinatorDashboard() {
  const navigate = useNavigate();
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

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const [stu, tm, prj, fac, rev, alloc, sub, mrk] = await Promise.all([
        supabase.from('students').select('id', { count: 'exact', head: true }),
        supabase.from('teams').select('id', { count: 'exact', head: true }),
        supabase.from('projects').select('id', { count: 'exact', head: true }),
        supabase.from('faculty').select('id', { count: 'exact', head: true }),
        supabase.from('reviewer_accounts').select('id', { count: 'exact', head: true }),
        supabase.from('project_allocations').select('id', { count: 'exact', head: true }),
        supabase.from('review_submissions').select('stage'),
        supabase.from('review_marks').select('stage, is_submitted'),
      ]);

      const subRows = (sub.data || []) as Array<{ stage: number }>;
      const mrkRows = (mrk.data || []) as Array<{ stage: number; is_submitted: boolean }>;

      setStats({
        students: stu.count || 0,
        teams: tm.count || 0,
        projects: prj.count || 0,
        supervisors: fac.count || 0,
        reviewers: rev.count || 0,
        allocatedTeams: alloc.count || 0,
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
    };
    load();
  }, []);

  if (loading) return <LoadingState message="Loading coordinator analytics..." />;

  const teamsWithoutProjects = Math.max(0, stats.teams - stats.allocatedTeams);

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 sm:p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-label-md text-light-primary uppercase">Coordinator Control Center</p>
          <h1 className="font-headline text-headline-md text-light-on-surface mt-0.5">Academic Project Allotment Overview</h1>
          <p className="text-body-md text-light-on-surface-variant mt-1">
            Monitor team allocations, supervisor &amp; reviewer assignments, and review progression.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/coordinator/faculty')}
            className="px-3.5 py-2 rounded border border-light-primary text-light-primary text-label-md hover:bg-light-primary-container inline-flex items-center gap-1.5"
          >
            <UserCheck className="w-4 h-4" /> Faculty Management
          </button>
          <button
            type="button"
            onClick={() => navigate('/coordinator/portal-settings')}
            className="px-3.5 py-2 rounded border border-light-outline-variant text-label-md text-light-on-surface hover:bg-light-surface-container inline-flex items-center gap-1.5"
          >
            <Settings className="w-4 h-4" /> Portal Settings
          </button>
          <button
            type="button"
            onClick={() => navigate('/coordinator/bulk-import')}
            className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373]"
          >
            Bulk Import CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard title="Total Students" value={stats.students} icon={GraduationCap} tone="purple" onClick={() => navigate('/coordinator/students')} />
        <StatCard title="Total Teams" value={stats.teams} subtitle={`${stats.allocatedTeams} with projects`} icon={Users} tone="neutral" onClick={() => navigate('/coordinator/teams')} />
        <StatCard title="Total Projects" value={stats.projects} icon={FolderKanban} tone="purple" onClick={() => navigate('/coordinator/projects')} />
        <StatCard title="Teams Without Projects" value={teamsWithoutProjects} icon={AlertTriangle} tone={teamsWithoutProjects > 0 ? 'warning' : 'success'} onClick={() => navigate('/coordinator/teams-without-projects')} />
        <StatCard title="Faculty & Roles" value={stats.supervisors} subtitle="Assign roles & teams" icon={UserCheck} tone="neutral" onClick={() => navigate('/coordinator/faculty')} />
        <StatCard title="Reviewers" value={stats.reviewers} icon={ClipboardCheck} tone="purple" onClick={() => navigate('/coordinator/reviewer-allocation')} />
        <StatCard title="PDF Submissions" value={stats.submissions} icon={FileCheck} tone="success" onClick={() => navigate('/coordinator/submissions')} />
        <StatCard title="Marks Submitted" value={stats.marksSubmitted} icon={ClipboardCheck} tone="success" onClick={() => navigate('/coordinator/marks-audit')} />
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

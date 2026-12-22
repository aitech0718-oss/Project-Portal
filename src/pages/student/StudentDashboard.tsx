import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FolderKanban,
  ClipboardCheck,
  UploadCloud,
  Bell,
  Users,
  Calendar,
  ArrowRight,
  Compass,
} from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { filterScopedNotifications } from '@/lib/notifications';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { matchesTeamCoordinatorSchedule } from '@/lib/schedules';
import { StatCard } from '@/components/ui/StatCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingState } from '@/components/ui/EmptyState';
import type {
  Team,
  ProjectAllocation,
  SupervisorAllocation,
  ReviewerAllocation,
  ReviewSchedule,
  ReviewSubmission,
  NotificationItem,
  Profile,
} from '@/types/database';

export function StudentDashboard() {
  const { profile, student, teamId } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState<Team | null>(null);
  const [allocation, setAllocation] = useState<ProjectAllocation | null>(null);
  const [supervisor, setSupervisor] = useState<SupervisorAllocation | null>(null);
  const [reviewers, setReviewers] = useState<ReviewerAllocation[]>([]);
  const [assignedCoordinator, setAssignedCoordinator] = useState<Profile | null>(null);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const load = useCallback(async () => {
    const [schedRes, notifRes] = await Promise.all([
      supabase.from('review_schedules').select('*').order('stage', { ascending: true }),
      supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(20),
    ]);
    setNotifications(
      filterScopedNotifications((notifRes.data || []) as NotificationItem[], {
        role: 'student',
        teamId,
      }).slice(0, 5)
    );

    if (teamId) {
      const [teamRes, allocRes, subRes, supRes, revRes, coordAllocRes] = await Promise.all([
        supabase.from('teams').select('*').eq('id', teamId).maybeSingle(),
        supabase
          .from('project_allocations')
          .select('*, project:projects(*)')
          .eq('team_id', teamId)
          .maybeSingle(),
        supabase.from('review_submissions').select('*').eq('team_id', teamId),
        supabase.from('supervisor_allocations').select('*, faculty:faculty(*, profile:profiles(*))').eq('team_id', teamId).maybeSingle(),
        supabase.from('reviewer_allocations').select('*, reviewer_profile:profiles!reviewer_allocations_reviewer_id_fkey(*)').eq('team_id', teamId),
        supabase.from('coordinator_allocations').select('coordinator:profiles(*)').eq('team_id', teamId).eq('status', 'active').maybeSingle(),
      ]);
      const tData = (teamRes.data as Team) || null;
      setTeam(tData);
      setAllocation((allocRes.data as ProjectAllocation) || null);
      setSubmissions((subRes.data || []) as ReviewSubmission[]);
      setSupervisor((supRes.data as SupervisorAllocation) || null);
      setReviewers((revRes.data || []) as ReviewerAllocation[]);
      let coordProf = ((coordAllocRes.data as unknown as { coordinator?: Profile | null } | null)?.coordinator) || null;
      if (!coordProf && tData?.verification_coordinator_id) {
        const { data: cp } = await supabase.from('profiles').select('*').eq('id', tData.verification_coordinator_id).maybeSingle();
        coordProf = (cp as Profile) || null;
      }
      setAssignedCoordinator(coordProf);
      const teamCoordId = tData?.verification_coordinator_id || coordProf?.id || null;
      setSchedules(
        ((schedRes.data || []) as ReviewSchedule[]).filter(
          (s) => Boolean(s.scheduled_date) && s.is_published !== false && matchesTeamCoordinatorSchedule(s, teamCoordId)
        )
      );
    } else {
      setSchedules([]);
    }
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  useRealtimeRefresh(
    ['teams', 'project_allocations', 'review_schedules', 'review_submissions', 'supervisor_allocations', 'reviewer_allocations', 'coordinator_allocations', 'notifications'],
    load
  );

  if (loading) return <LoadingState message="Loading your student workspace..." />;

  const completedStages = submissions.length;
  const upcomingReview = schedules.find((s) => s.status === 'scheduled' || s.status === 'ongoing');

  return (
    <div className="flex flex-col gap-6">
      {/* Header Banner */}
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 sm:p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-label-md text-light-primary uppercase">Student Workspace</p>
          <h1 className="font-headline text-headline-md text-light-on-surface mt-0.5">
            Welcome back, {profile?.full_name || 'Student'}
          </h1>
          <div className="flex flex-wrap items-center gap-3 mt-2 text-body-md text-light-on-surface-variant">
            <span className="font-mono text-mono-sm bg-light-surface-container px-2.5 py-0.5 rounded">
              {student?.register_number || 'No Reg No'}
            </span>
            {team && (
              <span className="font-mono text-mono-sm bg-light-primary-container text-light-on-primary-container px-2.5 py-0.5 rounded">
                {team.team_code} &bull; {team.team_name}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {!allocation ? (
            <button
              type="button"
              onClick={() => navigate('/student/available-projects')}
              className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-2"
            >
              <Compass className="w-4 h-4" />
              Browse Projects
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/student/upload-review')}
              className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-2"
            >
              <UploadCloud className="w-4 h-4" />
              Upload Review PDF
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Project Status"
          value={allocation ? 'Allotted' : 'Pending'}
          subtitle={allocation?.project?.project_code || 'Claim from Available Projects'}
          icon={FolderKanban}
          tone={allocation ? 'success' : 'warning'}
          onClick={() => navigate(allocation ? '/student/my-project' : '/student/available-projects')}
        />
        <StatCard
          title="Review Progress"
          value={`${completedStages} / 4`}
          subtitle="Stages submitted"
          icon={ClipboardCheck}
          tone="purple"
          onClick={() => navigate('/student/reviews')}
        />
        <StatCard
          title="Next Review"
          value={upcomingReview ? `Stage ${upcomingReview.stage}` : 'None'}
          subtitle={upcomingReview ? format(new Date(upcomingReview.scheduled_date), 'dd MMM yyyy') : 'Check schedule'}
          icon={Calendar}
          tone="neutral"
          onClick={() => navigate('/student/reviews')}
        />
        <StatCard
          title="Team Workspace"
          value={team?.team_code || 'Unassigned'}
          subtitle={team?.department || 'Contact coordinator'}
          icon={Users}
          tone="purple"
          onClick={() => navigate('/student/team-details')}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upcoming Reviews & Pending Submissions */}
        <div className="lg:col-span-7 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-md text-light-on-surface">Review Milestones &amp; Submissions</h2>
            <button
              type="button"
              onClick={() => navigate('/student/reviews')}
              className="text-label-md text-light-primary hover:underline inline-flex items-center gap-1"
            >
              All Reviews <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-col gap-3">
            {schedules.map((sch) => {
              const sub = submissions.find((s) => s.stage === sch.stage);
              return (
                <div
                  key={sch.id}
                  className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-mono-sm text-light-primary font-bold">Stage {sch.stage}</span>
                      <StatusBadge status={sub ? sub.status : 'pending'} label={sub ? sub.status : 'Not Uploaded'} />
                    </div>
                    <p className="text-label-lg text-light-on-surface mt-1 truncate">{sch.title}</p>
                    <p className="text-body-md text-light-on-surface-variant">
                      {format(new Date(sch.scheduled_date), 'dd MMM yyyy')} &bull; {sch.venue || 'TBA'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/student/upload-review')}
                    className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-label-md text-light-primary hover:bg-light-surface-container shrink-0"
                  >
                    {sub ? 'View / Replace' : 'Upload PDF'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent Notifications & Assigned Faculty */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-title-md text-light-on-surface">Assigned Faculty</h2>
              <button
                type="button"
                onClick={() => navigate('/student/team-details')}
                className="text-label-md text-light-primary hover:underline"
              >
                Team Details
              </button>
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="p-3 rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-label-sm text-[#6B6370]">Project Supervisor</p>
                  <p className="text-label-lg text-[#3B0764] truncate">
                    {supervisor?.faculty?.profile?.full_name || 'Not assigned yet'}
                  </p>
                </div>
                <StatusBadge status={supervisor?.faculty ? 'allocated' : 'pending'} label={supervisor?.faculty ? 'Supervisor' : 'Pending'} />
              </div>
              <div className="p-3 rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-label-sm text-[#6B6370]">Assigned Coordinator</p>
                  <p className="text-label-lg text-[#3B0764] truncate">
                    {assignedCoordinator?.full_name || 'Not assigned yet'}
                  </p>
                </div>
                <StatusBadge status={assignedCoordinator ? 'allocated' : 'pending'} label={assignedCoordinator ? 'Coordinator' : 'Pending'} />
              </div>
              {reviewers.length === 0 ? (
                <div className="p-3 rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-label-sm text-[#6B6370]">Assigned Reviewers</p>
                    <p className="text-body-md text-light-on-surface-variant">Not assigned yet</p>
                  </div>
                  <StatusBadge status="pending" label="Pending" />
                </div>
              ) : (
                reviewers.map((rev) => (
                  <div key={rev.id} className="p-3 rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-label-sm text-[#6B6370] capitalize">{rev.reviewer_type} Reviewer</p>
                      <p className="text-label-lg text-[#3B0764] truncate">
                        {rev.reviewer_profile?.full_name || 'Assigned Reviewer'}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-semibold capitalize shrink-0">
                      {rev.reviewer_type}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2">
                <Bell className="w-4 h-4 text-light-primary" />
                Recent Notifications
              </h2>
              <button
                type="button"
                onClick={() => navigate('/student/notifications')}
                className="text-label-md text-light-primary hover:underline"
              >
                View All
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="text-body-md text-light-on-surface-variant">No recent notifications.</p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {notifications.map((n) => (
                  <div key={n.id} className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant/60">
                    <p className="text-label-md text-light-on-surface">{n.title}</p>
                    <p className="text-body-md text-light-on-surface-variant line-clamp-2 mt-0.5">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
            <h2 className="font-headline text-title-md text-light-on-surface">Quick Actions</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => navigate('/student/sdg-submission')}
                className="p-3 rounded border border-light-outline-variant hover:border-light-primary text-left bg-light-surface-container-low"
              >
                <p className="text-label-md text-light-on-surface">SDG Submission</p>
                <p className="text-label-sm text-light-on-surface-variant mt-0.5">Submit SDG mapping</p>
              </button>
              <button
                type="button"
                onClick={() => navigate('/student/publications')}
                className="p-3 rounded border border-light-outline-variant hover:border-light-primary text-left bg-light-surface-container-low"
              >
                <p className="text-label-md text-light-on-surface">Publications</p>
                <p className="text-label-sm text-light-on-surface-variant mt-0.5">Add paper &amp; proof</p>
              </button>
              <button
                type="button"
                onClick={() => navigate('/student/templates')}
                className="p-3 rounded border border-light-outline-variant hover:border-light-primary text-left bg-light-surface-container-low"
              >
                <p className="text-label-md text-light-on-surface">Templates</p>
                <p className="text-label-sm text-light-on-surface-variant mt-0.5">Download formats</p>
              </button>
              <button
                type="button"
                onClick={() => navigate('/student/discussion')}
                className="p-3 rounded border border-light-outline-variant hover:border-light-primary text-left bg-light-surface-container-low"
              >
                <p className="text-label-md text-light-on-surface">Team Discussion</p>
                <p className="text-label-sm text-light-on-surface-variant mt-0.5">Message team</p>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

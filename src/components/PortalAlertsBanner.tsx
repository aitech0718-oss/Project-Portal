import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  AlertCircle,
  BellRing,
  ArrowRight,
  X,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { format, differenceInHours, differenceInCalendarDays } from 'date-fns';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useAssignedTeamIds } from '@/hooks/useAssignedTeamIds';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { fetchTeamCoordinatorMap, getScheduleCoordinatorId, matchesTeamCoordinatorSchedule } from '@/lib/schedules';
import { Modal } from '@/components/ui/Modal';
import type {
  PortalRole,
  Team,
  ReviewSchedule,
  ReviewSubmission,
  ReviewMarks,
  AttendanceRecord,
  Meeting,
  AcademicSettings,
  SdgSubmission,
} from '@/types/database';

interface PortalAlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  badge: string;
  title: string;
  description: string;
  actionLabel: string;
  to: string;
}

export function PortalAlertsBanner({ role }: { role: PortalRole }) {
  const { user, student, faculty, teamId } = useAuth();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const navigate = useNavigate();

  const [alerts, setAlerts] = useState<PortalAlertItem[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const computeAlerts = useCallback(async () => {
    if (!isSupabaseConfigured || !user) return;
    if ((role === 'coordinator' || role === 'admin') && scopeLoading) return;

    const list: PortalAlertItem[] = [];
    const now = new Date();
    const todayStr = format(now, 'yyyy-MM-dd');

    try {
      if (role === 'student') {
        const [{ data: setRow }, { data: schRows }, tcMap] = await Promise.all([
          supabase.from('academic_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('review_schedules').select('*').order('stage'),
          teamId ? fetchTeamCoordinatorMap([teamId]) : Promise.resolve({} as Record<string, string>),
        ]);
        const settings = (setRow as AcademicSettings) || null;
        const teamCoordId = teamId ? tcMap[teamId] : null;
        const pubSchedules = ((schRows || []) as ReviewSchedule[]).filter(
          (s) => Boolean(s.scheduled_date) && s.is_published !== false && matchesTeamCoordinatorSchedule(s, teamCoordId)
        );

        if (!teamId) {
          list.push({
            id: 'stu-no-team',
            severity: 'critical',
            badge: 'No Team',
            title: 'You have not joined or created a team yet',
            description: 'Create a draft team or join an existing team with a join code to unlock project selection and reviews.',
            actionLabel: 'Team Formation',
            to: '/student/team-details',
          });
        } else {
          const [teamRes, allocRes, subRes, sdgRes, attRes, mtgRes] = await Promise.all([
            supabase.from('teams').select('*').eq('id', teamId).maybeSingle(),
            supabase.from('project_allocations').select('id').eq('team_id', teamId).maybeSingle(),
            supabase.from('review_submissions').select('*').eq('team_id', teamId),
            supabase.from('sdg_submissions').select('*').eq('team_id', teamId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
            student?.id
              ? supabase.from('attendance').select('*').eq('team_id', teamId).eq('student_id', student.id)
              : Promise.resolve({ data: [] }),
            supabase.from('meetings').select('*').eq('team_id', teamId),
          ]);

          const team = (teamRes.data as Team) || null;
          const hasProject = Boolean(allocRes.data);
          const subs = (subRes.data || []) as ReviewSubmission[];
          const sdg = (sdgRes.data as SdgSubmission) || null;

          if (team && !team.is_finalized) {
            list.push({
              id: 'stu-draft-team',
              severity: 'warning',
              badge: 'Roster Draft',
              title: 'Your team roster is not finalized yet',
              description: 'Finalize your team in Team Formation so you can claim a project and receive faculty allocations.',
              actionLabel: 'Finalize Team',
              to: '/student/team-details',
            });
          }

          if (team?.is_finalized && !hasProject) {
            list.push({
              id: 'stu-no-proj',
              severity: 'warning',
              badge: 'Project Pending',
              title: 'No project claimed for your team',
              description: 'Browse Available Projects and claim an open topic before the selection window closes.',
              actionLabel: 'Browse Projects',
              to: '/student/available-projects',
            });
          }

          if (settings?.team_formation_open && settings.team_formation_deadline && (!team || !team.is_finalized)) {
            const hrs = differenceInHours(new Date(settings.team_formation_deadline), now);
            if (hrs >= 0 && hrs <= 72) {
              list.push({
                id: 'stu-dl-team',
                severity: 'critical',
                badge: 'Deadline Soon',
                title: `Team Formation closes in ${hrs}h`,
                description: `Deadline: ${format(new Date(settings.team_formation_deadline), 'dd MMM yyyy, hh:mm a')}. Finalize your team before cutoff.`,
                actionLabel: 'Open Team',
                to: '/student/team-details',
              });
            }
          }
          if (settings?.project_selection_open && settings.project_selection_end && !hasProject) {
            const hrs = differenceInHours(new Date(settings.project_selection_end), now);
            if (hrs >= 0 && hrs <= 72) {
              list.push({
                id: 'stu-dl-proj',
                severity: 'critical',
                badge: 'Deadline Soon',
                title: `Project Selection closes in ${hrs}h`,
                description: `Deadline: ${format(new Date(settings.project_selection_end), 'dd MMM yyyy, hh:mm a')}. Claim your project now.`,
                actionLabel: 'Claim Project',
                to: '/student/available-projects',
              });
            }
          }
          if (settings?.submission_open && settings.submission_deadline && pubSchedules.some((s) => !subs.some((x) => x.stage === s.stage))) {
            const hrs = differenceInHours(new Date(settings.submission_deadline), now);
            if (hrs >= 0 && hrs <= 72) {
              list.push({
                id: 'stu-dl-sub',
                severity: 'critical',
                badge: 'Deadline Soon',
                title: `Review PDF submission deadline in ${hrs}h`,
                description: `Cutoff: ${format(new Date(settings.submission_deadline), 'dd MMM yyyy, hh:mm a')}. Complete pending uploads.`,
                actionLabel: 'Upload PDF',
                to: '/student/reviews',
              });
            }
          }

          subs
            .filter((s) => s.status === 'revision_requested')
            .forEach((s) => {
              list.push({
                id: `stu-rev-rej-${s.stage}`,
                severity: 'critical',
                badge: 'Rejected / Redo',
                title: `Stage ${s.stage} Review PDF rejected — re-upload required`,
                description: `"${s.file_name}" was rejected by your Coordinator. Upload a revised PDF for verification.`,
                actionLabel: 'Re-upload PDF',
                to: `/student/reviews?stage=${s.stage}`,
              });
            });

          pubSchedules.forEach((sch) => {
            if (!subs.some((s) => s.stage === sch.stage)) {
              const diffDays = differenceInCalendarDays(new Date(sch.scheduled_date), now);
              const dateText = format(new Date(sch.scheduled_date), 'dd MMM yyyy');
              const timing =
                diffDays === 0
                  ? `scheduled today (${dateText})`
                  : diffDays > 0
                  ? `in ${diffDays} day${diffDays === 1 ? '' : 's'} (${dateText})`
                  : `${Math.abs(diffDays)} day${Math.abs(diffDays) === 1 ? '' : 's'} overdue (${dateText})`;
              list.push({
                id: `stu-miss-sub-${sch.stage}`,
                severity: sch.scheduled_date <= todayStr ? 'critical' : 'warning',
                badge: `Stage ${sch.stage}`,
                title: `Stage ${sch.stage} Review PDF not uploaded`,
                description: `${sch.title} is ${timing} — upload your Review PDF.`,
                actionLabel: 'Upload Now',
                to: `/student/reviews?stage=${sch.stage}`,
              });
            }
          });

          if (!sdg || sdg.status === 'needs_revision') {
            list.push({
              id: 'stu-sdg',
              severity: sdg?.status === 'needs_revision' ? 'critical' : 'info',
              badge: sdg ? 'SDG Revision' : 'SDG Pending',
              title: sdg ? 'SDG submission needs revision' : 'Submit your team SDG alignment',
              description: 'SDG submission is required alongside Review PDFs before faculty evaluation.',
              actionLabel: 'Open SDG',
              to: '/student/sdg-submission',
            });
          }

          if (student?.id) {
            const revAtt = (attRes.data || []) as AttendanceRecord[];
            const mtgAtt = ((mtgRes.data || []) as Meeting[])
              .map((m) => m.attendance_records?.[student.id])
              .filter(Boolean);
            const totalRecs = revAtt.length + mtgAtt.length;
            if (totalRecs > 0) {
              const pres =
                revAtt.filter((a) => a.status === 'present' || a.status === 'late').length +
                mtgAtt.filter((st) => st === 'present' || st === 'late').length;
              const pct = Math.round((pres / totalRecs) * 100);
              if (pct < 75) {
                list.push({
                  id: 'stu-low-att',
                  severity: 'critical',
                  badge: `${pct}% Attendance`,
                  title: 'Your attendance is below 75%',
                  description: `You have ${pres} of ${totalRecs} sessions present (${pct}%). Maintain at least 75% attendance.`,
                  actionLabel: 'View Attendance',
                  to: '/student/attendance?tab=review',
                });
              }
            }
          }
        }
      } else if (role === 'supervisor' && faculty?.id) {
        const [allocRes, schRes] = await Promise.all([
          supabase.from('supervisor_allocations').select('team:teams(*)').eq('faculty_id', faculty.id),
          supabase.from('review_schedules').select('*').order('stage'),
        ]);
        const teams = ((allocRes.data || []) as unknown as Array<{ team: Team | null }>)
          .map((a) => a.team)
          .filter((t): t is Team => Boolean(t));
        const teamIds = teams.map((t) => t.id);
        const tcMap = teamIds.length > 0 ? await fetchTeamCoordinatorMap(teamIds) : {};
        const coordIdSet = new Set(Object.values(tcMap));
        const pubSchedules = ((schRes.data || []) as ReviewSchedule[]).filter(
          (s) =>
            Boolean(s.scheduled_date) &&
            s.is_published !== false &&
            s.status !== 'cancelled' &&
            Array.from(coordIdSet).some((cid) => matchesTeamCoordinatorSchedule(s, cid))
        );
        const dueSchedules = pubSchedules.filter(
          (s) => s.scheduled_date <= todayStr || s.status === 'ongoing' || s.status === 'completed'
        );

        if (teamIds.length > 0) {
          const [projRes, subRes, mrkRes, attRes] = await Promise.all([
            supabase.from('project_allocations').select('team_id').in('team_id', teamIds),
            supabase.from('review_submissions').select('*').in('team_id', teamIds).order('updated_at', { ascending: false }),
            supabase.from('review_marks').select('*').in('team_id', teamIds).eq('evaluator_role', 'supervisor'),
            supabase.from('attendance').select('team_id, attendance_date').in('team_id', teamIds),
          ]);
          const projSet = new Set(((projRes.data || []) as Array<{ team_id: string }>).map((p) => p.team_id));
          const noProjCount = teams.filter((t) => !projSet.has(t.id)).length;
          if (noProjCount > 0) {
            list.push({
              id: 'sup-no-proj',
              severity: 'warning',
              badge: `${noProjCount} Team(s)`,
              title: `${noProjCount} supervised team(s) without a project`,
              description: 'Follow up with teams that have not claimed a project yet.',
              actionLabel: 'View Teams',
              to: '/supervisor/teams-without-projects',
            });
          }

          const subs = (subRes.data || []) as ReviewSubmission[];
          const marks = (mrkRes.data || []) as ReviewMarks[];
          const atts = (attRes.data || []) as Array<{ team_id: string; attendance_date: string }>;

          dueSchedules.forEach((sch) => {
            teams.forEach((t) => {
              if (!matchesTeamCoordinatorSchedule(sch, tcMap[t.id])) return;
              const stageSubs = subs.filter((s) => s.team_id === t.id && s.stage === sch.stage);
              const hasSub = stageSubs.length > 0;
              const isApproved = stageSubs.some((s) => s.status === 'approved');
              if (!atts.some((a) => a.team_id === t.id && a.attendance_date === sch.scheduled_date)) {
                list.push({
                  id: `sup-att-${t.id}-${sch.stage}`,
                  severity: 'critical',
                  badge: `Stage ${sch.stage} Attendance`,
                  title: `Mark attendance for ${t.team_code} (Stage ${sch.stage})`,
                  description: `${sch.title} (${format(new Date(sch.scheduled_date), 'dd MMM yyyy')}) attendance not taken yet.`,
                  actionLabel: 'Mark Attendance',
                  to: `/supervisor/attendance?teamId=${t.id}&date=${sch.scheduled_date}`,
                });
              }
              if (!hasSub) {
                list.push({
                  id: `sup-sub-${t.id}-${sch.stage}`,
                  severity: 'info',
                  badge: `Stage ${sch.stage} Upload`,
                  title: `${t.team_code} has not uploaded Stage ${sch.stage} PDF`,
                  description: 'Follow up with the team to submit their review PDF.',
                  actionLabel: 'Check Submissions',
                  to: '/supervisor/submissions',
                });
              } else if (
                isApproved &&
                !marks.some((m) => m.team_id === t.id && m.stage === sch.stage && m.is_submitted)
              ) {
                list.push({
                  id: `sup-mrk-${t.id}-${sch.stage}`,
                  severity: 'critical',
                  badge: `Stage ${sch.stage} Marks`,
                  title: `Enter Supervisor marks for ${t.team_code} (Stage ${sch.stage})`,
                  description: 'Coordinator verified the upload — Supervisor evaluation is pending.',
                  actionLabel: 'Enter Marks',
                  to: `/supervisor/marks?teamId=${t.id}&stage=${sch.stage}`,
                });
              }
            });
          });
        }
      } else if (role === 'reviewer') {
        const [allocRes, schRes] = await Promise.all([
          supabase.from('reviewer_allocations').select('team:teams(*), reviewer_type').eq('reviewer_id', user.id),
          supabase.from('review_schedules').select('*').order('stage'),
        ]);
        const allocs = ((allocRes.data || []) as unknown as Array<{ team: Team | null; reviewer_type: 'internal' | 'external' }>)
          .filter((a) => Boolean(a.team && a.team.is_finalized));
        const teamIds = Array.from(new Set(allocs.map((a) => a.team!.id)));
        const tcMap = teamIds.length > 0 ? await fetchTeamCoordinatorMap(teamIds) : {};
        const coordIdSet = new Set(Object.values(tcMap));
        const dueSchedules = ((schRes.data || []) as ReviewSchedule[]).filter(
          (s) =>
            Boolean(s.scheduled_date) &&
            s.is_published !== false &&
            s.status !== 'cancelled' &&
            Array.from(coordIdSet).some((cid) => matchesTeamCoordinatorSchedule(s, cid)) &&
            (s.scheduled_date <= todayStr || s.status === 'ongoing' || s.status === 'completed')
        );

        if (teamIds.length > 0 && dueSchedules.length > 0) {
          const [subRes, mrkRes, attRes] = await Promise.all([
            supabase.from('review_submissions').select('*').in('team_id', teamIds).order('updated_at', { ascending: false }),
            supabase.from('review_marks').select('*').in('team_id', teamIds),
            supabase.from('attendance').select('team_id, attendance_date').in('team_id', teamIds),
          ]);
          const subs = (subRes.data || []) as ReviewSubmission[];
          const marks = (mrkRes.data || []) as ReviewMarks[];
          const atts = (attRes.data || []) as Array<{ team_id: string; attendance_date: string }>;

          dueSchedules.forEach((sch) => {
            allocs.forEach(({ team, reviewer_type }) => {
              if (!team) return;
              if (!matchesTeamCoordinatorSchedule(sch, tcMap[team.id])) return;
              if (reviewer_type === 'external' && !sch.external_review_enabled) return;
              const roleKey = reviewer_type === 'internal' ? 'internal_reviewer' : 'external_reviewer';
              const stageSubs = subs.filter((s) => s.team_id === team.id && s.stage === sch.stage);
              const hasSub = stageSubs.length > 0;
              const isApproved = stageSubs.some((s) => s.status === 'approved');

              if (!atts.some((a) => a.team_id === team.id && a.attendance_date === sch.scheduled_date)) {
                list.push({
                  id: `rev-att-${team.id}-${sch.stage}`,
                  severity: 'warning',
                  badge: `Stage ${sch.stage} Attendance`,
                  title: `Mark attendance for ${team.team_code} (Stage ${sch.stage})`,
                  description: `${sch.title} (${format(new Date(sch.scheduled_date), 'dd MMM yyyy')}) attendance pending.`,
                  actionLabel: 'Mark Attendance',
                  to: `/reviewer/attendance?teamId=${team.id}&date=${sch.scheduled_date}`,
                });
              }

              if (!hasSub) {
                list.push({
                  id: `rev-sub-${team.id}-${sch.stage}`,
                  severity: 'info',
                  badge: `Stage ${sch.stage} Upload`,
                  title: `${team.team_code} upload missing for Stage ${sch.stage}`,
                  description: 'Team has not uploaded their review PDF yet.',
                  actionLabel: 'View Submissions',
                  to: '/reviewer/submissions',
                });
              } else if (
                isApproved &&
                !marks.some((m) => m.team_id === team.id && m.stage === sch.stage && m.evaluator_role === roleKey && m.is_submitted)
              ) {
                list.push({
                  id: `rev-mrk-${team.id}-${sch.stage}`,
                  severity: 'critical',
                  badge: `Stage ${sch.stage} Marks`,
                  title: `Enter Reviewer marks for ${team.team_code} (Stage ${sch.stage})`,
                  description: 'Coordinator verified upload — Reviewer evaluation is due.',
                  actionLabel: 'Enter Marks',
                  to: `/reviewer/evaluation?teamId=${team.id}&stage=${sch.stage}`,
                });
              }
            });
          });
        }
      } else if (role === 'coordinator' || role === 'admin') {
        const prefix = role === 'admin' ? '/admin' : '/coordinator';
        const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);

        const [tRes, schRes, subRes, mrkRes, supRes, revRes] = await Promise.all([
          supabase.from('teams').select('*'),
          supabase.from('review_schedules').select('*'),
          supabase.from('review_submissions').select('*'),
          supabase.from('review_marks').select('*'),
          supabase.from('supervisor_allocations').select('team_id'),
          supabase.from('reviewer_allocations').select('team_id, reviewer_type'),
        ]);

        const teams = ((tRes.data || []) as Team[]).filter((t) => allow(t.id));
        const schedules = ((schRes.data || []) as ReviewSchedule[]).filter((s) =>
          isCoordinatorScoped ? Boolean(user?.id && getScheduleCoordinatorId(s) === user.id) : true
        );
        const subs = ((subRes.data || []) as ReviewSubmission[]).filter((s) => allow(s.team_id));
        const marks = ((mrkRes.data || []) as ReviewMarks[]).filter((m) => allow(m.team_id));
        const supSet = new Set(((supRes.data || []) as Array<{ team_id: string }>).map((s) => s.team_id));
        const intSet = new Set(
          ((revRes.data || []) as Array<{ team_id: string; reviewer_type: string }>)
            .filter((r) => r.reviewer_type === 'internal')
            .map((r) => r.team_id)
        );

        const describeDateDiff = (dateStr: string) => {
          const diffDays = differenceInCalendarDays(new Date(dateStr), now);
          const formatted = format(new Date(dateStr), 'dd MMM yyyy');
          if (diffDays === 0) return `today (${formatted})`;
          if (diffDays > 0) return `in ${diffDays} day${diffDays === 1 ? '' : 's'} (${formatted})`;
          return `${Math.abs(diffDays)} day${Math.abs(diffDays) === 1 ? '' : 's'} overdue (${formatted})`;
        };

        // 1. Unscheduled stages (0-3)
        const scheduledStages = new Set(schedules.map((s) => s.stage));
        const unscheduledStages = ([0, 1, 2, 3] as const).filter((st) => !scheduledStages.has(st));
        if (unscheduledStages.length > 0) {
          list.push({
            id: 'adm-unscheduled',
            severity: 'warning',
            badge: 'Schedule Missing',
            title: `${unscheduledStages.length} review stage(s) not scheduled`,
            description: `Stage(s) ${unscheduledStages.join(', ')} have no scheduled dates yet.`,
            actionLabel: 'Schedule Reviews',
            to: `${prefix}/review-scheduling`,
          });
        }

        // 2. Unpublished draft schedules ONLY if scheduled date reached or <= 3 days away (exact day difference)
        const urgentDrafts = schedules.filter((s) => {
          if (s.is_published !== false || !s.scheduled_date) return false;
          const diffDays = differenceInCalendarDays(new Date(s.scheduled_date), now);
          return diffDays <= 3;
        });
        if (urgentDrafts.length > 0) {
          const summaryParts = urgentDrafts.map((d) => `Stage ${d.stage} ${describeDateDiff(d.scheduled_date)}`);
          list.push({
            id: 'adm-draft-sch',
            severity: 'critical',
            badge: `${urgentDrafts.length} Draft Due`,
            title: `${urgentDrafts.length} unpublished review schedule(s): ${summaryParts.join(', ')}`,
            description: `Publish draft schedule(s) for ${summaryParts.join('; ')} so students and evaluators can proceed.`,
            actionLabel: 'Publish Schedules',
            to: `${prefix}/review-scheduling`,
          });
        }

        // 3. Pending upload verifications
        const pendingVerifications = subs.filter((s) => s.status === 'submitted');
        if (pendingVerifications.length > 0) {
          const firstStage = pendingVerifications[0].stage;
          list.push({
            id: 'adm-pending-ver',
            severity: 'critical',
            badge: 'Verify Uploads',
            title: `${pendingVerifications.length} Main Review PDF(s) awaiting verification`,
            description: 'Verify Main Review uploads so Supervisor & Reviewer can evaluate.',
            actionLabel: 'Verify Now',
            to: `${prefix}/submissions?stage=${firstStage}`,
          });
        }

        // 4. Marks not finalized ONLY after 15 days from scheduled review date (exact days elapsed)
        const pubOver15Days = schedules.filter((s) => {
          if (s.is_published === false || s.status === 'cancelled' || !s.scheduled_date) return false;
          const daysElapsed = differenceInCalendarDays(now, new Date(s.scheduled_date));
          return daysElapsed >= 15;
        });
        const unfinalizedSchedules = pubOver15Days.filter((s) => {
          const stMarks = marks.filter((m) => m.stage === s.stage);
          return stMarks.length > 0 && stMarks.some((m) => !m.is_finalized);
        });
        const unfinalizedStages = Array.from(new Set(unfinalizedSchedules.map((s) => s.stage)));
        if (unfinalizedStages.length > 0) {
          const maxDaysElapsed = Math.max(
            ...unfinalizedSchedules.map((s) => differenceInCalendarDays(now, new Date(s.scheduled_date)))
          );
          const stageDetails = unfinalizedStages.map((st) => {
            const sch = unfinalizedSchedules.find((s) => s.stage === st)!;
            const d = differenceInCalendarDays(now, new Date(sch.scheduled_date));
            return `Stage ${st} (${d} days since ${format(new Date(sch.scheduled_date), 'dd MMM yyyy')})`;
          });
          list.push({
            id: 'adm-unfinalized',
            severity: 'warning',
            badge: `${maxDaysElapsed} Days Elapsed`,
            title: `Stage ${unfinalizedStages.join(', ')} marks pending finalization`,
            description: `${stageDetails.join('; ')} — finalize audited marks.`,
            actionLabel: 'Marks Audit',
            to: `${prefix}/marks-audit?stage=${unfinalizedStages[0]}`,
          });
        }

        // 5. Missing panel allocations
        const missingPanelTeams = teams.filter(
          (t) => t.is_finalized && (!supSet.has(t.id) || !intSet.has(t.id) || !t.verification_coordinator_id)
        );
        if (missingPanelTeams.length > 0) {
          list.push({
            id: 'adm-miss-panel',
            severity: 'critical',
            badge: 'Panel Incomplete',
            title: `${missingPanelTeams.length} finalized team(s) missing panel allocation`,
            description: 'Ensure Supervisor, Internal Reviewer, and Verification Coordinator are assigned.',
            actionLabel: role === 'admin' ? 'Allocate Panel' : 'View Teams',
            to: role === 'admin' ? '/admin/reviewer-allocation' : '/coordinator/teams',
          });
        }

        // 6. Teams missing due review upload
        const pubDue = schedules.filter((s) => s.is_published !== false && s.status !== 'cancelled' && s.scheduled_date <= todayStr);
        if (pubDue.length > 0 && teams.length > 0) {
          const incompleteTeams = teams.filter((t) =>
            pubDue.some((sch) => !subs.some((s) => s.team_id === t.id && s.stage === sch.stage))
          );
          if (incompleteTeams.length > 0) {
            list.push({
              id: 'adm-team-incomplete',
              severity: 'warning',
              badge: `${incompleteTeams.length} Team(s)`,
              title: `${incompleteTeams.length} team(s) missed a due review upload`,
              description: 'Check Student Marks & Submissions to follow up on incomplete reviews.',
              actionLabel: 'View Marks',
              to: `${prefix}/student-marks?stage=${pubDue[0].stage}`,
            });
          }
        }
      }
    } catch {
      // Non-blocking alert computation
    }

    const order: Record<'critical' | 'warning' | 'info', number> = { critical: 0, warning: 1, info: 2 };
    list.sort((a, b) => order[a.severity] - order[b.severity]);
    setAlerts(list);
    setActiveIdx((prev) => (list.length === 0 ? 0 : Math.min(prev, list.length - 1)));
  }, [role, user, student?.id, faculty?.id, teamId, scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    setDismissed(false);
    computeAlerts();
  }, [computeAlerts]);

  useRealtimeRefresh(
    [
      'teams',
      'team_members',
      'project_allocations',
      'review_schedules',
      'review_submissions',
      'review_marks',
      'attendance',
      'sdg_submissions',
      'publications',
      'supervisor_allocations',
      'reviewer_allocations',
      'coordinator_allocations',
    ],
    computeAlerts
  );

  // Auto-swipe carousel every 5s when multiple alerts exist
  useEffect(() => {
    if (alerts.length <= 1 || paused || modalOpen || dismissed) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % alerts.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [alerts.length, paused, modalOpen, dismissed]);

  if (dismissed || alerts.length === 0) return null;

  const safeIdx = activeIdx % alerts.length;
  const current = alerts[safeIdx];

  const bannerColors =
    current.severity === 'critical'
      ? 'bg-[#FEF2F2] border-[#FECACA]'
      : current.severity === 'warning'
      ? 'bg-[#FFFBEB] border-[#FDE68A]'
      : 'bg-[#FAF5FF] border-[#E9D5FF]';

  const badgeColors =
    current.severity === 'critical'
      ? 'bg-[#DC2626] text-white'
      : current.severity === 'warning'
      ? 'bg-[#D97706] text-white'
      : 'bg-[#681B91] text-white';

  return (
    <>
      <div
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        className={`mb-4 rounded-2xl border px-4 py-3 shadow-xs flex flex-col gap-2.5 transition-colors ${bannerColors}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${badgeColors}`}>
              {current.severity === 'critical' ? <AlertTriangle className="w-4 h-4" /> : <BellRing className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${badgeColors}`}>
                  {current.badge}
                </span>
                <p className="text-label-lg text-[#3B0764] font-bold truncate">{current.title}</p>
                {alerts.length > 1 && (
                  <span className="px-2 py-0.5 rounded-full bg-white/80 border border-[#E5E0EB] text-[11px] font-mono font-bold text-[#5B1682]">
                    {safeIdx + 1} / {alerts.length}
                  </span>
                )}
              </div>
              <p className="text-body-sm text-[#6B6370] mt-0.5 truncate">{current.description}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
            {alerts.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous alert"
                  onClick={() => setActiveIdx((prev) => (prev - 1 + alerts.length) % alerts.length)}
                  className="p-1.5 rounded-full bg-white/80 border border-[#E5E0EB] text-[#3B0764] hover:border-[#681B91]"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Next alert"
                  onClick={() => setActiveIdx((prev) => (prev + 1) % alerts.length)}
                  className="p-1.5 rounded-full bg-white/80 border border-[#E5E0EB] text-[#3B0764] hover:border-[#681B91]"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => navigate(current.to)}
              className="px-3.5 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1"
            >
              {current.actionLabel} <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {alerts.length > 1 && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="px-3 py-1.5 rounded-full bg-white border border-[#D9D2E3] text-[#3B0764] text-label-sm font-bold hover:border-[#681B91]"
              >
                All ({alerts.length})
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss alerts"
              onClick={() => setDismissed(true)}
              className="p-1.5 rounded-full text-[#6B6370] hover:bg-white/70"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Carousel dot indicators */}
        {alerts.length > 1 && (
          <div className="flex items-center justify-center gap-1.5">
            {alerts.map((a, idx) => (
              <button
                key={a.id}
                type="button"
                aria-label={`Go to alert ${idx + 1}`}
                onClick={() => setActiveIdx(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === safeIdx ? 'w-5 bg-[#681B91]' : 'w-1.5 bg-[#D0C2D2] hover:bg-[#681B91]/50'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`Action Alerts (${alerts.length})`}
        subtitle="Pending tasks, deadlines, and compliance checks for your workspace."
        size="lg"
      >
        <div className="flex flex-col gap-3 max-h-[65vh] overflow-y-auto pr-1">
          {alerts.length === 0 ? (
            <div className="p-6 text-center text-[#15803D] inline-flex items-center justify-center gap-2">
              <CheckCircle2 className="w-5 h-5" /> All caught up!
            </div>
          ) : (
            alerts.map((a) => {
              const pill =
                a.severity === 'critical'
                  ? 'bg-[#FEE2E2] text-[#B91C1C]'
                  : a.severity === 'warning'
                  ? 'bg-[#FEF3C7] text-[#B45309]'
                  : 'bg-[#EFE2FA] text-[#5B1682]';
              return (
                <div
                  key={a.id}
                  className="p-4 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${pill}`}>
                        {a.badge}
                      </span>
                      <span className="inline-flex items-center gap-1 text-label-md font-bold text-[#3B0764]">
                        {a.severity === 'critical' && <AlertCircle className="w-3.5 h-3.5 text-[#DC2626]" />}
                        {a.title}
                      </span>
                    </div>
                    <p className="text-body-sm text-[#6B6370] mt-1">{a.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      navigate(a.to);
                    }}
                    className="px-4 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1 shrink-0 self-start sm:self-center"
                  >
                    {a.actionLabel} <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </Modal>
    </>
  );
}

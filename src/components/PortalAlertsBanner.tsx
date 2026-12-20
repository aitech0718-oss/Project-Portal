import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, AlertCircle, BellRing, ArrowRight, X, CheckCircle2 } from 'lucide-react';
import { format, differenceInHours } from 'date-fns';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useAssignedTeamIds } from '@/hooks/useAssignedTeamIds';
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
        const [{ data: setRow }, { data: schRows }] = await Promise.all([
          supabase.from('academic_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('review_schedules').select('*').order('stage'),
        ]);
        const settings = (setRow as AcademicSettings) || null;
        const pubSchedules = ((schRows || []) as ReviewSchedule[]).filter(
          (s) => Boolean(s.scheduled_date) && s.is_published !== false && (!s.team_id || !teamId || s.team_id === teamId)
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

          // Deadlines approaching (< 72h)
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

          // Rejected / revision_requested or missing PDFs
          subs
            .filter((s) => s.status === 'revision_requested')
            .forEach((s) => {
              list.push({
                id: `stu-rev-rej-${s.stage}`,
                severity: 'critical',
                badge: 'Revision Required',
                title: `Stage ${s.stage} Review PDF needs revision`,
                description: `"${s.file_name}" was returned for revision. Upload an updated PDF for verification.`,
                actionLabel: 'Replace PDF',
                to: '/student/reviews',
              });
            });

          pubSchedules.forEach((sch) => {
            if (!subs.some((s) => s.stage === sch.stage)) {
              list.push({
                id: `stu-miss-sub-${sch.stage}`,
                severity: sch.scheduled_date <= todayStr ? 'critical' : 'warning',
                badge: `Stage ${sch.stage}`,
                title: `Stage ${sch.stage} Review PDF not uploaded`,
                description: `${sch.title} (${format(new Date(sch.scheduled_date), 'dd MMM yyyy')}) requires your Review PDF.`,
                actionLabel: 'Upload Now',
                to: '/student/reviews',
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

          // Attendance < 75%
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
                  to: '/student/attendance',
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
        const pubSchedules = ((schRes.data || []) as ReviewSchedule[]).filter(
          (s) => Boolean(s.scheduled_date) && s.is_published !== false && s.status !== 'cancelled'
        );
        const dueSchedules = pubSchedules.filter((s) => s.scheduled_date <= todayStr || s.status === 'ongoing');

        if (teamIds.length > 0) {
          const [projRes, subRes, mrkRes, attRes] = await Promise.all([
            supabase.from('project_allocations').select('team_id').in('team_id', teamIds),
            supabase.from('review_submissions').select('*').in('team_id', teamIds),
            supabase.from('review_marks').select('*').in('team_id', teamIds).eq('evaluator_role', 'supervisor'),
            supabase.from('attendance').select('team_id, attendance_date').in('team_id', teamIds).eq('marked_by', user.id),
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

          let missingAttCount = 0;
          let missingMarksCount = 0;
          let missingSubCount = 0;

          dueSchedules.forEach((sch) => {
            teams.forEach((t) => {
              if (sch.team_id && sch.team_id !== t.id) return;
              if (!atts.some((a) => a.team_id === t.id && a.attendance_date === sch.scheduled_date)) missingAttCount++;
              if (!subs.some((s) => s.team_id === t.id && s.stage === sch.stage)) missingSubCount++;
              if (!marks.some((m) => m.team_id === t.id && m.stage === sch.stage && m.is_submitted)) missingMarksCount++;
            });
          });

          if (missingAttCount > 0) {
            list.push({
              id: 'sup-miss-att',
              severity: 'critical',
              badge: 'Attendance Pending',
              title: `${missingAttCount} review attendance record(s) not taken`,
              description: 'Mark Main Review attendance for your assigned teams on active/completed review dates.',
              actionLabel: 'Mark Attendance',
              to: '/supervisor/attendance',
            });
          }
          if (missingMarksCount > 0) {
            list.push({
              id: 'sup-miss-marks',
              severity: 'warning',
              badge: 'Marks Pending',
              title: `${missingMarksCount} Supervisor mark evaluation(s) pending`,
              description: 'Verify team submissions and enter Supervisor marks for active review stages.',
              actionLabel: 'Enter Marks',
              to: '/supervisor/marks',
            });
          }
          if (missingSubCount > 0) {
            list.push({
              id: 'sup-miss-subs',
              severity: 'info',
              badge: 'Uploads Missing',
              title: `${missingSubCount} team review PDF upload(s) missing`,
              description: 'Some supervised teams have not uploaded their PDFs for scheduled reviews.',
              actionLabel: 'Check Submissions',
              to: '/supervisor/submissions',
            });
          }
        }
      } else if (role === 'reviewer') {
        const [allocRes, schRes] = await Promise.all([
          supabase.from('reviewer_allocations').select('team:teams(*), reviewer_type').eq('reviewer_id', user.id),
          supabase.from('review_schedules').select('*').order('stage'),
        ]);
        const allocs = ((allocRes.data || []) as unknown as Array<{ team: Team | null; reviewer_type: 'internal' | 'external' }>)
          .filter((a) => Boolean(a.team && a.team.is_finalized));
        const teamIds = Array.from(new Set(allocs.map((a) => a.team!.id)));
        const dueSchedules = ((schRes.data || []) as ReviewSchedule[]).filter(
          (s) => Boolean(s.scheduled_date) && s.is_published !== false && s.status !== 'cancelled' && (s.scheduled_date <= todayStr || s.status === 'ongoing')
        );

        if (teamIds.length > 0 && dueSchedules.length > 0) {
          const [subRes, mrkRes, attRes] = await Promise.all([
            supabase.from('review_submissions').select('*').in('team_id', teamIds),
            supabase.from('review_marks').select('*').in('team_id', teamIds).eq('evaluator_id', user.id),
            supabase.from('attendance').select('team_id, attendance_date').in('team_id', teamIds).eq('marked_by', user.id),
          ]);
          const subs = (subRes.data || []) as ReviewSubmission[];
          const marks = (mrkRes.data || []) as ReviewMarks[];
          const atts = (attRes.data || []) as Array<{ team_id: string; attendance_date: string }>;

          let missingMarks = 0;
          let missingAtt = 0;
          let missingSubs = 0;

          dueSchedules.forEach((sch) => {
            allocs.forEach(({ team, reviewer_type }) => {
              if (!team) return;
              if (sch.team_id && sch.team_id !== team.id) return;
              if (reviewer_type === 'external' && !sch.external_review_enabled) return;
              const roleKey = reviewer_type === 'internal' ? 'internal_reviewer' : 'external_reviewer';
              if (!marks.some((m) => m.team_id === team.id && m.stage === sch.stage && m.evaluator_role === roleKey && m.is_submitted)) {
                missingMarks++;
              }
              if (!atts.some((a) => a.team_id === team.id && a.attendance_date === sch.scheduled_date)) {
                missingAtt++;
              }
              if (!subs.some((s) => s.team_id === team.id && s.stage === sch.stage)) {
                missingSubs++;
              }
            });
          });

          if (missingMarks > 0) {
            list.push({
              id: 'rev-miss-marks',
              severity: 'critical',
              badge: 'Evaluation Due',
              title: `${missingMarks} team mark evaluation(s) pending`,
              description: 'Complete your Reviewer mark entry for allotted teams on active review stages.',
              actionLabel: 'Enter Marks',
              to: '/reviewer/evaluation',
            });
          }
          if (missingAtt > 0) {
            list.push({
              id: 'rev-miss-att',
              severity: 'warning',
              badge: 'Attendance Pending',
              title: `${missingAtt} reviewer attendance record(s) pending`,
              description: 'Mark attendance for your allotted teams on scheduled review dates.',
              actionLabel: 'Mark Attendance',
              to: '/reviewer/attendance',
            });
          }
          if (missingSubs > 0) {
            list.push({
              id: 'rev-miss-subs',
              severity: 'info',
              badge: 'Missing PDFs',
              title: `${missingSubs} allotted team upload(s) missing`,
              description: 'Some allotted teams have not submitted their review PDF yet.',
              actionLabel: 'View Submissions',
              to: '/reviewer/submissions',
            });
          }
        }
      } else if (role === 'coordinator' || role === 'admin') {
        const prefix = role === 'admin' ? '/admin' : '/coordinator';
        const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);

        const [tRes, schRes, subRes, mrkRes, supRes, revRes, mtgRes] = await Promise.all([
          supabase.from('teams').select('*'),
          supabase.from('review_schedules').select('*'),
          supabase.from('review_submissions').select('*'),
          supabase.from('review_marks').select('*'),
          supabase.from('supervisor_allocations').select('team_id'),
          supabase.from('reviewer_allocations').select('team_id, reviewer_type'),
          supabase.from('meetings').select('*'),
        ]);

        const teams = ((tRes.data || []) as Team[]).filter((t) => allow(t.id));
        const schedules = (schRes.data || []) as ReviewSchedule[];
        const subs = ((subRes.data || []) as ReviewSubmission[]).filter((s) => allow(s.team_id));
        const marks = ((mrkRes.data || []) as ReviewMarks[]).filter((m) => allow(m.team_id));
        const supSet = new Set(((supRes.data || []) as Array<{ team_id: string }>).map((s) => s.team_id));
        const intSet = new Set(
          ((revRes.data || []) as Array<{ team_id: string; reviewer_type: string }>)
            .filter((r) => r.reviewer_type === 'internal')
            .map((r) => r.team_id)
        );
        const meetings = ((mtgRes.data || []) as Meeting[]).filter((m) => allow(m.team_id));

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

        const draftSchedules = schedules.filter((s) => s.is_published === false);
        if (draftSchedules.length > 0) {
          list.push({
            id: 'adm-draft-sch',
            severity: 'warning',
            badge: `${draftSchedules.length} Draft`,
            title: `${draftSchedules.length} review schedule(s) not published`,
            description: 'Publish draft schedules when ready so students and evaluators can view them.',
            actionLabel: 'Review Schedules',
            to: `${prefix}/review-scheduling`,
          });
        }

        const pendingVerifications = subs.filter((s) => s.status === 'submitted');
        if (pendingVerifications.length > 0) {
          list.push({
            id: 'adm-pending-ver',
            severity: 'critical',
            badge: 'Verify Uploads',
            title: `${pendingVerifications.length} Main Review PDF(s) awaiting verification`,
            description: 'Assigned Coordinators must verify Main Review uploads before faculty can enter marks.',
            actionLabel: 'Verify Now',
            to: `${prefix}/submissions`,
          });
        }

        const pubDue = schedules.filter((s) => s.is_published !== false && s.status !== 'cancelled' && s.scheduled_date <= todayStr);
        const unfinalizedStages = Array.from(
          new Set(
            pubDue
              .filter((s) => {
                const stMarks = marks.filter((m) => m.stage === s.stage);
                return stMarks.length > 0 && stMarks.some((m) => !m.is_finalized);
              })
              .map((s) => s.stage)
          )
        );
        if (unfinalizedStages.length > 0) {
          list.push({
            id: 'adm-unfinalized',
            severity: 'info',
            badge: 'Marks Open',
            title: `Stage ${unfinalizedStages.join(', ')} marks not finalized`,
            description: 'Audit and finalize marks once all teams complete their evaluations.',
            actionLabel: 'Marks Audit',
            to: `${prefix}/marks-audit`,
          });
        }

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
              to: `${prefix}/student-marks`,
            });
          }
        }

        const missedProgressTeams = new Set<string>();
        meetings.forEach((m) => {
          const recs = Object.values(m.attendance_records || {});
          if (recs.filter((r) => r === 'absent').length >= 1 && recs.length > 0) {
            missedProgressTeams.add(m.team_id);
          }
        });
        if (missedProgressTeams.size > 0) {
          list.push({
            id: 'adm-missed-prog',
            severity: 'info',
            badge: 'Monitoring Alert',
            title: `${missedProgressTeams.size} team(s) had absences in Monitoring Sessions`,
            description: 'Review Monitoring Session attendance logs for follow-up.',
            actionLabel: 'Attendance',
            to: `${prefix}/attendance`,
          });
        }
      }
    } catch {
      // Non-blocking alert computation
    }

    setAlerts(list);
  }, [role, user, student?.id, faculty?.id, teamId, scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    setDismissed(false);
    computeAlerts();
  }, [computeAlerts]);

  if (dismissed || alerts.length === 0) return null;

  const topAlert = alerts[0];
  const criticalCount = alerts.filter((a) => a.severity === 'critical').length;

  const bannerColors =
    topAlert.severity === 'critical'
      ? 'bg-[#FEF2F2] border-[#FECACA]'
      : topAlert.severity === 'warning'
      ? 'bg-[#FFFBEB] border-[#FDE68A]'
      : 'bg-[#FAF5FF] border-[#E9D5FF]';

  const badgeColors =
    topAlert.severity === 'critical'
      ? 'bg-[#DC2626] text-white'
      : topAlert.severity === 'warning'
      ? 'bg-[#D97706] text-white'
      : 'bg-[#681B91] text-white';

  return (
    <>
      <div className={`mb-4 rounded-2xl border px-4 py-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${bannerColors}`}>
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${badgeColors}`}>
            {topAlert.severity === 'critical' ? <AlertTriangle className="w-4 h-4" /> : <BellRing className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${badgeColors}`}>
                {topAlert.badge}
              </span>
              <p className="text-label-lg text-[#3B0764] font-bold truncate">{topAlert.title}</p>
              {alerts.length > 1 && (
                <span className="px-2 py-0.5 rounded-full bg-white/80 border border-[#E5E0EB] text-[11px] font-bold text-[#5B1682]">
                  +{alerts.length - 1} more{criticalCount > 0 ? ` (${criticalCount} urgent)` : ''}
                </span>
              )}
            </div>
            <p className="text-body-sm text-[#6B6370] mt-0.5 truncate">{topAlert.description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={() => navigate(topAlert.to)}
            className="px-3.5 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1"
          >
            {topAlert.actionLabel} <ArrowRight className="w-3.5 h-3.5" />
          </button>
          {alerts.length > 1 && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="px-3.5 py-1.5 rounded-full bg-white border border-[#D9D2E3] text-[#3B0764] text-label-sm font-bold hover:border-[#681B91]"
            >
              View All ({alerts.length})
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

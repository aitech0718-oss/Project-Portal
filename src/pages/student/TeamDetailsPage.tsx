import React, { useEffect, useState, useCallback } from 'react';
import {
  Users,
  UserCheck,
  Mail,
  Plus,
  KeyRound,
  Copy,
  CheckCircle2,
  Trash2,
  LogOut,
  Lock,
  AlertCircle,
} from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ConfirmDialog } from '@/components/ui/Modal';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type {
  Team,
  TeamMemberWithStudent,
  SupervisorAllocation,
  ReviewerAllocation,
  AcademicSettings,
  TeamLeaveRequest,
  AttendanceRecord,
  ReviewSchedule,
} from '@/types/database';

export function TeamDetailsPage() {
  const { teamId, student, profile, refreshProfile } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AcademicSettings | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);
  const [supervisor, setSupervisor] = useState<SupervisorAllocation | null>(null);
  const [reviewers, setReviewers] = useState<ReviewerAllocation[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<TeamLeaveRequest[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [attendanceTab, setAttendanceTab] = useState<'mine' | 'team'>('mine');

  const [newTeamName, setNewTeamName] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmFinalizeOpen, setConfirmFinalizeOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: setRow } = await supabase
      .from('academic_settings')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    setSettings((setRow as AcademicSettings) || null);

    if (!teamId) {
      setTeam(null);
      setMembers([]);
      setSupervisor(null);
      setReviewers([]);
      setLeaveRequests([]);
      setAttendance([]);
      setSchedules([]);
      setLoading(false);
      return;
    }

    const [tRes, mRes, sRes, rRes, lRes, aRes, schRes] = await Promise.all([
      supabase.from('teams').select('*').eq('id', teamId).maybeSingle(),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))').eq('team_id', teamId),
      supabase.from('supervisor_allocations').select('*, faculty:faculty(*, profile:profiles(*))').eq('team_id', teamId).maybeSingle(),
      supabase.from('reviewer_allocations').select('*, reviewer_profile:profiles!reviewer_allocations_reviewer_id_fkey(*)').eq('team_id', teamId),
      supabase.from('team_leave_requests').select('*, student:students(*, profile:profiles(*))').eq('team_id', teamId).order('created_at', { ascending: false }),
      supabase.from('attendance').select('*, student:students(*, profile:profiles(*))').eq('team_id', teamId).order('attendance_date', { ascending: false }),
      supabase.from('review_schedules').select('*').order('scheduled_date', { ascending: false }),
    ]);

    setTeam((tRes.data as Team) || null);
    setMembers((mRes.data || []) as TeamMemberWithStudent[]);
    setSupervisor((sRes.data as SupervisorAllocation) || null);
    setReviewers((rRes.data || []) as ReviewerAllocation[]);
    setLeaveRequests((lRes.data || []) as TeamLeaveRequest[]);
    setAttendance((aRes.data || []) as AttendanceRecord[]);
    setSchedules(((schRes.data || []) as ReviewSchedule[]).filter((s) => Boolean(s.scheduled_date)));
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  const minSize = settings?.min_team_size ?? 2;
  const maxSize = settings?.max_team_size ?? 3;
  const deadlinePassed = Boolean(
    settings?.team_formation_deadline && new Date() > new Date(settings.team_formation_deadline)
  );
  const formationOpen = Boolean(settings?.portal_open && settings?.team_formation_open && !deadlinePassed);

  const myMember = members.find((m) => m.student_id === student?.id);
  const isLeader = Boolean(myMember?.is_leader);
  const myPendingLeave = leaveRequests.find((r) => r.student_id === student?.id && r.status === 'pending');

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !newTeamName.trim()) return;
    setBusy(true);
    try {
      const code = Math.random().toString(36).substring(2, 8).toUpperCase();
      const draftCode = `DRAFT-${code}`;
      const { data: createdTeam, error: tErr } = await supabase
        .from('teams')
        .insert({
          team_code: draftCode,
          team_name: newTeamName.trim(),
          department: student.department,
          section: student.section || 'A',
          join_code: code,
          created_by_student_id: student.id,
          is_finalized: false,
          status: 'active',
        })
        .select()
        .single();
      if (tErr) throw tErr;

      const { error: mErr } = await supabase.from('team_members').insert({
        team_id: (createdTeam as Team).id,
        student_id: student.id,
        reg_no: student.register_number,
        name: profile?.full_name || student.register_number,
        user_id: student.user_id,
        is_leader: true,
      });
      if (mErr) throw mErr;

      toast.success('Draft Team Created', `Share join code ${code} with your teammates.`);
      setNewTeamName('');
      await refreshProfile();
      load();
    } catch (err) {
      toast.error('Create Team Failed', err instanceof Error ? err.message : 'Unable to create team.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !joinCodeInput.trim()) return;
    setBusy(true);
    try {
      const code = joinCodeInput.trim().toUpperCase();
      const { data: targetTeam, error: tErr } = await supabase
        .from('teams')
        .select('*')
        .eq('join_code', code)
        .maybeSingle();
      if (tErr || !targetTeam) throw new Error('Invalid team join code.');
      if ((targetTeam as Team).is_finalized) throw new Error('This team has already been finalized.');

      const { count } = await supabase
        .from('team_members')
        .select('id', { count: 'exact', head: true })
        .eq('team_id', (targetTeam as Team).id);

      if ((count || 0) >= maxSize) {
        throw new Error(`This team has reached the maximum limit of ${maxSize} members.`);
      }

      const { error: mErr } = await supabase.from('team_members').insert({
        team_id: (targetTeam as Team).id,
        student_id: student.id,
        reg_no: student.register_number,
        name: profile?.full_name || student.register_number,
        user_id: student.user_id,
        is_leader: false,
      });
      if (mErr) throw mErr;

      toast.success('Joined Team', `You joined ${(targetTeam as Team).team_name}.`);
      setJoinCodeInput('');
      await refreshProfile();
      load();
    } catch (err) {
      toast.error('Join Failed', err instanceof Error ? err.message : 'Could not join team.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team || !student) return;
    setBusy(true);
    const { error } = await supabase.from('team_leave_requests').insert({
      team_id: team.id,
      student_id: student.id,
      reason: leaveReason.trim() || 'Requesting to leave draft team',
      status: 'pending',
    });
    setBusy(false);
    if (error) toast.error('Request Failed', error.message);
    else {
      toast.success('Leave Request Sent', 'Waiting for your Team Leader to approve.');
      setLeaveReason('');
      load();
    }
  };

  const handleLeaveDecision = async (req: TeamLeaveRequest, decision: 'approved' | 'rejected') => {
    if (!team) return;
    setBusy(true);
    try {
      const { error: uErr } = await supabase
        .from('team_leave_requests')
        .update({ status: decision, reviewed_by: student?.user_id })
        .eq('id', req.id);
      if (uErr) throw uErr;

      if (decision === 'approved') {
        const { error: dErr } = await supabase
          .from('team_members')
          .delete()
          .eq('team_id', team.id)
          .eq('student_id', req.student_id);
        if (dErr) throw dErr;
      }
      toast.success(decision === 'approved' ? 'Member Removed' : 'Leave Request Rejected');
      load();
    } catch (err) {
      toast.error('Action Failed', err instanceof Error ? err.message : 'Unable to process request.');
    } finally {
      setBusy(false);
    }
  };

  const handleFinalizeTeam = async () => {
    if (!team) return;
    if (members.length < minSize || members.length > maxSize) {
      toast.error('Invalid Team Size', `Team must have between ${minSize} and ${maxSize} members before final submission.`);
      setConfirmFinalizeOpen(false);
      return;
    }
    setBusy(true);
    const finalCode = `${team.department || 'IT'}-2026-${Math.floor(100 + Math.random() * 900)}`;
    const { error } = await supabase
      .from('teams')
      .update({
        team_code: finalCode,
        is_finalized: true,
        finalized_at: new Date().toISOString(),
      })
      .eq('id', team.id);
    setBusy(false);
    setConfirmFinalizeOpen(false);
    if (error) toast.error('Finalization Failed', error.message);
    else {
      toast.success('Team Finalized!', `Official Team ID assigned: ${finalCode}`);
      load();
    }
  };

  const handleDeleteDraftTeam = async () => {
    if (!team) return;
    setBusy(true);
    try {
      if (members.length > 1) {
        throw new Error('Cannot delete team while other students are still in the team.');
      }
      if (members.length === 1) {
        await supabase.from('team_members').delete().eq('team_id', team.id);
      }
      const { error } = await supabase.from('teams').delete().eq('id', team.id);
      if (error) throw error;
      toast.success('Draft Team Deleted');
      setConfirmDeleteOpen(false);
      await refreshProfile();
      load();
    } catch (err) {
      toast.error('Delete Blocked', err instanceof Error ? err.message : 'Unable to delete team.');
      setConfirmDeleteOpen(false);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState message="Loading team details..." />;

  if (!team) {
    return (
      <div className="flex flex-col gap-6">
        <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 sm:p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span
                className={`px-3 py-0.5 rounded-full text-label-sm font-bold uppercase ${
                  formationOpen ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                {formationOpen ? 'Formation Open' : 'Formation Closed'}
              </span>
              <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                Min {minSize} &bull; Max {maxSize} Members
              </span>
            </div>
            <h1 className="font-headline text-headline-md text-[#3B0764]">Team Formation &amp; Details</h1>
            <p className="text-body-md text-[#6B6370] mt-0.5">
              Create a new draft team or join an existing team using the 6-character invite code shared by your Team Leader.
            </p>
          </div>
          {settings?.team_formation_deadline && (
            <div className="px-4 py-2.5 rounded-xl bg-[#FEF9C3] border border-[#FDE047]/60 text-[#A16207] flex items-center gap-2 shrink-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <div className="text-label-sm">
                <span className="block uppercase font-bold">Formation Deadline</span>
                <span className="font-mono text-[#854D0E]">
                  {format(new Date(settings.team_formation_deadline), 'dd MMM yyyy, hh:mm a')}
                </span>
              </div>
            </div>
          )}
        </div>

        {!formationOpen ? (
          <EmptyState
            icon={Users}
            title="Team Formation Closed"
            description="Team creation and joining are currently closed by the Coordinator, or the deadline has passed."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <form onSubmit={handleCreateTeam} className="bg-white border border-[#E5E0EB] rounded-2xl p-6 shadow-card flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-[#EFE2FA] text-[#681B91] flex items-center justify-center shrink-0">
                      <Plus className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-headline text-title-md text-[#3B0764]">Create New Team</h2>
                      <p className="text-body-md text-[#6B6370]">Start a draft team and invite teammates</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#F3E8FF] text-[#681B91] text-label-sm font-bold shrink-0">
                    Team Leader
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-[#3B0764]">Team Name</label>
                  <input
                    type="text"
                    required
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    placeholder="e.g. Cloud Guard"
                    className="px-3.5 py-2.5 rounded-xl border border-[#D9D2E3] bg-white text-body-md text-[#3B0764] focus:outline-none focus:border-[#681B91]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-full bg-[#681B91] text-white text-label-lg hover:bg-[#521373] disabled:opacity-50 transition-colors"
              >
                {busy ? 'Creating...' : 'Create Team & Get Join Code'}
              </button>
            </form>

            <form onSubmit={handleJoinTeam} className="bg-white border border-[#E5E0EB] rounded-2xl p-6 shadow-card flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-[#F3EFF6] text-[#5B1682] flex items-center justify-center shrink-0">
                      <KeyRound className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-headline text-title-md text-[#3B0764]">Join Existing Team</h2>
                      <p className="text-body-md text-[#6B6370]">Use the 6-character code from your leader</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FEF9C3] text-[#A16207] text-label-sm font-bold shrink-0">
                    Invite Code
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-[#3B0764]">6-Character Join Code</label>
                  <input
                    type="text"
                    required
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="e.g. A7K9P2"
                    className="px-3.5 py-2.5 rounded-xl border border-[#D9D2E3] bg-white font-mono text-mono-sm text-[#5B1682] uppercase tracking-wider focus:outline-none focus:border-[#681B91]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-full border border-[#681B91] text-[#681B91] text-label-lg hover:bg-[#681B91] hover:text-white transition-colors disabled:opacity-50"
              >
                {busy ? 'Joining...' : 'Join Team'}
              </button>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 sm:p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-3 py-0.5 rounded-full">
              {team.team_code}
            </span>
            <StatusBadge status={team.is_finalized ? 'finalized' : 'pending'} label={team.is_finalized ? 'Final Team ID' : 'Draft Team'} />
            <span className="px-2.5 py-0.5 rounded-full bg-[#F3EFF6] text-[#6B6370] text-label-sm font-semibold">
              {members.length} / {maxSize} Members (Min {minSize})
            </span>
          </div>
          <h1 className="font-headline text-headline-md text-[#3B0764] mt-2">{team.team_name}</h1>
          <p className="text-body-md text-[#6B6370]">
            Department of {team.department}
          </p>
        </div>

        {!team.is_finalized && team.join_code && (
          <div className="flex flex-col items-start sm:items-end gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(team.join_code!);
                toast.success('Join Code Copied', team.join_code!);
              }}
              className="px-3.5 py-2 rounded-lg bg-light-surface-container border border-light-outline-variant font-mono text-mono-sm text-light-primary inline-flex items-center gap-2"
            >
              <span>Join Code: {team.join_code}</span>
              <Copy className="w-4 h-4" />
            </button>
            {isLeader && (
              <div className="flex flex-wrap gap-2">
                {members.length <= 1 && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="px-3 py-1.5 rounded-full border border-light-error text-light-error text-label-sm hover:bg-light-error-container inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Empty Draft
                  </button>
                )}
                <button
                  type="button"
                  disabled={members.length < minSize || members.length > maxSize}
                  onClick={() => setConfirmFinalizeOpen(true)}
                  className="px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] disabled:opacity-45 inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Final Submit Team
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 flex flex-col gap-5">
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card">
            <h2 className="font-headline text-title-md text-light-on-surface mb-4">Team Members ({members.length})</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {members.map((m) => (
                <div key={m.id} className="p-4 rounded-xl border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-label-lg text-light-on-surface">{m.student?.profile?.full_name}</p>
                    {m.is_leader && <StatusBadge status="active" label="Leader" />}
                  </div>
                  <p className="font-mono text-mono-sm text-light-primary">{m.student?.register_number}</p>
                  <p className="text-body-md text-light-on-surface-variant">
                    {m.student?.department} &bull; Year {m.student?.year} / Sem {m.student?.semester}
                  </p>
                  <p className="text-body-md text-light-on-surface-variant flex items-center gap-1.5 mt-1">
                    <Mail className="w-3.5 h-3.5" />
                    {m.student?.profile?.email}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Leader Leave Approvals OR Member Leave Request (Only before finalization) */}
          {!team.is_finalized && isLeader && leaveRequests.filter((r) => r.status === 'pending').length > 0 && (
            <div className="bg-light-surface border border-warning/40 rounded-xl p-5 shadow-card">
              <h2 className="font-headline text-title-md text-light-on-surface mb-3">Pending Leave Requests</h2>
              <div className="flex flex-col gap-2.5">
                {leaveRequests
                  .filter((r) => r.status === 'pending')
                  .map((req) => (
                    <div key={req.id} className="p-3.5 rounded-lg bg-warning-container/30 border border-warning/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-label-lg text-light-on-surface">
                          {req.student?.profile?.full_name} ({req.student?.register_number})
                        </p>
                        <p className="text-body-md text-light-on-surface-variant">{req.reason}</p>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleLeaveDecision(req, 'approved')}
                          className="px-3 py-1.5 rounded-full bg-success text-on-success text-label-sm"
                        >
                          Approve Leave
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleLeaveDecision(req, 'rejected')}
                          className="px-3 py-1.5 rounded-full border border-light-outline-variant text-label-sm"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {!team.is_finalized && !isLeader && (
            <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card">
              <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2">
                <LogOut className="w-4 h-4 text-light-error" />
                Leave Draft Team
              </h2>
              {myPendingLeave ? (
                <p className="text-body-md text-warning mt-2">
                  Your leave request is pending Team Leader approval.
                </p>
              ) : (
                <form onSubmit={handleRequestLeave} className="mt-3 flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={leaveReason}
                    onChange={(e) => setLeaveReason(e.target.value)}
                    placeholder="Reason for leaving (requires leader approval)"
                    className="flex-1 px-3.5 py-2 rounded-md border border-light-outline-variant text-body-md"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-full border border-light-error text-light-error text-label-md hover:bg-light-error-container shrink-0"
                  >
                    Request Leave
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Day-wise & Individual Scheduled Review Attendance */}
          {(() => {
            const myAttendance = attendance.filter((a) => a.student_id === student?.id);
            const activeList = attendanceTab === 'mine' ? myAttendance : attendance;
            const presentCount = activeList.filter((a) => a.status === 'present' || a.status === 'late').length;
            const pct = activeList.length > 0 ? Math.round((presentCount / activeList.length) * 100) : 0;

            return (
              <div className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="font-headline text-title-md text-[#3B0764]">Review Attendance (Scheduled Dates)</h2>
                    <p className="text-body-md text-[#6B6370]">
                      View your individual attendance or full team logs on scheduled review dates.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {activeList.length > 0 && (
                      <span className="px-3 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                        {pct}% Present
                      </span>
                    )}
                    <div className="inline-flex rounded-full bg-[#F3EFF6] p-1">
                      <button
                        type="button"
                        onClick={() => setAttendanceTab('mine')}
                        className={`px-3 py-1 rounded-full text-label-sm font-bold transition-colors ${
                          attendanceTab === 'mine' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
                        }`}
                      >
                        My Attendance
                      </button>
                      <button
                        type="button"
                        onClick={() => setAttendanceTab('team')}
                        className={`px-3 py-1 rounded-full text-label-sm font-bold transition-colors ${
                          attendanceTab === 'team' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
                        }`}
                      >
                        Team Logs
                      </button>
                    </div>
                  </div>
                </div>

                {activeList.length === 0 ? (
                  <p className="text-body-md text-[#6B6370]">
                    {attendanceTab === 'mine'
                      ? 'No individual review attendance recorded for your register number yet.'
                      : 'No team review attendance recorded yet.'}
                  </p>
                ) : attendanceTab === 'mine' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {myAttendance.map((a) => {
                      const matchedSch = schedules.find(
                        (s) => s.scheduled_date === a.attendance_date && (!s.team_id || s.team_id === team.id)
                      );
                      return (
                        <div
                          key={a.id}
                          className="p-3.5 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC] flex items-center justify-between gap-3"
                        >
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
                            <td className="py-2.5 pr-4 text-body-md text-[#3B0764]">
                              {a.student?.profile?.full_name || 'Student'}
                            </td>
                            <td className="py-2.5 pr-4 font-mono text-mono-sm text-[#5B1682]">
                              {a.student?.register_number || '—'}
                            </td>
                            <td className="py-2.5">
                              <StatusBadge status={a.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        <div className="lg:col-span-4 flex flex-col gap-5 self-start">
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card">
            <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2 mb-4">
              <UserCheck className="w-5 h-5 text-light-primary" />
              Assigned Supervisor
            </h2>
            {supervisor?.faculty ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-label-lg text-light-on-surface">{supervisor.faculty.profile?.full_name}</p>
                <p className="text-body-md text-light-on-surface-variant">{supervisor.faculty.designation}</p>
                <p className="text-body-md text-light-on-surface-variant">Dept: {supervisor.faculty.department}</p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant">ID: {supervisor.faculty.employee_id}</p>
                <p className="text-body-md text-light-primary mt-1">{supervisor.faculty.profile?.email}</p>
              </div>
            ) : (
              <p className="text-body-md text-light-on-surface-variant">No supervisor assigned yet.</p>
            )}
          </div>

          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card">
            <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2 mb-4">
              <Users className="w-5 h-5 text-light-primary" />
              Assigned Reviewers
            </h2>
            {reviewers.length === 0 ? (
              <p className="text-body-md text-light-on-surface-variant">No reviewers assigned yet.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {reviewers.map((rev) => (
                  <div key={rev.id} className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant/60 flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-label-lg text-light-on-surface">{rev.reviewer_profile?.full_name || 'Reviewer'}</p>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-semibold capitalize">
                        {rev.reviewer_type}
                      </span>
                    </div>
                    <p className="text-body-md text-light-primary truncate">{rev.reviewer_profile?.email}</p>
                  </div>
                ))}
              </div>
            )}

            {team.is_finalized && (
              <div className="mt-4 pt-3 border-t border-light-outline-variant flex items-center gap-2 text-label-md text-success">
                <Lock className="w-4 h-4" />
                Team Roster Finalized
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmFinalizeOpen}
        onClose={() => setConfirmFinalizeOpen(false)}
        onConfirm={handleFinalizeTeam}
        loading={busy}
        title="Final Submit Team"
        message={`Finalize "${team.team_name}" with ${members.length} members? You will receive your official Team ID and members can no longer leave without Coordinator action.`}
        confirmLabel="Final Submit & Get Team ID"
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteDraftTeam}
        loading={busy}
        variant="danger"
        title="Delete Empty Draft Team"
        message="Delete this draft team? You can create or join another team afterward."
        confirmLabel="Delete Draft"
      />
    </div>
  );
}

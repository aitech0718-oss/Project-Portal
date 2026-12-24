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
  UserPlus,
  Search,
  XCircle,
} from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { isTeamFormationActiveNow } from '@/lib/portalWindows';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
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
  Profile,
  TeamInvitation,
  StudentRecord,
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
  const [assignedCoordinator, setAssignedCoordinator] = useState<Profile | null>(null);
  const [leaveRequests, setLeaveRequests] = useState<TeamLeaveRequest[]>([]);
  const [pendingInvites, setPendingInvites] = useState<TeamInvitation[]>([]);
  const [sentInvites, setSentInvites] = useState<TeamInvitation[]>([]);
  const [availableStudents, setAvailableStudents] = useState<Array<StudentRecord & { profile?: Profile }>>([]);
  const [inviteSearch, setInviteSearch] = useState('');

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
      setSentInvites([]);
      setAvailableStudents([]);
      if (student?.id) {
        const { data: invData } = await supabase
          .from('team_invitations')
          .select('*, team:teams(*)')
          .eq('invited_student_id', student.id)
          .eq('status', 'pending')
          .order('created_at', { ascending: false });
        setPendingInvites((invData || []) as TeamInvitation[]);
      } else {
        setPendingInvites([]);
      }
      setLoading(false);
      return;
    }

    const [tRes, mRes, sRes, rRes, lRes, cRes, sentInvRes] = await Promise.all([
      supabase.from('teams').select('*').eq('id', teamId).maybeSingle(),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))').eq('team_id', teamId),
      supabase.from('supervisor_allocations').select('*, faculty:faculty(*, profile:profiles(*))').eq('team_id', teamId).maybeSingle(),
      supabase.from('reviewer_allocations').select('*, reviewer_profile:profiles!reviewer_allocations_reviewer_id_fkey(*)').eq('team_id', teamId),
      supabase.from('team_leave_requests').select('*, student:students(*, profile:profiles(*))').eq('team_id', teamId).order('created_at', { ascending: false }),
      supabase.from('coordinator_allocations').select('coordinator:profiles(*)').eq('team_id', teamId).eq('status', 'active').maybeSingle(),
      supabase.from('team_invitations').select('*, invited_student:students(*, profile:profiles(*))').eq('team_id', teamId).eq('status', 'pending'),
    ]);

    const tData = (tRes.data as Team) || null;
    setTeam(tData);
    const memList = (mRes.data || []) as TeamMemberWithStudent[];
    setMembers(memList);
    setSupervisor((sRes.data as SupervisorAllocation) || null);
    setReviewers((rRes.data || []) as ReviewerAllocation[]);
    setLeaveRequests((lRes.data || []) as TeamLeaveRequest[]);
    setSentInvites((sentInvRes.data || []) as TeamInvitation[]);
    setPendingInvites([]);

    if (tData && !tData.is_finalized) {
      const sec = tData.section || student?.section || 'A';
      const [secStuRes, allMemRes] = await Promise.all([
        supabase.from('students').select('*, profile:profiles(*)').eq('section', sec).order('register_number'),
        supabase.from('team_members').select('student_id'),
      ]);
      const takenIds = new Set(((allMemRes.data || []) as Array<{ student_id: string }>).map((x) => x.student_id));
      setAvailableStudents(
        ((secStuRes.data || []) as Array<StudentRecord & { profile?: Profile }>).filter((s) => !takenIds.has(s.id))
      );
    } else {
      setAvailableStudents([]);
    }
    let coordProf = ((cRes.data as unknown as { coordinator?: Profile | null } | null)?.coordinator) || null;
    if (!coordProf && tData?.verification_coordinator_id) {
      const { data: cp } = await supabase.from('profiles').select('*').eq('id', tData.verification_coordinator_id).maybeSingle();
      coordProf = (cp as Profile) || null;
    }
    setAssignedCoordinator(coordProf);
    setLoading(false);
  }, [teamId, student?.id, student?.section]);

  useEffect(() => {
    load();
  }, [load]);

  const minSize = settings?.min_team_size ?? 2;
  const maxSize = settings?.max_team_size ?? 3;
  const deadlinePassed = Boolean(
    settings?.team_formation_deadline && new Date() > new Date(settings.team_formation_deadline)
  );
  const formationOpen = isTeamFormationActiveNow(settings);

  const myMember = members.find((m) => m.student_id === student?.id);
  const isLeader = Boolean(myMember?.is_leader);
  const myPendingLeave = leaveRequests.find((r) => r.student_id === student?.id && r.status === 'pending');

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !newTeamName.trim()) return;
    setBusy(true);
    try {
      const sec = student.section || 'A';
      const { data: secCoord } = await supabase
        .from('coordinator_sections')
        .select('coordinator_id')
        .eq('section', sec)
        .maybeSingle();
      const autoCoordId = (secCoord as { coordinator_id?: string } | null)?.coordinator_id || null;

      const code = Math.random().toString(36).substring(2, 8).toUpperCase();
      const draftCode = `DRAFT-${code}`;
      const { data: createdTeam, error: tErr } = await supabase
        .from('teams')
        .insert({
          team_code: draftCode,
          team_name: newTeamName.trim(),
          department: student.department,
          section: sec,
          join_code: code,
          created_by_student_id: student.id,
          verification_coordinator_id: autoCoordId,
          is_finalized: false,
          status: 'active',
        })
        .select()
        .single();
      if (tErr) throw tErr;

      if (autoCoordId) {
        await supabase.from('coordinator_allocations').upsert(
          {
            coordinator_id: autoCoordId,
            team_id: (createdTeam as Team).id,
            status: 'active',
          },
          { onConflict: 'coordinator_id,team_id' }
        );
      }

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
      void logActivity({
        actorId: student.user_id,
        actorRole: 'student',
        action: 'team_created',
        entityType: 'teams',
        entityId: (createdTeam as Team).id,
        details: { team_name: newTeamName.trim(), join_code: code },
      });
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
      const typedTeam = targetTeam as Team;
      if (typedTeam.is_finalized) throw new Error('This team has already been finalized.');
      if (typedTeam.section && student.section && typedTeam.section !== student.section) {
        throw new Error(`Same-section rule: you are in Section ${student.section}, but this team is in Section ${typedTeam.section}.`);
      }

      const { count } = await supabase
        .from('team_members')
        .select('id', { count: 'exact', head: true })
        .eq('team_id', typedTeam.id);

      const teamMaxLimit = typedTeam.max_members_override ?? maxSize;
      if ((count || 0) >= teamMaxLimit) {
        throw new Error(`This team has reached the maximum limit of ${teamMaxLimit} members.`);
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

  const handleInviteStudent = async (targetStu: StudentRecord & { profile?: Profile }) => {
    if (!team || !student) return;
    setBusy(true);
    const { error } = await supabase.from('team_invitations').upsert(
      {
        team_id: team.id,
        invited_student_id: targetStu.id,
        invited_by_student_id: student.id,
        status: 'pending',
        responded_at: null,
      },
      { onConflict: 'team_id,invited_student_id' }
    );
    if (!error) {
      await supabase.from('notifications').insert({
        title: `Team Invitation: ${team.team_name}`,
        message: `${profile?.full_name || student.register_number} invited you to join ${team.team_name} (Section ${team.section || 'A'}).`,
        category: 'allocation',
        target_role: 'student',
        target_user_id: targetStu.user_id,
        created_by: student.user_id,
      });
      toast.success('Invitation Sent', `Invited ${targetStu.profile?.full_name || targetStu.register_number}.`);
      load();
    } else {
      toast.error('Invite Failed', error.message);
    }
    setBusy(false);
  };

  const handleRespondInvitation = async (inv: TeamInvitation, decision: 'accepted' | 'declined') => {
    if (!student) return;
    setBusy(true);
    try {
      if (decision === 'accepted') {
        const targetTeam = inv.team;
        if (!targetTeam) throw new Error('Team details unavailable.');
        if (targetTeam.is_finalized) throw new Error('This team has already been finalized.');
        if (targetTeam.section && student.section && targetTeam.section !== student.section) {
          throw new Error(`Same-section rule: this team is in Section ${targetTeam.section}.`);
        }
        const { count } = await supabase
          .from('team_members')
          .select('id', { count: 'exact', head: true })
          .eq('team_id', targetTeam.id);
        const limit = targetTeam.max_members_override ?? maxSize;
        if ((count || 0) >= limit) {
          throw new Error(`This team has reached its limit of ${limit} members.`);
        }
        const { error: mErr } = await supabase.from('team_members').insert({
          team_id: targetTeam.id,
          student_id: student.id,
          reg_no: student.register_number,
          name: profile?.full_name || student.register_number,
          user_id: student.user_id,
          is_leader: false,
        });
        if (mErr) throw mErr;
        await supabase
          .from('team_invitations')
          .update({ status: 'declined', responded_at: new Date().toISOString() })
          .eq('invited_student_id', student.id)
          .neq('id', inv.id)
          .eq('status', 'pending');
      }
      await supabase
        .from('team_invitations')
        .update({ status: decision, responded_at: new Date().toISOString() })
        .eq('id', inv.id);

      toast.success(decision === 'accepted' ? 'Joined Team!' : 'Invitation Declined');
      await refreshProfile();
      load();
    } catch (err) {
      toast.error('Action Failed', err instanceof Error ? err.message : 'Unable to process invitation.');
    } finally {
      setBusy(false);
    }
  };

  useRealtimeRefresh(
    ['teams', 'team_members', 'team_invitations', 'leave_requests', 'academic_settings', 'supervisor_allocations', 'reviewer_allocations', 'coordinator_allocations'],
    load
  );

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

        {/* Logged-in Student Profile Card */}
        {student && (
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-full bg-[#EFE2FA] text-[#5B1682] font-bold text-label-lg flex items-center justify-center shrink-0">
                {(profile?.full_name || 'ST')
                  .split(' ')
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase())
                  .join('')}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-headline text-title-sm text-[#3B0764] truncate">
                    {profile?.full_name || 'Student'}
                  </p>
                  <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                    {student.register_number}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-body-sm text-[#6B6370] mt-1">
                  <span>{student.department}</span>
                  <span>&bull;</span>
                  <span>Year {student.year} / Sem {student.semester}</span>
                  {profile?.email && (
                    <>
                      <span>&bull;</span>
                      <span className="truncate">{profile.email}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <span className="self-start sm:self-center px-3 py-1 rounded-full bg-[#FEF3C7] text-[#B45309] text-label-sm font-bold shrink-0">
              No Team Joined
            </span>
          </div>
        )}

        {/* Pending Team Invitations for Unallocated Student */}
        {formationOpen && pendingInvites.length > 0 && (
          <div className="bg-white border border-[#D8B4FE] rounded-2xl p-5 shadow-card flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-title-md text-[#3B0764]">Pending Team Invitations ({pendingInvites.length})</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">
                Accept to Join
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pendingInvites.map((inv) => (
                <div key={inv.id} className="p-4 rounded-xl border border-[#E5E0EB] bg-[#FAF5FF]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-mono-sm font-bold text-[#5B1682]">{inv.team?.team_code}</span>
                      {inv.team?.section && (
                        <span className="px-2 py-0.5 rounded-full bg-[#E0E7FF] text-[#3730A3] text-[10px] font-bold">
                          Section {inv.team.section}
                        </span>
                      )}
                    </div>
                    <p className="text-label-lg font-semibold text-[#3B0764] mt-1">{inv.team?.team_name}</p>
                    <p className="text-body-sm text-[#6B6370]">Department of {inv.team?.department}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRespondInvitation(inv, 'accepted')}
                      className="px-3.5 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] disabled:opacity-50"
                    >
                      Accept &amp; Join
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRespondInvitation(inv, 'declined')}
                      className="px-3 py-2 rounded-full border border-[#D9D2E3] text-[#6B6370] text-label-sm font-semibold hover:bg-white disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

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

  const effectiveMaxSize = team.max_members_override ?? maxSize;
  const memberPct = Math.min(100, Math.round((members.length / Math.max(1, effectiveMaxSize)) * 100));
  const meetsMin = members.length >= minSize;

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 sm:p-6 shadow-card flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-3 py-0.5 rounded-full">
                {team.team_code}
              </span>
              {team.section && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#E0E7FF] text-[#3730A3] text-label-sm font-bold">
                  Section {team.section}
                </span>
              )}
              <StatusBadge status={team.is_finalized ? 'finalized' : 'pending'} label={team.is_finalized ? 'Final Team ID' : 'Draft Team'} />
              <span className={`px-2.5 py-0.5 rounded-full text-label-sm font-semibold ${
                meetsMin ? 'bg-[#E6F4EA] text-[#137333]' : 'bg-[#FEF7E0] text-[#B06000]'
              }`}>
                {members.length} / {effectiveMaxSize} Members (Min {minSize})
              </span>
            </div>
            <h1 className="font-headline text-headline-md text-[#3B0764] mt-2.5">{team.team_name}</h1>
            <p className="text-body-md text-[#6B6370] mt-0.5">
              Department of {team.department}
            </p>
          </div>

          {!team.is_finalized && team.join_code && (
            <div className="flex flex-col items-stretch sm:items-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(team.join_code!);
                  toast.success('Join Code Copied', team.join_code!);
                }}
                className="px-4 py-2.5 rounded-xl bg-[#FAF5FF] border border-[#D8B4FE] hover:bg-[#F3E8FF] transition-colors flex items-center justify-between sm:justify-start gap-3"
              >
                <div className="text-left">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#6B6370]">Team Join Code</span>
                  <span className="font-mono text-mono-sm font-bold text-[#5B1682]">{team.join_code}</span>
                </div>
                <Copy className="w-4 h-4 text-[#681B91]" />
              </button>
              {isLeader && (
                <div className="flex flex-wrap gap-2 justify-end">
                  {members.length <= 1 && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(true)}
                      className="px-3 py-1.5 rounded-full border border-[#B3261E] text-[#B3261E] text-label-sm font-semibold hover:bg-[#FCE8E6] inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Empty Draft
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={members.length < minSize || members.length > maxSize}
                    onClick={() => setConfirmFinalizeOpen(true)}
                    className="px-4 py-2 rounded-full bg-[#681B91] text-white text-label-md font-semibold hover:bg-[#521373] disabled:opacity-45 inline-flex items-center gap-1.5 shadow-sm"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Final Submit Team
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Member Capacity Progress Bar */}
        <div className="pt-3 border-t border-[#F0ECF5]">
          <div className="flex items-center justify-between text-label-sm mb-1.5">
            <span className="text-[#6B6370] font-medium">
              Team Formation Progress
            </span>
            <span className={`font-semibold ${meetsMin ? 'text-[#137333]' : 'text-[#B06000]'}`}>
              {team.is_finalized
                ? 'Team Finalized & Locked'
                : meetsMin
                ? 'Ready for Final Submission'
                : `Need ${minSize - members.length} more member${minSize - members.length > 1 ? 's' : ''} to finalize`}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#F3EFF6] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                team.is_finalized ? 'bg-[#137333]' : meetsMin ? 'bg-[#681B91]' : 'bg-[#D97706]'
              }`}
              style={{ width: `${memberPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 flex flex-col gap-5">
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-headline text-title-md text-[#3B0764]">Team Members ({members.length})</h2>
              <span className="text-label-sm text-[#6B6370]">Max {maxSize} members</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {members.map((m) => {
                const fullName = m.student?.profile?.full_name || 'Student';
                const initials = fullName
                  .split(' ')
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase())
                  .join('');
                return (
                  <div
                    key={m.id}
                    className="p-4 rounded-xl border border-[#E5E0EB] bg-[#FCFAFD] hover:border-[#D8B4FE] transition-colors flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-[#EFE2FA] text-[#5B1682] font-bold text-label-md flex items-center justify-center shrink-0">
                          {initials || 'ST'}
                        </div>
                        <div className="min-w-0">
                          <p className="text-label-lg font-semibold text-[#3B0764] truncate">{fullName}</p>
                          <span className="inline-block font-mono text-mono-sm font-semibold text-[#5B1682]">
                            {m.student?.register_number}
                          </span>
                        </div>
                      </div>
                      {m.is_leader && <StatusBadge status="active" label="Leader" />}
                    </div>
                    <div className="pt-2 border-t border-[#F0ECF5] flex flex-col gap-1 text-body-sm text-[#6B6370]">
                      <span>
                        {m.student?.department} &bull; Year {m.student?.year} / Sem {m.student?.semester}
                      </span>
                      <span className="flex items-center gap-1.5 truncate">
                        <Mail className="w-3.5 h-3.5 shrink-0 text-[#681B91]" />
                        <span className="truncate">{m.student?.profile?.email}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Invite Available Same-Section Students (Team Leader Only, Draft Team with Slots) */}
          {!team.is_finalized && isLeader && formationOpen && members.length < effectiveMaxSize && (
            <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-title-md text-[#3B0764] flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-[#681B91]" />
                    Invite Available Students (Section {team.section || student?.section || 'A'})
                  </h2>
                  <p className="text-body-sm text-[#6B6370]">
                    Only unallocated students in your section can be invited ({effectiveMaxSize - members.length} slot remaining).
                  </p>
                </div>
                <div className="relative w-full sm:w-60">
                  <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={inviteSearch}
                    onChange={(e) => setInviteSearch(e.target.value)}
                    placeholder="Search name or reg no..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#D9D2E3] text-body-sm text-[#3B0764] focus:outline-none focus:border-[#681B91]"
                  />
                </div>
              </div>
              {(() => {
                const iq = inviteSearch.trim().toLowerCase();
                const list = availableStudents.filter(
                  (s) =>
                    !iq ||
                    (s.register_number || '').toLowerCase().includes(iq) ||
                    (s.profile?.full_name || '').toLowerCase().includes(iq)
                );
                if (list.length === 0) {
                  return <p className="text-body-sm text-[#6B6370] py-2">No available students in Section {team.section || 'A'} match your search.</p>;
                }
                const invitedSet = new Set(sentInvites.map((i) => i.invited_student_id));
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                    {list.slice(0, 30).map((stu) => {
                      const alreadyInvited = invitedSet.has(stu.id);
                      return (
                        <div key={stu.id} className="p-3 rounded-xl border border-[#E5E0EB] bg-[#FCFAFD] flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-label-md font-semibold text-[#3B0764] truncate">{stu.profile?.full_name || 'Student'}</p>
                            <p className="font-mono text-mono-sm text-[#5B1682]">{stu.register_number}</p>
                          </div>
                          <button
                            type="button"
                            disabled={busy || alreadyInvited}
                            onClick={() => handleInviteStudent(stu)}
                            className={`px-3 py-1.5 rounded-full text-label-sm font-bold shrink-0 ${
                              alreadyInvited
                                ? 'bg-[#EFE2FA] text-[#5B1682] cursor-default'
                                : 'bg-[#681B91] text-white hover:bg-[#521373]'
                            }`}
                          >
                            {alreadyInvited ? 'Invited' : 'Invite'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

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
        </div>

        <div className="lg:col-span-4 flex flex-col gap-4 self-start">
          {/* Assigned Coordinator */}
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#EFE2FA] text-[#681B91] flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-headline text-title-sm text-[#3B0764] font-bold leading-tight">
                    Assigned Coordinator
                  </h2>
                  <p className="text-[11px] text-[#6B6370]">Section {team.section || 'A'} Verifier</p>
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  assignedCoordinator ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]'
                }`}
              >
                {assignedCoordinator ? 'Assigned' : 'Pending'}
              </span>
            </div>
            {assignedCoordinator ? (
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#FAF5FF] border border-[#E9D5FF]">
                <div className="w-10 h-10 rounded-full bg-[#681B91] text-white font-bold text-label-md flex items-center justify-center shrink-0">
                  {assignedCoordinator.full_name
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase())
                    .join('')}
                </div>
                <div className="min-w-0">
                  <p className="text-label-lg text-[#3B0764] font-bold truncate">{assignedCoordinator.full_name}</p>
                  <p className="text-body-sm text-[#681B91] truncate">{assignedCoordinator.email}</p>
                </div>
              </div>
            ) : (
              <p className="text-body-sm text-[#6B6370] bg-[#FAF8FC] border border-[#E5E0EB] rounded-xl p-3">
                Section Coordinator will appear once assigned by Admin.
              </p>
            )}
          </div>

          {/* Assigned Supervisor */}
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#EFE2FA] text-[#681B91] flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-headline text-title-sm text-[#3B0764] font-bold leading-tight">
                    Assigned Supervisor
                  </h2>
                  <p className="text-[11px] text-[#6B6370]">Project Mentor</p>
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  supervisor?.faculty ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#F3EFF6] text-[#6B6370]'
                }`}
              >
                {supervisor?.faculty ? 'Assigned' : 'On Project Claim'}
              </span>
            </div>
            {supervisor?.faculty ? (
              <div className="flex items-start gap-3 p-3 rounded-xl bg-[#FAF8FC] border border-[#E5E0EB]">
                <div className="w-10 h-10 rounded-full bg-[#3B0764] text-white font-bold text-label-md flex items-center justify-center shrink-0">
                  {(supervisor.faculty.profile?.full_name || 'SU')
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase())
                    .join('')}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-label-lg text-[#3B0764] font-bold truncate">
                    {supervisor.faculty.profile?.full_name}
                  </p>
                  <p className="text-[11px] text-[#6B6370] truncate">
                    {supervisor.faculty.designation} &bull; {supervisor.faculty.department}
                  </p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#EFE2FA] text-[#5B1682] font-semibold">
                      {supervisor.faculty.employee_id}
                    </span>
                  </div>
                  <p className="text-body-sm text-[#681B91] truncate mt-1">
                    {supervisor.faculty.profile?.email}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-body-sm text-[#6B6370] bg-[#FAF8FC] border border-[#E5E0EB] rounded-xl p-3">
                Automatically assigned from your selected project once your Team Leader claims a topic.
              </p>
            )}
          </div>

          {/* Assigned Reviewer */}
          <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#EFE2FA] text-[#681B91] flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-headline text-title-sm text-[#3B0764] font-bold leading-tight">
                    Assigned Reviewer
                  </h2>
                  <p className="text-[11px] text-[#6B6370]">Panel Evaluator</p>
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  reviewers.length > 0 ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#F3EFF6] text-[#6B6370]'
                }`}
              >
                {reviewers.length > 0 ? 'Assigned' : 'On Project Claim'}
              </span>
            </div>
            {reviewers.length === 0 ? (
              <p className="text-body-sm text-[#6B6370] bg-[#FAF8FC] border border-[#E5E0EB] rounded-xl p-3">
                Automatically assigned from your selected project once your Team Leader claims a topic.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {reviewers.map((rev) => (
                  <div
                    key={rev.id}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[#FAF8FC] border border-[#E5E0EB]"
                  >
                    <div className="w-10 h-10 rounded-full bg-[#681B91] text-white font-bold text-label-md flex items-center justify-center shrink-0">
                      {(rev.reviewer_profile?.full_name || 'RV')
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((w) => w[0]?.toUpperCase())
                        .join('')}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-label-lg text-[#3B0764] font-bold truncate">
                        {rev.reviewer_profile?.full_name || 'Reviewer'}
                      </p>
                      <p className="text-body-sm text-[#681B91] truncate">{rev.reviewer_profile?.email}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {team.is_finalized && (
            <div className="bg-[#DCFCE7]/60 border border-[#86EFAC] rounded-xl px-4 py-3 flex items-center gap-2.5 text-label-md text-[#15803D] font-bold">
              <Lock className="w-4 h-4 shrink-0" />
              Team Roster Finalized &amp; Locked
            </div>
          )}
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

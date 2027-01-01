import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Edit3, UserPlus, Trash2, Check, ClipboardCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useAssignedTeamIds } from '@/hooks/useAssignedTeamIds';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { projectSchema } from '@/lib/validation';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { LoadingState } from '@/components/ui/EmptyState';
import type { Project, Team, FacultyRecord, SupervisorAllocation, ReviewerAllocation, ReviewerAccount, Profile } from '@/types/database';
import type { ColumnDef } from '@tanstack/react-table';

export function CoordinatorProjectManagementPage() {
  const { user, activeRole } = useAuth();
  const canCreateProject = activeRole === 'admin' || activeRole === 'super_coordinator';
  const toast = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [claimedByMap, setClaimedByMap] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);

  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [domain, setDomain] = useState('');
  const [sdgGoal, setSdgGoal] = useState('');
  const [description, setDescription] = useState('');
  const [abstract, setAbstract] = useState('');
  const [isExclusive, setIsExclusive] = useState(true);
  const [maxTeams, setMaxTeams] = useState(1);
  const [supervisorFacultyId, setSupervisorFacultyId] = useState('');
  const [internalReviewerId, setInternalReviewerId] = useState('');
  const [facultyOptions, setFacultyOptions] = useState<Array<{ facultyId: string; userId: string; name: string }>>([]);
  const [reviewerOptions, setReviewerOptions] = useState<Array<{ userId: string; name: string }>>([]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const [{ data }, { data: allocs }, { data: facData }, { data: supRoles }, { data: revRoles }, { data: profData }] = await Promise.all([
      supabase.from('projects').select('*').order('project_code'),
      supabase.from('project_allocations').select('project_id, team:teams(team_code)').in('status', ['allocated', 'locked']),
      supabase.from('faculty').select('id, user_id, profile:profiles(full_name)'),
      supabase.from('user_roles').select('user_id').eq('role', 'supervisor').eq('is_active', true),
      supabase.from('user_roles').select('user_id').eq('role', 'reviewer').eq('is_active', true),
      supabase.from('profiles').select('id, full_name'),
    ]);
    const supUserSet = new Set(((supRoles || []) as Array<{ user_id: string }>).map((r) => r.user_id));
    const revUserSet = new Set(((revRoles || []) as Array<{ user_id: string }>).map((r) => r.user_id));
    const profMap = new Map(((profData || []) as Array<{ id: string; full_name: string }>).map((p) => [p.id, p.full_name]));
    setFacultyOptions(
      ((facData || []) as unknown as Array<{ id: string; user_id: string; profile?: { full_name?: string } }>)
        .filter((f) => supUserSet.has(f.user_id))
        .map((f) => ({ facultyId: f.id, userId: f.user_id, name: f.profile?.full_name || 'Faculty' }))
        .sort((a, b) => a.name.localeCompare(b.name))
    );
    setReviewerOptions(
      Array.from(revUserSet)
        .map((uid) => ({ userId: uid, name: profMap.get(uid) || 'Reviewer' }))
        .sort((a, b) => a.name.localeCompare(b.name))
    );
    const cMap: Record<string, string[]> = {};
    ((allocs || []) as unknown as Array<{ project_id: string; team?: { team_code?: string } }>).forEach((a) => {
      if (a.team?.team_code) {
        if (!cMap[a.project_id]) cMap[a.project_id] = [];
        cMap[a.project_id].push(a.team.team_code);
      }
    });
    setClaimedByMap(cMap);
    setProjects((data || []) as Project[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['projects', 'project_allocations', 'supervisor_allocations'], load);

  const openNew = () => {
    setEditing(null);
    setCode('');
    setTitle('');
    setDomain('');
    setSdgGoal('');
    setDescription('');
    setAbstract('');
    setIsExclusive(true);
    setMaxTeams(1);
    setSupervisorFacultyId('');
    setInternalReviewerId('');
    setModalOpen(true);
  };

  const openEdit = (p: Project) => {
    setEditing(p);
    setCode(p.project_code);
    setTitle(p.title);
    setDomain(p.domain);
    setSdgGoal(p.sdg_goal || '');
    setDescription(p.description);
    setAbstract(p.abstract || '');
    setIsExclusive(p.is_exclusive);
    setMaxTeams(p.max_teams);
    setSupervisorFacultyId(p.supervisor_faculty_id || '');
    setInternalReviewerId(p.internal_reviewer_id || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = projectSchema.safeParse({
      project_code: code,
      title,
      domain,
      sdg_goal: sdgGoal,
      description,
      abstract,
      is_exclusive: isExclusive,
      max_teams: isExclusive ? 1 : maxTeams,
    });
    if (!parsed.success) {
      toast.error('Validation Error', parsed.error.errors[0].message);
      return;
    }

    const panelPayload = {
      supervisor_faculty_id: supervisorFacultyId || null,
      internal_reviewer_id: internalReviewerId || null,
      external_reviewer_id: null,
    };
    if (editing) {
      const { error } = await supabase.from('projects').update({ ...parsed.data, ...panelPayload }).eq('id', editing.id);
      if (error) toast.error('Update Failed', error.message);
      else {
        void logActivity({
          actorId: user?.id,
          actorRole: 'admin',
          action: 'project_updated',
          entityType: 'projects',
          entityId: editing.id,
          details: { project_code: parsed.data.project_code, title: parsed.data.title },
        });
        toast.success('Project Updated');
        setModalOpen(false);
        void load(true);
      }
    } else {
      const { error } = await supabase.from('projects').insert({ ...parsed.data, ...panelPayload, proposed_by: user?.id, status: 'open' });
      if (error) toast.error('Creation Failed', error.message);
      else {
        void logActivity({
          actorId: user?.id,
          actorRole: 'admin',
          action: 'project_created',
          entityType: 'projects',
          details: { project_code: parsed.data.project_code, title: parsed.data.title },
        });
        toast.success('Project Created');
        setModalOpen(false);
        void load(true);
      }
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Project Management</h1>
          <p className="text-body-md text-light-on-surface-variant">
            {canCreateProject ? 'Create, edit, and manage project availability in the capstone bank.' : 'View project bank and panel assignments.'}
          </p>
        </div>
        {canCreateProject && (
          <button
            type="button"
            onClick={openNew}
            className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-2 self-start"
          >
            <Plus className="w-4 h-4" /> Create Project
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {projects.map((p) => {
          const supName = facultyOptions.find((f) => f.facultyId === p.supervisor_faculty_id)?.name;
          const revName = reviewerOptions.find((r) => r.userId === p.internal_reviewer_id)?.name;
          return (
          <div key={p.id} className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-mono-sm text-light-primary bg-light-surface-container px-2 py-0.5 rounded">{p.project_code}</span>
                <StatusBadge status={p.status} />
              </div>
              <h2 className="font-headline text-title-md text-light-on-surface mt-2">{p.title}</h2>
              <p className="text-body-md text-light-on-surface-variant mt-1 line-clamp-2">{p.description}</p>
              <div className="mt-3 p-2.5 rounded-lg bg-[#FAF5FF] border border-[#E9D5FF] flex flex-col gap-1 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold uppercase tracking-wide text-[#6B6370]">Supervisor</span>
                  <span className="font-semibold text-[#3B0764] truncate">{supName || 'Unassigned'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold uppercase tracking-wide text-[#6B6370]">Reviewer</span>
                  <span className="font-semibold text-[#681B91] truncate">{revName || 'Unassigned'}</span>
                </div>
              </div>
              {claimedByMap[p.id]?.length ? (
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {claimedByMap[p.id].map((tc) => (
                    <span key={tc} className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                      Claimed by: {tc}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-light-outline-variant/60">
              <span className="text-label-md text-light-on-surface-variant">{p.domain}</span>
              <button
                type="button"
                onClick={() => openEdit(p)}
                className="px-3 py-1.5 rounded-full border border-light-outline-variant text-label-md hover:bg-light-surface-container inline-flex items-center gap-1"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit
              </button>
            </div>
          </div>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit Project — ${editing.project_code}` : 'Create Project'} size="lg">
        <form onSubmit={handleSave} className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Project Code</label>
              <input type="text" placeholder="e.g. PRJ-001" value={code} onChange={(e) => setCode(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant font-mono text-mono-sm" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Domain</label>
              <input type="text" placeholder="Domain" value={domain} onChange={(e) => setDomain(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-[#3B0764]">Project Title</label>
            <input type="text" placeholder="Project Title" value={title} onChange={(e) => setTitle(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-[#3B0764]">SDG Goal</label>
            <input type="text" placeholder="e.g. SDG 4 – Quality Education" value={sdgGoal} onChange={(e) => setSdgGoal(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-[#3B0764]">Description</label>
            <textarea rows={2} placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-[#3B0764]">Abstract</label>
            <textarea rows={3} placeholder="Abstract" value={abstract} onChange={(e) => setAbstract(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#FAF5FF] border border-[#E9D5FF]">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm font-bold text-[#5B1682]">Project Supervisor</label>
              <select value={supervisorFacultyId} onChange={(e) => setSupervisorFacultyId(e.target.value)} className="px-2.5 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-sm">
                <option value="">Unassigned</option>
                {facultyOptions.map((f) => (
                  <option key={f.facultyId} value={f.facultyId}>{f.name}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm font-bold text-[#5B1682]">Project Reviewer</label>
              <select value={internalReviewerId} onChange={(e) => setInternalReviewerId(e.target.value)} className="px-2.5 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-sm">
                <option value="">Unassigned</option>
                {reviewerOptions.map((r) => (
                  <option key={r.userId} value={r.userId}>{r.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-body-md cursor-pointer">
              <input type="checkbox" checked={isExclusive} onChange={(e) => setIsExclusive(e.target.checked)} className="rounded text-light-primary" />
              Exclusive (1 team only)
            </label>
            {!isExclusive && (
              <input type="number" min={2} max={10} value={maxTeams} onChange={(e) => setMaxTeams(Number(e.target.value))} className="w-24 px-3 py-1.5 rounded border border-light-outline-variant text-body-md" />
            )}
          </div>
          <button type="submit" className="py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg">
            {editing ? 'Save Changes' : 'Create Project'}
          </button>
        </form>
      </Modal>
    </div>
  );
}

interface TeamSupervisorRow extends Team {
  supervisorName?: string;
  supervisorFacultyId?: string;
  reviewerUserIds: string[];
}

export function CoordinatorSupervisorAllocationPage() {
  const { user } = useAuth();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const toast = useToast();
  const [teams, setTeams] = useState<TeamSupervisorRow[]>([]);
  const [supervisors, setSupervisors] = useState<FacultyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTeam, setActiveTeam] = useState<TeamSupervisorRow | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (scopeLoading) return;
    setLoading(true);
    const [tRes, fRes, roleRes, aRes, rRes] = await Promise.all([
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('faculty').select('*, profile:profiles(*)').order('employee_id'),
      supabase.from('user_roles').select('user_id').eq('role', 'supervisor').eq('is_active', true),
      supabase.from('supervisor_allocations').select('*, faculty:faculty(*, profile:profiles(*))'),
      supabase.from('reviewer_allocations').select('team_id, reviewer_id'),
    ]);

    const supervisorUserIds = new Set(((roleRes.data || []) as Array<{ user_id: string }>).map((r) => r.user_id));
    const eligibleSupervisors = ((fRes.data || []) as FacultyRecord[]).filter((f) => supervisorUserIds.has(f.user_id));
    setSupervisors(eligibleSupervisors);

    const allocMap: Record<string, SupervisorAllocation> = {};
    ((aRes.data || []) as SupervisorAllocation[]).forEach((a) => {
      allocMap[a.team_id] = a;
    });

    const revMap: Record<string, string[]> = {};
    ((rRes.data || []) as Array<{ team_id: string; reviewer_id: string }>).forEach((r) => {
      if (!revMap[r.team_id]) revMap[r.team_id] = [];
      revMap[r.team_id].push(r.reviewer_id);
    });

    const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);
    setTeams(
      ((tRes.data || []) as Team[])
        .filter((t) => allow(t.id))
        .map((t) => ({
          ...t,
          supervisorName: allocMap[t.id]?.faculty?.profile?.full_name,
          supervisorFacultyId: allocMap[t.id]?.faculty_id,
          reviewerUserIds: revMap[t.id] || [],
        }))
    );
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['projects', 'project_allocations', 'supervisor_allocations'], load);

  const assignSupervisor = async (fac: FacultyRecord) => {
    if (!activeTeam || !user) return;
    if (activeTeam.reviewerUserIds.includes(fac.user_id)) {
      toast.error('Different Faculty Required', `${fac.profile?.full_name || 'This faculty'} is already assigned as a Reviewer for ${activeTeam.team_code}.`);
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from('supervisor_allocations')
      .upsert({ team_id: activeTeam.id, faculty_id: fac.id, assigned_by: user.id }, { onConflict: 'team_id' });
    setSaving(false);
    if (error) toast.error('Allocation Failed', error.message);
    else {
      await supabase.from('notifications').insert([
        {
          title: 'Supervisor Assigned',
          message: `${fac.profile?.full_name || 'A faculty member'} has been assigned as Supervisor for ${activeTeam.team_code}.`,
          category: 'allocation',
          target_role: 'student',
          target_team_id: activeTeam.id,
          created_by: user.id,
        },
        {
          title: `New Team Assigned: ${activeTeam.team_code}`,
          message: `You have been assigned as Supervisor for ${activeTeam.team_code} (${activeTeam.team_name}).`,
          category: 'allocation',
          target_role: 'supervisor',
          target_user_id: fac.user_id,
          target_team_id: activeTeam.id,
          created_by: user.id,
        },
      ]);
      window.dispatchEvent(new Event('portal:data-updated'));
      toast.success('Supervisor Allocated', `${fac.profile?.full_name} assigned to ${activeTeam.team_code}.`);
      setActiveTeam(null);
      load();
    }
  };

  if (loading) return <LoadingState />;

  const columns: ColumnDef<TeamSupervisorRow, unknown>[] = [
    { accessorKey: 'team_code', header: 'Team ID', cell: ({ row }) => <span className="font-mono text-mono-sm text-light-primary">{row.original.team_code}</span> },
    { accessorKey: 'team_name', header: 'Team Name' },
    { accessorKey: 'supervisorName', header: 'Supervisor', cell: ({ row }) => row.original.supervisorName || <span className="text-warning">Unassigned</span> },
    {
      id: 'action',
      header: 'Action',
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => setActiveTeam(row.original)}
          className="px-3 py-1.5 rounded-full bg-light-primary text-light-on-primary text-label-sm"
        >
          {row.original.supervisorName ? 'Change' : 'Assign'}
        </button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Supervisor Allocation</h1>
        <p className="text-body-md text-light-on-surface-variant">
          Click a team card to assign a Supervisor. Only faculty with the Supervisor role ({supervisors.length}) are shown.
        </p>
      </div>

      <DataTable
        data={teams}
        columns={columns}
        searchPlaceholder="Search teams..."
        mobileCardRender={(t) => (
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col justify-between gap-3.5 h-full">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-mono-sm text-light-primary font-bold">{t.team_code}</span>
                <StatusBadge status={t.supervisorName ? 'allocated' : 'pending'} label={t.supervisorName ? 'Assigned' : 'Unassigned'} />
              </div>
              <h2 className="font-headline text-title-md text-light-on-surface mt-1.5">{t.team_name}</h2>
              <p className="text-body-md text-light-on-surface-variant">{t.department}</p>
              <p className="text-label-md text-light-on-surface mt-3">
                Supervisor: <span className="font-normal text-light-on-surface-variant">{t.supervisorName || 'None'}</span>
              </p>
            </div>
            <button
              type="button"
              disabled={!t.is_finalized}
              onClick={() => setActiveTeam(t)}
              className="w-full py-2 px-3 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] disabled:opacity-45 inline-flex items-center justify-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              {!t.is_finalized ? 'Awaiting Final Submit' : t.supervisorName ? 'Change Supervisor' : 'Assign Supervisor'}
            </button>
          </div>
        )}
      />

      <Modal
        open={Boolean(activeTeam)}
        onClose={() => setActiveTeam(null)}
        title={`Assign Supervisor — ${activeTeam?.team_code || ''}`}
        subtitle="Showing faculty members with the Supervisor role granted in Faculty Management."
        size="lg"
      >
        {supervisors.length === 0 ? (
          <p className="text-body-md text-warning py-4">
            No faculty currently have the Supervisor role. Open Faculty Management and click "+ Supervisor" on a faculty card first.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {supervisors.map((f) => {
              const isCurrent = activeTeam?.supervisorFacultyId === f.id;
              const isTeamReviewer = Boolean(activeTeam?.reviewerUserIds.includes(f.user_id));
              return (
                <button
                  key={f.id}
                  type="button"
                  disabled={saving || isTeamReviewer}
                  onClick={() => assignSupervisor(f)}
                  className={`p-4 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 ${
                    isCurrent
                      ? 'border-light-primary bg-light-primary-container/50'
                      : isTeamReviewer
                        ? 'border-light-outline-variant bg-light-surface-container/60 opacity-55 cursor-not-allowed'
                        : 'border-light-outline-variant bg-light-surface hover:border-light-primary hover:bg-light-surface-container-low'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="font-mono text-label-sm text-light-primary">{f.employee_id}</span>
                    <p className="text-label-lg text-light-on-surface truncate mt-0.5">{f.profile?.full_name}</p>
                    <p className="text-body-md text-light-on-surface-variant truncate">{f.profile?.email}</p>
                  </div>
                  {isCurrent && (
                    <span className="px-2.5 py-0.5 rounded-full bg-light-primary text-light-on-primary text-label-sm inline-flex items-center gap-1 shrink-0">
                      <Check className="w-3 h-3" /> Assigned
                    </span>
                  )}
                  {isTeamReviewer && (
                    <span className="px-2.5 py-0.5 rounded-full bg-warning-container text-warning text-label-sm shrink-0">
                      Team Reviewer
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}

interface TeamReviewerRow extends Team {
  assignedReviewers: ReviewerAllocation[];
  supervisorUserId?: string;
  supervisorName?: string;
}

export function CoordinatorReviewerAllocationPage() {
  const { user } = useAuth();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const toast = useToast();
  const [teams, setTeams] = useState<TeamReviewerRow[]>([]);
  const [reviewers, setReviewers] = useState<ReviewerAccount[]>([]);
  const [coordinators, setCoordinators] = useState<Profile[]>([]);
  const [sectionCoordMap, setSectionCoordMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [activeTeam, setActiveTeam] = useState<TeamReviewerRow | null>(null);
  const [slotType, setSlotType] = useState<'internal' | 'verifier'>('internal');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (scopeLoading) return;
    if (!silent) setLoading(true);
    const [tRes, roleRes, coordRes, aRes, sRes, revAccRes, secCoordRes] = await Promise.all([
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('user_roles').select('user_id').eq('role', 'reviewer').eq('is_active', true),
      supabase.from('user_roles').select('user_id, profile:profiles(*)').eq('role', 'coordinator').eq('is_active', true),
      supabase.from('reviewer_allocations').select('*, reviewer_profile:profiles!reviewer_allocations_reviewer_id_fkey(*)'),
      supabase.from('supervisor_allocations').select('team_id, faculty:faculty(user_id, profile:profiles(full_name))'),
      supabase.from('reviewer_accounts').select('*, profile:profiles(*)').order('reviewer_code'),
      supabase.from('coordinator_sections').select('*'),
    ]);
    const secMap: Record<string, string> = {};
    ((secCoordRes.data || []) as Array<{ section: string; coordinator_id: string }>).forEach((r) => {
      secMap[r.section] = r.coordinator_id;
    });
    setSectionCoordMap(secMap);
    const coordProfiles = ((coordRes.data || []) as unknown as Array<{ profile: Profile | null }>)
      .map((r) => r.profile)
      .filter((p): p is Profile => Boolean(p));
    setCoordinators(coordProfiles);

    const reviewerUserIds = new Set(((roleRes.data || []) as Array<{ user_id: string }>).map((r) => r.user_id));
    setReviewers(((revAccRes.data || []) as ReviewerAccount[]).filter((r) => reviewerUserIds.has(r.user_id)));

    const supMap: Record<string, { user_id?: string; name?: string }> = {};
    ((sRes.data || []) as Array<{ team_id: string; faculty?: { user_id?: string; profile?: { full_name?: string } } }>).forEach((s) => {
      supMap[s.team_id] = { user_id: s.faculty?.user_id, name: s.faculty?.profile?.full_name };
    });

    const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);
    const allocs = (aRes.data || []) as ReviewerAllocation[];
    setTeams(
      ((tRes.data || []) as Team[])
        .filter((t) => allow(t.id))
        .map((t) => ({
          ...t,
          assignedReviewers: allocs.filter((a) => a.team_id === t.id),
          supervisorUserId: supMap[t.id]?.user_id,
          supervisorName: supMap[t.id]?.name,
        }))
    );
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['projects', 'project_allocations', 'supervisor_allocations'], load);

  const assignReviewer = async (rev: ReviewerAccount) => {
    if (!activeTeam || !user || slotType === 'verifier') return;
    if (activeTeam.supervisorUserId && activeTeam.supervisorUserId === rev.user_id) {
      toast.error('Different Faculty Required', `${rev.profile?.full_name || 'This faculty'} is already the Supervisor for ${activeTeam.team_code}.`);
      return;
    }
    const existingSameSlot = activeTeam.assignedReviewers.find((a) => a.reviewer_type === 'internal');
    setSaving(true);
    const { error } = await supabase.from('reviewer_allocations').upsert(
      {
        team_id: activeTeam.id,
        reviewer_id: rev.user_id,
        reviewer_type: slotType,
        assigned_by: user.id,
      },
      { onConflict: 'team_id,reviewer_type' }
    );
    setSaving(false);
    if (error) toast.error('Assignment Blocked', error.message);
    else {
      await supabase.from('notifications').insert([
        {
          title: 'Reviewer Assigned',
          message: `${rev.profile?.full_name || 'A reviewer'} has been assigned as reviewer for ${activeTeam.team_code}.`,
          category: 'allocation',
          target_role: 'student',
          target_team_id: activeTeam.id,
          created_by: user.id,
        },
        {
          title: `New Review Assignment: ${activeTeam.team_code}`,
          message: `You have been assigned as reviewer for ${activeTeam.team_code} (${activeTeam.team_name}).`,
          category: 'allocation',
          target_role: 'reviewer',
          target_user_id: rev.user_id,
          target_team_id: activeTeam.id,
          created_by: user.id,
        },
      ]);
      void logActivity({
        actorId: user.id,
        actorRole: 'admin',
        action: existingSameSlot ? 'reviewer_changed' : 'reviewer_assigned',
        entityType: 'reviewer_allocations',
        entityId: activeTeam.id,
        details: { team_code: activeTeam.team_code, reviewer: rev.profile?.full_name || rev.reviewer_code },
      });
      window.dispatchEvent(new Event('portal:data-updated'));
      toast.success(
        existingSameSlot ? 'Reviewer Changed' : 'Reviewer Assigned',
        `${rev.profile?.full_name} set as reviewer for ${activeTeam.team_code}.`
      );
      setActiveTeam(null);
      void load(true);
    }
  };

  const assignVerifier = async (coord: Profile) => {
    if (!activeTeam || !user) return;
    setSaving(true);
    // Keep coordinator_allocations & teams.verification_coordinator_id in sync
    await supabase.from('coordinator_allocations').delete().eq('team_id', activeTeam.id);
    const [{ error: allocErr }, { error }] = await Promise.all([
      supabase.from('coordinator_allocations').upsert(
        {
          coordinator_id: coord.id,
          team_id: activeTeam.id,
          assigned_by: user.id,
          status: 'active',
        },
        { onConflict: 'coordinator_id,team_id' }
      ),
      supabase
        .from('teams')
        .update({ verification_coordinator_id: coord.id })
        .eq('id', activeTeam.id),
    ]);
    setSaving(false);
    if (error || allocErr) toast.error('Assignment Failed', error?.message || allocErr?.message || 'Failed');
    else {
      toast.success('Coordinator Assigned', `${coord.full_name} assigned to manage & verify ${activeTeam.team_code}.`);
      void logActivity({
        actorId: user.id,
        actorRole: 'admin',
        action: 'coordinator_assigned_to_team',
        entityType: 'coordinator_allocations',
        entityId: activeTeam.id,
        details: { team_code: activeTeam.team_code, coordinator_id: coord.id },
      });
      setActiveTeam(null);
      void load(true);
    }
  };

  const removeVerifier = async (teamId: string) => {
    const [, { error }] = await Promise.all([
      supabase.from('coordinator_allocations').delete().eq('team_id', teamId),
      supabase.from('teams').update({ verification_coordinator_id: null }).eq('id', teamId),
    ]);
    if (error) toast.error('Remove Failed', error.message);
    else void load(true);
  };

  const remove = async (id: string) => {
    const { error } = await supabase.from('reviewer_allocations').delete().eq('id', id);
    if (error) toast.error('Remove Failed', error.message);
    else load();
  };

  if (loading) return <LoadingState />;

  const columns: ColumnDef<TeamReviewerRow, unknown>[] = [
    { accessorKey: 'team_code', header: 'Team ID', cell: ({ row }) => <span className="font-mono text-mono-sm text-light-primary">{row.original.team_code}</span> },
    { accessorKey: 'team_name', header: 'Team Name' },
    {
      id: 'reviewers',
      header: 'Assigned Reviewers',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          {row.original.assignedReviewers.length === 0 ? (
            <span className="text-warning">None</span>
          ) : (
            row.original.assignedReviewers.map((a) => (
              <span key={a.id} className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-surface-container text-label-sm">
                {a.reviewer_profile?.full_name} ({a.reviewer_type})
                <button type="button" onClick={() => remove(a.id)} className="text-light-error ml-1" aria-label="Remove">
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))
          )}
        </div>
      ),
    },
    {
      id: 'action',
      header: 'Assign',
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => setActiveTeam(row.original)}
          className="px-3 py-1.5 rounded-full bg-light-primary text-light-on-primary text-label-sm"
        >
          Assign Reviewer
        </button>
      ),
    },
  ];

  const assignSectionCoordinator = async (section: string, coordId: string) => {
    if (!user) return;
    if (!coordId) {
      await supabase.from('coordinator_sections').delete().eq('section', section);
      toast.success(`Section ${section} Coordinator Cleared`);
      void logActivity({
        actorId: user.id,
        actorRole: 'admin',
        action: 'section_coordinator_cleared',
        entityType: 'coordinator_sections',
        details: { section },
      });
      void load(true);
      return;
    }
    const { error } = await supabase.from('coordinator_sections').upsert(
      { section, coordinator_id: coordId, assigned_by: user.id },
      { onConflict: 'section' }
    );
    if (error) {
      toast.error('Section Assignment Failed', error.message);
      return;
    }
    const secTeams = teams.filter((t) => (t.section || 'A') === section);
    if (secTeams.length > 0) {
      const secTeamIds = secTeams.map((t) => t.id);
      await supabase.from('coordinator_allocations').delete().in('team_id', secTeamIds);
      await Promise.all([
        supabase.from('coordinator_allocations').upsert(
          secTeamIds.map((tid) => ({
            coordinator_id: coordId,
            team_id: tid,
            assigned_by: user.id,
            status: 'active',
          })),
          { onConflict: 'coordinator_id,team_id' }
        ),
        supabase.from('teams').update({ verification_coordinator_id: coordId }).in('id', secTeamIds),
      ]);
    }
    await supabase.from('notifications').insert({
      title: `Section ${section} Coordinator Assigned`,
      message: `You have been assigned to manage Section ${section} (${secTeams.length} team(s)).`,
      category: 'allocation',
      target_role: 'coordinator',
      target_user_id: coordId,
      created_by: user.id,
    });
    void logActivity({
      actorId: user.id,
      actorRole: 'admin',
      action: 'section_coordinator_assigned',
      entityType: 'coordinator_sections',
      details: { section, coordinator_id: coordId, team_count: secTeams.length },
    });
    window.dispatchEvent(new Event('portal:data-updated'));
    toast.success(`Section ${section} Assigned`, `Synced ${secTeams.length} team(s) in Section ${section}.`);
    void load(true);
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Section Coordinator Allocation</h1>
        <p className="text-body-md text-light-on-surface-variant">
          Assign Section Coordinators (A–E). Supervisors and Reviewers are allocated directly from the Projects section and auto-assigned when a team claims a project.
        </p>
      </div>

      {/* Section -> Coordinator Assignment (Admin Only) */}
      {!isCoordinatorScoped && (
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Section Administration</span>
            <h2 className="font-headline text-title-md text-[#3B0764] mt-1">Section-Wise Coordinator Allocation (A–E)</h2>
            <p className="text-body-sm text-[#6B6370]">Each section has a dedicated Coordinator who manages all teams, reviews, and verifications in that section.</p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#F3EFF6] text-[#3B0764] text-label-sm font-bold self-start">
            {Object.keys(sectionCoordMap).length} / 5 Sections Assigned
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {['A', 'B', 'C', 'D', 'E'].map((sec) => {
            const secTeams = teams.filter((t) => (t.section || 'A') === sec);
            const finalizedCnt = secTeams.filter((t) => t.is_finalized).length;
            const assignedCoord = coordinators.find((c) => c.id === sectionCoordMap[sec]);
            return (
            <div key={sec} className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${assignedCoord ? 'border-[#D8B4FE] bg-[#FAF5FF]/60' : 'border-[#E5E0EB] bg-[#FCFAFD]'}`}>
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#681B91] text-white font-mono text-label-sm font-bold">
                    Section {sec}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${assignedCoord ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEF3C7] text-[#B45309]'}`}>
                    {assignedCoord ? 'Assigned' : 'Pending'}
                  </span>
                </div>
                <p className="text-body-sm font-semibold text-[#3B0764] mt-2 truncate">
                  {assignedCoord ? assignedCoord.full_name : 'No Coordinator'}
                </p>
                {assignedCoord?.email && (
                  <p className="text-[11px] text-[#6B6370] truncate">{assignedCoord.email}</p>
                )}
                <p className="text-[11px] text-[#6B6370] mt-1">
                  {secTeams.length} team{secTeams.length === 1 ? '' : 's'} ({finalizedCnt} finalized)
                </p>
              </div>
              <select
                value={sectionCoordMap[sec] || ''}
                onChange={(e) => assignSectionCoordinator(sec, e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-sm text-[#3B0764]"
              >
                <option value="">Unassigned</option>
                {coordinators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </select>
            </div>
            );
          })}
        </div>
      </div>
      )}

      <DataTable
        data={teams}
        columns={columns}
        searchPlaceholder="Search teams..."
        mobileCardRender={(t) => (
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col justify-between gap-3.5 h-full">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-mono-sm text-light-primary font-bold">{t.team_code}</span>
                <StatusBadge status={t.assignedReviewers.length > 0 ? 'allocated' : 'pending'} label={`${t.assignedReviewers.length} Reviewer(s)`} />
              </div>
              <h2 className="font-headline text-title-md text-light-on-surface mt-1.5">{t.team_name}</h2>
              <p className="text-body-md text-light-on-surface-variant">{t.department}</p>

              <div className="flex flex-col gap-2 mt-3">
                {(['internal'] as const).map((slot) => {
                  const assigned = t.assignedReviewers.find((a) => a.reviewer_type === slot);
                  return (
                    <div key={slot} className="p-2.5 rounded-lg bg-[#F9F6FB] border border-[#E5E0EB] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-label-sm text-[#6B6370] uppercase font-bold block">
                          Project Reviewer (1 Faculty)
                        </span>
                        <span className="text-label-md text-[#3B0764] truncate block">
                          {assigned ? assigned.reviewer_profile?.full_name : 'Unassigned'}
                        </span>
                      </div>
                      {assigned && (
                        <button
                          type="button"
                          onClick={() => remove(assigned.id)}
                          className="text-light-error hover:opacity-75 p-1 shrink-0"
                          aria-label={`Remove ${slot} reviewer`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
                {(() => {
                  const assignedCoord = coordinators.find((c) => c.id === t.verification_coordinator_id);
                  return (
                    <div className="p-2.5 rounded-lg bg-[#FAF5FF] border border-[#E9D5FF] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-label-sm text-[#681B91] uppercase font-bold block">
                          Verification Coordinator
                        </span>
                        <span className="text-label-md text-[#3B0764] truncate block">
                          {assignedCoord ? assignedCoord.full_name : 'Unassigned'}
                        </span>
                      </div>
                      {assignedCoord && (
                        <button
                          type="button"
                          onClick={() => removeVerifier(t.id)}
                          className="text-light-error hover:opacity-75 p-1 shrink-0"
                          aria-label="Remove verification coordinator"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            <button
              type="button"
              disabled={!t.is_finalized}
              onClick={() => setActiveTeam(t)}
              className="w-full py-2 px-3 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] disabled:opacity-45 inline-flex items-center justify-center gap-1.5"
            >
              <ClipboardCheck className="w-4 h-4" />
              {!t.is_finalized
                ? 'Awaiting Final Submit'
                : t.assignedReviewers.length > 0
                  ? 'Assign / Change Reviewer'
                  : 'Assign Reviewer'}
            </button>
          </div>
        )}
      />

      <Modal
        open={Boolean(activeTeam)}
        onClose={() => setActiveTeam(null)}
        title={`Assign Panel & Verifier — ${activeTeam?.team_code || ''}`}
        subtitle="Select Reviewer or Verification Coordinator slot, then click a card."
        size="lg"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-label-md text-light-on-surface-variant">Slot Type:</span>
            {([
              { id: 'internal', label: 'Reviewer' },
              { id: 'verifier', label: 'Verification Coordinator' },
            ] as const).map((slot) => (
              <button
                key={slot.id}
                type="button"
                onClick={() => setSlotType(slot.id)}
                className={`px-3.5 py-1.5 rounded-full text-label-md border ${
                  slotType === slot.id
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface border-light-outline-variant text-light-on-surface'
                }`}
              >
                {slot.label}
              </button>
            ))}
          </div>

          {slotType === 'verifier' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto">
              {coordinators.map((c) => {
                const isSame = activeTeam?.verification_coordinator_id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={saving}
                    onClick={() => assignVerifier(c)}
                    className={`p-4 rounded-xl border text-left transition-colors ${
                      isSame
                        ? 'border-light-primary bg-light-primary-container/50'
                        : 'border-light-outline-variant bg-light-surface hover:border-light-primary hover:bg-light-surface-container-low'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-label-sm text-light-primary">COORDINATOR</span>
                      {isSame && (
                        <span className="px-2 py-0.5 rounded-full bg-light-primary text-light-on-primary text-label-sm">Assigned</span>
                      )}
                    </div>
                    <p className="text-label-lg text-light-on-surface truncate mt-1">{c.full_name}</p>
                    <p className="text-body-md text-light-on-surface-variant truncate">{c.email}</p>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto">
            {reviewers.map((r) => {
              const isSupervisor = Boolean(activeTeam?.supervisorUserId && activeTeam.supervisorUserId === r.user_id);
              const otherSlot = slotType === 'internal' ? 'external' : 'internal';
              const isOtherSlot = Boolean(activeTeam?.assignedReviewers.some((a) => a.reviewer_id === r.user_id && a.reviewer_type === otherSlot));
              const isSameSlot = Boolean(activeTeam?.assignedReviewers.some((a) => a.reviewer_id === r.user_id && a.reviewer_type === slotType));
              const blocked = isSupervisor || isOtherSlot;
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={saving || blocked}
                  onClick={() => assignReviewer(r)}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    isSameSlot
                      ? 'border-light-primary bg-light-primary-container/50'
                      : blocked
                        ? 'border-light-outline-variant bg-light-surface-container/60 opacity-55 cursor-not-allowed'
                        : 'border-light-outline-variant bg-light-surface hover:border-light-primary hover:bg-light-surface-container-low'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-label-sm text-light-primary">{r.reviewer_code}</span>
                    {isSupervisor ? (
                      <span className="px-2 py-0.5 rounded-full bg-warning-container text-warning text-label-sm">Team Supervisor</span>
                    ) : isOtherSlot ? (
                      <span className="px-2 py-0.5 rounded-full bg-warning-container text-warning text-label-sm capitalize">Assigned {otherSlot}</span>
                    ) : isSameSlot ? (
                      <span className="px-2 py-0.5 rounded-full bg-light-primary text-light-on-primary text-label-sm">Assigned</span>
                    ) : (
                      <span className="text-label-sm uppercase text-light-on-surface-variant">{r.reviewer_type}</span>
                    )}
                  </div>
                  <p className="text-label-lg text-light-on-surface truncate mt-1">{r.profile?.full_name}</p>
                  <p className="text-body-md text-light-on-surface-variant truncate">{r.profile?.email}</p>
                </button>
              );
            })}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

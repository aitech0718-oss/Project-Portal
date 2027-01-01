import React, { useEffect, useState, useCallback } from 'react';
import { Check, Plus, Users, Settings2, Trash2, AlertTriangle, Edit3 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAssignedTeamIds } from '@/hooks/useAssignedTeamIds';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { LoadingState, EmptyState } from '@/components/ui/EmptyState';
import type { StudentRecord, Team, FacultyRecord, ProjectAllocation, PortalRole, TeamMemberWithStudent, SupervisorAllocation, ReviewerAllocation } from '@/types/database';
import type { ColumnDef } from '@tanstack/react-table';

export function CoordinatorStudentManagementPage() {
  const { activeRole } = useAuth();
  const canEditStudents = activeRole === 'admin';
  const toast = useToast();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [assignedTeams, setAssignedTeams] = useState<Team[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberWithStudent[]>([]);
  const [studentViewMode, setStudentViewMode] = useState<'team' | 'list'>('team');
  const [deptFilter, setDeptFilter] = useState('all');
  const [secFilter, setSecFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [stName, setStName] = useState('');
  const [stEmail, setStEmail] = useState('');
  const [stRegNo, setStRegNo] = useState('');
  const [stDept, setStDept] = useState('');
  const [stYear, setStYear] = useState(3);
  const [stSem, setStSem] = useState(6);
  const [stSection, setStSection] = useState('A');
  const [stBatch, setStBatch] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  const load = useCallback(async () => {
    if (scopeLoading) return;
    const [sRes, tRes, tmRes] = await Promise.all([
      supabase.from('students').select('*, profile:profiles(*)').order('register_number'),
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))'),
    ]);
    const allStudents = (sRes.data || []) as StudentRecord[];
    const allTeams = (tRes.data || []) as Team[];
    const allMembers = (tmRes.data || []) as TeamMemberWithStudent[];
    if (isCoordinatorScoped) {
      const allowed = new Set(assignedTeamIds || []);
      const scopedMembers = allMembers.filter((m) => allowed.has(m.team_id));
      const allowedStudentIds = new Set(scopedMembers.map((m) => m.student_id));
      setStudents(allStudents.filter((s) => allowedStudentIds.has(s.id)));
      setAssignedTeams(allTeams.filter((t) => allowed.has(t.id)));
      setTeamMembers(scopedMembers);
    } else {
      setStudents(allStudents);
      setAssignedTeams(allTeams);
      setTeamMembers(allMembers);
    }
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    load();
  }, [load]);

  const openEditStudent = (s: StudentRecord) => {
    setEditingStudent(s);
    setStName(s.profile?.full_name || '');
    setStEmail(s.profile?.email || '');
    setStRegNo(s.register_number || '');
    setStDept(s.department || 'IT');
    setStYear(s.year || 3);
    setStSem(s.semester || 6);
    setStSection(s.section || 'A');
    setStBatch(s.batch || '');
    setStPhone(s.profile?.phone || '');
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setSavingStudent(true);
    const [pRes, sRes] = await Promise.all([
      supabase
        .from('profiles')
        .update({
          full_name: stName.trim(),
          email: stEmail.trim().toLowerCase(),
          phone: stPhone.trim() || null,
        })
        .eq('id', editingStudent.user_id),
      supabase
        .from('students')
        .update({
          register_number: stRegNo.trim(),
          department: stDept.trim(),
          year: Number(stYear),
          semester: Number(stSem),
          section: stSection,
          batch: stBatch.trim(),
        })
        .eq('id', editingStudent.id),
    ]);
    setSavingStudent(false);
    if (pRes.error || sRes.error) {
      toast.error('Update Failed', pRes.error?.message || sRes.error?.message || 'Unable to save student.');
      return;
    }
    toast.success('Student Updated', `${stName.trim()} (${stRegNo.trim()}) saved.`);
    setEditingStudent(null);
    load();
  };

  if (scopeLoading || loading) return <LoadingState />;
  const depts = Array.from(new Set(students.map((s) => s.department)));
  const sections = Array.from(new Set(students.map((s) => s.section || 'A'))).sort();
  const filtered = students.filter((s) => {
    const okDept = deptFilter === 'all' || s.department === deptFilter;
    const okSec = secFilter === 'all' || (s.section || 'A') === secFilter;
    return okDept && okSec;
  });

  const columns: ColumnDef<StudentRecord, unknown>[] = [
    { accessorKey: 'register_number', header: 'Register No', cell: ({ row }) => <span className="font-mono text-mono-sm text-light-primary">{row.original.register_number}</span> },
    { id: 'name', header: 'Student Name', accessorFn: (r) => r.profile?.full_name || '' },
    { id: 'email', header: 'Email', accessorFn: (r) => r.profile?.email || '' },
    { accessorKey: 'department', header: 'Department' },
    { id: 'ys', header: 'Year / Sem', cell: ({ row }) => `Y${row.original.year} / S${row.original.semester}` },
    { accessorKey: 'section', header: 'Sec' },
    ...(canEditStudents
      ? [
          {
            id: 'edit',
            header: 'Edit',
            cell: ({ row }: { row: { original: StudentRecord } }) => (
              <button
                type="button"
                onClick={() => openEditStudent(row.original)}
                className="px-3 py-1 rounded-full border border-light-outline-variant text-label-sm text-[#3B0764] hover:border-light-primary hover:text-light-primary inline-flex items-center gap-1"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">
            {isCoordinatorScoped ? 'Assigned Team Students' : 'Student Management'}
          </h1>
          <p className="text-body-md text-light-on-surface-variant">
            {isCoordinatorScoped
              ? 'View students in your assigned teams both team-wise and as an individual list.'
              : 'Search and filter enrolled capstone students.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          {isCoordinatorScoped && (
            <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full">
              <button
                type="button"
                onClick={() => setStudentViewMode('team')}
                className={`px-3.5 py-1.5 rounded-full text-label-sm font-bold transition-colors ${
                  studentViewMode === 'team' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
                }`}
              >
                Team-wise
              </button>
              <button
                type="button"
                onClick={() => setStudentViewMode('list')}
                className={`px-3.5 py-1.5 rounded-full text-label-sm font-bold transition-colors ${
                  studentViewMode === 'list' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
                }`}
              >
                Separate List
              </button>
            </div>
          )}
          <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
            <option value="all">All Departments</option>
            {depts.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          {!isCoordinatorScoped && (
            <select value={secFilter} onChange={(e) => setSecFilter(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
              <option value="all">All Sections</option>
              {sections.map((s) => (
                <option key={s} value={s}>Section {s}</option>
              ))}
            </select>
          )}
        </div>
      </div>
      {isCoordinatorScoped && studentViewMode === 'team' ? (
        assignedTeams.length === 0 ? (
          <EmptyState icon={Users} title="No Assigned Teams" description="No teams have been assigned to you yet." />
        ) : (
          <div className="flex flex-col gap-4">
            {assignedTeams.map((t) => {
              const mems = teamMembers.filter((m) => m.team_id === t.id);
              return (
                <div key={t.id} className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFEAF4]">
                    <div className="flex items-center gap-2.5">
                      <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                        {t.team_code}
                      </span>
                      <span className="font-headline text-title-sm text-[#3B0764] font-bold">{t.team_name}</span>
                    </div>
                    <span className="text-label-sm text-[#6B6370] font-semibold">{mems.length} member(s)</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {mems.map((m) => (
                      <div key={m.id} className="p-3.5 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-label-md text-[#3B0764] font-bold truncate">
                            {m.student?.profile?.full_name || 'Student'}
                            {m.is_leader && <span className="ml-1.5 text-label-sm text-[#681B91]">(Leader)</span>}
                          </p>
                          <p className="font-mono text-mono-sm text-[#5B1682]">{m.student?.register_number}</p>
                          <p className="text-body-sm text-[#6B6370] truncate">{m.student?.profile?.email}</p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold shrink-0">
                          Sec {m.student?.section || 'A'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
      <DataTable
        data={filtered}
        columns={columns}
        searchPlaceholder="Search by register no, name, or email..."
        mobileCardRender={(s) => (
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-4 shadow-card flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-mono-sm text-light-primary font-bold">{s.register_number}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container text-label-sm">
                Sec {s.section || 'A'}
              </span>
            </div>
            <p className="text-label-lg text-light-on-surface mt-0.5">{s.profile?.full_name}</p>
            <p className="text-body-md text-light-on-surface-variant truncate">{s.profile?.email}</p>
            <div className="flex items-center justify-between gap-2 mt-1.5 pt-2 border-t border-light-outline-variant/50 text-label-sm text-light-on-surface-variant">
              <span>{s.department} &bull; Year {s.year} / Sem {s.semester}</span>
              {canEditStudents && (
                <button
                  type="button"
                  onClick={() => openEditStudent(s)}
                  className="px-2.5 py-1 rounded-full border border-light-outline-variant text-label-sm text-[#3B0764] hover:border-light-primary hover:text-light-primary inline-flex items-center gap-1"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
              )}
            </div>
          </div>
        )}
      />
      )}

      <Modal
        open={Boolean(editingStudent)}
        onClose={() => setEditingStudent(null)}
        title={`Edit Student — ${editingStudent?.register_number || ''}`}
        subtitle="Update individual student profile and academic details."
        size="lg"
      >
        <form onSubmit={handleSaveStudent} className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Full Name</label>
              <input type="text" required value={stName} onChange={(e) => setStName(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Register Number</label>
              <input type="text" required value={stRegNo} onChange={(e) => setStRegNo(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant font-mono text-mono-sm" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Email</label>
              <input type="email" required value={stEmail} onChange={(e) => setStEmail(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Phone</label>
              <input type="text" value={stPhone} onChange={(e) => setStPhone(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant font-mono text-mono-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Department</label>
              <input type="text" required value={stDept} onChange={(e) => setStDept(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Year</label>
              <input type="number" min={1} max={4} required value={stYear} onChange={(e) => setStYear(Number(e.target.value))} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Semester</label>
              <input type="number" min={1} max={8} required value={stSem} onChange={(e) => setStSem(Number(e.target.value))} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Section</label>
              <select value={stSection} onChange={(e) => setStSection(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md">
                {['A', 'B', 'C', 'D', 'E'].map((sec) => <option key={sec} value={sec}>Sec {sec}</option>)}
              </select>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-[#3B0764]">Batch</label>
            <input type="text" value={stBatch} onChange={(e) => setStBatch(e.target.value)} placeholder="e.g. 2024-2028" className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
          </div>
          <button type="submit" disabled={savingStudent} className="py-2.5 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] disabled:opacity-50">
            {savingStudent ? 'Saving...' : 'Save Student Details'}
          </button>
        </form>
      </Modal>
    </div>
  );
}

export function CoordinatorTeamManagementPage() {
  const toast = useToast();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const [rows, setRows] = useState<Array<Team & { projectCode?: string; projectTitle?: string; statusLabel: string }>>([]);
  const [allMembers, setAllMembers] = useState<TeamMemberWithStudent[]>([]);
  const [teamViewBy, setTeamViewBy] = useState<'team' | 'section' | 'roll'>('team');
  const [loading, setLoading] = useState(true);
  const [editingTeam, setEditingTeam] = useState<(Team & { projectCode?: string; projectTitle?: string }) | null>(null);
  const [teamMembersList, setTeamMembersList] = useState<TeamMemberWithStudent[]>([]);
  const [teamSupervisor, setTeamSupervisor] = useState<SupervisorAllocation | null>(null);
  const [teamReviewers, setTeamReviewers] = useState<ReviewerAllocation[]>([]);
  const [loadingTeamDetail, setLoadingTeamDetail] = useState(false);
  const [editName, setEditName] = useState('');
  const [editFinalized, setEditFinalized] = useState(false);
  const [editMaxMembers, setEditMaxMembers] = useState<number>(2);
  const [deleteTarget, setDeleteTarget] = useState<Team | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (scopeLoading) return;
    Promise.all([
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('project_allocations').select('team_id, project:projects(project_code, title)'),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))'),
    ]).then(([tRes, aRes, tmRes]) => {
      const allocMap: Record<string, { code: string; title?: string }> = {};
      ((aRes.data || []) as unknown as Array<{ team_id: string; project?: { project_code: string; title?: string } }>).forEach((a) => {
        if (a.project?.project_code) allocMap[a.team_id] = { code: a.project.project_code, title: a.project.title };
      });
      const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);
      setAllMembers(((tmRes.data || []) as TeamMemberWithStudent[]).filter((m) => allow(m.team_id)));
      setRows(
        ((tRes.data || []) as Team[])
          .filter((t) => allow(t.id))
          .map((t) => ({
            ...t,
            projectCode: allocMap[t.id]?.code,
            projectTitle: allocMap[t.id]?.title,
            statusLabel: allocMap[t.id] ? 'allocated' : 'pending',
          }))
      );
      setLoading(false);
    });
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    load();
  }, [load]);

  const openManage = async (t: Team & { projectCode?: string; projectTitle?: string }) => {
    setEditingTeam(t);
    setEditName(t.team_name);
    setEditFinalized(Boolean(t.is_finalized));
    setEditMaxMembers(t.max_members_override ?? 2);
    setLoadingTeamDetail(true);
    const [mRes, sRes, rRes] = await Promise.all([
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))').eq('team_id', t.id),
      supabase.from('supervisor_allocations').select('*, faculty:faculty(*, profile:profiles(*))').eq('team_id', t.id).maybeSingle(),
      supabase.from('reviewer_allocations').select('*, reviewer_profile:profiles!reviewer_allocations_reviewer_id_fkey(*)').eq('team_id', t.id),
    ]);
    setTeamMembersList((mRes.data || []) as TeamMemberWithStudent[]);
    setTeamSupervisor((sRes.data as SupervisorAllocation) || null);
    setTeamReviewers((rRes.data || []) as ReviewerAllocation[]);
    setLoadingTeamDetail(false);
  };

  const handleUpdateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeam) return;
    setBusy(true);
    const { error } = await supabase
      .from('teams')
      .update({
        team_name: editName.trim(),
        is_finalized: editFinalized,
        finalized_at: editFinalized ? editingTeam.finalized_at || new Date().toISOString() : null,
        ...(!isCoordinatorScoped ? { max_members_override: Math.max(2, editMaxMembers) } : {}),
      })
      .eq('id', editingTeam.id);
    setBusy(false);
    if (error) toast.error('Update Failed', error.message);
    else {
      toast.success('Team Updated');
      setEditingTeam(null);
      load();
    }
  };

  const handleDeleteTeam = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    await supabase.from('team_members').delete().eq('team_id', deleteTarget.id);
    const { error } = await supabase.from('teams').delete().eq('id', deleteTarget.id);
    setBusy(false);
    setDeleteTarget(null);
    if (error) toast.error('Delete Failed', error.message);
    else {
      toast.success('Team Deleted', `${deleteTarget.team_code} has been permanently removed.`);
      load();
    }
  };

  if (scopeLoading || loading) return <LoadingState />;

  const columns: ColumnDef<Team & { projectCode?: string; statusLabel: string }, unknown>[] = [
    { accessorKey: 'team_code', header: 'Team ID', cell: ({ row }) => <span className="font-mono text-mono-sm text-[#5B1682] font-bold">{row.original.team_code}</span> },
    { accessorKey: 'team_name', header: 'Team Name' },
    {
      id: 'finalized',
      header: 'Submission',
      cell: ({ row }) => <StatusBadge status={row.original.is_finalized ? 'finalized' : 'pending'} label={row.original.is_finalized ? 'Finalized' : 'Draft'} />,
    },
    { accessorKey: 'projectCode', header: 'Project', cell: ({ row }) => row.original.projectCode || '—' },
    {
      id: 'actions',
      header: 'Manage',
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => openManage(row.original)}
          className="px-3 py-1 rounded-full border border-light-primary text-light-primary text-label-sm hover:bg-light-primary hover:text-white inline-flex items-center gap-1"
        >
          <Settings2 className="w-3.5 h-3.5" /> Manage
        </button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Team Management</h1>
          <p className="text-body-md text-[#6B6370]">Manage student teams across sections in Team-wise, Section-wise, or Roll Number-wise view.</p>
        </div>
        <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full self-start">
          {([
            ['team', 'Team-wise'],
            ['section', 'Section-wise'],
            ['roll', 'Roll No-wise'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTeamViewBy(id)}
              className={`px-3.5 py-1.5 rounded-full text-label-sm font-bold transition-colors ${
                teamViewBy === id ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {teamViewBy === 'section' ? (
        <div className="flex flex-col gap-6">
          {['A', 'B', 'C', 'D', 'E'].map((sec) => {
            const secTeams = rows.filter((t) => (t.section || 'A') === sec);
            if (secTeams.length === 0) return null;
            return (
              <div key={sec} className="flex flex-col gap-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-headline text-title-sm text-[#3B0764] font-bold">Section {sec}</h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">
                    {secTeams.length} Team{secTeams.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {secTeams.map((t) => (
                    <div key={t.id} className="bg-white border border-[#E5E0EB] rounded-2xl p-4 shadow-card flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-mono-sm text-[#5B1682] font-bold">{t.team_code}</span>
                          <StatusBadge status={t.is_finalized ? 'finalized' : 'pending'} label={t.is_finalized ? 'Finalized' : 'Draft'} />
                        </div>
                        <p className="text-label-lg text-[#3B0764] font-bold mt-1.5">{t.team_name}</p>
                        <p className="text-label-sm text-[#6B6370] mt-1">
                          Project: <span className="font-mono text-[#3B0764] font-bold">{t.projectCode || 'Not Claimed'}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openManage(t)}
                        className="w-full py-2 px-3 rounded-full border border-light-primary text-light-primary text-label-sm hover:bg-light-primary hover:text-white transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <Settings2 className="w-3.5 h-3.5" /> Manage Team
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : teamViewBy === 'roll' ? (
        <div className="bg-white border border-[#E5E0EB] rounded-2xl shadow-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF8FC] border-b border-[#E5E0EB] text-label-sm text-[#6B6370] uppercase">
                <th className="px-4 py-3">Register No</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Sec</th>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEAF4] text-body-sm">
              {[...allMembers]
                .sort((a, b) => (a.student?.register_number || '').localeCompare(b.student?.register_number || ''))
                .map((m) => {
                  const t = rows.find((r) => r.id === m.team_id);
                  if (!t) return null;
                  return (
                    <tr key={m.id} className="hover:bg-[#FAF5FF]/40">
                      <td className="px-4 py-3 font-mono text-mono-sm font-bold text-[#681B91]">{m.student?.register_number || '—'}</td>
                      <td className="px-4 py-3 font-semibold text-[#3B0764]">
                        {m.student?.profile?.full_name || 'Student'}
                        {m.is_leader && <span className="ml-1.5 text-[11px] text-[#681B91]">(Leader)</span>}
                      </td>
                      <td className="px-4 py-3 font-bold text-[#5B1682]">{m.student?.section || t.section || 'A'}</td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-bold text-[#681B91]">{t.team_code}</span>
                        <span className="text-[#6B6370] ml-1.5">— {t.team_name}</span>
                      </td>
                      <td className="px-4 py-3 font-mono text-mono-sm text-[#3B0764]">{t.projectCode || 'Not Claimed'}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openManage(t)}
                          className="px-3 py-1 rounded-full border border-light-primary text-light-primary text-label-sm hover:bg-light-primary hover:text-white inline-flex items-center gap-1"
                        >
                          <Settings2 className="w-3.5 h-3.5" /> Manage
                        </button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      ) : (
      <DataTable
        data={rows}
        columns={columns}
        searchPlaceholder="Search teams..."
        mobileCardRender={(t) => (
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col justify-between gap-3 h-full">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-mono-sm text-[#5B1682] font-bold">{t.team_code}</span>
                <StatusBadge status={t.is_finalized ? 'finalized' : 'pending'} label={t.is_finalized ? 'Finalized' : 'Draft'} />
              </div>
              <p className="text-label-lg text-[#3B0764] mt-1.5">{t.team_name}</p>
              <p className="text-body-md text-[#6B6370]">
                {t.department}
              </p>
              <p className="text-label-sm text-[#6B6370] mt-2 pt-2 border-t border-light-outline-variant/50">
                Project: <span className="font-mono text-[#3B0764] font-bold">{t.projectCode || 'Not Claimed'}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => openManage(t)}
              className="w-full py-2 px-3 rounded-full border border-light-primary text-light-primary text-label-sm hover:bg-light-primary hover:text-white transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <Settings2 className="w-3.5 h-3.5" /> Manage Team
            </button>
          </div>
        )}
      />
      )}

      <Modal
        open={Boolean(editingTeam)}
        onClose={() => setEditingTeam(null)}
        title={`Manage Team — ${editingTeam?.team_code || ''}`}
        subtitle={editingTeam?.projectCode ? `Project: ${editingTeam.projectCode}${editingTeam.projectTitle ? ` • ${editingTeam.projectTitle}` : ''}` : 'No project claimed yet'}
        size="lg"
      >
        {editingTeam && (
          <div className="flex flex-col gap-5">
            {/* Project ID, Members & Assigned Panel */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="p-3.5 rounded-xl bg-[#F9F6FB] border border-[#E5E0EB]">
                <p className="text-label-sm text-[#6B6370] uppercase font-bold">Project &amp; Panel</p>
                <div className="mt-2 flex flex-col gap-1.5 text-body-md">
                  <p className="text-[#3B0764]">
                    <span className="text-[#6B6370]">Project ID:</span>{' '}
                    <span className="font-mono font-bold text-[#5B1682]">{editingTeam.projectCode || 'Not Claimed'}</span>
                  </p>
                  <p className="text-[#3B0764]">
                    <span className="text-[#6B6370]">Supervisor:</span>{' '}
                    <span className="font-semibold">{teamSupervisor?.faculty?.profile?.full_name || 'Unassigned'}</span>
                  </p>
                  {teamReviewers.length === 0 ? (
                    <p className="text-[#6B6370]">Reviewers: Unassigned</p>
                  ) : (
                    teamReviewers.map((r) => (
                      <p key={r.id} className="text-[#3B0764]">
                        <span className="text-[#6B6370] capitalize">{r.reviewer_type} Reviewer:</span>{' '}
                        <span className="font-semibold">{r.reviewer_profile?.full_name || 'Assigned'}</span>
                      </p>
                    ))
                  )}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F9F6FB] border border-[#E5E0EB]">
                <p className="text-label-sm text-[#6B6370] uppercase font-bold">
                  Team Members ({loadingTeamDetail ? '...' : teamMembersList.length})
                </p>
                {loadingTeamDetail ? (
                  <p className="text-body-md text-[#6B6370] mt-2">Loading members...</p>
                ) : teamMembersList.length === 0 ? (
                  <p className="text-body-md text-[#6B6370] mt-2">No members in this team.</p>
                ) : (
                  <div className="mt-2 flex flex-col gap-1.5">
                    {teamMembersList.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-2 text-body-md">
                        <span className="text-[#3B0764] font-medium truncate">
                          {m.student?.profile?.full_name || m.student?.register_number || 'Student'}
                          {m.is_leader && <span className="ml-1.5 text-label-sm text-[#681B91] font-bold">(Leader)</span>}
                        </span>
                        <span className="font-mono text-label-sm text-[#5B1682] shrink-0">
                          {m.student?.register_number || '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <form onSubmit={handleUpdateTeam} className="flex flex-col gap-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-[#3B0764]">Team Name</label>
                  <input type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} className="px-3.5 py-2 rounded-lg border border-light-outline-variant text-body-md" />
                </div>
                {!isCoordinatorScoped && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-[#3B0764]">Max Team Size (Admin Override)</label>
                    <input
                      type="number"
                      min={2}
                      max={6}
                      value={editMaxMembers}
                      onChange={(e) => setEditMaxMembers(Math.max(2, Number(e.target.value) || 2))}
                      className="px-3.5 py-2 rounded-lg border border-light-outline-variant font-mono text-body-md"
                    />
                  </div>
                )}
                <label className="p-3 rounded-lg border border-light-outline-variant bg-[#F9F6FB] flex items-center justify-between cursor-pointer self-end">
                  <span className="text-label-md text-[#3B0764]">Finalized</span>
                  <input type="checkbox" checked={editFinalized} onChange={(e) => setEditFinalized(e.target.checked)} className="w-4 h-4 text-light-primary rounded" />
                </label>
              </div>
              <button type="submit" disabled={busy} className="py-2.5 px-4 rounded-full bg-light-primary text-white text-label-md hover:bg-[#521373]">
                {busy ? 'Saving...' : 'Save Team Changes'}
              </button>
            </form>

            <div className="rounded-xl bg-[#FEE2E2]/60 border border-[#FECACA] p-4 flex flex-col gap-2.5">
              <div className="flex items-center gap-2 text-[#991B1B] font-bold text-label-md">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Danger Zone — Permanent Team Deletion</span>
              </div>
              <p className="text-body-md text-[#991B1B]/90">
                Deleting this team removes its member links and draft/finalized roster. This action cannot be undone.
              </p>
              <button
                type="button"
                onClick={() => {
                  const target = editingTeam;
                  setEditingTeam(null);
                  setDeleteTarget(target);
                }}
                className="self-start px-4 py-2 rounded-full bg-[#BA1A1A] text-white text-label-sm font-bold inline-flex items-center gap-1.5 hover:bg-[#93000A]"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Team
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteTeam}
        loading={busy}
        variant="danger"
        title="Confirm Permanent Team Deletion"
        message={`Are you sure you want to permanently delete "${deleteTarget?.team_name}" (${deleteTarget?.team_code})? All member associations for this team will be removed.`}
        confirmLabel="Yes, Delete Team"
      />
    </div>
  );
}

interface FacultyWithRoles extends FacultyRecord {
  roles: PortalRole[];
}

const FACULTY_ROLE_PILLS: Array<{ role: 'reviewer' | 'supervisor' | 'coordinator' | 'super_coordinator' | 'admin'; label: string }> = [
  { role: 'reviewer', label: 'Reviewer' },
  { role: 'supervisor', label: 'Supervisor' },
  { role: 'coordinator', label: 'Coordinator' },
  { role: 'super_coordinator', label: 'Super Coordinator' },
  { role: 'admin', label: 'Administrator' },
];

export function CoordinatorFacultyManagementPage() {
  const { user, activeRole } = useAuth();
  const toast = useToast();
  const [faculty, setFaculty] = useState<FacultyWithRoles[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [assignFaculty, setAssignFaculty] = useState<FacultyWithRoles | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [assignAs, setAssignAs] = useState<'supervisor' | 'internal'>('internal');
  const [assigning, setAssigning] = useState(false);

  const [editingFaculty, setEditingFaculty] = useState<FacultyWithRoles | null>(null);
  const [facName, setFacName] = useState('');
  const [facEmail, setFacEmail] = useState('');
  const [facEmpId, setFacEmpId] = useState('');
  const [facDept, setFacDept] = useState('');
  const [facDesig, setFacDesig] = useState('');
  const [facPhone, setFacPhone] = useState('');
  const [facMaxTeams, setFacMaxTeams] = useState(5);
  const [savingFaculty, setSavingFaculty] = useState(false);

  const openEditFaculty = (f: FacultyWithRoles) => {
    setEditingFaculty(f);
    setFacName(f.profile?.full_name || '');
    setFacEmail(f.profile?.email || '');
    setFacEmpId(f.employee_id || '');
    setFacDept(f.department || 'IT');
    setFacDesig(f.designation || 'Assistant Professor');
    setFacPhone(f.profile?.phone || '');
    setFacMaxTeams(f.max_teams || 5);
  };

  const handleSaveFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFaculty) return;
    setSavingFaculty(true);
    const [pRes, fRes] = await Promise.all([
      supabase
        .from('profiles')
        .update({
          full_name: facName.trim(),
          email: facEmail.trim().toLowerCase(),
          phone: facPhone.trim() || null,
        })
        .eq('id', editingFaculty.user_id),
      supabase
        .from('faculty')
        .update({
          employee_id: facEmpId.trim(),
          department: facDept.trim(),
          designation: facDesig.trim(),
          max_teams: Number(facMaxTeams),
        })
        .eq('id', editingFaculty.id),
    ]);
    setSavingFaculty(false);
    if (pRes.error || fRes.error) {
      toast.error('Update Failed', pRes.error?.message || fRes.error?.message || 'Unable to save faculty.');
      return;
    }
    toast.success('Faculty Updated', `${facName.trim()} (${facEmpId.trim()}) saved.`);
    setEditingFaculty(null);
    load(true);
  };

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const [facRes, roleRes, teamRes] = await Promise.all([
      supabase.from('faculty').select('*, profile:profiles(*)').order('employee_id'),
      supabase.from('user_roles').select('user_id, role, is_active').eq('is_active', true),
      supabase.from('teams').select('*').order('team_code'),
    ]);

    const roleMap: Record<string, PortalRole[]> = {};
    ((roleRes.data || []) as Array<{ user_id: string; role: PortalRole }>).forEach((r) => {
      if (!roleMap[r.user_id]) roleMap[r.user_id] = [];
      if (!roleMap[r.user_id].includes(r.role)) roleMap[r.user_id].push(r.role);
    });

    setFaculty(
      ((facRes.data || []) as FacultyRecord[]).map((f) => ({
        ...f,
        roles: roleMap[f.user_id] || ['reviewer'],
      }))
    );
    setTeams((teamRes.data || []) as Team[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleRole = async (row: FacultyWithRoles, roleToToggle: 'reviewer' | 'supervisor' | 'coordinator' | 'super_coordinator' | 'admin') => {
    const hasIt = row.roles.includes(roleToToggle);
    if (roleToToggle === 'reviewer' && hasIt && row.roles.length === 1) {
      toast.warning('Base Role Required', 'Every faculty member must retain at least one active role.');
      return;
    }

    const key = `${row.user_id}-${roleToToggle}`;
    setBusyKey(key);

    if (hasIt) {
      const { error } = await supabase
        .from('user_roles')
        .delete()
        .eq('user_id', row.user_id)
        .eq('role', roleToToggle);
      setBusyKey(null);
      if (error) toast.error('Role Update Failed', error.message);
      else {
        setFaculty((prev) =>
          prev.map((f) =>
            f.user_id === row.user_id
              ? { ...f, roles: f.roles.filter((r) => r !== roleToToggle) }
              : f
          )
        );
        void logActivity({
          actorId: user?.id,
          actorRole: activeRole || 'admin',
          action: 'faculty_role_removed',
          entityType: 'user_roles',
          entityId: row.user_id,
          details: { role: roleToToggle, faculty: row.profile?.full_name || row.employee_id },
        });
        toast.success('Role Removed', `Removed ${roleToToggle} from ${row.profile?.full_name || row.employee_id}.`);
        void load(true);
      }
    } else {
      const { error } = await supabase
        .from('user_roles')
        .upsert({ user_id: row.user_id, role: roleToToggle, is_active: true }, { onConflict: 'user_id,role' });
      if (!error && roleToToggle === 'coordinator') {
        await supabase
          .from('coordinators')
          .upsert({ user_id: row.user_id, department: row.department }, { onConflict: 'user_id' });
      }
      setBusyKey(null);
      if (error) toast.error('Role Assignment Failed', error.message);
      else {
        setFaculty((prev) =>
          prev.map((f) =>
            f.user_id === row.user_id && !f.roles.includes(roleToToggle)
              ? { ...f, roles: [...f.roles, roleToToggle] }
              : f
          )
        );
        void logActivity({
          actorId: user?.id,
          actorRole: activeRole || 'admin',
          action: 'faculty_role_assigned',
          entityType: 'user_roles',
          entityId: row.user_id,
          details: { role: roleToToggle, faculty: row.profile?.full_name || row.employee_id },
        });
        toast.success('Role Assigned', `${row.profile?.full_name || row.employee_id} now has ${roleToToggle}.`);
        void load(true);
      }
    }
  };

  const openAssignModal = (row: FacultyWithRoles) => {
    setAssignFaculty(row);
    setSelectedTeamId(teams[0]?.id || '');
    setAssignAs(row.roles.includes('supervisor') ? 'supervisor' : 'internal');
  };

  const handleAssignToTeam = async () => {
    if (!assignFaculty || !selectedTeamId || !user) return;
    setAssigning(true);
    if (assignAs === 'supervisor') {
      const { error } = await supabase
        .from('supervisor_allocations')
        .upsert({ team_id: selectedTeamId, faculty_id: assignFaculty.id, assigned_by: user.id }, { onConflict: 'team_id' });
      setAssigning(false);
      if (error) toast.error('Assignment Failed', error.message);
      else {
        toast.success('Supervisor Assigned', `${assignFaculty.profile?.full_name} assigned to team.`);
        setAssignFaculty(null);
      }
    } else {
      const { error } = await supabase.from('reviewer_allocations').upsert(
        { team_id: selectedTeamId, reviewer_id: assignFaculty.user_id, reviewer_type: assignAs, assigned_by: user.id },
        { onConflict: 'team_id,reviewer_id,reviewer_type' }
      );
      setAssigning(false);
      if (error) toast.error('Assignment Failed', error.message);
      else {
        toast.success('Reviewer Assigned', `${assignFaculty.profile?.full_name} assigned as ${assignAs} reviewer.`);
        setAssignFaculty(null);
      }
    }
  };

  if (loading) return <LoadingState />;

  const columns: ColumnDef<FacultyWithRoles, unknown>[] = [
    { accessorKey: 'employee_id', header: 'Faculty ID', cell: ({ row }) => <span className="font-mono text-mono-sm text-light-primary">{row.original.employee_id}</span> },
    { id: 'name', header: 'Name', accessorFn: (r) => r.profile?.full_name || '' },
    { id: 'email', header: 'Email', accessorFn: (r) => r.profile?.email || '' },
    { accessorKey: 'department', header: 'Dept' },
    {
      id: 'roles',
      header: 'Roles (Click to Toggle)',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          {FACULTY_ROLE_PILLS.map(({ role, label }) => {
            const active = row.original.roles.includes(role);
            return (
              <button
                key={role}
                type="button"
                disabled={busyKey === `${row.original.user_id}-${role}`}
                onClick={() => toggleRole(row.original, role)}
                className={`px-3 py-1 rounded-full text-label-sm inline-flex items-center gap-1 transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container text-light-on-surface-variant hover:bg-light-surface-container-high'
                }`}
              >
                {active ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                {label}
              </button>
            );
          })}
        </div>
      ),
    },
    {
      id: 'team',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditFaculty(row.original)}
            className="px-2.5 py-1.5 rounded-full border border-light-outline-variant text-label-sm text-[#3B0764] hover:border-light-primary hover:text-light-primary inline-flex items-center gap-1"
          >
            <Edit3 className="w-3.5 h-3.5" /> Edit
          </button>
          <button
            type="button"
            onClick={() => openAssignModal(row.original)}
            className="px-3 py-1.5 rounded-full border border-light-primary text-light-primary text-label-sm hover:bg-light-primary hover:text-light-on-primary inline-flex items-center gap-1"
          >
            <Users className="w-3.5 h-3.5" /> Assign Team
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Faculty Management &amp; Role Assignment</h1>
        <p className="text-body-md text-light-on-surface-variant">
          Click any role pill to grant or revoke roles, or assign faculty directly to a team.
        </p>
      </div>

      <DataTable
        data={faculty}
        columns={columns}
        searchPlaceholder="Search faculty by ID, name, or email..."
        mobileCardRender={(f) => (
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col justify-between gap-3.5 h-full">
            <div>
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-headline text-title-md text-light-on-surface leading-snug">
                  {f.profile?.full_name || f.employee_id}
                </h2>
                <span className="font-mono text-label-sm text-light-primary bg-light-surface-container px-2 py-0.5 rounded shrink-0">
                  {f.employee_id}
                </span>
              </div>
              <p className="text-body-md text-light-on-surface-variant truncate mt-0.5">{f.profile?.email}</p>

              {/* Pill Toggle Buttons matching reference */}
              <div className="flex flex-wrap gap-2 mt-4">
                {FACULTY_ROLE_PILLS.map(({ role, label }) => {
                  const active = f.roles.includes(role);
                  return (
                    <button
                      key={role}
                      type="button"
                      disabled={busyKey === `${f.user_id}-${role}`}
                      onClick={() => toggleRole(f, role)}
                      className={`px-3.5 py-1.5 rounded-full text-label-md inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-light-primary text-light-on-primary shadow-sm'
                          : 'bg-[#F3EFF6] text-light-on-surface-variant hover:bg-light-surface-container-high hover:text-light-on-surface'
                      }`}
                    >
                      {active ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-light-outline-variant/60 flex items-center justify-between gap-2">
              <span className="text-label-sm text-light-on-surface-variant truncate">{f.department}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditFaculty(f)}
                  className="px-3 py-1.5 rounded-full border border-light-outline-variant text-label-sm text-[#3B0764] hover:border-light-primary hover:text-light-primary inline-flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => openAssignModal(f)}
                  className="px-3 py-1.5 rounded-full border border-light-primary/40 text-light-primary text-label-sm hover:bg-light-primary hover:text-light-on-primary transition-colors inline-flex items-center gap-1"
                >
                  <Users className="w-3.5 h-3.5" />
                  Assign
                </button>
              </div>
            </div>
          </div>
        )}
      />

      <Modal
        open={Boolean(assignFaculty)}
        onClose={() => setAssignFaculty(null)}
        title="Assign Faculty to Team"
        subtitle={assignFaculty ? `${assignFaculty.profile?.full_name} (${assignFaculty.employee_id})` : undefined}
        size="md"
        footer={
          <button
            type="button"
            disabled={assigning || !selectedTeamId}
            onClick={handleAssignToTeam}
            className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] disabled:opacity-50"
          >
            {assigning ? 'Assigning...' : 'Confirm Assignment'}
          </button>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-label-lg text-light-on-surface">1. Assignment Role</span>
            <div className="flex flex-wrap gap-2">
              {assignFaculty?.roles.includes('supervisor') && (
                <button
                  type="button"
                  onClick={() => setAssignAs('supervisor')}
                  className={`px-3.5 py-1.5 rounded-full text-label-md border ${
                    assignAs === 'supervisor'
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'bg-light-surface border-light-outline-variant text-light-on-surface'
                  }`}
                >
                  Supervisor
                </button>
              )}
              {assignFaculty?.roles.includes('reviewer') && (
                <>
                  <button
                    type="button"
                    onClick={() => setAssignAs('internal')}
                    className={`px-3.5 py-1.5 rounded-full text-label-md border ${
                      assignAs === 'internal'
                        ? 'bg-light-primary text-light-on-primary border-light-primary'
                        : 'bg-light-surface border-light-outline-variant text-light-on-surface'
                    }`}
                  >
                    Reviewer
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-label-lg text-light-on-surface">2. Select Team Card</span>
            {teams.length === 0 ? (
              <p className="text-body-md text-warning">No teams exist yet. Create a team in Team Management first.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto">
                {teams.map((t) => {
                  const selected = selectedTeamId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTeamId(t.id)}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'border-light-primary bg-light-primary-container/50'
                          : 'border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low'
                      }`}
                    >
                      <span className="font-mono text-label-sm text-light-primary block">{t.team_code}</span>
                      <span className="text-label-md text-light-on-surface block truncate">{t.team_name}</span>
                      <span className="text-label-sm text-light-on-surface-variant">{t.department}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(editingFaculty)}
        onClose={() => setEditingFaculty(null)}
        title={`Edit Faculty — ${editingFaculty?.employee_id || ''}`}
        subtitle="Update individual faculty profile and department details."
        size="lg"
      >
        <form onSubmit={handleSaveFaculty} className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Full Name</label>
              <input type="text" required value={facName} onChange={(e) => setFacName(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Employee ID</label>
              <input type="text" required value={facEmpId} onChange={(e) => setFacEmpId(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant font-mono text-mono-sm" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Email</label>
              <input type="email" required value={facEmail} onChange={(e) => setFacEmail(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Phone</label>
              <input type="text" value={facPhone} onChange={(e) => setFacPhone(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant font-mono text-mono-sm" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Department</label>
              <input type="text" required value={facDept} onChange={(e) => setFacDept(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Designation</label>
              <input type="text" required value={facDesig} onChange={(e) => setFacDesig(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Max Teams</label>
              <input type="number" min={1} max={20} required value={facMaxTeams} onChange={(e) => setFacMaxTeams(Number(e.target.value))} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
          </div>
          <button type="submit" disabled={savingFaculty} className="py-2.5 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] disabled:opacity-50">
            {savingFaculty ? 'Saving...' : 'Save Faculty Details'}
          </button>
        </form>
      </Modal>
    </div>
  );
}

export function CoordinatorTeamsWithoutProjectsPage() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [deptFilter, setDeptFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('project_allocations').select('team_id'),
    ]).then(([tRes, aRes]) => {
      const claimed = new Set(((aRes.data || []) as Array<Pick<ProjectAllocation, 'team_id'>>).map((a) => a.team_id));
      setTeams(((tRes.data || []) as Team[]).filter((t) => !claimed.has(t.id)));
      setLoading(false);
    });
  }, []);

  if (loading) return <LoadingState />;
  const depts = Array.from(new Set(teams.map((t) => t.department)));
  const filtered = deptFilter === 'all' ? teams : teams.filter((t) => t.department === deptFilter);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Teams Without Projects</h1>
          <p className="text-body-md text-light-on-surface-variant">Teams pending project selection or coordinator assignment.</p>
        </div>
        <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md self-start">
          <option value="all">All Departments</option>
          {depts.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
      </div>
      {filtered.length === 0 ? (
        <EmptyState title="All Teams Allocated" description="Every team has an active project allocation." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((t) => (
            <div key={t.id} className="bg-light-surface border border-light-outline-variant rounded-xl p-4 shadow-card flex items-center justify-between">
              <div>
                <span className="font-mono text-mono-sm text-light-primary">{t.team_code}</span>
                <p className="text-label-lg text-light-on-surface mt-1">{t.team_name}</p>
                <p className="text-body-md text-light-on-surface-variant">{t.department}</p>
              </div>
              <StatusBadge status="pending" label="Unallocated" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

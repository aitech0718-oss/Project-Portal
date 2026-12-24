import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Users, Eye, AlertTriangle, Download } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { exportToExcel, exportPrintPdf } from '@/services/exportService';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Team, ProjectAllocation, TeamMemberWithStudent, ReviewSubmission } from '@/types/database';
import type { ColumnDef } from '@tanstack/react-table';

interface TeamRow extends Team {
  projectTitle?: string;
  projectCode?: string;
  allocationStatus?: string;
}

export function SupervisorMyTeamsPage() {
  const { faculty } = useAuth();
  const navigate = useNavigate();
  const [rows, setRows] = useState<TeamRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!faculty) {
        setLoading(false);
        return;
      }
      const { data: allocs } = await supabase.from('supervisor_allocations').select('team:teams(*)').eq('faculty_id', faculty.id);
      const teams = ((allocs || []) as unknown as Array<{ team: Team }>).map((a) => a.team).filter(Boolean);
      const ids = teams.map((t) => t.id);

      let projMap: Record<string, ProjectAllocation> = {};
      if (ids.length) {
        const { data: pAllocs } = await supabase.from('project_allocations').select('*, project:projects(*)').in('team_id', ids);
        ((pAllocs || []) as ProjectAllocation[]).forEach((pa) => {
          projMap[pa.team_id] = pa;
        });
      }

      setRows(
        teams.map((t) => ({
          ...t,
          projectTitle: projMap[t.id]?.project?.title,
          projectCode: projMap[t.id]?.project?.project_code,
          allocationStatus: projMap[t.id] ? 'allocated' : 'unallocated',
        }))
      );
      setLoading(false);
    };
    load();
  }, [faculty]);

  const columns: ColumnDef<TeamRow, unknown>[] = [
    { accessorKey: 'team_code', header: 'Team ID', cell: ({ row }) => <span className="font-mono text-mono-sm text-light-primary">{row.original.team_code}</span> },
    { accessorKey: 'team_name', header: 'Team Name' },
    { accessorKey: 'department', header: 'Department' },
    {
      accessorKey: 'projectTitle',
      header: 'Project',
      cell: ({ row }) => row.original.projectTitle || <span className="text-light-outline">Not Claimed</span>,
    },
    {
      accessorKey: 'allocationStatus',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.allocationStatus || 'unallocated'} />,
    },
    {
      id: 'actions',
      header: 'Details',
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => navigate(`/supervisor/team-details/${row.original.id}`)}
          className="px-3 py-1.5 rounded border border-light-outline-variant text-label-md text-light-primary hover:bg-light-surface-container inline-flex items-center gap-1"
        >
          <Eye className="w-3.5 h-3.5" /> View
        </button>
      ),
    },
  ];

  if (loading) return <LoadingState message="Loading assigned teams..." />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">My Teams</h1>
          <p className="text-body-md text-[#6B6370]">All capstone teams assigned under your supervision.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() =>
              exportToExcel(
                'supervisor-my-teams',
                'Supervised Teams',
                ['Team ID', 'Team Name', 'Department', 'Project Code', 'Project Title', 'Allocation Status'],
                rows.map((r) => [
                  r.team_code,
                  r.team_name,
                  r.department,
                  r.projectCode || '—',
                  r.projectTitle || 'Not Claimed',
                  (r.allocationStatus || 'unallocated').toUpperCase(),
                ])
              )
            }
            className="px-3.5 py-2 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() =>
              exportPrintPdf(
                'Supervised Teams Report',
                `Total Teams: ${rows.length}`,
                ['Team ID', 'Team Name', 'Department', 'Project', 'Status'],
                rows.map((r) => [
                  r.team_code,
                  r.team_name,
                  r.department,
                  r.projectTitle || 'Not Claimed',
                  (r.allocationStatus || 'unallocated').toUpperCase(),
                ])
              )
            }
            className="px-3.5 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>
      {(() => {
        const sorted = [...rows].sort((a, b) => a.team_code.localeCompare(b.team_code));
        const grouped = new Map<string, TeamRow[]>();
        sorted.forEach((r) => {
          const key = `${r.department || 'IT'} ${r.section || 'A'}`;
          if (!grouped.has(key)) grouped.set(key, []);
          grouped.get(key)!.push(r);
        });
        const sections = Array.from(grouped.entries()).sort((a, b) => a[0].localeCompare(b[0]));
        if (sections.length === 0) {
          return <EmptyState icon={Users} title="No Assigned Teams" description="No capstone teams are assigned under your supervision yet." />;
        }
        return (
          <div className="flex flex-col gap-6">
            {sections.map(([secLabel, secRows]) => (
              <div key={secLabel} className="flex flex-col gap-3">
                <h2 className="font-headline text-title-sm text-[#3B0764] font-bold tracking-wide px-1">{secLabel}</h2>
                <div className="flex flex-col gap-2.5">
                  {secRows.map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-mono-sm font-bold text-[#681B91]">{r.team_code}</span>
                          <span className="text-label-lg text-[#3B0764] font-semibold">
                            — {r.projectCode ? `${r.projectCode} - ${r.projectTitle}` : r.team_name}
                          </span>
                        </div>
                        <p className="text-body-sm text-[#6B6370] mt-0.5">
                          Team: {r.team_name} &bull; Dept: {r.department}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge status={r.allocationStatus || 'unallocated'} />
                        <button
                          type="button"
                          onClick={() => navigate(`/supervisor/team-details/${r.id}`)}
                          className="px-3.5 py-1.5 rounded-full border border-[#D9D2E3] text-label-md text-[#681B91] font-semibold hover:bg-[#FAF5FF] inline-flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        );
      })()}
    </div>
  );
}

export function SupervisorTeamDetailsPage() {
  const { teamId } = useParams();
  const { faculty } = useAuth();
  const navigate = useNavigate();

  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedId, setSelectedId] = useState(teamId || '');
  const [team, setTeam] = useState<Team | null>(null);
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);
  const [projectAlloc, setProjectAlloc] = useState<ProjectAllocation | null>(null);
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!faculty) return;
    supabase
      .from('supervisor_allocations')
      .select('team:teams(*)')
      .eq('faculty_id', faculty.id)
      .then(({ data }) => {
        const list = ((data || []) as unknown as Array<{ team: Team }>).map((d) => d.team).filter(Boolean);
        setTeams(list);
        if (!selectedId && list.length > 0) setSelectedId(list[0].id);
        setLoading(false);
      });
  }, [faculty, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    Promise.all([
      supabase.from('teams').select('*').eq('id', selectedId).maybeSingle(),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))').eq('team_id', selectedId),
      supabase.from('project_allocations').select('*, project:projects(*)').eq('team_id', selectedId).maybeSingle(),
      supabase.from('review_submissions').select('*').eq('team_id', selectedId).order('stage'),
    ]).then(([tRes, mRes, pRes, sRes]) => {
      setTeam((tRes.data as Team) || null);
      setMembers((mRes.data || []) as TeamMemberWithStudent[]);
      setProjectAlloc((pRes.data as ProjectAllocation) || null);
      setSubmissions((sRes.data || []) as ReviewSubmission[]);
    });
  }, [selectedId]);

  if (loading) return <LoadingState />;
  if (teams.length === 0) return <EmptyState icon={Users} title="No Assigned Teams" description="You have no supervised teams yet." />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Team Details</h1>
          <p className="text-body-md text-light-on-surface-variant">Inspect student roster, project status, and review submissions.</p>
        </div>
        <select
          value={selectedId}
          onChange={(e) => {
            setSelectedId(e.target.value);
            navigate(`/supervisor/team-details/${e.target.value}`);
          }}
          className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md"
        >
          {teams.map((t) => (
            <option key={t.id} value={t.id}>{t.team_code} — {t.team_name}</option>
          ))}
        </select>
      </div>

      {team && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-4">
            <div>
              <span className="font-mono text-mono-sm text-light-primary bg-light-primary-container px-2 py-0.5 rounded">{team.team_code}</span>
              <h2 className="font-headline text-title-md text-light-on-surface mt-2">{team.team_name}</h2>
              <p className="text-body-md text-light-on-surface-variant">{team.department}</p>
            </div>
            <div className="pt-3 border-t border-light-outline-variant">
              <h3 className="text-label-lg text-light-on-surface mb-2">Project Information</h3>
              {projectAlloc?.project ? (
                <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant">
                  <p className="font-mono text-mono-sm text-light-primary">{projectAlloc.project.project_code}</p>
                  <p className="text-label-lg text-light-on-surface mt-1">{projectAlloc.project.title}</p>
                  <p className="text-body-md text-light-on-surface-variant mt-1">{projectAlloc.project.description}</p>
                </div>
              ) : (
                <p className="text-body-md text-warning">No project claimed yet.</p>
              )}
            </div>
            <div className="pt-3 border-t border-light-outline-variant">
              <h3 className="text-label-lg text-light-on-surface mb-2">Submission History ({submissions.length})</h3>
              {submissions.length === 0 ? (
                <p className="text-body-md text-light-on-surface-variant">No PDFs uploaded yet.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {submissions.map((s) => (
                    <div key={s.id} className="p-2.5 rounded border border-light-outline-variant flex items-center justify-between">
                      <span className="text-body-md">Stage {s.stage}: {s.file_name}</span>
                      <StatusBadge status={s.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card">
            <h3 className="font-headline text-title-md text-light-on-surface mb-3">Students ({members.length})</h3>
            <div className="flex flex-col gap-2.5">
              {members.map((m) => (
                <div key={m.id} className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant/60">
                  <div className="flex items-center justify-between">
                    <p className="text-label-lg text-light-on-surface">{m.student?.profile?.full_name}</p>
                    {m.is_leader && <StatusBadge status="active" label="Leader" />}
                  </div>
                  <p className="font-mono text-mono-sm text-light-primary">{m.student?.register_number}</p>
                  <p className="text-body-md text-light-on-surface-variant">{m.student?.profile?.email}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SupervisorTeamsWithoutProjectsPage() {
  const { faculty } = useAuth();
  const [teams, setTeams] = useState<Array<Team & { membersCount: number }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!faculty) {
        setLoading(false);
        return;
      }
      const { data: allocs } = await supabase.from('supervisor_allocations').select('team:teams(*)').eq('faculty_id', faculty.id);
      const list = ((allocs || []) as unknown as Array<{ team: Team }>).map((a) => a.team).filter(Boolean);
      const ids = list.map((t) => t.id);

      let claimedSet = new Set<string>();
      if (ids.length) {
        const { data: pa } = await supabase.from('project_allocations').select('team_id').in('team_id', ids);
        claimedSet = new Set(((pa || []) as Array<{ team_id: string }>).map((x) => x.team_id));
      }

      const unallocated = list.filter((t) => !claimedSet.has(t.id));
      setTeams(unallocated.map((t) => ({ ...t, membersCount: 0 })));
      setLoading(false);
    };
    load();
  }, [faculty]);

  if (loading) return <LoadingState message="Checking project allocations..." />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Teams Without Projects</h1>
        <p className="text-body-md text-light-on-surface-variant">Supervised teams that have not yet claimed or been allotted a project.</p>
      </div>
      {teams.length === 0 ? (
        <EmptyState icon={AlertTriangle} title="All Supervised Teams Have Projects" description="Every team assigned to you has an active project allocation." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {teams.map((t) => (
            <div key={t.id} className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex items-center justify-between">
              <div>
                <span className="font-mono text-mono-sm text-light-primary">{t.team_code}</span>
                <h2 className="font-headline text-title-md text-light-on-surface mt-1">{t.team_name}</h2>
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

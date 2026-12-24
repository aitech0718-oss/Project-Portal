import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, ClipboardCheck, Download, Eye, Mail, Users } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { exportToExcel, exportPrintPdf } from '@/services/exportService';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Team, ProjectAllocation, ReviewSchedule, ReviewMarks, TeamMemberWithStudent } from '@/types/database';
import type { ColumnDef } from '@tanstack/react-table';

interface ReviewerTeamRow extends Team {
  projectTitle?: string;
  projectCode?: string;
  allocationStatus?: string;
  reviewerType?: 'internal' | 'external';
}

export function ReviewerAllottedTeamsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [rows, setRows] = useState<ReviewerTeamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewingTeam, setViewingTeam] = useState<ReviewerTeamRow | null>(null);
  const [viewingMembers, setViewingMembers] = useState<TeamMemberWithStudent[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  const openTeamModal = async (t: ReviewerTeamRow) => {
    setViewingTeam(t);
    setLoadingMembers(true);
    const { data } = await supabase
      .from('team_members')
      .select('*, student:students(*, profile:profiles(*))')
      .eq('team_id', t.id);
    setViewingMembers((data || []) as TeamMemberWithStudent[]);
    setLoadingMembers(false);
  };

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from('reviewer_allocations')
      .select('reviewer_type, team:teams(*)')
      .eq('reviewer_id', user.id);

    const uniqueMap = new Map<string, { team: Team; reviewerType: 'internal' | 'external' }>();
    ((data || []) as unknown as Array<{ reviewer_type: 'internal' | 'external'; team: Team | null }>).forEach((r) => {
      if (r.team && r.team.is_finalized) {
        uniqueMap.set(r.team.id, { team: r.team, reviewerType: r.reviewer_type });
      }
    });

    const teams = Array.from(uniqueMap.values());
    const ids = teams.map((x) => x.team.id);
    const projMap: Record<string, ProjectAllocation> = {};
    if (ids.length > 0) {
      const { data: pAllocs } = await supabase.from('project_allocations').select('*, project:projects(*)').in('team_id', ids);
      ((pAllocs || []) as ProjectAllocation[]).forEach((pa) => {
        projMap[pa.team_id] = pa;
      });
    }

    setRows(
      teams.map(({ team, reviewerType }) => ({
        ...team,
        reviewerType,
        projectTitle: projMap[team.id]?.project?.title,
        projectCode: projMap[team.id]?.project?.project_code,
        allocationStatus: projMap[team.id] ? 'allocated' : 'unallocated',
      }))
    );
    setLoading(false);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['reviewer_allocations', 'teams', 'project_allocations'], load);

  const columns: ColumnDef<ReviewerTeamRow, unknown>[] = [
    { accessorKey: 'team_code', header: 'Team ID', cell: ({ row }) => <span className="font-mono text-mono-sm font-bold text-[#5B1682]">{row.original.team_code}</span> },
    { accessorKey: 'team_name', header: 'Team Name', cell: ({ row }) => <span className="font-semibold text-[#3B0764]">{row.original.team_name}</span> },
    { accessorKey: 'department', header: 'Department' },
    {
      accessorKey: 'projectTitle',
      header: 'Project',
      cell: ({ row }) =>
        row.original.projectTitle ? (
          <span className="text-body-md text-[#3B0764]">{row.original.projectTitle}</span>
        ) : (
          <span className="text-[#6B6370]">Not Claimed</span>
        ),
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
          onClick={() => openTeamModal(row.original)}
          className="px-3.5 py-1.5 rounded-full border border-[#D9D2E3] text-label-md font-semibold text-[#681B91] hover:bg-[#FAF5FF] inline-flex items-center gap-1.5"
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
          <p className="text-body-md text-[#6B6370]">All capstone teams assigned under your review evaluation.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() =>
              exportToExcel(
                'reviewer-my-teams',
                'Reviewer Assigned Teams',
                ['Team ID', 'Team Name', 'Department', 'Project Title', 'Allocation Status'],
                rows.map((r) => [
                  r.team_code,
                  r.team_name,
                  r.department,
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
                'Reviewer Assigned Teams',
                `Total Teams: ${rows.length}`,
                ['Team ID', 'Team Name', 'Department', 'Project Title', 'Status'],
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
        const grouped = new Map<string, ReviewerTeamRow[]>();
        sorted.forEach((r) => {
          const key = `${r.department || 'IT'} ${r.section || 'A'}`;
          if (!grouped.has(key)) grouped.set(key, []);
          grouped.get(key)!.push(r);
        });
        const sections = Array.from(grouped.entries()).sort((a, b) => a[0].localeCompare(b[0]));
        if (sections.length === 0) {
          return <EmptyState icon={Users} title="No Assigned Teams" description="No finalized capstone teams are assigned under your review yet." />;
        }
        return (
          <div className="flex flex-col gap-6">
            {sections.map(([secLabel, secRows]) => (
              <div key={secLabel} className="flex flex-col gap-3">
                <h2 className="font-headline text-title-sm text-[#3B0764] font-bold tracking-wide px-1">{secLabel}</h2>
                <div className="flex flex-col gap-2.5">
                  {secRows.map((t) => (
                    <div
                      key={t.id}
                      className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-mono-sm font-bold text-[#681B91]">{t.team_code}</span>
                          <span className="text-label-lg text-[#3B0764] font-semibold">
                            — {t.projectCode ? `${t.projectCode} - ${t.projectTitle}` : t.team_name}
                          </span>
                        </div>
                        <p className="text-body-sm text-[#6B6370] mt-0.5">
                          Team: {t.team_name} &bull; Dept: {t.department}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge status={t.allocationStatus || 'unallocated'} />
                        <button
                          type="button"
                          onClick={() => openTeamModal(t)}
                          className="px-3.5 py-1.5 rounded-full border border-[#D9D2E3] text-[#681B91] font-semibold text-label-md hover:bg-[#FAF5FF] inline-flex items-center gap-1.5"
                        >
                          <Eye className="w-4 h-4" /> View Team Members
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

      <Modal
        open={Boolean(viewingTeam)}
        onClose={() => setViewingTeam(null)}
        title={viewingTeam ? `${viewingTeam.team_code} — ${viewingTeam.team_name}` : 'Team Details'}
        subtitle={viewingTeam ? `${viewingTeam.department} • ${viewingTeam.projectTitle || 'No project claimed'}` : undefined}
        size="lg"
        footer={
          viewingTeam ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setViewingTeam(null)}
                className="px-4 py-2 rounded-full border border-[#D9D2E3] text-label-md font-semibold text-[#6B6370]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = viewingTeam.id;
                  setViewingTeam(null);
                  navigate(`/reviewer/evaluation?teamId=${id}`);
                }}
                className="px-4 py-2 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373]"
              >
                Open Mark Entry
              </button>
            </div>
          ) : undefined
        }
      >
        {loadingMembers ? (
          <LoadingState message="Loading team members..." />
        ) : viewingMembers.length === 0 ? (
          <p className="text-body-md text-[#6B6370] py-4 text-center">No members found in this team.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {viewingMembers.map((m) => (
              <div key={m.id} className="p-4 rounded-xl border border-[#E5E0EB] bg-[#FCFAFD] flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-label-lg font-semibold text-[#3B0764]">{m.student?.profile?.full_name || 'Student'}</p>
                  {m.is_leader && <StatusBadge status="active" label="Leader" />}
                </div>
                <span className="font-mono text-mono-sm font-bold text-[#5B1682]">{m.student?.register_number}</span>
                <p className="text-body-sm text-[#6B6370]">
                  {m.student?.department} &bull; Year {m.student?.year} / Sem {m.student?.semester}
                </p>
                {m.student?.profile?.email && (
                  <p className="text-body-sm text-[#6B6370] flex items-center gap-1.5 mt-0.5 truncate">
                    <Mail className="w-3.5 h-3.5 text-[#681B91] shrink-0" />
                    <span className="truncate">{m.student.profile.email}</span>
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function ReviewerSectionTeamsPage() {
  const { reviewer, user } = useAuth();
  const navigate = useNavigate();
  const [teams, setTeams] = useState<Team[]>([]);
  const [sectionFilter, setSectionFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    supabase
      .from('reviewer_allocations')
      .select('team:teams(*)')
      .eq('reviewer_id', user.id)
      .then(({ data }) => {
        const list = ((data || []) as unknown as Array<{ team: Team | null }>)
          .map((r) => r.team)
          .filter((t): t is Team => Boolean(t && t.is_finalized));
        setTeams(Array.from(new Map(list.map((t) => [t.id, t])).values()));
        setLoading(false);
      });
  }, [user]);

  if (loading) return <LoadingState />;

  const sections = Array.from(new Set(teams.map((t) => t.section || 'A')));
  const filtered = sectionFilter === 'all' ? teams : teams.filter((t) => (t.section || 'A') === sectionFilter);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Section Teams</h1>
          <p className="text-body-md text-light-on-surface-variant">
            {reviewer?.assigned_sections?.length
              ? `Assigned sections: ${reviewer.assigned_sections.join(', ')}`
              : 'View permitted section teams.'}
          </p>
        </div>
        <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md self-start">
          <option value="all">All Permitted Sections</option>
          {sections.map((s) => (
            <option key={s} value={s}>Section {s}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((t) => (
          <div key={t.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 shadow-card flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-mono-sm text-light-primary">{t.team_code}</span>
                <span className="text-label-sm px-2 py-0.5 rounded bg-light-surface-container">Sec {t.section || 'A'}</span>
              </div>
              <h2 className="font-headline text-title-md text-light-on-surface mt-2">{t.team_name}</h2>
              <p className="text-body-md text-light-on-surface-variant">{t.department}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/reviewer/evaluation?teamId=${t.id}`)}
              className="py-2 rounded border border-light-primary text-light-primary text-label-md hover:bg-light-primary hover:text-light-on-primary transition-colors"
            >
              Open Evaluation
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReviewerSchedulePage() {
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('review_schedules')
      .select('*')
      .order('stage')
      .then(({ data }) => {
        setSchedules(((data || []) as ReviewSchedule[]).filter((s) => Boolean(s.scheduled_date)));
        setLoading(false);
      });
  }, []);

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Review Schedule</h1>
        <p className="text-body-md text-[#6B6370]">Official review schedules published by the Coordinator.</p>
      </div>

      {schedules.length === 0 ? (
        <div className="bg-white border border-[#E5E0EB] rounded-xl p-8 text-center text-body-md text-[#6B6370]">
          No reviews scheduled by the Coordinator yet.
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {schedules.map((s) => (
          <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">Stage {s.stage}</span>
              <StatusBadge status={s.status} />
            </div>
            <h2 className="font-headline text-title-md text-[#3B0764] mt-1">{s.title}</h2>
            <p className="text-body-md text-[#6B6370]">{s.description}</p>
            <p className="text-label-md text-[#A16207] flex items-center gap-1.5 mt-1">
              <Calendar className="w-4 h-4 text-light-primary" />
              {format(new Date(s.scheduled_date), 'dd MMM yyyy')} &bull; <span className="text-[#6B6370]">{s.venue || 'TBA'}</span>
            </p>
          </div>
        ))}
      </div>
      )}
    </div>
  );
}

export function ReviewerSelectionPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [activeStages, setActiveStages] = useState<Array<0 | 1 | 2 | 3>>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    Promise.all([
      supabase.from('reviewer_allocations').select('team:teams(*)').eq('reviewer_id', user.id),
      supabase.from('review_marks').select('*').eq('evaluator_id', user.id),
      supabase.from('review_schedules').select('*').order('stage'),
    ]).then(([tRes, mRes, sRes]) => {
      const list = ((tRes.data || []) as unknown as Array<{ team: Team | null }>)
        .map((r) => r.team)
        .filter((t): t is Team => Boolean(t && t.is_finalized));
      setTeams(Array.from(new Map(list.map((t) => [t.id, t])).values()));
      setMarks((mRes.data || []) as ReviewMarks[]);
      const dueStages = Array.from(
        new Set(
          ((sRes.data || []) as ReviewSchedule[])
            .filter(
              (s) =>
                Boolean(s.scheduled_date) &&
                s.status !== 'cancelled' &&
                (!s.review_type || s.review_type === 'internal_reviewer' || s.review_type === 'external_reviewer' || s.review_type === 'general') &&
                (s.scheduled_date <= todayStr || s.status === 'ongoing' || s.status === 'completed')
            )
            .map((s) => s.stage)
        )
      ).sort((a, b) => a - b) as Array<0 | 1 | 2 | 3>;
      setActiveStages(dueStages);
      if (dueStages.length > 0) setStage(dueStages[0]);
      setLoading(false);
    });
  }, [user]);

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Review Selection</h1>
          <p className="text-body-md text-[#6B6370]">Select an active scheduled review stage to view eligible teams and evaluation status.</p>
        </div>
        {activeStages.length > 0 && (
          <select value={stage} onChange={(e) => setStage(Number(e.target.value) as 0 | 1 | 2 | 3)} className="px-3.5 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md self-start">
            {activeStages.map((st) => (
              <option key={st} value={st}>
                {st === 0 ? '0th Review (Max 25)' : st === 1 ? '1st Review (Max 50)' : st === 2 ? '2nd Review (Max 50)' : '3rd Review (Max 50)'}
              </option>
            ))}
          </select>
        )}
      </div>

      {activeStages.length === 0 ? (
        <div className="bg-white border border-[#E5E0EB] rounded-xl p-6 text-body-md text-[#6B6370]">
          No review stage has reached its scheduled date yet. Future reviews (Review 1, 2, 3) unlock on their scheduled review date.
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {teams.map((t) => {
          const m = marks.find((x) => x.team_id === t.id && x.stage === stage);
          return (
            <div key={t.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 shadow-card flex items-center justify-between gap-3">
              <div>
                <span className="font-mono text-mono-sm text-light-primary">{t.team_code}</span>
                <p className="text-label-lg text-light-on-surface">{t.team_name}</p>
                <div className="mt-1">
                  <StatusBadge status={m?.is_submitted ? (m.is_finalized ? 'finalized' : 'submitted') : 'pending'} label={m ? `${m.total_marks}/${m.max_marks}` : 'Pending'} />
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/reviewer/evaluation?teamId=${t.id}`)}
                className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] inline-flex items-center gap-1.5"
              >
                <ClipboardCheck className="w-4 h-4" /> Evaluate
              </button>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
}

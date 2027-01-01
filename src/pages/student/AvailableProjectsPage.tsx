import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Lock, CheckCircle2, AlertCircle, Star, BarChart3 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { isSelectionWindowActiveNow, isPriorityWindowActiveNow } from '@/lib/portalWindows';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { LoadingState, EmptyState } from '@/components/ui/EmptyState';
import type { Project, AcademicSettings, TeamProjectPriority } from '@/types/database';

export function AvailableProjectsPage() {
  const { teamId, isTeamLeader, user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<Project[]>([]);
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});
  const [priorities, setPriorities] = useState<TeamProjectPriority[]>([]);
  const [priorityCounts, setPriorityCounts] = useState<Record<string, Record<number, number>>>({});
  const [countModalProject, setCountModalProject] = useState<Project | null>(null);
  const [savingPriorityId, setSavingPriorityId] = useState<string | null>(null);
  const [settings, setSettings] = useState<AcademicSettings | null>(null);
  const [alreadyClaimed, setAlreadyClaimed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'claimed' | 'locked'>('all');

  const [detailProject, setDetailProject] = useState<Project | null>(null);
  const [confirmProject, setConfirmProject] = useState<Project | null>(null);
  const [claiming, setClaiming] = useState(false);

  const load = useCallback(async (retryCount = 0) => {
    const [projRes, setRes, allAllocRes, prioRes] = await Promise.all([
      supabase.from('projects').select('*').neq('status', 'archived').order('project_code'),
      supabase.from('academic_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('project_allocations').select('project_id, team_id, status').in('status', ['allocated', 'locked']),
      teamId
        ? supabase.from('team_project_priorities').select('*').eq('team_id', teamId).order('rank')
        : Promise.resolve({ data: [] }),
    ]);
    if (projRes.error && retryCount < 2) {
      window.setTimeout(() => void load(retryCount + 1), 400 + Math.floor(Math.random() * 600));
      return;
    }
    const loadedSettings = (setRes.data as AcademicSettings) || null;
    setProjects((projRes.data || []) as Project[]);
    setSettings(loadedSettings);
    const scopedPriorities = teamId
      ? ((prioRes.data || []) as TeamProjectPriority[]).filter((pr) => pr.team_id === teamId)
      : [];
    setPriorities(scopedPriorities);
    if (isPriorityWindowActiveNow(loadedSettings)) {
      const countsRes = await supabase.rpc('get_all_project_priority_counts');
      const pCounts: Record<string, Record<number, number>> = {};
      ((countsRes.data || []) as Array<{ project_id: string; rank: number; team_count: number }>).forEach((r) => {
        if (!pCounts[r.project_id]) pCounts[r.project_id] = {};
        pCounts[r.project_id][r.rank] = Number(r.team_count || 0);
      });
      setPriorityCounts(pCounts);
    }
    const map: Record<string, string> = {};
    let mine = false;
    ((allAllocRes.data || []) as Array<{ project_id: string; team_id: string }>).forEach((a) => {
      map[a.project_id] = a.team_id;
      if (teamId && a.team_id === teamId) mine = true;
    });
    setAllocMap(map);
    setAlreadyClaimed(mine);
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    setPriorities([]);
    load();

    // Zero-DB-spike in-memory delta updates from the global multiplexed realtime channel
    const onRealtime = (e: Event) => {
      const detail = (e as CustomEvent<{
        table?: string;
        eventType?: string;
        newRow?: Record<string, unknown>;
        oldRow?: Record<string, unknown>;
      }>).detail;
      if (!detail?.table) return;

      if (detail.table === 'projects') {
        if (detail.eventType === 'UPDATE' && detail.newRow) {
          const updated = detail.newRow as unknown as Project;
          setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        } else if (detail.eventType === 'INSERT' && detail.newRow) {
          const inserted = detail.newRow as unknown as Project;
          if (inserted.status !== 'archived') {
            setProjects((prev) =>
              prev.some((p) => p.id === inserted.id)
                ? prev
                : [...prev, inserted].sort((a, b) => a.project_code.localeCompare(b.project_code))
            );
          }
        } else if (detail.eventType === 'DELETE' && detail.oldRow?.id) {
          const oldId = String(detail.oldRow.id);
          setProjects((prev) => prev.filter((p) => p.id !== oldId));
        }
        return;
      }

      if (detail.table === 'project_allocations') {
        if (detail.eventType === 'INSERT' && detail.newRow) {
          const ins = detail.newRow as { project_id?: string; team_id?: string };
          if (ins.project_id && ins.team_id) {
            setAllocMap((prev) => ({ ...prev, [ins.project_id!]: ins.team_id! }));
            if (teamId && ins.team_id === teamId) setAlreadyClaimed(true);
          }
        } else if (detail.eventType === 'DELETE' && detail.oldRow) {
          const oldRec = detail.oldRow as { project_id?: string; team_id?: string };
          if (oldRec.project_id) {
            setAllocMap((prev) => {
              const next = { ...prev };
              delete next[oldRec.project_id!];
              return next;
            });
          }
          if (teamId && oldRec.team_id === teamId) setAlreadyClaimed(false);
        }
        return;
      }

      if (detail.table === 'team_project_priorities') {
        const nr = detail.newRow as Partial<TeamProjectPriority> | undefined;
        const or = detail.oldRow as Partial<TeamProjectPriority> | undefined;

        setPriorityCounts((prev) => {
          const next = { ...prev };
          const adjust = (pid: string | undefined, rank: number | undefined, delta: number) => {
            if (!pid || !rank) return;
            const projCounts = { ...(next[pid] || {}) };
            projCounts[rank] = Math.max(0, (projCounts[rank] || 0) + delta);
            next[pid] = projCounts;
          };
          if (detail.eventType === 'INSERT' && nr) {
            adjust(nr.project_id, nr.rank, 1);
          } else if (detail.eventType === 'DELETE' && or) {
            adjust(or.project_id, or.rank, -1);
          } else if (detail.eventType === 'UPDATE' && nr && or) {
            adjust(or.project_id, or.rank, -1);
            adjust(nr.project_id, nr.rank, 1);
          }
          return next;
        });

        if (teamId && (nr?.team_id === teamId || or?.team_id === teamId)) {
          if (detail.eventType === 'INSERT' && nr) {
            const added = nr as TeamProjectPriority;
            setPriorities((prev) =>
              prev.some((p) => p.id === added.id)
                ? prev
                : [...prev, added].sort((a, b) => a.rank - b.rank)
            );
          } else if (detail.eventType === 'DELETE' && or?.id) {
            setPriorities((prev) => prev.filter((p) => p.id !== or.id));
          } else if (detail.eventType === 'UPDATE' && nr) {
            const upd = nr as TeamProjectPriority;
            setPriorities((prev) =>
              prev.map((p) => (p.id === upd.id ? upd : p)).sort((a, b) => a.rank - b.rank)
            );
          }
        }
        return;
      }

      if (detail.table === 'academic_settings') {
        void load();
      }
    };

    window.addEventListener('portal:realtime-table', onRealtime);
    return () => {
      window.removeEventListener('portal:realtime-table', onRealtime);
    };
  }, [load, teamId]);

  const priorityOpen = isPriorityWindowActiveNow(settings);
  const selectionOpen = isSelectionWindowActiveNow(settings);

  const isProjectOpen = (p: Project) => (p.status === 'open' || p.status === 'available') && !allocMap[p.id];

  const priorityRankMap = new Map(priorities.map((pr) => [pr.project_id, pr.rank]));

  const togglePriority = async (proj: Project) => {
    if (!teamId || !isTeamLeader || !priorityOpen) return;
    setSavingPriorityId(proj.id);
    const existing = priorities.find((p) => p.project_id === proj.id);
    if (existing) {
      await supabase.from('team_project_priorities').delete().eq('id', existing.id);
      const remaining = priorities.filter((p) => p.id !== existing.id).sort((a, b) => a.rank - b.rank);
      for (let i = 0; i < remaining.length; i++) {
        if (remaining[i].rank !== i + 1) {
          await supabase.from('team_project_priorities').update({ rank: i + 1 }).eq('id', remaining[i].id);
        }
      }
      toast.success('Removed from Top 5 Priority', `${proj.project_code} removed.`);
    } else {
      if (priorities.length >= 5) {
        setSavingPriorityId(null);
        toast.error('Top 5 Limit Reached', 'Remove one of your 5 priority projects before adding another.');
        return;
      }
      const usedRanks = new Set(priorities.map((p) => p.rank));
      const nextRank = [1, 2, 3, 4, 5].find((r) => !usedRanks.has(r)) || priorities.length + 1;
      const { error } = await supabase.from('team_project_priorities').insert({
        team_id: teamId,
        project_id: proj.id,
        rank: nextRank,
        created_by: user?.id,
      });
      if (error) toast.error('Priority Update Failed', error.message);
      else toast.success(`Added as Priority #${nextRank}`, proj.project_code);
    }
    setSavingPriorityId(null);
    load();
  };

  const handleClaim = async () => {
    if (!confirmProject || !teamId) return;
    const target = confirmProject;
    // Instant <1ms optimistic UI update
    const prevProjects = projects;
    const prevAllocMap = allocMap;
    setProjects((prev) => prev.map((p) => (p.id === target.id ? { ...p, status: 'locked' as Project['status'] } : p)));
    setAllocMap((prev) => ({ ...prev, [target.id]: teamId }));
    setAlreadyClaimed(true);
    setClaiming(true);

    const { data, error } = await supabase.rpc('claim_project', {
      p_team_id: teamId,
      p_project_id: target.id,
    });
    const result = Array.isArray(data) ? data[0] : data;
    setClaiming(false);

    if (error || (result && result.success === false)) {
      // Rollback optimistic update on conflict/failure
      setProjects(prevProjects);
      setAllocMap(prevAllocMap);
      setAlreadyClaimed(false);
      toast.error('Project Claim Failed', error?.message || result?.message || 'Unable to claim project.');
      setConfirmProject(null);
      load();
    } else {
      toast.success('Project Claimed', `${target.project_code} has been assigned to your team.`);
      setConfirmProject(null);
      navigate('/student/my-project');
    }
  };

  const domains = Array.from(new Set(projects.map((p) => p.domain)));
  const filtered = projects
    .filter((p) => {
      const matchesSearch =
        !search.trim() ||
        p.title.toLowerCase().includes(search.toLowerCase()) ||
        p.project_code.toLowerCase().includes(search.toLowerCase()) ||
        p.domain.toLowerCase().includes(search.toLowerCase());
      const matchesDomain = domainFilter === 'all' || p.domain === domainFilter;
      const openNow = isProjectOpen(p);
      const claimedNow = Boolean(allocMap[p.id]);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'available' && openNow) ||
        (statusFilter === 'claimed' && claimedNow) ||
        (statusFilter === 'locked' && !openNow && !claimedNow);
      return matchesSearch && matchesDomain && matchesStatus;
    })
    .sort((a, b) => {
      const rA = priorityRankMap.get(a.id);
      const rB = priorityRankMap.get(b.id);
      if (rA !== undefined && rB !== undefined) return rA - rB;
      if (rA !== undefined) return -1;
      if (rB !== undefined) return 1;
      return (a.project_code || '').localeCompare(b.project_code || '');
    });

  if (loading) return <LoadingState message="Loading project bank..." />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Available Projects</h1>
        <p className="text-body-md text-light-on-surface-variant">
          Explore approved capstone topics. Exclusive projects lock immediately once claimed by a team.
        </p>
      </div>

      {!selectionOpen && (
        <div className="rounded-md bg-warning-container border border-warning/30 p-3.5 text-on-warning-container text-body-md flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>Project selection is currently closed by the Coordinator. You can browse topics, but claiming is disabled.</span>
        </div>
      )}

      {alreadyClaimed && (
        <div className="rounded-md bg-success-container border border-success/30 p-3.5 text-on-success-container text-body-md flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            Your team already has an allotted project. Duplicate claims are not permitted.
          </span>
          <button
            type="button"
            onClick={() => navigate('/student/my-project')}
            className="text-label-md underline shrink-0"
          >
            View My Project
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-light-outline absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, code, or domain..."
            className="w-full pl-9 pr-3 py-2 rounded border border-light-outline-variant text-body-md"
          />
        </div>
        <select
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
          className="px-3 py-2 rounded border border-light-outline-variant text-body-md bg-light-surface"
        >
          <option value="all">All Domains</option>
          {domains.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'available' | 'claimed' | 'locked')}
          className="px-3 py-2 rounded border border-light-outline-variant text-body-md bg-light-surface"
        >
          <option value="all">All Statuses</option>
          <option value="available">Open / Available</option>
          <option value="claimed">Claimed</option>
          <option value="locked">Locked</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No Matching Projects" description="Try clearing your search or selecting another domain filter." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((proj) => {
            const openNow = isProjectOpen(proj);
            const claimedByTeamId = allocMap[proj.id];
            const isMine = Boolean(teamId && claimedByTeamId === teamId);
            const isClaimedByOther = Boolean(claimedByTeamId && !isMine);
            const isLockedOnly = !openNow && !claimedByTeamId;
            const canClaim = openNow && selectionOpen && !alreadyClaimed && Boolean(teamId) && isTeamLeader;
            const prioRank = priorityRankMap.get(proj.id);
            const badgeStatus = isMine ? 'allocated' : isClaimedByOther ? 'claimed' : isLockedOnly ? 'locked' : 'open';
            const badgeLabel = isMine ? 'Your Team' : isClaimedByOther ? 'Claimed' : isLockedOnly ? 'Locked' : 'Open';
            return (
              <div
                key={proj.id}
                className={`bg-light-surface border rounded-xl p-5 shadow-card flex flex-col justify-between gap-4 ${
                  prioRank ? 'border-[#681B91] ring-1 ring-[#681B91]/20' : 'border-light-outline-variant'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                        {proj.project_code}
                      </span>
                      {prioRank && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold inline-flex items-center gap-1">
                          <Star className="w-3 h-3 fill-current" /> Top #{prioRank}
                        </span>
                      )}
                      <span className="px-3 py-0.5 rounded-full bg-[#FDE68A] text-[#78350F] text-label-sm font-bold">
                        {proj.domain}
                      </span>
                    </div>
                    <StatusBadge status={badgeStatus} label={badgeLabel} />
                  </div>
                  <h2 className="font-headline text-title-md text-[#3B0764] mt-3">{proj.title}</h2>
                  <p className="text-body-md text-[#6B6370] mt-1.5 line-clamp-2">{proj.description}</p>
                  <div className="mt-3 rounded-xl bg-[#F9F6FB] p-3 flex flex-col gap-1.5 text-body-md text-[#4D4351]">
                    <span>
                      <strong className="text-[#3B0764]">SDG:</strong> {proj.sdg_goal || 'General Engineering'}
                    </span>
                    <span>
                      <strong className="text-[#3B0764]">Allocation:</strong>{' '}
                      {proj.is_exclusive ? 'Exclusive (1 Team)' : `Shared (Max ${proj.max_teams} Teams)`}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-light-outline-variant/60">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailProject(proj)}
                      className="px-3.5 py-2 rounded-full border border-light-outline-variant text-label-md text-[#3B0764] hover:bg-[#F9F6FB]"
                    >
                      View Details
                    </button>
                    {priorityOpen && (
                      <button
                        type="button"
                        onClick={() => setCountModalProject(proj)}
                        className="px-3 py-2 rounded-full text-label-sm font-bold inline-flex items-center gap-1 border border-[#D9D2E3] bg-[#FAF5FF] text-[#5B1682] hover:border-[#681B91]"
                        title="View how many teams selected this project in each priority rank"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        Count ({Object.values(priorityCounts[proj.id] || {}).reduce((s, v) => s + v, 0)})
                      </button>
                    )}
                    {priorityOpen && isTeamLeader && teamId && (
                      <button
                        type="button"
                        disabled={savingPriorityId === proj.id}
                        onClick={() => togglePriority(proj)}
                        className={`px-3 py-2 rounded-full text-label-sm font-bold inline-flex items-center gap-1 border transition-colors ${
                          prioRank
                            ? 'bg-[#EFE2FA] border-[#681B91] text-[#5B1682]'
                            : 'bg-white border-[#D9D2E3] text-[#6B6370] hover:border-[#681B91]'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${prioRank ? 'fill-[#681B91] text-[#681B91]' : ''}`} />
                        {prioRank ? `Priority #${prioRank}` : 'Top 5'}
                      </button>
                    )}
                  </div>
                  {openNow ? (
                    <button
                      type="button"
                      disabled={!canClaim}
                      onClick={() => setConfirmProject(proj)}
                      className="px-4 py-2 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] disabled:opacity-45"
                    >
                      Claim Project
                    </button>
                  ) : isMine ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Selected by Your Team
                    </span>
                  ) : isClaimedByOther ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">
                      <Lock className="w-3.5 h-3.5" />
                      Claimed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FEF9C3] text-[#854D0E] text-label-sm font-bold">
                      <Lock className="w-3.5 h-3.5" />
                      Locked
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Details Modal */}
      <Modal
        open={Boolean(detailProject)}
        onClose={() => setDetailProject(null)}
        title={detailProject?.title || ''}
        subtitle={detailProject ? `${detailProject.project_code} • ${detailProject.domain}` : undefined}
      >
        {detailProject && (
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-label-md text-light-on-surface-variant">Description</p>
              <p className="text-body-md text-light-on-surface mt-1">{detailProject.description}</p>
            </div>
            {detailProject.abstract && (
              <div>
                <p className="text-label-md text-light-on-surface-variant">Abstract</p>
                <p className="text-body-md text-light-on-surface mt-1">{detailProject.abstract}</p>
              </div>
            )}
            <div className="flex flex-wrap gap-4 pt-2 border-t border-light-outline-variant">
              <div>
                <p className="text-label-md text-light-on-surface-variant">Exclusivity</p>
                <p className="text-body-md font-bold text-light-on-surface">
                  {detailProject.is_exclusive ? 'Exclusive (1 Team)' : `Shared (Max ${detailProject.max_teams} Teams)`}
                </p>
              </div>
              <div>
                <p className="text-label-md text-light-on-surface-variant">SDG Goal</p>
                <p className="text-body-md font-bold text-light-on-surface">{detailProject.sdg_goal || '—'}</p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Priority Selection Count Modal */}
      <Modal
        open={Boolean(countModalProject)}
        onClose={() => setCountModalProject(null)}
        title={`Priority Selection Count — ${countModalProject?.project_code || ''}`}
        subtitle={countModalProject?.title}
      >
        {countModalProject && (
          <div className="flex flex-col gap-3">
            <p className="text-body-sm text-[#6B6370]">
              Number of teams that have shortlisted this project in each priority rank during the Project Viewing window.
            </p>
            <div className="grid grid-cols-1 gap-2">
              {[1, 2, 3, 4, 5].map((r) => {
                const cnt = priorityCounts[countModalProject.id]?.[r] || 0;
                return (
                  <div
                    key={r}
                    className="flex items-center justify-between px-4 py-2.5 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC]"
                  >
                    <span className="text-label-md font-bold text-[#3B0764] inline-flex items-center gap-2">
                      <Star className="w-4 h-4 fill-[#681B91] text-[#681B91]" />
                      Priority #{r}
                    </span>
                    <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                      {cnt} {cnt === 1 ? 'Team' : 'Teams'}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-[#E5E0EB]">
              <span className="text-label-md font-bold text-[#3B0764]">Total Teams Shortlisted</span>
              <span className="px-3 py-1 rounded-full bg-[#681B91] text-white font-mono text-label-sm font-bold">
                {Object.values(priorityCounts[countModalProject.id] || {}).reduce((s, v) => s + v, 0)} Teams
              </span>
            </div>
          </div>
        )}
      </Modal>

      {/* Claim Confirmation */}
      <ConfirmDialog
        open={Boolean(confirmProject)}
        onClose={() => setConfirmProject(null)}
        onConfirm={handleClaim}
        loading={claiming}
        title="Confirm Project Selection"
        message={`Are you sure you want to claim "${confirmProject?.title}" (${confirmProject?.project_code}) for your team? Once claimed, your team cannot select another project.`}
        confirmLabel="Confirm & Lock Project"
      />
    </div>
  );
}

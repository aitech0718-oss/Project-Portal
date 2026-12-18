import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Lock, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { LoadingState, EmptyState } from '@/components/ui/EmptyState';
import type { Project, AcademicSettings } from '@/types/database';

export function AvailableProjectsPage() {
  const { teamId } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<Project[]>([]);
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<AcademicSettings | null>(null);
  const [alreadyClaimed, setAlreadyClaimed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'claimed' | 'locked'>('all');

  const [detailProject, setDetailProject] = useState<Project | null>(null);
  const [confirmProject, setConfirmProject] = useState<Project | null>(null);
  const [claiming, setClaiming] = useState(false);

  const load = useCallback(async () => {
    const [projRes, setRes, allAllocRes] = await Promise.all([
      supabase.from('projects').select('*').neq('status', 'archived').order('project_code'),
      supabase.from('academic_settings').select('*').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('project_allocations').select('project_id, team_id, status').in('status', ['allocated', 'locked']),
    ]);
    setProjects((projRes.data || []) as Project[]);
    setSettings((setRes.data as AcademicSettings) || null);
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
    load();
    const channel = supabase
      .channel('available-projects-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, (payload) => {
        if (payload.eventType === 'UPDATE' && payload.new) {
          const updated = payload.new as Project;
          setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        } else {
          load();
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_allocations' }, (payload) => {
        if (payload.eventType === 'INSERT' && payload.new) {
          const ins = payload.new as { project_id: string; team_id: string };
          setAllocMap((prev) => ({ ...prev, [ins.project_id]: ins.team_id }));
          if (teamId && ins.team_id === teamId) setAlreadyClaimed(true);
        } else {
          load();
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [load, teamId]);

  const selectionOpen = Boolean(settings?.portal_open && settings?.project_selection_open);

  const isProjectOpen = (p: Project) => (p.status === 'open' || p.status === 'available') && !allocMap[p.id];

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
  const filtered = projects.filter((p) => {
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
            const canClaim = openNow && selectionOpen && !alreadyClaimed && Boolean(teamId);
            const badgeStatus = isMine ? 'allocated' : isClaimedByOther ? 'claimed' : isLockedOnly ? 'locked' : 'open';
            const badgeLabel = isMine ? 'Your Team' : isClaimedByOther ? 'Claimed' : isLockedOnly ? 'Locked' : 'Open';
            return (
              <div
                key={proj.id}
                className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                        {proj.project_code}
                      </span>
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

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-light-outline-variant/60">
                  <button
                    type="button"
                    onClick={() => setDetailProject(proj)}
                    className="px-3.5 py-2 rounded-full border border-light-outline-variant text-label-md text-[#3B0764] hover:bg-[#F9F6FB]"
                  >
                    View Details
                  </button>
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

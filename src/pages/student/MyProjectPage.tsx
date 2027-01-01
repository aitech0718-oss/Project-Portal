import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FolderKanban, Compass, Lock, UserCheck, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { ProjectAllocation, SupervisorAllocation, TeamMemberWithStudent } from '@/types/database';

export function MyProjectPage() {
  const { teamId } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [allocation, setAllocation] = useState<ProjectAllocation | null>(null);
  const [supervisor, setSupervisor] = useState<SupervisorAllocation | null>(null);
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);

  const load = useCallback(async () => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    const [allocRes, supRes, memRes] = await Promise.all([
      supabase.from('project_allocations').select('*, project:projects(*), team:teams(*)').eq('team_id', teamId).maybeSingle(),
      supabase
        .from('supervisor_allocations')
        .select('*, faculty:faculty(*, profile:profiles(*))')
        .eq('team_id', teamId)
        .maybeSingle(),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))').eq('team_id', teamId),
    ]);
    setAllocation((allocRes.data as ProjectAllocation) || null);
    setSupervisor((supRes.data as SupervisorAllocation) || null);
    setMembers((memRes.data || []) as TeamMemberWithStudent[]);
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['project_allocations', 'projects', 'supervisor_allocations', 'reviewer_allocations'], load);

  if (loading) return <LoadingState message="Loading project allocation..." />;

  if (!allocation || !allocation.project) {
    return (
      <EmptyState
        icon={FolderKanban}
        title="No Project Allotted Yet"
        description="Your team has not claimed a project yet. Browse available projects and claim one before the selection window closes."
        action={
          <button
            type="button"
            onClick={() => navigate('/student/available-projects')}
            className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-2"
          >
            <Compass className="w-4 h-4" />
            Browse Available Projects
          </button>
        }
      />
    );
  }

  const p = allocation.project;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-mono-sm text-light-primary bg-light-primary-container px-2.5 py-0.5 rounded">
              {p.project_code}
            </span>
            <StatusBadge status={allocation.status} />
          </div>
          <h1 className="font-headline text-headline-md text-light-on-surface mt-2">{p.title}</h1>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-light-surface-container border border-light-outline-variant text-label-md text-light-on-surface">
          <Lock className="w-4 h-4 text-light-primary" />
          Locked to {allocation.team?.team_code}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-light-surface border border-light-outline-variant rounded-md p-5 sm:p-6 shadow-card flex flex-col gap-5">
          <div>
            <h2 className="font-headline text-title-md text-light-on-surface">Project Description</h2>
            <p className="text-body-md text-light-on-surface-variant mt-2 leading-relaxed">{p.description}</p>
          </div>
          {p.abstract && (
            <div>
              <h2 className="font-headline text-title-md text-light-on-surface">Abstract</h2>
              <p className="text-body-md text-light-on-surface-variant mt-2 leading-relaxed">{p.abstract}</p>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-light-outline-variant">
            <div>
              <p className="text-label-md text-light-on-surface-variant">Technical Domain</p>
              <p className="text-label-lg text-light-on-surface mt-0.5">{p.domain}</p>
            </div>
            <div>
              <p className="text-label-md text-light-on-surface-variant">Primary SDG Alignment</p>
              <p className="text-label-lg text-light-on-surface mt-0.5">{p.sdg_goal || 'Pending SDG Submission'}</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col gap-5">
          <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card">
            <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2 mb-3">
              <UserCheck className="w-4 h-4 text-light-primary" />
              Assigned Supervisor
            </h2>
            {supervisor?.faculty ? (
              <div className="flex flex-col gap-1">
                <p className="text-label-lg text-light-on-surface">{supervisor.faculty.profile?.full_name}</p>
                <p className="text-body-md text-light-on-surface-variant">{supervisor.faculty.designation}</p>
                <p className="text-body-md text-light-on-surface-variant">{supervisor.faculty.department}</p>
                <p className="text-label-md text-light-primary mt-1">{supervisor.faculty.profile?.email}</p>
              </div>
            ) : (
              <p className="text-body-md text-light-on-surface-variant">Supervisor allocation pending by Coordinator.</p>
            )}
          </div>

          <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card">
            <h2 className="font-headline text-title-md text-light-on-surface flex items-center gap-2 mb-3">
              <Users className="w-4 h-4 text-light-primary" />
              Team Members ({members.length})
            </h2>
            <div className="flex flex-col gap-2.5">
              {members.map((m) => (
                <div key={m.id} className="p-2.5 rounded bg-light-surface-container-low border border-light-outline-variant/60 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-label-md text-light-on-surface truncate">{m.student?.profile?.full_name}</p>
                    <p className="font-mono text-mono-sm text-light-on-surface-variant">{m.student?.register_number}</p>
                  </div>
                  {m.is_leader && <StatusBadge status="active" label="Leader" />}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

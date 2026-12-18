import React, { useEffect, useState } from 'react';
import { Lock, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export interface TeamReadiness {
  loading: boolean;
  hasTeam: boolean;
  isFinalized: boolean;
  hasSupervisor: boolean;
  hasReviewer: boolean;
  ready: boolean;
}

export function useTeamReadiness(teamId: string | null): TeamReadiness {
  const [state, setState] = useState<TeamReadiness>({
    loading: true,
    hasTeam: Boolean(teamId),
    isFinalized: false,
    hasSupervisor: false,
    hasReviewer: false,
    ready: false,
  });

  useEffect(() => {
    if (!teamId) {
      setState({ loading: false, hasTeam: false, isFinalized: false, hasSupervisor: false, hasReviewer: false, ready: false });
      return;
    }

    Promise.all([
      supabase.from('teams').select('is_finalized').eq('id', teamId).maybeSingle(),
      supabase.from('supervisor_allocations').select('id').eq('team_id', teamId).maybeSingle(),
      supabase.from('reviewer_allocations').select('id').eq('team_id', teamId).limit(1),
    ]).then(([tRes, sRes, rRes]) => {
      const isFinalized = Boolean(tRes.data?.is_finalized);
      const hasSupervisor = Boolean(sRes.data);
      const hasReviewer = Boolean(rRes.data && rRes.data.length > 0);
      setState({
        loading: false,
        hasTeam: true,
        isFinalized,
        hasSupervisor,
        hasReviewer,
        ready: isFinalized && hasSupervisor && hasReviewer,
      });
    });
  }, [teamId]);

  return state;
}

export function SubmissionLockBanner({ readiness, actionLabel }: { readiness: TeamReadiness; actionLabel: string }) {
  if (readiness.loading || readiness.ready) return null;

  const items = [
    { label: 'Team Final Submitted', ok: readiness.isFinalized },
    { label: 'Supervisor Allocated', ok: readiness.hasSupervisor },
    { label: 'Reviewer Allocated', ok: readiness.hasReviewer },
  ];

  return (
    <div className="rounded-xl bg-[#FEF9C3] border border-[#FDE047] p-4 flex flex-col gap-2.5 text-[#854D0E]">
      <div className="flex items-center gap-2 font-bold text-label-lg">
        <Lock className="w-4 h-4 shrink-0" />
        <span>{actionLabel} Locked Until Team &amp; Panel Allocation Complete</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {items.map((it) => (
          <span
            key={it.label}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-label-sm font-bold ${
              it.ok ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-white/80 text-[#854D0E] border border-[#FDE047]'
            }`}
          >
            {it.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
            {it.label}
          </span>
        ))}
      </div>
    </div>
  );
}

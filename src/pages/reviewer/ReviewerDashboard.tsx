import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, ClipboardCheck, Calendar, CheckCircle2, Clock } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { StatCard } from '@/components/ui/StatCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingState } from '@/components/ui/EmptyState';
import type { Team, ReviewSchedule, ReviewMarks } from '@/types/database';

export function ReviewerDashboard() {
  const { profile, reviewer, user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [teams, setTeams] = useState<Team[]>([]);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    const [allocRes, schRes, mrkRes] = await Promise.all([
      supabase.from('reviewer_allocations').select('team:teams(*)').eq('reviewer_id', user.id),
      supabase.from('review_schedules').select('*').order('stage'),
      supabase.from('review_marks').select('*').eq('evaluator_id', user.id),
    ]);
    const allocatedTeams = ((allocRes.data || []) as unknown as Array<{ team: Team | null }>)
      .map((r) => r.team)
      .filter((t): t is Team => Boolean(t && t.is_finalized));
    const uniqueTeams = Array.from(new Map(allocatedTeams.map((t) => [t.id, t])).values());
    const uniqueTeamIds = new Set(uniqueTeams.map((t) => t.id));
    setTeams(uniqueTeams);
    setSchedules(((schRes.data || []) as ReviewSchedule[]).filter((s) => Boolean(s.scheduled_date) && s.is_published !== false && Boolean(s.team_id) && uniqueTeamIds.has(s.team_id!)));
    setMarks((mrkRes.data || []) as ReviewMarks[]);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  useRealtimeRefresh(['reviewer_allocations', 'teams', 'review_schedules', 'review_marks'], load);

  if (loading) return <LoadingState message="Loading reviewer workspace..." />;

  const completed = marks.filter((m) => m.is_submitted).length;
  const totalPossible = teams.length * 4;
  const pending = Math.max(0, totalPossible - completed);

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 sm:p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-label-md text-light-primary uppercase">
            {reviewer?.reviewer_type === 'external' ? 'External Reviewer Workspace' : 'Internal Reviewer Workspace'}
          </p>
          <h1 className="font-headline text-headline-md text-light-on-surface mt-0.5">
            Welcome, {profile?.full_name || 'Reviewer'}
          </h1>
          <p className="text-body-md text-light-on-surface-variant mt-1">
            {reviewer?.reviewer_code || 'Reviewer'} &bull; {reviewer?.organization || profile?.department || 'Academic Panel'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/reviewer/marks-entry')}
          className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] self-start"
        >
          Open Marks Entry
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard title="Allotted Teams" value={teams.length} icon={Users} tone="purple" onClick={() => navigate('/reviewer/allotted-teams')} />
        <StatCard title="Upcoming Reviews" value={schedules.filter((s) => s.status === 'scheduled').length} icon={Calendar} tone="neutral" onClick={() => navigate('/reviewer/schedule')} />
        <StatCard title="Pending Evaluations" value={pending} icon={Clock} tone="warning" onClick={() => navigate('/reviewer/selection')} />
        <StatCard title="Completed Evaluations" value={completed} icon={CheckCircle2} tone="success" onClick={() => navigate('/reviewer/history')} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-light-on-surface">Assigned Teams</h2>
          {teams.length === 0 ? (
            <p className="text-body-md text-light-on-surface-variant">No teams assigned to your reviewer account yet.</p>
          ) : (
            teams.slice(0, 6).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => navigate(`/reviewer/evaluation?teamId=${t.id}`)}
                className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary text-left flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono text-mono-sm text-light-primary font-bold">{t.team_code}</span>
                  <p className="text-label-lg text-light-on-surface">{t.team_name}</p>
                </div>
                <span className="text-label-md text-light-primary inline-flex items-center gap-1">
                  <ClipboardCheck className="w-4 h-4" /> Evaluate
                </span>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-light-on-surface">Review Schedule</h2>
          {schedules.map((s) => (
            <div key={s.id} className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-2">
              <div>
                <p className="text-label-lg text-light-on-surface">Stage {s.stage}: {s.title}</p>
                <p className="text-body-md text-light-on-surface-variant">
                  {format(new Date(s.scheduled_date), 'dd MMM yyyy')} &bull; {s.venue || 'TBA'}
                </p>
              </div>
              <StatusBadge status={s.status} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';

export function useAssignedTeamIds() {
  const { user, activeRole } = useAuth();
  const isAdmin = activeRole === 'admin' || activeRole === 'super_coordinator';
  const isCoordinatorScoped = activeRole === 'coordinator';
  const [assignedTeamIds, setAssignedTeamIds] = useState<string[] | null>(isAdmin ? null : []);
  const [assignedSections, setAssignedSections] = useState<string[]>([]);
  const [loading, setLoading] = useState(!isAdmin);

  const load = useCallback(async () => {
    if (isAdmin) {
      setAssignedTeamIds(null);
      setAssignedSections([]);
      setLoading(false);
      return;
    }
    if (!isCoordinatorScoped || !user?.id) {
      setAssignedTeamIds([]);
      setAssignedSections([]);
      setLoading(false);
      return;
    }
    const [allocRes, teamRes, secRes] = await Promise.all([
      supabase
        .from('coordinator_allocations')
        .select('team_id')
        .eq('coordinator_id', user.id)
        .eq('status', 'active'),
      supabase
        .from('teams')
        .select('id')
        .eq('verification_coordinator_id', user.id),
      supabase
        .from('coordinator_sections')
        .select('section')
        .eq('coordinator_id', user.id),
    ]);
    const ids = new Set<string>();
    ((allocRes.data || []) as Array<{ team_id: string }>).forEach((r) => ids.add(r.team_id));
    ((teamRes.data || []) as Array<{ id: string }>).forEach((t) => ids.add(t.id));

    const secs = ((secRes.data || []) as Array<{ section: string }>).map((s) => s.section).filter(Boolean);
    setAssignedSections(secs);
    if (secs.length > 0) {
      const { data: secTeams } = await supabase.from('teams').select('id').in('section', secs);
      ((secTeams || []) as Array<{ id: string }>).forEach((t) => ids.add(t.id));
    }

    setAssignedTeamIds(Array.from(ids));
    setLoading(false);
  }, [isAdmin, isCoordinatorScoped, user?.id]);

  useEffect(() => {
    if (!isAdmin && isCoordinatorScoped && user?.id) {
      setLoading(true);
    }
    load();
  }, [isAdmin, isCoordinatorScoped, user?.id, load]);

  useRealtimeRefresh(['coordinator_allocations', 'coordinator_sections', 'teams'], load);

  return { isAdmin, isCoordinatorScoped, assignedTeamIds, assignedSections, loading };
}

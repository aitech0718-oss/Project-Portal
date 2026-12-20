import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';

export function useAssignedTeamIds() {
  const { user, activeRole } = useAuth();
  const isAdmin = activeRole === 'admin';
  const isCoordinatorScoped = activeRole === 'coordinator';
  const [assignedTeamIds, setAssignedTeamIds] = useState<string[] | null>(isAdmin ? null : []);
  const [loading, setLoading] = useState(!isAdmin);

  useEffect(() => {
    if (isAdmin) {
      setAssignedTeamIds(null);
      setLoading(false);
      return;
    }
    if (!isCoordinatorScoped || !user?.id) {
      setAssignedTeamIds([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([
      supabase
        .from('coordinator_allocations')
        .select('team_id')
        .eq('coordinator_id', user.id)
        .eq('status', 'active'),
      supabase
        .from('teams')
        .select('id')
        .eq('verification_coordinator_id', user.id),
    ]).then(([allocRes, teamRes]) => {
      const ids = new Set<string>();
      ((allocRes.data || []) as Array<{ team_id: string }>).forEach((r) => ids.add(r.team_id));
      ((teamRes.data || []) as Array<{ id: string }>).forEach((t) => ids.add(t.id));
      setAssignedTeamIds(Array.from(ids));
      setLoading(false);
    });
  }, [isAdmin, isCoordinatorScoped, user?.id]);

  return { isAdmin, isCoordinatorScoped, assignedTeamIds, loading };
}

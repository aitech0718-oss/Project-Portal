import { supabase } from '@/lib/supabase';
import type { ReviewSchedule } from '@/types/database';

/**
 * Resolves the owning Coordinator user_id for a Main Review schedule.
 */
export function getScheduleCoordinatorId(s: ReviewSchedule): string | null {
  return s.coordinator_id || s.created_by || null;
}

/**
 * True when a Main Review schedule belongs to the team's assigned Coordinator.
 * Main Reviews are Coordinator-based (not team-wise).
 */
export function matchesTeamCoordinatorSchedule(
  s: ReviewSchedule,
  teamCoordId: string | null | undefined
): boolean {
  if (!teamCoordId) return false;
  return getScheduleCoordinatorId(s) === teamCoordId;
}

/**
 * Fetches a map of team_id -> assigned coordinator_id using:
 * 1. teams.verification_coordinator_id
 * 2. active coordinator_allocations
 * 3. coordinator_sections (matching teams.section)
 */
export async function fetchTeamCoordinatorMap(teamIds?: string[]): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  if (teamIds && teamIds.length === 0) return map;

  const tQuery = teamIds
    ? supabase.from('teams').select('id, section, verification_coordinator_id').in('id', teamIds)
    : supabase.from('teams').select('id, section, verification_coordinator_id');
  const caQuery = teamIds
    ? supabase.from('coordinator_allocations').select('team_id, coordinator_id').eq('status', 'active').in('team_id', teamIds)
    : supabase.from('coordinator_allocations').select('team_id, coordinator_id').eq('status', 'active');

  const [tRes, caRes, csRes] = await Promise.all([
    tQuery,
    caQuery,
    supabase.from('coordinator_sections').select('section, coordinator_id'),
  ]);

  const secMap: Record<string, string> = {};
  ((csRes.data || []) as Array<{ section: string; coordinator_id: string }>).forEach((cs) => {
    secMap[cs.section] = cs.coordinator_id;
  });

  const tRows = (tRes.data || []) as Array<{ id: string; section?: string | null; verification_coordinator_id?: string | null }>;
  tRows.forEach((t) => {
    if (t.verification_coordinator_id) map[t.id] = t.verification_coordinator_id;
  });
  ((caRes.data || []) as Array<{ team_id: string; coordinator_id: string }>).forEach((ca) => {
    if (!map[ca.team_id]) map[ca.team_id] = ca.coordinator_id;
  });
  tRows.forEach((t) => {
    if (!map[t.id] && t.section && secMap[t.section]) {
      map[t.id] = secMap[t.section];
    }
  });

  return map;
}

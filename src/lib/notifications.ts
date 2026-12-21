import type { NotificationItem, PortalRole } from '@/types/database';

interface ScopeOptions {
  userId?: string | null;
  role?: PortalRole | null;
  teamId?: string | null;
  assignedTeamIds?: string[] | null;
  isCoordinatorScoped?: boolean;
}

/**
 * Filters notifications so users only see announcements relevant to their
 * user ID, active role, and assigned/own team(s).
 */
export function filterScopedNotifications(
  items: NotificationItem[],
  { userId, role, teamId, assignedTeamIds, isCoordinatorScoped }: ScopeOptions
): NotificationItem[] {
  return items.filter((n) => {
    if (n.target_user_id) {
      return Boolean(userId && n.target_user_id === userId);
    }

    if (n.target_role && role && role !== 'admin' && n.target_role !== role) {
      return false;
    }

    if (n.target_team_id) {
      if (role === 'student') {
        return Boolean(teamId && n.target_team_id === teamId);
      }
      if (role === 'coordinator' && isCoordinatorScoped) {
        return Boolean(assignedTeamIds && assignedTeamIds.includes(n.target_team_id));
      }
      if (role === 'supervisor' || role === 'reviewer') {
        return Boolean(assignedTeamIds && assignedTeamIds.includes(n.target_team_id));
      }
    }

    // Scoped Coordinators should NOT see untargeted global review/submission/instruction/allocation notifications
    if (role === 'coordinator' && isCoordinatorScoped && !n.target_team_id && !n.target_role) {
      return n.category === 'announcement' || n.category === 'system';
    }

    return true;
  });
}

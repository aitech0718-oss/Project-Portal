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
    // 1. Direct user-targeted notification
    if (n.target_user_id) {
      return Boolean(userId && n.target_user_id === userId);
    }

    // 2. Role mismatch check (Admin & Super Coordinator can see all unless user-targeted)
    const targetRole = (n.target_role || '').toLowerCase();
    if (targetRole && targetRole !== 'all' && role && role !== 'admin' && role !== 'super_coordinator' && targetRole !== role) {
      return false;
    }

    // 3. Team-targeted notification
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
      return true;
    }

    // 4. Untargeted (no user, no team): only allow announcements/system broadcasts.
    // Never leak untargeted review/submission/instruction/allocation notifications to scoped Coordinators or Students.
    if (role !== 'admin') {
      return n.category === 'announcement' || n.category === 'system';
    }

    return true;
  });
}

import type { NotificationItem, PortalRole } from '@/types/database';

export function getNotificationTargetRoute(
  notification: Pick<NotificationItem, 'category' | 'title' | 'message'>,
  role: PortalRole | null | undefined
): string {
  const r = role || 'student';
  const cat = notification.category;
  const text = `${notification.title || ''} ${notification.message || ''}`.toLowerCase();

  // Smart keyword-aware routing first, then category fallback
  if (text.includes('monitoring session') || text.includes('progress check')) {
    if (r === 'student') return '/student/reviews';
    if (r === 'supervisor') return '/supervisor/review-management';
    if (r === 'reviewer') return '/reviewer/attendance';
    if (r === 'admin') return '/admin/dashboard';
    if (r === 'super_coordinator') return '/super-coordinator/dashboard';
    return '/coordinator/teams';
  }
  if (text.includes('attendance')) {
    if (r === 'student') return '/student/attendance';
    if (r === 'supervisor') return '/supervisor/attendance';
    if (r === 'reviewer') return '/reviewer/attendance';
    if (r === 'admin') return '/admin/dashboard';
    if (r === 'super_coordinator') return '/super-coordinator/dashboard';
    return '/coordinator/teams';
  }
  if (text.includes('sdg')) {
    if (r === 'student') return '/student/sdg-submission';
    if (r === 'supervisor') return '/supervisor/sdg-publications';
    if (r === 'reviewer') return '/reviewer/sdg-publications';
    return '/coordinator/sdg-management';
  }
  if (text.includes('publication')) {
    if (r === 'student') return '/student/publications';
    if (r === 'supervisor') return '/supervisor/sdg-publications';
    if (r === 'reviewer') return '/reviewer/sdg-publications';
    return '/coordinator/publications';
  }
  if (text.includes('mark') || text.includes('evaluation')) {
    if (r === 'student') return '/student/reviews';
    if (r === 'supervisor') return '/supervisor/marks';
    if (r === 'reviewer') return '/reviewer/evaluation';
    return '/coordinator/student-marks';
  }
  if (text.includes('project')) {
    if (r === 'student') return '/student/my-project';
    if (r === 'supervisor') return '/supervisor/my-teams';
    if (r === 'reviewer') return '/reviewer/allotted-teams';
    return '/coordinator/projects';
  }

  if (r === 'student') {
    if (cat === 'review' || cat === 'submission') return '/student/reviews';
    if (cat === 'instruction') return '/student/instructions';
    if (cat === 'allocation') return '/student/team-details';
    return '/student/dashboard';
  }
  if (r === 'supervisor') {
    if (cat === 'review') return '/supervisor/review-management';
    if (cat === 'submission') return '/supervisor/submissions';
    if (cat === 'instruction') return '/supervisor/instructions';
    if (cat === 'allocation') return '/supervisor/my-teams';
    return '/supervisor/dashboard';
  }
  if (r === 'reviewer') {
    if (cat === 'review') return '/reviewer/schedule';
    if (cat === 'submission') return '/reviewer/submissions';
    if (cat === 'allocation') return '/reviewer/allotted-teams';
    return '/reviewer/dashboard';
  }
  // admin & coordinator
  const prefix = r === 'admin' ? '/admin' : '/coordinator';
  if (cat === 'review') return `${prefix}/review-scheduling`;
  if (cat === 'submission') return `${prefix}/submissions`;
  if (cat === 'allocation') return `${prefix}/teams`;
  return `${prefix}/dashboard`;
}

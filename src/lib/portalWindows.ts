import type { AcademicSettings } from '@/types/database';

type SettingsLike = Partial<
  Pick<
    AcademicSettings,
    | 'portal_open'
    | 'project_priority_open'
    | 'project_selection_open'
    | 'project_selection_start'
    | 'project_selection_end'
    | 'team_formation_open'
    | 'team_formation_deadline'
    | 'submission_open'
    | 'submission_deadline'
  >
> | null;

/**
 * True only when the portal is open, project_selection_open is enabled,
 * AND the current time is within [project_selection_start, project_selection_end] (if configured).
 */
export function isSelectionWindowActiveNow(s: SettingsLike, now: Date = new Date()): boolean {
  if (!s?.portal_open || !s?.project_selection_open) return false;
  const nowMs = now.getTime();
  if (s.project_selection_start) {
    const startMs = new Date(s.project_selection_start).getTime();
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }
  if (s.project_selection_end) {
    const endMs = new Date(s.project_selection_end).getTime();
    if (!Number.isNaN(endMs) && nowMs > endMs) return false;
  }
  return true;
}

/**
 * True when the portal is open and Project View & Top-5 Priority Selection is enabled.
 * During this window, all users are allowed to view and log in normally.
 */
export function isPriorityWindowActiveNow(s: SettingsLike): boolean {
  return Boolean(s?.portal_open && s?.project_priority_open);
}

/**
 * True when the portal is open, team_formation_open is enabled, and deadline has not passed.
 */
export function isTeamFormationActiveNow(s: SettingsLike, now: Date = new Date()): boolean {
  if (!s?.portal_open || !s?.team_formation_open) return false;
  if (s.team_formation_deadline) {
    const dlMs = new Date(s.team_formation_deadline).getTime();
    if (!Number.isNaN(dlMs) && now.getTime() > dlMs) return false;
  }
  return true;
}

/**
 * True when the portal is open, submission_open is enabled, and deadline has not passed.
 */
export function isSubmissionActiveNow(s: SettingsLike, now: Date = new Date()): boolean {
  if (!s?.portal_open || !s?.submission_open) return false;
  if (s.submission_deadline) {
    const dlMs = new Date(s.submission_deadline).getTime();
    if (!Number.isNaN(dlMs) && now.getTime() > dlMs) return false;
  }
  return true;
}

import {
  LayoutDashboard,
  FolderKanban,
  Users,
  ClipboardCheck,
  UploadCloud,
  Globe2,
  CheckSquare,
  Bell,
  User,
  HelpCircle,
  Award,
  Settings,
  FileText,
  History,
  GraduationCap,
  CalendarCheck,
  Megaphone,
  UserPlus,
  Calendar,
} from 'lucide-react';
import type { NavItem } from '@/components/PortalLayout';

export const STUDENT_NAV: NavItem[] = [
  { label: 'Dashboard', to: '/student/dashboard', icon: LayoutDashboard },
  { label: 'Team Formation', to: '/student/team-details', icon: Users },
  { label: 'Attendance', to: '/student/attendance', icon: CalendarCheck },
  {
    label: 'Projects',
    to: '/student/my-project',
    icon: FolderKanban,
    matchPaths: ['/student/my-project', '/student/available-projects'],
  },
  {
    label: 'Reviews & PDFs',
    to: '/student/reviews',
    icon: ClipboardCheck,
    matchPaths: ['/student/reviews', '/student/review-remarks', '/student/templates'],
  },
  {
    label: 'SDG & Publications',
    to: '/student/sdg-submission',
    icon: Globe2,
    matchPaths: ['/student/sdg-submission', '/student/publications'],
  },
  { label: 'Instructions', to: '/student/instructions', icon: Megaphone },
  {
    label: 'Tasks & Meetings',
    to: '/student/tasks',
    icon: CheckSquare,
    matchPaths: ['/student/tasks', '/student/meetings', '/student/discussion'],
  },
  { label: 'Notifications', to: '/student/notifications', icon: Bell },
  { label: 'Profile & App', to: '/student/profile', icon: User },
  { label: 'Help & Support', to: '/student/help', icon: HelpCircle },
];

export const SUPERVISOR_NAV: NavItem[] = [
  { label: 'Dashboard', to: '/supervisor/dashboard', icon: LayoutDashboard },
  {
    label: 'My Teams',
    to: '/supervisor/my-teams',
    icon: Users,
    matchPaths: ['/supervisor/my-teams', '/supervisor/team-details', '/supervisor/teams-without-projects'],
  },
  { label: 'Attendance', to: '/supervisor/attendance', icon: CalendarCheck },
  { label: 'Instructions', to: '/supervisor/instructions', icon: Megaphone },
  {
    label: 'Reviews & Submissions',
    to: '/supervisor/review-management',
    icon: ClipboardCheck,
    matchPaths: ['/supervisor/review-management', '/supervisor/submissions'],
  },
  {
    label: 'Marks Entry',
    to: '/supervisor/marks',
    icon: Award,
    matchPaths: ['/supervisor/marks', '/supervisor/internal-marks'],
  },
  {
    label: 'Research & Reports',
    to: '/supervisor/sdg-publications',
    icon: Globe2,
    matchPaths: ['/supervisor/sdg-publications', '/supervisor/reports', '/supervisor/calendar'],
  },
  { label: 'Notifications', to: '/supervisor/notifications', icon: Bell },
  { label: 'Profile & App', to: '/supervisor/profile', icon: User },
  { label: 'Help & Support', to: '/supervisor/help', icon: HelpCircle },
];

export const REVIEWER_NAV: NavItem[] = [
  { label: 'Dashboard', to: '/reviewer/dashboard', icon: LayoutDashboard },
  {
    label: 'Allotted Teams',
    to: '/reviewer/allotted-teams',
    icon: Users,
    matchPaths: ['/reviewer/allotted-teams', '/reviewer/section-teams'],
  },
  { label: 'Attendance', to: '/reviewer/attendance', icon: CalendarCheck },
  {
    label: 'Review Schedule',
    to: '/reviewer/schedule',
    icon: Calendar,
    matchPaths: ['/reviewer/schedule', '/reviewer/selection'],
  },
  {
    label: 'Mark Entry',
    to: '/reviewer/evaluation',
    icon: Award,
    matchPaths: ['/reviewer/evaluation', '/reviewer/submissions', '/reviewer/remarks'],
  },
  {
    label: 'History & Reports',
    to: '/reviewer/history',
    icon: History,
    matchPaths: ['/reviewer/history', '/reviewer/sdg-publications', '/reviewer/reports'],
  },
  { label: 'Notifications', to: '/reviewer/notifications', icon: Bell },
  { label: 'Profile & App', to: '/reviewer/profile', icon: User },
  { label: 'Help & Support', to: '/reviewer/help', icon: HelpCircle },
];

export const COORDINATOR_NAV: NavItem[] = [
  { label: 'Dashboard', to: '/coordinator/dashboard', icon: LayoutDashboard },
  {
    label: 'Portal Settings',
    to: '/coordinator/portal-settings',
    icon: Settings,
    matchPaths: ['/coordinator/portal-settings', '/coordinator/system-settings', '/coordinator/calendar'],
  },
  { label: 'Faculty & Roles', to: '/coordinator/faculty', icon: Users },
  { label: 'Students', to: '/coordinator/students', icon: GraduationCap },
  {
    label: 'Teams',
    to: '/coordinator/teams',
    icon: Users,
    matchPaths: ['/coordinator/teams', '/coordinator/teams-without-projects'],
  },
  { label: 'Projects', to: '/coordinator/projects', icon: FolderKanban },
  {
    label: 'Panel Allocations',
    to: '/coordinator/supervisor-allocation',
    icon: UserPlus,
    matchPaths: ['/coordinator/supervisor-allocation', '/coordinator/reviewer-allocation'],
  },
  {
    label: 'Reviews & Marks',
    to: '/coordinator/review-scheduling',
    icon: ClipboardCheck,
    matchPaths: [
      '/coordinator/review-scheduling',
      '/coordinator/submissions',
      '/coordinator/student-marks',
      '/coordinator/marks-audit',
    ],
  },
  {
    label: 'Templates & Research',
    to: '/coordinator/templates',
    icon: FileText,
    matchPaths: ['/coordinator/templates', '/coordinator/sdg-management', '/coordinator/publications'],
  },
  {
    label: 'Import, Export & Reports',
    to: '/coordinator/bulk-import',
    icon: UploadCloud,
    matchPaths: ['/coordinator/bulk-import', '/coordinator/bulk-export', '/coordinator/reports'],
  },
  {
    label: 'Announcements & Logs',
    to: '/coordinator/notifications-management',
    icon: Bell,
    matchPaths: ['/coordinator/notifications-management', '/coordinator/activity-logs'],
  },
  { label: 'Profile & App', to: '/coordinator/profile', icon: User },
  { label: 'Help & Support', to: '/coordinator/help', icon: HelpCircle },
];

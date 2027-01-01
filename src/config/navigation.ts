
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
  BarChart3,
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
    matchPaths: ['/student/reviews', '/student/uploaded-documents', '/student/review-remarks', '/student/templates'],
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
    label: 'Reviews & Scheduling',
    to: '/supervisor/review-management',
    icon: ClipboardCheck,
    matchPaths: ['/supervisor/review-management'],
  },
  { label: 'Uploaded Files', to: '/supervisor/submissions', icon: FileText },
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
    label: 'My Teams',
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
    matchPaths: ['/reviewer/evaluation', '/reviewer/remarks'],
  },
  { label: 'Uploaded Files', to: '/reviewer/submissions', icon: FileText },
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

export const ADMIN_NAV: NavItem[] = [
  { label: 'Dashboard', to: '/admin/dashboard', icon: LayoutDashboard },
  {
    label: 'Portal Settings',
    to: '/admin/portal-settings',
    icon: Settings,
    matchPaths: ['/admin/portal-settings', '/admin/system-settings', '/admin/calendar'],
  },
  { label: 'Faculty', to: '/admin/faculty', icon: Users },
  { label: 'Students', to: '/admin/students', icon: GraduationCap },
  { label: 'Student Team Status', to: '/admin/student-team-status', icon: Users },
  {
    label: 'Teams',
    to: '/admin/teams',
    icon: Users,
    matchPaths: ['/admin/teams', '/admin/teams-without-projects'],
  },
  { label: 'Projects', to: '/admin/projects', icon: FolderKanban },
  {
    label: 'Section Coordinators',
    to: '/admin/reviewer-allocation',
    icon: UserPlus,
    matchPaths: ['/admin/supervisor-allocation', '/admin/reviewer-allocation'],
  },
  {
    label: 'Reviews & Marks',
    to: '/admin/review-scheduling',
    icon: ClipboardCheck,
    matchPaths: [
      '/admin/review-scheduling',
      '/admin/student-marks',
      '/admin/marks-audit',
    ],
  },
  { label: 'Review Uploads', to: '/admin/submissions', icon: UploadCloud },
  { label: 'Attendance Monitor', to: '/admin/attendance', icon: CalendarCheck },
  {
    label: 'Templates & Research',
    to: '/admin/templates',
    icon: FileText,
    matchPaths: ['/admin/templates', '/admin/sdg-management', '/admin/publications'],
  },
  {
    label: 'Import, Export & Reports',
    to: '/admin/bulk-import',
    icon: UploadCloud,
    matchPaths: ['/admin/bulk-import', '/admin/bulk-export', '/admin/reports'],
  },
  {
    label: 'Announcements',
    to: '/admin/notifications-management',
    icon: Bell,
  },
  {
    label: 'Audit Logs',
    to: '/admin/activity-logs',
    icon: History,
  },
  { label: 'Profile & App', to: '/admin/profile', icon: User },
  { label: 'Help & Support', to: '/admin/help', icon: HelpCircle },
];

export const COORDINATOR_NAV: NavItem[] = [
  { label: 'Dashboard', to: '/coordinator/dashboard', icon: LayoutDashboard },
  {
    label: 'Assigned Teams',
    to: '/coordinator/teams',
    icon: Users,
    matchPaths: ['/coordinator/teams', '/coordinator/teams-without-projects', '/coordinator/students'],
  },
  { label: 'Student Team Status', to: '/coordinator/student-team-status', icon: GraduationCap },
  { label: 'Projects', to: '/coordinator/projects', icon: FolderKanban },
  { label: 'Attendance', to: '/coordinator/attendance', icon: CalendarCheck },
  {
    label: 'Reviews & Verification',
    to: '/coordinator/review-scheduling',
    icon: ClipboardCheck,
    matchPaths: [
      '/coordinator/review-scheduling',
      '/coordinator/student-marks',
      '/coordinator/marks-audit',
    ],
  },
  { label: 'Review Uploads', to: '/coordinator/submissions', icon: UploadCloud },
  {
    label: 'SDG & Publications',
    to: '/coordinator/sdg-management',
    icon: Globe2,
    matchPaths: ['/coordinator/sdg-management', '/coordinator/publications', '/coordinator/templates'],
  },
  {
    label: 'Announcements',
    to: '/coordinator/notifications-management',
    icon: Bell,
  },
  {
    label: 'Audit Logs',
    to: '/coordinator/activity-logs',
    icon: History,
  },
  {
    label: 'Reports & Export',
    to: '/coordinator/reports',
    icon: BarChart3,
    matchPaths: ['/coordinator/reports', '/coordinator/bulk-export', '/coordinator/bulk-import'],
  },
  { label: 'Profile & App', to: '/coordinator/profile', icon: User },
  { label: 'Help & Support', to: '/coordinator/help', icon: HelpCircle },
];

export const SUPER_COORDINATOR_NAV: NavItem[] = [
  { label: 'Dashboard', to: '/super-coordinator/dashboard', icon: LayoutDashboard },
  {
    label: 'All Teams',
    to: '/super-coordinator/teams',
    icon: Users,
    matchPaths: ['/super-coordinator/teams', '/super-coordinator/teams-without-projects', '/super-coordinator/students'],
  },
  { label: 'Student Team Status', to: '/super-coordinator/student-team-status', icon: GraduationCap },
  { label: 'Projects', to: '/super-coordinator/projects', icon: FolderKanban },
  { label: 'Attendance Monitor', to: '/super-coordinator/attendance', icon: CalendarCheck },
  {
    label: 'Reviews & Marks',
    to: '/super-coordinator/review-scheduling',
    icon: ClipboardCheck,
    matchPaths: [
      '/super-coordinator/review-scheduling',
      '/super-coordinator/student-marks',
      '/super-coordinator/marks-audit',
    ],
  },
  { label: 'Review Uploads', to: '/super-coordinator/submissions', icon: UploadCloud },
  {
    label: 'SDG & Publications',
    to: '/super-coordinator/sdg-management',
    icon: Globe2,
    matchPaths: ['/super-coordinator/sdg-management', '/super-coordinator/publications', '/super-coordinator/templates'],
  },
  { label: 'Announcements', to: '/super-coordinator/notifications-management', icon: Bell },
  { label: 'Audit Logs', to: '/super-coordinator/activity-logs', icon: History },
  {
    label: 'Reports & Export',
    to: '/super-coordinator/reports',
    icon: BarChart3,
    matchPaths: ['/super-coordinator/reports', '/super-coordinator/bulk-export'],
  },
  { label: 'Profile & App', to: '/super-coordinator/profile', icon: User },
  { label: 'Help & Support', to: '/super-coordinator/help', icon: HelpCircle },
];

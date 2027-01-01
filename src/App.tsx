import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from '@/contexts/AuthContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { PortalLayout } from '@/components/PortalLayout';
import { TabbedHub } from '@/components/ui/TabbedHub';
import { ADMIN_NAV, STUDENT_NAV, SUPERVISOR_NAV, REVIEWER_NAV, COORDINATOR_NAV, SUPER_COORDINATOR_NAV } from '@/config/navigation';
import { ExportFieldSelectorModal } from '@/components/ExportFieldSelectorModal';
import { PortalAttendanceOverviewPage } from '@/pages/admin/PortalAttendanceOverviewPage';
import { MaintenanceControlPage } from '@/pages/admin/MaintenanceControlPage';
import { AdminSystemSettingsPage } from '@/pages/admin/AdminSystemSettingsPage';

// Auth Pages
import { LoginPage } from '@/pages/auth/LoginPage';
import { RoleSelectorPage } from '@/pages/auth/RoleSelectorPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { UnauthorizedPage } from '@/pages/auth/UnauthorizedPage';

// Shared Pages
import { NotificationsPage } from '@/pages/shared/NotificationsPage';
import { ProfilePage } from '@/pages/shared/ProfilePage';
import { HelpSupportPage } from '@/pages/shared/HelpSupportPage';

// Student Pages
import { StudentDashboard } from '@/pages/student/StudentDashboard';
import { MyProjectPage } from '@/pages/student/MyProjectPage';
import { AvailableProjectsPage } from '@/pages/student/AvailableProjectsPage';
import { TeamDetailsPage } from '@/pages/student/TeamDetailsPage';
import { StudentAttendancePage } from '@/pages/student/StudentAttendancePage';
import { ReviewsPage, StudentUploadedDocumentsPage } from '@/pages/student/ReviewsPage';
import { SdgSubmissionPage } from '@/pages/student/SdgSubmissionPage';
import { PublicationsPage } from '@/pages/student/PublicationsPage';
import { TemplatesPage } from '@/pages/student/TemplatesPage';
import { SupervisorInstructionsPage } from '@/pages/student/SupervisorInstructionsPage';
import { ReviewRemarksPage } from '@/pages/student/ReviewRemarksPage';
import { TeamTasksPage } from '@/pages/student/TeamTasksPage';
import { MeetingsPage } from '@/pages/student/MeetingsPage';
import { DiscussionPage } from '@/pages/student/DiscussionPage';

// Supervisor Pages
import { SupervisorDashboard } from '@/pages/supervisor/SupervisorDashboard';
import {
  SupervisorMyTeamsPage,
  SupervisorTeamDetailsPage,
  SupervisorTeamsWithoutProjectsPage,
} from '@/pages/supervisor/SupervisorTeamsPages';
import { SupervisorAttendancePage } from '@/pages/supervisor/SupervisorAttendancePage';
import { SupervisorInstructionsPage as SupInstructionsManagePage } from '@/pages/supervisor/SupervisorInstructionsPage';
import {
  SupervisorReviewManagementPage,
  SupervisorSubmissionsPage,
  SupervisorMarksPage,
  SupervisorInternalMarksPage,
} from '@/pages/supervisor/SupervisorReviewPages';
import {
  SupervisorSdgPublicationsPage,
  SupervisorReportsPage,
  SupervisorCalendarPage,
} from '@/pages/supervisor/SupervisorExtrasPages';

// Reviewer Pages
import { ReviewerDashboard } from '@/pages/reviewer/ReviewerDashboard';
import {
  ReviewerAllottedTeamsPage,
  ReviewerSectionTeamsPage,
  ReviewerSchedulePage,
  ReviewerSelectionPage,
} from '@/pages/reviewer/ReviewerTeamsPages';
import {
  ReviewerSubmissionsPage,
  ReviewerMarksEntryPage,
  ReviewerRemarksPage,
} from '@/pages/reviewer/ReviewerEvaluationPages';
import { ReviewerAttendancePage } from '@/pages/reviewer/ReviewerAttendancePage';
import {
  ReviewerSdgPublicationsPage,
  ReviewerEvaluationHistoryPage,
  ReviewerReportsPage,
} from '@/pages/reviewer/ReviewerRecordsPages';

// Coordinator Pages
import { CoordinatorDashboard } from '@/pages/coordinator/CoordinatorDashboard';
import {
  CoordinatorPortalSettingsPage,
  CoordinatorSystemSettingsPage,
  CoordinatorCalendarPage,
} from '@/pages/coordinator/CoordinatorSettingsPages';
import {
  CoordinatorStudentManagementPage,
  CoordinatorTeamManagementPage,
  CoordinatorFacultyManagementPage,
  CoordinatorTeamsWithoutProjectsPage,
} from '@/pages/coordinator/CoordinatorDirectoryPages';
import {
  CoordinatorProjectManagementPage,
  CoordinatorSupervisorAllocationPage,
  CoordinatorReviewerAllocationPage,
} from '@/pages/coordinator/CoordinatorProjectsAndAllocationsPages';
import {
  CoordinatorReviewSchedulingPage,
  CoordinatorStudentMarksPage,
  CoordinatorMarksAuditPage,
  CoordinatorSubmissionManagementPage,
} from '@/pages/coordinator/CoordinatorReviewsAndMarksPages';
import {
  CoordinatorTemplateManagementPage,
  CoordinatorSdgManagementPage,
  CoordinatorPublicationManagementPage,
  CoordinatorNotificationManagementPage,
  CoordinatorActivityLogsPage,
} from '@/pages/coordinator/CoordinatorContentPages';
import {
  CoordinatorReportsAnalyticsPage,
  CoordinatorBulkImportPage,
  CoordinatorBulkExportPage,
} from '@/pages/coordinator/CoordinatorImportExportReportsPages';
import { StudentTeamStatusPage } from '@/pages/coordinator/StudentTeamStatusPage';

const StudentProjectsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'my-project', label: 'My Project', path: '/student/my-project', render: () => <MyProjectPage /> },
      { id: 'available', label: 'Available Projects', path: '/student/available-projects', render: () => <AvailableProjectsPage /> },
    ]}
  />
);

const StudentReviewsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'reviews', label: 'Reviews & PDF Upload', path: '/student/reviews', render: () => <ReviewsPage /> },
      { id: 'uploaded', label: 'Uploaded Documents', path: '/student/uploaded-documents', render: () => <StudentUploadedDocumentsPage /> },
      { id: 'remarks', label: 'Review Remarks', path: '/student/review-remarks', render: () => <ReviewRemarksPage /> },
      { id: 'templates', label: 'Templates', path: '/student/templates', render: () => <TemplatesPage /> },
    ]}
  />
);

const StudentSdgPubHub = () => (
  <TabbedHub
    tabs={[
      { id: 'sdg', label: 'SDG Submission', path: '/student/sdg-submission', render: () => <SdgSubmissionPage /> },
      { id: 'pubs', label: 'Publications', path: '/student/publications', render: () => <PublicationsPage /> },
    ]}
  />
);

const StudentTasksMeetingsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'tasks', label: 'Team Tasks', path: '/student/tasks', render: () => <TeamTasksPage /> },
      { id: 'meetings', label: 'Meetings', path: '/student/meetings', render: () => <MeetingsPage /> },
      { id: 'discussion', label: 'Discussion', path: '/student/discussion', render: () => <DiscussionPage /> },
    ]}
  />
);

const SupervisorTeamsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'my-teams', label: 'My Teams', path: '/supervisor/my-teams', render: () => <SupervisorMyTeamsPage /> },
      { id: 'team-details', label: 'Team Details', path: '/supervisor/team-details', render: () => <SupervisorTeamDetailsPage /> },
      { id: 'no-proj', label: 'Without Projects', path: '/supervisor/teams-without-projects', render: () => <SupervisorTeamsWithoutProjectsPage /> },
    ]}
  />
);

const SupervisorReviewsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'manage', label: 'Review Scheduling', path: '/supervisor/review-management', render: () => <SupervisorReviewManagementPage /> },
      { id: 'subs', label: 'Student Submissions', path: '/supervisor/submissions', render: () => <SupervisorSubmissionsPage /> },
    ]}
  />
);

const SupervisorMarksHub = () => <SupervisorMarksPage />;

const SupervisorResearchHub = () => (
  <TabbedHub
    tabs={[
      { id: 'sdg-pub', label: 'SDG & Publications', path: '/supervisor/sdg-publications', render: () => <SupervisorSdgPublicationsPage /> },
      { id: 'reports', label: 'Reports & Export', path: '/supervisor/reports', render: () => <SupervisorReportsPage /> },
      { id: 'calendar', label: 'Calendar', path: '/supervisor/calendar', render: () => <SupervisorCalendarPage /> },
    ]}
  />
);

const ReviewerTeamsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'allotted', label: 'My Teams', path: '/reviewer/allotted-teams', render: () => <ReviewerAllottedTeamsPage /> },
      { id: 'sections', label: 'Section Teams', path: '/reviewer/section-teams', render: () => <ReviewerSectionTeamsPage /> },
    ]}
  />
);

const ReviewerScheduleHub = () => (
  <TabbedHub
    tabs={[
      { id: 'schedule', label: 'Review Schedule', path: '/reviewer/schedule', render: () => <ReviewerSchedulePage /> },
      { id: 'selection', label: 'Review Selection', path: '/reviewer/selection', render: () => <ReviewerSelectionPage /> },
    ]}
  />
);

const ReviewerEvalHub = () => (
  <TabbedHub
    tabs={[
      { id: 'eval', label: 'Mark Entry', path: '/reviewer/evaluation', render: () => <ReviewerMarksEntryPage /> },
      { id: 'subs', label: 'Student Submissions', path: '/reviewer/submissions', render: () => <ReviewerSubmissionsPage /> },
      { id: 'remarks', label: 'Reviewer Remarks', path: '/reviewer/remarks', render: () => <ReviewerRemarksPage /> },
    ]}
  />
);

const ReviewerRecordsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'history', label: 'Evaluation History', path: '/reviewer/history', render: () => <ReviewerEvaluationHistoryPage /> },
      { id: 'sdg-pub', label: 'SDG & Publications', path: '/reviewer/sdg-publications', render: () => <ReviewerSdgPublicationsPage /> },
      { id: 'reports', label: 'Reports & Export', path: '/reviewer/reports', render: () => <ReviewerReportsPage /> },
    ]}
  />
);

const AdminSettingsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'portal', label: 'Portal Settings', path: '/admin/portal-settings', render: () => <CoordinatorPortalSettingsPage /> },
      { id: 'system', label: 'System Settings', path: '/admin/system-settings', render: () => <AdminSystemSettingsPage /> },
      { id: 'maintenance', label: 'Maintenance Control', path: '/admin/maintenance', render: () => <MaintenanceControlPage /> },
      { id: 'calendar', label: 'Academic Calendar', path: '/admin/calendar', render: () => <CoordinatorCalendarPage /> },
    ]}
  />
);

const AdminTeamsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'teams', label: 'All Teams', path: '/admin/teams', render: () => <CoordinatorTeamManagementPage /> },
      { id: 'no-proj', label: 'Teams Without Projects', path: '/admin/teams-without-projects', render: () => <CoordinatorTeamsWithoutProjectsPage /> },
    ]}
  />
);

const AdminAllocationsHub = () => <CoordinatorReviewerAllocationPage />;

const AdminReviewsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'scheduling', label: 'Review Scheduling', path: '/admin/review-scheduling', render: () => <CoordinatorReviewSchedulingPage /> },
      { id: 'marks', label: 'Student Marks', path: '/admin/student-marks', render: () => <CoordinatorStudentMarksPage /> },
      { id: 'audit', label: 'Marks Audit & Finalize', path: '/admin/marks-audit', render: () => <CoordinatorMarksAuditPage /> },
    ]}
  />
);

const AdminContentHub = () => (
  <TabbedHub
    tabs={[
      { id: 'templates', label: 'Templates', path: '/admin/templates', render: () => <CoordinatorTemplateManagementPage /> },
      { id: 'sdg', label: 'SDG Management', path: '/admin/sdg-management', render: () => <CoordinatorSdgManagementPage /> },
      { id: 'pubs', label: 'Publications', path: '/admin/publications', render: () => <CoordinatorPublicationManagementPage /> },
    ]}
  />
);

const AdminDataHub = () => (
  <TabbedHub
    tabs={[
      { id: 'import', label: 'Bulk Import & Panel', path: '/admin/bulk-import', render: () => <CoordinatorBulkImportPage /> },
      { id: 'export', label: 'Bulk Export', path: '/admin/bulk-export', render: () => <CoordinatorBulkExportPage /> },
      { id: 'reports', label: 'Reports & Analytics', path: '/admin/reports', render: () => <CoordinatorReportsAnalyticsPage /> },
    ]}
  />
);

const AdminCommsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'notif', label: 'Announcements', path: '/admin/notifications-management', render: () => <CoordinatorNotificationManagementPage /> },
      { id: 'logs', label: 'Audit Logs', path: '/admin/activity-logs', render: () => <CoordinatorActivityLogsPage /> },
    ]}
  />
);

const CoordinatorSettingsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'portal', label: 'Portal Settings', path: '/coordinator/portal-settings', render: () => <CoordinatorPortalSettingsPage /> },
      { id: 'system', label: 'System Settings', path: '/coordinator/system-settings', render: () => <CoordinatorSystemSettingsPage /> },
      { id: 'calendar', label: 'Academic Calendar', path: '/coordinator/calendar', render: () => <CoordinatorCalendarPage /> },
    ]}
  />
);

const CoordinatorTeamsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'teams', label: 'Assigned Teams', path: '/coordinator/teams', render: () => <CoordinatorTeamManagementPage /> },
      { id: 'no-proj', label: 'Without Projects', path: '/coordinator/teams-without-projects', render: () => <CoordinatorTeamsWithoutProjectsPage /> },
    ]}
  />
);

const CoordinatorAllocationsHub = () => <CoordinatorReviewerAllocationPage />;

const CoordinatorReviewsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'scheduling', label: 'Review Scheduling', path: '/coordinator/review-scheduling', render: () => <CoordinatorReviewSchedulingPage /> },
      { id: 'marks', label: 'Student Marks', path: '/coordinator/student-marks', render: () => <CoordinatorStudentMarksPage /> },
      { id: 'audit', label: 'Marks Audit & Finalize', path: '/coordinator/marks-audit', render: () => <CoordinatorMarksAuditPage /> },
    ]}
  />
);

const CoordinatorContentHub = () => (
  <TabbedHub
    tabs={[
      { id: 'sdg', label: 'SDG Management', path: '/coordinator/sdg-management', render: () => <CoordinatorSdgManagementPage /> },
      { id: 'pubs', label: 'Publications', path: '/coordinator/publications', render: () => <CoordinatorPublicationManagementPage /> },
      { id: 'templates', label: 'Templates', path: '/coordinator/templates', render: () => <CoordinatorTemplateManagementPage /> },
    ]}
  />
);

const CoordinatorDataHub = () => (
  <TabbedHub
    tabs={[
      { id: 'reports', label: 'Reports & Analytics', path: '/coordinator/reports', render: () => <CoordinatorReportsAnalyticsPage /> },
      { id: 'import', label: 'Bulk Import & Panel', path: '/coordinator/bulk-import', render: () => <CoordinatorBulkImportPage /> },
      { id: 'export', label: 'Bulk Export', path: '/coordinator/bulk-export', render: () => <CoordinatorBulkExportPage /> },
    ]}
  />
);

const CoordinatorCommsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'notif', label: 'Announcements', path: '/coordinator/notifications-management', render: () => <CoordinatorNotificationManagementPage /> },
      { id: 'logs', label: 'Activity Logs', path: '/coordinator/activity-logs', render: () => <CoordinatorActivityLogsPage /> },
    ]}
  />
);

const SuperCoordinatorTeamsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'teams', label: 'All Teams', path: '/super-coordinator/teams', render: () => <CoordinatorTeamManagementPage /> },
      { id: 'no-proj', label: 'Without Projects', path: '/super-coordinator/teams-without-projects', render: () => <CoordinatorTeamsWithoutProjectsPage /> },
    ]}
  />
);

const SuperCoordinatorReviewsHub = () => (
  <TabbedHub
    tabs={[
      { id: 'scheduling', label: 'Review Scheduling', path: '/super-coordinator/review-scheduling', render: () => <CoordinatorReviewSchedulingPage /> },
      { id: 'marks', label: 'Student Marks Overview', path: '/super-coordinator/student-marks', render: () => <CoordinatorStudentMarksPage /> },
      { id: 'audit', label: 'Marks Audit & Finalize', path: '/super-coordinator/marks-audit', render: () => <CoordinatorMarksAuditPage /> },
    ]}
  />
);

const SuperCoordinatorContentHub = () => (
  <TabbedHub
    tabs={[
      { id: 'sdg', label: 'SDG Management', path: '/super-coordinator/sdg-management', render: () => <CoordinatorSdgManagementPage /> },
      { id: 'pubs', label: 'Publications', path: '/super-coordinator/publications', render: () => <CoordinatorPublicationManagementPage /> },
      { id: 'templates', label: 'Templates', path: '/super-coordinator/templates', render: () => <CoordinatorTemplateManagementPage /> },
    ]}
  />
);

const SuperCoordinatorDataHub = () => (
  <TabbedHub
    tabs={[
      { id: 'reports', label: 'Reports & Analytics', path: '/super-coordinator/reports', render: () => <CoordinatorReportsAnalyticsPage /> },
      { id: 'export', label: 'Bulk Export', path: '/super-coordinator/bulk-export', render: () => <CoordinatorBulkExportPage /> },
    ]}
  />
);

export default function App() {
  return (
    <ToastProvider>
      <ExportFieldSelectorModal />
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/select-role" element={<RoleSelectorPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />

            {/* Student Portal */}
            <Route
              path="/student"
              element={
                <ProtectedRoute allowedRole="student">
                  <PortalLayout role="student" workspaceLabel="Student Workspace" navItems={STUDENT_NAV} />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<StudentDashboard />} />
              <Route path="team-details" element={<TeamDetailsPage />} />
              <Route path="attendance" element={<StudentAttendancePage />} />
              <Route path="available-projects" element={<StudentProjectsHub />} />
              <Route path="my-project" element={<StudentProjectsHub />} />
              <Route path="reviews" element={<StudentReviewsHub />} />
              <Route path="uploaded-documents" element={<StudentReviewsHub />} />
              <Route path="upload-review" element={<Navigate to="/student/reviews" replace />} />
              <Route path="review-remarks" element={<StudentReviewsHub />} />
              <Route path="templates" element={<StudentReviewsHub />} />
              <Route path="sdg-submission" element={<StudentSdgPubHub />} />
              <Route path="publications" element={<StudentSdgPubHub />} />
              <Route path="instructions" element={<SupervisorInstructionsPage />} />
              <Route path="tasks" element={<StudentTasksMeetingsHub />} />
              <Route path="meetings" element={<StudentTasksMeetingsHub />} />
              <Route path="discussion" element={<StudentTasksMeetingsHub />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="help" element={<HelpSupportPage />} />
            </Route>

            {/* Supervisor Portal */}
            <Route
              path="/supervisor"
              element={
                <ProtectedRoute allowedRole="supervisor">
                  <PortalLayout role="supervisor" workspaceLabel="Supervisor Workspace" navItems={SUPERVISOR_NAV} />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<SupervisorDashboard />} />
              <Route path="my-teams" element={<SupervisorTeamsHub />} />
              <Route path="team-details" element={<SupervisorTeamsHub />} />
              <Route path="team-details/:teamId" element={<SupervisorTeamDetailsPage />} />
              <Route path="teams-without-projects" element={<SupervisorTeamsHub />} />
              <Route path="attendance" element={<SupervisorAttendancePage />} />
              <Route path="instructions" element={<SupInstructionsManagePage />} />
              <Route path="review-management" element={<SupervisorReviewsHub />} />
              <Route path="submissions" element={<SupervisorSubmissionsPage />} />
              <Route path="marks" element={<SupervisorMarksHub />} />
              <Route path="internal-marks" element={<Navigate to="/supervisor/marks" replace />} />
              <Route path="marks-overview" element={<Navigate to="/supervisor/marks" replace />} />
              <Route path="sdg-publications" element={<SupervisorResearchHub />} />
              <Route path="reports" element={<SupervisorResearchHub />} />
              <Route path="calendar" element={<SupervisorResearchHub />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="help" element={<HelpSupportPage />} />
            </Route>

            {/* Reviewer Portal */}
            <Route
              path="/reviewer"
              element={
                <ProtectedRoute allowedRole="reviewer">
                  <PortalLayout role="reviewer" workspaceLabel="Reviewer Workspace" navItems={REVIEWER_NAV} />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<ReviewerDashboard />} />
              <Route path="allotted-teams" element={<ReviewerTeamsHub />} />
              <Route path="section-teams" element={<ReviewerTeamsHub />} />
              <Route path="attendance" element={<ReviewerAttendancePage />} />
              <Route path="schedule" element={<ReviewerScheduleHub />} />
              <Route path="selection" element={<ReviewerScheduleHub />} />
              <Route path="evaluation" element={<ReviewerEvalHub />} />
              <Route path="evaluation/:teamId" element={<Navigate to="/reviewer/evaluation" replace />} />
              <Route path="submissions" element={<ReviewerSubmissionsPage />} />
              <Route path="marks-entry" element={<Navigate to="/reviewer/evaluation" replace />} />
              <Route path="marks-overview" element={<Navigate to="/reviewer/evaluation" replace />} />
              <Route path="remarks" element={<ReviewerEvalHub />} />
              <Route path="history" element={<ReviewerRecordsHub />} />
              <Route path="sdg-publications" element={<ReviewerRecordsHub />} />
              <Route path="reports" element={<ReviewerRecordsHub />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="help" element={<HelpSupportPage />} />
            </Route>

            {/* Admin Portal */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRole="admin">
                  <PortalLayout role="admin" workspaceLabel="Admin Workspace" navItems={ADMIN_NAV} />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<CoordinatorDashboard />} />
              <Route path="portal-settings" element={<AdminSettingsHub />} />
              <Route path="system-settings" element={<AdminSettingsHub />} />
              <Route path="maintenance" element={<AdminSettingsHub />} />
              <Route path="calendar" element={<AdminSettingsHub />} />
              <Route path="coordinators" element={<Navigate to="/admin/faculty" replace />} />
              <Route path="faculty" element={<CoordinatorFacultyManagementPage />} />
              <Route path="students" element={<CoordinatorStudentManagementPage />} />
              <Route path="student-team-status" element={<StudentTeamStatusPage />} />
              <Route path="teams" element={<AdminTeamsHub />} />
              <Route path="teams-without-projects" element={<AdminTeamsHub />} />
              <Route path="projects" element={<CoordinatorProjectManagementPage />} />
              <Route path="supervisor-allocation" element={<AdminAllocationsHub />} />
              <Route path="reviewer-allocation" element={<AdminAllocationsHub />} />
              <Route path="review-scheduling" element={<AdminReviewsHub />} />
              <Route path="submissions" element={<CoordinatorSubmissionManagementPage />} />
              <Route path="student-marks" element={<AdminReviewsHub />} />
              <Route path="marks-audit" element={<AdminReviewsHub />} />
              <Route path="attendance" element={<PortalAttendanceOverviewPage />} />
              <Route path="templates" element={<AdminContentHub />} />
              <Route path="sdg-management" element={<AdminContentHub />} />
              <Route path="publications" element={<AdminContentHub />} />
              <Route path="bulk-import" element={<AdminDataHub />} />
              <Route path="bulk-export" element={<AdminDataHub />} />
              <Route path="reports" element={<AdminDataHub />} />
              <Route path="notifications-management" element={<CoordinatorNotificationManagementPage />} />
              <Route path="activity-logs" element={<CoordinatorActivityLogsPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="help" element={<HelpSupportPage />} />
            </Route>

            {/* Coordinator Portal */}
            <Route
              path="/coordinator"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <PortalLayout role="coordinator" workspaceLabel="Coordinator Workspace" navItems={COORDINATOR_NAV} />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<CoordinatorDashboard />} />
              <Route path="portal-settings" element={<CoordinatorSettingsHub />} />
              <Route path="system-settings" element={<CoordinatorSettingsHub />} />
              <Route path="calendar" element={<CoordinatorSettingsHub />} />
              <Route path="faculty" element={<CoordinatorTeamsHub />} />
              <Route path="students" element={<CoordinatorTeamsHub />} />
              <Route path="student-team-status" element={<StudentTeamStatusPage />} />
              <Route path="teams" element={<CoordinatorTeamsHub />} />
              <Route path="teams-without-projects" element={<CoordinatorTeamsHub />} />
              <Route path="projects" element={<CoordinatorProjectManagementPage />} />
              <Route path="attendance" element={<PortalAttendanceOverviewPage />} />
              <Route path="supervisor-allocation" element={<CoordinatorAllocationsHub />} />
              <Route path="reviewer-allocation" element={<CoordinatorAllocationsHub />} />
              <Route path="review-scheduling" element={<CoordinatorReviewsHub />} />
              <Route path="submissions" element={<CoordinatorSubmissionManagementPage />} />
              <Route path="student-marks" element={<CoordinatorReviewsHub />} />
              <Route path="marks-audit" element={<CoordinatorReviewsHub />} />
              <Route path="templates" element={<CoordinatorContentHub />} />
              <Route path="sdg-management" element={<CoordinatorContentHub />} />
              <Route path="publications" element={<CoordinatorContentHub />} />
              <Route path="bulk-import" element={<CoordinatorDataHub />} />
              <Route path="bulk-export" element={<CoordinatorDataHub />} />
              <Route path="reports" element={<CoordinatorDataHub />} />
              <Route path="notifications-management" element={<CoordinatorNotificationManagementPage />} />
              <Route path="activity-logs" element={<CoordinatorActivityLogsPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="help" element={<HelpSupportPage />} />
            </Route>

            {/* Super Coordinator Portal */}
            <Route
              path="/super-coordinator"
              element={
                <ProtectedRoute allowedRole="super_coordinator">
                  <PortalLayout role="super_coordinator" workspaceLabel="Super Coordinator Workspace" navItems={SUPER_COORDINATOR_NAV} />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<CoordinatorDashboard />} />
              <Route path="teams" element={<SuperCoordinatorTeamsHub />} />
              <Route path="teams-without-projects" element={<SuperCoordinatorTeamsHub />} />
              <Route path="students" element={<SuperCoordinatorTeamsHub />} />
              <Route path="student-team-status" element={<StudentTeamStatusPage />} />
              <Route path="projects" element={<CoordinatorProjectManagementPage />} />
              <Route path="attendance" element={<PortalAttendanceOverviewPage />} />
              <Route path="review-scheduling" element={<SuperCoordinatorReviewsHub />} />
              <Route path="submissions" element={<CoordinatorSubmissionManagementPage />} />
              <Route path="student-marks" element={<SuperCoordinatorReviewsHub />} />
              <Route path="marks-audit" element={<SuperCoordinatorReviewsHub />} />
              <Route path="templates" element={<SuperCoordinatorContentHub />} />
              <Route path="sdg-management" element={<SuperCoordinatorContentHub />} />
              <Route path="publications" element={<SuperCoordinatorContentHub />} />
              <Route path="reports" element={<SuperCoordinatorDataHub />} />
              <Route path="bulk-export" element={<SuperCoordinatorDataHub />} />
              <Route path="notifications-management" element={<CoordinatorNotificationManagementPage />} />
              <Route path="activity-logs" element={<CoordinatorActivityLogsPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="help" element={<HelpSupportPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

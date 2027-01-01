export type PortalRole = 'admin' | 'student' | 'supervisor' | 'reviewer' | 'coordinator' | 'super_coordinator';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  department?: string | null;
  designation?: string | null;
  bio?: string | null;
  avatar_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserRoleRow {
  id: string;
  user_id: string;
  role: PortalRole;
  is_active: boolean;
  created_at: string;
}

export interface StudentRecord {
  id: string;
  user_id: string;
  register_number: string;
  department: string;
  year: number;
  semester: number;
  section?: string | null;
  batch?: string | null;
  cgpa?: number | null;
  profile?: Profile;
}

export interface FacultyRecord {
  id: string;
  user_id: string;
  employee_id: string;
  department: string;
  designation: string;
  specialization?: string | null;
  max_teams: number;
  is_internal_reviewer_eligible: boolean;
  profile?: Profile;
}

export interface ReviewerAccount {
  id: string;
  user_id: string;
  reviewer_code: string;
  reviewer_type: 'internal' | 'external';
  external_label?: string | null;
  assigned_sections: string[];
  organization?: string | null;
  profile?: Profile;
}

export interface CoordinatorRecord {
  id: string;
  user_id: string;
  department: string;
  office_location?: string | null;
  profile?: Profile;
}

export interface Team {
  id: string;
  team_code: string;
  team_name: string;
  department: string;
  section?: string | null;
  academic_year_id?: string | null;
  status: 'active' | 'inactive';
  join_code?: string | null;
  created_by_student_id?: string | null;
  is_finalized?: boolean;
  finalized_at?: string | null;
  verification_coordinator_id?: string | null;
  max_members_override?: number | null;
  created_at: string;
}

export interface TeamLeaveRequest {
  id: string;
  team_id: string;
  student_id: string;
  reason?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  student?: StudentRecord & { profile?: Profile };
}

export interface TeamProjectPriority {
  id: string;
  team_id: string;
  project_id: string;
  rank: number;
  created_by?: string | null;
  created_at: string;
}

export interface TeamInvitation {
  id: string;
  team_id: string;
  invited_student_id: string;
  invited_by_student_id?: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  created_at: string;
  responded_at?: string | null;
  team?: Team;
  invited_student?: StudentRecord & { profile?: Profile };
}

export interface TeamMemberWithStudent {
  id: string;
  team_id: string;
  student_id: string;
  is_leader: boolean;
  joined_at: string;
  student?: StudentRecord & { profile?: Profile };
}

export interface Project {
  id: string;
  project_code: string;
  title: string;
  description: string;
  abstract?: string | null;
  domain: string;
  sdg_goal?: string | null;
  proposed_by?: string | null;
  is_exclusive: boolean;
  max_teams: number;
  status: 'open' | 'locked' | 'available' | 'claimed' | 'archived';
  academic_year_id?: string | null;
  supervisor_faculty_id?: string | null;
  internal_reviewer_id?: string | null;
  external_reviewer_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectAllocation {
  id: string;
  team_id: string;
  project_id: string;
  allocated_by?: string | null;
  allocation_type: 'student_claim' | 'coordinator_assign';
  status: 'allocated' | 'locked' | 'released';
  allocated_at: string;
  project?: Project;
  team?: Team;
}

export interface SupervisorAllocation {
  id: string;
  team_id: string;
  faculty_id: string;
  assigned_by?: string | null;
  assigned_at: string;
  faculty?: FacultyRecord & { profile?: Profile };
  team?: Team;
}

export interface ReviewerAllocation {
  id: string;
  team_id: string;
  reviewer_id: string;
  reviewer_type: 'internal' | 'external';
  review_stage?: number | null;
  assigned_by?: string | null;
  assigned_at: string;
  reviewer_profile?: Profile;
  team?: Team;
}

export interface CoordinatorAllocation {
  id: string;
  coordinator_id: string;
  team_id: string;
  academic_year_id?: string | null;
  assigned_by?: string | null;
  assigned_at: string;
  status: 'active' | 'inactive';
  coordinator?: Profile;
  team?: Team;
}

export interface AcademicYear {
  id: string;
  name: string;
  is_current: boolean;
  start_date?: string | null;
  end_date?: string | null;
}

export interface AcademicSettings {
  id: string;
  academic_year_id?: string | null;
  portal_open: boolean;
  project_priority_open?: boolean;
  project_selection_open: boolean;
  project_selection_start?: string | null;
  project_selection_end?: string | null;
  submission_open: boolean;
  submission_deadline?: string | null;
  team_formation_open?: boolean;
  team_formation_deadline?: string | null;
  min_team_size?: number;
  max_team_size: number;
  allow_exclusive_projects: boolean;
  external_review_enabled?: boolean;
  review_0_max: number;
  review_1_max: number;
  review_2_max: number;
  review_3_max: number;
  updated_at: string;
}

export interface ReviewSchedule {
  id: string;
  academic_year_id?: string | null;
  stage: 0 | 1 | 2 | 3;
  title: string;
  description?: string | null;
  scheduled_date: string;
  start_time: string;
  end_time: string;
  venue?: string | null;
  eligible_departments: string[];
  status: 'scheduled' | 'ongoing' | 'completed' | 'cancelled';
  review_type?: 'supervisor' | 'internal_reviewer' | 'external_reviewer' | 'general';
  team_id?: string | null;
  coordinator_id?: string | null;
  created_by?: string | null;
  is_published?: boolean;
  external_review_enabled?: boolean;
}

export interface ReviewCriterion {
  id: string;
  stage: 0 | 1 | 2 | 3;
  criterion_key: string;
  criterion_label: string;
  max_marks: number;
  display_order: number;
}

export interface ReviewUploadRequirement {
  id: string;
  stage: 0 | 1 | 2 | 3;
  title: string;
  template_id?: string | null;
  coordinator_id?: string | null;
  is_required: boolean;
  created_at: string;
  template?: TemplateItem | null;
}

export interface ReviewSubmission {
  id: string;
  team_id: string;
  stage: 0 | 1 | 2 | 3;
  requirement_id?: string | null;
  file_name: string;
  file_path: string;
  file_size_bytes: number;
  mime_type: string;
  version: number;
  status: 'submitted' | 'under_review' | 'approved' | 'revision_requested';
  uploaded_by: string;
  uploaded_at: string;
  updated_at: string;
  verified_by?: string | null;
  verified_at?: string | null;
  review_type?: 'supervisor' | 'internal_reviewer' | 'external_reviewer' | 'general';
  sdg_submission_id?: string | null;
  team?: Team;
}

export type EvaluatorRole = 'supervisor' | 'internal_reviewer' | 'external_reviewer';

export interface ReviewMarks {
  id: string;
  team_id: string;
  student_id?: string | null;
  stage: 0 | 1 | 2 | 3;
  evaluator_id: string;
  evaluator_role: EvaluatorRole;
  criteria_scores: Record<string, number>;
  total_marks: number;
  max_marks: number;
  is_submitted: boolean;
  is_finalized: boolean;
  is_published?: boolean;
  published_at?: string | null;
  finalized_by?: string | null;
  finalized_at?: string | null;
  created_at: string;
  updated_at: string;
  team?: Team;
}

export interface ReviewRemark {
  id: string;
  team_id: string;
  stage: 0 | 1 | 2 | 3;
  author_id: string;
  author_role: EvaluatorRole | 'coordinator';
  criterion_key?: string | null;
  remark: string;
  created_at: string;
  author?: Profile;
}

export interface AttendanceRecord {
  id: string;
  team_id: string;
  student_id: string;
  attendance_date: string;
  status: 'present' | 'absent' | 'late' | 'excused';
  remarks?: string | null;
  marked_by: string;
  created_at: string;
  student?: StudentRecord & { profile?: Profile };
  team?: Team;
}

export interface Instruction {
  id: string;
  title: string;
  content: string;
  is_important: boolean;
  target_team_ids: string[];
  attachment_name?: string | null;
  attachment_path?: string | null;
  created_by: string;
  created_at: string;
  author?: Profile;
}

export interface SdgSubmission {
  id: string;
  team_id: string;
  sdg_number: number;
  sdg_title: string;
  description: string;
  alignment_notes?: string | null;
  document_name?: string | null;
  document_path?: string | null;
  status: 'pending' | 'verified' | 'needs_revision';
  reviewed_by?: string | null;
  review_notes?: string | null;
  submitted_by: string;
  created_at: string;
  team?: Team;
}

export interface Publication {
  id: string;
  team_id: string;
  title: string;
  authors: string;
  venue: string;
  publication_type: 'journal' | 'conference' | 'book_chapter' | 'patent' | 'preprint';
  publication_date?: string | null;
  doi_or_url?: string | null;
  proof_name?: string | null;
  proof_path?: string | null;
  status: 'submitted' | 'verified' | 'rejected';
  verified_by?: string | null;
  submitted_by: string;
  created_at: string;
  team?: Team;
}

export interface TemplateItem {
  id: string;
  title: string;
  description?: string | null;
  category: 'review' | 'sdg' | 'publication' | 'general';
  file_name: string;
  file_path: string;
  file_format: string;
  file_size_bytes?: number | null;
  is_active: boolean;
  created_at: string;
}

export interface TeamTask {
  id: string;
  team_id: string;
  title: string;
  description?: string | null;
  assigned_to?: string | null;
  status: 'todo' | 'in_progress' | 'completed';
  due_date?: string | null;
  created_at: string;
  assignee?: StudentRecord & { profile?: Profile };
}

export interface Meeting {
  id: string;
  team_id: string;
  title: string;
  agenda?: string | null;
  meeting_date: string;
  location_or_link?: string | null;
  status: 'scheduled' | 'completed' | 'cancelled';
  is_published?: boolean;
  notes?: string | null;
  attendance_records?: Record<string, 'present' | 'absent' | 'late' | 'excused'> | null;
  document_name?: string | null;
  document_path?: string | null;
  uploaded_by?: string | null;
  uploaded_at?: string | null;
  created_at: string;
}

export interface Discussion {
  id: string;
  team_id: string;
  title: string;
  created_by: string;
  created_at: string;
}

export interface DiscussionMessage {
  id: string;
  discussion_id: string;
  team_id: string;
  sender_id: string;
  message: string;
  attachment_name?: string | null;
  attachment_path?: string | null;
  parent_message_id?: string | null;
  created_at: string;
  sender?: Profile;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: 'review' | 'submission' | 'instruction' | 'allocation' | 'announcement' | 'system';
  target_role?: PortalRole | null;
  target_user_id?: string | null;
  target_team_id?: string | null;
  created_at: string;
  is_read?: boolean;
}

export interface SupportRequest {
  id: string;
  user_id: string;
  role: PortalRole;
  subject: string;
  category: string;
  description: string;
  attachment_name?: string | null;
  attachment_path?: string | null;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  resolution_notes?: string | null;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  actor_id?: string | null;
  actor_role?: string | null;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor?: Profile;
}

-- Migration 0062:
-- 1. Reset teams, reviews (main & monitoring), uploads, SDG submissions, attendance, and marks.
-- 2. Enforce default team size = 2 with per-team admin override (max_members_override).
-- 3. Add coordinator_sections table so each section (A-E) has an assigned Coordinator.
-- 4. Remove pre-upload verification trigger on review_marks so Supervisor & Reviewer enter marks first.

DELETE FROM public.review_remarks;
DELETE FROM public.review_marks;
DELETE FROM public.review_submissions;
DELETE FROM public.sdg_submissions;
DELETE FROM public.attendance;
DELETE FROM public.meetings;
DELETE FROM public.review_schedules;
DELETE FROM public.supervisor_allocations;
DELETE FROM public.reviewer_allocations;
DELETE FROM public.coordinator_allocations;
DELETE FROM public.project_allocations;
-- Unlock all projects before deleting teams (projects.locked_by_team_id FK)
UPDATE public.projects SET locked_by_team_id = NULL, status = 'open' WHERE true;

DELETE FROM public.team_leave_requests;
DELETE FROM public.team_members;
DELETE FROM public.teams;
DELETE FROM public.notification_reads;
DELETE FROM public.notifications;

-- Default team formation size: 2 per team
UPDATE public.academic_settings SET min_team_size = 2, max_team_size = 2 WHERE true;

-- Allow Admin to increase max size of any specific team
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS max_members_override int;

-- Section -> Coordinator mapping (each section has one Coordinator)
CREATE TABLE IF NOT EXISTS public.coordinator_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section text NOT NULL UNIQUE,
  coordinator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.coordinator_sections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can view coordinator sections" ON public.coordinator_sections;
CREATE POLICY "Authenticated can view coordinator sections"
  ON public.coordinator_sections FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin can manage coordinator sections" ON public.coordinator_sections;
CREATE POLICY "Admin can manage coordinator sections"
  ON public.coordinator_sections FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role = 'admin' AND ur.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role = 'admin' AND ur.is_active = true
    )
  );

ALTER TABLE public.coordinator_sections REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'coordinator_sections'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.coordinator_sections;
  END IF;
END $$;

-- Drop pre-upload verification gate on review_marks (marks entry now happens before student upload)
DROP TRIGGER IF EXISTS trg_enforce_review_marks_verification ON public.review_marks;
DROP FUNCTION IF EXISTS public.enforce_review_marks_verification();

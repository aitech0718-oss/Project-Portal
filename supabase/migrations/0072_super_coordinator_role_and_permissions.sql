-- 0072: Add super_coordinator role, restrict review_schedules & project creation,
-- and grant super_coordinator cross-section read + scheduling permissions.

ALTER TABLE public.user_roles
  DROP CONSTRAINT IF EXISTS user_roles_role_check;

ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_role_check
  CHECK (role IN ('admin', 'student', 'supervisor', 'reviewer', 'coordinator', 'super_coordinator'));

CREATE OR REPLACE FUNCTION public.is_super_coordinator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('admin', 'super_coordinator')
      AND is_active = true
  );
$$;

-- Only Admin & Super Coordinator can manage review_schedules (not regular Coordinator)
DROP POLICY IF EXISTS "Coordinators manage review_schedules" ON public.review_schedules;
DROP POLICY IF EXISTS "Staff manage review_schedules" ON public.review_schedules;
DROP POLICY IF EXISTS "Super Coordinators manage review_schedules" ON public.review_schedules;
CREATE POLICY "Super Coordinators manage review_schedules"
  ON public.review_schedules
  FOR ALL
  TO authenticated
  USING (public.is_super_coordinator())
  WITH CHECK (public.is_super_coordinator());

-- Only Admin & Super Coordinator can create projects (regular Coordinator cannot create projects)
DROP POLICY IF EXISTS "Coordinators create projects" ON public.projects;
DROP POLICY IF EXISTS "Staff create projects" ON public.projects;
DROP POLICY IF EXISTS "Super Coordinators manage projects" ON public.projects;
CREATE POLICY "Super Coordinators manage projects"
  ON public.projects
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_super_coordinator());

-- Grant super_coordinator read access across academic tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'teams',
    'team_members',
    'students',
    'faculty',
    'projects',
    'project_allocations',
    'supervisor_allocations',
    'reviewer_allocations',
    'coordinator_allocations',
    'coordinator_sections',
    'review_submissions',
    'review_marks',
    'review_remarks',
    'attendance',
    'meetings',
    'sdg_submissions',
    'publications',
    'templates',
    'activity_logs',
    'notifications'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl AND policyname = 'Super coordinator read ' || tbl
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_super_coordinator())',
        'Super coordinator read ' || tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- Allow super_coordinator to manage review_upload_requirements
DROP POLICY IF EXISTS "Staff manage review_upload_requirements" ON public.review_upload_requirements;
CREATE POLICY "Staff manage review_upload_requirements"
  ON public.review_upload_requirements
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'super_coordinator', 'coordinator', 'supervisor', 'reviewer')
        AND ur.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'super_coordinator', 'coordinator', 'supervisor', 'reviewer')
        AND ur.is_active = true
    )
  );

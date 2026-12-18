-- ============================================================================
-- 0038_fix_teams_rls_recursion.sql
-- Eliminate infinite RLS recursion between teams and team_members using
-- SECURITY DEFINER helper functions + safe defaults on teams legacy columns.
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.teams_team_no_seq START 100;
ALTER TABLE public.teams ALTER COLUMN batch_id DROP NOT NULL;
ALTER TABLE public.teams ALTER COLUMN batch_code SET DEFAULT 'IT';
ALTER TABLE public.teams ALTER COLUMN team_no SET DEFAULT nextval('public.teams_team_no_seq');

CREATE OR REPLACE FUNCTION public.my_student_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.students WHERE user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.my_team_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tm.team_id
  FROM public.team_members tm
  JOIN public.students s ON s.id = tm.student_id
  WHERE s.user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_team_leader(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members tm
    JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = p_team_id
      AND s.user_id = auth.uid()
      AND tm.is_leader = true
  );
$$;

CREATE OR REPLACE FUNCTION public.team_has_members(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.team_members WHERE team_id = p_team_id);
$$;

-- Clean up recursive policies on teams
DROP POLICY IF EXISTS "Students read teams by join_code or membership" ON public.teams;
DROP POLICY IF EXISTS "Leader update or delete draft team" ON public.teams;
DROP POLICY IF EXISTS "Students create draft teams" ON public.teams;
DROP POLICY IF EXISTS "Students can read own team" ON public.teams;

CREATE POLICY "Authenticated read teams" ON public.teams
  FOR SELECT TO authenticated
  USING (
    public.is_coordinator()
    OR id = public.my_team_id()
    OR join_code IS NOT NULL
  );

CREATE POLICY "Students create draft teams" ON public.teams
  FOR INSERT TO authenticated
  WITH CHECK (
    public.my_student_id() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.academic_settings WHERE portal_open = true AND team_formation_open = true)
  );

CREATE POLICY "Leader update draft team" ON public.teams
  FOR UPDATE TO authenticated
  USING (public.is_coordinator() OR (is_finalized = false AND (public.is_team_leader(id) OR created_by_student_id = public.my_student_id())))
  WITH CHECK (true);

CREATE POLICY "Leader delete empty draft team" ON public.teams
  FOR DELETE TO authenticated
  USING (public.is_coordinator() OR (is_finalized = false AND NOT public.team_has_members(id)));

-- Clean up recursive policies on team_members
DROP POLICY IF EXISTS "Students join or leader remove team_members" ON public.team_members;
DROP POLICY IF EXISTS "Students can read own team member row" ON public.team_members;
DROP POLICY IF EXISTS "Students can read teammates" ON public.team_members;

CREATE POLICY "Read team_members non-recursive" ON public.team_members
  FOR SELECT TO authenticated
  USING (
    public.is_coordinator()
    OR student_id = public.my_student_id()
    OR team_id = public.my_team_id()
    OR user_id = auth.uid()
  );

CREATE POLICY "Students join draft team_members" ON public.team_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_coordinator()
    OR student_id = public.my_student_id()
  );

CREATE POLICY "Leader or self remove draft team_members" ON public.team_members
  FOR DELETE TO authenticated
  USING (
    public.is_coordinator()
    OR student_id = public.my_student_id()
    OR public.is_team_leader(team_id)
  );

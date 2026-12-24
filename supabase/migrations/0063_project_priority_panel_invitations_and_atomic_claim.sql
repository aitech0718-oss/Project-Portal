-- Migration 0063:
-- 1. academic_settings.project_priority_open toggle for Project View & Top-5 Priority window
-- 2. projects panel columns (supervisor_faculty_id, internal_reviewer_id, external_reviewer_id)
-- 3. team_project_priorities table (Team Leader selects top 5 projects)
-- 4. team_invitations table (Team Leader invites available same-section students)
-- 5. Upgraded atomic claim_project RPC (Team Leader only + row lock + auto panel assignment)

ALTER TABLE public.academic_settings
  ADD COLUMN IF NOT EXISTS project_priority_open boolean NOT NULL DEFAULT false;

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS supervisor_faculty_id uuid REFERENCES public.faculty(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS internal_reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS external_reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Team Top-5 Project Priorities
CREATE TABLE IF NOT EXISTS public.team_project_priorities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  rank int NOT NULL CHECK (rank BETWEEN 1 AND 5),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, project_id),
  UNIQUE (team_id, rank)
);

ALTER TABLE public.team_project_priorities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Team members and staff can view project priorities" ON public.team_project_priorities;
CREATE POLICY "Team members and staff can view project priorities"
  ON public.team_project_priorities FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = team_project_priorities.team_id AND tm.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role IN ('admin', 'coordinator') AND ur.is_active = true
    )
  );

DROP POLICY IF EXISTS "Team leader can manage project priorities" ON public.team_project_priorities;
CREATE POLICY "Team leader can manage project priorities"
  ON public.team_project_priorities FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = team_project_priorities.team_id AND tm.user_id = auth.uid() AND tm.is_leader = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = team_project_priorities.team_id AND tm.user_id = auth.uid() AND tm.is_leader = true
    )
  );

-- Team Invitations for available students
CREATE TABLE IF NOT EXISTS public.team_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  invited_student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  invited_by_student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  UNIQUE (team_id, invited_student_id)
);

ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students and staff can view relevant invitations" ON public.team_invitations;
CREATE POLICY "Students and staff can view relevant invitations"
  ON public.team_invitations FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = team_invitations.invited_student_id AND s.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = team_invitations.team_id AND tm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('admin', 'coordinator') AND ur.is_active = true)
  );

DROP POLICY IF EXISTS "Team leader can create or cancel invitations" ON public.team_invitations;
CREATE POLICY "Team leader can create or cancel invitations"
  ON public.team_invitations FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = team_invitations.team_id AND tm.user_id = auth.uid() AND tm.is_leader = true
    )
  );

DROP POLICY IF EXISTS "Invited student or team leader can update invitations" ON public.team_invitations;
CREATE POLICY "Invited student or team leader can update invitations"
  ON public.team_invitations FOR UPDATE
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = team_invitations.invited_student_id AND s.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = team_invitations.team_id AND tm.user_id = auth.uid() AND tm.is_leader = true)
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = team_invitations.invited_student_id AND s.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = team_invitations.team_id AND tm.user_id = auth.uid() AND tm.is_leader = true)
  );

-- Enable Realtime on new tables
ALTER TABLE public.team_project_priorities REPLICA IDENTITY FULL;
ALTER TABLE public.team_invitations REPLICA IDENTITY FULL;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['team_project_priorities', 'team_invitations'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', t);
    END IF;
  END LOOP;
END $$;

-- Atomic project claim RPC: Team Leader only + row lock + auto-assign project panel
CREATE OR REPLACE FUNCTION public.claim_project(p_team_id uuid, p_project_id uuid)
RETURNS TABLE(success boolean, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_leader boolean;
  v_team_finalized boolean;
  v_settings record;
  v_proj record;
BEGIN
  SELECT portal_open, project_selection_open
  INTO v_settings
  FROM public.academic_settings
  ORDER BY updated_at DESC
  LIMIT 1;

  IF v_settings IS NULL OR NOT (v_settings.portal_open AND v_settings.project_selection_open) THEN
    RETURN QUERY SELECT false, 'Project selection is currently closed by the Admin.';
    RETURN;
  END IF;

  SELECT tm.is_leader INTO v_is_leader
  FROM public.team_members tm
  WHERE tm.user_id = auth.uid() AND tm.team_id = p_team_id
  LIMIT 1;

  IF v_is_leader IS NULL THEN
    RETURN QUERY SELECT false, 'You are not a member of this team.';
    RETURN;
  END IF;

  IF NOT v_is_leader THEN
    RETURN QUERY SELECT false, 'Only the Team Leader can claim a project during the selection window.';
    RETURN;
  END IF;

  SELECT is_finalized INTO v_team_finalized
  FROM public.teams
  WHERE id = p_team_id;

  IF NOT COALESCE(v_team_finalized, false) THEN
    RETURN QUERY SELECT false, 'Team must be finalized before claiming a project.';
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.project_allocations pa WHERE pa.team_id = p_team_id) THEN
    RETURN QUERY SELECT false, 'Your team has already claimed a project.';
    RETURN;
  END IF;

  SELECT * INTO v_proj
  FROM public.projects
  WHERE id = p_project_id
  FOR UPDATE;

  IF v_proj IS NULL THEN
    RETURN QUERY SELECT false, 'Project not found.';
    RETURN;
  END IF;

  IF v_proj.status <> 'open' OR v_proj.locked_by_team_id IS NOT NULL THEN
    RETURN QUERY SELECT false, 'This project was already claimed and locked by another team.';
    RETURN;
  END IF;

  INSERT INTO public.project_allocations (team_id, project_id, allocated_by, status)
  VALUES (p_team_id, p_project_id, auth.uid(), 'allocated');

  UPDATE public.projects
  SET status = 'locked',
      locked_by_team_id = p_team_id,
      updated_at = now()
  WHERE id = p_project_id;

  -- Auto-assign project's panel (Supervisor & Reviewers) to the claiming team
  IF v_proj.supervisor_faculty_id IS NOT NULL THEN
    INSERT INTO public.supervisor_allocations (team_id, faculty_id, assigned_by)
    VALUES (p_team_id, v_proj.supervisor_faculty_id, auth.uid())
    ON CONFLICT (team_id) DO UPDATE
      SET faculty_id = EXCLUDED.faculty_id,
          assigned_by = EXCLUDED.assigned_by;
  END IF;

  IF v_proj.internal_reviewer_id IS NOT NULL THEN
    INSERT INTO public.reviewer_allocations (team_id, reviewer_id, reviewer_type, assigned_by)
    VALUES (p_team_id, v_proj.internal_reviewer_id, 'internal', auth.uid())
    ON CONFLICT (team_id, reviewer_type) DO UPDATE
      SET reviewer_id = EXCLUDED.reviewer_id,
          assigned_by = EXCLUDED.assigned_by;
  END IF;

  IF v_proj.external_reviewer_id IS NOT NULL THEN
    INSERT INTO public.reviewer_allocations (team_id, reviewer_id, reviewer_type, assigned_by)
    VALUES (p_team_id, v_proj.external_reviewer_id, 'external', auth.uid())
    ON CONFLICT (team_id, reviewer_type) DO UPDATE
      SET reviewer_id = EXCLUDED.reviewer_id,
          assigned_by = EXCLUDED.assigned_by;
  END IF;

  RETURN QUERY SELECT true, 'Project claimed and panel assigned successfully.';
EXCEPTION
  WHEN unique_violation THEN
    RETURN QUERY SELECT false, 'This project or team already has an allocation.';
END;
$$;

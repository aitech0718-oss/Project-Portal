-- Atomic real-time project claim RPC + Realtime publication for instant multi-team sync

ALTER TABLE public.project_allocations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'project_allocations' AND policyname = 'Authenticated users can read project_allocations'
  ) THEN
    CREATE POLICY "Authenticated users can read project_allocations"
      ON public.project_allocations FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'project_allocations' AND policyname = 'Coordinators manage project_allocations'
  ) THEN
    CREATE POLICY "Coordinators manage project_allocations"
      ON public.project_allocations FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true
        )
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.claim_project(p_team_id uuid, p_project_id uuid)
RETURNS TABLE(success boolean, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member_team_id uuid;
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
    RETURN QUERY SELECT false, 'Project selection is currently closed by the Coordinator.';
    RETURN;
  END IF;

  SELECT tm.team_id INTO v_member_team_id
  FROM public.team_members tm
  WHERE tm.user_id = auth.uid() AND tm.team_id = p_team_id
  LIMIT 1;

  IF v_member_team_id IS NULL THEN
    RETURN QUERY SELECT false, 'You are not a member of this team.';
    RETURN;
  END IF;

  SELECT is_finalized INTO v_team_finalized
  FROM public.teams
  WHERE id = p_team_id;

  IF NOT COALESCE(v_team_finalized, false) THEN
    RETURN QUERY SELECT false, 'Your team must be finalized before claiming a project.';
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.project_allocations
    WHERE team_id = p_team_id AND status IN ('allocated', 'locked')
  ) THEN
    RETURN QUERY SELECT false, 'Your team has already claimed a project.';
    RETURN;
  END IF;

  -- Lock the project row atomically
  SELECT id, status, is_exclusive, max_teams
  INTO v_proj
  FROM public.projects
  WHERE id = p_project_id
  FOR UPDATE;

  IF v_proj IS NULL THEN
    RETURN QUERY SELECT false, 'Project not found.';
    RETURN;
  END IF;

  IF v_proj.status NOT IN ('open', 'available') THEN
    RETURN QUERY SELECT false, 'Project is already claimed or locked.';
    RETURN;
  END IF;

  IF v_proj.is_exclusive AND EXISTS (
    SELECT 1 FROM public.project_allocations
    WHERE project_id = p_project_id AND status IN ('allocated', 'locked')
  ) THEN
    RETURN QUERY SELECT false, 'Project was just claimed by another team.';
    RETURN;
  END IF;

  INSERT INTO public.project_allocations (team_id, project_id, allocation_type, status)
  VALUES (p_team_id, p_project_id, 'student_claim', 'allocated');

  IF v_proj.is_exclusive THEN
    UPDATE public.projects
    SET status = 'locked', locked_by_team_id = p_team_id, locked_at = now(), updated_at = now()
    WHERE id = p_project_id;
  END IF;

  UPDATE public.teams
  SET selected_project_id = p_project_id, locked_by_user_id = auth.uid(), locked_at = now()
  WHERE id = p_team_id;

  RETURN QUERY SELECT true, 'Project successfully claimed and locked to your team.';
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_project(uuid, uuid) TO authenticated;

-- Enable Realtime on projects and project_allocations
ALTER TABLE public.projects REPLICA IDENTITY FULL;
ALTER TABLE public.project_allocations REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'projects'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.projects;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'project_allocations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.project_allocations;
  END IF;
END $$;

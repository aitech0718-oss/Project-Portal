-- 0064: Ensure academic_settings RLS for Admin + authenticated read, and enforce time bounds in claim_project

ALTER TABLE public.academic_settings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'academic_settings' AND policyname = 'Authenticated read academic_settings'
  ) THEN
    CREATE POLICY "Authenticated read academic_settings"
      ON public.academic_settings
      FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'academic_settings' AND policyname = 'Admin manage academic_settings'
  ) THEN
    CREATE POLICY "Admin manage academic_settings"
      ON public.academic_settings
      FOR ALL
      TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;
END $$;

-- Update claim_project RPC to also enforce project_selection_start and project_selection_end time bounds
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
  SELECT portal_open, project_selection_open, project_selection_start, project_selection_end
  INTO v_settings
  FROM public.academic_settings
  ORDER BY updated_at DESC
  LIMIT 1;

  IF v_settings IS NULL
     OR NOT (v_settings.portal_open AND v_settings.project_selection_open)
     OR (v_settings.project_selection_start IS NOT NULL AND now() < v_settings.project_selection_start)
     OR (v_settings.project_selection_end IS NOT NULL AND now() > v_settings.project_selection_end)
  THEN
    RETURN QUERY SELECT false, 'Project selection is currently outside the active selection window.';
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

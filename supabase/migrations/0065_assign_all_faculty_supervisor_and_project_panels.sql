-- 0065: Assign supervisor role to all faculty, remove external reviewer concept,
-- assign supervisor & internal reviewer to all projects, and log project claims in activity_logs.

-- 1. Ensure every faculty member has the 'supervisor' role active
INSERT INTO public.user_roles (user_id, role, is_active)
SELECT f.user_id, 'supervisor', true
FROM public.faculty f
WHERE f.user_id IS NOT NULL
ON CONFLICT (user_id, role) DO UPDATE SET is_active = true;

-- 2. Remove external reviewer configuration/allocations
UPDATE public.academic_settings SET external_review_enabled = false WHERE true;
UPDATE public.review_schedules SET external_review_enabled = false WHERE true;
UPDATE public.projects SET external_reviewer_id = NULL WHERE external_reviewer_id IS NOT NULL;
DELETE FROM public.reviewer_allocations WHERE reviewer_type = 'external';

-- 3. Assign Supervisor (faculty.id) and Internal Reviewer (faculty.user_id / profiles.id) for all projects missing them
DO $$
DECLARE
  v_fac_ids uuid[];
  v_fac_user_ids uuid[];
  v_fac_count int;
  v_proj record;
  v_idx int := 0;
  v_sup_idx int;
  v_rev_idx int;
  v_sup_id uuid;
  v_rev_id uuid;
BEGIN
  SELECT array_agg(id ORDER BY employee_id, id), array_agg(user_id ORDER BY employee_id, id)
  INTO v_fac_ids, v_fac_user_ids
  FROM public.faculty
  WHERE user_id IS NOT NULL;

  v_fac_count := COALESCE(array_length(v_fac_ids, 1), 0);
  IF v_fac_count >= 2 THEN
    FOR v_proj IN
      SELECT id, supervisor_faculty_id, internal_reviewer_id
      FROM public.projects
      ORDER BY project_code, created_at
    LOOP
      v_sup_idx := (v_idx % v_fac_count) + 1;
      v_rev_idx := ((v_idx + 1) % v_fac_count) + 1;
      v_sup_id := COALESCE(v_proj.supervisor_faculty_id, v_fac_ids[v_sup_idx]);
      v_rev_id := COALESCE(v_proj.internal_reviewer_id, v_fac_user_ids[v_rev_idx]);

      -- Ensure reviewer is a different person than supervisor
      IF EXISTS (SELECT 1 FROM public.faculty f WHERE f.id = v_sup_id AND f.user_id = v_rev_id) THEN
        v_rev_idx := ((v_idx + 2) % v_fac_count) + 1;
        v_rev_id := v_fac_user_ids[v_rev_idx];
      END IF;

      UPDATE public.projects
      SET supervisor_faculty_id = v_sup_id,
          internal_reviewer_id = v_rev_id,
          external_reviewer_id = NULL
      WHERE id = v_proj.id;

      v_idx := v_idx + 1;
    END LOOP;
  ELSIF v_fac_count = 1 THEN
    UPDATE public.projects
    SET supervisor_faculty_id = COALESCE(supervisor_faculty_id, v_fac_ids[1]),
        external_reviewer_id = NULL;
  END IF;
END $$;

-- 4. Update claim_project RPC: remove external_reviewer assignment & log project_claimed to activity_logs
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

  INSERT INTO public.activity_logs (actor_id, actor_role, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    'student',
    'project_claimed',
    'project_allocations',
    p_project_id,
    jsonb_build_object('team_id', p_team_id, 'project_code', v_proj.project_code, 'title', v_proj.title)
  );

  RETURN QUERY SELECT true, 'Project claimed and panel assigned successfully.';
EXCEPTION
  WHEN unique_violation THEN
    RETURN QUERY SELECT false, 'This project or team already has an allocation.';
END;
$$;

-- 0075: High-concurrency optimization for 200+ simultaneous logins & project claims
-- 1. Single-round-trip login bootstrap RPC (reduces 15+ queries per login to 1 RPC)
-- 2. Non-blocking FOR UPDATE NOWAIT in claim_project() to eliminate lock-queue timeouts
-- 3. Performance indexes for fast project, allocation, role, and team lookups

-- ============================================================================
-- 1. PERFORMANCE INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_projects_status_code ON public.projects (status, project_code);
CREATE INDEX IF NOT EXISTS idx_project_allocations_status_proj ON public.project_allocations (status, project_id, team_id);
CREATE INDEX IF NOT EXISTS idx_team_members_user_team ON public.team_members (user_id, team_id);
CREATE INDEX IF NOT EXISTS idx_team_members_student ON public.team_members (student_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_user_active ON public.user_roles (user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_team_project_priorities_team_rank ON public.team_project_priorities (team_id, rank);

-- ============================================================================
-- 2. SINGLE-CALL LOGIN BOOTSTRAP RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_login_bootstrap()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile jsonb;
  v_roles jsonb;
  v_student jsonb;
  v_faculty jsonb;
  v_reviewer jsonb;
  v_coordinator jsonb;
  v_settings jsonb;
  v_team_id uuid;
  v_is_leader boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT to_jsonb(p.*) INTO v_profile FROM public.profiles p WHERE p.id = v_uid LIMIT 1;

  SELECT COALESCE(jsonb_agg(ur.role ORDER BY ur.role), '[]'::jsonb)
  INTO v_roles
  FROM public.user_roles ur
  WHERE ur.user_id = v_uid AND ur.is_active = true;

  SELECT to_jsonb(s.*) INTO v_student FROM public.students s WHERE s.user_id = v_uid LIMIT 1;
  SELECT to_jsonb(f.*) INTO v_faculty FROM public.faculty f WHERE f.user_id = v_uid LIMIT 1;
  SELECT to_jsonb(r.*) INTO v_reviewer FROM public.reviewer_accounts r WHERE r.user_id = v_uid LIMIT 1;
  SELECT to_jsonb(c.*) INTO v_coordinator FROM public.coordinators c WHERE c.user_id = v_uid LIMIT 1;

  SELECT to_jsonb(st.*) INTO v_settings
  FROM (
    SELECT portal_open, project_selection_open, project_selection_start, project_selection_end,
           project_priority_open, project_priority_start, project_priority_end
    FROM public.academic_settings
    ORDER BY updated_at DESC
    LIMIT 1
  ) st;

  IF v_student IS NOT NULL THEN
    SELECT tm.team_id, COALESCE(tm.is_leader, false)
    INTO v_team_id, v_is_leader
    FROM public.team_members tm
    WHERE tm.student_id = (v_student->>'id')::uuid
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'profile', v_profile,
    'roles', v_roles,
    'student', v_student,
    'faculty', v_faculty,
    'reviewer', v_reviewer,
    'coordinator', v_coordinator,
    'team_id', v_team_id,
    'is_team_leader', v_is_leader,
    'settings', v_settings
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_login_bootstrap() TO authenticated;

-- ============================================================================
-- 3. NON-BLOCKING ATOMIC claim_project() WITH FOR UPDATE NOWAIT
-- ============================================================================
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
  v_alloc_count int;
BEGIN
  SET LOCAL lock_timeout = '1500ms';
  SET LOCAL statement_timeout = '5000ms';

  SELECT portal_open, project_selection_open, project_selection_start, project_selection_end
  INTO v_settings
  FROM public.academic_settings
  ORDER BY updated_at DESC
  LIMIT 1;

  IF v_settings IS NULL OR NOT (v_settings.portal_open AND v_settings.project_selection_open) THEN
    RETURN QUERY SELECT false, 'Project selection is currently closed by the Admin.';
    RETURN;
  END IF;

  IF v_settings.project_selection_start IS NOT NULL AND now() < v_settings.project_selection_start THEN
    RETURN QUERY SELECT false, 'Project selection window has not started yet.';
    RETURN;
  END IF;

  IF v_settings.project_selection_end IS NOT NULL AND now() > v_settings.project_selection_end THEN
    RETURN QUERY SELECT false, 'Project selection window has ended.';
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

  IF EXISTS (
    SELECT 1 FROM public.project_allocations pa
    WHERE pa.team_id = p_team_id AND pa.status IN ('allocated', 'locked')
  ) THEN
    RETURN QUERY SELECT false, 'Your team has already claimed a project.';
    RETURN;
  END IF;

  -- Non-blocking row lock: fail fast in <1ms if another transaction is locking this exact project
  SELECT * INTO v_proj
  FROM public.projects
  WHERE id = p_project_id
  FOR UPDATE NOWAIT;

  IF v_proj IS NULL THEN
    RETURN QUERY SELECT false, 'Project not found.';
    RETURN;
  END IF;

  IF v_proj.status NOT IN ('open', 'available') OR v_proj.locked_by_team_id IS NOT NULL THEN
    RETURN QUERY SELECT false, 'This project was already claimed and locked by another team.';
    RETURN;
  END IF;

  SELECT COUNT(*)::int INTO v_alloc_count
  FROM public.project_allocations pa
  WHERE pa.project_id = p_project_id AND pa.status IN ('allocated', 'locked');

  IF v_proj.is_exclusive AND v_alloc_count >= 1 THEN
    RETURN QUERY SELECT false, 'This project was already claimed by another team.';
    RETURN;
  END IF;

  IF NOT v_proj.is_exclusive AND v_alloc_count >= GREATEST(COALESCE(v_proj.max_teams, 1), 1) THEN
    RETURN QUERY SELECT false, 'Maximum team limit reached for this project.';
    RETURN;
  END IF;

  INSERT INTO public.project_allocations (team_id, project_id, allocated_by, status)
  VALUES (p_team_id, p_project_id, auth.uid(), 'allocated');

  IF v_proj.is_exclusive OR (v_alloc_count + 1) >= GREATEST(COALESCE(v_proj.max_teams, 1), 1) THEN
    UPDATE public.projects
    SET status = 'locked',
        locked_by_team_id = p_team_id,
        updated_at = now()
    WHERE id = p_project_id;
  END IF;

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
  WHEN lock_not_available THEN
    RETURN QUERY SELECT false, 'Another team is claiming this project right now. Please select another available project.';
  WHEN unique_violation THEN
    RETURN QUERY SELECT false, 'This project or team already has an allocation.';
  WHEN query_canceled THEN
    RETURN QUERY SELECT false, 'Server is busy handling concurrent requests. Please try again.';
END;
$$;

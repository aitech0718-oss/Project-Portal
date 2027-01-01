-- 0076: Fix get_login_bootstrap() selecting non-existent project_priority_start/end columns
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
  FROM public.academic_settings st
  ORDER BY st.updated_at DESC
  LIMIT 1;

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

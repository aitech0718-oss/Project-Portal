-- 0067: Auto-sync project panel (supervisor & reviewer) to claiming teams on claim & project update,
-- backfill existing project_allocations, and restrict student record editing to Admin only.

-- 1. Sync panel allocations from a project to any team that has claimed it
CREATE OR REPLACE FUNCTION public.sync_project_panel_to_team()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_proj record;
BEGIN
  SELECT supervisor_faculty_id, internal_reviewer_id
  INTO v_proj
  FROM public.projects
  WHERE id = NEW.project_id;

  IF v_proj.supervisor_faculty_id IS NOT NULL THEN
    INSERT INTO public.supervisor_allocations (team_id, faculty_id, assigned_by)
    VALUES (NEW.team_id, v_proj.supervisor_faculty_id, COALESCE(NEW.allocated_by, auth.uid()))
    ON CONFLICT (team_id) DO UPDATE
      SET faculty_id = EXCLUDED.faculty_id;
  END IF;

  IF v_proj.internal_reviewer_id IS NOT NULL THEN
    INSERT INTO public.reviewer_allocations (team_id, reviewer_id, reviewer_type, assigned_by)
    VALUES (NEW.team_id, v_proj.internal_reviewer_id, 'internal', COALESCE(NEW.allocated_by, auth.uid()))
    ON CONFLICT (team_id, reviewer_type) DO UPDATE
      SET reviewer_id = EXCLUDED.reviewer_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_project_panel_on_alloc ON public.project_allocations;
CREATE TRIGGER trg_sync_project_panel_on_alloc
  AFTER INSERT OR UPDATE OF project_id ON public.project_allocations
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_project_panel_to_team();

-- 2. Sync panel allocations when Admin updates supervisor/reviewer on a project already claimed by a team
CREATE OR REPLACE FUNCTION public.sync_project_panel_on_project_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alloc record;
BEGIN
  FOR v_alloc IN
    SELECT team_id, allocated_by
    FROM public.project_allocations
    WHERE project_id = NEW.id AND status IN ('allocated', 'locked')
  LOOP
    IF NEW.supervisor_faculty_id IS NOT NULL THEN
      INSERT INTO public.supervisor_allocations (team_id, faculty_id, assigned_by)
      VALUES (v_alloc.team_id, NEW.supervisor_faculty_id, COALESCE(v_alloc.allocated_by, auth.uid()))
      ON CONFLICT (team_id) DO UPDATE
        SET faculty_id = EXCLUDED.faculty_id;
    END IF;

    IF NEW.internal_reviewer_id IS NOT NULL THEN
      INSERT INTO public.reviewer_allocations (team_id, reviewer_id, reviewer_type, assigned_by)
      VALUES (v_alloc.team_id, NEW.internal_reviewer_id, 'internal', COALESCE(v_alloc.allocated_by, auth.uid()))
      ON CONFLICT (team_id, reviewer_type) DO UPDATE
        SET reviewer_id = EXCLUDED.reviewer_id;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_project_panel_on_project_update ON public.projects;
CREATE TRIGGER trg_sync_project_panel_on_project_update
  AFTER UPDATE OF supervisor_faculty_id, internal_reviewer_id ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_project_panel_on_project_update();

-- 3. Backfill supervisor_allocations & reviewer_allocations for all existing project_allocations
INSERT INTO public.supervisor_allocations (team_id, faculty_id, assigned_by)
SELECT pa.team_id, p.supervisor_faculty_id, pa.allocated_by
FROM public.project_allocations pa
JOIN public.projects p ON p.id = pa.project_id
WHERE p.supervisor_faculty_id IS NOT NULL
  AND pa.status IN ('allocated', 'locked')
ON CONFLICT (team_id) DO UPDATE
  SET faculty_id = EXCLUDED.faculty_id;

INSERT INTO public.reviewer_allocations (team_id, reviewer_id, reviewer_type, assigned_by)
SELECT pa.team_id, p.internal_reviewer_id, 'internal', pa.allocated_by
FROM public.project_allocations pa
JOIN public.projects p ON p.id = pa.project_id
WHERE p.internal_reviewer_id IS NOT NULL
  AND pa.status IN ('allocated', 'locked')
ON CONFLICT (team_id, reviewer_type) DO UPDATE
  SET reviewer_id = EXCLUDED.reviewer_id;

-- 4. Ensure only Admin (and not Coordinators/faculty) can update student records
DROP POLICY IF EXISTS "Coordinators update students" ON public.students;
DROP POLICY IF EXISTS "Faculty update students" ON public.students;

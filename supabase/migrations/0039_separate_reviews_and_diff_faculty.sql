-- Separate Supervisor vs Internal/External Reviewer schedules & enforce different faculty per team

ALTER TABLE public.review_schedules
  ADD COLUMN IF NOT EXISTS review_type text NOT NULL DEFAULT 'general'
  CHECK (review_type IN ('supervisor', 'internal_reviewer', 'external_reviewer', 'general'));

ALTER TABLE public.review_schedules
  ADD COLUMN IF NOT EXISTS team_id uuid REFERENCES public.teams(id) ON DELETE CASCADE;

-- Ensure a faculty member cannot be both Supervisor and Reviewer (Internal/External) on the same team,
-- and cannot hold both Internal and External reviewer slots on the same team.
CREATE OR REPLACE FUNCTION public.enforce_distinct_team_faculty()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_faculty_user_id uuid;
  v_sup_user_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'supervisor_allocations' THEN
    SELECT f.user_id INTO v_faculty_user_id
    FROM public.faculty f
    WHERE f.id = NEW.faculty_id;

    IF v_faculty_user_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.reviewer_allocations ra
      WHERE ra.team_id = NEW.team_id
        AND ra.reviewer_id = v_faculty_user_id
    ) THEN
      RAISE EXCEPTION 'This faculty member is already assigned as a Reviewer for this team. Supervisor and Reviewer must be different faculty.';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'reviewer_allocations' THEN
    SELECT f.user_id INTO v_sup_user_id
    FROM public.supervisor_allocations sa
    JOIN public.faculty f ON f.id = sa.faculty_id
    WHERE sa.team_id = NEW.team_id;

    IF v_sup_user_id IS NOT NULL AND v_sup_user_id = NEW.reviewer_id THEN
      RAISE EXCEPTION 'This faculty member is already the Supervisor for this team. Supervisor and Reviewer must be different faculty.';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.reviewer_allocations ra
      WHERE ra.team_id = NEW.team_id
        AND ra.reviewer_id = NEW.reviewer_id
        AND ra.reviewer_type <> NEW.reviewer_type
        AND ra.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
    ) THEN
      RAISE EXCEPTION 'This faculty member is already assigned as the other Reviewer type for this team. Internal and External reviewers must be different.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_distinct_supervisor_faculty ON public.supervisor_allocations;
CREATE TRIGGER trg_distinct_supervisor_faculty
  BEFORE INSERT OR UPDATE ON public.supervisor_allocations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_distinct_team_faculty();

DROP TRIGGER IF EXISTS trg_distinct_reviewer_faculty ON public.reviewer_allocations;
CREATE TRIGGER trg_distinct_reviewer_faculty
  BEFORE INSERT OR UPDATE ON public.reviewer_allocations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_distinct_team_faculty();

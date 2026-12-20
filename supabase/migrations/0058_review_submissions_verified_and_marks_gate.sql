-- Migration 0058: Add verified_by / verified_at to review_submissions
-- and enforce Coordinator verification before marks entry at the DB level.

ALTER TABLE public.review_submissions
  ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz;

CREATE OR REPLACE FUNCTION public.enforce_review_marks_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF TG_OP = 'INSERT'
     OR NEW.criteria_scores IS DISTINCT FROM OLD.criteria_scores
     OR NEW.total_marks IS DISTINCT FROM OLD.total_marks
     OR (NEW.is_submitted = true AND COALESCE(OLD.is_submitted, false) = false)
  THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.review_submissions rs
      WHERE rs.team_id = NEW.team_id
        AND rs.stage = NEW.stage
        AND rs.status = 'approved'
    ) THEN
      RAISE EXCEPTION 'Coordinator verification of the Main Review upload is required before entering marks.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_review_marks_verification ON public.review_marks;
CREATE TRIGGER trg_enforce_review_marks_verification
  BEFORE INSERT OR UPDATE ON public.review_marks
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_review_marks_verification();

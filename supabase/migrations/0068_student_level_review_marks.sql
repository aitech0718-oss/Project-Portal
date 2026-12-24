-- 0068: Support per-student mark entry in review_marks (team member level)

ALTER TABLE public.review_marks
  ADD COLUMN IF NOT EXISTS student_id uuid REFERENCES public.students(id) ON DELETE CASCADE;

ALTER TABLE public.review_marks
  DROP CONSTRAINT IF EXISTS review_marks_team_id_stage_evaluator_role_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_review_marks_team_student_stage_role
  ON public.review_marks (team_id, student_id, stage, evaluator_role)
  WHERE student_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_review_marks_team_stage_role_legacy
  ON public.review_marks (team_id, stage, evaluator_role)
  WHERE student_id IS NULL;

-- 0077: Drop leftover single-slot unique constraints on review_submissions
-- so multi-slot uploads per (team_id, stage, requirement_id) succeed.
ALTER TABLE public.review_submissions
  DROP CONSTRAINT IF EXISTS review_submissions_team_stage_unique;

ALTER TABLE public.review_submissions
  DROP CONSTRAINT IF EXISTS review_submissions_team_stage_type_unique;

ALTER TABLE public.review_submissions
  DROP CONSTRAINT IF EXISTS review_submissions_team_id_stage_key;

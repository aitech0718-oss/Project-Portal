-- 1. Remove per-team / non-general schedules created by Reviewer or Supervisor
DELETE FROM public.review_schedules
WHERE team_id IS NOT NULL
   OR review_type <> 'general';

-- 2. Remove duplicate review_submissions per (team_id, stage), keeping only the latest upload
DELETE FROM public.review_submissions a
USING public.review_submissions b
WHERE a.team_id = b.team_id
  AND a.stage = b.stage
  AND a.updated_at < b.updated_at;

DELETE FROM public.review_submissions a
USING public.review_submissions b
WHERE a.team_id = b.team_id
  AND a.stage = b.stage
  AND a.id < b.id;

UPDATE public.review_submissions
SET review_type = 'general'
WHERE review_type <> 'general';

ALTER TABLE public.review_submissions
  DROP CONSTRAINT IF EXISTS review_submissions_team_stage_type_unique;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'review_submissions_team_stage_unique'
  ) THEN
    ALTER TABLE public.review_submissions
      ADD CONSTRAINT review_submissions_team_stage_unique UNIQUE (team_id, stage);
  END IF;
END $$;

-- 3. Allow attaching a separately-uploaded SDG submission to each review submission
ALTER TABLE public.review_submissions
  ADD COLUMN IF NOT EXISTS sdg_submission_id uuid REFERENCES public.sdg_submissions(id) ON DELETE SET NULL;

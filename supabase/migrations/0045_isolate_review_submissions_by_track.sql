-- Isolate review_submissions per review_type (supervisor vs internal_reviewer vs external_reviewer)
-- and allow reviewers to record attendance on scheduled reviewer dates.

ALTER TABLE public.review_submissions
  ADD COLUMN IF NOT EXISTS review_type text NOT NULL DEFAULT 'supervisor'
  CHECK (review_type IN ('supervisor', 'internal_reviewer', 'external_reviewer', 'general'));

DO $$
DECLARE
  c_name text;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'public.review_submissions'::regclass
    AND contype = 'u'
    AND array_length(conkey, 1) = 2;

  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.review_submissions DROP CONSTRAINT %I', c_name);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'review_submissions_team_stage_type_unique'
  ) THEN
    ALTER TABLE public.review_submissions
      ADD CONSTRAINT review_submissions_team_stage_type_unique UNIQUE (team_id, stage, review_type);
  END IF;
END $$;

-- Allow Reviewers to also mark attendance on their scheduled review dates
DROP POLICY IF EXISTS "Supervisors or coordinators manage attendance" ON public.attendance;
CREATE POLICY "Staff manage attendance" ON public.attendance
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('coordinator', 'supervisor', 'reviewer')
        AND ur.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('coordinator', 'supervisor', 'reviewer')
        AND ur.is_active = true
    )
  );

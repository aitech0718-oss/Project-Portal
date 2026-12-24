-- 0070: Coordinator-configured review upload requirements (per stage + template)
-- and multi-slot review_submissions support.

CREATE TABLE IF NOT EXISTS public.review_upload_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage int NOT NULL CHECK (stage IN (0, 1, 2, 3)),
  title text NOT NULL,
  template_id uuid REFERENCES public.templates(id) ON DELETE SET NULL,
  coordinator_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_required boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.review_upload_requirements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read review_upload_requirements" ON public.review_upload_requirements;
CREATE POLICY "Authenticated read review_upload_requirements"
  ON public.review_upload_requirements
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Staff manage review_upload_requirements" ON public.review_upload_requirements;
CREATE POLICY "Staff manage review_upload_requirements"
  ON public.review_upload_requirements
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'coordinator')
        AND ur.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'coordinator')
        AND ur.is_active = true
    )
  );

ALTER TABLE public.review_submissions
  ADD COLUMN IF NOT EXISTS requirement_id uuid REFERENCES public.review_upload_requirements(id) ON DELETE SET NULL;

ALTER TABLE public.review_submissions
  DROP CONSTRAINT IF EXISTS review_submissions_team_id_stage_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_review_submissions_team_stage_req
  ON public.review_submissions (team_id, stage, requirement_id)
  WHERE requirement_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_review_submissions_team_stage_default
  ON public.review_submissions (team_id, stage)
  WHERE requirement_id IS NULL;

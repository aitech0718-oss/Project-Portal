-- Add is_published & published_at to review_marks so Supervisor/Reviewer can publish marks to students

ALTER TABLE public.review_marks
  ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS published_at timestamptz;

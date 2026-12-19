-- Per-review External Review toggle on review_schedules (instead of one global flag)
ALTER TABLE public.review_schedules
  ADD COLUMN IF NOT EXISTS external_review_enabled boolean NOT NULL DEFAULT false;

-- Allow Coordinator review_schedules and Supervisor meetings (monitoring sessions)
-- to be saved as Draft (is_published = false) before publishing to Students.

ALTER TABLE public.review_schedules
  ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT true;

ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT true;

-- 1. Clean all test review schedules, uploads, marks, remarks, attendance, SDG & publications
DELETE FROM public.review_marks;
DELETE FROM public.review_remarks;
DELETE FROM public.review_submissions;
DELETE FROM public.review_schedules;
DELETE FROM public.attendance;
DELETE FROM public.sdg_submissions;
DELETE FROM public.publications;

-- 2. Add Coordinator toggle for External Reviewer (default disabled; Supervisor + Internal Reviewer are required)
ALTER TABLE public.academic_settings
  ADD COLUMN IF NOT EXISTS external_review_enabled boolean NOT NULL DEFAULT false;

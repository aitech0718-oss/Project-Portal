-- Migration 0060: Coordinator-based Main Review schedules (no team-wise main reviews)

ALTER TABLE public.review_schedules
  ADD COLUMN IF NOT EXISTS coordinator_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Backfill coordinator_id for existing schedules from team verification_coordinator_id or created_by
UPDATE public.review_schedules rs
SET coordinator_id = COALESCE(
  (SELECT t.verification_coordinator_id FROM public.teams t WHERE t.id = rs.team_id),
  rs.created_by
)
WHERE rs.coordinator_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_review_schedules_coordinator_stage
  ON public.review_schedules(coordinator_id, stage);

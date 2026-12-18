-- 1. Ensure authenticated users can read faculty/reviewer/teammate profiles, faculty, supervisor_allocations, and reviewer_allocations
-- Without this, Student TeamDetailsPage / StudentDashboard joins on profiles return null.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'Authenticated users can read profiles'
  ) THEN
    CREATE POLICY "Authenticated users can read profiles"
      ON public.profiles FOR SELECT
      TO authenticated
      USING (true);
  END IF;
END $$;

ALTER TABLE public.faculty ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'faculty' AND policyname = 'Authenticated users can read faculty'
  ) THEN
    CREATE POLICY "Authenticated users can read faculty"
      ON public.faculty FOR SELECT
      TO authenticated
      USING (true);
  END IF;
END $$;

ALTER TABLE public.supervisor_allocations ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'supervisor_allocations' AND policyname = 'Authenticated users can read supervisor_allocations'
  ) THEN
    CREATE POLICY "Authenticated users can read supervisor_allocations"
      ON public.supervisor_allocations FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'supervisor_allocations' AND policyname = 'Coordinators manage supervisor_allocations'
  ) THEN
    CREATE POLICY "Coordinators manage supervisor_allocations"
      ON public.supervisor_allocations FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true
        )
      );
  END IF;
END $$;

ALTER TABLE public.reviewer_allocations ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'reviewer_allocations' AND policyname = 'Authenticated users can read reviewer_allocations'
  ) THEN
    CREATE POLICY "Authenticated users can read reviewer_allocations"
      ON public.reviewer_allocations FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'reviewer_allocations' AND policyname = 'Coordinators manage reviewer_allocations'
  ) THEN
    CREATE POLICY "Coordinators manage reviewer_allocations"
      ON public.reviewer_allocations FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true
        )
      );
  END IF;
END $$;

-- 2. Enforce only ONE Internal Reviewer and ONE External Reviewer per team (changeable by Coordinator)
DELETE FROM public.reviewer_allocations a
USING public.reviewer_allocations b
WHERE a.team_id = b.team_id
  AND a.reviewer_type = b.reviewer_type
  AND a.assigned_at < b.assigned_at;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reviewer_allocations_team_slot_unique'
  ) THEN
    ALTER TABLE public.reviewer_allocations
      ADD CONSTRAINT reviewer_allocations_team_slot_unique UNIQUE (team_id, reviewer_type);
  END IF;
END $$;

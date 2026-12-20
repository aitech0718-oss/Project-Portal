-- Introduce 5th role ('admin') and dedicated coordinator_allocations table

-- 1. Expand user_roles role CHECK constraint to include 'admin'
DO $$
DECLARE
  v_con text;
BEGIN
  SELECT conname INTO v_con
  FROM pg_constraint
  WHERE conrelid = 'public.user_roles'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%role%';
  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.user_roles DROP CONSTRAINT %I', v_con);
  END IF;
END $$;

ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_role_check
  CHECK (role IN ('admin', 'student', 'supervisor', 'reviewer', 'coordinator'));

-- 2. Create coordinator_allocations table
CREATE TABLE IF NOT EXISTS public.coordinator_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coordinator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE SET NULL,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  UNIQUE (coordinator_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_coord_alloc_coord ON public.coordinator_allocations(coordinator_id);
CREATE INDEX IF NOT EXISTS idx_coord_alloc_team ON public.coordinator_allocations(team_id);

-- Backfill from teams.verification_coordinator_id where present
INSERT INTO public.coordinator_allocations (coordinator_id, team_id, status)
SELECT t.verification_coordinator_id, t.id, 'active'
FROM public.teams t
WHERE t.verification_coordinator_id IS NOT NULL
ON CONFLICT (coordinator_id, team_id) DO NOTHING;

-- 3. Admin helper function + RLS policies
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin' AND is_active = true
  );
$$;

ALTER TABLE public.coordinator_allocations ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl text;
BEGIN
  -- Coordinator allocations policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'coordinator_allocations' AND policyname = 'Admin manage coordinator_allocations'
  ) THEN
    CREATE POLICY "Admin manage coordinator_allocations"
      ON public.coordinator_allocations FOR ALL TO authenticated
      USING (public.is_admin()) WITH CHECK (public.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'coordinator_allocations' AND policyname = 'Coordinator read own allocations'
  ) THEN
    CREATE POLICY "Coordinator read own allocations"
      ON public.coordinator_allocations FOR SELECT TO authenticated
      USING (coordinator_id = auth.uid());
  END IF;

  -- Grant Admin full access across all core tables
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'user_roles',
    'students',
    'faculty',
    'coordinators',
    'reviewer_accounts',
    'teams',
    'team_members',
    'projects',
    'project_allocations',
    'supervisor_allocations',
    'reviewer_allocations',
    'review_schedules',
    'review_submissions',
    'review_marks',
    'review_remarks',
    'attendance',
    'meetings',
    'instructions',
    'sdg_submissions',
    'publications',
    'templates',
    'tasks',
    'notifications',
    'academic_years',
    'academic_settings',
    'support_requests',
    'activity_logs'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = 'Admin full access ' || tbl
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())',
        'Admin full access ' || tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;

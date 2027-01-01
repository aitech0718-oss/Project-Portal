-- 0073: Ensure super_coordinator can read user_roles & profiles (so project Supervisor/Reviewer names resolve),
-- and add get_all_project_priority_counts() RPC for Student Project View priority counts.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_roles' AND policyname = 'Super coordinator read user_roles'
  ) THEN
    CREATE POLICY "Super coordinator read user_roles"
      ON public.user_roles
      FOR SELECT
      TO authenticated
      USING (public.is_super_coordinator());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'Super coordinator read profiles'
  ) THEN
    CREATE POLICY "Super coordinator read profiles"
      ON public.profiles
      FOR SELECT
      TO authenticated
      USING (public.is_super_coordinator());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_roles' AND policyname = 'Coordinator read user_roles'
  ) THEN
    CREATE POLICY "Coordinator read user_roles"
      ON public.user_roles
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true
        )
      );
  END IF;
END $$;

-- Aggregate priority counts per project and rank (1..5) for Project Viewing window
CREATE OR REPLACE FUNCTION public.get_all_project_priority_counts()
RETURNS TABLE(project_id uuid, rank int, team_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tpp.project_id, tpp.rank, COUNT(*)::bigint AS team_count
  FROM public.team_project_priorities tpp
  GROUP BY tpp.project_id, tpp.rank
  ORDER BY tpp.project_id, tpp.rank;
$$;

GRANT EXECUTE ON FUNCTION public.get_all_project_priority_counts() TO authenticated;

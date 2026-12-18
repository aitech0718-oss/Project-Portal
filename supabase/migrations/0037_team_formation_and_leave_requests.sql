-- ============================================================================
-- 0037_team_formation_and_leave_requests.sql
-- Team formation window, join by code, leader leave-approval, and finalization
-- ============================================================================

ALTER TABLE public.academic_settings
  ADD COLUMN IF NOT EXISTS team_formation_open boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS team_formation_deadline timestamptz,
  ADD COLUMN IF NOT EXISTS min_team_size int NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS max_team_size int NOT NULL DEFAULT 3;

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS join_code text UNIQUE,
  ADD COLUMN IF NOT EXISTS created_by_student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_finalized boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS finalized_at timestamptz;

ALTER TABLE public.team_members
  ADD COLUMN IF NOT EXISTS student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS is_leader boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.team_leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.team_leave_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Coordinator full access team_leave_requests" ON public.team_leave_requests;
CREATE POLICY "Coordinator full access team_leave_requests" ON public.team_leave_requests
  FOR ALL TO authenticated
  USING (public.is_coordinator())
  WITH CHECK (public.is_coordinator());

DROP POLICY IF EXISTS "Students read/insert own team leave requests" ON public.team_leave_requests;
CREATE POLICY "Students read/insert own team leave requests" ON public.team_leave_requests
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id WHERE tm.team_id = team_leave_requests.team_id AND s.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id = team_leave_requests.student_id AND s.user_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.team_members tm
      JOIN public.students s ON s.id = tm.student_id
      WHERE tm.team_id = team_leave_requests.team_id AND s.user_id = auth.uid() AND tm.is_leader = true
    )
  );

-- Allow students to create draft teams, join by code, and leader to finalize
DROP POLICY IF EXISTS "Students create draft teams" ON public.teams;
CREATE POLICY "Students create draft teams" ON public.teams
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'student' AND is_active = true)
    AND EXISTS (SELECT 1 FROM public.academic_settings WHERE portal_open = true AND team_formation_open = true)
  );

DROP POLICY IF EXISTS "Students read teams by join_code or membership" ON public.teams;
CREATE POLICY "Students read teams by join_code or membership" ON public.teams
  FOR SELECT TO authenticated
  USING (
    public.is_coordinator()
    OR join_code IS NOT NULL
    OR EXISTS (SELECT 1 FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id WHERE tm.team_id = teams.id AND s.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Leader update or delete draft team" ON public.teams;
CREATE POLICY "Leader update or delete draft team" ON public.teams
  FOR ALL TO authenticated
  USING (
    public.is_coordinator()
    OR (
      is_finalized = false AND (
        EXISTS (SELECT 1 FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id WHERE tm.team_id = teams.id AND s.user_id = auth.uid() AND tm.is_leader = true)
        OR NOT EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = teams.id)
      )
    )
  )
  WITH CHECK (true);

DROP POLICY IF EXISTS "Students join or leader remove team_members" ON public.team_members;
CREATE POLICY "Students join or leader remove team_members" ON public.team_members
  FOR ALL TO authenticated
  USING (
    public.is_coordinator()
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = team_members.student_id AND s.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id WHERE tm.team_id = team_members.team_id AND s.user_id = auth.uid() AND tm.is_leader = true)
  )
  WITH CHECK (
    public.is_coordinator()
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = team_members.student_id AND s.user_id = auth.uid())
  );

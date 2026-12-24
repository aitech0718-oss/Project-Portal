-- 0069: Separate Supervisor & Reviewer attendance per date via evaluator_role,
-- and allow all authenticated users to insert notifications.

ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS evaluator_role text NOT NULL DEFAULT 'supervisor'
  CHECK (evaluator_role IN ('supervisor', 'internal_reviewer', 'coordinator'));

ALTER TABLE public.attendance
  DROP CONSTRAINT IF EXISTS attendance_team_id_student_id_attendance_date_key;

ALTER TABLE public.attendance
  ADD CONSTRAINT attendance_team_student_date_role_key
  UNIQUE (team_id, student_id, attendance_date, evaluator_role);

DROP POLICY IF EXISTS "Staff can insert notifications" ON public.notifications;
DROP POLICY IF EXISTS "Authenticated insert notifications" ON public.notifications;
CREATE POLICY "Authenticated insert notifications"
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

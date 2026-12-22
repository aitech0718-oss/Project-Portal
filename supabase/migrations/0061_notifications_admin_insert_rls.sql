-- Migration 0061: Allow admin role (in addition to coordinator, supervisor, reviewer)
-- to insert notifications, and allow students to insert submission/team notifications if needed.

DROP POLICY IF EXISTS "Staff can insert notifications" ON public.notifications;
CREATE POLICY "Staff can insert notifications"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'coordinator', 'supervisor', 'reviewer')
        AND ur.is_active = true
    )
  );

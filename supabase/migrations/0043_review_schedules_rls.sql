-- Allow Coordinator, Supervisor, and Reviewer to schedule reviews and send review notifications

ALTER TABLE public.review_schedules ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'review_schedules' AND policyname = 'Authenticated users can read review_schedules'
  ) THEN
    CREATE POLICY "Authenticated users can read review_schedules"
      ON public.review_schedules FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'review_schedules' AND policyname = 'Staff can insert review_schedules'
  ) THEN
    CREATE POLICY "Staff can insert review_schedules"
      ON public.review_schedules FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role IN ('coordinator', 'supervisor', 'reviewer')
            AND ur.is_active = true
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'review_schedules' AND policyname = 'Staff can update own or coordinator review_schedules'
  ) THEN
    CREATE POLICY "Staff can update own or coordinator review_schedules"
      ON public.review_schedules FOR UPDATE
      TO authenticated
      USING (
        created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true
        )
      )
      WITH CHECK (
        created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'review_schedules' AND policyname = 'Coordinators can delete review_schedules'
  ) THEN
    CREATE POLICY "Coordinators can delete review_schedules"
      ON public.review_schedules FOR DELETE
      TO authenticated
      USING (
        created_by = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true
        )
      );
  END IF;
END $$;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'notifications' AND policyname = 'Authenticated users can read notifications'
  ) THEN
    CREATE POLICY "Authenticated users can read notifications"
      ON public.notifications FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'notifications' AND policyname = 'Staff can insert notifications'
  ) THEN
    CREATE POLICY "Staff can insert notifications"
      ON public.notifications FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role IN ('coordinator', 'supervisor', 'reviewer')
            AND ur.is_active = true
        )
      );
  END IF;
END $$;

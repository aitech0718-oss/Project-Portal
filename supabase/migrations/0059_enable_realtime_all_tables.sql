-- Migration 0059: Enable Supabase Realtime (supabase_realtime publication + REPLICA IDENTITY FULL)
-- across all portal tables so changes by any user reflect instantly for all other users.

DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'teams',
    'team_members',
    'team_leave_requests',
    'projects',
    'project_allocations',
    'supervisor_allocations',
    'reviewer_allocations',
    'coordinator_allocations',
    'review_schedules',
    'review_submissions',
    'review_marks',
    'review_remarks',
    'attendance',
    'instructions',
    'sdg_submissions',
    'publications',
    'templates',
    'tasks',
    'meetings',
    'discussions',
    'discussion_messages',
    'notifications',
    'notification_reads',
    'academic_settings',
    'academic_years',
    'support_requests',
    'user_roles',
    'profiles',
    'students',
    'faculty',
    'activity_logs'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = t
    ) THEN
      EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL;', t);
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', t);
      END IF;
    END IF;
  END LOOP;
END $$;

-- Create all 6 storage buckets & add RLS policies for storage.objects and portal submission/evaluation tables

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('review-submissions', 'review-submissions', false),
  ('publication-proofs', 'publication-proofs', false),
  ('sdg-documents', 'sdg-documents', false),
  ('templates', 'templates', false),
  ('instruction-attachments', 'instruction-attachments', false),
  ('support-attachments', 'support-attachments', false)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated read portal buckets'
  ) THEN
    CREATE POLICY "Authenticated read portal buckets"
      ON storage.objects FOR SELECT
      TO authenticated
      USING (bucket_id IN ('review-submissions', 'publication-proofs', 'sdg-documents', 'templates', 'instruction-attachments', 'support-attachments'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated upload portal buckets'
  ) THEN
    CREATE POLICY "Authenticated upload portal buckets"
      ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (bucket_id IN ('review-submissions', 'publication-proofs', 'sdg-documents', 'templates', 'instruction-attachments', 'support-attachments'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated update portal buckets'
  ) THEN
    CREATE POLICY "Authenticated update portal buckets"
      ON storage.objects FOR UPDATE
      TO authenticated
      USING (bucket_id IN ('review-submissions', 'publication-proofs', 'sdg-documents', 'templates', 'instruction-attachments', 'support-attachments'))
      WITH CHECK (bucket_id IN ('review-submissions', 'publication-proofs', 'sdg-documents', 'templates', 'instruction-attachments', 'support-attachments'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated delete portal buckets'
  ) THEN
    CREATE POLICY "Authenticated delete portal buckets"
      ON storage.objects FOR DELETE
      TO authenticated
      USING (bucket_id IN ('review-submissions', 'publication-proofs', 'sdg-documents', 'templates', 'instruction-attachments', 'support-attachments'));
  END IF;
END $$;

-- Table RLS policies for review_submissions, sdg_submissions, publications, templates,
-- instructions, support_requests, review_marks, review_remarks, attendance, tasks, meetings, discussions, discussion_messages

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'review_submissions',
    'sdg_submissions',
    'publications',
    'templates',
    'instructions',
    'support_requests',
    'review_marks',
    'review_remarks',
    'attendance',
    'tasks',
    'meetings',
    'discussions',
    'discussion_messages',
    'academic_settings',
    'academic_years',
    'activity_logs',
    'notification_reads'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl AND policyname = format('Authenticated read %s', tbl)
    ) THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)', format('Authenticated read %s', tbl), tbl);
    END IF;
  END LOOP;
END $$;

-- Student team-scoped writes for submissions, sdg, publications, tasks, discussions, support
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='review_submissions' AND policyname='Team members or staff write review_submissions') THEN
    CREATE POLICY "Team members or staff write review_submissions" ON public.review_submissions FOR ALL TO authenticated
    USING (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = review_submissions.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor','reviewer') AND ur.is_active = true)
    )
    WITH CHECK (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = review_submissions.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor','reviewer') AND ur.is_active = true)
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sdg_submissions' AND policyname='Team members or staff write sdg_submissions') THEN
    CREATE POLICY "Team members or staff write sdg_submissions" ON public.sdg_submissions FOR ALL TO authenticated
    USING (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = sdg_submissions.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor','reviewer') AND ur.is_active = true)
    )
    WITH CHECK (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = sdg_submissions.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor','reviewer') AND ur.is_active = true)
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='publications' AND policyname='Team members or staff write publications') THEN
    CREATE POLICY "Team members or staff write publications" ON public.publications FOR ALL TO authenticated
    USING (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = publications.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor','reviewer') AND ur.is_active = true)
    )
    WITH CHECK (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = publications.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor','reviewer') AND ur.is_active = true)
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='templates' AND policyname='Coordinators manage templates') THEN
    CREATE POLICY "Coordinators manage templates" ON public.templates FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true))
    WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='instructions' AND policyname='Supervisors or coordinators manage instructions') THEN
    CREATE POLICY "Supervisors or coordinators manage instructions" ON public.instructions FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true))
    WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='support_requests' AND policyname='Users manage own or coordinator support_requests') THEN
    CREATE POLICY "Users manage own or coordinator support_requests" ON public.support_requests FOR ALL TO authenticated
    USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true))
    WITH CHECK (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'coordinator' AND ur.is_active = true));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='review_marks' AND policyname='Staff manage review_marks') THEN
    CREATE POLICY "Staff manage review_marks" ON public.review_marks FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor','reviewer') AND ur.is_active = true))
    WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor','reviewer') AND ur.is_active = true));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='review_remarks' AND policyname='Staff manage review_remarks') THEN
    CREATE POLICY "Staff manage review_remarks" ON public.review_remarks FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor','reviewer') AND ur.is_active = true))
    WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor','reviewer') AND ur.is_active = true));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='attendance' AND policyname='Supervisors or coordinators manage attendance') THEN
    CREATE POLICY "Supervisors or coordinators manage attendance" ON public.attendance FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true))
    WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='tasks' AND policyname='Team members or staff manage tasks') THEN
    CREATE POLICY "Team members or staff manage tasks" ON public.tasks FOR ALL TO authenticated
    USING (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = tasks.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true)
    )
    WITH CHECK (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = tasks.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true)
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='meetings' AND policyname='Team members or staff manage meetings') THEN
    CREATE POLICY "Team members or staff manage meetings" ON public.meetings FOR ALL TO authenticated
    USING (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = meetings.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true)
    )
    WITH CHECK (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = meetings.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true)
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='discussions' AND policyname='Team members or staff manage discussions') THEN
    CREATE POLICY "Team members or staff manage discussions" ON public.discussions FOR ALL TO authenticated
    USING (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = discussions.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true)
    )
    WITH CHECK (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = discussions.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true)
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='discussion_messages' AND policyname='Team members or staff manage discussion_messages') THEN
    CREATE POLICY "Team members or staff manage discussion_messages" ON public.discussion_messages FOR ALL TO authenticated
    USING (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = discussion_messages.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true)
    )
    WITH CHECK (
      EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = discussion_messages.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('coordinator','supervisor') AND ur.is_active = true)
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='notification_reads' AND policyname='Users manage own notification_reads') THEN
    CREATE POLICY "Users manage own notification_reads" ON public.notification_reads FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='activity_logs' AND policyname='Authenticated insert activity_logs') THEN
    CREATE POLICY "Authenticated insert activity_logs" ON public.activity_logs FOR INSERT TO authenticated
    WITH CHECK (true);
  END IF;
END $$;

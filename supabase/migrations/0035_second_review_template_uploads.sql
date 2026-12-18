-- Second Review template upload types (journal papers, review report, second review PPT)

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'team_template_uploads') THEN
    ALTER TABLE public.team_template_uploads DROP CONSTRAINT IF EXISTS team_template_uploads_template_type_check;
    ALTER TABLE public.team_template_uploads
      ADD CONSTRAINT team_template_uploads_template_type_check
      CHECK (
        template_type IN (
          'literature_survey',
          'first_review_ppt',
          'review_report',
          'journal_papers',
          'second_journal_papers',
          'second_review_report',
          'second_review_ppt'
        )
      );
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'coordinator_template_files') THEN
    ALTER TABLE public.coordinator_template_files DROP CONSTRAINT IF EXISTS coordinator_template_files_template_type_check;
    ALTER TABLE public.coordinator_template_files
      ADD CONSTRAINT coordinator_template_files_template_type_check
      CHECK (
        template_type IN (
          'literature_survey',
          'first_review_ppt',
          'review_report',
          'journal_papers',
          'second_journal_papers',
          'second_review_report',
          'second_review_ppt'
        )
      );
  END IF;
END;
$$;

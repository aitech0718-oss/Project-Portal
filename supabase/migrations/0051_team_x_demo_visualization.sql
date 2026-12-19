-- Demo visualization data scoped strictly to Team X (IT-2026-113)
-- Team X ID: 4e6c12ad-a797-4290-bb0b-7f65bc090e11
-- Members:
--   Mukesh Raja V (2116241001140): student_id = e08fe537-b7b9-43b1-b4fa-18a397fc0ba4, user_id = 95c807b0-1a6c-4150-978c-483a3bfff6d2
--   Madhavan R    (2116241001132): student_id = 6ac2e894-092f-4c7e-a14a-337bd8705e7b, user_id = f5923944-2d0a-43c5-9cb1-8b0311c4f305
-- Supervisor:
--   Dr.A.Kalaivani (IT001): user_id = 833aea33-ac7d-400e-bf36-d72a5a402a06
-- Internal Reviewer:
--   Dr.M.Babu (IT005): user_id = 9ab6366d-a876-4ac9-a5f3-e7de61cc0ba0

DO $$
DECLARE
  v_team_id uuid := '4e6c12ad-a797-4290-bb0b-7f65bc090e11';
  v_mukesh_stu uuid := 'e08fe537-b7b9-43b1-b4fa-18a397fc0ba4';
  v_mukesh_usr uuid := '95c807b0-1a6c-4150-978c-483a3bfff6d2';
  v_madhavan_stu uuid := '6ac2e894-092f-4c7e-a14a-337bd8705e7b';
  v_sup_usr uuid := '833aea33-ac7d-400e-bf36-d72a5a402a06';
  v_rev_usr uuid := '9ab6366d-a876-4ac9-a5f3-e7de61cc0ba0';
  v_sdg_id uuid := '99990001-0000-4000-8000-000000000001';
  v_coord_usr uuid;
BEGIN
  SELECT id INTO v_coord_usr FROM public.profiles WHERE email = 'coordinator@rajalakshmi.edu.in' LIMIT 1;
  IF v_coord_usr IS NULL THEN
    v_coord_usr := v_sup_usr;
  END IF;

  -- 1. Team X Review Schedules (0th - 3rd)
  INSERT INTO public.review_schedules (id, stage, title, scheduled_date, start_time, end_time, venue, review_type, team_id, status, created_by)
  VALUES
    ('99990002-0000-4000-8000-000000000000', 0, '0th Review — Problem Statement & SDG', '2026-12-10', '09:30:00', '16:30:00', 'IT Seminar Hall 1', 'general', v_team_id, 'completed', v_coord_usr),
    ('99990002-0000-4000-8000-000000000001', 1, '1st Review — Literature Survey & Methodology', '2026-12-19', '09:30:00', '16:30:00', 'IT Project Lab 2', 'general', v_team_id, 'ongoing', v_coord_usr),
    ('99990002-0000-4000-8000-000000000002', 2, '2nd Review — Implementation & Prototype', '2026-12-28', '09:30:00', '16:30:00', 'IT Project Lab 2', 'general', v_team_id, 'scheduled', v_coord_usr),
    ('99990002-0000-4000-8000-000000000003', 3, '3rd Review — Final Demo & Report', '2027-01-12', '09:30:00', '16:30:00', 'Main Auditorium', 'general', v_team_id, 'scheduled', v_coord_usr)
  ON CONFLICT (id) DO NOTHING;

  -- 2. Team X SDG Submission
  INSERT INTO public.sdg_submissions (id, team_id, sdg_number, sdg_title, description, alignment_notes, status, reviewed_by, review_notes, submitted_by)
  VALUES (
    v_sdg_id,
    v_team_id,
    4,
    'Quality Education',
    'Aligns our project with SDG 4 by providing personalized skill-gap analysis and accessible learning roadmaps.',
    'Verified alignment with Target 4.4 (relevant skills for employment and entrepreneurship).',
    'verified',
    v_sup_usr,
    'Well aligned with SDG 4.',
    v_mukesh_usr
  )
  ON CONFLICT (id) DO NOTHING;

  -- 3. Team X Review PDF Submissions (Stage 0 & Stage 1)
  INSERT INTO public.review_submissions (team_id, stage, review_type, file_name, file_path, file_size_bytes, mime_type, version, status, sdg_submission_id, uploaded_by)
  VALUES
    (v_team_id, 0, 'general', 'TeamX_Stage0_Proposal_SDG.pdf', v_team_id::text || '/general/TeamX_Stage0_Proposal_SDG.pdf', 1048576, 'application/pdf', 1, 'approved', v_sdg_id, v_mukesh_usr),
    (v_team_id, 1, 'general', 'TeamX_Stage1_Methodology.pdf', v_team_id::text || '/general/TeamX_Stage1_Methodology.pdf', 1572864, 'application/pdf', 1, 'submitted', v_sdg_id, v_mukesh_usr)
  ON CONFLICT (team_id, stage) DO NOTHING;

  -- 4. Team X Review Marks (Stage 0 published for Supervisor & Internal Reviewer; Stage 1 draft/submitted for Supervisor)
  INSERT INTO public.review_marks (team_id, stage, evaluator_id, evaluator_role, criteria_scores, total_marks, max_marks, is_submitted, is_published)
  VALUES
    (v_team_id, 0, v_sup_usr, 'supervisor', '{"novelty": 8, "abstract": 8, "sdg": 7}'::jsonb, 23, 25, true, true),
    (v_team_id, 0, v_rev_usr, 'internal_reviewer', '{"novelty": 7, "abstract": 8, "sdg": 7}'::jsonb, 22, 25, true, true),
    (v_team_id, 1, v_sup_usr, 'supervisor', '{"feasibility": 9, "proposed_methodology": 8, "background": 9, "literature_survey": 8, "reference_paper": 9}'::jsonb, 43, 50, true, false)
  ON CONFLICT (team_id, stage, evaluator_role) DO NOTHING;

  -- 5. Team X Review Remarks
  INSERT INTO public.review_remarks (id, team_id, stage, author_id, author_role, criterion_key, remark)
  VALUES
    ('99990003-0000-4000-8000-000000000001', v_team_id, 0, v_sup_usr, 'supervisor', 'novelty', 'Good differentiation from existing career portals.'),
    ('99990003-0000-4000-8000-000000000002', v_team_id, 0, v_rev_usr, 'internal_reviewer', 'abstract', 'Abstract is concise; include quantitative evaluation metrics in Stage 1.')
  ON CONFLICT (id) DO NOTHING;

  -- 6. Team X Main Review Attendance (Date-wise)
  INSERT INTO public.attendance (team_id, student_id, attendance_date, status, marked_by)
  VALUES
    (v_team_id, v_mukesh_stu, '2026-12-10', 'present', v_sup_usr),
    (v_team_id, v_madhavan_stu, '2026-12-10', 'present', v_sup_usr),
    (v_team_id, v_mukesh_stu, '2026-12-19', 'present', v_rev_usr),
    (v_team_id, v_madhavan_stu, '2026-12-19', 'late', v_rev_usr)
  ON CONFLICT (team_id, student_id, attendance_date) DO NOTHING;

  -- 7. Team X Supervisor Monitoring Sessions (with separate monitoring attendance)
  UPDATE public.meetings
  SET
    attendance_records = jsonb_build_object(v_mukesh_stu::text, 'present', v_madhavan_stu::text, 'present'),
    notes = 'Initial problem statement and SDG 4 alignment verified.'
  WHERE id = '4406e710-70fa-477f-9677-bd541ae6bf2c' AND team_id = v_team_id;

  INSERT INTO public.meetings (id, team_id, title, agenda, meeting_date, location_or_link, status, notes, attendance_records, created_by)
  VALUES
    (
      '99990004-0000-4000-8000-000000000001',
      v_team_id,
      'Week 1 — Architecture & Dataset Check',
      'Verify system architecture diagram and base paper datasets',
      '2026-12-15T10:30:00+05:30',
      'IT Department Cabin 3',
      'completed',
      'Architecture approved. Madhavan to complete frontend API integration before 1st Review.',
      jsonb_build_object(v_mukesh_stu::text, 'present', v_madhavan_stu::text, 'absent'),
      v_sup_usr
    ),
    (
      '99990004-0000-4000-8000-000000000002',
      v_team_id,
      'Week 2 — Prototype Sprint Check',
      'Review working prototype modules prior to 2nd Review',
      '2026-12-22T11:00:00+05:30',
      'IT Project Lab 2',
      'scheduled',
      NULL,
      '{}'::jsonb,
      v_sup_usr
    )
  ON CONFLICT (id) DO NOTHING;

  -- 8. Supervisor Instructions for Team X
  INSERT INTO public.instructions (id, title, content, is_important, target_team_ids, created_by)
  VALUES (
    '99990005-0000-4000-8000-000000000001',
    '1st Review Checklist & IEEE Format',
    'Ensure your Stage 1 PDF includes at least 10 IEEE reference papers from 2022–2026, a clear architecture diagram, and attach your verified SDG 4 record before submitting.',
    true,
    ARRAY[v_team_id],
    v_sup_usr
  )
  ON CONFLICT (id) DO NOTHING;

  -- 9. Team X Tasks
  INSERT INTO public.tasks (id, team_id, title, description, assigned_to, status, due_date, created_by)
  VALUES
    ('99990006-0000-4000-8000-000000000001', v_team_id, 'Finalize Literature Survey (10 IEEE Papers)', 'Compile comparison table for 1st Review PDF.', v_mukesh_stu, 'completed', '2026-12-16', v_sup_usr),
    ('99990006-0000-4000-8000-000000000002', v_team_id, 'Build Prototype Dashboard & APIs', 'Complete core module integration for Week 2 Monitoring.', v_madhavan_stu, 'in_progress', '2026-12-22', v_sup_usr),
    ('99990006-0000-4000-8000-000000000003', v_team_id, 'Prepare 2nd Review Demo Deck', 'Create 12-slide presentation with live screenshots.', v_mukesh_stu, 'todo', '2026-12-26', v_sup_usr)
  ON CONFLICT (id) DO NOTHING;

  -- 10. Team X Publication Draft
  INSERT INTO public.publications (id, team_id, title, authors, venue, publication_type, publication_date, status, submitted_by)
  VALUES (
    '99990007-0000-4000-8000-000000000001',
    v_team_id,
    'AI-Driven Skill Gap Analysis and Career Roadmap Generation',
    'Mukesh Raja V, Madhavan R, Dr. A. Kalaivani',
    'IEEE International Conference on Smart Technologies (ICST 2027)',
    'conference',
    '2027-01-15',
    'submitted',
    v_mukesh_usr
  )
  ON CONFLICT (id) DO NOTHING;

  -- 11. Alerts / Notifications for Supervisor, Reviewer, and Team X Students
  INSERT INTO public.notifications (id, title, message, category, target_role, target_team_id, created_by)
  VALUES
    (
      '99990008-0000-4000-8000-000000000001',
      'Team X Uploaded Stage 1 Review PDF',
      'Team X (IT-2026-113) submitted TeamX_Stage1_Methodology.pdf for 1st Review evaluation.',
      'submission',
      'supervisor',
      v_team_id,
      v_mukesh_usr
    ),
    (
      '99990008-0000-4000-8000-000000000002',
      '1st Review Ongoing — Team X Attendance & Marks',
      '1st Review is ongoing for Team X (IT-2026-113). Please verify submissions, attendance, and publish marks.',
      'review',
      'supervisor',
      v_team_id,
      v_coord_usr
    ),
    (
      '99990008-0000-4000-8000-000000000003',
      'Team X Stage 1 PDF Ready for Internal Review',
      'Team X (IT-2026-113) has uploaded Stage 1 PDF with verified SDG 4. Proceed with Internal Reviewer evaluation.',
      'submission',
      'reviewer',
      v_team_id,
      v_mukesh_usr
    ),
    (
      '99990008-0000-4000-8000-000000000004',
      '0th Review Marks Published for Team X',
      'Your 0th Review marks (Supervisor: 23/25, Internal Reviewer: 22/25) have been published.',
      'review',
      'student',
      v_team_id,
      v_sup_usr
    )
  ON CONFLICT (id) DO NOTHING;
END $$;

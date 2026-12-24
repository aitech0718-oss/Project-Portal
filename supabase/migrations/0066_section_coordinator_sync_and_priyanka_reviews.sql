-- 0066: Auto-sync Section Coordinator to teams & coordinator_allocations,
-- backfill existing teams, and schedule 0th-3rd reviews for Mrs.D.Priyanka ONLY (2026-12-24 to 2027-01-24).

-- 1. Trigger: when a team is inserted or section updated, sync verification_coordinator_id & coordinator_allocations
CREATE OR REPLACE FUNCTION public.sync_team_section_coordinator()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coord_id uuid;
BEGIN
  SELECT coordinator_id INTO v_coord_id
  FROM public.coordinator_sections
  WHERE section = COALESCE(NEW.section, 'A')
  LIMIT 1;

  IF v_coord_id IS NOT NULL THEN
    IF NEW.verification_coordinator_id IS DISTINCT FROM v_coord_id THEN
      UPDATE public.teams SET verification_coordinator_id = v_coord_id WHERE id = NEW.id;
    END IF;
    DELETE FROM public.coordinator_allocations WHERE team_id = NEW.id AND coordinator_id <> v_coord_id;
    INSERT INTO public.coordinator_allocations (coordinator_id, team_id, status)
    VALUES (v_coord_id, NEW.id, 'active')
    ON CONFLICT (coordinator_id, team_id) DO UPDATE SET status = 'active';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_team_section_coordinator ON public.teams;
CREATE TRIGGER trg_sync_team_section_coordinator
  AFTER INSERT OR UPDATE OF section ON public.teams
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_team_section_coordinator();

-- 2. Trigger: when coordinator_sections changes, sync all teams in that section
CREATE OR REPLACE FUNCTION public.sync_coordinator_section_teams()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.coordinator_allocations
    WHERE coordinator_id = OLD.coordinator_id
      AND team_id IN (SELECT id FROM public.teams WHERE COALESCE(section, 'A') = OLD.section);
    UPDATE public.teams
    SET verification_coordinator_id = NULL
    WHERE COALESCE(section, 'A') = OLD.section
      AND verification_coordinator_id = OLD.coordinator_id;
    RETURN OLD;
  END IF;

  DELETE FROM public.coordinator_allocations
  WHERE team_id IN (SELECT id FROM public.teams WHERE COALESCE(section, 'A') = NEW.section)
    AND coordinator_id <> NEW.coordinator_id;

  INSERT INTO public.coordinator_allocations (coordinator_id, team_id, assigned_by, status)
  SELECT NEW.coordinator_id, t.id, NEW.assigned_by, 'active'
  FROM public.teams t
  WHERE COALESCE(t.section, 'A') = NEW.section
  ON CONFLICT (coordinator_id, team_id) DO UPDATE SET status = 'active';

  UPDATE public.teams
  SET verification_coordinator_id = NEW.coordinator_id
  WHERE COALESCE(section, 'A') = NEW.section;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_coordinator_section_teams ON public.coordinator_sections;
CREATE TRIGGER trg_sync_coordinator_section_teams
  AFTER INSERT OR UPDATE OR DELETE ON public.coordinator_sections
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_coordinator_section_teams();

-- 3. Backfill all existing teams with their section coordinator
INSERT INTO public.coordinator_allocations (coordinator_id, team_id, assigned_by, status)
SELECT cs.coordinator_id, t.id, cs.assigned_by, 'active'
FROM public.teams t
JOIN public.coordinator_sections cs ON cs.section = COALESCE(t.section, 'A')
ON CONFLICT (coordinator_id, team_id) DO UPDATE SET status = 'active';

UPDATE public.teams t
SET verification_coordinator_id = cs.coordinator_id
FROM public.coordinator_sections cs
WHERE cs.section = COALESCE(t.section, 'A')
  AND t.verification_coordinator_id IS DISTINCT FROM cs.coordinator_id;

-- 4. Schedule 0th-3rd reviews for Mrs.D.Priyanka ONLY from 2026-12-24 in 1-month span
DO $$
DECLARE
  v_priyanka_id uuid;
BEGIN
  SELECT id INTO v_priyanka_id
  FROM public.profiles
  WHERE lower(email) = 'it017@rajalakshmi.edu.in'
     OR full_name ILIKE '%Priyanka%'
  ORDER BY (lower(email) = 'it017@rajalakshmi.edu.in') DESC
  LIMIT 1;

  IF v_priyanka_id IS NOT NULL THEN
    -- Ensure she has coordinator role active
    INSERT INTO public.user_roles (user_id, role, is_active)
    VALUES (v_priyanka_id, 'coordinator', true)
    ON CONFLICT (user_id, role) DO UPDATE SET is_active = true;

    INSERT INTO public.coordinators (user_id, department)
    VALUES (v_priyanka_id, 'IT')
    ON CONFLICT (user_id) DO NOTHING;

    -- Replace any existing schedules owned by Mrs.D.Priyanka for clean 0-3 stages
    DELETE FROM public.review_schedules WHERE coordinator_id = v_priyanka_id;

    INSERT INTO public.review_schedules (
      coordinator_id, team_id, stage, title, scheduled_date, start_time, end_time,
      venue, review_type, status, is_published, external_review_enabled, created_by
    ) VALUES
      (
        v_priyanka_id, NULL, 0, '0th Review — Problem Statement & SDG',
        '2026-12-24', '09:30:00', '16:30:00', 'IT Seminar Hall 1',
        'general', 'scheduled', true, false, v_priyanka_id
      ),
      (
        v_priyanka_id, NULL, 1, '1st Review — Literature Survey & Methodology',
        '2027-01-04', '09:30:00', '16:30:00', 'IT Project Lab 1',
        'general', 'scheduled', true, false, v_priyanka_id
      ),
      (
        v_priyanka_id, NULL, 2, '2nd Review — Implementation & Prototype',
        '2027-01-14', '09:30:00', '16:30:00', 'IT Project Lab 2',
        'general', 'scheduled', true, false, v_priyanka_id
      ),
      (
        v_priyanka_id, NULL, 3, '3rd Review — Final Evaluation & Documentation',
        '2027-01-24', '09:30:00', '16:30:00', 'IT Seminar Hall 1',
        'general', 'scheduled', true, false, v_priyanka_id
      );

    INSERT INTO public.activity_logs (actor_id, actor_role, action, entity_type, entity_id, details)
    VALUES (
      v_priyanka_id, 'coordinator', 'review_batch_scheduled', 'review_schedules', v_priyanka_id,
      jsonb_build_object('coordinator', 'Mrs.D.Priyanka', 'stages', '0-3', 'span', '2026-12-24 to 2027-01-24')
    );
  END IF;
END $$;

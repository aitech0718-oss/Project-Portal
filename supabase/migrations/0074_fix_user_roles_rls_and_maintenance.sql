-- 0074: Fix infinite recursion in user_roles RLS policy (caused admin login failure)
--       + Full backend Maintenance Mode Control Centre (table, RPCs, timezone auto-restore, restrictive RLS)

-- ============================================================================
-- 1. FIX INFINITE RECURSION ON public.user_roles
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_coordinator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'coordinator'
      AND is_active = true
  );
$$;

DROP POLICY IF EXISTS "Coordinator read user_roles" ON public.user_roles;
CREATE POLICY "Coordinator read user_roles"
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (public.is_coordinator());

-- Ensure super_coordinator & admin helpers are also cleanly defined
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
      AND is_active = true
  );
$$;

-- ============================================================================
-- 2. MAINTENANCE SETTINGS TABLE & REALTIME
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.maintenance_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_enabled boolean NOT NULL DEFAULT false,
  mode text NOT NULL DEFAULT 'immediate' CHECK (mode IN ('immediate', 'scheduled', 'emergency')),
  title text NOT NULL DEFAULT 'Scheduled Portal Maintenance',
  message text NOT NULL DEFAULT 'The Project Allocation Portal is currently undergoing maintenance. Please check back shortly.',
  start_at timestamptz NULL,
  restore_at timestamptz NULL,
  auto_restore boolean NOT NULL DEFAULT true,
  permitted_user_ids uuid[] NOT NULL DEFAULT '{}',
  updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed single default row if empty
INSERT INTO public.maintenance_settings (is_enabled, mode, title, message, auto_restore)
SELECT false, 'immediate', 'Scheduled Portal Maintenance',
       'The Project Allocation Portal is currently undergoing maintenance. Normal access will resume automatically at the scheduled restoration time.',
       true
WHERE NOT EXISTS (SELECT 1 FROM public.maintenance_settings);

ALTER TABLE public.maintenance_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read maintenance_settings" ON public.maintenance_settings;
CREATE POLICY "Authenticated read maintenance_settings"
  ON public.maintenance_settings
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Anon read maintenance_settings" ON public.maintenance_settings;
CREATE POLICY "Anon read maintenance_settings"
  ON public.maintenance_settings
  FOR SELECT
  TO anon
  USING (true);

DROP POLICY IF EXISTS "Admin manage maintenance_settings" ON public.maintenance_settings;
CREATE POLICY "Admin manage maintenance_settings"
  ON public.maintenance_settings
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Add to realtime publication safely
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'maintenance_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.maintenance_settings;
  END IF;
END $$;

-- ============================================================================
-- 3. MAINTENANCE STATE HELPERS & AUTO-RESTORATION (NO BROWSER REQUIRED)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_maintenance_active()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT
      ms.is_enabled
      AND (
        ms.mode IN ('immediate', 'emergency')
        OR (ms.mode = 'scheduled' AND (ms.start_at IS NULL OR now() >= ms.start_at))
      )
      AND (
        NOT ms.auto_restore
        OR ms.restore_at IS NULL
        OR now() < ms.restore_at
      )
    FROM public.maintenance_settings ms
    ORDER BY ms.updated_at DESC
    LIMIT 1
  ), false);
$$;

CREATE OR REPLACE FUNCTION public.is_maintenance_exempt()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_admin()
    OR COALESCE((
      SELECT auth.uid() = ANY(ms.permitted_user_ids)
      FROM public.maintenance_settings ms
      ORDER BY ms.updated_at DESC
      LIMIT 1
    ), false);
$$;

-- Returns effective maintenance state and automatically flips is_enabled=false if restore_at has passed
CREATE OR REPLACE FUNCTION public.get_effective_maintenance_state()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.maintenance_settings%ROWTYPE;
  v_effective boolean := false;
  v_exempt boolean := false;
BEGIN
  SELECT * INTO v_row
  FROM public.maintenance_settings
  ORDER BY updated_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'is_enabled', false,
      'effectively_active', false,
      'mode', 'immediate',
      'title', 'Scheduled Portal Maintenance',
      'message', '',
      'start_at', null,
      'restore_at', null,
      'auto_restore', true,
      'permitted_user_ids', '[]'::jsonb,
      'is_exempt', true
    );
  END IF;

  -- Auto-restore in DB if restoration timestamp has passed
  IF v_row.is_enabled AND v_row.auto_restore AND v_row.restore_at IS NOT NULL AND now() >= v_row.restore_at THEN
    UPDATE public.maintenance_settings
    SET is_enabled = false, updated_at = now()
    WHERE id = v_row.id;
    v_row.is_enabled := false;
  END IF;

  v_effective := v_row.is_enabled
    AND (v_row.mode IN ('immediate', 'emergency') OR (v_row.mode = 'scheduled' AND (v_row.start_at IS NULL OR now() >= v_row.start_at)))
    AND (NOT v_row.auto_restore OR v_row.restore_at IS NULL OR now() < v_row.restore_at);

  v_exempt := public.is_maintenance_exempt();

  RETURN jsonb_build_object(
    'id', v_row.id,
    'is_enabled', v_row.is_enabled,
    'effectively_active', v_effective,
    'mode', v_row.mode,
    'title', v_row.title,
    'message', v_row.message,
    'start_at', v_row.start_at,
    'restore_at', v_row.restore_at,
    'auto_restore', v_row.auto_restore,
    'permitted_user_ids', COALESCE(to_jsonb(v_row.permitted_user_ids), '[]'::jsonb),
    'is_exempt', v_exempt,
    'updated_at', v_row.updated_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_effective_maintenance_state() TO authenticated, anon;

-- Admin-only RPC to configure/enable/disable/emergency maintenance with strict validation
CREATE OR REPLACE FUNCTION public.set_maintenance_mode(
  p_is_enabled boolean,
  p_mode text DEFAULT 'immediate',
  p_title text DEFAULT 'Scheduled Portal Maintenance',
  p_message text DEFAULT 'The portal is temporarily undergoing maintenance.',
  p_start_at timestamptz DEFAULT NULL,
  p_restore_at timestamptz DEFAULT NULL,
  p_auto_restore boolean DEFAULT true,
  p_permitted_user_ids uuid[] DEFAULT '{}'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_title text;
  v_msg text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Permission denied: Only Administrators can modify Maintenance Control Centre settings.';
  END IF;

  IF p_mode NOT IN ('immediate', 'scheduled', 'emergency') THEN
    RAISE EXCEPTION 'Invalid maintenance mode: %. Must be immediate, scheduled, or emergency.', p_mode;
  END IF;

  v_title := COALESCE(NULLIF(trim(p_title), ''), 'Scheduled Portal Maintenance');
  v_msg := COALESCE(NULLIF(trim(p_message), ''), 'The Project Allocation Portal is temporarily unavailable for maintenance.');

  IF p_is_enabled THEN
    IF p_mode = 'scheduled' THEN
      IF p_start_at IS NULL THEN
        RAISE EXCEPTION 'Scheduled maintenance requires a valid Start Date & Time (Asia/Kolkata).';
      END IF;
    END IF;

    IF p_auto_restore AND p_restore_at IS NOT NULL THEN
      IF p_mode = 'scheduled' AND p_start_at IS NOT NULL AND p_restore_at <= p_start_at THEN
        RAISE EXCEPTION 'Restoration time must be strictly after the scheduled start time.';
      END IF;
      IF p_mode IN ('immediate', 'emergency') AND p_restore_at <= now() THEN
        RAISE EXCEPTION 'Restoration time must be in the future (Asia/Kolkata).';
      END IF;
    END IF;
  END IF;

  SELECT id INTO v_id FROM public.maintenance_settings ORDER BY updated_at DESC LIMIT 1;

  IF v_id IS NULL THEN
    INSERT INTO public.maintenance_settings (
      is_enabled, mode, title, message, start_at, restore_at, auto_restore, permitted_user_ids, updated_by, updated_at
    ) VALUES (
      p_is_enabled, p_mode, v_title, v_msg, p_start_at, p_restore_at, p_auto_restore, COALESCE(p_permitted_user_ids, '{}'), auth.uid(), now()
    ) RETURNING id INTO v_id;
  ELSE
    UPDATE public.maintenance_settings
    SET
      is_enabled = p_is_enabled,
      mode = p_mode,
      title = v_title,
      message = v_msg,
      start_at = p_start_at,
      restore_at = p_restore_at,
      auto_restore = p_auto_restore,
      permitted_user_ids = COALESCE(p_permitted_user_ids, '{}'),
      updated_by = auth.uid(),
      updated_at = now()
    WHERE id = v_id;
  END IF;

  RETURN public.get_effective_maintenance_state();
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_maintenance_mode(boolean, text, text, text, timestamptz, timestamptz, boolean, uuid[]) TO authenticated;

-- ============================================================================
-- 4. BACKEND ENFORCEMENT (RESTRICTIVE RLS DURING ACTIVE MAINTENANCE)
-- ============================================================================
DO $$
DECLARE
  v_tbl text;
  v_tables text[] := ARRAY[
    'teams',
    'team_members',
    'projects',
    'project_allocations',
    'review_schedules',
    'review_submissions',
    'review_marks',
    'attendance',
    'sdg_submissions',
    'publications',
    'meetings'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = v_tbl
    ) THEN
      EXECUTE format('DROP POLICY IF EXISTS "Maintenance mode backend lock" ON public.%I', v_tbl);
      EXECUTE format(
        'CREATE POLICY "Maintenance mode backend lock" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_maintenance_active() OR public.is_maintenance_exempt()) WITH CHECK (NOT public.is_maintenance_active() OR public.is_maintenance_exempt())',
        v_tbl
      );
    END IF;
  END LOOP;
END $$;

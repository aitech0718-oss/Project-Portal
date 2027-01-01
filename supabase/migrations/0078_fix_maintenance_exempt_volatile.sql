-- 0078: Mark is_maintenance_exempt() and is_maintenance_active() as VOLATILE
-- so PgBouncer/Postgres never caches auth.uid() exemption checks across requests.
CREATE OR REPLACE FUNCTION public.is_maintenance_active()
RETURNS boolean
LANGUAGE sql
VOLATILE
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
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_admin()
    OR COALESCE((
      SELECT auth.uid() IS NOT NULL AND auth.uid() = ANY(ms.permitted_user_ids)
      FROM public.maintenance_settings ms
      ORDER BY ms.updated_at DESC
      LIMIT 1
    ), false);
$$;

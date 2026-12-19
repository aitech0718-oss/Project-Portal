import { supabase } from '@/lib/supabase';
import type { PortalRole } from '@/types/database';

export async function logActivity(params: {
  actorId?: string | null;
  actorRole?: PortalRole | string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    let actorId = params.actorId ?? null;
    if (!actorId) {
      const { data } = await supabase.auth.getUser();
      actorId = data.user?.id ?? null;
    }
    if (!actorId) return;
    await supabase.from('activity_logs').insert({
      actor_id: actorId,
      actor_role: params.actorRole || null,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId || null,
      details: params.details || {},
    });
  } catch {
    // Non-blocking audit logging
  }
}

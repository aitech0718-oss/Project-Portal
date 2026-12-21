import React, { useEffect, useState, useCallback } from 'react';
import { Megaphone, Paperclip } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { getSignedFileUrl } from '@/services/storageService';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Instruction } from '@/types/database';

export function SupervisorInstructionsPage() {
  const { teamId } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<Instruction[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!teamId) {
      setItems([]);
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from('instructions')
      .select('*, author:profiles(full_name)')
      .contains('target_team_ids', [teamId])
      .order('is_important', { ascending: false })
      .order('created_at', { ascending: false });
    const scoped = ((data || []) as Instruction[]).filter(
      (inst) => Array.isArray(inst.target_team_ids) && inst.target_team_ids.includes(teamId)
    );
    setItems(scoped);
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['instructions'], load);

  if (loading) return <LoadingState message="Loading supervisor instructions..." />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Supervisor Instructions</h1>
        <p className="text-body-md text-[#6B6370]">
          Directives, milestones, and announcements posted specifically for your assigned team.
        </p>
      </div>

      {items.length === 0 ? (
        <EmptyState icon={Megaphone} title="No Instructions Yet" description="Instructions posted to your team will appear here." />
      ) : (
        <div className="flex flex-col gap-4">
          {items.map((inst) => (
            <div
              key={inst.id}
              className={`rounded-xl border p-5 shadow-card ${
                inst.is_important
                  ? 'bg-[#FEF3C7]/45 border-[#FCD34D]'
                  : 'bg-white border-[#E5E0EB]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {inst.is_important && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#D97706] text-white text-label-sm font-bold">
                      Important
                    </span>
                  )}
                  <h2 className="font-headline text-title-md text-[#3B0764]">{inst.title}</h2>
                </div>
                <span className="text-label-md text-[#6B6370]">
                  {format(new Date(inst.created_at), 'dd MMM yyyy, hh:mm a')}
                </span>
              </div>
              <p className="text-body-md text-[#3B0764]/90 mt-2 whitespace-pre-wrap">{inst.content}</p>
              <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t border-[#E5E0EB]/70">
                <span className="text-label-md text-[#6B6370]">
                  Posted by {inst.author?.full_name || 'Supervisor'}
                </span>
                {inst.attachment_path && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const url = await getSignedFileUrl('instruction-attachments', inst.attachment_path!);
                        window.open(url, '_blank');
                      } catch (err) {
                        toast.error('Attachment Unavailable', err instanceof Error ? err.message : 'Unable to open file.');
                      }
                    }}
                    className="px-3 py-1.5 rounded-full border border-[#D9D2E3] text-label-md font-semibold text-[#681B91] hover:bg-[#FAF5FF] inline-flex items-center gap-1.5"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    {inst.attachment_name || 'Download Attachment'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

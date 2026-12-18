import React, { useEffect, useState } from 'react';
import { Megaphone, Paperclip } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { getSignedFileUrl } from '@/services/storageService';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Instruction } from '@/types/database';

export function SupervisorInstructionsPage() {
  const toast = useToast();
  const [items, setItems] = useState<Instruction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('instructions')
      .select('*, author:profiles(full_name)')
      .order('is_important', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setItems((data || []) as Instruction[]);
        setLoading(false);
      });
  }, []);

  if (loading) return <LoadingState message="Loading supervisor instructions..." />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Supervisor Instructions</h1>
        <p className="text-body-md text-light-on-surface-variant">
          Directives, milestones, and announcements from your project supervisor and coordinator.
        </p>
      </div>

      {items.length === 0 ? (
        <EmptyState icon={Megaphone} title="No Instructions Yet" description="Instructions posted to your team will appear here." />
      ) : (
        <div className="flex flex-col gap-4">
          {items.map((inst) => (
            <div
              key={inst.id}
              className={`rounded-md border p-5 shadow-card ${
                inst.is_important
                  ? 'bg-warning-container/30 border-warning/40'
                  : 'bg-light-surface border-light-outline-variant'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {inst.is_important && (
                    <span className="px-2.5 py-0.5 rounded-full bg-warning text-on-warning text-label-sm">
                      Important
                    </span>
                  )}
                  <h2 className="font-headline text-title-md text-light-on-surface">{inst.title}</h2>
                </div>
                <span className="text-label-md text-light-on-surface-variant">
                  {format(new Date(inst.created_at), 'dd MMM yyyy, hh:mm a')}
                </span>
              </div>
              <p className="text-body-md text-light-on-surface mt-2 whitespace-pre-line">{inst.content}</p>
              <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t border-light-outline-variant/60">
                <span className="text-label-md text-light-on-surface-variant">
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
                        toast.error('Download Failed', err instanceof Error ? err.message : 'Unable to open attachment.');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-label-md text-light-primary hover:underline"
                  >
                    <Paperclip className="w-4 h-4" />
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

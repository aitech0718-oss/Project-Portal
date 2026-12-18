import React, { useEffect, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { ReviewRemark } from '@/types/database';

export function ReviewRemarksPage() {
  const { teamId } = useAuth();
  const [remarks, setRemarks] = useState<ReviewRemark[]>([]);
  const [stageFilter, setStageFilter] = useState<'all' | '0' | '1' | '2' | '3'>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    supabase
      .from('review_remarks')
      .select('*, author:profiles(full_name)')
      .eq('team_id', teamId)
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setRemarks((data || []) as ReviewRemark[]);
        setLoading(false);
      });
  }, [teamId]);

  if (loading) return <LoadingState message="Loading review remarks..." />;

  const filtered = stageFilter === 'all' ? remarks : remarks.filter((r) => String(r.stage) === stageFilter);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Review Remarks</h1>
          <p className="text-body-md text-light-on-surface-variant">
            Criterion-wise feedback from your Supervisor, Internal Reviewer, and External Reviewer.
          </p>
        </div>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value as typeof stageFilter)}
          className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md self-start"
        >
          <option value="all">All Review Stages</option>
          <option value="0">0th Review</option>
          <option value="1">1st Review</option>
          <option value="2">2nd Review</option>
          <option value="3">3rd Review</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={MessageSquareText} title="No Review Remarks" description="Evaluator feedback will appear here after your reviews." />
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((r) => (
            <div key={r.id} className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-mono-sm px-2 py-0.5 rounded bg-light-primary-container text-light-on-primary-container">
                    Stage {r.stage}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container text-label-sm uppercase text-light-on-surface">
                    {r.author_role.replace('_', ' ')}
                  </span>
                  {r.criterion_key && (
                    <span className="px-2.5 py-0.5 rounded-full border border-light-outline-variant text-label-sm text-light-on-surface-variant">
                      {r.criterion_key.replace('_', ' ')}
                    </span>
                  )}
                </div>
                <span className="text-label-md text-light-on-surface-variant">
                  {format(new Date(r.created_at), 'dd MMM yyyy, hh:mm a')}
                </span>
              </div>
              <p className="text-body-md text-light-on-surface mt-3">{r.remark}</p>
              <p className="text-label-md text-light-on-surface-variant mt-2">— {r.author?.full_name || 'Evaluator'}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

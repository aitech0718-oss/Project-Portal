import React, { useEffect, useState } from 'react';
import { Eye, Download } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getSignedFileUrl } from '@/services/storageService';
import { exportToCsv, exportPrintPdf } from '@/services/exportService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PdfPreviewModal } from '@/components/ui/Modal';
import { LoadingState, EmptyState } from '@/components/ui/EmptyState';
import type { SdgSubmission, Publication, ReviewMarks } from '@/types/database';

export function ReviewerSdgPublicationsPage() {
  const toast = useToast();
  const [sdgs, setSdgs] = useState<SdgSubmission[]>([]);
  const [pubs, setPubs] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      supabase.from('sdg_submissions').select('*, team:teams(*)'),
      supabase.from('publications').select('*, team:teams(*)'),
    ]).then(([sRes, pRes]) => {
      setSdgs((sRes.data || []) as SdgSubmission[]);
      setPubs((pRes.data || []) as Publication[]);
      setLoading(false);
    });
  }, []);

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">SDG &amp; Publications</h1>
        <p className="text-body-md text-light-on-surface-variant">Review SDG mappings and publication proofs for your allotted teams.</p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-light-on-surface">SDG Records ({sdgs.length})</h2>
          {sdgs.map((s) => (
            <div key={s.id} className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low">
              <div className="flex items-center justify-between">
                <span className="font-mono text-mono-sm text-light-primary">{s.team?.team_code}</span>
                <StatusBadge status={s.status} />
              </div>
              <p className="text-label-lg text-light-on-surface mt-1">{s.sdg_title}</p>
              <p className="text-body-md text-light-on-surface-variant mt-1">{s.description}</p>
              {s.document_path && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const url = await getSignedFileUrl('sdg-documents', s.document_path!);
                      setPreviewUrl(url);
                      setPreviewOpen(true);
                    } catch (e) {
                      toast.error('Preview Failed', e instanceof Error ? e.message : 'Unable to preview');
                    }
                  }}
                  className="mt-2 inline-flex items-center gap-1 text-label-md text-light-primary hover:underline"
                >
                  <Eye className="w-4 h-4" /> Preview Document
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-light-on-surface">Publications ({pubs.length})</h2>
          {pubs.map((p) => (
            <div key={p.id} className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low">
              <div className="flex items-center justify-between">
                <span className="font-mono text-mono-sm text-light-primary">{p.team?.team_code}</span>
                <StatusBadge status={p.status} />
              </div>
              <p className="text-label-lg text-light-on-surface mt-1">{p.title}</p>
              <p className="text-body-md text-light-on-surface-variant">{p.venue}</p>
              {p.proof_path && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const url = await getSignedFileUrl('publication-proofs', p.proof_path!);
                      setPreviewUrl(url);
                      setPreviewOpen(true);
                    } catch (e) {
                      toast.error('Preview Failed', e instanceof Error ? e.message : 'Unable to preview');
                    }
                  }}
                  className="mt-2 inline-flex items-center gap-1 text-label-md text-light-primary hover:underline"
                >
                  <Eye className="w-4 h-4" /> Preview Proof
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Supporting Document" url={previewUrl} />
    </div>
  );
}

export function ReviewerEvaluationHistoryPage() {
  const { user } = useAuth();
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('review_marks')
      .select('*, team:teams(*)')
      .eq('evaluator_id', user.id)
      .order('updated_at', { ascending: false })
      .then(({ data }) => {
        setMarks((data || []) as ReviewMarks[]);
        setLoading(false);
      });
  }, [user]);

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Evaluation History</h1>
        <p className="text-body-md text-light-on-surface-variant">All marks and evaluations submitted by your reviewer account.</p>
      </div>
      {marks.length === 0 ? (
        <EmptyState title="No Evaluations Yet" description="Your submitted evaluations will appear here." />
      ) : (
        <div className="flex flex-col gap-3">
          {marks.map((m) => (
            <div key={m.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-mono-sm text-light-primary">{m.team?.team_code}</span>
                  <span className="text-label-md">Stage {m.stage}</span>
                  <StatusBadge status={m.is_finalized ? 'finalized' : m.is_submitted ? 'submitted' : 'pending'} />
                </div>
                <p className="text-label-lg text-light-on-surface mt-1">{m.team?.team_name}</p>
                <p className="text-label-sm text-light-outline">{format(new Date(m.updated_at), 'dd MMM yyyy, hh:mm a')}</p>
              </div>
              <span className="font-headline text-headline-md text-light-primary tabular-nums">
                {m.total_marks} / {m.max_marks}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReviewerReportsPage() {
  const { user } = useAuth();
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('review_marks')
      .select('*, team:teams(*)')
      .eq('evaluator_id', user.id)
      .then(({ data }) => {
        setMarks((data || []) as ReviewMarks[]);
        setLoading(false);
      });
  }, [user]);

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Reports &amp; Export</h1>
        <p className="text-body-md text-light-on-surface-variant">Download your team evaluation summaries in CSV/Excel or PDF format.</p>
      </div>
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-headline text-title-md text-light-on-surface">Reviewer Evaluation Summary</h2>
          <p className="text-body-md text-light-on-surface-variant">{marks.length} evaluation records ready to export.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              exportToCsv(
                'reviewer-evaluations',
                marks.map((m) => ({
                  TeamCode: m.team?.team_code || '',
                  TeamName: m.team?.team_name || '',
                  Stage: m.stage,
                  TotalMarks: m.total_marks,
                  MaxMarks: m.max_marks,
                  Finalized: m.is_finalized ? 'Yes' : 'No',
                }))
              )
            }
            className="px-3.5 py-2 rounded border border-light-outline-variant text-label-md hover:bg-light-surface-container inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Export CSV/Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportPrintPdf(
                'Reviewer Evaluation Report',
                `${marks.length} evaluations`,
                ['Team Code', 'Team Name', 'Stage', 'Score', 'Status'],
                marks.map((m) => [m.team?.team_code || '', m.team?.team_name || '', `Stage ${m.stage}`, `${m.total_marks}/${m.max_marks}`, m.is_finalized ? 'Finalized' : 'Submitted'])
              )
            }
            className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Export PDF
          </button>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Download, Search, Award, CheckCircle2, Lock, ArrowRight } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { REVIEW_CRITERIA_MAP } from '@/lib/validation';
import { getSignedFileUrl } from '@/services/storageService';
import { exportToCsv, exportToExcel, exportPrintPdf } from '@/services/exportService';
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
  const navigate = useNavigate();
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    const { data: allocs } = await supabase
      .from('reviewer_allocations')
      .select('team_id, reviewer_type')
      .eq('reviewer_id', user.id);
    const allocList = (allocs || []) as Array<{ team_id: string; reviewer_type: 'internal' | 'external' }>;
    const teamIds = Array.from(new Set(allocList.map((a) => a.team_id)));
    if (teamIds.length === 0) {
      setMarks([]);
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from('review_marks')
      .select('*, team:teams(*)')
      .in('team_id', teamIds)
      .order('updated_at', { ascending: false });
    const carried = ((data || []) as ReviewMarks[]).filter((m) =>
      allocList.some(
        (a) =>
          a.team_id === m.team_id &&
          ((a.reviewer_type === 'internal' && m.evaluator_role === 'internal_reviewer') ||
            (a.reviewer_type === 'external' && m.evaluator_role === 'external_reviewer'))
      )
    );
    setMarks(carried);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['review_marks', 'teams'], load);

  if (loading) return <LoadingState message="Loading evaluation history..." />;

  const q = search.trim().toLowerCase();
  const filtered = marks.filter((m) => {
    if (stageFilter !== 'all' && String(m.stage) !== stageFilter) return false;
    if (statusFilter === 'finalized' && !m.is_finalized) return false;
    if (statusFilter === 'submitted' && (!m.is_submitted || m.is_finalized)) return false;
    if (statusFilter === 'draft' && m.is_submitted) return false;
    if (q) {
      const code = (m.team?.team_code || '').toLowerCase();
      const name = (m.team?.team_name || '').toLowerCase();
      if (!code.includes(q) && !name.includes(q)) return false;
    }
    return true;
  });

  const submittedCount = marks.filter((m) => m.is_submitted).length;
  const finalizedCount = marks.filter((m) => m.is_finalized).length;
  const avgPct = marks.length
    ? Math.round(marks.reduce((acc, m) => acc + (m.max_marks > 0 ? (m.total_marks / m.max_marks) * 100 : 0), 0) / marks.length)
    : 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Evaluation History</h1>
          <p className="text-body-md text-[#6B6370]">All marks and criterion breakdowns submitted by your reviewer account.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-1 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold inline-flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5" /> {marks.length} Total
          </span>
          <span className="px-3 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" /> {submittedCount} Submitted
          </span>
          <span className="px-3 py-1 rounded-full bg-[#E0E7FF] text-[#3730A3] text-label-sm font-bold inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" /> {finalizedCount} Finalized
          </span>
          <span className="px-3 py-1 rounded-full bg-[#F3EFF6] text-[#3B0764] font-mono text-label-sm font-bold">
            Avg {avgPct}%
          </span>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportToExcel(
                'reviewer-evaluation-history',
                'Reviewer Evaluation History',
                ['Team Code', 'Team Name', 'Stage', 'Role', 'Marks', 'Max', 'Status', 'Updated'],
                filtered.map((m) => [
                  m.team?.team_code || '',
                  m.team?.team_name || '',
                  `Stage ${m.stage}`,
                  m.evaluator_role.replace('_', ' '),
                  m.total_marks,
                  m.max_marks,
                  m.is_finalized ? 'Finalized' : m.is_submitted ? 'Submitted' : 'Draft',
                  format(new Date(m.updated_at), 'dd MMM yyyy, hh:mm a'),
                ])
              )
            }
            className="px-3 py-1 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportPrintPdf(
                'Reviewer Evaluation History',
                `Filtered Records (${filtered.length})`,
                ['Team Code', 'Team Name', 'Stage', 'Role', 'Score', 'Status', 'Updated'],
                filtered.map((m) => [
                  m.team?.team_code || '',
                  m.team?.team_name || '',
                  `Stage ${m.stage}`,
                  m.evaluator_role.replace('_', ' '),
                  `${m.total_marks}/${m.max_marks}`,
                  m.is_finalized ? 'Finalized' : m.is_submitted ? 'Submitted' : 'Draft',
                  format(new Date(m.updated_at), 'dd MMM yyyy, hh:mm a'),
                ])
              )
            }
            className="px-3 py-1 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white border border-[#E5E0EB] rounded-xl p-3.5 shadow-card flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by team code or team name..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D9D2E3] text-body-md text-[#3B0764] focus:outline-none focus:border-[#681B91]"
          />
        </div>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-md text-[#3B0764]"
        >
          <option value="all">All Stages</option>
          <option value="0">0th Review</option>
          <option value="1">1st Review</option>
          <option value="2">2nd Review</option>
          <option value="3">3rd Review</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-md text-[#3B0764]"
        >
          <option value="all">All Statuses</option>
          <option value="submitted">Submitted</option>
          <option value="finalized">Finalized</option>
          <option value="draft">Draft</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No Evaluations Found" description="No evaluations match the selected filters yet." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((m) => {
            const pct = m.max_marks > 0 ? Math.round((m.total_marks / m.max_marks) * 100) : 0;
            const criteria = REVIEW_CRITERIA_MAP[m.stage] || [];
            return (
              <div key={m.id} className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                        {m.team?.team_code}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F3EFF6] text-[#3B0764] text-label-sm font-semibold">
                        {m.stage === 0 ? '0th Review' : m.stage === 1 ? '1st Review' : m.stage === 2 ? '2nd Review' : '3rd Review'}
                      </span>
                      <StatusBadge status={m.is_finalized ? 'finalized' : m.is_submitted ? 'submitted' : 'pending'} />
                    </div>
                    <span className="font-headline text-title-lg text-[#681B91] tabular-nums">
                      {m.total_marks} <span className="text-body-sm text-[#6B6370] font-normal">/ {m.max_marks}</span>
                    </span>
                  </div>

                  <p className="text-label-lg font-semibold text-[#3B0764] mt-2">{m.team?.team_name}</p>
                  <p className="text-body-sm text-[#6B6370] mt-0.5">
                    Updated {format(new Date(m.updated_at), 'dd MMM yyyy, hh:mm a')} &bull; {m.evaluator_role.replace('_', ' ')}
                  </p>

                  {/* Score Progress */}
                  <div className="mt-3">
                    <div className="h-1.5 w-full rounded-full bg-[#F3EFF6] overflow-hidden">
                      <div className="h-full rounded-full bg-[#681B91]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  {/* Criterion Breakdown */}
                  {criteria.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {criteria.map((c) => (
                        <span
                          key={c.key}
                          className="px-2 py-0.5 rounded-md bg-[#FAF5FF] border border-[#E9D5FF] text-[11px] font-medium text-[#5B1682]"
                        >
                          {c.label}: <strong className="font-mono">{m.criteria_scores?.[c.key] ?? 0}/{c.max}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#F0ECF5] flex items-center justify-between gap-2">
                  <span className={`text-label-sm font-semibold ${m.is_published ? 'text-[#15803D]' : 'text-[#6B6370]'}`}>
                    {m.is_published ? 'Published to Students' : 'Hidden from Students'}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate(`/reviewer/evaluation?teamId=${m.team_id}&stage=${m.stage}`)}
                    className="px-3 py-1.5 rounded-full border border-[#D9D2E3] text-label-sm font-bold text-[#681B91] hover:bg-[#FAF5FF] inline-flex items-center gap-1"
                  >
                    Open in Mark Entry <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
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
      .from('reviewer_allocations')
      .select('team_id, reviewer_type')
      .eq('reviewer_id', user.id)
      .then(async ({ data: allocs }) => {
        const allocList = (allocs || []) as Array<{ team_id: string; reviewer_type: 'internal' | 'external' }>;
        const teamIds = Array.from(new Set(allocList.map((a) => a.team_id)));
        if (teamIds.length === 0) {
          setMarks([]);
          setLoading(false);
          return;
        }
        const { data } = await supabase
          .from('review_marks')
          .select('*, team:teams(*)')
          .in('team_id', teamIds);
        const carried = ((data || []) as ReviewMarks[]).filter((m) =>
          allocList.some(
            (a) =>
              a.team_id === m.team_id &&
              ((a.reviewer_type === 'internal' && m.evaluator_role === 'internal_reviewer') ||
                (a.reviewer_type === 'external' && m.evaluator_role === 'external_reviewer'))
          )
        );
        setMarks(carried);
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
            disabled={marks.length === 0}
            onClick={() =>
              exportToExcel(
                'reviewer-evaluations',
                'Reviewer Evaluation Summary',
                ['Team Code', 'Team Name', 'Stage', 'Role', 'Total Marks', 'Max Marks', 'Status'],
                marks.map((m) => [
                  m.team?.team_code || '',
                  m.team?.team_name || '',
                  `Stage ${m.stage}`,
                  m.evaluator_role.replace('_', ' '),
                  m.total_marks,
                  m.max_marks,
                  m.is_finalized ? 'Finalized' : m.is_submitted ? 'Submitted' : 'Draft',
                ])
              )
            }
            className="px-3.5 py-2 rounded-full border border-[#681B91] text-[#681B91] text-label-md font-semibold hover:bg-[#FAF5FF] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-4 h-4" /> Export Excel
          </button>
          <button
            type="button"
            disabled={marks.length === 0}
            onClick={() =>
              exportPrintPdf(
                'Reviewer Evaluation Report',
                `${marks.length} evaluations`,
                ['Team Code', 'Team Name', 'Stage', 'Role', 'Score', 'Status'],
                marks.map((m) => [
                  m.team?.team_code || '',
                  m.team?.team_name || '',
                  `Stage ${m.stage}`,
                  m.evaluator_role.replace('_', ' '),
                  `${m.total_marks}/${m.max_marks}`,
                  m.is_finalized ? 'Finalized' : m.is_submitted ? 'Submitted' : 'Draft',
                ])
              )
            }
            className="px-3.5 py-2 rounded-full bg-[#681B91] text-white text-label-md font-semibold hover:bg-[#521373] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-4 h-4" /> Export PDF
          </button>
        </div>
      </div>
    </div>
  );
}

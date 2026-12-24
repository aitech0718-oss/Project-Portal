import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Eye, Download, MessageSquarePlus } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getSignedFileUrl } from '@/services/storageService';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { exportToExcel, exportPrintPdf } from '@/services/exportService';
import { MarksEntryPanel } from '@/components/MarksEntryPanel';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PdfPreviewModal } from '@/components/ui/Modal';
import { LoadingState, EmptyState } from '@/components/ui/EmptyState';
import type { Team, ProjectAllocation, ReviewSubmission, ReviewRemark, EvaluatorRole } from '@/types/database';

function useReviewerTeamsAndRole() {
  const { reviewer, user } = useAuth();
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamRoleMap, setTeamRoleMap] = useState<Record<string, EvaluatorRole>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    supabase
      .from('reviewer_allocations')
      .select('reviewer_type, team:teams(*)')
      .eq('reviewer_id', user.id)
      .then(({ data }) => {
        const map: Record<string, EvaluatorRole> = {};
        const list: Team[] = [];
        ((data || []) as unknown as Array<{ reviewer_type: 'internal' | 'external'; team: Team | null }>).forEach((r) => {
          if (r.team && r.team.is_finalized) {
            list.push(r.team);
            map[r.team.id] = r.reviewer_type === 'internal' ? 'internal_reviewer' : 'external_reviewer';
          }
        });
        setTeamRoleMap(map);
        setTeams(Array.from(new Map(list.map((t) => [t.id, t])).values()));
        setLoading(false);
      });
  }, [user]);

  const evaluatorRole: EvaluatorRole =
    reviewer?.reviewer_type === 'internal' ? 'internal_reviewer' : 'external_reviewer';

  return { teams, evaluatorRole, teamRoleMap, loading };
}

export function ReviewerSubmissionsPage() {
  const { teams, loading: teamsLoading } = useReviewerTeamsAndRole();
  const toast = useToast();
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [teamFilter, setTeamFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (teamsLoading) return;
    if (teams.length === 0) {
      setSubmissions([]);
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from('review_submissions')
      .select('*, team:teams(*)')
      .in('team_id', teams.map((t) => t.id))
      .order('updated_at', { ascending: false });
    setSubmissions((data || []) as ReviewSubmission[]);
    setLoading(false);
  }, [teams, teamsLoading]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['review_submissions', 'teams'], load);

  if (teamsLoading || loading) return <LoadingState />;
  const filtered = submissions.filter((s) => {
    if (teamFilter !== 'all' && s.team_id !== teamFilter) return false;
    if (stageFilter !== 'all' && String(s.stage) !== stageFilter) return false;
    return true;
  });

  const groupedByTeam = Array.from(
    filtered.reduce((map, s) => {
      const list = map.get(s.team_id) || [];
      list.push(s);
      map.set(s.team_id, list);
      return map;
    }, new Map<string, ReviewSubmission[]>())
  ).sort((a, b) => (a[1][0]?.team?.team_code || '').localeCompare(b[1][0]?.team?.team_code || ''));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Student Submissions</h1>
          <p className="text-body-md text-[#6B6370]">Team-wise review PDFs from your allotted teams.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-md">
            <option value="all">All Teams ({teams.length})</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.team_code} — {t.team_name}</option>
            ))}
          </select>
          <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-md">
            <option value="all">All Stages</option>
            <option value="0">0th Review</option>
            <option value="1">1st Review</option>
            <option value="2">2nd Review</option>
            <option value="3">3rd Review</option>
          </select>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportToExcel(
                'reviewer-student-submissions',
                'Reviewer Student Submissions',
                ['Team Code', 'Team Name', 'Stage', 'File Name', 'Status', 'Updated'],
                filtered.map((s) => [
                  s.team?.team_code || '',
                  s.team?.team_name || '',
                  `Stage ${s.stage}`,
                  s.file_name,
                  s.status.toUpperCase(),
                  format(new Date(s.updated_at), 'dd MMM yyyy, hh:mm a'),
                ])
              )
            }
            className="px-3 py-2 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportPrintPdf(
                'Reviewer Student Submissions',
                `Team-wise Submissions (${filtered.length})`,
                ['Team Code', 'Team Name', 'Stage', 'File Name', 'Status'],
                filtered.map((s) => [
                  s.team?.team_code || '',
                  s.team?.team_name || '',
                  `Stage ${s.stage}`,
                  s.file_name,
                  s.status.toUpperCase(),
                ])
              )
            }
            className="px-3 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No Submissions" description="No PDF submissions found for the selected filters." />
      ) : (
        <div className="flex flex-col gap-6">
          {(() => {
            const verifiedList = filtered.filter((s) => s.status === 'approved');
            const pendingList = filtered.filter((s) => s.status !== 'approved');
            const renderSubCard = (s: ReviewSubmission) => (
              <div key={s.id} className="bg-[#FCFAFD] border border-[#E5E0EB] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                      {s.team?.team_code || 'Team'}
                    </span>
                    <span className="text-label-md font-semibold text-[#3B0764]">Stage {s.stage}</span>
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-label-lg text-[#3B0764] mt-1">{s.file_name}</p>
                  <p className="text-label-sm text-[#6B6370]">
                    {s.team?.team_name || 'Team'} &bull; v{s.version}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const url = await getSignedFileUrl('review-submissions', s.file_path);
                        setPreviewUrl(url);
                        setPreviewOpen(true);
                      } catch (e) {
                        toast.error('Preview Failed', e instanceof Error ? e.message : 'Unable to preview');
                      }
                    }}
                    className="px-3 py-1.5 rounded-full border border-[#D9D2E3] bg-white text-label-md text-[#681B91] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-4 h-4" /> Preview
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const url = await getSignedFileUrl('review-submissions', s.file_path);
                      window.open(url, '_blank');
                    }}
                    className="px-3 py-1.5 rounded-full bg-[#681B91] text-white text-label-md font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" /> Download
                  </button>
                </div>
              </div>
            );
            return (
              <>
                <div className="bg-white border border-[#86EFAC] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#DCFCE7]">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                        Verified by Coordinator
                      </span>
                      <h2 className="font-headline text-title-sm text-[#3B0764]">Coordinator-Verified Submissions</h2>
                    </div>
                    <span className="text-label-sm font-bold text-[#15803D]">{verifiedList.length}</span>
                  </div>
                  {verifiedList.length === 0 ? (
                    <p className="text-body-sm text-[#6B6370]">No Coordinator-verified uploads yet.</p>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {verifiedList.sort((a, b) => a.stage - b.stage).map(renderSubCard)}
                    </div>
                  )}
                </div>

                {pendingList.length > 0 && (
                  <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#F0EBF4]">
                      <h2 className="font-headline text-title-sm text-[#3B0764]">Awaiting Coordinator Verification / Revisions</h2>
                      <span className="text-label-sm font-bold text-[#6B6370]">{pendingList.length}</span>
                    </div>
                    <div className="flex flex-col gap-2.5">
                      {pendingList.sort((a, b) => a.stage - b.stage).map(renderSubCard)}
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Review Submission PDF" url={previewUrl} />
    </div>
  );
}

export function ReviewerMarksEntryPage() {
  const [searchParams] = useSearchParams();
  const initialTeamId = searchParams.get('teamId') || undefined;
  const stageParam = searchParams.get('stage');
  const initialStage =
    stageParam !== null && ['0', '1', '2', '3'].includes(stageParam)
      ? (Number(stageParam) as 0 | 1 | 2 | 3)
      : undefined;
  const { teams, evaluatorRole, teamRoleMap, loading } = useReviewerTeamsAndRole();
  if (loading) return <LoadingState />;
  return (
    <MarksEntryPanel
      teams={teams}
      evaluatorRole={evaluatorRole}
      teamRoleMap={teamRoleMap}
      initialTeamId={initialTeamId}
      initialStage={initialStage}
      title="Marks Entry"
      subtitle="0th Review: Novelty, Abstract, SDG (Max 25). 1st, 2nd & 3rd Reviews: 5 Criteria × 10 marks (Max 50)."
    />
  );
}

export function ReviewerRemarksPage() {
  const { user, reviewer } = useAuth();
  const toast = useToast();
  const [teams, setTeams] = useState<Team[]>([]);
  const [remarks, setRemarks] = useState<ReviewRemark[]>([]);
  const [teamId, setTeamId] = useState('');
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [criterionKey, setCriterionKey] = useState('general');
  const [remark, setRemark] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    const [tRes, rRes] = await Promise.all([
      supabase.from('reviewer_allocations').select('team:teams(*)').eq('reviewer_id', user.id),
      supabase.from('review_remarks').select('*').eq('author_id', user.id).order('created_at', { ascending: false }),
    ]);
    const list = ((tRes.data || []) as unknown as Array<{ team: Team | null }>)
      .map((r) => r.team)
      .filter((t): t is Team => Boolean(t && t.is_finalized));
    const tList = Array.from(new Map(list.map((t) => [t.id, t])).values());
    setTeams(tList);
    if (!teamId && tList.length > 0) setTeamId(tList[0].id);
    setRemarks((rRes.data || []) as ReviewRemark[]);
    setLoading(false);
  }, [user, teamId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !teamId || !remark.trim()) return;
    const authorRole = reviewer?.reviewer_type === 'internal' ? 'internal_reviewer' : 'external_reviewer';
    const { error } = await supabase.from('review_remarks').insert({
      team_id: teamId,
      stage,
      author_id: user.id,
      author_role: authorRole,
      criterion_key: criterionKey,
      remark: remark.trim(),
    });
    if (error) toast.error('Failed to Save Remark', error.message);
    else {
      toast.success('Remark Saved');
      setRemark('');
      load();
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Reviewer Remarks</h1>
        <p className="text-body-md text-light-on-surface-variant">Add criterion-wise feedback and review previous remarks.</p>
      </div>

      <form onSubmit={handleAdd} className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.team_code}</option>
            ))}
          </select>
          <select value={stage} onChange={(e) => setStage(Number(e.target.value) as 0 | 1 | 2 | 3)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
            <option value={0}>0th Review</option>
            <option value={1}>1st Review</option>
            <option value={2}>2nd Review</option>
            <option value={3}>3rd Review</option>
          </select>
          <select value={criterionKey} onChange={(e) => setCriterionKey(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
            <option value="general">General Feedback</option>
            <option value="novelty">Novelty</option>
            <option value="abstract">Abstract</option>
            <option value="sdg">SDG Alignment</option>
            <option value="feasibility">Feasibility</option>
            <option value="methodology">Proposed Methodology</option>
            <option value="literature_survey">Literature Survey</option>
          </select>
        </div>
        <textarea rows={3} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="Enter criterion-wise remark..." className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
        <button type="submit" className="self-end px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md inline-flex items-center gap-1.5">
          <MessageSquarePlus className="w-4 h-4" /> Save Remark
        </button>
      </form>

      <div className="flex flex-col gap-3">
        {remarks.map((r) => (
          <div key={r.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-mono-sm text-light-primary">Stage {r.stage} &bull; {r.criterion_key || 'general'}</span>
              <span className="text-label-sm text-light-outline">{format(new Date(r.created_at), 'dd MMM yyyy')}</span>
            </div>
            <p className="text-body-md text-light-on-surface mt-2">{r.remark}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

import React, { useEffect, useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { Eye, Download, MessageSquarePlus } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getSignedFileUrl } from '@/services/storageService';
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

export function ReviewerTeamEvaluationPage() {
  const { teamId } = useParams();
  const { teams, evaluatorRole, loading } = useReviewerTeamsAndRole();
  const toast = useToast();

  const [selectedId, setSelectedId] = useState(teamId || '');
  const [projectAlloc, setProjectAlloc] = useState<ProjectAllocation | null>(null);
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId && teams.length > 0) setSelectedId(teams[0].id);
  }, [teams, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    Promise.all([
      supabase.from('project_allocations').select('*, project:projects(*)').eq('team_id', selectedId).maybeSingle(),
      supabase.from('review_submissions').select('*').eq('team_id', selectedId).order('stage'),
    ]).then(([pRes, sRes]) => {
      setProjectAlloc((pRes.data as ProjectAllocation) || null);
      setSubmissions((sRes.data || []) as ReviewSubmission[]);
    });
  }, [selectedId]);

  if (loading) return <LoadingState />;
  const selectedTeam = teams.find((t) => t.id === selectedId);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Team Evaluation</h1>
          <p className="text-body-md text-light-on-surface-variant">Inspect project details, preview submitted PDFs, and enter evaluation marks.</p>
        </div>
        <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
          {teams.map((t) => (
            <option key={t.id} value={t.id}>{t.team_code} — {t.team_name}</option>
          ))}
        </select>
      </div>

      {selectedTeam && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 flex flex-col gap-5">
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card">
              <span className="font-mono text-mono-sm text-light-primary">{selectedTeam.team_code}</span>
              <h2 className="font-headline text-title-md text-light-on-surface mt-1">{selectedTeam.team_name}</h2>
              {projectAlloc?.project ? (
                <div className="mt-3 pt-3 border-t border-light-outline-variant">
                  <p className="text-label-lg text-light-on-surface">{projectAlloc.project.title}</p>
                  <p className="text-body-md text-light-on-surface-variant mt-1">{projectAlloc.project.description}</p>
                </div>
              ) : (
                <p className="text-body-md text-light-outline mt-2">No project allotted.</p>
              )}
            </div>

            <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-2.5">
              <h3 className="font-headline text-title-md text-light-on-surface">Submitted PDFs</h3>
              {submissions.length === 0 ? (
                <p className="text-body-md text-light-on-surface-variant">No PDFs uploaded yet.</p>
              ) : (
                submissions.map((s) => (
                  <div key={s.id} className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-label-md text-light-on-surface truncate">Stage {s.stage}: {s.file_name}</p>
                      <StatusBadge status={s.status} />
                    </div>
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
                      className="px-3 py-1.5 rounded border border-light-outline-variant text-label-md text-light-primary hover:bg-light-surface"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-7">
            <MarksEntryPanel
              teams={[selectedTeam]}
              evaluatorRole={evaluatorRole}
              title="Evaluation Marks & Remarks"
              subtitle={`Evaluating as ${evaluatorRole.replace('_', ' ')}`}
            />
          </div>
        </div>
      )}

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Submission PDF" url={previewUrl} />
    </div>
  );
}

export function ReviewerSubmissionsPage() {
  const toast = useToast();
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [stageFilter, setStageFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from('review_submissions')
      .select('*, team:teams(*)')
      .order('updated_at', { ascending: false })
      .then(({ data }) => {
        setSubmissions(
          ((data || []) as ReviewSubmission[]).filter(
            (s) => s.review_type === 'internal_reviewer' || s.review_type === 'external_reviewer' || s.review_type === 'general'
          )
        );
        setLoading(false);
      });
  }, []);

  if (loading) return <LoadingState />;
  const filtered = stageFilter === 'all' ? submissions : submissions.filter((s) => String(s.stage) === stageFilter);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Student Submissions</h1>
          <p className="text-body-md text-light-on-surface-variant">Preview and download review PDFs from your allotted teams.</p>
        </div>
        <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md self-start">
          <option value="all">All Stages</option>
          <option value="0">0th Review</option>
          <option value="1">1st Review</option>
          <option value="2">2nd Review</option>
          <option value="3">3rd Review</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No Submissions" description="No PDF submissions found for the selected stage." />
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((s) => (
            <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-mono-sm text-light-primary">{s.team?.team_code}</span>
                  <span className="text-label-md">Stage {s.stage}</span>
                  <StatusBadge status={s.status} />
                </div>
                <p className="text-label-lg text-light-on-surface mt-1">{s.file_name}</p>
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
                  className="px-3 py-2 rounded border border-light-outline-variant text-label-md text-light-primary inline-flex items-center gap-1.5"
                >
                  <Eye className="w-4 h-4" /> Preview
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const url = await getSignedFileUrl('review-submissions', s.file_path);
                    window.open(url, '_blank');
                  }}
                  className="px-3 py-2 rounded bg-light-primary text-light-on-primary text-label-md inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" /> Download
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Review Submission PDF" url={previewUrl} />
    </div>
  );
}

export function ReviewerMarksEntryPage() {
  const { teams, evaluatorRole, teamRoleMap, loading } = useReviewerTeamsAndRole();
  if (loading) return <LoadingState />;
  return (
    <MarksEntryPanel
      teams={teams}
      evaluatorRole={evaluatorRole}
      teamRoleMap={teamRoleMap}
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

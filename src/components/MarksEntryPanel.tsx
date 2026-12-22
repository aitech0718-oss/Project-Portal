import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Save, Lock, CheckCircle2, Award, Eye, Edit3, FileText, Globe2, AlertTriangle, Search, ArrowRight } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { fetchTeamCoordinatorMap, matchesTeamCoordinatorSchedule } from '@/lib/schedules';
import { getSignedFileUrl } from '@/services/storageService';
import { REVIEW_CRITERIA_MAP } from '@/lib/validation';
import { ConfirmDialog, Modal, PdfPreviewModal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingState } from '@/components/ui/EmptyState';
import type { EvaluatorRole, ReviewMarks, ReviewSchedule, ReviewSubmission, SdgSubmission, Team } from '@/types/database';

interface MarksEntryPanelProps {
  teams: Team[];
  evaluatorRole: EvaluatorRole;
  teamRoleMap?: Record<string, EvaluatorRole>;
  initialTeamId?: string;
  initialStage?: 0 | 1 | 2 | 3;
  title: string;
  subtitle: string;
}

export function MarksEntryPanel({ teams, evaluatorRole, teamRoleMap, initialTeamId, initialStage, title, subtitle }: MarksEntryPanelProps) {
  const { user } = useAuth();
  const toast = useToast();

  const [selectedTeamId, setSelectedTeamId] = useState<string>(initialTeamId || teams[0]?.id || '');
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [schedulesLoaded, setSchedulesLoaded] = useState(false);
  const [loadingExisting, setLoadingExisting] = useState(true);
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(initialStage ?? 0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [remark, setRemark] = useState('');
  const [existingMark, setExistingMark] = useState<ReviewMarks | null>(null);
  const [stageSubmission, setStageSubmission] = useState<ReviewSubmission | null>(null);
  const [sdgSubmission, setSdgSubmission] = useState<SdgSubmission | null>(null);
  const [isPublished, setIsPublished] = useState(false);
  const [viewedDocIds, setViewedDocIds] = useState<Record<string, boolean>>({});
  const [docPreviewOpen, setDocPreviewOpen] = useState(false);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [docPreviewTitle, setDocPreviewTitle] = useState('Review Document');
  const [editMode, setEditMode] = useState(false);
  const [viewPopupOpen, setViewPopupOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [teamCoordMap, setTeamCoordMap] = useState<Record<string, string>>({});
  const [panelTab, setPanelTab] = useState<'entry' | 'history'>('entry');
  const [historyMarks, setHistoryMarks] = useState<ReviewMarks[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStageFilter, setHistoryStageFilter] = useState<string>('all');

  const loadHistory = useCallback(async () => {
    const tIds = teams.map((t) => t.id);
    if (!user || tIds.length === 0) {
      setHistoryMarks([]);
      return;
    }
    const roleFilter = Array.from(new Set([evaluatorRole, ...Object.values(teamRoleMap || {})]));
    const { data } = await supabase
      .from('review_marks')
      .select('*, team:teams(*)')
      .in('team_id', tIds)
      .in('evaluator_role', roleFilter)
      .order('updated_at', { ascending: false });
    setHistoryMarks((data || []) as ReviewMarks[]);
  }, [teams, user, evaluatorRole, teamRoleMap]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useRealtimeRefresh(['review_marks', 'teams'], loadHistory);

  useEffect(() => {
    if (initialTeamId && teams.some((t) => t.id === initialTeamId)) {
      setSelectedTeamId(initialTeamId);
    } else if (!selectedTeamId && teams.length > 0) {
      setSelectedTeamId(teams[0].id);
    }
  }, [teams, selectedTeamId, initialTeamId]);

  const loadSchedulesAndCoords = useCallback(async () => {
    const tIds = teams.map((t) => t.id);
    const [{ data }, tcMap] = await Promise.all([
      supabase.from('review_schedules').select('*').order('stage'),
      tIds.length > 0 ? fetchTeamCoordinatorMap(tIds) : Promise.resolve({} as Record<string, string>),
    ]);
    setSchedules((data || []) as ReviewSchedule[]);
    setTeamCoordMap(tcMap);
    setSchedulesLoaded(true);
  }, [teams]);

  useEffect(() => {
    loadSchedulesAndCoords();
  }, [loadSchedulesAndCoords]);

  useRealtimeRefresh(['review_schedules', 'teams', 'coordinator_allocations'], loadSchedulesAndCoords);

  const effectiveRole: EvaluatorRole = (selectedTeamId && teamRoleMap?.[selectedTeamId]) || evaluatorRole;
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const allowedTrack = useMemo(
    () =>
      effectiveRole === 'supervisor'
        ? ['supervisor', 'general']
        : effectiveRole === 'internal_reviewer'
          ? ['internal_reviewer', 'general']
          : ['external_reviewer', 'general'],
    [effectiveRole]
  );

  const activeStages = useMemo(
    () =>
      Array.from(
        new Set(
          schedules
            .filter((s) => {
              if (!s.scheduled_date || s.status === 'cancelled' || s.is_published === false) return false;
              const teamCoordId = selectedTeamId ? teamCoordMap[selectedTeamId] : null;
              if (!matchesTeamCoordinatorSchedule(s, teamCoordId)) return false;
              const isDueOrActive = s.scheduled_date <= todayStr || s.status === 'ongoing' || s.status === 'completed';
              return isDueOrActive;
            })
            .map((s) => s.stage)
        )
      ).sort((a, b) => a - b) as Array<0 | 1 | 2 | 3>,
    [schedules, selectedTeamId, teamCoordMap, todayStr]
  );

  useEffect(() => {
    if (initialStage !== undefined && activeStages.includes(initialStage)) {
      setStage(initialStage);
    } else if (activeStages.length > 0 && !activeStages.includes(stage)) {
      setStage(activeStages[0]);
    }
  }, [activeStages, stage, initialStage]);

  const criteria = REVIEW_CRITERIA_MAP[stage];
  const maxTotal = criteria.reduce((acc, c) => acc + c.max, 0);

  const loadExisting = useCallback(async () => {
    if (!selectedTeamId) {
      setLoadingExisting(false);
      return;
    }
    setLoadingExisting(true);
    const [{ data: markRow }, { data: remRow }, { data: subRows }, { data: sdgRow }] = await Promise.all([
      supabase
        .from('review_marks')
        .select('*')
        .eq('team_id', selectedTeamId)
        .eq('stage', stage)
        .eq('evaluator_role', effectiveRole)
        .maybeSingle(),
      supabase
        .from('review_remarks')
        .select('*')
        .eq('team_id', selectedTeamId)
        .eq('stage', stage)
        .eq('author_role', effectiveRole)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('review_submissions')
        .select('*')
        .eq('team_id', selectedTeamId)
        .eq('stage', stage)
        .order('updated_at', { ascending: false }),
      supabase
        .from('sdg_submissions')
        .select('*')
        .eq('team_id', selectedTeamId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const subList = (subRows || []) as ReviewSubmission[];
    const matchingSub = subList.find((s) => allowedTrack.includes(s.review_type || 'general')) || subList[0] || null;
    setStageSubmission(matchingSub);

    if (matchingSub?.sdg_submission_id) {
      const { data: attachedSdg } = await supabase
        .from('sdg_submissions')
        .select('*')
        .eq('id', matchingSub.sdg_submission_id)
        .maybeSingle();
      setSdgSubmission((attachedSdg as SdgSubmission) || (sdgRow as SdgSubmission) || null);
    } else {
      setSdgSubmission((sdgRow as SdgSubmission) || null);
    }

    if (markRow) {
      const m = markRow as ReviewMarks;
      setExistingMark(m);
      setScores(m.criteria_scores || {});
      setIsPublished(Boolean(m.is_published));
    } else {
      setExistingMark(null);
      setIsPublished(false);
      const init: Record<string, number> = {};
      REVIEW_CRITERIA_MAP[stage].forEach((c) => {
        init[c.key] = 0;
      });
      setScores(init);
    }
    setRemark(remRow?.remark || '');
    setLoadingExisting(false);
  }, [selectedTeamId, stage, effectiveRole, allowedTrack]);

  useEffect(() => {
    setEditMode(false);
    loadExisting();
  }, [loadExisting]);

  useRealtimeRefresh(
    ['review_marks', 'review_remarks', 'review_submissions', 'sdg_submissions', 'review_schedules'],
    loadExisting
  );

  const total = criteria.reduce((sum, c) => sum + (Number(scores[c.key]) || 0), 0);
  const pct = maxTotal > 0 ? Math.round((total / maxTotal) * 100) : 0;
  const isLocked = Boolean(existingMark?.is_finalized);
  const hasReviewPdf = Boolean(stageSubmission);
  const hasSdgUpload = Boolean(sdgSubmission);
  const bothUploadsPresent = hasReviewPdf && hasSdgUpload;
  const isCoordinatorVerified = stageSubmission?.status === 'approved';
  const docViewed = Boolean(stageSubmission && viewedDocIds[stageSubmission.id]);
  const requiresDocView = Boolean(!existingMark?.is_submitted && (!bothUploadsPresent || !isCoordinatorVerified || !docViewed));
  const inputsDisabled = isLocked || !bothUploadsPresent || !isCoordinatorVerified;

  const openSubmittedDoc = async () => {
    if (!stageSubmission) return;
    try {
      const url = await getSignedFileUrl('review-submissions', stageSubmission.file_path);
      setDocPreviewTitle(`Stage ${stage} — ${stageSubmission.file_name}`);
      setDocPreviewUrl(url);
      setDocPreviewOpen(true);
      setViewedDocIds((prev) => ({ ...prev, [stageSubmission.id]: true }));
    } catch (e) {
      toast.error('Preview Failed', e instanceof Error ? e.message : 'Unable to open document.');
    }
  };

  const openSdgDoc = async () => {
    if (!sdgSubmission?.document_path) return;
    try {
      const url = await getSignedFileUrl('sdg-documents', sdgSubmission.document_path);
      setDocPreviewTitle(`SDG ${sdgSubmission.sdg_number} — ${sdgSubmission.document_name || 'Supporting Document'}`);
      setDocPreviewUrl(url);
      setDocPreviewOpen(true);
    } catch (e) {
      toast.error('Preview Failed', e instanceof Error ? e.message : 'Unable to open SDG document.');
    }
  };

  const togglePublish = async () => {
    if (!existingMark) return;
    const nextPub = !existingMark.is_published;
    const { error } = await supabase
      .from('review_marks')
      .update({
        is_published: nextPub,
        published_at: nextPub ? new Date().toISOString() : null,
      })
      .eq('id', existingMark.id);
    if (error) toast.error('Publish Failed', error.message);
    else {
      toast.success(nextPub ? 'Published to Students' : 'Hidden from Students', nextPub ? 'Students can now see this mark on their review card.' : 'Marks hidden from student cards.');
      void logActivity({
        actorId: user?.id,
        actorRole: effectiveRole,
        action: nextPub ? 'marks_published' : 'marks_unpublished',
        entityType: 'review_marks',
        entityId: existingMark.id,
        details: { team_id: selectedTeamId, stage },
      });
      loadExisting();
    }
  };

  const handleScoreChange = (key: string, max: number, raw: string) => {
    const val = raw === '' ? 0 : Number(raw);
    if (Number.isNaN(val)) return;
    const clamped = Math.max(0, Math.min(max, val));
    setScores((prev) => ({ ...prev, [key]: clamped }));
  };

  const validateAll = (): string | null => {
    for (const c of criteria) {
      const val = Number(scores[c.key] ?? 0);
      if (val < 0 || val > c.max) {
        return `${c.label} must be between 0 and ${c.max}.`;
      }
    }
    return null;
  };

  const saveMarks = async (submitFinal: boolean) => {
    if (!user || !selectedTeamId) return;
    if (!bothUploadsPresent) {
      toast.error('Uploads Missing', 'Both Main Review PDF and SDG upload are required before entering marks.');
      return;
    }
    if (!isCoordinatorVerified) {
      toast.error('Verification Required', 'Assigned Coordinator verification is required before saving or submitting marks.');
      return;
    }
    if (!existingMark?.is_submitted && !docViewed) {
      toast.error('View Document First', 'Please preview the verified Main Review PDF before saving marks.');
      return;
    }
    const err = validateAll();
    if (err) {
      toast.error('Invalid Input', err);
      return;
    }
    setSaving(true);
    try {
      const { error: mErr } = await supabase.from('review_marks').upsert(
        {
          team_id: selectedTeamId,
          stage,
          evaluator_id: user.id,
          evaluator_role: effectiveRole,
          criteria_scores: scores,
          total_marks: total,
          max_marks: maxTotal,
          is_submitted: submitFinal || Boolean(existingMark?.is_submitted),
          is_published: isPublished,
          published_at: isPublished ? (existingMark?.published_at || new Date().toISOString()) : null,
        },
        { onConflict: 'team_id,stage,evaluator_role' }
      );
      if (mErr) throw mErr;

      if (remark.trim()) {
        const { error: rErr } = await supabase.from('review_remarks').insert({
          team_id: selectedTeamId,
          stage,
          author_id: user.id,
          author_role: effectiveRole,
          remark: remark.trim(),
        });
        if (rErr) throw rErr;
      }

      toast.success(submitFinal ? 'Marks Submitted' : 'Draft Saved', `Stage ${stage} evaluation saved (${total}/${maxTotal}).`);
      if (isPublished) {
        await supabase.from('notifications').insert({
          title: `Stage ${stage} Marks Published`,
          message: `Your ${effectiveRole.replace('_', ' ')} marks (${total}/${maxTotal}) for Stage ${stage} have been published.`,
          category: 'review',
          target_role: 'student',
          target_team_id: selectedTeamId,
          created_by: user.id,
        });
      }
      window.dispatchEvent(new Event('portal:data-updated'));
      void logActivity({
        actorId: user.id,
        actorRole: effectiveRole,
        action: submitFinal ? 'marks_submitted' : 'marks_updated',
        entityType: 'review_marks',
        entityId: selectedTeamId,
        details: { stage, total_marks: total, max_marks: maxTotal },
      });
      setConfirmOpen(false);
      setEditMode(false);
      loadExisting();
    } catch (e) {
      toast.error('Failed to Save Marks', e instanceof Error ? e.message : 'Unable to save marks.');
    } finally {
      setSaving(false);
    }
  };

  if (!schedulesLoaded || (teams.length > 0 && loadingExisting && !existingMark && !stageSubmission)) {
    return <LoadingState message="Loading marks entry..." />;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">{title}</h1>
          <p className="text-body-md text-[#6B6370]">{subtitle}</p>
        </div>
        <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full self-start">
          <button
            type="button"
            onClick={() => setPanelTab('entry')}
            className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
              panelTab === 'entry' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
            }`}
          >
            Enter Marks
          </button>
          <button
            type="button"
            onClick={() => setPanelTab('history')}
            className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
              panelTab === 'history' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
            }`}
          >
            Evaluation History ({historyMarks.length})
          </button>
        </div>
      </div>

      {panelTab === 'history' ? (
        <div className="flex flex-col gap-4">
          <div className="bg-white border border-[#E5E0EB] rounded-xl p-3.5 shadow-card flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search history by team code or name..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D9D2E3] text-body-md text-[#3B0764] focus:outline-none focus:border-[#681B91]"
              />
            </div>
            <select
              value={historyStageFilter}
              onChange={(e) => setHistoryStageFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-md text-[#3B0764]"
            >
              <option value="all">All Stages</option>
              <option value="0">0th Review</option>
              <option value="1">1st Review</option>
              <option value="2">2nd Review</option>
              <option value="3">3rd Review</option>
            </select>
          </div>
          {(() => {
            const hq = historySearch.trim().toLowerCase();
            const filteredHistory = historyMarks.filter((m) => {
              if (historyStageFilter !== 'all' && String(m.stage) !== historyStageFilter) return false;
              if (hq) {
                const tc = (m.team?.team_code || '').toLowerCase();
                const tn = (m.team?.team_name || '').toLowerCase();
                if (!tc.includes(hq) && !tn.includes(hq)) return false;
              }
              return true;
            });
            if (filteredHistory.length === 0) {
              return (
                <div className="bg-white border border-[#E5E0EB] rounded-xl p-8 text-center text-body-md text-[#6B6370]">
                  No evaluation history records found.
                </div>
              );
            }
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredHistory.map((m) => {
                  const mPct = m.max_marks > 0 ? Math.round((m.total_marks / m.max_marks) * 100) : 0;
                  const mCrit = REVIEW_CRITERIA_MAP[m.stage] || [];
                  return (
                    <div key={m.id} className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                              {m.team?.team_code}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-[#F3EFF6] text-[#3B0764] text-label-sm font-semibold">
                              Stage {m.stage}
                            </span>
                            <StatusBadge status={m.is_finalized ? 'finalized' : m.is_submitted ? 'submitted' : 'pending'} />
                          </div>
                          <span className="font-headline text-title-lg text-[#681B91] tabular-nums">
                            {m.total_marks} <span className="text-body-sm text-[#6B6370] font-normal">/ {m.max_marks}</span>
                          </span>
                        </div>
                        <p className="text-label-lg font-semibold text-[#3B0764] mt-2">{m.team?.team_name}</p>
                        <p className="text-body-sm text-[#6B6370]">
                          Updated {format(new Date(m.updated_at), 'dd MMM yyyy, hh:mm a')}
                        </p>
                        <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#F3EFF6] overflow-hidden">
                          <div className="h-full rounded-full bg-[#681B91]" style={{ width: `${mPct}%` }} />
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-3">
                          {mCrit.map((c) => (
                            <span key={c.key} className="px-2 py-0.5 rounded-md bg-[#FAF5FF] border border-[#E9D5FF] text-[11px] font-medium text-[#5B1682]">
                              {c.label}: <strong className="font-mono">{m.criteria_scores?.[c.key] ?? 0}/{c.max}</strong>
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="pt-3 border-t border-[#F0ECF5] flex items-center justify-between gap-2">
                        <span className={`text-label-sm font-semibold ${m.is_published ? 'text-[#15803D]' : 'text-[#6B6370]'}`}>
                          {m.is_published ? 'Published to Students' : 'Hidden from Students'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTeamId(m.team_id);
                            setStage(m.stage);
                            setPanelTab('entry');
                          }}
                          className="px-3 py-1.5 rounded-full border border-[#D9D2E3] text-label-sm font-bold text-[#681B91] hover:bg-[#FAF5FF] inline-flex items-center gap-1"
                        >
                          Open Team <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      ) : teams.length === 0 ? (
        <div className="bg-light-surface border border-light-outline-variant rounded-xl p-8 text-center text-body-md text-light-on-surface-variant">
          No teams are currently assigned to you for this evaluation role.
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Team Card Picker (no dropdown) */}
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
            <span className="text-label-md text-light-on-surface-variant uppercase">1. Select Team</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {teams.map((t) => {
                const active = t.id === selectedTeamId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTeamId(t.id)}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-light-primary bg-light-primary-container/50 ring-2 ring-light-primary/15'
                        : 'border-light-outline-variant bg-light-surface hover:border-light-primary/50'
                    }`}
                  >
                    <span className="font-mono text-label-sm text-light-primary font-bold block">{t.team_code}</span>
                    <span className="text-label-lg text-light-on-surface block truncate">{t.team_name}</span>
                    <span className="text-label-sm text-light-on-surface-variant">{t.department}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Stage Pill Selector — only stages at scheduled review time */}
          {schedulesLoaded && activeStages.length === 0 ? (
            <div className="bg-white border border-[#E5E0EB] rounded-xl p-6 shadow-card flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FEF9C3] text-[#A16207] flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-headline text-title-md text-[#3B0764]">Marks Entry Opens at Scheduled Review Time</h2>
                <p className="text-body-md text-[#6B6370] mt-1">
                  Future or unscheduled reviews (Review 1, 2, 3) are hidden until their scheduled review date arrives. Schedule a review or wait until the scheduled date to enter marks.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    [0, '0th Review • Max 25'],
                    [1, '1st Review • Max 50'],
                    [2, '2nd Review • Max 50'],
                    [3, '3rd Review • Max 50'],
                  ] as const
                )
                  .filter(([st]) => activeStages.includes(st))
                  .map(([st, label]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStage(st)}
                      className={`px-4 py-2 rounded-full text-label-md transition-colors ${
                        stage === st
                          ? 'bg-light-primary text-light-on-primary shadow-sm'
                          : 'bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
              </div>

              {/* Minimized Summary vs Full Scoring Workspace */}
              {existingMark?.is_submitted && !editMode ? (
                <div className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                          Marks Assigned
                        </span>
                        <span className="font-mono text-mono-sm font-bold text-[#3B0764]">
                          {existingMark.total_marks} / {existingMark.max_marks}
                        </span>
                        {existingMark.is_published ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">
                            Published to Team
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#F3EFF6] text-[#6B6370] text-label-sm font-semibold">
                            Hidden from Team
                          </span>
                        )}
                        {isLocked && <StatusBadge status="finalized" label="Finalized" />}
                      </div>
                      <p className="text-body-md text-[#6B6370] mt-1">
                        Stage {stage} evaluation saved
                        {existingMark.updated_at ? ` on ${format(new Date(existingMark.updated_at), 'dd MMM yyyy, hh:mm a')}` : ''}.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={togglePublish}
                      className={`px-3.5 py-2 rounded-full text-label-sm font-bold border transition-colors ${
                        existingMark.is_published
                          ? 'bg-white border-[#D9D2E3] text-[#6B6370] hover:bg-[#F3EFF6]'
                          : 'bg-[#681B91] text-white border-[#681B91] hover:bg-[#521373]'
                      }`}
                    >
                      {existingMark.is_published ? 'Unpublish' : 'Publish to Students'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewPopupOpen(true)}
                      className="px-4 py-2 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-md font-bold hover:bg-light-primary hover:text-white transition-colors inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-4 h-4" />
                      View
                    </button>
                    {!isLocked && (
                      <button
                        type="button"
                        onClick={() => setEditMode(true)}
                        className="px-4 py-2 rounded-full border border-light-primary text-light-primary text-label-md font-bold hover:bg-light-primary hover:text-white transition-colors inline-flex items-center gap-1.5"
                      >
                        <Edit3 className="w-4 h-4" />
                        Edit
                      </button>
                    )}
                  </div>
                </div>
              ) : (
              <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-5">
            {isLocked && (
              <div className="rounded-md bg-light-primary-container border border-light-primary/30 p-3.5 text-light-on-primary-container flex items-center gap-2 text-body-md">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Marks for this stage have been finalized by the Coordinator and are locked for editing.</span>
              </div>
            )}

            {/* Required Uploads Gate: Both Review PDF & SDG Upload */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${hasReviewPdf ? 'border-[#BBF7D0] bg-[#F0FDF4]' : 'border-[#FECACA] bg-[#FEF2F2]'}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${hasReviewPdf ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEE2E2] text-[#B91C1C]'}`}>
                    {hasReviewPdf ? <FileText className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-label-md text-[#3B0764] truncate">
                      {stageSubmission ? stageSubmission.file_name : `Missing Review PDF (Stage ${stage})`}
                    </p>
                    <p className="text-label-sm text-[#6B6370]">
                      {stageSubmission
                        ? docViewed || existingMark?.is_submitted
                          ? 'Review PDF viewed'
                          : 'Click View PDF before entering marks'
                        : 'Student has not uploaded Review PDF'}
                    </p>
                  </div>
                </div>
                {stageSubmission && (
                  <button
                    type="button"
                    onClick={openSubmittedDoc}
                    className="px-3.5 py-1.5 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1 shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {docViewed ? 'Viewed' : 'View PDF'}
                  </button>
                )}
              </div>

              <div className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${hasSdgUpload ? 'border-[#BBF7D0] bg-[#F0FDF4]' : 'border-[#FECACA] bg-[#FEF2F2]'}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${hasSdgUpload ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEE2E2] text-[#B91C1C]'}`}>
                    {hasSdgUpload ? <Globe2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-label-md text-[#3B0764] truncate">
                      {sdgSubmission ? `SDG ${sdgSubmission.sdg_number} — ${sdgSubmission.sdg_title}` : 'Missing SDG Upload'}
                    </p>
                    <p className="text-label-sm text-[#6B6370]">
                      {sdgSubmission
                        ? sdgSubmission.document_name || 'SDG alignment submitted'
                        : 'Student has not submitted SDG upload'}
                    </p>
                  </div>
                </div>
                {sdgSubmission?.document_path && (
                  <button
                    type="button"
                    onClick={openSdgDoc}
                    className="px-3.5 py-1.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold hover:bg-[#681B91] hover:text-white inline-flex items-center gap-1 shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View SDG
                  </button>
                )}
              </div>
            </div>

            {!bothUploadsPresent && !existingMark?.is_submitted && (
              <div className="p-3.5 rounded-xl bg-[#FEF9C3] border border-[#FDE047] text-[#854D0E] text-label-md flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Marks entry is blocked until both uploads are completed:{' '}
                  <strong>
                    {!hasReviewPdf && !hasSdgUpload
                      ? 'Missing Review PDF & SDG Upload'
                      : !hasReviewPdf
                        ? `Missing Review PDF (Stage ${stage})`
                        : 'Missing SDG Upload'}
                  </strong>
                  .
                </span>
              </div>
            )}

            {bothUploadsPresent && !isCoordinatorVerified && !existingMark?.is_submitted && (
              <div className="p-3.5 rounded-xl bg-[#FEF3C7] border border-[#FCD34D] text-[#B45309] text-label-md flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  Awaiting Assigned Coordinator Verification — Main Review PDF (status: <strong>{stageSubmission?.status?.replace('_', ' ')}</strong>) must be verified by the team&apos;s assigned Coordinator before evaluation.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {criteria.map((c) => {
                const val = Number(scores[c.key] ?? 0);
                const cPct = Math.round((val / c.max) * 100);
                return (
                  <div
                    key={c.key}
                    className={`p-4 rounded-xl border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-3 ${inputsDisabled ? 'opacity-65' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-label-lg text-light-on-surface">{c.label}</p>
                        <p className="text-label-sm text-light-on-surface-variant">Max: {c.max} marks</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={c.max}
                          step="0.5"
                          disabled={inputsDisabled}
                          value={val}
                          onChange={(e) => handleScoreChange(c.key, c.max, e.target.value)}
                          className="w-20 px-2.5 py-1.5 rounded-md border border-light-outline-variant bg-light-surface font-mono text-mono-sm text-right disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                        <span className="font-mono text-label-sm text-light-on-surface-variant">/ {c.max}</span>
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-light-surface-container overflow-hidden">
                      <div className="h-full bg-light-primary rounded-full transition-all" style={{ width: `${cPct}%` }} />
                    </div>

                    {!inputsDisabled && (
                      <div className="flex flex-wrap gap-1.5">
                        {[0, Math.round(c.max * 0.5), Math.round(c.max * 0.8), c.max].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handleScoreChange(c.key, c.max, String(preset))}
                            className={`px-2.5 py-0.5 rounded-full text-label-sm border transition-colors ${
                              val === preset
                                ? 'bg-light-primary text-light-on-primary border-light-primary'
                                : 'bg-light-surface border-light-outline-variant text-light-on-surface-variant hover:border-light-primary'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Total Summary Bar */}
            <div className="p-4 rounded-xl bg-gradient-to-r from-[#681B91] to-[#4B106E] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-label-lg text-white">Calculated Total</span>
                    {existingMark?.is_submitted && <StatusBadge status={existingMark.is_finalized ? 'finalized' : 'submitted'} />}
                  </div>
                  <p className="text-label-sm text-white/80">{pct}% of stage maximum</p>
                </div>
              </div>
              <span className="font-display text-headline-lg text-white tabular-nums">
                {total} / {maxTotal}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-light-on-surface">Evaluation Remarks</label>
              <textarea
                rows={3}
                disabled={inputsDisabled}
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Provide constructive feedback on methodology, novelty, or presentation..."
                className="px-3.5 py-2 rounded-md border border-light-outline-variant text-body-md disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            {!inputsDisabled && (
              <label className="inline-flex items-center gap-2.5 text-body-md text-[#3B0764] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#681B91]"
                />
                <span>Publish marks to student/team (visible on student review cards)</span>
              </label>
            )}

            {!isLocked && (
              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={saving || requiresDocView}
                  onClick={() => saveMarks(false)}
                  className="px-4 py-2.5 rounded-full border border-light-outline-variant text-label-md text-light-on-surface hover:bg-light-surface-container inline-flex items-center gap-2 disabled:opacity-45"
                >
                  <Save className="w-4 h-4" />
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={saving || requiresDocView}
                  onClick={() => {
                    const err = validateAll();
                    if (err) toast.error('Invalid Input', err);
                    else setConfirmOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] inline-flex items-center gap-2 disabled:opacity-45"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Submit Marks
                </button>
              </div>
            )}
          </div>
              )}
            </>
          )}
        </div>
      )}

      {/* View Assigned Marks Popup */}
      <Modal
        open={viewPopupOpen}
        onClose={() => setViewPopupOpen(false)}
        title={`Stage ${stage} Marks — ${teams.find((t) => t.id === selectedTeamId)?.team_code || ''}`}
        subtitle={`Evaluated as ${effectiveRole.replace('_', ' ')}`}
        size="md"
        footer={
          <div className="flex items-center gap-2">
            {!isLocked && (
              <button
                type="button"
                onClick={() => {
                  setViewPopupOpen(false);
                  setEditMode(true);
                }}
                className="px-4 py-2 rounded-full border border-light-primary text-light-primary text-label-md font-bold hover:bg-light-primary hover:text-white inline-flex items-center gap-1.5"
              >
                <Edit3 className="w-4 h-4" />
                Edit Marks
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewPopupOpen(false)}
              className="px-4 py-2 rounded-full bg-light-primary text-white text-label-md font-bold hover:bg-[#521373]"
            >
              Close
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="p-4 rounded-xl bg-[#F9F6FB] border border-[#E5E0EB] flex items-center justify-between">
            <span className="text-label-lg text-[#3B0764]">Total Score</span>
            <span className="font-headline text-headline-md text-[#681B91]">
              {total} / {maxTotal} <span className="text-body-md text-[#6B6370]">({pct}%)</span>
            </span>
          </div>
          <div className="flex flex-col gap-2">
            {criteria.map((c) => (
              <div key={c.key} className="p-3 rounded-xl border border-[#E5E0EB] bg-white flex items-center justify-between">
                <span className="text-body-md text-[#3B0764] font-medium">{c.label}</span>
                <span className="font-mono text-mono-sm font-bold text-[#5B1682]">
                  {scores[c.key] ?? 0} / {c.max}
                </span>
              </div>
            ))}
          </div>
          {remark.trim() && (
            <div className="p-3.5 rounded-xl bg-[#F9F6FB] border border-[#E5E0EB]">
              <p className="text-label-sm text-[#6B6370]">Remarks</p>
              <p className="text-body-md text-[#3B0764] mt-1">{remark}</p>
            </div>
          )}
        </div>
      </Modal>

      <PdfPreviewModal
        open={docPreviewOpen}
        onClose={() => setDocPreviewOpen(false)}
        title={docPreviewTitle}
        url={docPreviewUrl}
        mimeType="application/pdf"
      />

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => saveMarks(true)}
        loading={saving}
        title="Confirm Marks Submission"
        message={`Submit ${total}/${maxTotal} marks for Stage ${stage} as ${effectiveRole.replace('_', ' ')}?`}
        confirmLabel="Submit Marks"
      />
    </div>
  );
}

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Save, Lock, CheckCircle2, Award, Eye, Edit3, Search, ArrowRight, Copy, Plus, Trash2, FileUp } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { fetchTeamCoordinatorMap, matchesTeamCoordinatorSchedule } from '@/lib/schedules';
import { REVIEW_CRITERIA_MAP } from '@/lib/validation';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingState } from '@/components/ui/EmptyState';
import type { EvaluatorRole, ReviewMarks, ReviewSchedule, ReviewUploadRequirement, Team, TeamMemberWithStudent, TemplateItem } from '@/types/database';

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
  const [memberScores, setMemberScores] = useState<Record<string, Record<string, number>>>({});
  const [remark, setRemark] = useState('');
  const [teamMembers, setTeamMembers] = useState<TeamMemberWithStudent[]>([]);
  const [memberMarksMap, setMemberMarksMap] = useState<Record<string, ReviewMarks>>({});
  const [existingMark, setExistingMark] = useState<ReviewMarks | null>(null);
  const [isPublished, setIsPublished] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [viewPopupOpen, setViewPopupOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [teamCoordMap, setTeamCoordMap] = useState<Record<string, string>>({});
  const [panelTab, setPanelTab] = useState<'entry' | 'history'>('entry');
  const [historyMarks, setHistoryMarks] = useState<ReviewMarks[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStageFilter, setHistoryStageFilter] = useState<string>('all');
  const UPLOAD_DOC_OPTIONS = [
    'Review PDF',
    'Review PPT',
    'Abstract & SDG Document',
    'Literature Survey',
    'Review Report',
    'Implementation & Prototype Report',
    'Journal / Conference Paper',
    'Final Project Report',
    'Plagiarism Report',
    'Source Code & Documentation',
  ];
  const [uploadReqs, setUploadReqs] = useState<ReviewUploadRequirement[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [newReqTitle, setNewReqTitle] = useState(UPLOAD_DOC_OPTIONS[0]);
  const [newReqTemplateId, setNewReqTemplateId] = useState('');
  const [addingReq, setAddingReq] = useState(false);
  const [teamSearch, setTeamSearch] = useState('');
  const [showAllTeams, setShowAllTeams] = useState(false);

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
    const [{ data: memRows }, { data: markRows }, { data: remRow }, { data: reqRows }, { data: tmplRows }] = await Promise.all([
      supabase
        .from('team_members')
        .select('*, student:students(*, profile:profiles(*))')
        .eq('team_id', selectedTeamId),
      supabase
        .from('review_marks')
        .select('*')
        .eq('team_id', selectedTeamId)
        .eq('stage', stage)
        .eq('evaluator_role', effectiveRole),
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
        .from('review_upload_requirements')
        .select('*, template:templates(*)')
        .eq('stage', stage)
        .order('created_at'),
      supabase.from('templates').select('*').order('title'),
    ]);
    setUploadReqs((reqRows || []) as ReviewUploadRequirement[]);
    setTemplates((tmplRows || []) as TemplateItem[]);

    const mems = ((memRows || []) as TeamMemberWithStudent[]).sort((a, b) =>
      (a.student?.register_number || '').localeCompare(b.student?.register_number || '')
    );
    setTeamMembers(mems);

    const rows = (markRows || []) as ReviewMarks[];
    const mMap: Record<string, ReviewMarks> = {};
    const legacyRow = rows.find((r) => !r.student_id) || null;
    const nextScoresMap: Record<string, Record<string, number>> = {};
    mems.forEach((m) => {
      const exact = rows.find((r) => r.student_id === m.student_id);
      const row = exact || legacyRow;
      if (row) {
        mMap[m.student_id] = row;
        nextScoresMap[m.student_id] = { ...(row.criteria_scores || {}) };
      } else {
        const init: Record<string, number> = {};
        REVIEW_CRITERIA_MAP[stage].forEach((c) => {
          init[c.key] = 0;
        });
        nextScoresMap[m.student_id] = init;
      }
    });
    setMemberMarksMap(mMap);
    setMemberScores(nextScoresMap);

    const anyMark = mems.map((m) => mMap[m.student_id]).find(Boolean) || legacyRow || null;
    setExistingMark(anyMark);
    setIsPublished(mems.length > 0 ? mems.every((m) => Boolean(mMap[m.student_id]?.is_published)) : Boolean(anyMark?.is_published));
    setRemark(remRow?.remark || '');
    setLoadingExisting(false);
  }, [selectedTeamId, stage, effectiveRole]);

  useEffect(() => {
    setEditMode(false);
    loadExisting();
  }, [loadExisting]);

  useRealtimeRefresh(['review_marks', 'review_remarks', 'team_members', 'review_schedules'], loadExisting);

  const memberTotal = (studentId: string) =>
    criteria.reduce((sum, c) => sum + (Number(memberScores[studentId]?.[c.key]) || 0), 0);

  const allMembersSaved =
    teamMembers.length > 0 && teamMembers.every((m) => Boolean(memberMarksMap[m.student_id]?.is_submitted));
  const isLocked =
    Object.values(memberMarksMap).some((m) => m.is_finalized) || Boolean(existingMark?.is_finalized);
  const requiresDocView = false;
  const inputsDisabled = isLocked;

  const togglePublish = async () => {
    const ids = Object.values(memberMarksMap).map((m) => m.id).filter(Boolean);
    if (ids.length === 0 && !existingMark) return;
    const nextPub = !isPublished;
    const { error } = await supabase
      .from('review_marks')
      .update({
        is_published: nextPub,
        published_at: nextPub ? new Date().toISOString() : null,
      })
      .eq('team_id', selectedTeamId)
      .eq('stage', stage)
      .eq('evaluator_role', effectiveRole);
    if (error) toast.error('Publish Failed', error.message);
    else {
      toast.success(
        nextPub ? 'Published to Students' : 'Hidden from Students',
        nextPub ? 'Students can now see their marks on their review card.' : 'Marks hidden from student cards.'
      );
      void logActivity({
        actorId: user?.id,
        actorRole: effectiveRole,
        action: nextPub ? 'marks_published' : 'marks_unpublished',
        entityType: 'review_marks',
        entityId: selectedTeamId,
        details: { team_code: teams.find((t) => t.id === selectedTeamId)?.team_code, stage },
      });
      loadExisting();
    }
  };

  const handleScoreChange = (studentId: string, key: string, max: number, raw: string) => {
    const val = raw === '' ? 0 : Number(raw);
    if (Number.isNaN(val)) return;
    const clamped = Math.max(0, Math.min(max, val));
    setMemberScores((prev) => ({
      ...prev,
      [studentId]: { ...(prev[studentId] || {}), [key]: clamped },
    }));
  };

  const copyScoresToAll = (sourceStudentId: string) => {
    const src = memberScores[sourceStudentId] || {};
    setMemberScores((prev) => {
      const next = { ...prev };
      teamMembers.forEach((m) => {
        next[m.student_id] = { ...src };
      });
      return next;
    });
    toast.success('Copied to All Members', 'Applied the same scores across all team members.');
  };

  const validateAll = (): string | null => {
    for (const m of teamMembers) {
      const sMap = memberScores[m.student_id] || {};
      for (const c of criteria) {
        const val = Number(sMap[c.key] ?? 0);
        if (val < 0 || val > c.max) {
          return `${m.student?.profile?.full_name || 'Student'}: ${c.label} must be between 0 and ${c.max}.`;
        }
      }
    }
    return null;
  };

  const saveMarks = async (submitFinal: boolean) => {
    if (!user || !selectedTeamId) return;
    const err = validateAll();
    if (err) {
      toast.error('Invalid Input', err);
      return;
    }
    setSaving(true);
    try {
      const targets = teamMembers.length > 0 ? teamMembers.map((m) => m.student_id) : [null];
      for (const stuId of targets) {
        const existingForStu = stuId ? memberMarksMap[stuId] : existingMark;
        const sMap = stuId ? (memberScores[stuId] || {}) : {};
        const stuTotal = criteria.reduce((sum, c) => sum + (Number(sMap[c.key]) || 0), 0);
        const payload = {
          team_id: selectedTeamId,
          student_id: stuId,
          stage,
          evaluator_id: user.id,
          evaluator_role: effectiveRole,
          criteria_scores: sMap,
          total_marks: stuTotal,
          max_marks: maxTotal,
          is_submitted: submitFinal || Boolean(existingForStu?.is_submitted),
          is_published: isPublished,
          published_at: isPublished ? (existingForStu?.published_at || new Date().toISOString()) : null,
        };
        if (existingForStu?.id && (existingForStu.student_id || null) === stuId) {
          const { error: mErr } = await supabase.from('review_marks').update(payload).eq('id', existingForStu.id);
          if (mErr) throw mErr;
        } else {
          const { error: mErr } = await supabase.from('review_marks').insert(payload);
          if (mErr) throw mErr;
        }
      }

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

      const teamCode = teams.find((t) => t.id === selectedTeamId)?.team_code || '';
      toast.success(
        submitFinal ? 'Marks Submitted' : 'Draft Saved',
        `Stage ${stage} evaluation saved for all ${targets.length} team member(s).`
      );
      if (isPublished) {
        await supabase.from('notifications').insert({
          title: `Stage ${stage} Marks Published`,
          message: `Your ${effectiveRole.replace('_', ' ')} marks for Stage ${stage} have been published.`,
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
        details: { team_code: teamCode, stage, members: targets.length },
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

  if (!schedulesLoaded || (teams.length > 0 && loadingExisting && !existingMark && teamMembers.length === 0)) {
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
              <div className="bg-white border border-[#E5E0EB] rounded-2xl shadow-card overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FAF8FC] border-b border-[#E5E0EB] text-label-sm text-[#6B6370] uppercase">
                      <th className="px-4 py-3">Team</th>
                      <th className="px-4 py-3">Stage</th>
                      <th className="px-4 py-3">Score</th>
                      <th className="px-4 py-3">Visibility</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Updated</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEAF4] text-body-sm">
                    {filteredHistory.map((m) => (
                      <tr key={m.id} className="hover:bg-[#FAF5FF]/40">
                        <td className="px-4 py-3">
                          <span className="font-mono text-mono-sm font-bold text-[#681B91]">{m.team?.team_code}</span>
                          <span className="block text-[11px] text-[#6B6370]">{m.team?.team_name}</span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#3B0764]">Stage {m.stage}</td>
                        <td className="px-4 py-3 font-mono font-bold text-[#681B91]">
                          {m.total_marks} / {m.max_marks}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-label-sm font-semibold ${m.is_published ? 'text-[#15803D]' : 'text-[#6B6370]'}`}>
                            {m.is_published ? 'Published' : 'Hidden'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={m.is_finalized ? 'finalized' : m.is_submitted ? 'submitted' : 'pending'} />
                        </td>
                        <td className="px-4 py-3 text-[#6B6370] whitespace-nowrap">
                          {format(new Date(m.updated_at), 'dd MMM yyyy, hh:mm a')}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTeamId(m.team_id);
                              setStage(m.stage);
                              setPanelTab('entry');
                            }}
                            className="px-3 py-1 rounded-full border border-[#D9D2E3] text-label-sm font-bold text-[#681B91] hover:bg-[#FAF5FF] inline-flex items-center gap-1"
                          >
                            Open <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
          {/* Team Card Picker (3 + Show More & Auto-Scroll) */}
          <div className="bg-light-surface border border-light-outline-variant rounded-xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-label-md text-light-on-surface-variant uppercase">
                1. Select Team ({teams.length})
              </span>
              {teams.length > 3 && (
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={teamSearch}
                    onChange={(e) => setTeamSearch(e.target.value)}
                    placeholder="Search team code or name..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-full border border-[#D9D2E3] bg-white text-body-sm text-[#3B0764] focus:outline-none focus:border-[#681B91]"
                  />
                </div>
              )}
            </div>
            {(() => {
              const tq = teamSearch.trim().toLowerCase();
              const matchedTeams = tq
                ? teams.filter(
                    (t) =>
                      t.team_code.toLowerCase().includes(tq) ||
                      t.team_name.toLowerCase().includes(tq) ||
                      (t.department || '').toLowerCase().includes(tq)
                  )
                : teams;
              const visibleTeams = tq || showAllTeams ? matchedTeams : matchedTeams.slice(0, 3);
              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {visibleTeams.map((t) => {
                      const active = t.id === selectedTeamId;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedTeamId(t.id);
                            window.setTimeout(() => {
                              document
                                .getElementById('mark-entry-target')
                                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }, 60);
                          }}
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
                  {!tq && matchedTeams.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setShowAllTeams((v) => !v)}
                      className="self-start px-3.5 py-1.5 rounded-full border border-[#D9D2E3] bg-white text-label-sm font-bold text-[#681B91] hover:bg-[#FAF5FF]"
                    >
                      {showAllTeams ? 'Show Less' : `Show More (${matchedTeams.length - 3} more)`}
                    </button>
                  )}
                </>
              );
            })()}
          </div>

          <div id="mark-entry-target" className="scroll-mt-20 flex flex-col gap-5">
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

              {/* Select Required Files to Upload for this Stage */}
              <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-[#EFE2FA] text-[#681B91] flex items-center justify-center shrink-0">
                      <FileUp className="w-4 h-4" />
                    </span>
                    <div>
                      <p className="text-label-md font-bold text-[#3B0764]">
                        Select Files Required to Upload (Stage {stage})
                      </p>
                      <p className="text-[11px] text-[#6B6370]">
                        Choose which documents students must upload after evaluation for Stage {stage}.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {uploadReqs.length === 0 ? (
                      <span className="text-[11px] text-[#6B6370]">Default: Review PDF</span>
                    ) : (
                      uploadReqs.map((r) => (
                        <span
                          key={r.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF5FF] border border-[#D8B4FE] text-label-sm font-semibold text-[#5B1682]"
                        >
                          {r.title}
                          {r.template?.title && <span className="text-[10px] text-[#6B6370]">({r.template.title})</span>}
                          <button
                            type="button"
                            onClick={async () => {
                              await supabase.from('review_upload_requirements').delete().eq('id', r.id);
                              toast.success('Removed File Requirement');
                              loadExisting();
                            }}
                            className="text-[#B91C1C] hover:opacity-75"
                            title="Remove"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={newReqTitle}
                    onChange={(e) => setNewReqTitle(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-sm text-[#3B0764]"
                  >
                    {UPLOAD_DOC_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                  <select
                    value={newReqTemplateId}
                    onChange={(e) => setNewReqTemplateId(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-sm text-[#3B0764]"
                  >
                    <option value="">Optional Template</option>
                    {templates.map((tm) => (
                      <option key={tm.id} value={tm.id}>{tm.title}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={addingReq || !newReqTitle.trim()}
                    onClick={async () => {
                      if (!user || !newReqTitle.trim()) return;
                      setAddingReq(true);
                      const { error } = await supabase.from('review_upload_requirements').insert({
                        stage,
                        title: newReqTitle.trim(),
                        template_id: newReqTemplateId || null,
                        coordinator_id: user.id,
                        is_required: true,
                      });
                      setAddingReq(false);
                      if (error) toast.error('Failed to Add', error.message);
                      else {
                        toast.success('Upload File Added', `Added "${newReqTitle.trim()}" for Stage ${stage}.`);
                        setNewReqTemplateId('');
                        loadExisting();
                      }
                    }}
                    className="px-4 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 self-start disabled:opacity-45"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add File
                  </button>
                </div>
              </div>

              {/* Minimized Summary vs Full Multi-Member Scoring Workspace */}
              {allMembersSaved && !editMode ? (
                <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold">
                            Marks Assigned ({teamMembers.length} Members)
                          </span>
                          {isPublished ? (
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
                        <p className="text-body-sm text-[#6B6370] mt-1">
                          Stage {stage} evaluation saved
                          {existingMark?.updated_at ? ` on ${format(new Date(existingMark.updated_at), 'dd MMM yyyy, hh:mm a')}` : ''}.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={togglePublish}
                        className={`px-3.5 py-2 rounded-full text-label-sm font-bold border transition-colors ${
                          isPublished
                            ? 'bg-white border-[#D9D2E3] text-[#6B6370] hover:bg-[#F3EFF6]'
                            : 'bg-[#681B91] text-white border-[#681B91] hover:bg-[#521373]'
                        }`}
                      >
                        {isPublished ? 'Unpublish' : 'Publish to Students'}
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

                  {/* Per-member compact score pills */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-3 border-t border-[#F0ECF5]">
                    {teamMembers.map((mem) => {
                      const mRow = memberMarksMap[mem.student_id];
                      return (
                        <div key={mem.id} className="px-3.5 py-2.5 rounded-xl bg-[#FAF8FC] border border-[#E5E0EB] flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-label-md font-bold text-[#3B0764] truncate">
                              {mem.student?.profile?.full_name || 'Student'}
                            </p>
                            <p className="font-mono text-[11px] text-[#6B6370]">{mem.student?.register_number}</p>
                          </div>
                          <span className="font-mono text-mono-sm font-bold text-[#681B91] bg-[#EFE2FA] px-2.5 py-1 rounded-full shrink-0">
                            {mRow ? `${mRow.total_marks} / ${mRow.max_marks}` : `0 / ${maxTotal}`}
                          </span>
                        </div>
                      );
                    })}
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

            {/* Simultaneous Per-Member Scoring Cards */}
            <div className="flex flex-col gap-5">
              {teamMembers.map((mem, idx) => {
                const stuId = mem.student_id;
                const stuTotal = memberTotal(stuId);
                const stuPct = maxTotal > 0 ? Math.round((stuTotal / maxTotal) * 100) : 0;
                return (
                  <div key={mem.id} className="p-4 sm:p-5 rounded-2xl border border-[#E5E0EB] bg-[#FCFAFD] flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFEAF4]">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-full bg-[#681B91] text-white font-bold text-label-sm flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div>
                          <p className="text-label-lg font-bold text-[#3B0764]">
                            {mem.student?.profile?.full_name || 'Student'}
                            {mem.is_leader && <span className="ml-1.5 text-label-sm text-[#681B91]">(Leader)</span>}
                          </p>
                          <p className="font-mono text-[11px] text-[#6B6370]">{mem.student?.register_number}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {idx === 0 && teamMembers.length > 1 && !inputsDisabled && (
                          <button
                            type="button"
                            onClick={() => copyScoresToAll(stuId)}
                            className="px-3 py-1 rounded-full bg-white border border-[#D9D2E3] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1"
                          >
                            <Copy className="w-3.5 h-3.5" /> Copy to All
                          </button>
                        )}
                        <span className="px-3 py-1 rounded-full bg-[#681B91] text-white font-mono text-label-md font-bold">
                          {stuTotal} / {maxTotal} ({stuPct}%)
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {criteria.map((c) => {
                        const val = Number(memberScores[stuId]?.[c.key] ?? 0);
                        const cPct = Math.round((val / c.max) * 100);
                        return (
                          <div
                            key={`${stuId}-${c.key}`}
                            className={`p-3.5 rounded-xl border border-light-outline-variant bg-white flex flex-col gap-2.5 ${inputsDisabled ? 'opacity-65' : ''}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-label-md font-semibold text-light-on-surface">{c.label}</p>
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
                                  onChange={(e) => handleScoreChange(stuId, c.key, c.max, e.target.value)}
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
                                    onClick={() => handleScoreChange(stuId, c.key, c.max, String(preset))}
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
                  </div>
                );
              })}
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
          {teamMembers.map((mem) => {
            const stuTotal = memberTotal(mem.student_id);
            const stuPct = maxTotal > 0 ? Math.round((stuTotal / maxTotal) * 100) : 0;
            const sMap = memberScores[mem.student_id] || {};
            return (
              <div key={mem.id} className="p-4 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC] flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EFEAF4]">
                  <div>
                    <p className="text-label-lg font-bold text-[#3B0764]">{mem.student?.profile?.full_name || 'Student'}</p>
                    <p className="font-mono text-[11px] text-[#6B6370]">{mem.student?.register_number}</p>
                  </div>
                  <span className="font-headline text-title-md text-[#681B91] font-bold">
                    {stuTotal} / {maxTotal} <span className="text-body-sm text-[#6B6370] font-normal">({stuPct}%)</span>
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {criteria.map((c) => (
                    <div key={`${mem.student_id}-${c.key}`} className="px-3 py-1.5 rounded-lg bg-white border border-[#E5E0EB] flex items-center justify-between text-body-sm">
                      <span className="text-[#3B0764]">{c.label}</span>
                      <span className="font-mono font-bold text-[#5B1682]">
                        {sMap[c.key] ?? 0} / {c.max}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {remark.trim() && (
            <div className="p-3.5 rounded-xl bg-[#F9F6FB] border border-[#E5E0EB]">
              <p className="text-label-sm text-[#6B6370]">Remarks</p>
              <p className="text-body-md text-[#3B0764] mt-1">{remark}</p>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => saveMarks(true)}
        loading={saving}
        title="Confirm Marks Submission"
        message={`Submit Stage ${stage} marks for all ${teamMembers.length} team member(s) as ${effectiveRole.replace('_', ' ')}?`}
        confirmLabel="Submit Marks"
      />
    </div>
  );
}

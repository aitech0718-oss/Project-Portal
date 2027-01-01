import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Eye, Plus, Trash2, CheckCircle2, XCircle, Download, Search, FileText, Settings2, LayoutGrid, List } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useAssignedTeamIds } from '@/hooks/useAssignedTeamIds';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { getSignedFileUrl } from '@/services/storageService';
import { exportToExcel } from '@/services/exportService';
import { PdfPreviewModal } from '@/components/ui/Modal';
import { LoadingState, EmptyState } from '@/components/ui/EmptyState';
import type {
  ReviewSchedule,
  ReviewSubmission,
  ReviewUploadRequirement,
  Team,
  TeamMemberWithStudent,
  TemplateItem,
} from '@/types/database';

export function CoordinatorReviewUploadsMatrix() {
  const { user, activeRole } = useAuth();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const toast = useToast();

  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [teams, setTeams] = useState<Team[]>([]);
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);
  const [subs, setSubs] = useState<ReviewSubmission[]>([]);
  const [requirements, setRequirements] = useState<ReviewUploadRequirement[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [supMap, setSupMap] = useState<Record<string, string>>({});
  const [revMap, setRevMap] = useState<Record<string, string>>({});
  const [evaluatedKeys, setEvaluatedKeys] = useState<Set<string>>(new Set());

  const [sectionFilter, setSectionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'missing' | 'approved' | 'pending'>('all');
  const [sortOrder, setSortOrder] = useState<'team' | 'roll'>('team');
  const [search, setSearch] = useState('');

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
  const [newReqTitle, setNewReqTitle] = useState(UPLOAD_DOC_OPTIONS[0]);
  const [newReqTemplateId, setNewReqTemplateId] = useState('');
  const [addingReq, setAddingReq] = useState(false);
  const [showSlotConfig, setShowSlotConfig] = useState(true);
  const [viewLayout, setViewLayout] = useState<'table' | 'cards'>('table');

  const [loading, setLoading] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const load = useCallback(async () => {
    if (scopeLoading) return;
    const [tRes, mRes, sRes, reqRes, tmplRes, schRes, supRes, revRes, markRes] = await Promise.all([
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))'),
      supabase.from('review_submissions').select('*').eq('stage', stage),
      supabase.from('review_upload_requirements').select('*, template:templates(*)').eq('stage', stage).order('created_at'),
      supabase.from('templates').select('*').order('title'),
      supabase.from('review_schedules').select('*').eq('stage', stage).eq('is_published', true),
      supabase.from('supervisor_allocations').select('team_id, faculty:faculty(profile:profiles(full_name))'),
      supabase.from('reviewer_allocations').select('team_id, reviewer_profile:profiles!reviewer_allocations_reviewer_id_fkey(full_name)').eq('reviewer_type', 'internal'),
      supabase.from('review_marks').select('team_id, stage, is_submitted').eq('stage', stage),
    ]);

    const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);
    setTeams(((tRes.data || []) as Team[]).filter((t) => allow(t.id)));
    setMembers(((mRes.data || []) as TeamMemberWithStudent[]).filter((m) => allow(m.team_id)));
    setSubs(((sRes.data || []) as ReviewSubmission[]).filter((s) => allow(s.team_id)));
    setRequirements((reqRes.data || []) as ReviewUploadRequirement[]);
    setTemplates((tmplRes.data || []) as TemplateItem[]);
    setSchedules((schRes.data || []) as ReviewSchedule[]);

    const spMap: Record<string, string> = {};
    ((supRes.data || []) as unknown as Array<{ team_id: string; faculty?: { profile?: { full_name?: string } } }>).forEach((r) => {
      if (r.faculty?.profile?.full_name) spMap[r.team_id] = r.faculty.profile.full_name;
    });
    const rvMap: Record<string, string> = {};
    ((revRes.data || []) as unknown as Array<{ team_id: string; reviewer_profile?: { full_name?: string } }>).forEach((r) => {
      if (r.reviewer_profile?.full_name) rvMap[r.team_id] = r.reviewer_profile.full_name;
    });
    const evalSet = new Set<string>();
    ((markRes.data || []) as Array<{ team_id: string; stage: number; is_submitted: boolean }>).forEach((m) => {
      if (m.is_submitted) evalSet.add(`${m.team_id}:${m.stage}`);
    });

    setSupMap(spMap);
    setRevMap(rvMap);
    setEvaluatedKeys(evalSet);
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds, stage]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['review_submissions', 'review_upload_requirements', 'teams', 'review_marks'], load);

  const slots = useMemo(() => {
    if (requirements.length > 0) return requirements;
    return [
      {
        id: '__default__',
        stage,
        title: 'Review PDF',
        is_required: true,
        created_at: '',
      } as ReviewUploadRequirement,
    ];
  }, [requirements, stage]);

  const findSubForSlot = (teamId: string, reqId: string) => {
    if (reqId === '__default__') {
      return subs.find((s) => s.team_id === teamId && !s.requirement_id) || subs.find((s) => s.team_id === teamId) || null;
    }
    return subs.find((s) => s.team_id === teamId && s.requirement_id === reqId) || null;
  };

  const addRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReqTitle.trim() || !user) return;
    setAddingReq(true);
    const { error } = await supabase.from('review_upload_requirements').insert({
      stage,
      title: newReqTitle.trim(),
      template_id: newReqTemplateId || null,
      coordinator_id: user.id,
      is_required: true,
    });
    setAddingReq(false);
    if (error) toast.error('Failed to Add Requirement', error.message);
    else {
      toast.success('Upload Requirement Added', `Added "${newReqTitle.trim()}" for Stage ${stage}.`);
      setNewReqTemplateId('');
      load();
    }
  };

  const removeRequirement = async (id: string) => {
    const { error } = await supabase.from('review_upload_requirements').delete().eq('id', id);
    if (error) toast.error('Delete Failed', error.message);
    else {
      toast.success('Requirement Removed');
      load();
    }
  };

  const updateStatus = async (s: ReviewSubmission, team: Team, nextStatus: 'approved' | 'revision_requested') => {
    if (!user) return;
    if (activeRole === 'coordinator' && team.verification_coordinator_id && team.verification_coordinator_id !== user.id) {
      toast.error('Verification Restricted', 'Only the assigned Verification Coordinator can verify this team.');
      return;
    }
    if (nextStatus === 'revision_requested' && evaluatedKeys.has(`${s.team_id}:${s.stage}`)) {
      toast.error('Cannot Reject After Evaluation', 'Supervisor or Reviewer has already submitted marks.');
      return;
    }
    const { error } = await supabase
      .from('review_submissions')
      .update({
        status: nextStatus,
        verified_by: nextStatus === 'approved' ? user.id : null,
        verified_at: nextStatus === 'approved' ? new Date().toISOString() : null,
      })
      .eq('id', s.id);
    if (error) toast.error('Update Failed', error.message);
    else {
      toast.success(nextStatus === 'approved' ? 'Verified & Approved' : 'Rejected / Revision Requested');
      await supabase.from('notifications').insert({
        title:
          nextStatus === 'approved'
            ? `Stage ${s.stage} Upload Verified`
            : `Stage ${s.stage} Upload Rejected — Re-upload Required`,
        message:
          nextStatus === 'approved'
            ? `Your Stage ${s.stage} file (${s.file_name}) has been verified by the Coordinator.`
            : `Your Stage ${s.stage} file (${s.file_name}) needs revision. Please re-upload.`,
        category: 'submission',
        target_role: 'student',
        target_team_id: s.team_id,
        created_by: user.id,
      });
      void logActivity({
        actorId: user.id,
        actorRole: activeRole || 'coordinator',
        action: nextStatus === 'approved' ? 'submission_approved' : 'submission_rejected',
        entityType: 'review_submissions',
        entityId: s.id,
        details: { team_code: team.team_code, stage: s.stage, file: s.file_name },
      });
      load();
    }
  };

  const openPreview = async (sub: ReviewSubmission, teamCode: string) => {
    try {
      const url = await getSignedFileUrl('review-submissions', sub.file_path);
      setPreviewTitle(`${teamCode} — Stage ${sub.stage} (${sub.file_name})`);
      setPreviewUrl(url);
      setPreviewOpen(true);
    } catch (e) {
      toast.error('Preview Failed', e instanceof Error ? e.message : 'Unable to preview PDF.');
    }
  };

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = teams.filter((t) => {
      if (sectionFilter !== 'all' && (t.section || 'A') !== sectionFilter) return false;
      if (q) {
        const memMatch = members
          .filter((m) => m.team_id === t.id)
          .some(
            (m) =>
              (m.student?.register_number || '').toLowerCase().includes(q) ||
              (m.student?.profile?.full_name || '').toLowerCase().includes(q)
          );
        const hit =
          t.team_code.toLowerCase().includes(q) ||
          t.team_name.toLowerCase().includes(q) ||
          (supMap[t.id] || '').toLowerCase().includes(q) ||
          (revMap[t.id] || '').toLowerCase().includes(q) ||
          memMatch;
        if (!hit) return false;
      }
      if (statusFilter !== 'all') {
        const slotSubs = slots.map((sl) => findSubForSlot(t.id, sl.id));
        if (statusFilter === 'missing' && slotSubs.every(Boolean)) return false;
        if (statusFilter === 'approved' && !slotSubs.every((s) => s?.status === 'approved')) return false;
        if (statusFilter === 'pending' && !slotSubs.some((s) => s && s.status !== 'approved')) return false;
      }
      return true;
    });

    if (sortOrder === 'roll') {
      const firstReg = (tid: string) =>
        members
          .filter((m) => m.team_id === tid)
          .map((m) => m.student?.register_number || '')
          .sort()[0] || 'ZZZZ';
      return [...list].sort((a, b) => firstReg(a.id).localeCompare(firstReg(b.id)) || a.team_code.localeCompare(b.team_code));
    }
    return [...list].sort((a, b) => a.team_code.localeCompare(b.team_code));
  }, [teams, members, sectionFilter, statusFilter, sortOrder, search, slots, subs, supMap, revMap]);

  if (scopeLoading || loading) return <LoadingState message="Loading review uploads matrix..." />;

  const stageLabel = stage === 0 ? 'Zeroth Review' : stage === 1 ? 'First Review' : stage === 2 ? 'Second Review' : 'Third Review';
  const stageSch = schedules[0] || null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Review Uploads</h1>
          <p className="text-body-md text-[#6B6370]">
            {stageLabel} schedule, required template uploads, and verification for every team.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => setShowSlotConfig((v) => !v)}
            className="px-4 py-2 rounded-full border border-[#D9D2E3] bg-white text-[#3B0764] text-label-sm font-bold hover:border-[#681B91] inline-flex items-center gap-1.5"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#681B91]" />
            {showSlotConfig ? 'Hide Slot Setup' : `Configure Slots (${requirements.length})`}
          </button>
          <button
            type="button"
            disabled={filteredTeams.length === 0}
            onClick={() => {
              const headers = ['Team', 'Supervisor', 'Reviewer', ...slots.map((s) => s.title)];
              const rows = filteredTeams.map((t) => [
                t.team_code,
                supMap[t.id] || 'Unassigned',
                revMap[t.id] || 'Unassigned',
                ...slots.map((sl) => {
                  const sub = findSubForSlot(t.id, sl.id);
                  return sub ? `${sub.file_name} (${sub.status})` : 'Missing';
                }),
              ]);
              exportToExcel(`review_uploads_stage_${stage}`, `${stageLabel} Uploads`, headers, rows);
            }}
            className="px-4 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
        </div>
      </div>

      {/* Stage Pill Selector */}
      <div className="flex flex-wrap gap-2">
        {([
          [0, '0th Review'],
          [1, '1st Review'],
          [2, '2nd Review'],
          [3, '3rd Review'],
        ] as const).map(([st, lbl]) => (
          <button
            key={st}
            type="button"
            onClick={() => setStage(st)}
            className={`px-4 py-2 rounded-full text-label-md font-semibold transition-colors ${
              stage === st
                ? 'bg-[#681B91] text-white shadow-sm'
                : 'bg-white border border-[#E5E0EB] text-[#3B0764] hover:border-[#681B91]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* Stat Cards Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-[#E5E0EB] rounded-xl p-3.5 shadow-card">
          <p className="font-headline text-title-lg font-bold text-[#3B0764]">{filteredTeams.length}</p>
          <p className="text-label-sm text-[#6B6370]">teams shown</p>
        </div>
        <div className="bg-white border border-[#E5E0EB] rounded-xl p-3.5 shadow-card">
          <p className="font-headline text-title-lg font-bold text-[#3B0764]">{schedules.length > 0 ? filteredTeams.length : 0}</p>
          <p className="text-label-sm text-[#6B6370]">{stageLabel.toLowerCase()} scheduled</p>
        </div>
        {slots.map((sl) => {
          const cnt = filteredTeams.filter((t) => Boolean(findSubForSlot(t.id, sl.id))).length;
          return (
            <div key={sl.id} className="bg-white border border-[#E5E0EB] rounded-xl p-3.5 shadow-card">
              <p className="font-headline text-title-lg font-bold text-[#681B91]">{cnt}</p>
              <p className="text-label-sm text-[#6B6370] truncate">{sl.title}</p>
            </div>
          );
        })}
      </div>

      {/* Coordinator Configure Required Upload Slots for this Stage */}
      {showSlotConfig && (
      <form onSubmit={addRequirement} className="bg-white border border-[#D8B4FE] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-label-md font-bold text-[#3B0764] block">
              Required Upload Slots &amp; Templates — {stageLabel}
            </span>
            <span className="text-[11px] text-[#6B6370]">
              Define which documents teams must upload for {stageLabel} and optionally attach a template.
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {requirements.map((r) => (
              <span
                key={r.id}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF5FF] border border-[#D8B4FE] text-label-sm font-semibold text-[#5B1682]"
              >
                {r.title}
                {r.template?.title && <span className="text-[10px] text-[#6B6370]">({r.template.title})</span>}
                <button
                  type="button"
                  onClick={() => removeRequirement(r.id)}
                  className="text-[#B91C1C] hover:opacity-75"
                  title="Remove requirement"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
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
            <option value="">No Linked Template</option>
            {templates.map((tm) => (
              <option key={tm.id} value={tm.id}>{tm.title}</option>
            ))}
          </select>
          <button
            type="submit"
            disabled={addingReq}
            className="px-4 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 self-start disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" /> Add Slot
          </button>
        </div>
      </form>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 shadow-card flex flex-wrap items-center gap-2.5">
        <select
          value={stage}
          onChange={(e) => setStage(Number(e.target.value) as 0 | 1 | 2 | 3)}
          className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-sm text-[#3B0764]"
        >
          <option value={0}>Zeroth Review</option>
          <option value={1}>First Review</option>
          <option value={2}>Second Review</option>
          <option value={3}>Third Review</option>
        </select>
        {!isCoordinatorScoped && (
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-sm text-[#3B0764]"
          >
            <option value="all">All Sections</option>
            {['A', 'B', 'C', 'D', 'E'].map((s) => (
              <option key={s} value={s}>Section {s}</option>
            ))}
          </select>
        )}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'missing' | 'approved' | 'pending')}
          className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-sm text-[#3B0764]"
        >
          <option value="all">All statuses</option>
          <option value="missing">Missing</option>
          <option value="pending">Pending Verification</option>
          <option value="approved">Verified</option>
        </select>
        <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full">
          <button
            type="button"
            onClick={() => setSortOrder('team')}
            className={`px-3 py-1 rounded-full text-label-sm font-bold ${
              sortOrder === 'team' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
            }`}
          >
            Team ID Order
          </button>
          <button
            type="button"
            onClick={() => setSortOrder('roll')}
            className={`px-3 py-1 rounded-full text-label-sm font-bold ${
              sortOrder === 'roll' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
            }`}
          >
            Roll No Order
          </button>
        </div>
        <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full">
          <button
            type="button"
            onClick={() => setViewLayout('table')}
            className={`px-3 py-1 rounded-full text-label-sm font-bold inline-flex items-center gap-1 ${
              viewLayout === 'table' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
            }`}
          >
            <List className="w-3.5 h-3.5" /> Table
          </button>
          <button
            type="button"
            onClick={() => setViewLayout('cards')}
            className={`px-3 py-1 rounded-full text-label-sm font-bold inline-flex items-center gap-1 ${
              viewLayout === 'cards' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Cards
          </button>
        </div>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Team / supervisor / student"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D9D2E3] text-body-sm text-[#3B0764]"
          />
        </div>
      </div>

      {/* Review Uploads Matrix Table or Cards */}
      {filteredTeams.length === 0 ? (
        <EmptyState icon={FileText} title="No Teams Found" description="No teams match the current filters." />
      ) : viewLayout === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTeams.map((t) => (
            <div key={t.id} className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-mono-sm font-bold text-[#681B91] bg-[#EFE2FA] px-3 py-0.5 rounded-full">
                  {t.team_code}
                </span>
                <span className="text-[11px] font-semibold text-[#6B6370]">Sec {t.section || 'A'}</span>
              </div>
              <div>
                <p className="text-label-lg font-bold text-[#3B0764]">{t.team_name}</p>
                <p className="text-body-sm text-[#6B6370]">
                  Supervisor: {supMap[t.id] || 'Unassigned'} &bull; Reviewer: {revMap[t.id] || 'Unassigned'}
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-2 border-t border-[#EFEAF4]">
                {slots.map((sl) => {
                  const sub = findSubForSlot(t.id, sl.id);
                  return (
                    <div key={sl.id} className="p-2.5 rounded-xl bg-[#FAF8FC] border border-[#E5E0EB] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-label-sm font-bold text-[#3B0764] block">{sl.title}</span>
                        <span className="text-[11px] text-[#6B6370] truncate block">
                          {sub ? sub.file_name : 'Missing'}
                        </span>
                      </div>
                      {sub ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openPreview(sub, t.team_code)}
                            className="px-2.5 py-1 rounded-full bg-white border border-[#D9D2E3] text-label-sm font-bold text-[#681B91] inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" /> Preview
                          </button>
                          {sub.status !== 'approved' ? (
                            <button
                              type="button"
                              onClick={() => updateStatus(sub, t, 'approved')}
                              className="px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-bold"
                            >
                              Verify
                            </button>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-bold">Verified</span>
                          )}
                          {sub.status !== 'revision_requested' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(sub, t, 'revision_requested')}
                              className="px-2.5 py-1 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-[11px] font-bold"
                            >
                              Reject
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-label-sm font-semibold text-[#B45309]">Missing</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white border border-[#E5E0EB] rounded-2xl shadow-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF8FC] border-b border-[#E5E0EB] text-[11px] font-bold uppercase tracking-wider text-[#6B6370]">
                <th rowSpan={2} className="px-4 py-2.5 align-bottom">Team</th>
                <th rowSpan={2} className="px-4 py-2.5 align-bottom">Supervisor</th>
                <th rowSpan={2} className="px-4 py-2.5 align-bottom">Reviewer</th>
                <th rowSpan={2} className="px-4 py-2.5 align-bottom">{stageLabel}</th>
                <th colSpan={slots.length} className="px-4 py-2 text-center border-l border-[#E5E0EB] text-[#3B0764]">
                  Uploads
                </th>
              </tr>
              <tr className="bg-[#FAF8FC] border-b border-[#E5E0EB] text-[11px] font-semibold text-[#6B6370]">
                {slots.map((sl) => (
                  <th key={sl.id} className="px-3.5 py-1.5 border-l border-[#E5E0EB]/60">{sl.title}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEAF4] text-body-sm">
              {filteredTeams.map((t) => {
                const tRegs = members
                  .filter((m) => m.team_id === t.id)
                  .map((m) => m.student?.register_number)
                  .filter(Boolean)
                  .join(', ');
                return (
                  <tr key={t.id} className="hover:bg-[#FAF5FF]/40">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-mono font-bold text-[#681B91] block">{t.team_code}</span>
                      {sortOrder === 'roll' && tRegs && (
                        <span className="font-mono text-[10px] text-[#6B6370] block">{tRegs}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#3B0764] whitespace-nowrap">{supMap[t.id] || 'Unassigned'}</td>
                    <td className="px-4 py-3 text-[#3B0764] whitespace-nowrap">{revMap[t.id] || 'Unassigned'}</td>
                    <td className="px-4 py-3 text-[12px] text-[#6B6370] whitespace-nowrap">
                      <span className="font-semibold text-[#3B0764] block">{stageLabel}</span>
                      {stageSch?.scheduled_date ? format(new Date(stageSch.scheduled_date), 'dd MMM yyyy') : 'Scheduled'}
                    </td>
                    {slots.map((sl) => {
                      const sub = findSubForSlot(t.id, sl.id);
                      return (
                        <td key={sl.id} className="px-3.5 py-3 border-l border-[#F3EFF6] align-top">
                          {sub ? (
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openPreview(sub, t.team_code)}
                                  className="inline-flex items-center gap-1 text-label-sm font-bold text-[#681B91] hover:underline"
                                >
                                  <Eye className="w-3.5 h-3.5" /> Preview
                                </button>
                                {sub.status !== 'approved' ? (
                                  <button
                                    type="button"
                                    onClick={() => updateStatus(sub, t, 'approved')}
                                    className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#15803D] hover:underline"
                                  >
                                    <CheckCircle2 className="w-3 h-3" /> Verify
                                  </button>
                                ) : (
                                  <span className="text-[11px] font-bold text-[#15803D]">Verified</span>
                                )}
                                {sub.status !== 'revision_requested' && (
                                  <button
                                    type="button"
                                    onClick={() => updateStatus(sub, t, 'revision_requested')}
                                    className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#B91C1C] hover:underline"
                                  >
                                    <XCircle className="w-3 h-3" /> Reject
                                  </button>
                                )}
                              </div>
                              <span className="text-[11px] text-[#6B6370] truncate max-w-[170px]">{sub.file_name}</span>
                            </div>
                          ) : (
                            <span className="text-label-sm font-semibold text-[#B45309]">Missing</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title={previewTitle} url={previewUrl} />
    </div>
  );
}

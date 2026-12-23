import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, Lock, Unlock, Eye, CheckCircle2, Download, Plus, Edit3, LayoutGrid, Table as TableIcon, XCircle, Clock, Search } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/activityLogger';
import { useAssignedTeamIds } from '@/hooks/useAssignedTeamIds';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { getScheduleCoordinatorId } from '@/lib/schedules';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { REVIEW_CRITERIA_MAP } from '@/lib/validation';
import { getSignedFileUrl } from '@/services/storageService';
import { exportToCsv, exportToExcel, exportPrintPdf } from '@/services/exportService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal, PdfPreviewModal } from '@/components/ui/Modal';
import { LoadingState } from '@/components/ui/EmptyState';
import type { ReviewSchedule, ReviewMarks, ReviewSubmission, Team, TeamMemberWithStudent, Meeting } from '@/types/database';

export function CoordinatorReviewSchedulingPage() {
  const { user } = useAuth();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const toast = useToast();
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [coordinators, setCoordinators] = useState<Array<{ id: string; full_name: string }>>([]);
  const [teamCoordMap, setTeamCoordMap] = useState<Record<string, string>>({});
  const [coordFilter, setCoordFilter] = useState<string>('all');
  const [targetCoordinatorId, setTargetCoordinatorId] = useState<string>('');
  const [monitoringSessions, setMonitoringSessions] = useState<Array<Meeting & { team?: Team }>>([]);
  const [viewTab, setViewTab] = useState<'reviews' | 'monitoring'>('reviews');
  const [monTeamFilter, setMonTeamFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ReviewSchedule | null>(null);
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [venue, setVenue] = useState('');
  const [status, setStatus] = useState<ReviewSchedule['status']>('scheduled');
  const [isPublished, setIsPublished] = useState(true);
  const [externalForStage, setExternalForStage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (scopeLoading) return;
    const [{ data }, { data: mData }, { data: tData }, { data: cData }, { data: caData }] = await Promise.all([
      supabase.from('review_schedules').select('*').order('stage'),
      supabase.from('meetings').select('*, team:teams(team_code, team_name)').order('meeting_date', { ascending: false }).limit(40),
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('user_roles').select('user_id, profile:profiles(id, full_name)').eq('role', 'coordinator').eq('is_active', true),
      supabase.from('coordinator_allocations').select('team_id, coordinator_id').eq('status', 'active'),
    ]);
    const allow = (tid?: string | null) => !isCoordinatorScoped || (tid ? (assignedTeamIds || []).includes(tid) : false);
    const allTeams = ((tData || []) as Team[]).filter((t) => allow(t.id));
    setTeams(allTeams);

    const coordList = ((cData || []) as unknown as Array<{ user_id: string; profile?: { full_name?: string } }>)
      .map((c) => ({ id: c.user_id, full_name: c.profile?.full_name || 'Coordinator' }))
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
    setCoordinators(coordList);

    const tcMap: Record<string, string> = {};
    allTeams.forEach((t) => {
      if (t.verification_coordinator_id) tcMap[t.id] = t.verification_coordinator_id;
    });
    ((caData || []) as Array<{ team_id: string; coordinator_id: string }>).forEach((ca) => {
      if (!tcMap[ca.team_id]) tcMap[ca.team_id] = ca.coordinator_id;
    });
    setTeamCoordMap(tcMap);

    setSchedules(
      ((data || []) as ReviewSchedule[]).filter((s) =>
        isCoordinatorScoped ? Boolean(user?.id && getScheduleCoordinatorId(s) === user.id) : true
      )
    );
    setMonitoringSessions(((mData || []) as Array<Meeting & { team?: Team }>).filter((m) => allow(m.team_id)));
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds, user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['review_schedules', 'meetings', 'teams', 'coordinator_allocations'], load);

  const openNew = () => {
    setEditing(null);
    setStage(0);
    setTitle('');
    setDate('');
    setVenue('');
    setStatus('scheduled');
    setIsPublished(false);
    setExternalForStage(false);
    setTargetCoordinatorId(
      isCoordinatorScoped
        ? user?.id || ''
        : coordFilter !== 'all'
        ? coordFilter
        : coordinators[0]?.id || user?.id || ''
    );
    setModalOpen(true);
  };

  const openEdit = (s: ReviewSchedule) => {
    setEditing(s);
    setStage(s.stage);
    setTitle(s.title);
    setDate(s.scheduled_date);
    setVenue(s.venue || '');
    setStatus(s.status);
    setIsPublished(s.is_published !== false);
    setExternalForStage(Boolean(s.external_review_enabled));
    setModalOpen(true);
  };

  const toggleScheduleExternalReview = async (s: ReviewSchedule) => {
    const nextExt = !s.external_review_enabled;
    const { error } = await supabase
      .from('review_schedules')
      .update({ external_review_enabled: nextExt })
      .eq('id', s.id);
    if (error) {
      toast.error('Update Failed', error.message);
      return;
    }
    toast.success(
      nextExt ? `External Review Enabled (Stage ${s.stage})` : `External Review Disabled (Stage ${s.stage})`,
      nextExt ? 'External Reviewer evaluation is active for this review.' : 'External Reviewer evaluation hidden for this review.'
    );
    void logActivity({
      actorId: user?.id,
      actorRole: 'coordinator',
      action: nextExt ? 'review_external_enabled' : 'review_external_disabled',
      entityType: 'review_schedules',
      entityId: s.id,
      details: { stage: s.stage, title: s.title },
    });
    load();
  };

  const togglePublishSchedule = async (s: ReviewSchedule) => {
    const nextPub = s.is_published === false;
    const { error } = await supabase.from('review_schedules').update({ is_published: nextPub }).eq('id', s.id);
    if (error) {
      toast.error('Update Failed', error.message);
      return;
    }
    if (nextPub) {
      const ownerCoordId = getScheduleCoordinatorId(s);
      const notifyTeamIds = ownerCoordId
        ? teams.filter((t) => teamCoordMap[t.id] === ownerCoordId).map((t) => t.id)
        : [];
      if (notifyTeamIds.length > 0) {
        await supabase.from('notifications').insert(
          notifyTeamIds.map((tid) => ({
            title: `Review Scheduled: Stage ${s.stage}`,
            message: `${s.title} scheduled on ${s.scheduled_date} at ${s.venue || 'TBA'}.`,
            category: 'review',
            target_role: 'student',
            target_team_id: tid,
            created_by: user?.id,
          }))
        );
      }
      toast.success('Review Published', 'Students can now view this review schedule.');
      void logActivity({
        actorId: user?.id,
        actorRole: 'coordinator',
        action: 'review_published',
        entityType: 'review_schedules',
        entityId: s.id,
        details: { stage: s.stage, title: s.title, scheduled_date: s.scheduled_date },
      });
    } else {
      toast.success('Moved to Draft', 'Hidden from students until published.');
      void logActivity({
        actorId: user?.id,
        actorRole: 'coordinator',
        action: 'review_unpublished',
        entityType: 'review_schedules',
        entityId: s.id,
        details: { stage: s.stage, title: s.title },
      });
    }
    load();
  };

  const handleSave = async (e: React.FormEvent, publishOverride?: boolean) => {
    e.preventDefault();
    if (!title.trim() || !date) return;
    const finalPublished = publishOverride !== undefined ? publishOverride : isPublished;
    setSaving(true);
    if (editing) {
      const { error } = await supabase
        .from('review_schedules')
        .update({
          stage,
          title: title.trim(),
          scheduled_date: date,
          venue: venue.trim() || 'TBA',
          status,
          is_published: finalPublished,
          external_review_enabled: externalForStage,
        })
        .eq('id', editing.id);
      setSaving(false);
      if (error) toast.error('Update Failed', error.message);
      else {
        toast.success(finalPublished ? 'Review Published & Updated' : 'Draft Updated');
        void logActivity({
          actorId: user?.id,
          actorRole: 'coordinator',
          action: finalPublished ? 'review_updated_published' : 'review_updated_draft',
          entityType: 'review_schedules',
          entityId: editing.id,
          details: { stage, title: title.trim(), scheduled_date: date },
        });
        setModalOpen(false);
        load();
      }
      return;
    }

    const ownerCoordId = isCoordinatorScoped ? user?.id || null : targetCoordinatorId || user?.id || null;
    if (!ownerCoordId) {
      setSaving(false);
      toast.error('Coordinator Required', 'Please select a Coordinator for this review schedule.');
      return;
    }

    const { error } = await supabase.from('review_schedules').insert({
      coordinator_id: ownerCoordId,
      team_id: null,
      stage,
      title: title.trim(),
      scheduled_date: date,
      start_time: '09:30:00',
      end_time: '16:30:00',
      venue: venue.trim() || 'TBA',
      review_type: 'general',
      status,
      is_published: finalPublished,
      external_review_enabled: externalForStage,
      created_by: user?.id,
    });
    setSaving(false);
    if (error) toast.error('Schedule Failed', error.message);
    else {
      const coveredTeamIds = teams.filter((t) => teamCoordMap[t.id] === ownerCoordId).map((t) => t.id);
      if (finalPublished && coveredTeamIds.length > 0) {
        await supabase.from('notifications').insert(
          coveredTeamIds.map((tid) => ({
            title: `Review Scheduled: Stage ${stage}`,
            message: `${title.trim()} scheduled on ${date} at ${venue.trim() || 'TBA'}.`,
            category: 'review',
            target_role: 'student',
            target_team_id: tid,
            created_by: user?.id,
          }))
        );
      }
      toast.success(
        finalPublished ? 'Review Published & Assigned Teams Notified' : 'Saved as Draft',
        `Covers ${coveredTeamIds.length} team(s) under ${coordNameMap.get(ownerCoordId) || 'Coordinator'}.`
      );
      void logActivity({
        actorId: user?.id,
        actorRole: isCoordinatorScoped ? 'coordinator' : 'admin',
        action: finalPublished ? 'review_published' : 'review_drafted',
        entityType: 'review_schedules',
        details: { stage, title: title.trim(), scheduled_date: date, coordinator_id: ownerCoordId },
      });
      setModalOpen(false);
      load();
    }
  };

  if (loading) return <LoadingState />;

  const coordNameMap = new Map(coordinators.map((c) => [c.id, c.full_name]));
  const visibleSchedules = schedules.filter((s) => {
    if (isCoordinatorScoped || coordFilter === 'all') return true;
    return getScheduleCoordinatorId(s) === coordFilter;
  });
  const visibleMonitoring = monitoringSessions.filter((m) => {
    if (isCoordinatorScoped || coordFilter === 'all') return true;
    return teamCoordMap[m.team_id] === coordFilter;
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Review Scheduling &amp; Monitoring</h1>
          <p className="text-body-md text-[#6B6370]">Switch between official Main Reviews (0th–3rd) and synced Supervisor Monitoring Sessions.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
          <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full">
            <button
              type="button"
              onClick={() => setViewTab('reviews')}
              className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
                viewTab === 'reviews' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
              }`}
            >
              Main Reviews ({visibleSchedules.length})
            </button>
            <button
              type="button"
              onClick={() => setViewTab('monitoring')}
              className={`px-4 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
                viewTab === 'monitoring' ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white/60'
              }`}
            >
              Monitoring Sessions ({visibleMonitoring.length})
            </button>
          </div>
          {!isCoordinatorScoped && (
            <select
              value={coordFilter}
              onChange={(e) => setCoordFilter(e.target.value)}
              className="px-3 py-2 rounded-full border border-[#D9D2E3] bg-white text-label-md font-semibold text-[#3B0764]"
            >
              <option value="all">All Coordinators</option>
              {coordinators.map((c) => (
                <option key={c.id} value={c.id}>
                  Coordinator: {c.full_name}
                </option>
              ))}
            </select>
          )}
          {viewTab === 'reviews' && (
            <button
              type="button"
              onClick={openNew}
              className="px-4 py-2 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> Schedule Review
            </button>
          )}
        </div>
      </div>

      {viewTab === 'reviews' ? (
        visibleSchedules.length === 0 ? (
          <div className="bg-white border border-[#E5E0EB] rounded-xl p-8 text-center">
            <p className="font-headline text-title-md text-[#3B0764]">No Coordinator Reviews Scheduled Yet</p>
            <p className="text-body-md text-[#6B6370] mt-1">Click &ldquo;Schedule Review&rdquo; above to schedule 0th, 1st, 2nd, or 3rd review dates for your Coordinator scope.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleSchedules.map((s) => {
              const coordId = getScheduleCoordinatorId(s);
              const coordLabel = coordId ? coordNameMap.get(coordId) || 'Coordinator' : 'Unassigned';
              const coveredCount = coordId ? teams.filter((t) => teamCoordMap[t.id] === coordId).length : 0;
              return (
              <div key={s.id} className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                        {s.stage === 0 ? '0th Review' : s.stage === 1 ? '1st Review' : s.stage === 2 ? '2nd Review' : '3rd Review'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#E0E7FF] text-[#3730A3] text-[11px] font-semibold">
                        Coord: {coordLabel}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F3EFF6] text-[#5B1682] text-[11px] font-semibold">
                        {coveredCount} Team{coveredCount === 1 ? '' : 's'}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-label-sm font-bold ${
                          s.is_published === false ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-[#DCFCE7] text-[#15803D]'
                        }`}
                      >
                        {s.is_published === false ? 'Draft' : 'Published'}
                      </span>
                    </div>
                    <StatusBadge status={s.status} />
                  </div>
                  <h2 className="font-headline text-title-md text-[#3B0764] mt-2">{s.title}</h2>
                  <p className="text-body-md text-[#A16207] font-bold flex items-center gap-1.5 mt-1">
                    <Calendar className="w-4 h-4 text-[#681B91]" />
                    {format(new Date(s.scheduled_date), 'dd MMM yyyy')} &bull;{' '}
                    <span className="font-normal text-[#6B6370]">{s.venue || 'TBA'}</span>
                  </p>
                </div>
                <div className="pt-3 border-t border-[#E5E0EB]/70 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleScheduleExternalReview(s)}
                    className={`px-3 py-1.5 rounded-full text-label-sm font-bold border transition-colors ${
                      s.external_review_enabled
                        ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#15803D]'
                        : 'bg-white border-[#D9D2E3] text-[#6B6370] hover:border-[#681B91]'
                    }`}
                  >
                    External: {s.external_review_enabled ? 'On' : 'Off'}
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => togglePublishSchedule(s)}
                      className={`px-3.5 py-1.5 rounded-full text-label-sm font-bold inline-flex items-center gap-1.5 ${
                        s.is_published === false
                          ? 'bg-[#681B91] text-white hover:bg-[#521373]'
                          : 'border border-[#D9D2E3] text-[#6B6370] hover:bg-[#FAF5FF]'
                      }`}
                    >
                      {s.is_published === false ? 'Publish' : 'Unpublish'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      className="px-3.5 py-1.5 rounded-full border border-[#D9D2E3] text-label-sm font-bold text-[#3B0764] hover:border-[#681B91] hover:text-[#681B91] inline-flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit Schedule
                    </button>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        )
      ) : monitoringSessions.length === 0 ? (
        <div className="bg-white border border-[#E5E0EB] rounded-xl p-8 text-center">
          <p className="font-headline text-title-md text-[#3B0764]">No Monitoring Sessions Scheduled Yet</p>
          <p className="text-body-md text-[#6B6370] mt-1">Supervisor project monitoring sessions will appear here once scheduled.</p>
        </div>
      ) : (() => {
        const teamGroupsMap = new Map<string, { teamCode: string; teamName: string; items: Array<Meeting & { team?: Team }> }>();
        monitoringSessions.forEach((m) => {
          const key = m.team_id;
          const existing = teamGroupsMap.get(key) || {
            teamCode: m.team?.team_code || 'Team',
            teamName: m.team?.team_name || '',
            items: [],
          };
          existing.items.push(m);
          teamGroupsMap.set(key, existing);
        });
        const teamGroups = Array.from(teamGroupsMap.entries()).sort((a, b) => a[1].teamCode.localeCompare(b[1].teamCode));
        const visibleGroups = monTeamFilter === 'all' ? teamGroups : teamGroups.filter(([id]) => id === monTeamFilter);
        return (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-body-md text-[#6B6370]">Grouped team-wise ({teamGroups.length} team{teamGroups.length === 1 ? '' : 's'})</p>
              <select
                value={monTeamFilter}
                onChange={(e) => setMonTeamFilter(e.target.value)}
                className="px-3.5 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md"
              >
                <option value="all">All Teams ({teamGroups.length})</option>
                {teamGroups.map(([id, g]) => (
                  <option key={id} value={id}>{g.teamCode}{g.teamName ? ` — ${g.teamName}` : ''}</option>
                ))}
              </select>
            </div>
            {visibleGroups.map(([tid, group]) => (
              <div key={tid} className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFEAF4]">
                  <div className="flex items-center gap-2.5">
                    <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                      {group.teamCode}
                    </span>
                    {group.teamName && <span className="font-headline text-title-sm text-[#3B0764] font-bold">{group.teamName}</span>}
                  </div>
                  <span className="text-label-sm text-[#6B6370] font-semibold">
                    {group.items.length} session{group.items.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {group.items.map((m) => (
                    <div key={m.id} className="bg-[#FAF8FC] border border-[#E5E0EB] rounded-xl p-4 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${m.is_published === false ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-[#DCFCE7] text-[#15803D]'}`}>
                          {m.is_published === false ? 'Draft' : 'Published'}
                        </span>
                        <StatusBadge status={m.status} />
                      </div>
                      <p className="text-label-lg text-[#3B0764] mt-0.5">{m.title}</p>
                      {m.notes && <p className="text-body-sm text-[#6B6370]">{m.notes}</p>}
                      <p className="text-label-sm text-[#A16207] font-bold">
                        {format(new Date(m.meeting_date), 'dd MMM yyyy, hh:mm a')} &bull;{' '}
                        <span className="font-normal text-[#6B6370]">{m.location_or_link || 'TBA'}</span>
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        );
      })()}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Review Schedule' : 'Schedule New Review'}
        subtitle="Configure stage, date, venue, and notify all students and faculty."
        size="md"
      >
        <form onSubmit={handleSave} className="flex flex-col gap-3.5">
          {!editing && !isCoordinatorScoped && (
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Coordinator *</label>
              <select
                required
                value={targetCoordinatorId}
                onChange={(e) => setTargetCoordinatorId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md"
              >
                {coordinators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({teams.filter((t) => teamCoordMap[t.id] === c.id).length} teams)
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Review Stage</label>
              <select value={stage} onChange={(e) => setStage(Number(e.target.value) as 0 | 1 | 2 | 3)} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md">
                <option value={0}>0th Review (Max 25)</option>
                <option value={1}>1st Review (Max 50)</option>
                <option value={2}>2nd Review (Max 50)</option>
                <option value={3}>3rd Review (Max 50)</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as ReviewSchedule['status'])} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md">
                <option value="scheduled">Scheduled</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-[#3B0764]">Review Title</label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 0th Review — Problem Statement & SDG" className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#A16207]">Scheduled Date *</label>
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-[#3B0764]">Venue / Link</label>
              <input type="text" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Seminar Hall / Lab" className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
            </div>
          </div>
          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FAF8FC] border border-[#E5E0EB] cursor-pointer">
            <input
              type="checkbox"
              checked={externalForStage}
              onChange={(e) => setExternalForStage(e.target.checked)}
              className="w-4 h-4 accent-[#681B91]"
            />
            <div>
              <span className="text-label-md font-bold text-[#3B0764] block">Enable External Review for this Stage</span>
              <span className="text-body-sm text-[#6B6370]">Allow External Reviewer evaluation and marks column for this review.</span>
            </div>
          </label>
          <div className="flex flex-wrap items-center justify-end gap-2 mt-2 pt-2 border-t border-[#EFEAF4]">
            <button
              type="button"
              disabled={saving}
              onClick={(e) => handleSave(e, false)}
              className="py-2 px-4 rounded-full border border-[#681B91] text-[#681B91] text-label-md font-bold hover:bg-[#FAF5FF] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save as Draft'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={(e) => handleSave(e, true)}
              className="py-2 px-5 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] disabled:opacity-50"
            >
              {saving ? 'Publishing...' : 'Publish & Notify'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function CoordinatorStudentMarksPage() {
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const [searchParams] = useSearchParams();
  const paramStage = searchParams.get('stage');
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(
    paramStage !== null && [0, 1, 2, 3].includes(Number(paramStage)) ? (Number(paramStage) as 0 | 1 | 2 | 3) : 0
  );
  useEffect(() => {
    if (paramStage !== null && [0, 1, 2, 3].includes(Number(paramStage))) {
      setStage(Number(paramStage) as 0 | 1 | 2 | 3);
    }
  }, [paramStage]);
  const [viewMode, setViewMode] = useState<'team' | 'student'>('student');
  const [viewLayout, setViewLayout] = useState<'table' | 'cards'>('table');
  const [teams, setTeams] = useState<Team[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [loading, setLoading] = useState(true);

  const loadMarks = useCallback(async () => {
    if (scopeLoading) return;
    const [tRes, mRes, memRes, schRes] = await Promise.all([
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('review_marks').select('*').eq('is_submitted', true),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))'),
      supabase.from('review_schedules').select('*'),
    ]);
    const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);
    const sortedTeams = ((tRes.data || []) as Team[])
      .filter((t) => allow(t.id))
      .sort((a, b) => (a.team_code || '').localeCompare(b.team_code || ''));
    const sortedMembers = ((memRes.data || []) as TeamMemberWithStudent[])
      .filter((m) => allow(m.team_id))
      .sort((a, b) => (a.student?.register_number || '').localeCompare(b.student?.register_number || ''));
    const pubStages = Array.from(
      new Set(((schRes.data || []) as ReviewSchedule[]).filter((s) => s.is_published !== false).map((s) => s.stage))
    ).sort((a, b) => a - b);
    setTeams(sortedTeams);
    setSchedules(((schRes.data || []) as ReviewSchedule[]).filter((s) => s.is_published !== false));
    setMarks(((mRes.data || []) as ReviewMarks[]).filter((m) => allow(m.team_id) && pubStages.includes(m.stage)));
    setMembers(sortedMembers);
    if (pubStages.length > 0 && !pubStages.includes(stage)) {
      setStage(pubStages[0] as 0 | 1 | 2 | 3);
    }
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    loadMarks();
  }, [loadMarks]);

  useRealtimeRefresh(['teams', 'team_members', 'review_marks', 'review_schedules'], loadMarks);

  const publishedStageSet = new Set(schedules.map((s) => s.stage));
  const publishedStagesList = ([0, 1, 2, 3] as const).filter((st) => publishedStageSet.has(st));
  const externalEnabled = schedules.some((s) => s.stage === stage && Boolean(s.external_review_enabled));
  const stageCriteria = REVIEW_CRITERIA_MAP[stage] || [];

  const renderSplitChips = (m?: ReviewMarks) => {
    if (!m) return <span className="text-[#6B6370]">—</span>;
    return (
      <div className="flex flex-col gap-1">
        <span className="font-mono text-mono-sm font-bold text-[#3B0764]">
          {m.total_marks}/{m.max_marks}
        </span>
        <div className="flex flex-wrap gap-1">
          {stageCriteria.map((c) => (
            <span
              key={c.key}
              title={c.label}
              className="px-1.5 py-0.5 rounded bg-[#FAF5FF] border border-[#E9D5FF] text-[10px] font-mono text-[#5B1682]"
            >
              {c.label.split(' ')[0].slice(0, 4)}:{m.criteria_scores?.[c.key] ?? 0}/{c.max}
            </span>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return <LoadingState />;

  const exportTeamWise = () => {
    const rows = teams.map((t) => {
      const s0 = marks.filter((m) => m.team_id === t.id && m.stage === 0).reduce((a, b) => a + b.total_marks, 0);
      const s1 = marks.filter((m) => m.team_id === t.id && m.stage === 1).reduce((a, b) => a + b.total_marks, 0);
      const s2 = marks.filter((m) => m.team_id === t.id && m.stage === 2).reduce((a, b) => a + b.total_marks, 0);
      const s3 = marks.filter((m) => m.team_id === t.id && m.stage === 3).reduce((a, b) => a + b.total_marks, 0);
      return {
        TeamCode: t.team_code,
        TeamName: t.team_name,
        Section: t.section || 'A',
        Review0_Total: s0,
        Review1_Total: s1,
        Review2_Total: s2,
        Review3_Total: s3,
        GrandTotal: s0 + s1 + s2 + s3,
      };
    });
    exportToCsv('marks_team_wise', rows);
  };

  const exportReviewWise = () => {
    const rows = teams.map((t) => {
      const sup = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'supervisor');
      const intR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'internal_reviewer');
      const extR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'external_reviewer');
      return {
        Stage: `Review ${stage}`,
        TeamCode: t.team_code,
        TeamName: t.team_name,
        Supervisor: sup ? `${sup.total_marks}/${sup.max_marks}` : '0',
        InternalReviewer: intR ? `${intR.total_marks}/${intR.max_marks}` : '0',
        ExternalReviewer: extR ? `${extR.total_marks}/${extR.max_marks}` : '0',
      };
    });
    exportToCsv(`marks_review_${stage}_wise`, rows);
  };

  const exportStudentWise = () => {
    const teamMap = new Map(teams.map((t) => [t.id, t]));
    const rows = members.map((m) => {
      const t = teamMap.get(m.team_id);
      const sup = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'supervisor');
      const intR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'internal_reviewer');
      const extR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'external_reviewer');
      return {
        RegisterNumber: m.student?.register_number || '',
        StudentName: m.student?.profile?.full_name || '',
        Section: m.student?.section || t?.section || 'A',
        TeamCode: t?.team_code || '',
        Stage: `Review ${stage}`,
        Supervisor: sup?.total_marks ?? 0,
        InternalReviewer: intR?.total_marks ?? 0,
        ExternalReviewer: extR?.total_marks ?? 0,
      };
    });
    exportToCsv(`marks_student_wise_review_${stage}`, rows);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Student Marks Overview</h1>
          <p className="text-body-md text-light-on-surface-variant">Separate columns for Supervisor, Internal Reviewer, and External Reviewer marks.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={exportTeamWise} className="px-3 py-2 rounded-full border border-light-outline-variant text-label-sm hover:bg-light-surface-container inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Team-wise CSV
          </button>
          <button type="button" onClick={exportReviewWise} className="px-3 py-2 rounded-full border border-light-outline-variant text-label-sm hover:bg-light-surface-container inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Review-wise CSV
          </button>
          <button type="button" onClick={exportStudentWise} className="px-3 py-2 rounded-full border border-light-primary text-light-primary text-label-sm hover:bg-light-primary hover:text-light-on-primary inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Student-wise CSV
          </button>
          <button
            type="button"
            onClick={() => {
              const teamMap = new Map(teams.map((t) => [t.id, t]));
              if (viewMode === 'student') {
                exportToExcel(
                  `marks_student_wise_review_${stage}`,
                  `Stage ${stage} Student-Wise Marks`,
                  externalEnabled
                    ? ['Register No', 'Student Name', 'Team', 'Supervisor', 'Internal', 'External', 'Average']
                    : ['Register No', 'Student Name', 'Team', 'Supervisor', 'Internal', 'Average'],
                  members.map((m) => {
                    const t = teamMap.get(m.team_id);
                    const sup = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'supervisor');
                    const intR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'internal_reviewer');
                    const extR = externalEnabled ? marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'external_reviewer') : undefined;
                    const vals = [sup?.total_marks, intR?.total_marks, extR?.total_marks].filter((v): v is number => typeof v === 'number');
                    const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';
                    return externalEnabled
                      ? [
                          m.student?.register_number || '—',
                          m.student?.profile?.full_name || 'Student',
                          t ? `${t.team_code} (${t.team_name})` : '—',
                          sup ? `${sup.total_marks}/${sup.max_marks}` : '—',
                          intR ? `${intR.total_marks}/${intR.max_marks}` : '—',
                          extR ? `${extR.total_marks}/${extR.max_marks}` : '—',
                          avg,
                        ]
                      : [
                          m.student?.register_number || '—',
                          m.student?.profile?.full_name || 'Student',
                          t ? `${t.team_code} (${t.team_name})` : '—',
                          sup ? `${sup.total_marks}/${sup.max_marks}` : '—',
                          intR ? `${intR.total_marks}/${intR.max_marks}` : '—',
                          avg,
                        ];
                  })
                );
              } else {
                exportToExcel(
                  `marks_team_wise_review_${stage}`,
                  `Stage ${stage} Team-Wise Marks`,
                  externalEnabled
                    ? ['Team Code', 'Team Name', 'Supervisor', 'Internal', 'External']
                    : ['Team Code', 'Team Name', 'Supervisor', 'Internal'],
                  teams.map((t) => {
                    const sup = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'supervisor');
                    const intR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'internal_reviewer');
                    const extR = externalEnabled ? marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'external_reviewer') : undefined;
                    return externalEnabled
                      ? [
                          t.team_code,
                          t.team_name,
                          sup ? `${sup.total_marks}/${sup.max_marks}` : '—',
                          intR ? `${intR.total_marks}/${intR.max_marks}` : '—',
                          extR ? `${extR.total_marks}/${extR.max_marks}` : '—',
                        ]
                      : [
                          t.team_code,
                          t.team_name,
                          sup ? `${sup.total_marks}/${sup.max_marks}` : '—',
                          intR ? `${intR.total_marks}/${intR.max_marks}` : '—',
                        ];
                  })
                );
              }
            }}
            className="px-3.5 py-2 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button
            type="button"
            onClick={() => {
              if (viewMode === 'student') {
                const teamMap = new Map(teams.map((t) => [t.id, t]));
                exportPrintPdf(
                  `Stage ${stage} Student-Wise Marks Report`,
                  'Team marks allocated to each individual student member',
                  externalEnabled
                    ? ['Register No', 'Student Name', 'Team', 'Supervisor', 'Internal', 'External', 'Average']
                    : ['Register No', 'Student Name', 'Team', 'Supervisor', 'Internal', 'Average'],
                  members.map((m) => {
                    const t = teamMap.get(m.team_id);
                    const sup = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'supervisor');
                    const intR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'internal_reviewer');
                    const extR = externalEnabled ? marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'external_reviewer') : undefined;
                    const vals = [sup?.total_marks, intR?.total_marks, extR?.total_marks].filter((v): v is number => typeof v === 'number');
                    const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';
                    return externalEnabled
                      ? [
                          m.student?.register_number || '—',
                          m.student?.profile?.full_name || 'Student',
                          t ? `${t.team_code} (${t.team_name})` : '—',
                          sup ? `${sup.total_marks}/${sup.max_marks}` : '—',
                          intR ? `${intR.total_marks}/${intR.max_marks}` : '—',
                          extR ? `${extR.total_marks}/${extR.max_marks}` : '—',
                          avg,
                        ]
                      : [
                          m.student?.register_number || '—',
                          m.student?.profile?.full_name || 'Student',
                          t ? `${t.team_code} (${t.team_name})` : '—',
                          sup ? `${sup.total_marks}/${sup.max_marks}` : '—',
                          intR ? `${intR.total_marks}/${intR.max_marks}` : '—',
                          avg,
                        ];
                  })
                );
              } else {
                exportPrintPdf(
                  `Stage ${stage} Team-Wise Marks Report`,
                  externalEnabled ? 'Supervisor, Internal & External Reviewer Evaluation Summary' : 'Supervisor & Internal Reviewer Evaluation Summary',
                  externalEnabled
                    ? ['Team Code', 'Team Name', 'Supervisor', 'Internal', 'External']
                    : ['Team Code', 'Team Name', 'Supervisor', 'Internal'],
                  teams.map((t) => {
                    const sup = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'supervisor');
                    const intR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'internal_reviewer');
                    const extR = externalEnabled ? marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'external_reviewer') : undefined;
                    return externalEnabled
                      ? [
                          t.team_code,
                          t.team_name,
                          sup ? `${sup.total_marks}/${sup.max_marks}` : '—',
                          intR ? `${intR.total_marks}/${intR.max_marks}` : '—',
                          extR ? `${extR.total_marks}/${extR.max_marks}` : '—',
                        ]
                      : [
                          t.team_code,
                          t.team_name,
                          sup ? `${sup.total_marks}/${sup.max_marks}` : '—',
                          intR ? `${intR.total_marks}/${intR.max_marks}` : '—',
                        ];
                  })
                );
              }
            }}
            className="px-3.5 py-2 rounded-full bg-light-primary text-light-on-primary text-label-sm inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Print PDF
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {publishedStagesList.length === 0 ? (
            <span className="text-body-md text-[#6B6370]">No published review stages yet.</span>
          ) : (
            publishedStagesList.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStage(st)}
                className={`px-4 py-1.5 rounded-full text-label-md transition-colors ${
                  stage === st
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container'
                }`}
              >
                {st === 0 ? '0th Review (25)' : `${st}${st === 1 ? 'st' : st === 2 ? 'nd' : 'rd'} Review (50)`}
              </button>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-[#F3EFF6] p-1">
            <button
              type="button"
              onClick={() => setViewLayout('table')}
              className={`px-3 py-1 rounded-full text-label-sm font-bold inline-flex items-center gap-1 transition-colors ${
                viewLayout === 'table' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => setViewLayout('cards')}
              className={`px-3 py-1 rounded-full text-label-sm font-bold inline-flex items-center gap-1 transition-colors ${
                viewLayout === 'cards' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Cards
            </button>
          </div>

          <div className="inline-flex rounded-full bg-[#F3EFF6] p-1">
            <button
              type="button"
              onClick={() => setViewMode('student')}
              className={`px-3.5 py-1 rounded-full text-label-sm font-bold transition-colors ${
                viewMode === 'student' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
              }`}
            >
              Roll No Order
            </button>
            <button
              type="button"
              onClick={() => setViewMode('team')}
              className={`px-3.5 py-1 rounded-full text-label-sm font-bold transition-colors ${
                viewMode === 'team' ? 'bg-[#681B91] text-white' : 'text-[#6B6370]'
              }`}
            >
              Team ID Order
            </button>
          </div>
        </div>
      </div>

      {viewLayout === 'cards' ? (
        viewMode === 'student' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {members.map((m) => {
              const t = teams.find((x) => x.id === m.team_id);
              const sup = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'supervisor');
              const intR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'internal_reviewer');
              const extR = externalEnabled ? marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'external_reviewer') : undefined;
              const vals = [sup?.total_marks, intR?.total_marks, extR?.total_marks].filter((v): v is number => typeof v === 'number');
              const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';
              return (
                <div key={m.id} className="bg-white border border-[#E5E0EB] rounded-xl p-4 shadow-card flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                      {m.student?.register_number || '—'}
                    </span>
                    <span className="font-mono text-label-sm text-[#6B6370]">{t?.team_code || '—'}</span>
                  </div>
                  <p className="text-label-lg text-[#3B0764] truncate">{m.student?.profile?.full_name || 'Student'}</p>
                  <div className={`grid ${externalEnabled ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                    <div className="p-2.5 rounded-lg bg-[#F9F6FB]">
                      <p className="text-label-sm text-[#6B6370] mb-1">Supervisor</p>
                      {renderSplitChips(sup)}
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#F9F6FB]">
                      <p className="text-label-sm text-[#6B6370] mb-1">Internal</p>
                      {renderSplitChips(intR)}
                    </div>
                    {externalEnabled && (
                      <div className="p-2.5 rounded-lg bg-[#F9F6FB]">
                        <p className="text-label-sm text-[#6B6370] mb-1">External</p>
                        {renderSplitChips(extR)}
                      </div>
                    )}
                  </div>
                  <div className="pt-2 border-t border-[#E5E0EB] flex items-center justify-between">
                    <span className="text-label-sm text-[#6B6370]">Average</span>
                    <span className="font-mono text-mono-sm font-bold text-[#681B91]">{avg}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teams.map((t) => {
              const sup = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'supervisor');
              const intR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'internal_reviewer');
              const extR = externalEnabled ? marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'external_reviewer') : undefined;
              const vals = [sup?.total_marks, intR?.total_marks, extR?.total_marks].filter((v): v is number => typeof v === 'number');
              const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';
              return (
                <div key={t.id} className="bg-white border border-[#E5E0EB] rounded-xl p-4 shadow-card flex flex-col gap-3">
                  <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full self-start">
                    {t.team_code}
                  </span>
                  <p className="text-label-lg text-[#3B0764] truncate">{t.team_name}</p>
                  <div className={`grid ${externalEnabled ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                    <div className="p-2.5 rounded-lg bg-[#F9F6FB]">
                      <p className="text-label-sm text-[#6B6370] mb-1">Supervisor</p>
                      {renderSplitChips(sup)}
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#F9F6FB]">
                      <p className="text-label-sm text-[#6B6370] mb-1">Internal</p>
                      {renderSplitChips(intR)}
                    </div>
                    {externalEnabled && (
                      <div className="p-2.5 rounded-lg bg-[#F9F6FB]">
                        <p className="text-label-sm text-[#6B6370] mb-1">External</p>
                        {renderSplitChips(extR)}
                      </div>
                    )}
                  </div>
                  <div className="pt-2 border-t border-[#E5E0EB] flex items-center justify-between">
                    <span className="text-label-sm text-[#6B6370]">Average</span>
                    <span className="font-mono text-mono-sm font-bold text-[#681B91]">{avg}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
      <div className="bg-light-surface border border-light-outline-variant rounded-xl overflow-x-auto shadow-card">
        {viewMode === 'student' ? (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-label-md text-light-on-surface-variant">
                <th className="px-4 py-3">Register No</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">Supervisor Marks</th>
                <th className="px-4 py-3">Internal Reviewer Marks</th>
                {externalEnabled && <th className="px-4 py-3">External Reviewer Marks</th>}
                <th className="px-4 py-3">Average</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60">
              {members.map((m) => {
                const t = teams.find((x) => x.id === m.team_id);
                const sup = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'supervisor');
                const intR = marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'internal_reviewer');
                const extR = externalEnabled ? marks.find((x) => x.team_id === m.team_id && x.stage === stage && x.evaluator_role === 'external_reviewer') : undefined;
                const vals = [sup?.total_marks, intR?.total_marks, extR?.total_marks].filter((v): v is number => typeof v === 'number');
                const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';

                return (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-mono text-mono-sm text-light-primary">{m.student?.register_number || '—'}</td>
                    <td className="px-4 py-3 text-label-lg text-light-on-surface">{m.student?.profile?.full_name || 'Student'}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-mono-sm text-light-primary">{t?.team_code || '—'}</span>
                    </td>
                    <td className="px-4 py-3">{renderSplitChips(sup)}</td>
                    <td className="px-4 py-3">{renderSplitChips(intR)}</td>
                    {externalEnabled && <td className="px-4 py-3">{renderSplitChips(extR)}</td>}
                    <td className="px-4 py-3 font-mono text-mono-sm font-bold text-light-primary">{avg}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-label-md text-light-on-surface-variant">
              <th className="px-4 py-3">Team</th>
              <th className="px-4 py-3">Supervisor Marks</th>
              <th className="px-4 py-3">Internal Reviewer Marks</th>
              {externalEnabled && <th className="px-4 py-3">External Reviewer Marks</th>}
              <th className="px-4 py-3">Average</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/60">
            {teams.map((t) => {
              const sup = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'supervisor');
              const intR = marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'internal_reviewer');
              const extR = externalEnabled ? marks.find((m) => m.team_id === t.id && m.stage === stage && m.evaluator_role === 'external_reviewer') : undefined;
              const vals = [sup?.total_marks, intR?.total_marks, extR?.total_marks].filter((v): v is number => typeof v === 'number');
              const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';

              return (
                <tr key={t.id}>
                  <td className="px-4 py-3">
                    <span className="font-mono text-mono-sm text-light-primary">{t.team_code}</span>
                    <span className="block text-body-md text-light-on-surface-variant">{t.team_name}</span>
                  </td>
                  <td className="px-4 py-3">{renderSplitChips(sup)}</td>
                  <td className="px-4 py-3">{renderSplitChips(intR)}</td>
                  {externalEnabled && <td className="px-4 py-3">{renderSplitChips(extR)}</td>}
                  <td className="px-4 py-3 font-mono text-mono-sm font-bold text-light-primary">{avg}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        )}
      </div>
      )}
    </div>
  );
}

export function CoordinatorMarksAuditPage() {
  const { user } = useAuth();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const paramStage = searchParams.get('stage');
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [scopedTeams, setScopedTeams] = useState<Team[]>([]);
  const [coordinators, setCoordinators] = useState<Array<{ id: string; full_name: string }>>([]);
  const [coordFilter, setCoordFilter] = useState<string>('all');
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [publishedStages, setPublishedStages] = useState<number[]>([0, 1, 2, 3]);
  const [selectedStage, setSelectedStage] = useState<0 | 1 | 2 | 3>(
    paramStage !== null && [0, 1, 2, 3].includes(Number(paramStage)) ? (Number(paramStage) as 0 | 1 | 2 | 3) : 0
  );
  useEffect(() => {
    if (paramStage !== null && [0, 1, 2, 3].includes(Number(paramStage))) {
      setSelectedStage(Number(paramStage) as 0 | 1 | 2 | 3);
    }
  }, [paramStage]);
  const [loading, setLoading] = useState(true);
  const [busyStage, setBusyStage] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (scopeLoading) return;
    setLoading(true);
    const [{ data }, { data: schData }, { data: tData }, { data: cData }] = await Promise.all([
      supabase.from('review_marks').select('*, team:teams(*)').order('stage'),
      supabase.from('review_schedules').select('*').order('stage'),
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('user_roles').select('user_id, profile:profiles(id, full_name)').eq('role', 'coordinator').eq('is_active', true),
    ]);
    const coordList = ((cData || []) as unknown as Array<{ user_id: string; profile?: { full_name?: string } }>)
      .map((c) => ({ id: c.user_id, full_name: c.profile?.full_name || 'Coordinator' }))
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
    setCoordinators(coordList);
    const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);
    const schRows = ((schData || []) as ReviewSchedule[]).filter((s) => s.is_published !== false);
    const pubStages = Array.from(new Set(schRows.map((s) => s.stage)));
    setSchedules(schRows);
    setPublishedStages(pubStages);
    if (pubStages.length > 0 && !pubStages.includes(selectedStage)) {
      setSelectedStage(pubStages[0] as 0 | 1 | 2 | 3);
    }
    setScopedTeams(((tData || []) as Team[]).filter((t) => allow(t.id)));
    setMarks(((data || []) as ReviewMarks[]).filter((m) => allow(m.team_id) && pubStages.includes(m.stage)));
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['review_marks', 'review_schedules', 'teams'], load);

  const toggleFinalizeStage = async (st: 0 | 1 | 2 | 3, shouldFinalize: boolean) => {
    const stageMarks = marks.filter((m) => m.stage === st);
    if (stageMarks.length === 0) {
      toast.info('No Marks Found', `No evaluation records exist for Stage ${st} yet.`);
      return;
    }
    setBusyStage(st);
    const targetIds = stageMarks.map((m) => m.id);
    const { error } = await supabase
      .from('review_marks')
      .update({
        is_finalized: shouldFinalize,
        finalized_by: shouldFinalize ? user?.id : null,
        finalized_at: shouldFinalize ? new Date().toISOString() : null,
      })
      .in('id', targetIds);
    setBusyStage(null);
    if (error) toast.error('Audit Action Failed', error.message);
    else {
      toast.success(
        shouldFinalize ? `Stage ${st} Marks Finalized` : `Stage ${st} Marks Unlocked`,
        shouldFinalize
          ? `All ${stageMarks.length} mark record(s) for Stage ${st} are now locked.`
          : `Stage ${st} mark records unlocked for editing.`
      );
      void logActivity({
        actorId: user?.id,
        actorRole: 'coordinator',
        action: shouldFinalize ? 'review_stage_finalized' : 'review_stage_unlocked',
        entityType: 'review_marks',
        details: { stage: st, records: stageMarks.length },
      });
      load();
    }
  };

  if (loading) return <LoadingState />;

  const stageLabel = (st: number) => (st === 0 ? '0th Review' : st === 1 ? '1st Review' : st === 2 ? '2nd Review' : '3rd Review');
  const filteredTeamsAudit = scopedTeams.filter((t) =>
    isCoordinatorScoped || coordFilter === 'all' ? true : t.verification_coordinator_id === coordFilter
  );
  const filteredTeamIdsAudit = new Set(filteredTeamsAudit.map((t) => t.id));
  const filteredMarksAudit = marks.filter((m) => filteredTeamIdsAudit.has(m.team_id));
  const stageMarks = filteredMarksAudit.filter((m) => m.stage === selectedStage);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Marks Audit &amp; Finalization (Review-wise)</h1>
          <p className="text-body-md text-[#6B6370]">
            Review and finalize/unlock evaluation marks stage by stage (0th, 1st, 2nd, 3rd Review).
          </p>
        </div>
        {!isCoordinatorScoped && (
          <select
            value={coordFilter}
            onChange={(e) => setCoordFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md font-semibold text-[#3B0764] self-start"
          >
            <option value="all">All Coordinators</option>
            {coordinators.map((c) => (
              <option key={c.id} value={c.id}>
                Coordinator: {c.full_name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Review-wise Finalization Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {([0, 1, 2, 3] as const).filter((st) => publishedStages.includes(st)).map((st) => {
          const rows = filteredMarksAudit.filter((m) => m.stage === st);
          const finCount = rows.filter((r) => r.is_finalized).length;
          const subCount = rows.filter((r) => r.is_submitted).length;
          const extReq = schedules.some((s) => s.stage === st && Boolean(s.external_review_enabled));
          const completedTeamsCount = filteredTeamsAudit.filter((t) => {
            const hasSup = rows.some((r) => r.team_id === t.id && r.evaluator_role === 'supervisor' && r.is_submitted);
            const hasInt = rows.some((r) => r.team_id === t.id && r.evaluator_role === 'internal_reviewer' && r.is_submitted);
            const hasExt = !extReq || rows.some((r) => r.team_id === t.id && r.evaluator_role === 'external_reviewer' && r.is_submitted);
            return hasSup && hasInt && hasExt;
          }).length;
          const allTeamsCompleted = filteredTeamsAudit.length > 0 && completedTeamsCount === filteredTeamsAudit.length;
          const allFinalized = rows.length > 0 && finCount === rows.length;
          const active = selectedStage === st;
          return (
            <div
              key={st}
              onClick={() => setSelectedStage(st)}
              className={`cursor-pointer bg-white border rounded-xl p-4 shadow-card flex flex-col justify-between gap-3 transition-all ${
                active ? 'border-[#681B91] ring-2 ring-[#681B91]/15' : 'border-[#E5E0EB] hover:border-[#681B91]/50'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">
                    {stageLabel(st)}
                  </span>
                  <StatusBadge status={allFinalized ? 'finalized' : allTeamsCompleted ? 'submitted' : 'pending'} />
                </div>
                <p className="text-body-md text-[#3B0764] font-semibold mt-2.5">
                  Teams Complete: {completedTeamsCount} / {scopedTeams.length}
                </p>
                <p className="text-body-sm text-[#6B6370]">
                  {subCount} submitted &bull; {finCount} finalized
                </p>
              </div>
              <button
                type="button"
                disabled={busyStage === st || (!allFinalized && !allTeamsCompleted)}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFinalizeStage(st, !allFinalized);
                }}
                className={`w-full py-2 px-3 rounded-full text-label-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${
                  allFinalized
                    ? 'border border-[#D9D2E3] text-[#3B0764] hover:bg-[#FAF5FF]'
                    : 'bg-[#681B91] text-white hover:bg-[#521373]'
                }`}
              >
                {allFinalized ? (
                  <><Unlock className="w-3.5 h-3.5" /> Unlock {stageLabel(st)}</>
                ) : allTeamsCompleted ? (
                  <><Lock className="w-3.5 h-3.5" /> Finalize {stageLabel(st)}</>
                ) : (
                  <><Lock className="w-3.5 h-3.5" /> Awaiting All Teams ({completedTeamsCount}/{scopedTeams.length})</>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Selected Review Stage Records */}
      <div className="bg-white border border-[#E5E0EB] rounded-xl p-5 shadow-card flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-title-md text-[#3B0764]">{stageLabel(selectedStage)} — Evaluation Records</h2>
          <span className="text-label-sm text-[#6B6370] font-semibold">{stageMarks.length} record(s)</span>
        </div>
        {stageMarks.length === 0 ? (
          <p className="text-body-md text-[#6B6370]">No marks recorded for {stageLabel(selectedStage)} yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {stageMarks.map((m) => (
              <div key={m.id} className="p-3.5 rounded-xl border border-[#E5E0EB] bg-[#FAF8FC] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-mono-sm font-bold text-[#5B1682]">{m.team?.team_code || 'Team'}</span>
                    <StatusBadge status={m.is_finalized ? 'finalized' : m.is_submitted ? 'submitted' : 'pending'} />
                  </div>
                  <p className="text-body-sm text-[#6B6370] capitalize mt-1">
                    {m.evaluator_role.replace('_', ' ')}
                  </p>
                </div>
                <span className="font-mono text-title-sm font-bold text-[#3B0764] shrink-0">
                  {m.total_marks}/{m.max_marks}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function CoordinatorSubmissionManagementPage() {
  const { user } = useAuth();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const paramStage = searchParams.get('stage');
  const [subs, setSubs] = useState<ReviewSubmission[]>([]);
  const [evaluatedKeys, setEvaluatedKeys] = useState<Set<string>>(new Set());
  const [verifierNames, setVerifierNames] = useState<Record<string, string>>({});
  const [coordFilter, setCoordFilter] = useState<string>('all');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [subSearch, setSubSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'revision_requested'>('all');
  const [stageFilter, setStageFilter] = useState(
    paramStage !== null && ['0', '1', '2', '3'].includes(paramStage) ? paramStage : 'all'
  );
  useEffect(() => {
    if (paramStage !== null && ['0', '1', '2', '3'].includes(paramStage)) {
      setStageFilter(paramStage);
    }
  }, [paramStage]);
  const [loading, setLoading] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (scopeLoading) return;
    setLoading(true);
    const [{ data }, { data: coords }, { data: markRows }] = await Promise.all([
      supabase.from('review_submissions').select('*, team:teams(*)').order('updated_at', { ascending: false }),
      supabase.from('user_roles').select('user_id, profile:profiles(id, full_name)').eq('role', 'coordinator').eq('is_active', true),
      supabase.from('review_marks').select('team_id, stage, is_submitted'),
    ]);
    const nameMap: Record<string, string> = {};
    ((coords || []) as unknown as Array<{ user_id: string; profile?: { full_name?: string } }>).forEach((c) => {
      if (c.profile?.full_name) nameMap[c.user_id] = c.profile.full_name;
    });
    const evalSet = new Set<string>();
    ((markRows || []) as Array<{ team_id: string; stage: number; is_submitted: boolean }>).forEach((m) => {
      if (m.is_submitted) evalSet.add(`${m.team_id}:${m.stage}`);
    });
    const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);
    setVerifierNames(nameMap);
    setEvaluatedKeys(evalSet);
    setSubs(((data || []) as ReviewSubmission[]).filter((s) => allow(s.team_id)));
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useRealtimeRefresh(['review_submissions', 'review_marks', 'teams'], load);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (s: ReviewSubmission, status: ReviewSubmission['status']) => {
    if (!user || s.team?.verification_coordinator_id !== user.id) {
      toast.error('Verification Restricted', 'Only the Verification Coordinator assigned to this team can verify Main Review uploads.');
      return;
    }
    if (status === 'revision_requested' && evaluatedKeys.has(`${s.team_id}:${s.stage}`)) {
      toast.error(
        'Cannot Reject After Evaluation',
        'A Supervisor or Reviewer has already submitted marks for this verified upload.'
      );
      return;
    }
    const { error } = await supabase
      .from('review_submissions')
      .update({
        status,
        verified_by: status === 'approved' ? user.id : null,
        verified_at: status === 'approved' ? new Date().toISOString() : null,
      })
      .eq('id', s.id);
    if (error) toast.error('Status Update Failed', error.message);
    else {
      toast.success(status === 'approved' ? 'Submission Verified & Approved' : 'Rejected / Revision Requested');
      await supabase.from('notifications').insert({
        title:
          status === 'approved'
            ? `Stage ${s.stage} PDF Verified & Approved`
            : `Stage ${s.stage} PDF Rejected — Re-upload Required`,
        message:
          status === 'approved'
            ? `Your Stage ${s.stage} upload (${s.file_name}) was approved by your Verification Coordinator.`
            : `Your Stage ${s.stage} upload (${s.file_name}) was rejected. Please upload a revised PDF for verification.`,
        category: 'submission',
        target_role: 'student',
        target_team_id: s.team_id,
        created_by: user.id,
      });
      window.dispatchEvent(new Event('portal:data-updated'));
      void logActivity({
        actorId: user.id,
        actorRole: 'coordinator',
        action: status === 'approved' ? 'submission_verified' : 'submission_revision_requested',
        entityType: 'review_submissions',
        entityId: s.id,
        details: { team_code: s.team?.team_code, stage: s.stage },
      });
      load();
    }
  };

  if (loading) return <LoadingState />;
  const coordScopedSubs = subs.filter((s) => {
    if (isCoordinatorScoped || coordFilter === 'all') return true;
    return s.team?.verification_coordinator_id === coordFilter;
  });
  const uniqueTeams = Array.from(
    new Map(
      coordScopedSubs
        .filter((s) => Boolean(s.team))
        .map((s) => [s.team_id, s.team!])
    ).values()
  ).sort((a, b) => (a.team_code || '').localeCompare(b.team_code || ''));
  const teamScopedSubs = teamFilter === 'all' ? coordScopedSubs : coordScopedSubs.filter((s) => s.team_id === teamFilter);
  const stageFiltered = stageFilter === 'all' ? teamScopedSubs : teamScopedSubs.filter((s) => String(s.stage) === stageFilter);
  const pendingCount = stageFiltered.filter((s) => s.status === 'submitted' || s.status === 'under_review').length;
  const approvedCount = stageFiltered.filter((s) => s.status === 'approved').length;
  const rejectedCount = stageFiltered.filter((s) => s.status === 'revision_requested').length;
  const sq = subSearch.trim().toLowerCase();
  const filtered = stageFiltered.filter((s) => {
    if (statusFilter === 'pending' && s.status !== 'submitted' && s.status !== 'under_review') return false;
    if (statusFilter === 'approved' && s.status !== 'approved') return false;
    if (statusFilter === 'revision_requested' && s.status !== 'revision_requested') return false;
    if (sq) {
      const tc = (s.team?.team_code || '').toLowerCase();
      const tn = (s.team?.team_name || '').toLowerCase();
      const fn = (s.file_name || '').toLowerCase();
      if (!tc.includes(sq) && !tn.includes(sq) && !fn.includes(sq)) return false;
    }
    return true;
  });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Main Review Upload Verification</h1>
          <p className="text-body-md text-[#6B6370]">
            Only each team&apos;s assigned Verification Coordinator can verify Main Review PDFs. Supervisor &amp; Reviewer evaluation unlocks after verification.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          {!isCoordinatorScoped && (
            <select
              value={coordFilter}
              onChange={(e) => setCoordFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md font-semibold text-[#3B0764]"
            >
              <option value="all">All Coordinators</option>
              {Object.entries(verifierNames).map(([cid, cname]) => (
                <option key={cid} value={cid}>
                  Coordinator: {cname}
                </option>
              ))}
            </select>
          )}
          <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md font-semibold text-[#3B0764]">
            <option value="all">All Teams ({uniqueTeams.length})</option>
            {uniqueTeams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.team_code} — {t.team_name}
              </option>
            ))}
          </select>
          <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md">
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
                'submission-verification-report',
                'Main Review Upload Verification',
                ['Team Code', 'Team Name', 'Stage', 'File Name', 'Status', 'Verifier', 'Uploaded At'],
                filtered.map((s) => [
                  s.team?.team_code || '',
                  s.team?.team_name || '',
                  `Stage ${s.stage}`,
                  s.file_name,
                  s.status.toUpperCase(),
                  s.team?.verification_coordinator_id ? verifierNames[s.team.verification_coordinator_id] || 'Assigned' : 'Unassigned',
                  format(new Date(s.uploaded_at), 'dd MMM yyyy, hh:mm a'),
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
                'Main Review Upload Verification',
                `Team-wise Submission Status (${filtered.length} records)`,
                ['Team Code', 'Team Name', 'Stage', 'File Name', 'Status', 'Verifier'],
                filtered.map((s) => [
                  s.team?.team_code || '',
                  s.team?.team_name || '',
                  `Stage ${s.stage}`,
                  s.file_name,
                  s.status.toUpperCase(),
                  s.team?.verification_coordinator_id ? verifierNames[s.team.verification_coordinator_id] || 'Assigned' : 'Unassigned',
                ])
              )
            }
            className="px-3 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* Search & Status Filter Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'all' as const, label: `All (${stageFiltered.length})`, activeCls: 'bg-[#681B91] text-white' },
            { key: 'pending' as const, label: `Pending (${pendingCount})`, activeCls: 'bg-[#B45309] text-white' },
            { key: 'approved' as const, label: `Approved (${approvedCount})`, activeCls: 'bg-[#15803D] text-white' },
            { key: 'revision_requested' as const, label: `Rejected / Redo (${rejectedCount})`, activeCls: 'bg-[#DC2626] text-white' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3.5 py-1.5 rounded-full text-label-sm font-bold border transition-colors ${
                statusFilter === tab.key
                  ? `${tab.activeCls} border-transparent`
                  : 'bg-white border-[#E5E0EB] text-[#6B6370] hover:border-[#681B91]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={subSearch}
            onChange={(e) => setSubSearch(e.target.value)}
            placeholder="Search team or file..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-md text-[#3B0764] focus:outline-none focus:border-[#681B91]"
          />
        </div>
      </div>

      <div className="flex flex-col gap-5">
        {(() => {
          const groupedByTeam = Array.from(
            filtered.reduce((map, s) => {
              const list = map.get(s.team_id) || [];
              list.push(s);
              map.set(s.team_id, list);
              return map;
            }, new Map<string, ReviewSubmission[]>())
          ).sort((a, b) => (a[1][0]?.team?.team_code || '').localeCompare(b[1][0]?.team?.team_code || ''));

          return groupedByTeam.map(([tid, teamSubs]) => {
            const tInfo = teamSubs[0]?.team;
            const verifierId = tInfo?.verification_coordinator_id;
            const verifierLabel = verifierId ? verifierNames[verifierId] || 'Assigned Coordinator' : 'Unassigned';
            return (
              <div key={tid} className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#F0EBF4]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-3 py-0.5 rounded-full">
                      {tInfo?.team_code || 'Team'}
                    </span>
                    <h2 className="font-headline text-title-sm text-[#3B0764]">{tInfo?.team_name || 'Team'}</h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#F3EFF6] text-[#5B1682] font-semibold">
                      Verifier: {verifierLabel}
                    </span>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#FAF5FF] text-[#6B6370] font-semibold">
                      {teamSubs.length} Upload{teamSubs.length === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
                {teamSubs.sort((a, b) => a.stage - b.stage).map((s) => {
          const canVerify = Boolean(user?.id && verifierId && verifierId === user.id);
          const isApproved = s.status === 'approved';
          const isRejected = s.status === 'revision_requested';
          const isEvaluated = evaluatedKeys.has(`${s.team_id}:${s.stage}`);
          const cardAccent = isApproved
            ? 'border-[#86EFAC] border-l-4 border-l-[#15803D] bg-[#F0FDF4]/55'
            : isRejected
            ? 'border-[#FECACA] border-l-4 border-l-[#DC2626] bg-[#FEF2F2]/65'
            : 'border-[#E5E0EB] border-l-4 border-l-[#681B91] bg-white';
          return (
            <div key={s.id} className={`border rounded-xl p-4 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${cardAccent}`}>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-mono-sm font-bold text-[#5B1682] bg-[#EFE2FA] px-2.5 py-0.5 rounded-full">
                    {s.team?.team_code}
                  </span>
                  <span className="text-label-md font-semibold text-[#3B0764]">Stage {s.stage}</span>
                  <StatusBadge
                    status={s.status}
                    label={isApproved ? 'Verified & Approved' : isRejected ? 'Rejected / Revision' : 'Pending Verification'}
                  />
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#F3EFF6] text-[#5B1682] font-semibold">
                    Verifier: {verifierLabel}
                  </span>
                </div>
                <p className="text-label-lg text-[#3B0764] mt-1.5">{s.file_name}</p>
                <p className="text-body-sm text-[#6B6370] mt-0.5 flex items-center gap-1.5">
                  {isApproved && s.verified_at ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />
                      <span className="text-[#15803D] font-semibold">
                        Approved on {format(new Date(s.verified_at), 'dd MMM yyyy, hh:mm a')}
                      </span>
                    </>
                  ) : isRejected ? (
                    <>
                      <XCircle className="w-3.5 h-3.5 text-[#DC2626]" />
                      <span className="text-[#DC2626] font-semibold">
                        Rejected — awaiting student re-upload
                      </span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5 text-[#B45309]" />
                      <span className="text-[#B45309] font-medium">
                        Uploaded {format(new Date(s.uploaded_at), 'dd MMM yyyy, hh:mm a')} — awaiting review
                      </span>
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const url = await getSignedFileUrl('review-submissions', s.file_path);
                    setPreviewUrl(url);
                    setPreviewOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-full border border-[#D9D2E3] bg-white text-label-md text-[#681B91] font-semibold hover:bg-[#FAF5FF] inline-flex items-center gap-1"
                >
                  <Eye className="w-4 h-4" /> Preview
                </button>
                {canVerify ? (
                  <>
                    <button
                      type="button"
                      disabled={isApproved}
                      onClick={() => updateStatus(s, 'approved')}
                      className={`px-3.5 py-1.5 rounded-full text-label-md font-bold inline-flex items-center gap-1 ${
                        isApproved
                          ? 'bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC] cursor-default'
                          : 'bg-[#15803D] text-white hover:bg-[#166534]'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" /> {isApproved ? 'Approved' : 'Verify & Approve'}
                    </button>
                    <button
                      type="button"
                      disabled={isRejected || isEvaluated}
                      title={isEvaluated ? 'Locked: Supervisor or Reviewer has already submitted marks for this stage' : undefined}
                      onClick={() => updateStatus(s, 'revision_requested')}
                      className={`px-3.5 py-1.5 rounded-full text-label-md font-bold inline-flex items-center gap-1 ${
                        isRejected
                          ? 'bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] cursor-default'
                          : isEvaluated
                          ? 'bg-[#F3EFF6] text-[#6B6370] border border-[#E5E0EB] cursor-not-allowed opacity-75'
                          : 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
                      }`}
                    >
                      {isEvaluated ? <Lock className="w-3.5 h-3.5" /> : <XCircle className="w-4 h-4" />}
                      {isRejected ? 'Rejected' : isEvaluated ? 'Evaluated • Locked' : 'Reject / Redo'}
                    </button>
                  </>
                ) : (
                  <span className="px-3 py-1.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-label-sm font-bold inline-flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" />
                    {verifierId ? `Locked to ${verifierLabel}` : 'Assign Verifier in Team Mgmt'}
                  </span>
                )}
              </div>
            </div>
          );
                })}
              </div>
            );
          });
        })()}
      </div>

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Submission PDF" url={previewUrl} />
    </div>
  );
}

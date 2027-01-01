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
import { CoordinatorReviewUploadsMatrix } from '@/components/CoordinatorReviewUploadsView';
import { TeamMarksOverviewView } from '@/components/TeamMarksOverviewView';
import type { ReviewSchedule, ReviewMarks, ReviewSubmission, Team, TeamMemberWithStudent, Meeting } from '@/types/database';

export function CoordinatorReviewSchedulingPage() {
  const { user, activeRole } = useAuth();
  const canScheduleReviews = activeRole === 'admin' || activeRole === 'super_coordinator';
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
    setModalOpen(true);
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
          external_review_enabled: false,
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
      external_review_enabled: false,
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
          {viewTab === 'reviews' && canScheduleReviews && (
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
                {canScheduleReviews && (
                <div className="pt-3 border-t border-[#E5E0EB]/70 flex flex-wrap items-center justify-end gap-2">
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
                )}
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
                  <option key={id} value={id}>{g.teamCode}{g.teamName ? ` — ${g.teamName}` : ''}</option>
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
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 0th Review — Problem Statement & SDG" className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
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
  const [teams, setTeams] = useState<Team[]>([]);
  const [publishedStages, setPublishedStages] = useState<Array<0 | 1 | 2 | 3>>([0, 1, 2, 3]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (scopeLoading) return;
    const [tRes, schRes] = await Promise.all([
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('review_schedules').select('stage, is_published'),
    ]);
    const allow = (tid: string) => !isCoordinatorScoped || (assignedTeamIds || []).includes(tid);
    setTeams(((tRes.data || []) as Team[]).filter((t) => allow(t.id)));
    const pubs = Array.from(
      new Set(((schRes.data || []) as Array<{ stage: number; is_published?: boolean }>).filter((s) => s.is_published !== false).map((s) => s.stage))
    )
      .filter((s): s is 0 | 1 | 2 | 3 => [0, 1, 2, 3].includes(s))
      .sort((a, b) => a - b);
    if (pubs.length > 0) setPublishedStages(pubs);
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, assignedTeamIds]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['teams', 'review_schedules'], load);

  if (scopeLoading || loading) return <LoadingState message="Loading student marks overview..." />;

  return (
    <TeamMarksOverviewView
      teams={teams}
      stages={publishedStages}
      submittedOnly
      hideSectionFilter={isCoordinatorScoped}
      title="Student Marks Overview"
      subtitle="Supervisor & Reviewer criterion-wise marks for every team member in Roll Number or Team ID order."
    />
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
          const completedTeamsCount = filteredTeamsAudit.filter((t) => {
            const hasSup = rows.some((r) => r.team_id === t.id && r.evaluator_role === 'supervisor' && r.is_submitted);
            const hasInt = rows.some((r) => r.team_id === t.id && r.evaluator_role === 'internal_reviewer' && r.is_submitted);
            return hasSup && hasInt;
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
          <h2 className="font-headline text-title-md text-[#3B0764]">{stageLabel(selectedStage)} — Evaluation Records</h2>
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
  return <CoordinatorReviewUploadsMatrix />;
}

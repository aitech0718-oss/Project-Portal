import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, ClipboardCheck } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingState } from '@/components/ui/EmptyState';
import type { Team, ReviewSchedule, ReviewMarks } from '@/types/database';
import type { ColumnDef } from '@tanstack/react-table';

export function ReviewerAllottedTeamsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    supabase
      .from('reviewer_allocations')
      .select('team:teams(*)')
      .eq('reviewer_id', user.id)
      .then(({ data }) => {
        const list = ((data || []) as unknown as Array<{ team: Team | null }>)
          .map((r) => r.team)
          .filter((t): t is Team => Boolean(t && t.is_finalized));
        setTeams(Array.from(new Map(list.map((t) => [t.id, t])).values()));
        setLoading(false);
      });
  }, [user]);

  const columns: ColumnDef<Team, unknown>[] = [
    { accessorKey: 'team_code', header: 'Team ID', cell: ({ row }) => <span className="font-mono text-mono-sm text-light-primary">{row.original.team_code}</span> },
    { accessorKey: 'team_name', header: 'Team Name' },
    { accessorKey: 'department', header: 'Department' },
    {
      id: 'actions',
      header: 'Evaluate',
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => navigate(`/reviewer/evaluation/${row.original.id}`)}
          className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373]"
        >
          Evaluate Team
        </button>
      ),
    },
  ];

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Allotted Teams</h1>
        <p className="text-body-md text-light-on-surface-variant">Teams assigned to you for project evaluation.</p>
      </div>
      <DataTable
        data={teams}
        columns={columns}
        searchPlaceholder="Search allotted teams..."
        mobileCardRender={(t) => (
          <div className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col gap-2">
            <span className="font-mono text-mono-sm text-light-primary">{t.team_code}</span>
            <p className="text-label-lg text-light-on-surface">{t.team_name}</p>
            <p className="text-body-md text-light-on-surface-variant">{t.department}</p>
            <button
              type="button"
              onClick={() => navigate(`/reviewer/evaluation/${t.id}`)}
              className="mt-1 py-2 rounded bg-light-primary text-light-on-primary text-label-md"
            >
              Evaluate Team
            </button>
          </div>
        )}
      />
    </div>
  );
}

export function ReviewerSectionTeamsPage() {
  const { reviewer, user } = useAuth();
  const navigate = useNavigate();
  const [teams, setTeams] = useState<Team[]>([]);
  const [sectionFilter, setSectionFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    supabase
      .from('reviewer_allocations')
      .select('team:teams(*)')
      .eq('reviewer_id', user.id)
      .then(({ data }) => {
        const list = ((data || []) as unknown as Array<{ team: Team | null }>)
          .map((r) => r.team)
          .filter((t): t is Team => Boolean(t && t.is_finalized));
        setTeams(Array.from(new Map(list.map((t) => [t.id, t])).values()));
        setLoading(false);
      });
  }, [user]);

  if (loading) return <LoadingState />;

  const sections = Array.from(new Set(teams.map((t) => t.section || 'A')));
  const filtered = sectionFilter === 'all' ? teams : teams.filter((t) => (t.section || 'A') === sectionFilter);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Section Teams</h1>
          <p className="text-body-md text-light-on-surface-variant">
            {reviewer?.assigned_sections?.length
              ? `Assigned sections: ${reviewer.assigned_sections.join(', ')}`
              : 'View permitted section teams.'}
          </p>
        </div>
        <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md self-start">
          <option value="all">All Permitted Sections</option>
          {sections.map((s) => (
            <option key={s} value={s}>Section {s}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((t) => (
          <div key={t.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 shadow-card flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-mono-sm text-light-primary">{t.team_code}</span>
                <span className="text-label-sm px-2 py-0.5 rounded bg-light-surface-container">Sec {t.section || 'A'}</span>
              </div>
              <h2 className="font-headline text-title-md text-light-on-surface mt-2">{t.team_name}</h2>
              <p className="text-body-md text-light-on-surface-variant">{t.department}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/reviewer/evaluation/${t.id}`)}
              className="py-2 rounded border border-light-primary text-light-primary text-label-md hover:bg-light-primary hover:text-light-on-primary transition-colors"
            >
              Open Evaluation
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReviewerSchedulePage() {
  const { user } = useAuth();
  const toast = useToast();
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [allocTypeMap, setAllocTypeMap] = useState<Record<string, 'internal' | 'external'>>({});
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [scheduledDate, setScheduledDate] = useState('');
  const [venue, setVenue] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    Promise.all([
      supabase.from('review_schedules').select('*').order('scheduled_date'),
      supabase.from('reviewer_allocations').select('reviewer_type, team:teams(*)').eq('reviewer_id', user.id),
    ]).then(([sRes, tRes]) => {
      setSchedules(
        ((sRes.data || []) as ReviewSchedule[]).filter(
          (s) =>
            Boolean(s.scheduled_date) &&
            (!s.review_type || s.review_type === 'internal_reviewer' || s.review_type === 'external_reviewer' || s.review_type === 'general')
        )
      );
      const map: Record<string, 'internal' | 'external'> = {};
      const list: Team[] = [];
      ((tRes.data || []) as unknown as Array<{ reviewer_type: 'internal' | 'external'; team: Team | null }>).forEach((r) => {
        if (r.team && r.team.is_finalized) {
          list.push(r.team);
          map[r.team.id] = r.reviewer_type;
        }
      });
      setAllocTypeMap(map);
      const tList = Array.from(new Map(list.map((t) => [t.id, t])).values());
      setTeams(tList);
      if (!selectedTeamId && tList.length) setSelectedTeamId(tList[0].id);
      setLoading(false);
    });
  }, [selectedTeamId, user]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduledDate) {
      toast.error('Date Required', 'Select a date before scheduling a review.');
      return;
    }
    const team = teams.find((t) => t.id === selectedTeamId);
    const revKind = allocTypeMap[selectedTeamId] === 'external' ? 'external_reviewer' : 'internal_reviewer';
    const revLabel = revKind === 'external_reviewer' ? 'External Reviewer' : 'Internal Reviewer';
    setSaving(true);
    const { error } = await supabase.from('review_schedules').insert({
      stage,
      title: `${revLabel} Stage ${stage} — ${team?.team_code || 'Allotted Team'}`,
      scheduled_date: scheduledDate,
      start_time: '09:30:00',
      end_time: '16:30:00',
      venue: venue.trim() || 'TBA',
      review_type: revKind,
      team_id: team?.id || null,
      created_by: user?.id,
    });
    if (!error && team) {
      await supabase.from('notifications').insert({
        title: `Reviewer Scheduled Stage ${stage} Review`,
        message: `${team.team_code} review scheduled on ${scheduledDate} at ${venue.trim() || 'TBA'}.`,
        category: 'review',
        target_role: 'student',
        target_team_id: team.id,
        created_by: user?.id,
      });
    }
    setSaving(false);
    if (error) toast.error('Schedule Failed', error.message);
    else {
      toast.success('Review Scheduled');
      setScheduledDate('');
      setVenue('');
      load();
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Review Schedule</h1>
        <p className="text-body-md text-[#6B6370]">Schedule reviews for your allotted teams (date required) and view official slots.</p>
      </div>

      <form onSubmit={handleSchedule} className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div className="flex flex-col gap-1">
          <label className="text-label-sm text-[#3B0764]">Team</label>
          <select value={selectedTeamId} onChange={(e) => setSelectedTeamId(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-light-surface text-body-md">
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.team_code}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-label-sm text-[#3B0764]">Stage</label>
          <select value={stage} onChange={(e) => setStage(Number(e.target.value) as 0 | 1 | 2 | 3)} className="px-3 py-2 rounded-lg border border-light-outline-variant bg-light-surface text-body-md">
            <option value={0}>0th Review</option>
            <option value={1}>1st Review</option>
            <option value={2}>2nd Review</option>
            <option value={3}>3rd Review</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-label-sm text-[#A16207]">Review Date *</label>
          <input type="date" required value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-label-sm text-[#3B0764]">Venue / Link</label>
          <input type="text" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Hall / Meet link" className="px-3 py-2 rounded-lg border border-light-outline-variant text-body-md" />
        </div>
        <button type="submit" disabled={saving || teams.length === 0} className="py-2.5 px-4 rounded-full bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] disabled:opacity-50">
          {saving ? 'Saving...' : 'Schedule Review'}
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {schedules.map((s) => (
          <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-label-sm font-bold">Stage {s.stage}</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#F3E8FF] text-[#681B91] text-label-sm font-semibold">
                  {s.review_type === 'external_reviewer'
                    ? 'External Reviewer'
                    : s.review_type === 'internal_reviewer'
                      ? 'Internal Reviewer'
                      : 'General Review'}
                </span>
              </div>
              <StatusBadge status={s.status} />
            </div>
            <h2 className="font-headline text-title-md text-[#3B0764] mt-1">{s.title}</h2>
            <p className="text-body-md text-[#6B6370]">{s.description}</p>
            <p className="text-label-md text-[#A16207] flex items-center gap-1.5 mt-1">
              <Calendar className="w-4 h-4 text-light-primary" />
              {format(new Date(s.scheduled_date), 'dd MMM yyyy')} &bull; <span className="text-[#6B6370]">{s.venue || 'TBA'}</span>
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReviewerSelectionPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [activeStages, setActiveStages] = useState<Array<0 | 1 | 2 | 3>>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    Promise.all([
      supabase.from('reviewer_allocations').select('team:teams(*)').eq('reviewer_id', user.id),
      supabase.from('review_marks').select('*').eq('evaluator_id', user.id),
      supabase.from('review_schedules').select('*').order('stage'),
    ]).then(([tRes, mRes, sRes]) => {
      const list = ((tRes.data || []) as unknown as Array<{ team: Team | null }>)
        .map((r) => r.team)
        .filter((t): t is Team => Boolean(t && t.is_finalized));
      setTeams(Array.from(new Map(list.map((t) => [t.id, t])).values()));
      setMarks((mRes.data || []) as ReviewMarks[]);
      const dueStages = Array.from(
        new Set(
          ((sRes.data || []) as ReviewSchedule[])
            .filter(
              (s) =>
                Boolean(s.scheduled_date) &&
                s.status !== 'cancelled' &&
                (!s.review_type || s.review_type === 'internal_reviewer' || s.review_type === 'external_reviewer' || s.review_type === 'general') &&
                (s.scheduled_date <= todayStr || s.status === 'ongoing' || s.status === 'completed')
            )
            .map((s) => s.stage)
        )
      ).sort((a, b) => a - b) as Array<0 | 1 | 2 | 3>;
      setActiveStages(dueStages);
      if (dueStages.length > 0) setStage(dueStages[0]);
      setLoading(false);
    });
  }, [user]);

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Review Selection</h1>
          <p className="text-body-md text-[#6B6370]">Select an active scheduled review stage to view eligible teams and evaluation status.</p>
        </div>
        {activeStages.length > 0 && (
          <select value={stage} onChange={(e) => setStage(Number(e.target.value) as 0 | 1 | 2 | 3)} className="px-3.5 py-2 rounded-lg border border-light-outline-variant bg-white text-body-md self-start">
            {activeStages.map((st) => (
              <option key={st} value={st}>
                {st === 0 ? '0th Review (Max 25)' : st === 1 ? '1st Review (Max 50)' : st === 2 ? '2nd Review (Max 50)' : '3rd Review (Max 50)'}
              </option>
            ))}
          </select>
        )}
      </div>

      {activeStages.length === 0 ? (
        <div className="bg-white border border-[#E5E0EB] rounded-xl p-6 text-body-md text-[#6B6370]">
          No review stage has reached its scheduled date yet. Future reviews (Review 1, 2, 3) unlock on their scheduled review date.
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {teams.map((t) => {
          const m = marks.find((x) => x.team_id === t.id && x.stage === stage);
          return (
            <div key={t.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 shadow-card flex items-center justify-between gap-3">
              <div>
                <span className="font-mono text-mono-sm text-light-primary">{t.team_code}</span>
                <p className="text-label-lg text-light-on-surface">{t.team_name}</p>
                <div className="mt-1">
                  <StatusBadge status={m?.is_submitted ? (m.is_finalized ? 'finalized' : 'submitted') : 'pending'} label={m ? `${m.total_marks}/${m.max_marks}` : 'Pending'} />
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/reviewer/evaluation/${t.id}`)}
                className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary text-label-md hover:bg-[#521373] inline-flex items-center gap-1.5"
              >
                <ClipboardCheck className="w-4 h-4" /> Evaluate
              </button>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
}

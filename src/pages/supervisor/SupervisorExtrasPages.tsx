import React, { useEffect, useState } from 'react';
import { Eye, Download, Calendar } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getSignedFileUrl } from '@/services/storageService';
import { exportToCsv, exportToExcel, exportPrintPdf } from '@/services/exportService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PdfPreviewModal } from '@/components/ui/Modal';
import { LoadingState, EmptyState } from '@/components/ui/EmptyState';
import type { Team, SdgSubmission, Publication, ReviewMarks, AttendanceRecord, ReviewSchedule, Meeting } from '@/types/database';

export function SupervisorSdgPublicationsPage() {
  const { faculty } = useAuth();
  const toast = useToast();
  const [sdgs, setSdgs] = useState<SdgSubmission[]>([]);
  const [pubs, setPubs] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!faculty) {
        setLoading(false);
        return;
      }
      const { data: allocs } = await supabase.from('supervisor_allocations').select('team_id').eq('faculty_id', faculty.id);
      const ids = ((allocs || []) as Array<{ team_id: string }>).map((a) => a.team_id);
      if (ids.length) {
        const [sdgRes, pubRes] = await Promise.all([
          supabase.from('sdg_submissions').select('*, team:teams(*)').in('team_id', ids),
          supabase.from('publications').select('*, team:teams(*)').in('team_id', ids),
        ]);
        setSdgs((sdgRes.data || []) as SdgSubmission[]);
        setPubs((pubRes.data || []) as Publication[]);
      }
      setLoading(false);
    };
    load();
  }, [faculty]);

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">SDG &amp; Publications</h1>
        <p className="text-body-md text-light-on-surface-variant">Track SDG alignment records and research publications from your teams.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-light-on-surface">SDG Submissions ({sdgs.length})</h2>
          {sdgs.length === 0 ? (
            <p className="text-body-md text-light-on-surface-variant">No SDG submissions yet.</p>
          ) : (
            sdgs.map((s) => (
              <div key={s.id} className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-mono-sm text-light-primary">{s.team?.team_code}</span>
                  <StatusBadge status={s.status} />
                </div>
                <p className="text-label-lg text-light-on-surface">{s.sdg_title}</p>
                <p className="text-body-md text-light-on-surface-variant">{s.description}</p>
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
                    className="self-start inline-flex items-center gap-1 text-label-md text-light-primary hover:underline"
                  >
                    <Eye className="w-4 h-4" /> Preview Document
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-3">
          <h2 className="font-headline text-title-md text-light-on-surface">Publications ({pubs.length})</h2>
          {pubs.length === 0 ? (
            <p className="text-body-md text-light-on-surface-variant">No publications submitted yet.</p>
          ) : (
            pubs.map((p) => (
              <div key={p.id} className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-mono-sm text-light-primary">{p.team?.team_code}</span>
                  <StatusBadge status={p.status} />
                </div>
                <p className="text-label-lg text-light-on-surface">{p.title}</p>
                <p className="text-body-md text-light-on-surface-variant">{p.venue} &bull; {p.publication_type}</p>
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
                    className="self-start inline-flex items-center gap-1 text-label-md text-light-primary hover:underline"
                  >
                    <Eye className="w-4 h-4" /> Preview Proof
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Supporting Document" url={previewUrl} />
    </div>
  );
}

export function SupervisorReportsPage() {
  const { faculty } = useAuth();
  const [teams, setTeams] = useState<Team[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [teamFilter, setTeamFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!faculty) {
        setLoading(false);
        return;
      }
      const { data: allocs } = await supabase.from('supervisor_allocations').select('team:teams(*)').eq('faculty_id', faculty.id);
      const teamList = ((allocs || []) as unknown as Array<{ team: Team }>).map((a) => a.team).filter(Boolean);
      setTeams(teamList);
      const ids = teamList.map((t) => t.id);
      if (ids.length) {
        const [mRes, aRes] = await Promise.all([
          supabase.from('review_marks').select('*, team:teams(*)').in('team_id', ids),
          supabase.from('attendance').select('*, team:teams(*), student:students(register_number, profile:profiles(full_name))').in('team_id', ids),
        ]);
        setMarks((mRes.data || []) as ReviewMarks[]);
        setAttendance((aRes.data || []) as AttendanceRecord[]);
      }
      setLoading(false);
    };
    load();
  }, [faculty]);

  if (loading) return <LoadingState />;

  const filteredMarks = marks.filter((m) => {
    if (teamFilter !== 'all' && m.team_id !== teamFilter) return false;
    if (stageFilter !== 'all' && String(m.stage) !== stageFilter) return false;
    return true;
  });
  const filteredAtt = attendance.filter((a) => teamFilter === 'all' || a.team_id === teamFilter);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Reports &amp; Export</h1>
          <p className="text-body-md text-[#6B6370]">Filter by team or review stage and export aligned Excel or PDF reports.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-md text-[#3B0764]"
          >
            <option value="all">All Teams ({teams.length})</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.team_code} — {t.team_name}
              </option>
            ))}
          </select>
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
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-headline text-title-md text-[#3B0764]">Supervisor Marks Report</h2>
            <p className="text-body-md text-[#6B6370] mt-1">{filteredMarks.length} evaluation record(s) matching filters.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={filteredMarks.length === 0}
              onClick={() =>
                exportToExcel(
                  'supervisor-marks-report',
                  'Supervisor Marks Report',
                  ['Team Code', 'Team Name', 'Stage', 'Role', 'Total Marks', 'Max Marks', 'Status'],
                  filteredMarks.map((m) => [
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
              className="px-3.5 py-2 rounded-full border border-[#681B91] text-label-md font-semibold text-[#681B91] hover:bg-[#FAF5FF] inline-flex items-center gap-1.5 disabled:opacity-45"
            >
              <Download className="w-4 h-4" /> Export Excel
            </button>
            <button
              type="button"
              disabled={filteredMarks.length === 0}
              onClick={() =>
                exportPrintPdf(
                  'Supervisor Marks Report',
                  `Filtered Records (${filteredMarks.length})`,
                  ['Team Code', 'Team Name', 'Stage', 'Role', 'Score', 'Status'],
                  filteredMarks.map((m) => [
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

        <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-headline text-title-md text-[#3B0764]">Attendance Report</h2>
            <p className="text-body-md text-[#6B6370] mt-1">{filteredAtt.length} student attendance log(s) matching filters.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={filteredAtt.length === 0}
              onClick={() =>
                exportToExcel(
                  'supervisor-attendance-report',
                  'Supervisor Attendance Report',
                  ['Date', 'Team Code', 'Register No', 'Student Name', 'Status'],
                  filteredAtt.map((a) => [
                    a.attendance_date,
                    a.team?.team_code || '',
                    a.student?.register_number || '',
                    a.student?.profile?.full_name || '',
                    a.status.toUpperCase(),
                  ])
                )
              }
              className="px-3.5 py-2 rounded-full border border-[#681B91] text-label-md font-semibold text-[#681B91] hover:bg-[#FAF5FF] inline-flex items-center gap-1.5 disabled:opacity-45"
            >
              <Download className="w-4 h-4" /> Export Excel
            </button>
            <button
              type="button"
              disabled={filteredAtt.length === 0}
              onClick={() =>
                exportPrintPdf(
                  'Supervisor Attendance Report',
                  `Attendance Logs (${filteredAtt.length})`,
                  ['Date', 'Team Code', 'Register No', 'Student Name', 'Status'],
                  filteredAtt.map((a) => [
                    a.attendance_date,
                    a.team?.team_code || '',
                    a.student?.register_number || '',
                    a.student?.profile?.full_name || '',
                    a.status.toUpperCase(),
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
    </div>
  );
}

export function SupervisorCalendarPage() {
  const { faculty } = useAuth();
  const [schedules, setSchedules] = useState<ReviewSchedule[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const schRes = await supabase.from('review_schedules').select('*').order('scheduled_date');
      setSchedules((schRes.data || []) as ReviewSchedule[]);
      if (faculty) {
        const { data: allocs } = await supabase.from('supervisor_allocations').select('team_id').eq('faculty_id', faculty.id);
        const ids = ((allocs || []) as Array<{ team_id: string }>).map((a) => a.team_id);
        if (ids.length) {
          const { data: mData } = await supabase.from('meetings').select('*').in('team_id', ids).order('meeting_date');
          setMeetings((mData || []) as Meeting[]);
        }
      }
      setLoading(false);
    };
    load();
  }, [faculty]);

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Supervisor Calendar</h1>
        <p className="text-body-md text-light-on-surface-variant">Upcoming review schedules, team meetings, and academic milestones.</p>
      </div>

      {schedules.length === 0 && meetings.length === 0 ? (
        <EmptyState icon={Calendar} title="No Upcoming Events" description="Review schedules and meetings will appear here." />
      ) : (
        <div className="flex flex-col gap-3">
          {schedules.map((s) => (
            <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex items-center justify-between gap-3">
              <div>
                <span className="font-mono text-mono-sm text-light-primary">Review Stage {s.stage}</span>
                <p className="text-label-lg text-light-on-surface mt-0.5">{s.title}</p>
                <p className="text-body-md text-light-on-surface-variant">{format(new Date(s.scheduled_date), 'dd MMM yyyy')} &bull; {s.venue || 'TBA'}</p>
              </div>
              <StatusBadge status={s.status} />
            </div>
          ))}
          {meetings.map((m) => (
            <div key={m.id} className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-4 flex items-center justify-between gap-3">
              <div>
                <span className="font-mono text-mono-sm text-light-secondary">Team Meeting</span>
                <p className="text-label-lg text-light-on-surface mt-0.5">{m.title}</p>
                <p className="text-body-md text-light-on-surface-variant">{format(new Date(m.meeting_date), 'dd MMM yyyy, hh:mm a')}</p>
              </div>
              <StatusBadge status={m.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Award, Download, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { REVIEW_CRITERIA_MAP } from '@/lib/validation';
import { exportToExcel, exportPrintPdf } from '@/services/exportService';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { ReviewMarks, Team, TeamMemberWithStudent } from '@/types/database';

interface TeamMarksOverviewViewProps {
  teams: Team[];
  title: string;
  subtitle: string;
}

const SHORT_COL_LABELS: Record<string, string> = {
  novelty: 'NOV',
  abstract: 'ABS',
  sdg: 'SDG',
  feasibility: 'FEAS',
  proposed_methodology: 'METH',
  background: 'BG',
  literature_survey: 'LIT',
  reference_paper: 'REF',
};

export function TeamMarksOverviewView({ teams, title, subtitle }: TeamMarksOverviewViewProps) {
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [sectionFilter, setSectionFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);
  const [marks, setMarks] = useState<ReviewMarks[]>([]);
  const [supMap, setSupMap] = useState<Record<string, string>>({});
  const [revMap, setRevMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const tIds = teams.map((t) => t.id);
    if (tIds.length === 0) {
      setMembers([]);
      setMarks([]);
      setLoading(false);
      return;
    }
    const [memRes, mRes, sRes, rRes] = await Promise.all([
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))').in('team_id', tIds),
      supabase.from('review_marks').select('*').in('team_id', tIds).eq('stage', stage),
      supabase.from('supervisor_allocations').select('team_id, faculty:faculty(profile:profiles(full_name))').in('team_id', tIds),
      supabase.from('reviewer_allocations').select('team_id, reviewer_profile:profiles!reviewer_allocations_reviewer_id_fkey(full_name)').in('team_id', tIds).eq('reviewer_type', 'internal'),
    ]);

    const sMap: Record<string, string> = {};
    ((sRes.data || []) as unknown as Array<{ team_id: string; faculty?: { profile?: { full_name?: string } } }>).forEach((r) => {
      if (r.faculty?.profile?.full_name) sMap[r.team_id] = r.faculty.profile.full_name;
    });
    const rMap: Record<string, string> = {};
    ((rRes.data || []) as unknown as Array<{ team_id: string; reviewer_profile?: { full_name?: string } }>).forEach((r) => {
      if (r.reviewer_profile?.full_name) rMap[r.team_id] = r.reviewer_profile.full_name;
    });

    setSupMap(sMap);
    setRevMap(rMap);
    setMembers((memRes.data || []) as TeamMemberWithStudent[]);
    setMarks((mRes.data || []) as ReviewMarks[]);
    setLoading(false);
  }, [teams, stage]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['review_marks', 'team_members', 'supervisor_allocations', 'reviewer_allocations'], load);

  const criteria = REVIEW_CRITERIA_MAP[stage] || [];

  const rows = useMemo(() => {
    const teamMap = new Map(teams.map((t) => [t.id, t]));
    const q = search.trim().toLowerCase();

    return members
      .map((mem) => {
        const team = teamMap.get(mem.team_id);
        if (!team) return null;
        if (sectionFilter !== 'all' && (team.section || 'A') !== sectionFilter) return null;

        const studentName = mem.student?.profile?.full_name || 'Student';
        const regNo = mem.student?.register_number || '—';
        if (q) {
          const hit =
            team.team_code.toLowerCase().includes(q) ||
            team.team_name.toLowerCase().includes(q) ||
            studentName.toLowerCase().includes(q) ||
            regNo.toLowerCase().includes(q);
          if (!hit) return null;
        }

        const pickMark = (role: 'supervisor' | 'internal_reviewer') =>
          marks.find((m) => m.team_id === team.id && m.evaluator_role === role && m.student_id === mem.student_id) ||
          marks.find((m) => m.team_id === team.id && m.evaluator_role === role && !m.student_id);

        const supMark = pickMark('supervisor');
        const revMark = pickMark('internal_reviewer');
        const supTot = supMark?.total_marks ?? 0;
        const revTot = revMark?.total_marks ?? 0;
        const hasAny = Boolean(supMark || revMark);
        const avg = supMark && revMark ? ((supTot + revTot) / 2).toFixed(2) : hasAny ? (supMark ? supTot : revTot).toFixed(2) : '0.00';

        return {
          key: `${team.id}-${mem.student_id}`,
          teamCode: team.team_code,
          section: team.section || 'A',
          studentName,
          regNo,
          supervisorName: supMap[team.id] || 'Unassigned',
          reviewerName: revMap[team.id] || 'Unassigned',
          supMark,
          revMark,
          supTot,
          revTot,
          avg,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .sort((a, b) => a.teamCode.localeCompare(b.teamCode) || a.regNo.localeCompare(b.regNo));
  }, [teams, members, marks, supMap, revMap, sectionFilter, search]);

  if (loading) return <LoadingState message="Loading team-wise member marks..." />;

  const headers = [
    'TEAM',
    'STUDENT',
    'REG NO',
    'SUPERVISOR',
    'ASSIGNED REVIEWER',
    ...criteria.map((c) => `SUP ${SHORT_COL_LABELS[c.key] || c.key.toUpperCase()}`),
    'SUP TOT',
    ...criteria.map((c) => `REV ${SHORT_COL_LABELS[c.key] || c.key.toUpperCase()}`),
    'REV TOT',
    'AVERAGE',
  ];

  const exportRows = rows.map((r) => [
    r.teamCode,
    r.studentName,
    r.regNo,
    r.supervisorName,
    r.reviewerName,
    ...criteria.map((c) => Number(r.supMark?.criteria_scores?.[c.key] ?? 0)),
    r.supTot,
    ...criteria.map((c) => Number(r.revMark?.criteria_scores?.[c.key] ?? 0)),
    r.revTot,
    r.avg,
  ]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">{title}</h1>
          <p className="text-body-md text-[#6B6370]">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => exportToExcel(`marks_overview_stage_${stage}`, `Stage ${stage} Marks Overview`, headers, exportRows)}
            className="px-3.5 py-2 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => exportPrintPdf(`Stage ${stage} Team Marks Overview`, `Team ID Order (${rows.length} Students)`, headers, exportRows)}
            className="px-3.5 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 shadow-card flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {([0, 1, 2, 3] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStage(st)}
              className={`px-3.5 py-1.5 rounded-full text-label-md font-semibold transition-colors ${
                stage === st ? 'bg-[#681B91] text-white' : 'bg-[#F3ECF8] text-[#5B1682] hover:bg-[#EFE2FA]'
              }`}
            >
              {st === 0 ? '0th Review' : `${st}${st === 1 ? 'st' : st === 2 ? 'nd' : 'rd'} Review`}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team, student, reg no..."
              className="pl-9 pr-3 py-1.5 rounded-lg border border-[#D9D2E3] text-body-sm text-[#3B0764] focus:outline-none focus:border-[#681B91]"
            />
          </div>
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[#D9D2E3] bg-white text-body-sm text-[#3B0764]"
          >
            <option value="all">All Sections</option>
            {['A', 'B', 'C', 'D', 'E'].map((s) => (
              <option key={s} value={s}>Section {s}</option>
            ))}
          </select>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={Award} title="No Team Member Marks" description="No assigned team members match your filters." />
      ) : (
        <div className="bg-white border border-[#E5E0EB] rounded-2xl shadow-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF8FC] border-b border-[#E5E0EB] text-[11px] font-bold uppercase tracking-wider text-[#6B6370]">
                <th rowSpan={2} className="px-3.5 py-2.5 align-bottom">Team</th>
                <th rowSpan={2} className="px-3.5 py-2.5 align-bottom">Student</th>
                <th rowSpan={2} className="px-3.5 py-2.5 align-bottom">Reg No</th>
                <th rowSpan={2} className="px-3.5 py-2.5 align-bottom">Supervisor</th>
                <th rowSpan={2} className="px-3.5 py-2.5 align-bottom">Assigned Reviewer</th>
                <th colSpan={criteria.length + 1} className="px-3 py-2 text-center border-l border-[#E5E0EB] text-[#3B0764]">
                  Supervisor Marks
                </th>
                <th colSpan={criteria.length + 1} className="px-3 py-2 text-center border-l border-[#E5E0EB] text-[#3B0764]">
                  Reviewer Marks
                </th>
                <th colSpan={1} className="px-3 py-2 text-center border-l border-[#E5E0EB] text-[#3B0764]">
                  Average
                </th>
              </tr>
              <tr className="bg-[#FAF8FC] border-b border-[#E5E0EB] text-[10px] font-semibold uppercase text-[#6B6370]">
                {criteria.map((c) => (
                  <th key={`sh-${c.key}`} className="px-2 py-1.5 text-center border-l border-[#E5E0EB]/60">
                    {SHORT_COL_LABELS[c.key] || c.key}
                  </th>
                ))}
                <th className="px-2.5 py-1.5 text-center text-[#681B91] font-bold">TOT</th>
                {criteria.map((c) => (
                  <th key={`rh-${c.key}`} className="px-2 py-1.5 text-center border-l border-[#E5E0EB]/60">
                    {SHORT_COL_LABELS[c.key] || c.key}
                  </th>
                ))}
                <th className="px-2.5 py-1.5 text-center text-[#681B91] font-bold">TOT</th>
                <th className="px-3 py-1.5 text-center border-l border-[#E5E0EB]/60 text-[#681B91] font-bold">AVG</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEAF4] text-body-sm">
              {rows.map((r) => (
                <tr key={r.key} className="hover:bg-[#FAF5FF]/40">
                  <td className="px-3.5 py-2.5 font-mono text-mono-sm font-bold text-[#681B91] whitespace-nowrap">{r.teamCode}</td>
                  <td className="px-3.5 py-2.5 font-semibold text-[#3B0764] whitespace-nowrap">{r.studentName}</td>
                  <td className="px-3.5 py-2.5 font-mono text-mono-sm text-[#6B6370] whitespace-nowrap">{r.regNo}</td>
                  <td className="px-3.5 py-2.5 text-[#3B0764] whitespace-nowrap">{r.supervisorName}</td>
                  <td className="px-3.5 py-2.5 text-[#3B0764] whitespace-nowrap">{r.reviewerName}</td>
                  {criteria.map((c) => (
                    <td key={`s-${r.key}-${c.key}`} className="px-2 py-2.5 text-center font-mono text-[#3B0764] border-l border-[#F3EFF6]">
                      {Number(r.supMark?.criteria_scores?.[c.key] ?? 0)}
                    </td>
                  ))}
                  <td className="px-2.5 py-2.5 text-center font-mono font-bold text-[#681B91]">{r.supTot}</td>
                  {criteria.map((c) => (
                    <td key={`rv-${r.key}-${c.key}`} className="px-2 py-2.5 text-center font-mono text-[#3B0764] border-l border-[#F3EFF6]">
                      {Number(r.revMark?.criteria_scores?.[c.key] ?? 0)}
                    </td>
                  ))}
                  <td className="px-2.5 py-2.5 text-center font-mono font-bold text-[#681B91]">{r.revTot}</td>
                  <td className="px-3 py-2.5 text-center font-mono font-bold text-[#681B91] border-l border-[#F3EFF6]">{r.avg}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

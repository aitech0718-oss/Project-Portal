import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Users, Search, Download, LayoutGrid, List, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useAssignedTeamIds } from '@/hooks/useAssignedTeamIds';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { exportToExcel, exportPrintPdf } from '@/services/exportService';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { StudentRecord, Team, TeamMemberWithStudent } from '@/types/database';

interface StudentTeamRow {
  student: StudentRecord;
  team: Team | null;
  isLeader: boolean;
  hasTeam: boolean;
}

export function StudentTeamStatusPage() {
  const { user } = useAuth();
  const { isCoordinatorScoped, assignedTeamIds, loading: scopeLoading } = useAssignedTeamIds();
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);
  const [mySections, setMySections] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'formed' | 'unformed'>('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (scopeLoading) return;
    const [sRes, tRes, tmRes, secRes] = await Promise.all([
      supabase.from('students').select('*, profile:profiles(*)').order('register_number'),
      supabase.from('teams').select('*').order('team_code'),
      supabase.from('team_members').select('*'),
      isCoordinatorScoped && user
        ? supabase.from('coordinator_sections').select('section').eq('coordinator_id', user.id)
        : Promise.resolve({ data: [] }),
    ]);

    setStudents((sRes.data || []) as StudentRecord[]);
    setTeams((tRes.data || []) as Team[]);
    setMembers((tmRes.data || []) as TeamMemberWithStudent[]);
    const secs = ((secRes.data || []) as Array<{ section: string }>).map((r) => r.section);
    setMySections(secs);
    setLoading(false);
  }, [scopeLoading, isCoordinatorScoped, user]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['students', 'teams', 'team_members', 'coordinator_sections'], load);

  const rows: StudentTeamRow[] = useMemo(() => {
    const teamMap = new Map(teams.map((t) => [t.id, t]));
    const memMap = new Map(members.map((m) => [m.student_id, m]));
    const allowedTeamSet = new Set(assignedTeamIds || []);

    return students
      .filter((s) => {
        if (!isCoordinatorScoped) return true;
        const mem = memMap.get(s.id);
        if (mem && allowedTeamSet.has(mem.team_id)) return true;
        if (mySections.length > 0) return mySections.includes(s.section || 'A');
        return false;
      })
      .map((s) => {
        const mem = memMap.get(s.id);
        const team = mem ? teamMap.get(mem.team_id) || null : null;
        return {
          student: s,
          team,
          isLeader: Boolean(mem?.is_leader),
          hasTeam: Boolean(team),
        };
      })
      .sort((a, b) => (a.student.register_number || '').localeCompare(b.student.register_number || ''));
  }, [students, teams, members, isCoordinatorScoped, assignedTeamIds, mySections]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === 'formed' && !r.hasTeam) return false;
      if (statusFilter === 'unformed' && r.hasTeam) return false;
      if (sectionFilter !== 'all' && (r.student.section || 'A') !== sectionFilter) return false;
      if (q) {
        const name = (r.student.profile?.full_name || '').toLowerCase();
        const reg = (r.student.register_number || '').toLowerCase();
        const tc = (r.team?.team_code || '').toLowerCase();
        const tn = (r.team?.team_name || '').toLowerCase();
        if (!name.includes(q) && !reg.includes(q) && !tc.includes(q) && !tn.includes(q)) return false;
      }
      return true;
    });
  }, [rows, statusFilter, sectionFilter, search]);

  if (scopeLoading || loading) return <LoadingState message="Loading student team formation status..." />;

  const formedCount = rows.filter((r) => r.hasTeam).length;
  const unformedCount = rows.length - formedCount;

  const headers = ['Register No', 'Student Name', 'Section', 'Team Status', 'Team Code', 'Team Name', 'Role'];
  const exportData = filtered.map((r) => [
    r.student.register_number || '—',
    r.student.profile?.full_name || 'Student',
    r.student.section || 'A',
    r.hasTeam ? 'Team Formed' : 'Not in Team',
    r.team?.team_code || '—',
    r.team?.team_name || '—',
    r.hasTeam ? (r.isLeader ? 'Leader' : 'Member') : '—',
  ]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Student Team Status</h1>
          <p className="text-body-md text-[#6B6370]">
            All students in Roll Number order showing team formation status and assigned team.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportToExcel('student_team_status', 'Student Team Formation Status', headers, exportData)}
            className="px-3.5 py-2 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportPrintPdf(
                'Student Team Formation Status',
                `Roll Number Order (${filtered.length} Students)`,
                headers,
                exportData
              )
            }
            className="px-3.5 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* Summary Pills + Filters + View Mode */}
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 shadow-card flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-[#F3EFF6] text-[#3B0764] text-label-sm font-bold">
              Total: {rows.length}
            </span>
            <span className="px-3 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-label-sm font-bold inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Team Formed: {formedCount}
            </span>
            <span className="px-3 py-1 rounded-full bg-[#FEF3C7] text-[#B45309] text-label-sm font-bold inline-flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" /> Not in Team: {unformedCount}
            </span>
          </div>
          <div className="inline-flex bg-[#F3ECF8] p-1 rounded-full">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1 rounded-full text-label-sm font-bold inline-flex items-center gap-1 transition-colors ${
                viewMode === 'table' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
              }`}
            >
              <List className="w-3.5 h-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-3 py-1 rounded-full text-label-sm font-bold inline-flex items-center gap-1 transition-colors ${
                viewMode === 'cards' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Cards
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by roll number, name, or team..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D9D2E3] text-body-sm text-[#3B0764] focus:outline-none focus:border-[#681B91]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'formed' | 'unformed')}
            className="px-3 py-2 rounded-lg border border-[#D9D2E3] bg-white text-body-sm text-[#3B0764]"
          >
            <option value="all">All Statuses</option>
            <option value="formed">Team Formed Only</option>
            <option value="unformed">Not in Team Only</option>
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
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Users} title="No Students Found" description="No students match your current filter." />
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((r) => (
            <div key={r.student.id} className="bg-white border border-[#E5E0EB] rounded-2xl p-4 shadow-card flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] font-mono text-mono-sm font-bold">
                    {r.student.register_number}
                  </span>
                  <span className="text-label-sm font-bold text-[#6B6370]">Sec {r.student.section || 'A'}</span>
                </div>
                <p className="text-label-lg font-bold text-[#3B0764] mt-2">
                  {r.student.profile?.full_name || 'Student'}
                </p>
                <p className="text-body-sm text-[#6B6370] truncate">{r.student.profile?.email}</p>
              </div>
              <div className="pt-3 border-t border-[#EFEAF4] flex items-center justify-between gap-2">
                {r.team ? (
                  <div className="min-w-0">
                    <span className="font-mono text-label-sm font-bold text-[#681B91]">{r.team.team_code}</span>
                    <span className="text-body-sm text-[#3B0764] block truncate">
                      {r.team.team_name} ({r.isLeader ? 'Leader' : 'Member'})
                    </span>
                  </div>
                ) : (
                  <span className="text-body-sm text-[#B45309] font-medium">No team joined yet</span>
                )}
                <StatusBadge
                  status={r.hasTeam ? (r.team?.is_finalized ? 'finalized' : 'allocated') : 'pending'}
                  label={r.hasTeam ? 'Team Formed' : 'Not in Team'}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white border border-[#E5E0EB] rounded-2xl shadow-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF8FC] border-b border-[#E5E0EB] text-label-sm text-[#6B6370] uppercase">
                <th className="px-4 py-3">Register No</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Sec</th>
                <th className="px-4 py-3">Team Formation</th>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEAF4] text-body-sm">
              {filtered.map((r) => (
                <tr key={r.student.id} className="hover:bg-[#FAF5FF]/40">
                  <td className="px-4 py-3 font-mono text-mono-sm font-bold text-[#681B91] whitespace-nowrap">
                    {r.student.register_number}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#3B0764]">
                    {r.student.profile?.full_name || 'Student'}
                  </td>
                  <td className="px-4 py-3 font-bold text-[#5B1682]">{r.student.section || 'A'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={r.hasTeam ? (r.team?.is_finalized ? 'finalized' : 'allocated') : 'pending'}
                      label={r.hasTeam ? 'Team Formed' : 'Not in Team'}
                    />
                  </td>
                  <td className="px-4 py-3">
                    {r.team ? (
                      <div>
                        <span className="font-mono font-bold text-[#681B91]">{r.team.team_code}</span>
                        <span className="text-[#6B6370] ml-1.5">— {r.team.team_name}</span>
                      </div>
                    ) : (
                      <span className="text-[#6B6370]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {r.hasTeam ? (
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${r.isLeader ? 'bg-[#EFE2FA] text-[#5B1682]' : 'bg-[#F3EFF6] text-[#6B6370]'}`}>
                        {r.isLeader ? 'Leader' : 'Member'}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

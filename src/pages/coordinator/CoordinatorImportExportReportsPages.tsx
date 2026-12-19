import React, { useState, useEffect } from 'react';
import { Download, UploadCloud, CheckCircle2, AlertCircle } from 'lucide-react';
import * as XLSX from 'xlsx';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { exportToCsv, exportPrintPdf } from '@/services/exportService';
import { LoadingState } from '@/components/ui/EmptyState';

export function CoordinatorReportsAnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({
    allocations: 0,
    supervisors: 0,
    reviewers: 0,
    attendance: 0,
    marks: 0,
    submissions: 0,
    sdg: 0,
    publications: 0,
  });

  useEffect(() => {
    Promise.all([
      supabase.from('project_allocations').select('id', { count: 'exact', head: true }),
      supabase.from('supervisor_allocations').select('id', { count: 'exact', head: true }),
      supabase.from('reviewer_allocations').select('id', { count: 'exact', head: true }),
      supabase.from('attendance').select('id', { count: 'exact', head: true }),
      supabase.from('review_marks').select('id', { count: 'exact', head: true }),
      supabase.from('review_submissions').select('id', { count: 'exact', head: true }),
      supabase.from('sdg_submissions').select('id', { count: 'exact', head: true }),
      supabase.from('publications').select('id', { count: 'exact', head: true }),
    ]).then(([a, s, r, att, m, sub, sdg, pub]) => {
      setCounts({
        allocations: a.count || 0,
        supervisors: s.count || 0,
        reviewers: r.count || 0,
        attendance: att.count || 0,
        marks: m.count || 0,
        submissions: sub.count || 0,
        sdg: sdg.count || 0,
        publications: pub.count || 0,
      });
      setLoading(false);
    });
  }, []);

  if (loading) return <LoadingState />;

  const chartData = [
    { name: 'Projects', count: counts.allocations },
    { name: 'Supervisors', count: counts.supervisors },
    { name: 'Reviewers', count: counts.reviewers },
    { name: 'Submissions', count: counts.submissions },
    { name: 'Marks', count: counts.marks },
    { name: 'SDG', count: counts.sdg },
    { name: 'Publications', count: counts.publications },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Reports &amp; Analytics</h1>
          <p className="text-body-md text-light-on-surface-variant">Institutional analytics and printable reports across all academic workflows.</p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportPrintPdf(
              'Coordinator Academic Summary Report',
              'Project Portal',
              ['Metric', 'Count'],
              Object.entries(counts).map(([k, v]) => [k.toUpperCase(), v])
            )
          }
          className="px-4 py-2 rounded bg-light-primary text-light-on-primary text-label-md inline-flex items-center gap-1.5 self-start"
        >
          <Download className="w-4 h-4" /> Print / Save PDF
        </button>
      </div>

      <div className="bg-light-surface border border-light-outline-variant rounded-xl p-5 sm:p-6 shadow-card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-headline text-title-md text-[#3B0764]">Portal Activity Distribution</h2>
          <span className="px-3 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-label-sm font-bold">Live Counts</span>
        </div>
        <div className="h-72 w-full bg-[#F9F6FB] rounded-xl p-3 border border-light-outline-variant/60">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <defs>
                <linearGradient id="reportGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#681B91" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#9333EA" stopOpacity={0.75} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5DCEB" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#3B0764', fontWeight: 700 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#6B6370' }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: '#EFE2FA', opacity: 0.35 }}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#D0C2D2',
                  borderRadius: '12px',
                  boxShadow: '0 10px 25px -5px rgba(104, 27, 145, 0.12)',
                  fontSize: '13px',
                }}
              />
              <Bar dataKey="count" name="Records" fill="url(#reportGrad)" radius={[6, 6, 0, 0]} maxBarSize={42} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

type ImportKind = 'students' | 'faculty' | 'teams' | 'projects' | 'panel';

export function CoordinatorBulkImportPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [importType, setImportType] = useState<ImportKind>('students');
  const [parsedRows, setParsedRows] = useState<Array<Record<string, string>>>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);

  const downloadTemplate = () => {
    if (importType === 'students') {
      exportToCsv('students_import_template', [
        { register_number: '2116241001001', full_name: 'Abhinav K', email: '2116241001001@rajalakshmi.edu.in', department: 'IT', year: '3', semester: '6', section: 'A', batch: '2024-2028' },
      ]);
    } else if (importType === 'faculty') {
      exportToCsv('faculty_import_template', [
        { employee_id: 'IT001', full_name: 'Dr.A.Kalaivani', email: 'it001@rajalakshmi.edu.in', department: 'IT', designation: 'Professor', max_teams: '5' },
      ]);
    } else if (importType === 'teams') {
      exportToCsv('teams_import_template', [
        { team_code: 'IT-2026-001', team_name: 'Smart Grid Innovators', department: 'IT', section: 'A', is_finalized: 'true' },
      ]);
    } else if (importType === 'projects') {
      exportToCsv('projects_import_template', [
        { project_code: 'PRJ-IT-001', title: 'Zero-Knowledge Campus Access', domain: 'Cybersecurity', sdg_goal: 'SDG 9', description: 'Privacy-preserving campus credential system.', is_exclusive: 'true', max_teams: '1' },
      ]);
    } else {
      exportToCsv('panel_allocation_template', [
        { team_code: 'IT-2026-101', supervisor_employee_id: 'IT001', internal_reviewer_id: 'IT002', external_reviewer_id: 'IT003' },
      ]);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrors([]);
    setParsedRows([]);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

      if (rawRows.length === 0) {
        setErrors(['Uploaded file contains no data rows.']);
        return;
      }

      const keyField =
        importType === 'students'
          ? 'register_number'
          : importType === 'faculty'
            ? 'employee_id'
            : importType === 'teams'
              ? 'team_code'
              : importType === 'projects'
                ? 'project_code'
                : 'team_code';

      const errs: string[] = [];
      const seen = new Set<string>();
      const normalized: Array<Record<string, string>> = [];

      rawRows.forEach((raw, idx) => {
        const row: Record<string, string> = {};
        Object.entries(raw).forEach(([k, v]) => {
          row[k.trim()] = String(v ?? '').trim();
        });
        const idVal = row[keyField];
        if (!idVal) errs.push(`Row ${idx + 2}: Missing "${keyField}".`);
        else if (seen.has(idVal)) errs.push(`Row ${idx + 2}: Duplicate "${keyField}" (${idVal}).`);
        else seen.add(idVal);
        normalized.push(row);
      });

      setErrors(errs);
      setParsedRows(normalized);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Unable to parse CSV/Excel file.']);
    }
  };

  const executeImport = async () => {
    if (!parsedRows.length || errors.length > 0) return;
    setImporting(true);

    try {
      if (importType === 'teams') {
        const payload = parsedRows.map((r, i) => ({
          team_code: r.team_code,
          team_name: r.team_name || r.team_code,
          batch_id: 'IT-2026',
          team_no: i + 1,
          batch_code: r.department || 'IT',
          department: r.department || 'IT',
          section: r.section || 'A',
          is_finalized: String(r.is_finalized).toLowerCase() !== 'false',
          status: 'active',
        }));
        const { error } = await supabase.from('teams').upsert(payload, { onConflict: 'team_code' });
        if (error) throw error;
        toast.success('Teams Imported', `${payload.length} team(s) saved.`);
        setParsedRows([]);
      } else if (importType === 'projects') {
        const payload = parsedRows.map((r, i) => ({
          project_code: r.project_code,
          s_no: i + 1,
          title: r.title || r.project_code,
          domain: r.domain || 'General',
          sdg_goal: r.sdg_goal || null,
          description: r.description || r.title || 'Capstone project',
          is_exclusive: String(r.is_exclusive).toLowerCase() !== 'false',
          max_teams: Number(r.max_teams) || 1,
          status: 'available',
          created_by: user?.id,
        }));
        const { error } = await supabase.from('projects').upsert(payload, { onConflict: 'project_code' });
        if (error) throw error;
        toast.success('Projects Imported', `${payload.length} project(s) saved.`);
        setParsedRows([]);
      } else if (importType === 'panel') {
        const [{ data: tRows }, { data: fRows }] = await Promise.all([
          supabase.from('teams').select('id, team_code, is_finalized'),
          supabase.from('faculty').select('id, user_id, employee_id'),
        ]);
        const teamMap = new Map(((tRows || []) as Array<{ id: string; team_code: string; is_finalized: boolean }>).map((t) => [t.team_code.toUpperCase(), t]));
        const facMap = new Map(((fRows || []) as Array<{ id: string; user_id: string; employee_id: string }>).map((f) => [f.employee_id.toUpperCase(), f]));

        let assignedCount = 0;
        for (const r of parsedRows) {
          const team = teamMap.get(r.team_code.toUpperCase());
          if (!team || !team.is_finalized) continue;
          const sup = r.supervisor_employee_id ? facMap.get(r.supervisor_employee_id.toUpperCase()) : null;
          const intR = r.internal_reviewer_id ? facMap.get(r.internal_reviewer_id.toUpperCase()) : null;
          const extR = r.external_reviewer_id ? facMap.get(r.external_reviewer_id.toUpperCase()) : null;

          if (sup) {
            await supabase.from('supervisor_allocations').upsert({ team_id: team.id, faculty_id: sup.id, assigned_by: user?.id }, { onConflict: 'team_id' });
          }
          if (intR) {
            await supabase.from('reviewer_allocations').upsert({ team_id: team.id, reviewer_id: intR.user_id, reviewer_type: 'internal', assigned_by: user?.id }, { onConflict: 'team_id,reviewer_id,reviewer_type' });
          }
          if (extR) {
            await supabase.from('reviewer_allocations').upsert({ team_id: team.id, reviewer_id: extR.user_id, reviewer_type: 'external', assigned_by: user?.id }, { onConflict: 'team_id,reviewer_id,reviewer_type' });
          }
          assignedCount++;
        }
        toast.success('Bulk Panel Assignment Complete', `Assigned supervisors/reviewers for ${assignedCount} finalized team(s).`);
        setParsedRows([]);
      } else {
        const { error } = await supabase.functions.invoke('bulk-import', {
          body: { type: importType, rows: parsedRows },
        });
        if (error) throw error;
        toast.success('Bulk Import Complete', `${parsedRows.length} ${importType} records imported.`);
        setParsedRows([]);
      }
    } catch (err) {
      toast.error('Import Failed', err instanceof Error ? err.message : 'Unable to import records.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Bulk Import Center</h1>
          <p className="text-body-md text-light-on-surface-variant">
            Import Students, Faculty, Teams, or Projects via CSV / Excel (.xlsx) with validation and preview.
          </p>
        </div>
        <button type="button" onClick={downloadTemplate} className="px-4 py-2 rounded-full border border-light-primary text-light-primary text-label-md hover:bg-light-primary hover:text-light-on-primary transition-colors inline-flex items-center gap-1.5 self-start">
          <Download className="w-4 h-4" /> Download {importType} Template
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {([
          ['students', '1. Students'],
          ['faculty', '2. Faculty'],
          ['teams', '3. Teams'],
          ['projects', '4. Projects'],
          ['panel', '5. Bulk Assign Panel'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setImportType(key);
              setParsedRows([]);
              setErrors([]);
            }}
            className={`px-4 py-2 rounded-full text-label-md transition-colors ${
              importType === key
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
        <label className="border border-dashed border-[#D9D2E3] hover:border-[#681B91] bg-white hover:bg-[#FCFAFE] rounded-xl p-5 cursor-pointer transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EFE2FA] text-[#681B91] flex items-center justify-center shrink-0">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-label-lg text-[#3B0764] font-bold truncate">
                Choose CSV or Excel file for {importType}
              </p>
              <p className="text-body-md text-[#6B6370]">
                Supports <span className="font-mono text-[#5B1682]">.csv</span>, <span className="font-mono text-[#5B1682]">.xlsx</span>, and <span className="font-mono text-[#5B1682]">.xls</span> spreadsheets
              </p>
            </div>
          </div>
          <span className="px-4 py-2 rounded-full bg-white border border-[#E5E0EB] text-label-sm font-bold text-[#681B91] shadow-xs shrink-0 self-start sm:self-center">
            Browse File
          </span>
          <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFile} className="hidden" />
        </label>

        {errors.length > 0 && (
          <div className="rounded-md bg-light-error-container p-3.5 text-light-on-error-container text-body-md">
            <p className="font-bold flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> Validation Errors</p>
            <ul className="list-disc pl-5 mt-1">
              {errors.map((err, i) => <li key={i}>{err}</li>)}
            </ul>
          </div>
        )}

        {parsedRows.length > 0 && (
          <>
            <div className="flex items-center justify-between">
              <p className="text-label-lg text-light-on-surface flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-success" /> Preview ({parsedRows.length} rows)
              </p>
              <button
                type="button"
                disabled={errors.length > 0 || importing}
                onClick={executeImport}
                className="px-4 py-2 rounded-full bg-light-primary text-light-on-primary text-label-md inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <UploadCloud className="w-4 h-4" /> {importing ? 'Importing...' : `Import ${parsedRows.length} ${importType}`}
              </button>
            </div>
            <div className="overflow-x-auto border border-light-outline-variant rounded">
              <table className="w-full text-left border-collapse text-body-md">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    {Object.keys(parsedRows[0]).map((h) => <th key={h} className="px-3 py-2 text-label-md">{h}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/60">
                  {parsedRows.slice(0, 10).map((r, idx) => (
                    <tr key={idx}>
                      {Object.values(r).map((v, i) => <td key={i} className="px-3 py-2">{v}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function CoordinatorBulkExportPage() {
  const toast = useToast();

  const runExport = async (table: string, filename: string) => {
    const { data, error } = await supabase.from(table).select('*');
    if (error) {
      toast.error('Export Failed', error.message);
      return;
    }
    if (!data || data.length === 0) {
      toast.warning('No Records', `No records found in ${table}.`);
      return;
    }
    exportToCsv(filename, data as Array<Record<string, unknown>>);
    toast.success('Export Downloaded', `${filename}.csv`);
  };

  const exports = [
    { label: 'Students Export', table: 'students', file: 'students_export' },
    { label: 'Faculty Export', table: 'faculty', file: 'faculty_export' },
    { label: 'Teams Export', table: 'teams', file: 'teams_export' },
    { label: 'Projects Export', table: 'projects', file: 'projects_export' },
    { label: 'Review Marks Export', table: 'review_marks', file: 'review_marks_export' },
    { label: 'Attendance Export', table: 'attendance', file: 'attendance_export' },
    { label: 'Review Submissions Export', table: 'review_submissions', file: 'review_submissions_export' },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Bulk Export Center</h1>
        <p className="text-body-md text-light-on-surface-variant">Download institutional datasets in CSV/Excel-compatible format.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {exports.map((ex) => (
          <div key={ex.table} className="bg-light-surface border border-light-outline-variant rounded-xl p-5 shadow-card flex flex-col justify-between gap-3">
            <h2 className="font-headline text-title-md text-light-on-surface">{ex.label}</h2>
            <button
              type="button"
              onClick={() => runExport(ex.table, ex.file)}
              className="py-2 px-3.5 rounded-full border border-light-primary text-light-primary text-label-md hover:bg-light-primary hover:text-light-on-primary transition-colors inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" /> Export CSV
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

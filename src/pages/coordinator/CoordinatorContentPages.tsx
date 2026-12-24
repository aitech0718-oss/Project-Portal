import React, { useEffect, useState, useCallback } from 'react';
import { UploadCloud, Trash2, Send, Eye, Activity, UserCheck, CheckCircle2, ShieldAlert, Search, Download, FileSpreadsheet, FileText, LayoutGrid, Table as TableIcon, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react';
import { format, isToday, addDays } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { uploadBucketFile, getSignedFileUrl } from '@/services/storageService';
import { exportToCsv, exportToExcel, exportPrintPdf } from '@/services/exportService';
import { FileUploadField } from '@/components/ui/FileUploadField';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { PdfPreviewModal } from '@/components/ui/Modal';
import { LoadingState } from '@/components/ui/EmptyState';
import type { TemplateItem, SdgSubmission, Publication, NotificationItem, ActivityLog, PortalRole } from '@/types/database';

export function CoordinatorTemplateManagementPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'review' | 'sdg' | 'publication' | 'general'>('review');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('templates').select('*').order('created_at', { ascending: false });
    setTemplates((data || []) as TemplateItem[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !file || !title.trim()) return;
    setUploading(true);
    try {
      const up = await uploadBucketFile('templates', 'official', file);
      const ext = file.name.split('.').pop() || 'pdf';
      const { error } = await supabase.from('templates').insert({
        title: title.trim(),
        description: description.trim() || null,
        category,
        file_name: up.fileName,
        file_path: up.path,
        file_format: ext,
        file_size_bytes: up.size,
        uploaded_by: user.id,
      });
      if (error) throw error;
      toast.success('Template Uploaded');
      setTitle('');
      setDescription('');
      setFile(null);
      load();
    } catch (err) {
      toast.error('Upload Failed', err instanceof Error ? err.message : 'Unable to upload template.');
    } finally {
      setUploading(false);
    }
  };

  const remove = async (id: string) => {
    const { error } = await supabase.from('templates').delete().eq('id', id);
    if (error) toast.error('Delete Failed', error.message);
    else load();
  };

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Template Management</h1>
        <p className="text-body-md text-light-on-surface-variant">Upload and manage official slide decks and report templates for students.</p>
      </div>

      <form onSubmit={upload} className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input type="text" required placeholder="Template Title" value={title} onChange={(e) => setTitle(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
          <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
            <option value="review">Review Presentation</option>
            <option value="sdg">SDG Report</option>
            <option value="publication">Publication Format</option>
            <option value="general">General</option>
          </select>
        </div>
        <input type="text" placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
        <FileUploadField label="Template File" accept=".pdf,.ppt,.pptx,.doc,.docx" maxSizeMb={20} selectedFile={file} onFileSelect={setFile} />
        <button type="submit" disabled={uploading || !file} className="self-end px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg inline-flex items-center gap-2 disabled:opacity-50">
          <UploadCloud className="w-4 h-4" /> {uploading ? 'Uploading...' : 'Upload Template'}
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {templates.map((t) => (
          <div key={t.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex items-center justify-between gap-3">
            <div>
              <span className="text-label-sm uppercase text-light-primary">{t.category} &bull; {t.file_format}</span>
              <p className="text-label-lg text-light-on-surface">{t.title}</p>
              <p className="text-body-md text-light-on-surface-variant">{t.file_name}</p>
            </div>
            <button type="button" onClick={() => remove(t.id)} className="p-2 rounded text-light-error hover:bg-light-error-container" aria-label="Delete template">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CoordinatorSdgManagementPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<SdgSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('sdg_submissions').select('*, team:teams(*)').order('created_at', { ascending: false });
    setItems((data || []) as SdgSubmission[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (id: string, status: SdgSubmission['status']) => {
    const { error } = await supabase.from('sdg_submissions').update({ status, reviewed_by: user?.id }).eq('id', id);
    if (error) toast.error('Update Failed', error.message);
    else {
      toast.success('SDG Status Updated');
      load();
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">SDG Management</h1>
        <p className="text-body-md text-light-on-surface-variant">Review and verify UN SDG alignment submissions across all teams.</p>
      </div>
      <div className="flex flex-col gap-3">
        {items.map((s) => (
          <div key={s.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-mono-sm text-light-primary">{s.team?.team_code}</span>
                <StatusBadge status={s.status} />
              </div>
              <p className="text-label-lg text-light-on-surface mt-1">{s.sdg_title}</p>
              <p className="text-body-md text-light-on-surface-variant mt-0.5">{s.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {s.document_path && (
                <button
                  type="button"
                  onClick={async () => {
                    const url = await getSignedFileUrl('sdg-documents', s.document_path!);
                    setPreviewUrl(url);
                    setPreviewOpen(true);
                  }}
                  className="px-3 py-1.5 rounded border border-light-outline-variant text-label-md text-light-primary inline-flex items-center gap-1"
                >
                  <Eye className="w-4 h-4" /> Doc
                </button>
              )}
              <button type="button" onClick={() => setStatus(s.id, 'verified')} className="px-3 py-1.5 rounded bg-success text-on-success text-label-md">Verify</button>
              <button type="button" onClick={() => setStatus(s.id, 'needs_revision')} className="px-3 py-1.5 rounded bg-warning text-on-warning text-label-md">Needs Revision</button>
            </div>
          </div>
        ))}
      </div>
      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="SDG Document" url={previewUrl} />
    </div>
  );
}

export function CoordinatorPublicationManagementPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('publications').select('*, team:teams(*)').order('created_at', { ascending: false });
    setItems((data || []) as Publication[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (id: string, status: Publication['status']) => {
    const { error } = await supabase.from('publications').update({ status, verified_by: user?.id }).eq('id', id);
    if (error) toast.error('Update Failed', error.message);
    else {
      toast.success('Publication Status Updated');
      load();
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Publication Management</h1>
        <p className="text-body-md text-light-on-surface-variant">Verify research papers, conference proceedings, and proof documents.</p>
      </div>
      <div className="flex flex-col gap-3">
        {items.map((p) => (
          <div key={p.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-mono-sm text-light-primary">{p.team?.team_code}</span>
                <StatusBadge status={p.status} />
              </div>
              <p className="text-label-lg text-light-on-surface mt-1">{p.title}</p>
              <p className="text-body-md text-light-on-surface-variant">{p.authors} &bull; {p.venue}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {p.proof_path && (
                <button
                  type="button"
                  onClick={async () => {
                    const url = await getSignedFileUrl('publication-proofs', p.proof_path!);
                    setPreviewUrl(url);
                    setPreviewOpen(true);
                  }}
                  className="px-3 py-1.5 rounded border border-light-outline-variant text-label-md text-light-primary inline-flex items-center gap-1"
                >
                  <Eye className="w-4 h-4" /> Proof
                </button>
              )}
              <button type="button" onClick={() => setStatus(p.id, 'verified')} className="px-3 py-1.5 rounded bg-success text-on-success text-label-md">Verify</button>
              <button type="button" onClick={() => setStatus(p.id, 'rejected')} className="px-3 py-1.5 rounded bg-light-error text-light-on-error text-label-md">Reject</button>
            </div>
          </div>
        ))}
      </div>
      <PdfPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Publication Proof" url={previewUrl} />
    </div>
  );
}

export function CoordinatorNotificationManagementPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetRole, setTargetRole] = useState<string>('all');
  const [history, setHistory] = useState<NotificationItem[]>([]);

  const load = useCallback(async () => {
    const { data } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(20);
    setHistory((data || []) as NotificationItem[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['notifications'], load);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    const { error } = await supabase.from('notifications').insert({
      title: title.trim(),
      message: message.trim(),
      category: 'announcement',
      target_role: targetRole === 'all' ? null : (targetRole as PortalRole),
      created_by: user?.id,
    });
    if (error) toast.error('Send Failed', error.message);
    else {
      toast.success('Announcement Sent');
      window.dispatchEvent(new Event('portal:data-updated'));
      setTitle('');
      setMessage('');
      load();
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Notification Management</h1>
        <p className="text-body-md text-[#6B6370]">Broadcast announcements to specific roles or the entire portal.</p>
      </div>

      <form onSubmit={send} className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input type="text" required placeholder="Announcement Title" value={title} onChange={(e) => setTitle(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-[#D9D2E3] text-body-md" />
          <select value={targetRole} onChange={(e) => setTargetRole(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-[#D9D2E3] bg-white text-body-md">
            <option value="all">All Roles</option>
            <option value="student">Students Only</option>
            <option value="supervisor">Supervisors Only</option>
            <option value="reviewer">Reviewers Only</option>
            <option value="coordinator">Coordinators Only</option>
          </select>
        </div>
        <textarea rows={3} required placeholder="Announcement message..." value={message} onChange={(e) => setMessage(e.target.value)} className="px-3.5 py-2.5 rounded-lg border border-[#D9D2E3] text-body-md" />
        <button type="submit" className="self-end px-5 py-2.5 rounded-full bg-[#681B91] text-white text-label-lg font-semibold hover:bg-[#521373] inline-flex items-center gap-2">
          <Send className="w-4 h-4" /> Send Notification
        </button>
      </form>

      <div className="flex flex-col gap-2.5">
        {history.map((n) => (
          <div key={n.id} className="bg-white border border-[#E5E0EB] rounded-xl p-4 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <p className="text-label-lg font-semibold text-[#3B0764]">{n.title}</p>
              <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-[11px] font-bold uppercase shrink-0">
                {n.target_role || 'All Roles'}
              </span>
            </div>
            <p className="text-body-md text-[#6B6370] mt-1">{n.message}</p>
            <p className="text-label-sm text-[#6B6370] mt-1.5">{format(new Date(n.created_at), 'dd MMM yyyy, hh:mm a')}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

type LogCategory =
  | 'All Activities'
  | 'Authentication'
  | 'Role Switching'
  | 'Reviews & Scheduling'
  | 'Submissions & Verification'
  | 'Marks & Audit'
  | 'Team & Project'
  | 'Users & Settings';

const LOG_CATEGORIES: LogCategory[] = [
  'All Activities',
  'Authentication',
  'Role Switching',
  'Reviews & Scheduling',
  'Submissions & Verification',
  'Marks & Audit',
  'Team & Project',
  'Users & Settings',
];

function classifyLogCategory(l: ActivityLog): Exclude<LogCategory, 'All Activities'> {
  const act = (l.action || '').toLowerCase();
  const ent = (l.entity_type || '').toLowerCase();
  if (act.includes('login') || act.includes('logout') || act.includes('password') || ent === 'auth') return 'Authentication';
  if (act.includes('role_switch') || act.includes('switch_role')) return 'Role Switching';
  if (ent === 'review_schedules' || ent === 'meetings' || act.includes('review_') || act.includes('monitoring_')) return 'Reviews & Scheduling';
  if (ent === 'review_submissions' || act.includes('submission')) return 'Submissions & Verification';
  if (ent === 'review_marks' || act.includes('marks_') || act.includes('finaliz')) return 'Marks & Audit';
  if (ent === 'teams' || ent === 'project_allocations' || ent === 'projects' || act.includes('team_') || act.includes('project_')) return 'Team & Project';
  return 'Users & Settings';
}

function formatLogDescription(l: ActivityLog): string {
  const actor = l.actor?.full_name || 'System';
  const role = l.actor_role ? l.actor_role.toUpperCase() : 'SYSTEM';
  const d = (l.details && typeof l.details === 'object' ? l.details : {}) as Record<string, unknown>;
  const act = (l.action || '').toLowerCase();

  if (act === 'login') return `${actor} (${role}) signed in to the portal.`;
  if (act === 'logout') return `${actor} (${role}) signed out of the portal.`;
  if (act === 'role_switch') return `${actor} switched active workspace role to ${String(d.to || d.role || role).toUpperCase()}.`;
  if (act === 'faculty_role_assigned') return `${actor} (${role}) assigned ${String(d.role || '')} role to ${String(d.faculty || 'faculty')}.`;
  if (act === 'faculty_role_removed') return `${actor} (${role}) removed ${String(d.role || '')} role from ${String(d.faculty || 'faculty')}.`;
  if (act === 'portal_settings_updated') {
    const flags = [
      `Portal: ${d.portal_open ? 'OPEN' : 'CLOSED'}`,
      `Team Formation: ${d.team_formation_open ? 'OPEN' : 'CLOSED'}`,
      `Priority View: ${d.project_priority_open ? 'OPEN' : 'CLOSED'}`,
      `Project Selection: ${d.project_selection_open ? 'OPEN' : 'CLOSED'}`,
      `Submissions: ${d.submission_open ? 'OPEN' : 'CLOSED'}`,
    ];
    return `${actor} (${role}) updated Portal Settings (${flags.join(' • ')}).`;
  }
  if (act === 'project_claimed') return `${actor} claimed project ${String(d.project_code || '')} — "${String(d.title || '')}" for their team.`;
  if (act === 'project_created') return `${actor} created project ${String(d.project_code || '')} — "${String(d.title || '')}".`;
  if (act === 'project_updated') return `${actor} updated project ${String(d.project_code || '')} — "${String(d.title || '')}".`;
  if (act === 'section_coordinator_assigned') return `${actor} assigned Section ${String(d.section || '')} Coordinator (synced ${String(d.team_count ?? 0)} team(s)).`;
  if (act === 'section_coordinator_cleared') return `${actor} cleared Coordinator assignment for Section ${String(d.section || '')}.`;
  if (act === 'marks_submitted' || act === 'marks_updated') {
    const stageStr = d.stage !== undefined ? `Stage ${d.stage}` : 'Review';
    const scoreStr = d.total_marks !== undefined ? `${d.total_marks}/${d.max_marks}` : '';
    const stuStr = d.student_name ? ` for ${String(d.student_name)}` : d.members ? ` for ${d.members} member(s)` : '';
    const teamStr = d.team_code ? ` [${String(d.team_code)}]` : '';
    return `${actor} (${role}) ${act === 'marks_submitted' ? 'submitted' : 'saved draft'} ${stageStr} marks${scoreStr ? ` (${scoreStr})` : ''}${stuStr}${teamStr}.`;
  }
  if (act === 'marks_published' || act === 'marks_unpublished') {
    return `${actor} (${role}) ${act === 'marks_published' ? 'published' : 'hid'} Stage ${String(d.stage ?? '')} marks for students.`;
  }
  if (act === 'attendance_marked') {
    return `${actor} (${role}) marked ${String(d.role || role)} attendance for ${String(d.team_code || 'team')} on ${String(d.date || '')} (${String(d.present ?? 0)}/${String(d.total ?? 0)} present).`;
  }
  if (act === 'review_batch_scheduled') {
    return `${actor} scheduled Stages ${String(d.stages || '0-3')} reviews for ${String(d.coordinator || 'Coordinator')} (${String(d.span || '')}).`;
  }

  const actionText = (l.action || 'updated').replace(/_/g, ' ');
  const details = Object.entries(d).map(([k, v]) => `${k}: ${String(v)}`).join(', ');
  return `${actor} (${role}) performed ${actionText} on ${l.entity_type}${details ? ` — ${details}` : ''}.`;
}

export function CoordinatorActivityLogsPage() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<LogCategory>('All Activities');
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('activity_logs')
      .select('*, actor:profiles(full_name, email)')
      .order('created_at', { ascending: false })
      .limit(300);
    setLogs((data || []) as ActivityLog[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['activity_logs'], load);

  if (loading) return <LoadingState message="Loading audit & activity logs..." />;

  const todayCount = logs.filter((l) => isToday(new Date(l.created_at))).length;
  const loginCount = logs.filter((l) => (l.action || '').toLowerCase().includes('login')).length;
  const approvalCount = logs.filter((l) => {
    const a = (l.action || '').toLowerCase();
    return a.includes('verified') || a.includes('approved') || a.includes('published') || a.includes('finalized');
  }).length;
  const rejectionCount = logs.filter((l) => {
    const a = (l.action || '').toLowerCase();
    return a.includes('reject') || a.includes('revision') || a.includes('delete') || a.includes('unpublish');
  }).length;

  const q = search.trim().toLowerCase();
  const filtered = logs.filter((l) => {
    const cat = classifyLogCategory(l);
    if (category !== 'All Activities' && cat !== category) return false;
    if (roleFilter !== 'all' && (l.actor_role || '').toLowerCase() !== roleFilter) return false;
    const dStr = format(new Date(l.created_at), 'yyyy-MM-dd');
    if (fromDate && dStr < fromDate) return false;
    if (toDate && dStr > toDate) return false;
    if (q) {
      const actorName = (l.actor?.full_name || '').toLowerCase();
      const act = (l.action || '').toLowerCase();
      const ent = (l.entity_type || '').toLowerCase();
      const det = JSON.stringify(l.details || {}).toLowerCase();
      if (!actorName.includes(q) && !act.includes(q) && !ent.includes(q) && !det.includes(q)) return false;
    }
    return true;
  });

  const exportColumns = ['Timestamp', 'Actor', 'Role', 'Category', 'Action', 'Entity', 'Summary'];
  const exportRows = filtered.map((l) => [
    format(new Date(l.created_at), 'dd MMM yyyy, hh:mm a'),
    l.actor?.full_name || 'System',
    (l.actor_role || 'system').toUpperCase(),
    classifyLogCategory(l),
    l.action,
    l.entity_type,
    formatLogDescription(l),
  ]);

  const resetFilters = () => {
    setCategory('All Activities');
    setSearch('');
    setRoleFilter('all');
    setFromDate(todayStr);
    setToDate(todayStr);
  };

  const shiftDay = (delta: number) => {
    const base = fromDate && fromDate === toDate ? new Date(`${fromDate}T00:00:00`) : new Date();
    const target = format(addDays(base, delta), 'yyyy-MM-dd');
    setFromDate(target);
    setToDate(target);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Clean White Header (No Purple Banner) */}
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-headline-md text-[#3B0764]">Audit &amp; Activity Logs</h1>
          <p className="text-body-md text-[#6B6370] mt-0.5">
            Immutable, human-readable activity trail across authentication, reviews, submissions, marks, and team allocations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportPrintPdf('Audit & Activity Logs', `Category: ${category} • Role: ${roleFilter}`, exportColumns, exportRows)}
            className="px-3.5 py-2 rounded-full bg-[#681B91] text-white text-label-sm font-bold hover:bg-[#521373] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportToExcel('audit_activity_logs', 'Audit & Activity Logs', exportColumns, exportRows)}
            className="px-3.5 py-2 rounded-full border border-[#681B91] text-[#681B91] text-label-sm font-bold hover:bg-[#FAF5FF] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportToCsv(
                'audit_activity_logs',
                filtered.map((l) => ({
                  Timestamp: format(new Date(l.created_at), 'dd MMM yyyy, hh:mm a'),
                  Actor: l.actor?.full_name || 'System',
                  Role: (l.actor_role || 'system').toUpperCase(),
                  Category: classifyLogCategory(l),
                  Action: l.action,
                  Entity: l.entity_type,
                  Summary: formatLogDescription(l),
                }))
              )
            }
            className="px-3.5 py-2 rounded-full border border-[#D9D2E3] text-[#3B0764] text-label-sm font-bold hover:bg-[#F3EFF6] inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: "TODAY'S ACTIVITIES", val: todayCount, icon: Activity },
          { label: 'RECORDED LOGINS', val: loginCount, icon: UserCheck },
          { label: 'APPROVALS & PUBLISHES', val: approvalCount, icon: CheckCircle2 },
          { label: 'REJECTIONS & EDITS', val: rejectionCount, icon: ShieldAlert },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold tracking-wider text-[#6B6370] uppercase">{stat.label}</p>
                <p className="font-headline text-headline-lg text-[#3B0764] mt-2 tabular-nums">{stat.val}</p>
              </div>
              <div className="w-9 h-9 rounded-full bg-[#FAF5FF] border border-[#EFE2FA] text-[#681B91] flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Category Pills + Search & Date Filters */}
      <div className="bg-white border border-[#E5E0EB] rounded-2xl p-4 sm:p-5 shadow-card flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {LOG_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-label-sm font-bold transition-colors ${
                category === cat
                  ? 'bg-[#681B91] text-white'
                  : 'text-[#6B6370] hover:bg-[#FAF5FF] hover:text-[#3B0764]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6B6370] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search actor, team, action..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#D9D2E3] bg-[#FCFAFD] text-body-md text-[#3B0764] focus:outline-none focus:border-[#681B91]"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#D9D2E3] bg-[#FCFAFD] text-body-md text-[#3B0764]"
          >
            <option value="all">All Roles</option>
            <option value="student">Student</option>
            <option value="supervisor">Supervisor</option>
            <option value="reviewer">Reviewer</option>
            <option value="coordinator">Coordinator</option>
            <option value="admin">Admin</option>
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From Date"
            className="px-3 py-2 rounded-xl border border-[#D9D2E3] bg-[#FCFAFD] text-body-md text-[#3B0764]"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To Date"
            className="px-3 py-2 rounded-xl border border-[#D9D2E3] bg-[#FCFAFD] text-body-md text-[#3B0764]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-body-sm text-[#6B6370]">
              Showing <strong className="text-[#3B0764]">{filtered.length}</strong> of {logs.length} matching records
            </span>
            <div className="inline-flex items-center gap-1 bg-[#FAF5FF] border border-[#E9D5FF] rounded-full p-0.5">
              <button
                type="button"
                onClick={() => shiftDay(-1)}
                title="Previous Day"
                className="p-1 rounded-full text-[#5B1682] hover:bg-white"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => { setFromDate(todayStr); setToDate(todayStr); }}
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  fromDate === todayStr && toDate === todayStr ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftDay(1)}
                title="Next Day"
                className="p-1 rounded-full text-[#5B1682] hover:bg-white"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => { setFromDate(''); setToDate(''); }}
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  !fromDate && !toDate ? 'bg-[#681B91] text-white' : 'text-[#5B1682] hover:bg-white'
                }`}
              >
                All Days
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="px-3 py-1.5 rounded-full text-label-sm font-semibold text-[#6B6370] hover:bg-[#F3EFF6] inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Filters
            </button>
            <div className="inline-flex rounded-full bg-[#F3ECF8] p-1">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-3 py-1 rounded-full text-label-sm font-bold inline-flex items-center gap-1 ${
                  viewMode === 'table' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" /> Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`px-3 py-1 rounded-full text-label-sm font-bold inline-flex items-center gap-1 ${
                  viewMode === 'cards' ? 'bg-[#681B91] text-white' : 'text-[#5B1682]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> Cards
              </button>
            </div>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E5E0EB] rounded-2xl p-8 text-center text-body-md text-[#6B6370]">
          No activity logs match the selected filters.
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((l) => (
            <div
              key={l.id}
              className="bg-white border border-[#E5E0EB] rounded-2xl p-4 shadow-card flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-label-lg font-bold text-[#3B0764] truncate">
                    {l.actor?.full_name || 'System'}
                  </p>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-[10px] font-bold uppercase shrink-0">
                    {l.actor_role || 'SYSTEM'}
                  </span>
                </div>
                <p className="text-body-sm text-[#3B0764]/85 mt-1.5 line-clamp-2">
                  {formatLogDescription(l)}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#F0EBF4] text-[11px] text-[#6B6370]">
                <span className="font-medium truncate">{classifyLogCategory(l)}</span>
                <span className="shrink-0 tabular-nums">{format(new Date(l.created_at), 'dd MMM yyyy, hh:mm a')}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white border border-[#E5E0EB] rounded-2xl shadow-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E0EB] bg-[#FAF8FC] text-[11px] font-bold uppercase text-[#6B6370]">
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EBF4] text-body-sm">
              {filtered.map((l) => (
                <tr key={l.id} className="hover:bg-[#FAF5FF]/50">
                  <td className="px-4 py-3 whitespace-nowrap text-[#6B6370] tabular-nums">
                    {format(new Date(l.created_at), 'dd MMM yyyy, hh:mm a')}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#3B0764] whitespace-nowrap">
                    {l.actor?.full_name || 'System'}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] text-[10px] font-bold uppercase">
                      {l.actor_role || 'SYSTEM'}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-[#5B1682] font-medium">
                    {classifyLogCategory(l)}
                  </td>
                  <td className="px-4 py-3 text-[#3B0764]">{formatLogDescription(l)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

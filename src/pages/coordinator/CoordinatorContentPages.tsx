import React, { useEffect, useState, useCallback } from 'react';
import { UploadCloud, Trash2, Send, Eye } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { uploadBucketFile, getSignedFileUrl } from '@/services/storageService';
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
      setTitle('');
      setMessage('');
      load();
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Notification Management</h1>
        <p className="text-body-md text-light-on-surface-variant">Broadcast announcements to specific roles or the entire portal.</p>
      </div>

      <form onSubmit={send} className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input type="text" required placeholder="Announcement Title" value={title} onChange={(e) => setTitle(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
          <select value={targetRole} onChange={(e) => setTargetRole(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface text-body-md">
            <option value="all">All Roles</option>
            <option value="student">Students Only</option>
            <option value="supervisor">Supervisors Only</option>
            <option value="reviewer">Reviewers Only</option>
          </select>
        </div>
        <textarea rows={3} required placeholder="Announcement message..." value={message} onChange={(e) => setMessage(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
        <button type="submit" className="self-end px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg inline-flex items-center gap-2">
          <Send className="w-4 h-4" /> Send Notification
        </button>
      </form>

      <div className="flex flex-col gap-2.5">
        {history.map((n) => (
          <div key={n.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4">
            <div className="flex items-center justify-between">
              <p className="text-label-lg text-light-on-surface">{n.title}</p>
              <span className="text-label-sm uppercase text-light-primary">{n.target_role || 'All Roles'}</span>
            </div>
            <p className="text-body-md text-light-on-surface-variant mt-1">{n.message}</p>
            <p className="text-label-sm text-light-outline mt-1">{format(new Date(n.created_at), 'dd MMM yyyy, hh:mm a')}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CoordinatorActivityLogsPage() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('activity_logs')
      .select('*, actor:profiles(full_name, email)')
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => {
        setLogs((data || []) as ActivityLog[]);
        setLoading(false);
      });
  }, []);

  if (loading) return <LoadingState />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-[#3B0764]">Audit &amp; Activity Logs</h1>
        <p className="text-body-md text-[#6B6370]">Auditable history of academic portal actions.</p>
      </div>
      {logs.length === 0 ? (
        <div className="bg-white border border-[#E5E0EB] rounded-xl p-8 text-center text-body-md text-[#6B6370]">
          No activity logs recorded yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {logs.map((l) => (
            <div
              key={l.id}
              className="bg-white border border-[#E5E0EB] rounded-xl p-3.5 shadow-card flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EFE2FA] text-[#5B1682] truncate">
                  {l.action}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#F3EFF6] text-[#6B6370] text-[10px] font-bold uppercase shrink-0">
                  {l.actor_role || 'system'}
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-label-md text-[#3B0764] font-semibold truncate">
                  {l.actor?.full_name || 'System'}
                </p>
                <p className="text-body-sm text-[#6B6370] truncate">
                  Entity: <span className="font-medium text-[#3B0764]">{l.entity_type}</span>
                </p>
              </div>
              <p className="text-[11px] text-[#6B6370] pt-1.5 border-t border-[#F0EBF4]">
                {format(new Date(l.created_at), 'dd MMM yyyy, hh:mm a')}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

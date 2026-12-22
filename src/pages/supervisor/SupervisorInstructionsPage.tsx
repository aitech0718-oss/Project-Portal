import React, { useEffect, useState, useCallback } from 'react';
import { Megaphone, Plus, Trash2, Edit3, Paperclip } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh';
import { instructionSchema } from '@/lib/validation';
import { uploadBucketFile, getSignedFileUrl } from '@/services/storageService';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { FileUploadField } from '@/components/ui/FileUploadField';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Instruction, Team } from '@/types/database';

export function SupervisorInstructionsPage() {
  const { user, faculty } = useAuth();
  const toast = useToast();

  const [instructions, setInstructions] = useState<Instruction[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Instruction | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isImportant, setIsImportant] = useState(false);
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Instruction | null>(null);

  const load = useCallback(async () => {
    if (!user || !faculty) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const teamRes = await supabase.from('supervisor_allocations').select('team:teams(*)').eq('faculty_id', faculty.id);
    const assignedTeams = ((teamRes.data || []) as unknown as Array<{ team: Team }>).map((t) => t.team).filter(Boolean);
    setTeams(assignedTeams);
    const assignedIds = assignedTeams.map((t) => t.id);

    const { data: instData } = await supabase
      .from('instructions')
      .select('*')
      .order('created_at', { ascending: false });
    const carried = ((instData || []) as Instruction[]).filter(
      (inst) =>
        inst.created_by === user.id ||
        (Array.isArray(inst.target_team_ids) && inst.target_team_ids.some((tid) => assignedIds.includes(tid)))
    );
    setInstructions(carried);
    setLoading(false);
  }, [user, faculty]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeRefresh(['instructions', 'supervisor_allocations'], load);

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setContent('');
    setIsImportant(false);
    setSelectedTeamIds(teams.map((t) => t.id));
    setFile(null);
    setModalOpen(true);
  };

  const openEdit = (inst: Instruction) => {
    setEditing(inst);
    setTitle(inst.title);
    setContent(inst.content);
    setIsImportant(inst.is_important);
    setSelectedTeamIds(inst.target_team_ids || []);
    setFile(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const parsed = instructionSchema.safeParse({ title, content, is_important: isImportant, target_team_ids: selectedTeamIds });
    if (!parsed.success) {
      toast.error('Validation Error', parsed.error.errors[0].message);
      return;
    }

    setSaving(true);
    try {
      let attachmentName = editing?.attachment_name || null;
      let attachmentPath = editing?.attachment_path || null;
      if (file) {
        const up = await uploadBucketFile('instruction-attachments', user.id, file);
        attachmentName = up.fileName;
        attachmentPath = up.path;
      }

      if (editing) {
        const { error } = await supabase
          .from('instructions')
          .update({
            title: parsed.data.title,
            content: parsed.data.content,
            is_important: parsed.data.is_important,
            target_team_ids: parsed.data.target_team_ids,
            attachment_name: attachmentName,
            attachment_path: attachmentPath,
          })
          .eq('id', editing.id);
        if (error) throw error;
        toast.success('Instruction Updated');
      } else {
        const { error } = await supabase.from('instructions').insert({
          title: parsed.data.title,
          content: parsed.data.content,
          is_important: parsed.data.is_important,
          target_team_ids: parsed.data.target_team_ids,
          attachment_name: attachmentName,
          attachment_path: attachmentPath,
          created_by: user.id,
        });
        if (error) throw error;

        // Notify targeted teams
        if (parsed.data.target_team_ids.length > 0) {
          await supabase.from('notifications').insert(
            parsed.data.target_team_ids.map((tid) => ({
              title: `Supervisor Instruction: ${parsed.data.title}`,
              message: parsed.data.content.slice(0, 140),
              category: 'instruction',
              target_role: 'student',
              target_team_id: tid,
              created_by: user.id,
            }))
          );
        }
        toast.success('Instruction Posted', 'Selected teams have been notified.');
      }

      setModalOpen(false);
      window.dispatchEvent(new Event('portal:data-updated'));
      load();
    } catch (err) {
      toast.error('Save Failed', err instanceof Error ? err.message : 'Unable to save instruction.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('instructions').delete().eq('id', deleteTarget.id);
    setDeleteTarget(null);
    if (error) toast.error('Delete Failed', error.message);
    else {
      toast.success('Instruction Deleted');
      load();
    }
  };

  if (loading) return <LoadingState message="Loading instructions..." />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Instructions</h1>
          <p className="text-body-md text-light-on-surface-variant">Create and distribute instructions or attachments to your teams.</p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-2 self-start"
        >
          <Plus className="w-4 h-4" />
          Post Instruction
        </button>
      </div>

      {instructions.length === 0 ? (
        <EmptyState icon={Megaphone} title="No Instructions Posted" description="Post an instruction to guide your supervised teams." />
      ) : (
        <div className="flex flex-col gap-3">
          {instructions.map((inst) => (
            <div key={inst.id} className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    {inst.is_important && (
                      <span className="px-2 py-0.5 rounded-full bg-warning text-on-warning text-label-sm">Important</span>
                    )}
                    <h2 className="font-headline text-title-md text-light-on-surface">{inst.title}</h2>
                  </div>
                  <p className="text-label-md text-light-on-surface-variant mt-0.5">
                    {format(new Date(inst.created_at), 'dd MMM yyyy, hh:mm a')} &bull;{' '}
                    {inst.target_team_ids?.length ? `${inst.target_team_ids.length} team(s)` : 'All teams'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(inst)}
                    className="p-2 rounded border border-light-outline-variant hover:bg-light-surface-container text-light-on-surface"
                    aria-label="Edit instruction"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(inst)}
                    className="p-2 rounded border border-light-outline-variant hover:bg-light-error-container text-light-error"
                    aria-label="Delete instruction"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <p className="text-body-md text-light-on-surface mt-3 whitespace-pre-line">{inst.content}</p>
              {inst.attachment_path && (
                <button
                  type="button"
                  onClick={async () => {
                    const url = await getSignedFileUrl('instruction-attachments', inst.attachment_path!);
                    window.open(url, '_blank');
                  }}
                  className="mt-3 inline-flex items-center gap-1.5 text-label-md text-light-primary hover:underline"
                >
                  <Paperclip className="w-4 h-4" />
                  {inst.attachment_name}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Instruction' : 'New Instruction'}>
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-light-on-surface">Title</label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-light-on-surface">Content</label>
            <textarea rows={4} required value={content} onChange={(e) => setContent(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
          </div>
          <label className="inline-flex items-center gap-2 text-body-md text-light-on-surface cursor-pointer">
            <input type="checkbox" checked={isImportant} onChange={(e) => setIsImportant(e.target.checked)} className="rounded text-light-primary" />
            Mark as Important Announcement
          </label>
          {teams.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-light-on-surface">Target Teams</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-2 border border-light-outline-variant rounded bg-light-surface-container-low">
                {teams.map((t) => (
                  <label key={t.id} className="inline-flex items-center gap-2 text-body-md cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedTeamIds.includes(t.id)}
                      onChange={(e) =>
                        setSelectedTeamIds((prev) => (e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)))
                      }
                      className="rounded text-light-primary"
                    />
                    <span className="truncate">{t.team_code}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <FileUploadField label="Attachment (Optional)" accept=".pdf,.doc,.docx,.png,.jpg" selectedFile={file} onFileSelect={setFile} />
          <button
            type="submit"
            disabled={saving}
            className="py-2.5 px-4 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] disabled:opacity-50"
          >
            {saving ? 'Saving...' : editing ? 'Update Instruction' : 'Post & Notify'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        variant="danger"
        title="Delete Instruction"
        message={`Delete "${deleteTarget?.title}"? This action cannot be undone.`}
        confirmLabel="Delete"
      />
    </div>
  );
}

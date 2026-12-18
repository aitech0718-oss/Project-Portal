import React, { useEffect, useState, useCallback } from 'react';
import { CheckSquare, Plus } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { TeamTask, TeamMemberWithStudent } from '@/types/database';

export function TeamTasksPage() {
  const { teamId, user } = useAuth();
  const toast = useToast();

  const [tasks, setTasks] = useState<TeamTask[]>([]);
  const [members, setMembers] = useState<TeamMemberWithStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [dueDate, setDueDate] = useState('');

  const load = useCallback(async () => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [tRes, mRes] = await Promise.all([
      supabase.from('tasks').select('*, assignee:students(*, profile:profiles(*))').eq('team_id', teamId).order('due_date', { ascending: true }),
      supabase.from('team_members').select('*, student:students(*, profile:profiles(*))').eq('team_id', teamId),
    ]);
    setTasks((tRes.data || []) as TeamTask[]);
    setMembers((mRes.data || []) as TeamMemberWithStudent[]);
    setLoading(false);
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamId || !user || !title.trim()) return;
    const { error } = await supabase.from('tasks').insert({
      team_id: teamId,
      title: title.trim(),
      description: description.trim() || null,
      assigned_to: assignedTo || null,
      due_date: dueDate || null,
      created_by: user.id,
    });
    if (error) toast.error('Failed to add task', error.message);
    else {
      toast.success('Task Created');
      setModalOpen(false);
      setTitle('');
      setDescription('');
      setAssignedTo('');
      setDueDate('');
      load();
    }
  };

  const updateStatus = async (taskId: string, status: TeamTask['status']) => {
    const { error } = await supabase.from('tasks').update({ status }).eq('id', taskId);
    if (error) toast.error('Could not update task', error.message);
    else load();
  };

  if (loading) return <LoadingState message="Loading team tasks..." />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface">Team Tasks</h1>
          <p className="text-body-md text-light-on-surface-variant">Coordinate project deliverables and track member milestones.</p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          disabled={!teamId}
          className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-2 self-start disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          New Task
        </button>
      </div>

      {tasks.length === 0 ? (
        <EmptyState icon={CheckSquare} title="No Tasks Assigned" description="Create a task to track your team's progress." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tasks.map((t) => (
            <div key={t.id} className="bg-light-surface border border-light-outline-variant rounded-md p-4 shadow-card flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-headline text-title-md text-light-on-surface">{t.title}</h2>
                  <StatusBadge status={t.status} />
                </div>
                {t.description && <p className="text-body-md text-light-on-surface-variant mt-1.5">{t.description}</p>}
                <div className="mt-3 text-label-md text-light-on-surface-variant flex flex-col gap-1">
                  <span>Assignee: {t.assignee?.profile?.full_name || 'Unassigned'}</span>
                  <span>Due: {t.due_date ? format(new Date(t.due_date), 'dd MMM yyyy') : 'No due date'}</span>
                </div>
              </div>
              <select
                value={t.status}
                onChange={(e) => updateStatus(t.id, e.target.value as TeamTask['status'])}
                className="w-full px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low text-label-md"
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Team Task">
        <form onSubmit={handleCreate} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-light-on-surface">Task Title</label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-label-lg text-light-on-surface">Description</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="px-3.5 py-2 rounded border border-light-outline-variant text-body-md" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-light-on-surface">Assign To</label>
              <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant text-body-md bg-light-surface">
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.student_id} value={m.student_id}>
                    {m.student?.profile?.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-label-lg text-light-on-surface">Due Date</label>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="px-3 py-2 rounded border border-light-outline-variant text-body-md" />
            </div>
          </div>
          <button type="submit" className="py-2.5 px-4 rounded bg-light-primary text-light-on-primary text-label-lg">
            Save Task
          </button>
        </form>
      </Modal>
    </div>
  );
}

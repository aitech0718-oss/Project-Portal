import React, { useEffect, useState, useCallback } from 'react';
import { MessageSquare, Send, Plus } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { Discussion, DiscussionMessage } from '@/types/database';

export function DiscussionPage() {
  const { teamId, user } = useAuth();
  const toast = useToast();

  const [threads, setThreads] = useState<Discussion[]>([]);
  const [activeThread, setActiveThread] = useState<Discussion | null>(null);
  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [replyText, setReplyText] = useState('');
  const [loading, setLoading] = useState(true);

  const loadThreads = useCallback(async () => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data } = await supabase.from('discussions').select('*').eq('team_id', teamId).order('created_at', { ascending: false });
    const list = (data || []) as Discussion[];
    setThreads(list);
    if (list.length > 0 && !activeThread) {
      setActiveThread(list[0]);
    }
    setLoading(false);
  }, [teamId, activeThread]);

  const loadMessages = useCallback(async (discussionId: string) => {
    const { data } = await supabase
      .from('discussion_messages')
      .select('*, sender:profiles(full_name)')
      .eq('discussion_id', discussionId)
      .order('created_at', { ascending: true });
    setMessages((data || []) as DiscussionMessage[]);
  }, []);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (activeThread) loadMessages(activeThread.id);
  }, [activeThread, loadMessages]);

  const createThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamId || !user || !newThreadTitle.trim()) return;
    const { data, error } = await supabase
      .from('discussions')
      .insert({ team_id: teamId, title: newThreadTitle.trim(), created_by: user.id })
      .select()
      .single();
    if (error) toast.error('Could not create thread', error.message);
    else {
      setNewThreadTitle('');
      setActiveThread(data as Discussion);
      loadThreads();
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamId || !user || !activeThread || !replyText.trim()) return;
    const { error } = await supabase.from('discussion_messages').insert({
      discussion_id: activeThread.id,
      team_id: teamId,
      sender_id: user.id,
      message: replyText.trim(),
    });
    if (error) toast.error('Failed to send message', error.message);
    else {
      setReplyText('');
      loadMessages(activeThread.id);
    }
  };

  if (loading) return <LoadingState message="Loading team discussions..." />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Team Discussion</h1>
        <p className="text-body-md text-light-on-surface-variant">Collaborate with your teammates and supervisor.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 bg-light-surface border border-light-outline-variant rounded-md p-4 shadow-card flex flex-col gap-3">
          <form onSubmit={createThread} className="flex gap-2">
            <input
              type="text"
              value={newThreadTitle}
              onChange={(e) => setNewThreadTitle(e.target.value)}
              placeholder="New topic title..."
              className="flex-1 px-3 py-2 rounded border border-light-outline-variant text-body-md"
            />
            <button
              type="submit"
              disabled={!teamId}
              className="p-2 rounded bg-light-primary text-light-on-primary hover:bg-[#521373] disabled:opacity-50"
              aria-label="Create discussion thread"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="flex flex-col gap-1.5">
            {threads.length === 0 ? (
              <p className="text-body-md text-light-on-surface-variant py-4 text-center">No threads yet.</p>
            ) : (
              threads.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveThread(t)}
                  className={`p-3 rounded text-left transition-colors ${
                    activeThread?.id === t.id
                      ? 'bg-light-primary-container text-light-on-primary-container'
                      : 'hover:bg-light-surface-container-low text-light-on-surface'
                  }`}
                >
                  <p className="text-label-lg truncate">{t.title}</p>
                  <p className="text-label-sm opacity-75 mt-0.5">{format(new Date(t.created_at), 'dd MMM yyyy')}</p>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-8 bg-light-surface border border-light-outline-variant rounded-md p-4 sm:p-5 shadow-card flex flex-col justify-between min-h-[420px]">
          {!activeThread ? (
            <EmptyState icon={MessageSquare} title="Select a Discussion Thread" description="Create or choose a thread on the left to start messaging." />
          ) : (
            <>
              <div className="pb-3 border-b border-light-outline-variant">
                <h2 className="font-headline text-title-md text-light-on-surface">{activeThread.title}</h2>
              </div>
              <div className="flex-1 py-4 flex flex-col gap-3 max-h-[380px] overflow-y-auto">
                {messages.map((m) => {
                  const isMine = m.sender_id === user?.id;
                  return (
                    <div
                      key={m.id}
                      className={`max-w-[85%] rounded-md p-3 ${
                        isMine
                          ? 'self-end bg-light-primary text-light-on-primary'
                          : 'self-start bg-light-surface-container text-light-on-surface'
                      }`}
                    >
                      <p className="text-label-sm opacity-80">{m.sender?.full_name || 'Member'}</p>
                      <p className="text-body-md mt-0.5">{m.message}</p>
                      <p className="text-[10px] opacity-70 mt-1 text-right">{format(new Date(m.created_at), 'hh:mm a')}</p>
                    </div>
                  );
                })}
              </div>
              <form onSubmit={sendMessage} className="pt-3 border-t border-light-outline-variant flex gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a message..."
                  className="flex-1 px-3.5 py-2.5 rounded border border-light-outline-variant text-body-md"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded bg-light-primary text-light-on-primary text-label-lg hover:bg-[#521373] inline-flex items-center gap-1.5"
                >
                  <Send className="w-4 h-4" />
                  Send
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

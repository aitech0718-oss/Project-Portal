import React, { useEffect, useState } from 'react';
import { FileDown, FileText } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { getSignedFileUrl } from '@/services/storageService';
import { EmptyState, LoadingState } from '@/components/ui/EmptyState';
import type { TemplateItem } from '@/types/database';

export function TemplatesPage() {
  const toast = useToast();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('templates')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setTemplates((data || []) as TemplateItem[]);
        setLoading(false);
      });
  }, []);

  const handleDownload = async (tpl: TemplateItem) => {
    try {
      const url = await getSignedFileUrl('templates', tpl.file_path);
      window.open(url, '_blank');
    } catch (err) {
      toast.error('Download Failed', err instanceof Error ? err.message : 'Unable to download template.');
    }
  };

  if (loading) return <LoadingState message="Loading academic templates..." />;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-headline text-headline-md text-light-on-surface">Academic Templates</h1>
        <p className="text-body-md text-light-on-surface-variant">
          Download official review slide decks, IEEE paper formats, and report templates provided by your Coordinator.
        </p>
      </div>

      {templates.length === 0 ? (
        <EmptyState icon={FileText} title="No Templates Available" description="Your Coordinator has not uploaded templates yet." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((tpl) => (
            <div key={tpl.id} className="bg-light-surface border border-light-outline-variant rounded-md p-5 shadow-card flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded bg-light-primary-container text-light-on-primary-container text-label-sm uppercase">
                    {tpl.category}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant uppercase">{tpl.file_format}</span>
                </div>
                <h2 className="font-headline text-title-md text-light-on-surface mt-2.5">{tpl.title}</h2>
                <p className="text-body-md text-light-on-surface-variant mt-1">{tpl.description || tpl.file_name}</p>
              </div>
              <button
                type="button"
                onClick={() => handleDownload(tpl)}
                className="w-full py-2 px-3.5 rounded border border-light-primary text-light-primary text-label-md hover:bg-light-primary hover:text-light-on-primary transition-colors inline-flex items-center justify-center gap-2"
              >
                <FileDown className="w-4 h-4" />
                Download Template
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

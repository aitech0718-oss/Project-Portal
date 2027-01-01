import React, { useEffect, useState } from 'react';
import { Check, Download, X } from 'lucide-react';
import { registerExportPromptHandler, type ExportRequest } from '@/services/exportService';

export function ExportFieldSelectorModal() {
  const [req, setReq] = useState<ExportRequest | null>(null);
  const [selected, setSelected] = useState<boolean[]>([]);

  useEffect(() => {
    registerExportPromptHandler((nextReq) => {
      setReq(nextReq);
      setSelected(nextReq.columns.map(() => true));
    });
  }, []);

  if (!req) return null;

  const selectedCount = selected.filter(Boolean).length;
  const totalCount = req.columns.length;
  const formatLabel = req.format === 'pdf' ? 'PDF' : req.format === 'excel' ? 'Excel' : 'CSV';

  const toggleIdx = (idx: number) => {
    setSelected((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  };

  const selectAll = () => setSelected(req.columns.map(() => true));
  const clearAll = () => setSelected(req.columns.map(() => false));

  const handleConfirm = () => {
    const indices = selected.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    if (indices.length === 0) return;
    const current = req;
    setReq(null);
    current.onConfirm(indices);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) setReq(null);
      }}
    >
      <div className="w-full max-w-2xl bg-white border border-[#E5E0EB] rounded-2xl shadow-ambient overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-[#EFEAF4] flex items-start justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-lg font-bold text-[#1F1A21]">
              Select Fields for {formatLabel} Export
            </h2>
            <p className="text-body-sm text-[#6B6370] mt-0.5">
              {req.title} &bull; {req.rowsCount} record(s)
            </p>
          </div>
          <button
            type="button"
            onClick={() => setReq(null)}
            className="p-1.5 rounded-full text-[#6B6370] hover:bg-[#F3EFF6]"
            aria-label="Close export modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-4 overflow-y-auto flex flex-col gap-4">
          <div className="flex items-center justify-between text-body-sm">
            <span className="text-[#6B6370]">
              {selectedCount} of {totalCount} fields selected
            </span>
            <div className="flex items-center gap-2 font-semibold">
              <button
                type="button"
                onClick={selectAll}
                className="text-[#681B91] hover:underline disabled:opacity-45"
                disabled={selectedCount === totalCount}
              >
                Select All
              </button>
              <span className="text-[#D9D2E3]">&bull;</span>
              <button
                type="button"
                onClick={clearAll}
                className="text-[#3B0764] hover:underline disabled:opacity-45"
                disabled={selectedCount === 0}
              >
                Clear All
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {req.columns.map((col, idx) => {
              const isChecked = Boolean(selected[idx]);
              return (
                <button
                  key={`${col}-${idx}`}
                  type="button"
                  onClick={() => toggleIdx(idx)}
                  className={`px-4 py-2.5 rounded-full border text-left transition-all flex items-center gap-3 ${
                    isChecked
                      ? 'border-[#681B91] bg-[#FAF5FF]/60 text-[#1F1A21]'
                      : 'border-[#E5E0EB] bg-white text-[#6B6370] hover:border-[#D8B4FE]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                      isChecked
                        ? 'bg-[#681B91] border-[#681B91] text-white'
                        : 'bg-white border-[#D9D2E3]'
                    }`}
                  >
                    {isChecked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                  </span>
                  <span className="text-label-md font-semibold truncate">{col}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-[#EFEAF4] bg-[#FCFAFD] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => setReq(null)}
            className="px-5 py-2.5 rounded-full border border-[#D9D2E3] bg-white text-label-md font-bold text-[#3B0764] hover:bg-[#F3EFF6]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={handleConfirm}
            className="px-5 py-2.5 rounded-full bg-[#681B91] text-white text-label-md font-bold hover:bg-[#521373] inline-flex items-center gap-2 disabled:opacity-45"
          >
            <Download className="w-4 h-4" />
            Download {formatLabel} ({selectedCount})
          </button>
        </div>
      </div>
    </div>
  );
}

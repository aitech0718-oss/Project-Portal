import React from 'react';
import { Calendar, Clock, X } from 'lucide-react';
import { format } from 'date-fns';

interface DateTimePickerProps {
  label: string;
  value?: string | null;
  onChange: (isoString: string | null) => void;
  labelClassName?: string;
}

function parseLocalParts(iso?: string | null) {
  if (!iso) {
    return { dateStr: '', hour12: 5, minute: 0, ampm: 'PM' as 'AM' | 'PM' };
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { dateStr: '', hour12: 5, minute: 0, ampm: 'PM' as 'AM' | 'PM' };
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const h24 = d.getHours();
  const ampm: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const minute = d.getMinutes();
  return { dateStr: `${yyyy}-${mm}-${dd}`, hour12, minute, ampm };
}

function buildIsoFromLocal(dateStr: string, hour12: number, minute: number, ampm: 'AM' | 'PM'): string | null {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  let h24 = hour12 % 12;
  if (ampm === 'PM') h24 += 12;
  const local = new Date(y, m - 1, d, h24, minute, 0, 0);
  return local.toISOString();
}

export function DateTimePicker({ label, value, onChange, labelClassName }: DateTimePickerProps) {
  const { dateStr, hour12, minute, ampm } = parseLocalParts(value);

  const update = (nextDate: string, nextH: number, nextM: number, nextAmPm: 'AM' | 'PM') => {
    onChange(buildIsoFromLocal(nextDate, nextH, nextM, nextAmPm));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label className={labelClassName || 'text-label-md text-[#3B0764]'}>{label}</label>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-label-sm text-[#6B6370] hover:text-light-error inline-flex items-center gap-0.5"
          >
            <X className="w-3 h-3" /> Clear
          </button>
        )}
      </div>

      <div className="bg-light-surface border border-light-outline-variant rounded-xl p-2.5 flex flex-col gap-2 shadow-sm">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-light-primary shrink-0 ml-1" />
          <input
            type="date"
            value={dateStr}
            onChange={(e) => update(e.target.value, hour12, minute, ampm)}
            className="flex-1 text-body-md text-[#3B0764] bg-transparent focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 pt-2 border-t border-light-outline-variant/50">
          <Clock className="w-4 h-4 text-light-primary shrink-0 ml-1" />
          <select
            aria-label="Hour"
            disabled={!dateStr}
            value={hour12}
            onChange={(e) => update(dateStr, Number(e.target.value), minute, ampm)}
            className="px-2 py-1 rounded-md border border-light-outline-variant bg-[#F9F6FB] font-mono text-label-sm text-[#3B0764] disabled:opacity-45"
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, '0')}
              </option>
            ))}
          </select>
          <span className="font-mono text-label-md text-[#6B6370]">:</span>
          <select
            aria-label="Minute"
            disabled={!dateStr}
            value={minute}
            onChange={(e) => update(dateStr, hour12, Number(e.target.value), ampm)}
            className="px-2 py-1 rounded-md border border-light-outline-variant bg-[#F9F6FB] font-mono text-label-sm text-[#3B0764] disabled:opacity-45"
          >
            {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 59].map((m) => (
              <option key={m} value={m}>
                {String(m).padStart(2, '0')}
              </option>
            ))}
          </select>
          <div className="inline-flex rounded-full border border-light-outline-variant bg-[#F9F6FB] p-0.5 ml-auto">
            {(['AM', 'PM'] as const).map((ap) => (
              <button
                key={ap}
                type="button"
                disabled={!dateStr}
                onClick={() => update(dateStr, hour12, minute, ap)}
                className={`px-2.5 py-0.5 rounded-full text-label-sm font-bold transition-colors disabled:opacity-45 ${
                  ampm === ap ? 'bg-light-primary text-white' : 'text-[#6B6370] hover:text-[#3B0764]'
                }`}
              >
                {ap}
              </button>
            ))}
          </div>
        </div>

        {value && !Number.isNaN(new Date(value).getTime()) && (
          <p className="text-label-sm text-[#A16207] px-1">
            Selected: {format(new Date(value), 'dd MMM yyyy, hh:mm a')}
          </p>
        )}
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { FIELD_GUIDES } from '@shared/training/fieldGuides.js';

interface FieldTooltipProps {
  fieldKey: string;
  enabled?: boolean;
}

export const FieldTooltip: React.FC<FieldTooltipProps> = ({ fieldKey, enabled = true }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement | null>(null);
  const guide = FIELD_GUIDES[fieldKey];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  if (!enabled || !guide) return null;

  return (
    <span ref={ref} className="relative inline-flex items-center ml-1 align-middle">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={`查看「${guide.title}」填报口诀`}
        className="text-slate-500 hover:text-blue-600 transition-colors focus:outline-none"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-0 top-6 z-40 w-80 rounded-xl bg-white text-slate-900 p-4 shadow-xl border border-slate-200 text-left space-y-2.5 text-[13px] leading-relaxed"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <span className="font-bold text-slate-900">{guide.title}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-slate-600">{guide.plainExplain}</p>
          <div className="text-slate-700 bg-blue-50/70 rounded-lg px-2.5 py-1.5 border border-blue-100">
            <span className="font-semibold text-blue-800">去哪找：</span>
            {guide.whereToFind}
          </div>
          <div className="text-amber-900 bg-amber-50/80 rounded-lg px-2.5 py-1.5 border border-amber-200/70">
            <span className="font-semibold">避坑：</span>
            {guide.pitfall}
          </div>
        </div>
      )}
    </span>
  );
};

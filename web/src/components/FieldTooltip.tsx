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
        className="text-blue-600 hover:text-blue-800 transition-colors focus:outline-none"
      >
        <HelpCircle className="w-4 h-4" />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-0 top-6 z-40 w-88 rounded-xl bg-white text-slate-900 p-4 shadow-xl border border-slate-300 text-left space-y-2.5 text-sm leading-relaxed"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="font-bold text-slate-950">{guide.title}</span>
            <button
              type="button"
              aria-label="关闭提示"
              onClick={() => setOpen(false)}
              className="text-slate-600 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-slate-800">{guide.plainExplain}</p>
          <div className="text-slate-800 bg-blue-50 rounded-lg px-3 py-2 border border-blue-200 text-xs">
            <span className="font-bold text-blue-900">去哪找：</span>
            {guide.whereToFind}
          </div>
          <div className="text-amber-950 bg-amber-50 rounded-lg px-3 py-2 border border-amber-300 text-xs">
            <span className="font-bold">避坑：</span>
            {guide.pitfall}
          </div>
        </div>
      )}
    </span>
  );
};

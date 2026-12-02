import React, { useMemo, useState } from 'react';
import { X, Plus, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  BRAND_TYPES,
  DeclarationDirection,
  EXPORT_BENEFIT_OPTIONS,
} from '@shared/types/index.js';

interface SpecElementModalProps {
  open: boolean;
  direction: DeclarationDirection;
  itemName: string;
  hsCode: string;
  initialSpecModel: string;
  templateElements?: string[];
  onClose: () => void;
  onConfirm: (specModel: string, specFields: Record<string, string>) => void;
}

const DEFAULT_ELEMENTS = [
  '品牌类型',
  '出口享惠情况',
  '用途',
  '材质/成分',
  '型号',
  '品牌(中文或外文名称)',
  'GTIN',
  'CAS',
];

function getUtf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

export const SpecElementModal: React.FC<SpecElementModalProps> = ({
  open,
  direction,
  itemName,
  hsCode,
  initialSpecModel,
  templateElements,
  onClose,
  onConfirm,
}) => {
  const initialRows = useMemo(() => {
    const labels = templateElements && templateElements.length > 0 ? templateElements : DEFAULT_ELEMENTS;
    const parts = initialSpecModel ? initialSpecModel.split('|') : [];
    const maxLen = Math.max(labels.length, parts.length);
    return Array.from({ length: maxLen }, (_, idx) => {
      const label = labels[idx] || `补充要素${idx + 1}`;
      let val = parts[idx]?.trim() || '';
      if (!val && label.includes('出口享惠') && direction === 'import') {
        val = '3:不适用于进口报关单';
      }
      return { label, value: val };
    });
  }, [initialSpecModel, templateElements, direction]);

  const [rows, setRows] = useState(initialRows);

  if (!open) return null;

  const joined = rows
    .map((r) => r.value.trim())
    .filter((_, idx) => {
      // 保留中间值，去掉末尾全空的可选项（如 GTIN/CAS）
      const hasLaterValue = rows.slice(idx).some((x) => x.value.trim() !== '');
      return hasLaterValue;
    })
    .join('|');

  const byteLen = getUtf8Bytes(joined);
  const overLimit = byteLen > 255;

  const handleSave = () => {
    const fields: Record<string, string> = {};
    rows.forEach((r) => {
      if (r.label.trim()) fields[r.label.trim()] = r.value.trim();
    });
    onConfirm(joined, fields);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-2xl rounded-xl bg-white shadow-2xl border border-slate-200 flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-semibold text-slate-900">规范申报要素结构化拼装</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              商品：{itemName || '未命名'} · HS编码：{hsCode || '未填写'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3 flex-1">
          {rows.map((row, idx) => {
            const isBrandType = row.label.includes('品牌类型');
            const isBenefit = row.label.includes('享惠');
            return (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-4 flex items-center gap-1.5">
                  <span className="text-xs font-mono text-slate-600 w-5">{idx}:</span>
                  <input
                    type="text"
                    value={row.label}
                    onChange={(e) => {
                      const next = [...rows];
                      next[idx] = { ...next[idx], label: e.target.value };
                      setRows(next);
                    }}
                    className="w-full text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5"
                  />
                </div>
                <div className="col-span-7">
                  {isBrandType ? (
                    <select
                      value={row.value}
                      onChange={(e) => {
                        const next = [...rows];
                        next[idx] = { ...next[idx], value: e.target.value };
                        setRows(next);
                      }}
                      className="w-full text-sm border border-slate-300 rounded-md px-2.5 py-1.5 bg-white focus:border-blue-500 focus:outline-none"
                    >
                      <option value="">请选择品牌类型...</option>
                      {BRAND_TYPES.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : isBenefit ? (
                    <select
                      value={row.value}
                      onChange={(e) => {
                        const next = [...rows];
                        next[idx] = { ...next[idx], value: e.target.value };
                        setRows(next);
                      }}
                      className="w-full text-sm border border-slate-300 rounded-md px-2.5 py-1.5 bg-white focus:border-blue-500 focus:outline-none"
                    >
                      <option value="">请选择出口享惠情况...</option>
                      {EXPORT_BENEFIT_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={row.value}
                      placeholder={`填写${row.label}（不适用可填无）`}
                      onChange={(e) => {
                        const next = [...rows];
                        next[idx] = { ...next[idx], value: e.target.value };
                        setRows(next);
                      }}
                      className="w-full text-sm border border-slate-300 rounded-md px-2.5 py-1.5 focus:border-blue-500 focus:outline-none"
                    />
                  )}
                </div>
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                    className="p-1.5 text-slate-600 hover:text-red-500 rounded"
                    title="删除此要素"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setRows([...rows, { label: `补充要素${rows.length + 1}`, value: '' }])}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 pt-1"
          >
            <Plus className="w-3.5 h-3.5" /> 新增自定义申报要素项
          </button>

          {/* 实时拼装预览与字节计数 */}
          <div className="mt-4 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-700">单一窗口规范申报拼装结果预览</span>
              <span
                className={`text-xs font-medium flex items-center gap-1 ${
                  overLimit ? 'text-red-600' : byteLen > 210 ? 'text-amber-600' : 'text-emerald-600'
                }`}
              >
                {overLimit ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                {byteLen} / 255 字节
              </span>
            </div>
            <div className="text-xs font-mono text-slate-800 break-all bg-white p-2.5 rounded border border-slate-200 min-h-[44px]">
              {joined || <span className="text-slate-600">填写上方各要素后自动用半角竖线「|」拼装</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50 rounded-b-xl">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200/70 rounded-lg"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm"
          >
            确认并回填规格型号
          </button>
        </div>
      </div>
    </div>
  );
};

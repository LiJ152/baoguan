import React, { useState } from 'react';
import { FileText, Package, Ship, Cpu, Copy, Check } from 'lucide-react';
import { SimulatedDocument } from '@shared/types/training.js';

interface SimulatedDocViewerProps {
  documents: SimulatedDocument[];
}

const DOC_META: Record<
  SimulatedDocument['docType'],
  { label: string; bar: string; stamp: string; icon: React.FC<{ className?: string }> }
> = {
  commercial_invoice: {
    label: '商业发票',
    bar: 'from-[#0f294a] to-[#1d4ed8]',
    stamp: 'INVOICE',
    icon: FileText,
  },
  packing_list: {
    label: '装箱单',
    bar: 'from-emerald-800 to-emerald-600',
    stamp: 'PACKING',
    icon: Package,
  },
  bill_of_lading: {
    label: '提运单',
    bar: 'from-indigo-900 to-indigo-600',
    stamp: 'B/L COPY',
    icon: Ship,
  },
  product_spec: {
    label: '产品说明书',
    bar: 'from-violet-900 to-purple-600',
    stamp: 'TECH SPEC',
    icon: Cpu,
  },
};

export const SimulatedDocViewer: React.FC<SimulatedDocViewerProps> = ({ documents }) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const current = documents[activeIdx] || documents[0];

  if (!current) return null;

  const currentMeta = DOC_META[current.docType];

  const copyValue = (key: string, val: string) => {
    void navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1400);
  };

  return (
    <div className="space-y-3">
      {/* 单据切换 Tabs（清晰高对比） */}
      <div className="flex flex-wrap gap-1.5">
        {documents.map((doc, idx) => {
          const meta = DOC_META[doc.docType];
          const Icon = meta.icon;
          const active = idx === activeIdx;
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                active
                  ? 'bg-[#0f294a] text-white shadow-sm'
                  : 'bg-white/90 text-slate-600 border border-slate-300/80 hover:bg-white hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {meta.label}
            </button>
          );
        })}
      </div>

      {/* 立体仿真纸质单据卡（带彩色身份顶条 + 印章 + 阴影浮起） */}
      <div className="bg-white rounded-2xl border border-slate-300/80 shadow-lg overflow-hidden text-xs">
        {/* 彩色单据顶栏 */}
        <div className={`relative bg-gradient-to-r ${currentMeta.bar} text-white px-5 py-3.5`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-bold text-sm tracking-wide">{current.title}</h3>
              <div className="mt-1 flex items-center gap-2 text-xs text-blue-100">
                <span>NO.</span>
                <button
                  type="button"
                  onClick={() => copyValue('docNo', current.docNo)}
                  className="inline-flex items-center gap-1 font-mono font-bold text-amber-300 hover:bg-white/10 px-1.5 py-0.5 rounded transition-colors"
                  title="点击复制单号"
                >
                  {current.docNo}
                  {copiedKey === 'docNo' ? (
                    <Check className="w-3 h-3 text-emerald-300" />
                  ) : (
                    <Copy className="w-3 h-3 opacity-80" />
                  )}
                </button>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="inline-block border border-white/60 text-white text-xs font-mono font-bold px-2 py-0.5 rounded tracking-wider">
                {currentMeta.stamp}
              </span>
              <div className="text-xs text-blue-100 font-mono mt-1">{current.date}</div>
            </div>
          </div>
        </div>

        <div className="p-4 space-y-3.5 text-[13px]">
          {/* 发方 / 收方 */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-600">
                  SELLER / SHIPPER（卖方/发方）
                </div>
                <div className="font-bold text-slate-900 mt-0.5">{current.sellerOrShipper}</div>
              </div>
              <button
                type="button"
                onClick={() => copyValue('seller', current.sellerOrShipper)}
                className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                title="复制发方名称"
              >
                {copiedKey === 'seller' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <div className="border-t border-slate-200 pt-2.5">
              <div className="text-xs font-semibold text-slate-600">
                BUYER / CONSIGNEE（买方/收方）
              </div>
              <div className="font-semibold text-slate-900 mt-0.5">{current.buyerOrConsignee}</div>
            </div>
          </div>

          {/* 关键字段（支持点击复制） */}
          <div className="space-y-2">
            {current.highlights.map((h, i) => {
              const key = `hl-${i}`;
              return (
                <div
                  key={i}
                  onClick={() => copyValue(key, h.value)}
                  title="点击复制此内容"
                  className={`group flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                    h.emphasis
                      ? 'bg-blue-50/80 border-blue-200 border-l-4 border-l-blue-600 hover:bg-blue-50'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="text-slate-700 font-medium shrink-0">{h.label}</span>
                  <span className="flex items-center gap-1.5 text-right font-mono font-bold text-slate-900">
                    {h.value}
                    {copiedKey === key ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-blue-600 opacity-60 group-hover:opacity-100 shrink-0" />
                    )}
                  </span>
                </div>
              );
            })}
          </div>

          {/* 商品明细 */}
          {current.items && current.items.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-700 border-b border-slate-200">
                GOODS DESCRIPTION（货品明细）
              </div>
              <div className="divide-y divide-slate-200/70 bg-white">
                {current.items.map((row) => (
                  <div key={row.lineNo} className="p-3.5 space-y-1.5">
                    <div className="font-bold text-slate-900 text-sm">
                      #{row.lineNo} {row.description}
                    </div>
                    {row.model && (
                      <div className="text-xs text-slate-600 font-mono">Model: {row.model}</div>
                    )}
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 text-xs font-mono text-slate-700">
                      <span>数量: {row.qty}</span>
                      {row.unitPrice && <span>单价: {row.unitPrice}</span>}
                      {row.amount && <span className="font-bold text-blue-700">金额: {row.amount}</span>}
                      {row.netWeight && <span>净重: {row.netWeight}</span>}
                      {row.origin && <span>原产: {row.origin}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 底部汇总 */}
          <div className="rounded-xl bg-[#0f294a] text-white p-3.5 space-y-1.5">
            {current.summaryLines.map((s, i) => (
              <div key={i} className="flex items-center justify-between gap-2 text-xs">
                <span className="text-blue-100 font-medium">{s.label}</span>
                <span className={`font-mono ${s.emphasis ? 'font-bold text-amber-300 text-sm' : 'text-white font-semibold'}`}>
                  {s.value}
                </span>
              </div>
            ))}
          </div>

          {current.footerNote && (
            <div className="text-xs text-slate-800 bg-amber-50 px-3 py-2 rounded-lg border border-amber-200">
              备注：{current.footerNote}
            </div>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-700 text-center font-medium">
        点击单号或蓝色高亮行即可一键复制，直接粘贴进右侧表单
      </p>
    </div>
  );
};

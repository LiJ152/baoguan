import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Package, Ship, Cpu, Copy, Check, ArrowUpRight, Compass } from 'lucide-react';
import { SimulatedDocument } from '@shared/types/training.js';
import { copyTextReliable } from '../utils/clipboard';
import { matchDocumentTarget } from '@shared/training/docFieldMatcher.js';

interface SimulatedDocViewerProps {
  documents: SimulatedDocument[];
  activeFieldPath?: string | null;
  direction?: 'import' | 'export';
  allowQuickFill?: boolean;
  onQuickFill?: (fieldPath: string, rawValue: string) => void;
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

export const SimulatedDocViewer: React.FC<SimulatedDocViewerProps> = ({
  documents,
  activeFieldPath = null,
  direction = 'import',
  allowQuickFill = true,
  onQuickFill,
}) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const matchTarget = useMemo(
    () => matchDocumentTarget(documents, activeFieldPath, direction),
    [documents, activeFieldPath, direction]
  );

  // 切换关卡时重置回第一张单据
  useEffect(() => {
    setActiveIdx(0);
  }, [documents]);

  // 右侧聚焦输入框时，自动切换到对应单据并滚动高亮区块到视野中
  useEffect(() => {
    if (!matchTarget) return;
    setActiveIdx(matchTarget.docIndex);
    const timer = window.setTimeout(() => {
      const targetEl = containerRef.current?.querySelector('[data-doc-matched="true"]') as HTMLElement | null;
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [matchTarget?.docId, matchTarget?.section, matchTarget?.index, activeFieldPath]);

  const current = documents[activeIdx] || documents[0];
  if (!current) return null;

  const currentMeta = DOC_META[current.docType];

  const isSectionMatched = (section: string, index?: number) => {
    if (!matchTarget || matchTarget.docId !== current.id) return false;
    if (matchTarget.section !== section) return false;
    if (index !== undefined && matchTarget.index !== index) return false;
    return true;
  };

  const copyValue = (key: string, val: string) => {
    void copyTextReliable(val).then((ok) => {
      if (ok) {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1400);
      }
    });
  };

  const renderQuickFillBtn = (rawValue?: string, darkBg = false) => {
    if (!allowQuickFill || !activeFieldPath || !onQuickFill || !rawValue) return null;
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onQuickFill(activeFieldPath, rawValue);
        }}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold transition-all shrink-0 ${
          darkBg
            ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-xs'
            : 'bg-amber-500 hover:bg-amber-600 text-white shadow-xs'
        }`}
        title="自动清洗单位并填入右侧当前输入框"
      >
        填入右侧
        <ArrowUpRight className="w-3.5 h-3.5" />
      </button>
    );
  };

  return (
    <div ref={containerRef} className="space-y-3">
      {/* 联动来源导航条（当右侧聚焦栏位并命中单据时显示） */}
      {matchTarget && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs shadow-2xs">
          <div className="flex items-center gap-1.5 font-semibold min-w-0">
            <Compass className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="truncate">{matchTarget.hintLabel}</span>
          </div>
          {matchTarget.docIndex !== activeIdx && (
            <button
              type="button"
              onClick={() => setActiveIdx(matchTarget.docIndex)}
              className="text-xs font-bold text-amber-800 hover:underline shrink-0"
            >
              跳回对应单据
            </button>
          )}
        </div>
      )}

      {/* 单据切换 Tabs（清晰高对比，带命中圆点标记） */}
      <div className="flex flex-wrap gap-1.5">
        {documents.map((doc, idx) => {
          const meta = DOC_META[doc.docType];
          const Icon = meta.icon;
          const active = idx === activeIdx;
          const isTargetDoc = matchTarget?.docIndex === idx;
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                active
                  ? 'bg-[#0f294a] text-white! shadow-sm'
                  : 'bg-white/95 text-slate-700 border border-slate-300/80 hover:bg-white hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {meta.label}
              {isTargetDoc && (
                <span className="w-2 h-2 rounded-full bg-amber-400 ring-2 ring-amber-400/30" />
              )}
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
              <div
                data-doc-matched={isSectionMatched('docNo') ? 'true' : undefined}
                className={`mt-1 flex flex-wrap items-center gap-2 text-xs text-blue-100 rounded-lg transition-all ${
                  isSectionMatched('docNo') ? 'bg-amber-400/20 px-2 py-1 ring-2 ring-amber-300' : ''
                }`}
              >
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
                {isSectionMatched('docNo') && renderQuickFillBtn(current.docNo, true)}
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
            <div
              data-doc-matched={isSectionMatched('seller') ? 'true' : undefined}
              className={`flex items-start justify-between gap-2 rounded-lg transition-all ${
                isSectionMatched('seller') ? 'bg-amber-50 p-2 -m-2 border border-amber-400 doc-target-highlight' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <span>SELLER / SHIPPER（卖方/发方）</span>
                  {isSectionMatched('seller') && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 font-bold text-xs">
                      对应当前格子
                    </span>
                  )}
                </div>
                <div className="font-bold text-slate-900 mt-0.5 break-words">{current.sellerOrShipper}</div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {isSectionMatched('seller') && renderQuickFillBtn(current.sellerOrShipper)}
                <button
                  type="button"
                  onClick={() => copyValue('seller', current.sellerOrShipper)}
                  className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded"
                  title="复制发方名称"
                >
                  {copiedKey === 'seller' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div
              data-doc-matched={isSectionMatched('buyer') ? 'true' : undefined}
              className={`border-t border-slate-200 pt-2.5 flex items-start justify-between gap-2 rounded-lg transition-all ${
                isSectionMatched('buyer') ? 'bg-amber-50 p-2 -mx-2 border border-amber-400 doc-target-highlight' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <span>BUYER / CONSIGNEE（买方/收方）</span>
                  {isSectionMatched('buyer') && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 font-bold text-xs">
                      对应当前格子
                    </span>
                  )}
                </div>
                <div className="font-semibold text-slate-900 mt-0.5 break-words">{current.buyerOrConsignee}</div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {isSectionMatched('buyer') && renderQuickFillBtn(current.buyerOrConsignee)}
                <button
                  type="button"
                  onClick={() => copyValue('buyer', current.buyerOrConsignee)}
                  className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded"
                  title="复制收方名称"
                >
                  {copiedKey === 'buyer' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* 关键字段（支持点击复制 + 联动高亮 + 一键填入） */}
          <div className="space-y-2">
            {current.highlights.map((h, i) => {
              const key = `hl-${i}`;
              const matched = isSectionMatched('highlight', i);
              return (
                <div
                  key={i}
                  data-doc-matched={matched ? 'true' : undefined}
                  onClick={() => copyValue(key, h.value)}
                  title="点击复制此内容"
                  className={`group flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg border cursor-pointer transition-all ${
                    matched
                      ? 'bg-amber-50 border-amber-400 border-l-4 border-l-amber-500 doc-target-highlight'
                      : h.emphasis
                        ? 'bg-blue-50/80 border-blue-200 border-l-4 border-l-blue-600 hover:bg-blue-50'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-slate-700 font-medium">{h.label}</span>
                    {matched && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 font-bold text-xs">
                        当前项
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 ml-auto">
                    <span className="flex items-center gap-1.5 text-right font-mono font-bold text-slate-900">
                      {h.value}
                      {copiedKey === key ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-blue-600 opacity-60 group-hover:opacity-100 shrink-0" />
                      )}
                    </span>
                    {matched && renderQuickFillBtn(h.value)}
                  </div>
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
                {current.items.map((row, idx) => {
                  const matched = isSectionMatched('item', idx);
                  return (
                    <div
                      key={row.lineNo}
                      data-doc-matched={matched ? 'true' : undefined}
                      className={`p-3.5 space-y-1.5 transition-all ${
                        matched ? 'bg-amber-50/90 border-l-4 border-l-amber-500 doc-target-highlight' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-slate-900 text-sm">
                          #{row.lineNo} {row.description}
                        </div>
                        {matched && renderQuickFillBtn(matchTarget?.extractableValue)}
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
                  );
                })}
              </div>
            </div>
          )}

          {/* 底部汇总 */}
          <div className="rounded-xl bg-[#0f294a] text-white p-3.5 space-y-1.5">
            {current.summaryLines.map((s, i) => {
              const matched = isSectionMatched('summary', i);
              const key = `sum-${i}`;
              return (
                <div
                  key={i}
                  data-doc-matched={matched ? 'true' : undefined}
                  onClick={() => copyValue(key, s.value)}
                  className={`flex flex-wrap items-center justify-between gap-2 text-xs rounded-lg px-2 py-1 -mx-2 cursor-pointer transition-all ${
                    matched ? 'bg-amber-400/20 ring-2 ring-amber-300' : 'hover:bg-white/10'
                  }`}
                >
                  <span className="text-blue-100 font-medium">{s.label}</span>
                  <div className="flex items-center gap-2 ml-auto">
                    <span className={`font-mono ${s.emphasis || matched ? 'font-bold text-amber-300 text-sm' : 'text-white font-semibold'}`}>
                      {s.value}
                    </span>
                    {matched && renderQuickFillBtn(s.value, true)}
                  </div>
                </div>
              );
            })}
          </div>

          {current.footerNote && (
            <div
              data-doc-matched={isSectionMatched('footerNote') ? 'true' : undefined}
              className={`flex items-center justify-between gap-2 text-xs text-slate-800 bg-amber-50 px-3 py-2 rounded-lg border border-amber-200 ${
                isSectionMatched('footerNote') ? 'doc-target-highlight' : ''
              }`}
            >
              <span>备注：{current.footerNote}</span>
              {isSectionMatched('footerNote') && renderQuickFillBtn(current.footerNote)}
            </div>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-700 text-center font-medium">
        {allowQuickFill
          ? '点击右侧任意格子，左侧自动定位对应单据来源；可一键填入或点击复制'
          : '大考模式：点击右侧格子可对照单据，点击单据行可复制内容'}
      </p>
    </div>
  );
};

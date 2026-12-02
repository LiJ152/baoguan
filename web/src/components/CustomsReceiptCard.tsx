import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ReceiptText,
  Clock,
  ChevronDown,
  ChevronUp,
  Building2,
} from 'lucide-react';
import { CustomsReceipt } from '@shared/types/training.js';

interface CustomsReceiptCardProps {
  receipt: CustomsReceipt;
}

function formatDuration(sec?: number): string {
  if (!sec || sec <= 0) return '--';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m} 分 ${String(s).padStart(2, '0')} 秒` : `${s} 秒`;
}

export const CustomsReceiptCard: React.FC<CustomsReceiptCardProps> = ({ receipt }) => {
  const [showTaxBill, setShowTaxBill] = useState(receipt.status === 'released');

  const theme =
    receipt.status === 'released'
      ? {
          headerBg: 'from-emerald-900 via-emerald-800 to-teal-700',
          border: 'border-emerald-300',
          stamp: 'border-emerald-300 text-emerald-200 bg-emerald-950/35',
          step3Text: '海关放行',
          step3Icon: CheckCircle2,
        }
      : receipt.status === 'inspection'
        ? {
            headerBg: 'from-amber-800 via-amber-700 to-orange-700',
            border: 'border-amber-300',
            stamp: 'border-amber-200 text-amber-100 bg-amber-950/35',
            step3Text: '布控查验',
            step3Icon: AlertTriangle,
          }
        : {
            headerBg: 'from-rose-900 via-rose-800 to-red-700',
            border: 'border-rose-300',
            stamp: 'border-rose-200 text-rose-100 bg-rose-950/35',
            step3Text: '电子退单',
            step3Icon: XCircle,
          };

  const Step3Icon = theme.step3Icon;

  return (
    <div className={`rounded-2xl border ${theme.border} bg-white shadow-md overflow-hidden`}>
      {/* 顶部仿真电子口岸回执抬头 */}
      <div className={`relative bg-gradient-to-r ${theme.headerBg} text-white px-5 py-4`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90">
              <Building2 className="w-3.5 h-3.5" />
              中国电子口岸 · 单一窗口模拟回执
            </div>
            <h3 className="text-base font-bold tracking-wide">{receipt.statusTitle}</h3>
            <div className="flex flex-wrap items-center gap-3 text-xs text-white/85 font-mono">
              <span>回执号：{receipt.receiptNo}</span>
              <span>口岸：{receipt.customsOffice}</span>
            </div>
          </div>

          {/* 仿真电子印章 */}
          <div
            className={`px-3 py-1.5 rounded-xl border-2 font-bold text-sm tracking-widest -rotate-3 select-none ${theme.stamp}`}
          >
            {receipt.stampText}
          </div>
        </div>

        {/* 三段式通关流转进度 */}
        <div className="mt-4 pt-3 border-t border-white/20 grid grid-cols-3 gap-2 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-white">
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>① 申报上载成功</span>
          </div>
          <div className="flex items-center gap-1.5 font-semibold text-white">
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>② 电子审单完成</span>
          </div>
          <div className="flex items-center gap-1.5 font-bold text-amber-200">
            <Step3Icon className="w-4 h-4 shrink-0" />
            <span>③ {theme.step3Text}</span>
          </div>
        </div>
      </div>

      {/* 回执正文 */}
      <div className="p-4 space-y-3 text-[13px]">
        <p className="text-slate-800 leading-relaxed font-medium">{receipt.officialMessage}</p>

        {/* 做单用时与效率 */}
        {receipt.elapsedSeconds ? (
          <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold">
            <Clock className="w-3.5 h-3.5 text-[#0f294a]" />
            <span>本次制单耗时：{formatDuration(receipt.elapsedSeconds)}</span>
            {receipt.efficiencyLabel && (
              <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold">
                {receipt.efficiencyLabel}
              </span>
            )}
          </div>
        ) : null}

        {/* 回执处置意见 */}
        {receipt.actionItems.length > 0 && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5">
            <div className="text-xs font-bold text-slate-700">海关回执意见与处置指引：</div>
            <ul className="space-y-1 text-xs text-slate-700 leading-relaxed">
              {receipt.actionItems.map((line, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="text-slate-700 font-mono">•</span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 模拟海关进口税款缴款书（仅进口放行/查验时显示） */}
        {receipt.taxBill && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTaxBill((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-[#0f294a] hover:bg-blue-50 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <ReceiptText className="w-4 h-4 text-blue-700" />
                模拟《海关进口税款专用缴款书》 · 合计应缴 ¥{receipt.taxBill.totalTax.toFixed(2)}
              </span>
              {showTaxBill ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showTaxBill && (
              <div className="px-4 pb-3.5 pt-1 border-t border-blue-200/70 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between text-slate-600 font-mono">
                  <span>税单号：{receipt.taxBill.billNo}</span>
                  <span>{receipt.taxBill.currencyNote}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                    <div className="text-slate-600">完税价格</div>
                    <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                      ¥{receipt.taxBill.dutiableValueCny.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                    <div className="text-slate-600">进口关税</div>
                    <div className="font-mono font-bold text-blue-700 text-sm mt-0.5">
                      ¥{receipt.taxBill.dutyAmount.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                    <div className="text-slate-600">进口消费税</div>
                    <div className="font-mono font-bold text-amber-700 text-sm mt-0.5">
                      ¥{receipt.taxBill.consumptionTaxAmount.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                    <div className="text-slate-600">进口增值税</div>
                    <div className="font-mono font-bold text-emerald-700 text-sm mt-0.5">
                      ¥{receipt.taxBill.vatAmount.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

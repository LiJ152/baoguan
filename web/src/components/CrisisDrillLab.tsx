import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  MessageSquareQuote,
  RotateCcw,
} from 'lucide-react';
import { CRISIS_SCENARIOS } from '@shared/training/learningLibrary.js';
import { copyTextReliable } from '../utils/clipboard';

interface CrisisDrillLabProps {
  onBackToMap: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CrisisDrillLab: React.FC<CrisisDrillLabProps> = ({ onBackToMap, onNotify }) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [selectedMap, setSelectedMap] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scenario = CRISIS_SCENARIOS[activeIdx];
  const chosenId = selectedMap[scenario.id];
  const chosenOpt = scenario.options.find((o) => o.id === chosenId);
  const answeredCount = Object.keys(selectedMap).length;
  const correctCount = CRISIS_SCENARIOS.filter((sc) => {
    const sel = selectedMap[sc.id];
    return sc.options.find((o) => o.id === sel)?.isBest;
  }).length;

  const copyScript = (id: string, text: string) => {
    void copyTextReliable(text).then((ok) => {
      if (ok) {
        setCopiedId(id);
        onNotify('已复制专业沟通话术，可直接粘贴发给客户或货代', 'success');
        window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
      } else {
        onNotify('复制失败，请手动选中话术复制', 'error');
      }
    });
  };

  return (
    <div className="max-w-5xl mx-auto px-6 py-7 space-y-6">
      {/* 顶栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToMap}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" /> 返回学习地图
          </button>
          <div>
            <h1 className="text-lg font-bold text-slate-950">口岸突发应急情景演练（10 大高频雷区）</h1>
            <p className="text-xs text-slate-700">
              真实上岗最怕遇到查验、删改单、单单打架或客户催着违规——先在这里练熟标准处置与沟通话术
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800">
            已演练 <span className="font-mono text-blue-700">{answeredCount}/{CRISIS_SCENARIOS.length}</span> · 正确{' '}
            <span className="font-mono text-emerald-700">{correctCount}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedMap({});
              setActiveIdx(0);
              onNotify('已重置全部 10 个口岸应急场景', 'info');
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" /> 重新演练
          </button>
        </div>
      </div>

      {/* 主体：左侧 10 场景导航 + 右侧互动处置台 */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        <aside className="md:col-span-4 space-y-2 max-h-[680px] overflow-y-auto pr-1">
          {CRISIS_SCENARIOS.map((sc, idx) => {
            const sel = selectedMap[sc.id];
            const isOk = sel && sc.options.find((o) => o.id === sel)?.isBest;
            const isWrong = sel && !isOk;
            const active = idx === activeIdx;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                  active
                    ? 'bg-[#0f294a] text-white! border-[#0f294a] shadow-md'
                    : 'bg-white text-slate-900 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-bold ${
                        active
                          ? 'bg-amber-400 text-slate-950'
                          : sc.urgency === '高危'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-blue-50 text-blue-800'
                      }`}
                    >
                      {sc.tag}
                    </span>
                    <span className={`text-xs font-mono font-bold ${active ? 'text-blue-100' : 'text-slate-600'}`}>
                      #{idx + 1}
                    </span>
                  </div>
                  {isOk && <CheckCircle2 className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-300' : 'text-emerald-600'}`} />}
                  {isWrong && <XCircle className={`w-4 h-4 shrink-0 ${active ? 'text-rose-300' : 'text-rose-600'}`} />}
                </div>
                <div className={`text-xs font-bold mt-1.5 leading-snug ${active ? 'text-white' : 'text-slate-900'}`}>
                  {sc.title}
                </div>
              </button>
            );
          })}
        </aside>

        <section className="md:col-span-8 bg-white rounded-2xl border border-slate-200 card-elevated overflow-hidden flex flex-col">
          <div className="bg-gradient-to-r from-[#0f294a] to-slate-800 text-white p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <ShieldAlert className="w-4 h-4" />
              现场应急场景 #{activeIdx + 1} · {scenario.tag}（{scenario.urgency}）
            </div>
            <h2 className="text-lg font-bold leading-snug">{scenario.title}</h2>
            <p className="text-sm text-blue-50 leading-relaxed pt-1">{scenario.situation}</p>
          </div>

          <div className="p-5 space-y-5 flex-1">
            {/* 行动选择 */}
            <div className="space-y-2.5">
              <div className="text-sm font-bold text-slate-900">如果你在现场，第一步怎么处理？</div>
              {scenario.options.map((opt, idx) => {
                const isChosen = chosenId === opt.id;
                let cls = 'bg-white border-slate-200 hover:border-blue-400 hover:bg-blue-50/40';
                if (chosenId) {
                  if (opt.isBest) cls = 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-200';
                  else if (isChosen) cls = 'bg-rose-50 border-rose-500 ring-2 ring-rose-200';
                  else cls = 'bg-slate-50 border-slate-200 opacity-75';
                }
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={Boolean(chosenId)}
                    onClick={() => setSelectedMap((prev) => ({ ...prev, [scenario.id]: opt.id }))}
                    className={`w-full text-left p-4 rounded-xl border transition-all flex items-start justify-between gap-3 ${cls}`}
                  >
                    <div className="flex items-start gap-2.5 text-sm font-semibold text-slate-900 leading-relaxed">
                      <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-800 font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <span>{opt.label}</span>
                    </div>
                    {chosenId && opt.isBest && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />}
                    {chosenId && isChosen && !opt.isBest && <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />}
                  </button>
                );
              })}
            </div>

            {/* 选后揭晓：判定点评 + 标准三步处置 + 可复制客户沟通话术 */}
            {chosenOpt && (
              <div className="space-y-4 pt-1">
                <div
                  className={`rounded-xl border p-4 text-sm leading-relaxed ${
                    chosenOpt.isBest
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-rose-50 border-rose-200 text-rose-950'
                  }`}
                >
                  <div className="font-bold mb-1">
                    {chosenOpt.isBest ? '✅ 处置非常专业！' : '⚠ 这样操作会踩大坑！'}
                  </div>
                  <p>{chosenOpt.feedback}</p>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                  <div className="text-sm font-bold text-slate-900">老关务标准处置流程：</div>
                  <ul className="space-y-1.5 text-sm text-slate-800 leading-relaxed">
                    {scenario.standardSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-amber-950 inline-flex items-center gap-1.5">
                      <MessageSquareQuote className="w-4 h-4 text-amber-700" />
                      可直接复制的客户/业务专业沟通话术
                    </span>
                    <button
                      type="button"
                      onClick={() => copyScript(scenario.id, scenario.clientScript)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold"
                    >
                      {copiedId === scenario.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === scenario.id ? '已复制' : '一键复制话术'}
                    </button>
                  </div>
                  <p className="text-sm text-amber-950 leading-relaxed bg-white/80 rounded-lg p-3 border border-amber-200">
                    {scenario.clientScript}
                  </p>
                </div>

                <div className="flex justify-end">
                  {activeIdx < CRISIS_SCENARIOS.length - 1 && (
                    <button
                      type="button"
                      onClick={() => setActiveIdx((i) => i + 1)}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0f294a] hover:bg-blue-900 text-white text-xs font-bold"
                    >
                      演练下一场景 <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

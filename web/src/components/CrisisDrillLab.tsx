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
  Sparkles,
} from 'lucide-react';
import { CRISIS_SCENARIOS } from '@shared/training/learningLibrary.js';
import { copyTextReliable } from '../utils/clipboard';

interface CrisisDrillLabProps {
  onBackToMap?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const CrisisDrillLab: React.FC<CrisisDrillLabProps> = ({ onNotify }) => {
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
  const progressPct = Math.round((answeredCount / Math.max(1, CRISIS_SCENARIOS.length)) * 100);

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
    <div className="max-w-6xl mx-auto px-6 py-6 space-y-5 pb-20">
      {/* 顶部标题与进度概览卡 */}
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-slate-950 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
            口岸突发应急情景演练（{CRISIS_SCENARIOS.length} 大高频雷区 · 含陆运专场）
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            真实上岗最怕遇到查验、删改单、单单打架或客户催着违规——先在这里练熟老关务标准处置与对外沟通话术
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="min-w-[160px] space-y-1">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>
                已演练 <span className="font-mono text-blue-700">{answeredCount}/{CRISIS_SCENARIOS.length}</span>
              </span>
              <span className="text-emerald-700 font-mono">正确 {correctCount}</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-300"
                style={{ width: `${Math.max(answeredCount > 0 ? 8 : 0, progressPct)}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedMap({});
              setActiveIdx(0);
              onNotify(`已重置全部 ${CRISIS_SCENARIOS.length} 个口岸应急场景`, 'info');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> 重新演练
          </button>
        </div>
      </div>

      {/* 主体：左 10 场景一屏完整清单（无内部丑滚动条） + 右沉浸式等高处置台 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <aside className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col shadow-xs">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">全部 10 个高频实战雷区</span>
            <span className="text-xs text-slate-600">点选任意场景切换</span>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {CRISIS_SCENARIOS.map((sc, idx) => {
              const sel = selectedMap[sc.id];
              const isOk = Boolean(sel && sc.options.find((o) => o.id === sel)?.isBest);
              const isWrong = Boolean(sel && !isOk);
              const active = idx === activeIdx;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`w-full text-left px-3.5 py-2.5 transition-colors flex items-start gap-2.5 ${
                    active
                      ? 'bg-[#0f294a] text-white!'
                      : 'bg-white text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                      active
                        ? 'bg-amber-400 text-slate-950'
                        : isOk
                          ? 'bg-emerald-100 text-emerald-800'
                          : isWrong
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {idx + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-bold ${
                          active
                            ? 'text-amber-300'
                            : sc.urgency === '高危'
                              ? 'text-rose-700'
                              : 'text-blue-700'
                        }`}
                      >
                        {sc.tag}
                        <span className={`ml-1.5 font-normal ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                          · {sc.urgency}
                        </span>
                      </span>
                      {isOk && (
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-300' : 'text-emerald-600'}`}
                        />
                      )}
                      {isWrong && (
                        <XCircle
                          className={`w-4 h-4 shrink-0 ${active ? 'text-rose-300' : 'text-rose-600'}`}
                        />
                      )}
                    </div>
                    <div
                      className={`text-xs font-semibold mt-0.5 line-clamp-1 ${
                        active ? 'text-white' : 'text-slate-800'
                      }`}
                      title={sc.title}
                    >
                      {sc.title}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 card-elevated overflow-hidden flex flex-col">
          {/* 顶部情景头 */}
          <div className="bg-gradient-to-r from-[#0f294a] via-[#133258] to-slate-800 text-white p-6 space-y-2.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-300">
                <ShieldAlert className="w-4 h-4" />
                现场应急场景 #{activeIdx + 1} / {CRISIS_SCENARIOS.length} · {scenario.tag}（{scenario.urgency}）
              </div>
              {chosenOpt && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                    chosenOpt.isBest
                      ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-300/40'
                      : 'bg-rose-400/20 text-rose-200 border border-rose-300/40'
                  }`}
                >
                  {chosenOpt.isBest ? '已答对' : '需避坑复盘'}
                </span>
              )}
            </div>
            <h2 className="text-xl font-bold leading-snug">{scenario.title}</h2>
            <p className="text-sm text-blue-50 leading-relaxed pt-1">{scenario.situation}</p>
          </div>

          {/* 答题与解析主体 */}
          <div className="p-6 space-y-5 flex-1 flex flex-col justify-between">
            <div className="space-y-5">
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
                      <div className="flex items-start gap-3 text-sm font-semibold text-slate-900 leading-relaxed">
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

              {/* 未选前：给出有价值的演练提示，填补视觉空白并引导思考 */}
              {!chosenOpt && (
                <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 p-4 flex items-start gap-3">
                  <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-slate-700 leading-relaxed space-y-1">
                    <div className="font-bold text-slate-900">做出选择后，立即解锁 3 项上岗实战干货：</div>
                    <div>① 你的第一反应在海关口岸会引发什么真实后果；② 老关务标准三步应急处置流程；③ 可一键复制直接发给客户/业务员的得体沟通话术。</div>
                  </div>
                </div>
              )}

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
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-amber-950 inline-flex items-center gap-1.5">
                        <MessageSquareQuote className="w-4 h-4 text-amber-700" />
                        可直接复制的客户/业务专业沟通话术
                      </span>
                      <button
                        type="button"
                        onClick={() => copyScript(scenario.id, scenario.clientScript)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold"
                      >
                        {copiedId === scenario.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === scenario.id ? '已复制' : '一键复制话术'}
                      </button>
                    </div>
                    <p className="text-sm text-amber-950 leading-relaxed bg-white/85 rounded-lg p-3 border border-amber-200">
                      {scenario.clientScript}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* 底部固定切换条：保证左右高度协调且随时可切题 */}
            <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={activeIdx === 0}
                onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-800"
              >
                <ArrowLeft className="w-4 h-4" /> 上一场景
              </button>

              <span className="text-xs font-mono text-slate-600">
                场景 {activeIdx + 1} / {CRISIS_SCENARIOS.length}
              </span>

              <button
                type="button"
                disabled={activeIdx >= CRISIS_SCENARIOS.length - 1}
                onClick={() => setActiveIdx((i) => Math.min(CRISIS_SCENARIOS.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f294a] hover:bg-blue-900 disabled:opacity-40 text-white! text-xs font-bold"
              >
                下一场景 <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

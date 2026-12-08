import React, { useEffect, useMemo, useState } from 'react';
import {
  Truck,
  Ship,
  Plane,
  CheckCircle2,
  Circle,
  Clock,
  Users,
  FileText,
  AlertTriangle,
  MessageSquareQuote,
  Copy,
  Check,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  ListChecks,
  Shuffle,
  Trophy,
  XCircle,
  Compass,
} from 'lucide-react';
import {
  CUSTOMS_WORKFLOW_SCENARIOS,
  WorkflowScenarioId,
  WorkflowStepItem,
  WorkflowToolActionType,
  buildShuffledWorkflowQuiz,
} from '@shared/training/customsWorkflow.js';
import { copyTextReliable } from '../utils/clipboard';

interface CustomsWorkflowLabProps {
  userId?: string;
  onNavigateTool: (type: WorkflowToolActionType, lessonId?: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const CHECK_STORAGE_PREFIX = 'tg_workflow_checks_v1_';

export const CustomsWorkflowLab: React.FC<CustomsWorkflowLabProps> = ({
  userId = 'default',
  onNavigateTool,
  onNotify,
}) => {
  const [scenarioId, setScenarioId] = useState<WorkflowScenarioId>('land_import');
  const [mode, setMode] = useState<'guide' | 'quiz'>('guide');
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // 跟单打勾记录（按用户和场景持久化）
  const storageKey = `${CHECK_STORAGE_PREFIX}${userId}`;
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(`${CHECK_STORAGE_PREFIX}${userId}`);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      setCheckedMap(raw ? (JSON.parse(raw) as Record<string, boolean>) : {});
    } catch {
      setCheckedMap({});
    }
  }, [storageKey]);

  // 顺序通关小测状态
  const [quizPool, setQuizPool] = useState<WorkflowStepItem[]>(() =>
    buildShuffledWorkflowQuiz('land_import')
  );
  const [pickedOrder, setPickedOrder] = useState<number[]>([]); // 按点击顺序存 stepNo
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const scenario = useMemo(
    () =>
      CUSTOMS_WORKFLOW_SCENARIOS.find((s) => s.id === scenarioId) ||
      CUSTOMS_WORKFLOW_SCENARIOS[0],
    [scenarioId]
  );

  const currentStep = scenario.steps[activeStepIdx] || scenario.steps[0];

  const switchScenario = (nextId: WorkflowScenarioId) => {
    setScenarioId(nextId);
    setActiveStepIdx(0);
    setQuizPool(buildShuffledWorkflowQuiz(nextId));
    setPickedOrder([]);
    setQuizSubmitted(false);
  };

  const getCheckKey = (scId: WorkflowScenarioId, stepNo: number, itemIdx: number) =>
    `${scId}:${stepNo}:${itemIdx}`;

  const toggleCheck = (stepNo: number, itemIdx: number) => {
    const key = getCheckKey(scenario.id, stepNo, itemIdx);
    setCheckedMap((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const resetScenarioChecks = () => {
    setCheckedMap((prev) => {
      const next: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(`${scenario.id}:`)) next[k] = v;
      }
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    onNotify(`已清空「${scenario.name}」的全部跟单勾选记录`, 'info');
  };

  const totalChecklistItems = useMemo(
    () => scenario.steps.reduce((sum, st) => sum + st.checklist.length, 0),
    [scenario]
  );

  const doneChecklistItems = useMemo(() => {
    let count = 0;
    for (const st of scenario.steps) {
      st.checklist.forEach((_, idx) => {
        if (checkedMap[getCheckKey(scenario.id, st.stepNo, idx)]) count += 1;
      });
    }
    return count;
  }, [scenario, checkedMap]);

  const progressPct = Math.round((doneChecklistItems / Math.max(1, totalChecklistItems)) * 100);

  const handleCopyScript = (key: string, text: string) => {
    void copyTextReliable(text).then((ok) => {
      if (ok) {
        setCopiedKey(key);
        onNotify('已复制专业跟单沟通话术，可直接粘贴发微信给货代或客户', 'success');
        window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
      } else {
        onNotify('复制失败，请手动选中话术复制', 'error');
      }
    });
  };

  // 小测交互
  const startNewQuiz = (targetId: WorkflowScenarioId = scenario.id) => {
    setQuizPool(buildShuffledWorkflowQuiz(targetId));
    setPickedOrder([]);
    setQuizSubmitted(false);
  };

  const togglePickQuizStep = (stepNo: number) => {
    if (quizSubmitted) return;
    setPickedOrder((prev) => {
      if (prev.includes(stepNo)) {
        return prev.filter((n) => n !== stepNo);
      }
      return [...prev, stepNo];
    });
  };

  const quizCorrectCount = useMemo(() => {
    if (!quizSubmitted) return 0;
    return pickedOrder.filter((stepNo, idx) => stepNo === idx + 1).length;
  }, [quizSubmitted, pickedOrder]);

  const quizScore = Math.round((quizCorrectCount / Math.max(1, scenario.steps.length)) * 100);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5 pb-20">
      {/* 顶部标题、模式切换与 4 场景切换卡 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-950 flex items-center gap-2">
              <Compass className="w-5 h-5 text-blue-600 shrink-0" />
              报关全流程实战沙盘（陆运 / 海运 / 空运）
            </h1>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              优先覆盖公路陆路口岸进/出口，并兼顾海运、空运全节奏——支持跟单逐项打勾防漏、一键复制催单话术与 2 分钟流程顺序小测
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 border border-slate-200 p-1 text-xs font-bold shrink-0">
            <button
              type="button"
              onClick={() => setMode('guide')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                mode === 'guide'
                  ? 'bg-[#0f294a] text-white! shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              跟单实操清单
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('quiz');
                if (quizPool.length === 0) startNewQuiz();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                mode === 'quiz'
                  ? 'bg-[#0f294a] text-white! shadow-xs'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5" />
              流程顺序通关小测
            </button>
          </div>
        </div>

        {/* 6 套真实场景切换胶囊（陆运优先，手机 2x3，桌面 3x2） */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
          {CUSTOMS_WORKFLOW_SCENARIOS.map((sc) => {
            const active = sc.id === scenario.id;
            const Icon = sc.transport === 'land' ? Truck : sc.transport === 'sea' ? Ship : Plane;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => switchScenario(sc.id)}
                className={`text-left p-3 rounded-xl border transition-all ${
                  active
                    ? sc.direction === 'import'
                      ? 'bg-blue-600 border-blue-700 text-white! shadow-sm'
                      : 'bg-teal-600 border-teal-700 text-white! shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-white hover:border-blue-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 text-xs font-bold">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{sc.name}</span>
                  </div>
                  {sc.transport === 'land' && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 ${
                        active ? 'bg-amber-400 text-slate-950' : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      主力
                    </span>
                  )}
                </div>
                <div
                  className={`text-xs mt-1 line-clamp-1 ${
                    active ? 'text-white/90' : 'text-slate-600'
                  }`}
                >
                  {sc.rhythmTip}
                </div>
              </button>
            );
          })}
        </div>

        {/* 当前场景节奏提示 & 跟单打勾进度 */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-700 leading-relaxed min-w-0 sm:flex-1">
            <span className="font-bold text-slate-900">本场景核心节奏：</span>
            {scenario.summary}
          </div>

          {mode === 'guide' && (
            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
              <div className="flex-1 sm:flex-none sm:min-w-[140px] space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>跟单清单进度</span>
                  <span className="font-mono text-blue-700">
                    {doneChecklistItems}/{totalChecklistItems}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={resetScenarioChecks}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" /> 清空打勾
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 模式 1：跟单实操清单 */}
      {mode === 'guide' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* 左侧：7 步全流程纵览（一屏完整呈现无内部丑滚动条） */}
          <aside className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col shadow-xs">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">{scenario.name}（共 7 步）</span>
              <span className="text-xs text-slate-600">点击切换环节</span>
            </div>

            <div className="divide-y divide-slate-100 flex-1">
              {scenario.steps.map((st, idx) => {
                const active = idx === activeStepIdx;
                const stepDoneCount = st.checklist.filter(
                  (_, i) => checkedMap[getCheckKey(scenario.id, st.stepNo, i)]
                ).length;
                const stepAllDone = stepDoneCount === st.checklist.length;
                return (
                  <button
                    key={st.stepNo}
                    type="button"
                    onClick={() => setActiveStepIdx(idx)}
                    className={`w-full text-left px-3.5 py-3 transition-colors flex items-start gap-2.5 ${
                      active
                        ? 'bg-[#0f294a] text-white!'
                        : 'bg-white text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                        active
                          ? 'bg-amber-400 text-slate-950'
                          : stepAllDone
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {st.stepNo}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-semibold ${
                            active ? 'text-amber-300' : 'text-blue-700'
                          }`}
                        >
                          {st.timingBadge}
                        </span>
                        <span
                          className={`text-xs font-mono shrink-0 ${
                            active
                              ? 'text-blue-100'
                              : stepAllDone
                                ? 'text-emerald-700 font-bold'
                                : 'text-slate-500'
                          }`}
                        >
                          {stepAllDone ? '✓ 已清' : `${stepDoneCount}/${st.checklist.length}`}
                        </span>
                      </div>
                      <div
                        className={`text-xs font-bold mt-0.5 leading-snug ${
                          active ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        {st.title}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* 右侧：当前步骤实操工作卡 */}
          <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 card-elevated overflow-hidden flex flex-col">
            <div className="bg-gradient-to-r from-[#0f294a] via-[#133258] to-slate-800 text-white p-5 sm:p-6 space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  第 {currentStep.stepNo} / 7 步 · {currentStep.timingBadge}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs text-blue-100 font-medium">
                  <Users className="w-3.5 h-3.5" />
                  主导/对接：{currentStep.owner}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold leading-snug">{currentStep.title}</h2>
              <p className="text-sm text-blue-50 leading-relaxed">{currentStep.plainGoal}</p>
            </div>

            <div className="p-5 sm:p-6 space-y-5 flex-1 flex flex-col justify-between">
              <div className="space-y-5">
                {/* 可逐项打勾的跟单动作清单 */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-bold text-slate-900">
                      本环节跟单必做清单（边做边打勾防遗漏）
                    </div>
                  </div>
                  <div className="space-y-2">
                    {currentStep.checklist.map((itemText, idx) => {
                      const checked = Boolean(
                        checkedMap[getCheckKey(scenario.id, currentStep.stepNo, idx)]
                      );
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleCheck(currentStep.stepNo, idx)}
                          className={`w-full text-left p-3 rounded-xl border transition-all flex items-start gap-2.5 ${
                            checked
                              ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950'
                              : 'bg-white border-slate-200 hover:border-blue-300 hover:bg-blue-50/30 text-slate-900'
                          }`}
                        >
                          {checked ? (
                            <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <Circle className="w-4.5 h-4.5 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <span
                            className={`text-sm leading-relaxed ${
                              checked ? 'line-through text-emerald-900/80' : 'font-medium text-slate-800'
                            }`}
                          >
                            {itemText}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 必备单证 + 血泪避坑 */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                    <div className="text-xs font-bold text-[#0f294a] flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-blue-600" />
                      本步必备单证
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-800">
                      {currentStep.requiredDocs.map((doc, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0 mt-1.5" />
                          <span>{doc}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl bg-rose-50/70 border border-rose-200 p-4 space-y-1.5">
                    <div className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      新手最容易踩的血泪坑
                    </div>
                    <p className="text-xs text-rose-950 leading-relaxed">{currentStep.pitfall}</p>
                  </div>
                </div>

                {/* 可复制的微信催单/核对话术 */}
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-amber-950 inline-flex items-center gap-1.5">
                      <MessageSquareQuote className="w-4 h-4 text-amber-700 shrink-0" />
                      可直接发给货代 / 工厂 / 客户的催单核对话术
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyScript(`${scenario.id}-${currentStep.stepNo}`, currentStep.commScript)
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold"
                    >
                      {copiedKey === `${scenario.id}-${currentStep.stepNo}` ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedKey === `${scenario.id}-${currentStep.stepNo}` ? '已复制' : '一键复制话术'}
                    </button>
                  </div>
                  <p className="text-xs sm:text-sm text-amber-950 leading-relaxed bg-white/85 rounded-lg p-3 border border-amber-200">
                    {currentStep.commScript}
                  </p>
                </div>
              </div>

              {/* 底部切换条 + 直达实操工具 */}
              <div className="pt-4 mt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  disabled={activeStepIdx === 0}
                  onClick={() => setActiveStepIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-800"
                >
                  <ArrowLeft className="w-4 h-4" /> 上一步
                </button>

                {currentStep.actionLink && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigateTool(
                        currentStep.actionLink!.type,
                        currentStep.actionLink!.lessonId
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-bold"
                  >
                    {currentStep.actionLink.label}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={activeStepIdx >= scenario.steps.length - 1}
                  onClick={() =>
                    setActiveStepIdx((i) => Math.min(scenario.steps.length - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0f294a] hover:bg-blue-900 disabled:opacity-40 text-white! text-xs font-bold"
                >
                  下一步 <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>
        </div>
      ) : (
        /* 模式 2：流程顺序通关小测（单手点选排 1~7，手机电脑都极顺手） */
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-950">
                「{scenario.name}」顺序通关小测（7 步排对才算懂流程）
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                请按业务真实发生的先后顺序，依次点击下方 7 张卡片为它们排号（1 → 7）；点已排号的卡片可取消重选。
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-mono font-bold text-slate-800">
                已排 {pickedOrder.length} / {scenario.steps.length}
              </span>
              <button
                type="button"
                onClick={() => startNewQuiz(scenario.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" /> 重新打乱
              </button>
            </div>
          </div>

          {quizSubmitted && (
            <div
              className={`rounded-2xl p-4 sm:p-5 border space-y-2 ${
                quizScore === 100
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-base font-bold">
                  <Trophy
                    className={`w-5 h-5 ${
                      quizScore === 100 ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  />
                  <span>
                    本轮得分：{quizScore} 分（排对 {quizCorrectCount} / {scenario.steps.length} 步）
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => startNewQuiz(scenario.id)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#0f294a] hover:bg-blue-900 text-white! text-xs font-bold"
                >
                  再打乱挑战一次
                </button>
              </div>
              <div className="text-xs sm:text-sm leading-relaxed bg-white/80 rounded-xl p-3 border border-black/5">
                <strong>老关务顺口溜：</strong>
                {scenario.mnemonic}
              </div>
            </div>
          )}

          {/* 7 张打乱的通关动作卡片 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {quizPool.map((item) => {
              const pickedIdx = pickedOrder.indexOf(item.stepNo);
              const userRank = pickedIdx >= 0 ? pickedIdx + 1 : null;
              const isCorrectRank = quizSubmitted && userRank === item.stepNo;
              const isWrongRank = quizSubmitted && userRank !== item.stepNo;

              let cardCls =
                'bg-white border-slate-200 hover:border-blue-400 hover:bg-blue-50/30';
              if (quizSubmitted) {
                cardCls = isCorrectRank
                  ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-200'
                  : 'bg-rose-50 border-rose-400 ring-1 ring-rose-200';
              } else if (userRank !== null) {
                cardCls = 'bg-blue-50/70 border-blue-500 ring-1 ring-blue-200';
              }

              return (
                <button
                  key={item.stepNo}
                  type="button"
                  disabled={quizSubmitted}
                  onClick={() => togglePickQuizStep(item.stepNo)}
                  className={`w-full text-left p-4 rounded-xl border transition-all flex items-start gap-3 ${cardCls}`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl font-mono text-sm font-extrabold flex items-center justify-center shrink-0 ${
                      quizSubmitted
                        ? isCorrectRank
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                        : userRank !== null
                          ? 'bg-[#0f294a] text-white'
                          : 'bg-slate-100 text-slate-500 border border-slate-300'
                    }`}
                  >
                    {userRank ?? '?'}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 leading-snug">
                        {item.title}
                      </span>
                      {quizSubmitted && isCorrectRank && (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      )}
                      {quizSubmitted && isWrongRank && (
                        <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.plainGoal}</p>
                    {quizSubmitted && isWrongRank && (
                      <div className="text-xs font-bold text-rose-700 pt-0.5">
                        你排在第 {userRank} 步 → 正确应为第 {item.stepNo} 步（{item.timingBadge}）
                      </div>
                    )}
                    {quizSubmitted && isCorrectRank && (
                      <div className="text-xs font-semibold text-emerald-700 pt-0.5">
                        正确 · 节点：{item.timingBadge}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {!quizSubmitted && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={pickedOrder.length === 0}
                onClick={() => setPickedOrder([])}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700"
              >
                清空已排序号
              </button>
              <button
                type="button"
                disabled={pickedOrder.length < scenario.steps.length}
                onClick={() => {
                  setQuizSubmitted(true);
                  const okCount = pickedOrder.filter((n, idx) => n === idx + 1).length;
                  if (okCount === scenario.steps.length) {
                    onNotify(`满分通关！「${scenario.name}」7 个环节顺序全对！`, 'success');
                  } else {
                    onNotify(
                      `排对 ${okCount}/${scenario.steps.length} 步，标红处已标注正确顺位，对照顺口溜再刷一次！`,
                      'info'
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0f294a] hover:bg-blue-900 disabled:opacity-40 text-white! text-xs font-bold shadow-xs"
              >
                交卷核对顺序（{pickedOrder.length}/{scenario.steps.length}）
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

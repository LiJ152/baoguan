import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileUp,
  GraduationCap,
  Sparkles,
  BrainCircuit,
  ShieldAlert,
  Zap,
  BookOpen,
} from 'lucide-react';
import { Declaration } from '@shared/types/index.js';
import { TrainingLesson, TrainingOverview } from '@shared/types/training.js';
import { api } from '../api';
import { AiLessonGeneratorModal } from '../components/AiLessonGeneratorModal';
import { KnowledgeSubTab } from './KnowledgeGuide';

interface LearningMapProps {
  onStartLesson: (lessonId: string) => void;
  onStartCustomLesson: (lesson: TrainingLesson, declaration: Declaration) => void;
  onStartRealDoc: () => void;
  onStartRandomDrill: (focusCategory?: string) => void;
  onStartHsQuiz: () => void;
  onStartCrisisDrill: () => void;
  onOpenKnowledge: (tab?: KnowledgeSubTab) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const LearningMap: React.FC<LearningMapProps> = ({
  onStartLesson,
  onStartCustomLesson,
  onStartRealDoc,
  onStartRandomDrill,
  onStartHsQuiz,
  onStartCrisisDrill,
  onOpenKnowledge,
  onNotify,
}) => {
  const [overview, setOverview] = useState<TrainingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAiGenModal, setShowAiGenModal] = useState(false);

  useEffect(() => {
    setLoading(true);
    void api
      .getTrainingOverview()
      .then(setOverview)
      .catch((err) => onNotify(err instanceof Error ? err.message : '加载失败', 'error'))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !overview) {
    return <div className="p-16 text-center text-sm text-slate-700">正在加载...</div>;
  }

  const progressPct = Math.round((overview.passedCount / Math.max(1, overview.totalLessons)) * 100);
  const nextLesson =
    overview.lessons.find((l) => l.progress.status !== 'passed') || overview.lessons[0];

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-8">
      {/* 极简核心双入口：一眼看清就做两件事 */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* 入口 1：新手按顺序练单（深海蓝主角卡） */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0f294a] via-[#153a66] to-[#1b4b82] text-white p-7 shadow-xl flex flex-col justify-between gap-6">
          <div className="pointer-events-none absolute -right-16 -top-16 w-56 h-56 rounded-full bg-blue-400/15 blur-3xl" />

          <div className="relative space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 bg-white/10 px-3 py-1 rounded-full">
              <GraduationCap className="w-4 h-4" />
              路径一 · 新手从零练手
            </div>
            <h1 className="text-2xl font-bold tracking-tight">按顺序把 8 票仿真单练熟</h1>
            <p className="text-sm text-blue-50 leading-relaxed">
              看左边英文商业发票和提单，填右边报关单。边填边查错，交卷立刻模拟海关审单回执，零风险练熟再上「单一窗口」。
            </p>

            {/* 极简进度条 */}
            <div className="pt-2 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-blue-100">
                <span>
                  主线进度{' '}
                  <strong className="font-mono text-white">
                    {overview.passedCount} / {overview.totalLessons} 关
                  </strong>
                </span>
                {overview.unmasteredMistakes > 0 ? (
                  <button
                    type="button"
                    onClick={() => onOpenKnowledge('mistakes')}
                    className="text-amber-300 hover:underline font-semibold"
                  >
                    {overview.unmasteredMistakes} 条待复习错题 →
                  </button>
                ) : (
                  <span>零错题积累</span>
                )}
              </div>
              <div className="w-full h-2 bg-white/15 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 rounded-full transition-all duration-500"
                  style={{ width: `${Math.max(4, progressPct)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => onStartLesson(nextLesson.id)}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-base shadow-lg transition-all hover:-translate-y-0.5"
            >
              {overview.passedCount === 0
                ? '开始第 1 关：看单录表头'
                : overview.passedCount >= overview.totalLessons
                  ? '再练一遍第 1 关'
                  : `继续第 ${nextLesson.order} 关实操`}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 入口 2：传我的真单子（清雅高对比实干卡） */}
        <div className="rounded-2xl bg-white border-2 border-[#0f294a]/15 p-7 card-elevated flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-800 bg-blue-50 border border-blue-200 px-3 py-1 rounded-full">
              <FileUp className="w-4 h-4" />
              路径二 · 真实干活过渡
            </div>
            <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
              传我的真单子，让 AI 带着填 & 审单
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed">
              手头有真实商业发票、装箱单或提单（拍照图 / 扫描 PDF / Excel 均可）？一键拖进来，免费本地 OCR + DeepSeek 自动三单合一并直出单一窗口照抄底稿。
            </p>

            <div className="pt-1 grid grid-cols-3 gap-2 text-xs text-slate-700">
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 font-semibold text-center">
                ① 拖入一套单据
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 font-semibold text-center">
                ② 三单合一审单
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 font-semibold text-center">
                ③ 照抄底稿直录
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onStartRealDoc}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#0f294a] hover:bg-blue-900 text-white font-bold text-base shadow-md transition-all hover:-translate-y-0.5"
            >
              上传真实单据 / 开始制单
              <ArrowRight className="w-4 h-4" />
            </button>
            <div className="text-center">
              <button
                type="button"
                onClick={() => setShowAiGenModal(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                手头没真单？输入你的产品，让 DeepSeek 定制一票练习单
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 极简主线列表：1~8 关，按顺序一路练完就能独立上岗 */}
      <section className="space-y-3.5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-bold text-slate-950">主线实操清单（共 {overview.totalLessons} 关，由浅入深）</h2>
          <button
            type="button"
            onClick={() => onOpenKnowledge('flow')}
            className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
          >
            <BookOpen className="w-3.5 h-3.5" /> 零基础先花 2 分钟看通关 7 步流程 →
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 card-elevated divide-y divide-slate-100 overflow-hidden">
          {overview.lessons.map((lesson) => {
            const passed = lesson.progress.status === 'passed';
            const isNext = lesson.id === nextLesson.id && !passed;
            const shortTitle = lesson.title.replace(/^第\s*\d+\s*关[：:]\s*/, '');

            return (
              <div
                key={lesson.id}
                onClick={() => onStartLesson(lesson.id)}
                className={`px-5 py-4 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                  isNext ? 'bg-blue-50/50 hover:bg-blue-50' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-4 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center font-mono font-bold text-sm shrink-0 ${
                      passed
                        ? 'bg-emerald-100 text-emerald-700'
                        : isNext
                          ? 'bg-amber-400 text-slate-950 shadow-xs'
                          : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {passed ? <CheckCircle2 className="w-5 h-5" /> : `0${lesson.order}`}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-950">{shortTitle}</span>
                      {isNext && (
                        <span className="px-2 py-0.5 rounded-md bg-blue-700 text-white text-xs font-bold">
                          建议下一步
                        </span>
                      )}
                      {passed && (
                        <span className="text-xs font-mono font-bold text-emerald-700">
                          已通关 · {lesson.progress.bestScore} 分
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 mt-0.5 truncate">{lesson.subtitle}</p>
                  </div>
                </div>

                <span className="text-xs font-bold text-blue-700 shrink-0 inline-flex items-center gap-1">
                  {passed ? '再练一次' : '开始练'} <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 页面底部低调的选修专项加练条（需要时点，不抢主视线） */}
      <section className="rounded-2xl bg-white/80 border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-bold text-slate-700">选修专项加练（练完主线再刷）：</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStartHsQuiz}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-800 text-xs font-semibold transition-colors"
          >
            <BrainCircuit className="w-3.5 h-3.5 text-blue-700" /> HS 归类快训 (5题)
          </button>
          <button
            type="button"
            onClick={onStartCrisisDrill}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-800 text-xs font-semibold transition-colors"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-amber-700" /> 口岸突发应急 (10题)
          </button>
          <button
            type="button"
            onClick={() => onStartRandomDrill()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-800 text-xs font-semibold transition-colors"
          >
            <Zap className="w-3.5 h-3.5 text-amber-600" /> 随机错单找茬
          </button>
        </div>
      </section>

      <AiLessonGeneratorModal
        open={showAiGenModal}
        onClose={() => setShowAiGenModal(false)}
        onGenerated={(lesson, declaration, mode) => {
          setShowAiGenModal(false);
          onNotify(
            mode === 'live_ai'
              ? `DeepSeek 已为你定制实战单：${lesson.title}`
              : `已为你生成行业定制实战单：${lesson.title}`,
            'success'
          );
          onStartCustomLesson(lesson, declaration);
        }}
        onNotify={onNotify}
      />
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  Award,
  Star,
  Zap,
  ArrowRight,
  CheckCircle2,
  Clock,
  BookOpenCheck,
  AlertCircle,
  BrainCircuit,
  Sparkles,
  ShieldAlert,
  Flame,
} from 'lucide-react';
import { Declaration } from '@shared/types/index.js';
import { TrainingLesson, TrainingOverview } from '@shared/types/training.js';
import { api } from '../api';
import { AbilityRadarCard } from '../components/AbilityRadarCard';
import { CertificateModal } from '../components/CertificateModal';
import { AiLessonGeneratorModal } from '../components/AiLessonGeneratorModal';
import { KnowledgeSubTab } from './KnowledgeGuide';

interface LearningMapProps {
  onStartLesson: (lessonId: string) => void;
  onStartCustomLesson: (lesson: TrainingLesson, declaration: Declaration) => void;
  onStartRandomDrill: (focusCategory?: string) => void;
  onStartHsQuiz: () => void;
  onStartCrisisDrill: () => void;
  onOpenKnowledge: (tab?: KnowledgeSubTab) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const MODE_STYLE: Record<string, { label: string; badge: string; bar: string }> = {
  guided: { label: '引导实操', badge: 'bg-blue-50 text-blue-700', bar: 'bg-blue-600' },
  fix_errors: { label: '错单找茬', badge: 'bg-amber-50 text-amber-800', bar: 'bg-amber-500' },
  exam: { label: '出师大考', badge: 'bg-rose-50 text-rose-700', bar: 'bg-rose-500' },
};

type LessonFilter = 'all' | 'todo' | 'guided' | 'challenge';

export const LearningMap: React.FC<LearningMapProps> = ({
  onStartLesson,
  onStartCustomLesson,
  onStartRandomDrill,
  onStartHsQuiz,
  onStartCrisisDrill,
  onOpenKnowledge,
  onNotify,
}) => {
  const [overview, setOverview] = useState<TrainingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<LessonFilter>('all');
  const [showCertModal, setShowCertModal] = useState(false);
  const [showAiGenModal, setShowAiGenModal] = useState(false);

  useEffect(() => {
    setLoading(true);
    void api
      .getTrainingOverview()
      .then(setOverview)
      .catch((err) => onNotify(err instanceof Error ? err.message : '加载学习地图失败', 'error'))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !overview) {
    return <div className="p-16 text-center text-sm text-slate-600">正在加载学习进度与 5 维能力画像...</div>;
  }

  const progressPct = Math.round((overview.passedCount / Math.max(1, overview.totalLessons)) * 100);
  const recommendedLesson =
    overview.lessons.find((l) => l.progress.status !== 'passed') || overview.lessons[0];
  const allPassed = overview.passedCount >= overview.totalLessons;

  const visibleLessons = overview.lessons.filter((l) => {
    if (filter === 'todo') return l.progress.status !== 'passed';
    if (filter === 'guided') return l.mode === 'guided';
    if (filter === 'challenge') return l.mode === 'fix_errors' || l.mode === 'exam';
    return true;
  });

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-7">
      {/* 顶部旗舰视觉焦点 Hero 卡（深海蓝 + 琥珀金主次分明） */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0f294a] via-[#153a66] to-[#1b4b82] text-white p-7 shadow-xl">
        <div className="pointer-events-none absolute -right-20 -top-20 w-72 h-72 rounded-full bg-blue-400/15 blur-3xl" />
        <div className="pointer-events-none absolute right-24 -bottom-24 w-64 h-64 rounded-full bg-amber-400/10 blur-3xl" />

        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 bg-amber-400/15 border border-amber-300/30 px-3 py-1 rounded-full">
                <Award className="w-3.5 h-3.5" />
                Lv.{overview.rankLevel} {overview.rankTitle}
              </div>
              <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-200 bg-emerald-400/15 border border-emerald-300/30 px-3 py-1 rounded-full">
                <Flame className="w-3.5 h-3.5 text-amber-300" />
                {overview.studyStreakDays && overview.studyStreakDays > 0
                  ? `连续实操 ${overview.studyStreakDays} 天`
                  : '今日开启打卡'}
              </div>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              报关新手过渡实训营
            </h1>
            <p className="text-sm text-blue-50 leading-relaxed">
              对照高仿真英文商业发票、装箱单与海空运提单分步实操，模拟真实「单一窗口」海关电子回执与税单，零风险练熟再上岗。
            </p>

            {/* 进度条 */}
            <div className="pt-2 max-w-md space-y-1.5">
              <div className="flex items-center justify-between text-xs text-blue-100">
                <span>
                  通关进度{' '}
                  <strong className="text-white font-mono">
                    {overview.passedCount} / {overview.totalLessons}
                  </strong>
                </span>
                <span>{overview.nextRankTip}</span>
              </div>
              <div className="w-full h-2 bg-white/15 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 rounded-full transition-all duration-500"
                  style={{ width: `${Math.max(4, progressPct)}%` }}
                />
              </div>
            </div>
          </div>

          {/* 右侧主行动区（3 个清晰层次动作） */}
          <div className="flex flex-col gap-2.5 min-w-[245px]">
            <button
              onClick={() => onStartLesson(recommendedLesson.id)}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm shadow-lg transition-all hover:-translate-y-0.5"
            >
              {overview.passedCount === 0 ? '开始第 1 关实操' : `继续挑战第 ${recommendedLesson.order} 关`}
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setShowAiGenModal(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-500/30 hover:bg-blue-500/45 text-white border border-blue-300/35 font-semibold text-xs transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                AI 定制单
              </button>
              <button
                onClick={onStartHsQuiz}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 font-semibold text-xs transition-colors"
              >
                <BrainCircuit className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                HS 归类快训
              </button>
              <button
                onClick={onStartCrisisDrill}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/12 hover:bg-white/22 text-white border border-white/20 font-semibold text-xs transition-colors"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                口岸应急
              </button>
              <button
                onClick={() => onStartRandomDrill()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/12 hover:bg-white/22 text-white border border-white/20 font-semibold text-xs transition-colors"
              >
                <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                随机找茬
              </button>
            </div>

            <div className="flex items-center justify-between px-1 pt-0.5 text-xs text-blue-50">
              <span>
                平均分 <strong className="font-mono text-white">{overview.averageScore}</strong>
              </span>
              <button
                onClick={() => onOpenKnowledge('mistakes')}
                className="hover:text-amber-300 inline-flex items-center gap-1 transition-colors"
              >
                <AlertCircle className="w-3.5 h-3.5 text-amber-300" />
                错题本 <strong className="font-mono text-white">{overview.unmasteredMistakes}</strong>
              </button>
              <button
                onClick={() => onOpenKnowledge('flow')}
                className="hover:text-white inline-flex items-center gap-1 transition-colors"
              >
                <BookOpenCheck className="w-3.5 h-3.5" /> 全景课
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5 维报关能力雷达图 + 近期申报轨迹 + 结业证书入口 */}
      {overview.abilityRadar && (
        <AbilityRadarCard
          radar={overview.abilityRadar}
          recentSubmissions={overview.recentSubmissions || []}
          allPassed={allPassed}
          onStartWeakestDrill={(actionType, focusCategory) => {
            if (actionType === 'hs_quiz') {
              onStartHsQuiz();
            } else {
              onStartRandomDrill(focusCategory);
            }
          }}
          onOpenCertificate={() => setShowCertModal(true)}
        />
      )}

      {/* 8 大阶梯实操关卡（带轻量筛选） */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              实操闯关路线（共 {overview.totalLessons} 关）
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              从看单录表头到 RCEP 享惠、旧机电与新能源危品全覆盖，支持按顺序通关或随时跳关专练
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 text-xs font-semibold">
            {[
              { id: 'all', label: '全部关卡' },
              { id: 'todo', label: '待通关' },
              { id: 'guided', label: '引导实操' },
              { id: 'challenge', label: '找茬与大考' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id as LessonFilter)}
                className={`px-3 py-1 rounded-lg transition-colors ${
                  filter === f.id ? 'bg-[#0f294a] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {visibleLessons.map((lesson) => {
            const passed = lesson.progress.status === 'passed';
            const style = MODE_STYLE[lesson.mode] || MODE_STYLE.guided;
            const shortTitle = lesson.title.replace(/^第\s*\d+\s*关[：:]\s*/, '');

            return (
              <div
                key={lesson.id}
                onClick={() => onStartLesson(lesson.id)}
                className="group relative overflow-hidden bg-white rounded-2xl border border-slate-200/80 card-elevated cursor-pointer transition-all duration-200 hover:-translate-y-0.5 flex flex-col justify-between"
              >
                <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${passed ? 'bg-emerald-500' : style.bar}`} />

                <div className="p-5 pl-6 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center font-mono font-bold text-xs ${
                          passed
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-[#0f294a] text-white'
                        }`}
                      >
                        {passed ? <CheckCircle2 className="w-4 h-4" /> : `0${lesson.order}`}
                      </span>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${style.badge}`}>
                        {style.label}
                      </span>
                      {lesson.order >= 7 && (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700">
                          进阶实战
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3].map((s) => (
                        <Star
                          key={s}
                          className={`w-4 h-4 ${
                            s <= lesson.progress.stars
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-slate-200'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 text-base group-hover:text-blue-700 transition-colors">
                      {shortTitle}
                    </h3>
                    <p className="text-[13px] text-slate-600 mt-1.5 leading-relaxed">{lesson.subtitle}</p>
                  </div>
                </div>

                <div className="px-5 pl-6 py-3 bg-slate-50 border-t border-slate-200/70 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3 text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-slate-700" /> {lesson.estimatedMinutes} 分钟
                    </span>
                    {lesson.progress.attempts > 0 && (
                      <span className="text-slate-700 font-medium">
                        最高 <strong className="font-mono text-blue-700">{lesson.progress.bestScore}</strong> 分
                      </span>
                    )}
                  </div>
                  <span className="font-semibold text-blue-700 group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1">
                    {passed ? '再练一次' : '进入实操'} <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <CertificateModal
        open={showCertModal}
        overview={overview}
        onClose={() => setShowCertModal(false)}
      />

      <AiLessonGeneratorModal
        open={showAiGenModal}
        onClose={() => setShowAiGenModal(false)}
        onGenerated={(lesson, declaration, mode) => {
          setShowAiGenModal(false);
          onNotify(
            mode === 'live_ai'
              ? `DeepSeek 已为你量身定制实战单：${lesson.title}`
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

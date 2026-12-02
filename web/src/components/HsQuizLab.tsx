import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Sparkles,
  BookOpen,
  RotateCcw,
  Star,
  AlertTriangle,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import {
  HsQuizQuestion,
  HsQuizReport,
  HsQuizTopic,
} from '@shared/types/training.js';
import { api } from '../api';

interface HsQuizLabProps {
  onBackToMap: () => void;
  onOpenMistakes: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const TOPICS: Array<{ id: HsQuizTopic; label: string }> = [
  { id: 'all', label: '全行业综合 (5题)' },
  { id: 'machinery', label: '机电与仪器' },
  { id: 'food_tax', label: '食品酒水与消费税' },
  { id: 'battery_risk', label: '电池、危化与法检' },
  { id: 'materials', label: '塑料、木制品与轻工' },
];

export const HsQuizLab: React.FC<HsQuizLabProps> = ({
  onBackToMap,
  onOpenMistakes,
  onNotify,
}) => {
  const [topic, setTopic] = useState<HsQuizTopic>('all');
  const [questions, setQuestions] = useState<HsQuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [report, setReport] = useState<HsQuizReport | null>(null);

  const loadQuiz = async (targetTopic: HsQuizTopic = topic) => {
    setLoading(true);
    setReport(null);
    setAnswers({});
    setCurrentIdx(0);
    try {
      const res = await api.getHsQuiz(targetTopic, 5);
      setQuestions(res.questions);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载 HS 归类快训题失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadQuiz(topic);
  }, [topic]);

  const currentQ = questions[currentIdx];
  const selectedCode = currentQ ? answers[currentQ.id] : undefined;
  const hasSelected = Boolean(selectedCode);
  const isCurrentCorrect = hasSelected && selectedCode === currentQ?.correctHsCode;

  const handleSelectOption = (hsCode: string) => {
    if (!currentQ || answers[currentQ.id]) return;
    setAnswers((prev) => ({ ...prev, [currentQ.id]: hsCode }));
  };

  const handleFinish = async () => {
    const payload = questions
      .filter((q) => answers[q.id])
      .map((q) => ({ questionId: q.id, selectedHsCode: answers[q.id] }));
    if (payload.length === 0) return;
    setSubmitting(true);
    try {
      const res = await api.submitHsQuiz(payload);
      setReport(res.report);
      if (res.report.recordedMistakeCount > 0) {
        onNotify(
          `本轮正确率 ${res.report.accuracy}%，已将 ${res.report.recordedMistakeCount} 道错题收录进个人错题本`,
          'info'
        );
      } else {
        onNotify(`太稳了！本轮 5 道 HS 归类全对（100%）`, 'success');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '提交归类快训失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-5 py-7 space-y-6">
      {/* 顶部栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToMap}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" /> 返回学习地图
          </button>
          <div>
            <h1 className="text-lg font-bold text-slate-900">HS 商品归类快训营</h1>
            <p className="text-xs text-slate-600">
              3 分钟攻克报关员最难关——看英文品名与技术参数选 10 位税号，即选即看《归类总规则》拆解
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadQuiz(topic)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="w-3.5 h-3.5" /> 换一组题
        </button>
      </div>

      {/* 专题切换 */}
      <div className="flex flex-wrap gap-2">
        {TOPICS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTopic(t.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors duration-100 ${
              topic === t.id
                ? 'bg-[#0f294a] !text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center text-sm text-slate-600">
          正在抽取真实商品归类情景题...
        </div>
      ) : report ? (
        /* 结算成绩卡 */
        <div className="space-y-5">
          <div className="rounded-2xl bg-gradient-to-br from-[#0f294a] via-[#153a66] to-[#1b4b82] text-white p-6 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-amber-300">HS 商品归类专项结算</div>
                <div className="flex items-baseline gap-3 mt-1">
                  <span className="text-4xl font-extrabold font-mono">{report.accuracy}%</span>
                  <span className="text-sm text-blue-100">
                    答对 {report.correctCount} / {report.total} 题
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`w-6 h-6 ${
                      s <= report.stars ? 'text-amber-400 fill-amber-400' : 'text-white/25'
                    }`}
                  />
                ))}
              </div>
            </div>
            <p className="text-xs text-blue-100">
              {report.recordedMistakeCount > 0
                ? `本次有 ${report.recordedMistakeCount} 道答错的归类题已自动记入「个人错题本」，并且已同步更新首页 5 维能力雷达！`
                : '本轮全部归类判断准确无误！你的「HS 归类与规范申报」能力维度已同步提升。'}
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void loadQuiz(topic)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
              >
                <Sparkles className="w-4 h-4" /> 再刷一组（{report.total} 题）
              </button>
              {report.recordedMistakeCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenMistakes}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-semibold text-xs"
                >
                  去错题本复盘
                </button>
              )}
              <button
                type="button"
                onClick={onBackToMap}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium"
              >
                返回看能力雷达变化
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {report.items.map((item, i) => (
              <div
                key={item.questionId}
                className={`rounded-2xl border p-4 bg-white space-y-2 ${
                  item.isCorrect ? 'border-emerald-200' : 'border-rose-200 bg-rose-50/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                    {item.isCorrect ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>
                      第 {i + 1} 题：{item.cnSummary}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-bold text-blue-700">
                    正确：{item.correctHsCode}
                  </span>
                </div>
                {!item.isCorrect && (
                  <div className="text-xs text-rose-700 font-medium pl-6">
                    你的选择：<span className="font-mono font-bold">{item.selectedHsCode}</span> → 正确应为{' '}
                    <span className="font-mono font-bold text-emerald-700">
                      {item.correctHsCode}（{item.correctName}）
                    </span>
                  </div>
                )}
                <p className="text-xs text-slate-700 pl-6 leading-relaxed">{item.ruleExplain}</p>
              </div>
            ))}
          </div>
        </div>
      ) : currentQ ? (
        /* 沉浸式单题情景卡 */
        <div className="bg-white rounded-2xl border border-slate-200 card-elevated overflow-hidden">
          {/* 进度条头 */}
          <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-lg bg-[#0f294a] text-white font-mono text-xs font-bold">
                第 {currentIdx + 1} / {questions.length} 题
              </span>
              <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold">
                {currentQ.topicLabel}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {questions.map((q, idx) => {
                const ans = answers[q.id];
                const ok = ans && ans === q.correctHsCode;
                const bad = ans && ans !== q.correctHsCode;
                return (
                  <span
                    key={q.id}
                    className={`w-6 h-2 rounded-full transition-colors ${
                      ok
                        ? 'bg-emerald-500'
                        : bad
                          ? 'bg-rose-500'
                          : idx === currentIdx
                            ? 'bg-amber-400'
                            : 'bg-slate-200'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="p-6 space-y-5">
            {/* 仿真商业发票货描卡 */}
            <div className="rounded-2xl bg-[#0f294a] text-white p-5 space-y-2.5">
              <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                商业发票与技术说明书摘要
              </div>
              <div className="text-lg font-bold">{currentQ.cnSummary}</div>
              <div className="font-mono text-xs text-blue-100 bg-white/10 rounded-lg px-3 py-2">
                EN: {currentQ.enDescription}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {currentQ.keySpecs.map((sp, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-1 rounded-lg bg-white/15 border border-white/20 text-xs font-medium text-white"
                  >
                    {sp}
                  </span>
                ))}
              </div>
            </div>

            {/* 4 选 1 编码卡片 */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-700">
                请选择最准确的中国海关 10 位 HS 编码：
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {currentQ.options.map((opt, idx) => {
                  const chosen = selectedCode === opt.hsCode;
                  const isRight = opt.hsCode === currentQ.correctHsCode;
                  let cls = 'bg-white border-slate-200 hover:border-blue-400 hover:bg-blue-50/40';
                  if (hasSelected) {
                    if (isRight) cls = 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-200';
                    else if (chosen) cls = 'bg-rose-50 border-rose-500 ring-2 ring-rose-200';
                    else cls = 'bg-slate-50 border-slate-200 opacity-65';
                  }
                  return (
                    <button
                      key={opt.hsCode}
                      type="button"
                      disabled={hasSelected}
                      onClick={() => handleSelectOption(opt.hsCode)}
                      className={`w-full text-left p-4 rounded-xl border transition-all flex items-center justify-between gap-3 ${cls}`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-bold flex items-center justify-center">
                            {String.fromCharCode(65 + idx)}
                          </span>
                          <span className="font-mono font-extrabold text-sm text-[#0f294a]">
                            {opt.hsCode}
                          </span>
                          <span className="font-bold text-sm text-slate-900">{opt.name}</span>
                        </div>
                        <div className="text-xs text-slate-600 pl-8">{opt.dutyHint}</div>
                      </div>
                      {hasSelected && isRight && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />}
                      {hasSelected && chosen && !isRight && <XCircle className="w-5 h-5 text-rose-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 即选即析：《归类总规则》大白话拆解 */}
            {hasSelected && (
              <div
                className={`rounded-2xl border p-4 space-y-2.5 ${
                  isCurrentCorrect
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-rose-50/60 border-rose-200'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  {isCurrentCorrect ? (
                    <>
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      归类准确！这就是老师傅的思路：
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                      踩坑了！正确编码是{' '}
                      <span className="font-mono text-emerald-700">{currentQ.correctHsCode}</span>
                    </>
                  )}
                </div>
                <p className="text-xs text-slate-800 leading-relaxed">{currentQ.ruleExplain}</p>
                <div className="text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  <strong>高频避坑：</strong>
                  {currentQ.trapNote}
                </div>
                <div className="text-xs text-blue-950 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">
                  <strong>监管与申报提醒：</strong>
                  {currentQ.regulatoryTip}
                </div>

                <div className="pt-1 flex justify-end">
                  {currentIdx < questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setCurrentIdx((i) => i + 1)}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0f294a] hover:bg-blue-900 text-white text-xs font-bold"
                    >
                      下一题 <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleFinish()}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold shadow-sm"
                    >
                      {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      查看本轮结算并更新能力雷达
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};

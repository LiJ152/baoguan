import React from 'react';
import {
  Target,
  Award,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  BookMarked,
  Clock,
} from 'lucide-react';
import { AbilityRadar, RecentSubmissionSummary } from '@shared/types/training.js';

interface AbilityRadarCardProps {
  radar: AbilityRadar;
  recentSubmissions: RecentSubmissionSummary[];
  allPassed: boolean;
  onStartWeakestDrill: (actionType: 'hs_quiz' | 'random_drill', focusCategory: string) => void;
  onOpenCertificate: () => void;
}

function polarPoint(cx: number, cy: number, radius: number, index: number, total: number) {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total;
  return {
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  };
}

export const AbilityRadarCard: React.FC<AbilityRadarCardProps> = ({
  radar,
  recentSubmissions,
  allPassed,
  onStartWeakestDrill,
  onOpenCertificate,
}) => {
  const cx = 130;
  const cy = 118;
  const maxR = 76;
  const count = radar.dimensions.length;

  const dataPoints = radar.dimensions
    .map((d, i) => {
      const r = (Math.max(12, Math.min(100, d.score)) / 100) * maxR;
      const p = polarPoint(cx, cy, r, i, count);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* 左侧 7 列：5 维能力雷达图 + 薄弱项诊断 */}
      <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 card-elevated p-5 flex flex-col sm:flex-row items-center gap-5">
        <div className="shrink-0">
          <svg width="260" height="236" viewBox="0 0 260 236" className="overflow-visible">
            {/* 4 层参考网格 */}
            {[0.25, 0.5, 0.75, 1].map((ratio) => {
              const pts = Array.from({ length: count })
                .map((_, i) => {
                  const p = polarPoint(cx, cy, maxR * ratio, i, count);
                  return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                })
                .join(' ');
              return (
                <polygon
                  key={ratio}
                  points={pts}
                  fill={ratio === 1 ? '#f8fafc' : 'none'}
                  stroke="#cbd5e1"
                  strokeWidth={ratio === 1 ? 1.2 : 0.8}
                />
              );
            })}

            {/* 5 条轴线 */}
            {radar.dimensions.map((_, i) => {
              const end = polarPoint(cx, cy, maxR, i, count);
              return (
                <line
                  key={i}
                  x1={cx}
                  y1={cy}
                  x2={end.x}
                  y2={end.y}
                  stroke="#cbd5e1"
                  strokeWidth="0.9"
                />
              );
            })}

            {/* 学员能力多边形 */}
            <polygon
              points={dataPoints}
              fill="rgba(29, 78, 216, 0.22)"
              stroke="#0f294a"
              strokeWidth="2.2"
            />

            {/* 顶点圆点 + 标签 */}
            {radar.dimensions.map((d, i) => {
              const r = (Math.max(12, Math.min(100, d.score)) / 100) * maxR;
              const dot = polarPoint(cx, cy, r, i, count);
              const lbl = polarPoint(cx, cy, maxR + 24, i, count);
              const isWeak = d.key === radar.weakestKey;
              return (
                <g key={d.key}>
                  <circle
                    cx={dot.x}
                    cy={dot.y}
                    r="4"
                    fill={isWeak ? '#f59e0b' : '#1d4ed8'}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                  <text
                    x={lbl.x}
                    y={lbl.y - 4}
                    textAnchor="middle"
                    className="fill-slate-900 text-[13px] font-bold"
                  >
                    {d.shortLabel}
                  </text>
                  <text
                    x={lbl.x}
                    y={lbl.y + 13}
                    textAnchor="middle"
                    className={`text-[12px] font-mono font-bold ${
                      isWeak ? 'fill-amber-700' : 'fill-blue-700'
                    }`}
                  >
                    {d.score}分
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* 右侧能力解读与一键特训 */}
        <div className="flex-1 space-y-3 w-full">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0f294a]">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              报关员 5 维实战能力画像
            </div>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              根据你的历次交卷成绩、审单零红灯率与 HS 归类快训结果自动计算。
            </p>
          </div>

          <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-3 space-y-1.5">
            <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-amber-700" />
              当前最需强化：{radar.weakestLabel}
            </div>
            <p className="text-xs text-amber-900 leading-relaxed">
              {radar.dimensions.find((d) => d.key === radar.weakestKey)?.tip}
            </p>
            <button
              type="button"
              onClick={() =>
                onStartWeakestDrill(radar.weakestActionType, radar.weakestFocusCategory)
              }
              className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f294a] hover:bg-blue-900 text-white! text-xs font-bold whitespace-nowrap transition-colors"
            >
              {radar.weakestActionType === 'hs_quiz'
                ? '去刷 5 道 HS 归类快训 →'
                : `专项特训「${radar.weakestLabel}」 →`}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
              <div className="text-slate-600">错题消灭率</div>
              <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                {radar.mistakeMasteryRate}%{' '}
                <span className="text-xs font-normal text-slate-600">
                  ({radar.masteredMistakes}/{radar.totalMistakes})
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
              <div className="text-slate-600">HS 归类快训</div>
              <div className="font-mono font-bold text-blue-700 text-sm mt-0.5">
                {radar.hsQuizAnswered > 0 ? `${radar.hsQuizAccuracy}% 正确` : '尚未开练'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 右侧 5 列：近期通关轨迹 + 结业证书入口 */}
      <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 card-elevated p-5 flex flex-col justify-between space-y-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
              <BookMarked className="w-4 h-4 text-blue-700" />
              近期实操申报轨迹
            </h3>
            <span className="text-xs text-slate-600">最近 {recentSubmissions.length} 票</span>
          </div>

          {recentSubmissions.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 p-6 text-center space-y-1.5">
              <div className="text-xs font-bold text-slate-700">还没有申报回执记录</div>
              <p className="text-xs text-slate-600">
                完成任意一关实操或 HS 归类快训后，这里会自动记录你的回执与成长曲线。
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {recentSubmissions.slice(0, 4).map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {sub.lessonTitle.replace(/^第\s*\d+\s*关[：:]\s*/, '')}
                    </div>
                    <div className="flex items-center gap-2 text-slate-600 mt-0.5">
                      <span>
                        {(() => {
                          const d = new Date(sub.submittedAt);
                          return Number.isNaN(d.getTime())
                            ? sub.submittedAt.slice(5, 16).replace('T', ' ')
                            : d.toLocaleString('zh-CN', {
                                month: '2-digit',
                                day: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: false,
                              });
                        })()}
                      </span>
                      {sub.elapsedSeconds ? (
                        <span className="inline-flex items-center gap-0.5 font-mono">
                          <Clock className="w-3 h-3" />
                          {Math.floor(sub.elapsedSeconds / 60)}m{sub.elapsedSeconds % 60}s
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-bold text-slate-900">{sub.score}分</span>
                    {sub.receiptStatus === 'released' || (sub.passed && !sub.receiptStatus) ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : sub.receiptStatus === 'inspection' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-600" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 电子结业证书预览条 */}
        <div
          className={`rounded-xl p-3.5 border flex items-center justify-between gap-3 ${
            allPassed
              ? 'bg-gradient-to-r from-[#0f294a] to-blue-900 text-white border-blue-800'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Award className={`w-6 h-6 shrink-0 ${allPassed ? 'text-amber-300' : 'text-slate-600'}`} />
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">
                {allPassed ? '🎉 恭喜出师！电子结业证书已解锁' : '通关学院 · 电子结业证书'}
              </div>
              <div className={`text-xs truncate ${allPassed ? 'text-blue-100' : 'text-slate-600'}`}>
                {allPassed ? '支持填写姓名并一键打印/存 PDF' : '通关全部 8 关即可正式签发'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenCertificate}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition-colors ${
              allPassed
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                : 'bg-white hover:bg-slate-100 text-slate-800 border border-slate-300'
            }`}
          >
            {allPassed ? '领取证书' : '预览'}
          </button>
        </div>
      </div>
    </section>
  );
};

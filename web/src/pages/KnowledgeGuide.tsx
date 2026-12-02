import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  AlertOctagon,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  Calculator,
  Ship,
  Target,
  BrainCircuit,
} from 'lucide-react';
import {
  QUARANTINE_CATEGORY_DESC,
  REGULATORY_CONDITION_DESC,
} from '@shared/types/index.js';
import { MistakeRecord } from '@shared/types/training.js';
import { api } from '../api';

interface KnowledgeGuideProps {
  initialTab?: 'guide' | 'mistakes';
  onRetryLesson: (lessonId: string) => void;
  onStartRandomDrill: (focusCategory?: string) => void;
  onStartHsQuiz: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const INCOTERM_CHEATSHEET = [
  {
    code: 'CIF',
    cn: '成本 + 保险 + 运费',
    whoPays: '卖方承担至目的港运费与保险费',
    importRule: '货价已含运保费，报关单运费/保费一般填 0（千万别重复填导致多交税！）',
    exportRule: '建议如实填写运费和保费，以便海关扣除核算离岸价(FOB)与退税基数',
  },
  {
    code: 'FOB',
    cn: '船上交货（离岸价）',
    whoPays: '买方承担主运费和保险费',
    importRule: '必考重点！进口必须补填国际运费 + 保费（未投保按 0.3% 费率估算）',
    exportRule: '离岸价本身不含国际运保费，运费/保费留 0',
  },
  {
    code: 'CFR',
    cn: '成本加运费',
    whoPays: '卖方付运费、买方付保险费',
    importRule: '运费留 0（已包含），必须补填保险费（保单实额或 0.3% 费率）',
    exportRule: '如实填报已包含的国际运费，保费留 0',
  },
  {
    code: 'EXW',
    cn: '工厂交货',
    whoPays: '买方承担从国外工厂提货到目的港全部运保杂费',
    importRule: '需把国外内陆提货费 + 国际运费 + 保费全部计入完税价格',
    exportRule: '出口通常按离岸价换算申报',
  },
];

export const KnowledgeGuide: React.FC<KnowledgeGuideProps> = ({
  initialTab = 'guide',
  onRetryLesson,
  onStartRandomDrill,
  onStartHsQuiz,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'guide' | 'mistakes'>(initialTab);
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const loadMistakes = async () => {
    setLoading(true);
    try {
      const data = await api.listMistakes();
      setMistakes(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载错题本失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void loadMistakes();
  }, []);

  const handleToggleMaster = async (id: string) => {
    try {
      await api.toggleMistakeMastered(id);
      void loadMistakes();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新状态失败', 'error');
    }
  };

  const unmasteredCount = mistakes.filter((m) => !m.mastered).length;
  const masteredCount = mistakes.length - unmasteredCount;
  const masteryPct = mistakes.length > 0 ? Math.round((masteredCount / mistakes.length) * 100) : 100;
  const categories = Array.from(new Set(mistakes.map((m) => m.category)));
  const filteredMistakes =
    categoryFilter === 'ALL' ? mistakes : mistakes.filter((m) => m.category === categoryFilter);

  // 统计未掌握错题最多的分类，供“一键定向特训”使用
  const topWeakCategory = (() => {
    const counts = new Map<string, number>();
    for (const m of mistakes) {
      if (!m.mastered) {
        counts.set(m.category, (counts.get(m.category) || 0) + m.wrongCount);
      }
    }
    let best = '';
    let bestCnt = 0;
    for (const [k, v] of counts.entries()) {
      if (v > bestCnt) {
        best = k;
        bestCnt = v;
      }
    }
    return best;
  })();

  return (
    <div className="max-w-6xl mx-auto px-5 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">报关新手速查手册 & 个人错题本</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            把晦涩的海关法规翻译成大白话口诀，并自动收录你每次实操踩过的坑
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-slate-200/80 p-1 text-xs font-semibold">
          <button
            onClick={() => setSubTab('guide')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg transition-colors ${
              subTab === 'guide' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            <BookOpen className="w-4 h-4" /> 新手速查手册
          </button>
          <button
            onClick={() => setSubTab('mistakes')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg transition-colors ${
              subTab === 'mistakes' ? 'bg-white text-amber-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            <AlertOctagon className="w-4 h-4" /> 个人错题本 ({unmasteredCount} 待攻克)
          </button>
        </div>
      </div>

      {subTab === 'guide' ? (
        <div className="space-y-6">
          {/* 1. 成交方式对照表 */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Ship className="w-4 h-4 text-blue-600" /> 一、成交方式（CIF / FOB / CFR / EXW）运保费申报口诀
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 text-left">
                    <th className="p-2.5 border border-slate-200 w-24">术语</th>
                    <th className="p-2.5 border border-slate-200 w-40">费用归属</th>
                    <th className="p-2.5 border border-slate-200">进口报关怎么填（必考）</th>
                    <th className="p-2.5 border border-slate-200">出口报关怎么填</th>
                  </tr>
                </thead>
                <tbody>
                  {INCOTERM_CHEATSHEET.map((row) => (
                    <tr key={row.code} className="align-top">
                      <td className="p-2.5 border border-slate-200">
                        <div className="font-mono font-bold text-blue-700 text-sm">{row.code}</div>
                        <div className="text-xs text-slate-600">{row.cn}</div>
                      </td>
                      <td className="p-2.5 border border-slate-200 text-slate-700">{row.whoPays}</td>
                      <td className="p-2.5 border border-slate-200 text-slate-800 font-medium bg-blue-50/30">
                        {row.importRule}
                      </td>
                      <td className="p-2.5 border border-slate-200 text-slate-600">{row.exportRule}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 2. 进口税费计算公式速记 */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-emerald-600" /> 二、进口海关计税四大核心公式（大白话版）
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-slate-900">1. 完税价格（人民币）</div>
                <div className="font-mono text-blue-700">CIF 货值 × 汇率（FOB 则加上运费与保费）</div>
                <div className="text-slate-600">未买保险时，保费按 (货值 + 运费) × 0.3% 估算。</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-slate-900">2. 从价关税</div>
                <div className="font-mono text-amber-700">关税 = 完税价格 × 最惠国关税率</div>
                <div className="text-slate-600">有自贸协定原产地证（如 RCEP/东盟）可享更低协定税率。</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-slate-900">3. 从价消费税（红酒/高档化妆品等）</div>
                <div className="font-mono text-rose-700">
                  消费税 = (完税价格 + 关税) ÷ (1 - 消费税率) × 消费税率
                </div>
                <div className="text-slate-600">注意是“价内税”，必须除以 (1 - 税率) 还原组成计税价格！</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-slate-900">4. 进口增值税（通常 13% 或 9%）</div>
                <div className="font-mono text-emerald-700">
                  增值税 = (完税价格 + 关税 + 消费税) × 增值税率
                </div>
                <div className="text-slate-600">关税和消费税都要先加进去，再统一乘以增值税率。</div>
              </div>
            </div>
          </section>

          {/* 3. 高频监管条件与检疫类别速查 */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600" /> 三、高频海关监管条件 & 检验检疫类别一眼懂
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <div className="font-semibold text-amber-800">常见海关监管条件（涉证必看）</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Object.entries(REGULATORY_CONDITION_DESC).map(([code, desc]) => (
                    <div key={code} className="flex items-center gap-2 p-2 rounded-lg bg-amber-50/60 border border-amber-200/70">
                      <span className="w-6 h-6 rounded bg-amber-500 text-white font-mono font-bold flex items-center justify-center shrink-0">
                        {code}
                      </span>
                      <span className="text-slate-700">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <div className="font-semibold text-purple-800">常见检验检疫类别（法检/商检）</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Object.entries(QUARANTINE_CATEGORY_DESC).map(([code, desc]) => (
                    <div key={code} className="flex items-center gap-2 p-2 rounded-lg bg-purple-50/60 border border-purple-200/70">
                      <span className="w-6 h-6 rounded bg-purple-600 text-white font-mono font-bold flex items-center justify-center shrink-0">
                        {code}
                      </span>
                      <span className="text-slate-700">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : (
        /* 个人错题本 Tab（含错题消灭率、维度筛选与薄弱项一键特训） */
        <div className="space-y-4">
          {mistakes.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-[240px] flex-1">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span>
                    错题消灭率 <span className="font-mono text-emerald-700">{masteryPct}%</span>（已攻克 {masteredCount} / {mistakes.length}）
                  </span>
                  {topWeakCategory && (
                    <span className="text-amber-800">高频易错：{topWeakCategory}</span>
                  )}
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-500 transition-all"
                    style={{ width: `${masteryPct}%` }}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      categoryFilter === 'ALL'
                        ? 'bg-[#0f294a] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    全部 ({mistakes.length})
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        categoryFilter === cat
                          ? 'bg-[#0f294a] text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (topWeakCategory.includes('规范') || topWeakCategory.includes('归类')) {
                      onStartHsQuiz();
                    } else {
                      onStartRandomDrill(topWeakCategory || undefined);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-xs"
                >
                  <Target className="w-4 h-4" />
                  {topWeakCategory
                    ? `针对「${topWeakCategory}」开启专属特训`
                    : '开启错单找茬特训'}
                </button>
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-sm text-slate-600">正在加载错题本...</div>
            ) : mistakes.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                <div className="font-semibold text-slate-800">错题本目前干干净净！</div>
                <p className="text-xs text-slate-600">
                  去闯关地图、刷一组 HS 归类快训或来一局随机找茬，做错的知识点都会自动记到这里。
                </p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    onClick={onStartHsQuiz}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0f294a] hover:bg-blue-900 rounded-lg"
                  >
                    <BrainCircuit className="w-3.5 h-3.5" /> 刷 5 道 HS 归类快训
                  </button>
                  <button
                    onClick={() => onStartRandomDrill()}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    去刷一局随机找茬
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredMistakes.map((m) => (
                  <div
                    key={m.id}
                    className={`p-4 flex flex-wrap items-start justify-between gap-4 ${
                      m.mastered ? 'bg-slate-50/60 opacity-75' : 'bg-white'
                    }`}
                  >
                    <div className="space-y-1.5 flex-1 min-w-[280px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 text-xs font-semibold rounded bg-red-100 text-red-700">
                          {m.category}
                        </span>
                        <span className="font-bold text-sm text-slate-900">{m.title}</span>
                        <span className="text-xs text-slate-600">
                          来源：{m.lessonTitle} · 累计出错 {m.wrongCount} 次
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{m.detail}</p>
                      <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200/70 rounded-lg px-2.5 py-1.5">
                        ⚠ {m.suggestion}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {m.lessonId === 'hs-quiz' ? (
                        <button
                          onClick={onStartHsQuiz}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg"
                        >
                          <BrainCircuit className="w-3.5 h-3.5" /> 重练归类快训
                        </button>
                      ) : m.lessonId !== 'random-drill' ? (
                        <button
                          onClick={() => onRetryLesson(m.lessonId)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> 重练本关
                        </button>
                      ) : (
                        <button
                          onClick={() => onStartRandomDrill(m.category)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> 同类定向找茬
                        </button>
                      )}
                      <button
                        onClick={() => void handleToggleMaster(m.id)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border ${
                          m.mastered
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {m.mastered ? '已掌握' : '标为已掌握'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

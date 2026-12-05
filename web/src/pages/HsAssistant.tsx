import React, { useEffect, useState } from 'react';
import {
  Search,
  Sparkles,
  Plus,
  Trash2,
  BookmarkPlus,
  AlertTriangle,
  ShieldAlert,
  Loader2,
  Check,
} from 'lucide-react';
import {
  DeclarationDirection,
  HsLibraryEntry,
  QUARANTINE_CATEGORY_DESC,
  REGULATORY_CONDITION_DESC,
} from '@shared/types/index.js';
import { AiHsSuggestion, api } from '../api';

interface HsAssistantProps {
  isAdmin?: boolean;
  onHsCountChange: (count: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const HsAssistant: React.FC<HsAssistantProps> = ({
  isAdmin = true,
  onHsCountChange,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [direction, setDirection] = useState<DeclarationDirection>('import');
  const [localList, setLocalList] = useState<HsLibraryEntry[]>([]);
  const [aiResults, setAiResults] = useState<AiHsSuggestion[]>([]);
  const [aiNotice, setAiNotice] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  // 新增本地归类词条弹窗状态
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    hsCode: '',
    name: '',
    enName: '',
    keywords: '',
    mfnDutyRate: 8,
    vatRate: 13,
    consumptionTaxRate: 0,
    regulatoryConditions: '',
    quarantineCategories: '',
    legalUnit1: '千克',
    legalUnit2: '',
    declarationElementsText: '品牌类型\n出口享惠情况\n用途\n材质\n品牌(中文或外文名称)\n型号',
    riskTips: '',
  });

  const loadLocal = async (kw?: string) => {
    try {
      const data = await api.searchHs(kw);
      setLocalList(data);
      if (!kw) onHsCountChange(data.length);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '检索本地归类库失败', 'error');
    }
  };

  useEffect(() => {
    void loadLocal('');
  }, []);

  const handleAiSuggest = async () => {
    if (!query.trim()) {
      onNotify('请先输入商品中英文名称、材质或用途描述', 'info');
      return;
    }
    setAiLoading(true);
    setAiNotice('');
    try {
      const res = await api.suggestHs(query, direction);
      setAiResults(res.suggestions);
      if (res.notice) setAiNotice(res.notice);
      if (res.suggestions.length > 0) {
        onNotify(`AI 已推荐 ${res.suggestions.length} 个候选 HS 编码`, 'success');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI 归类推荐失败', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAiToLocal = async (s: AiHsSuggestion) => {
    try {
      await api.saveHs({
        hsCode: s.hsCode,
        name: s.name,
        keywords: `${query} ${s.name}`,
        mfnDutyRate: s.mfnDutyRate,
        vatRate: s.vatRate,
        regulatoryConditions: s.regulatoryConditions,
        quarantineCategories: s.quarantineCategories,
        legalUnit1: s.legalUnit1 || '千克',
        declarationElements: s.declarationElements,
        riskTips: s.riskWarning,
      });
      onNotify(`已将 ${s.hsCode}（${s.name}）收录到本地归类库`, 'success');
      void loadLocal(query);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '收录失败', 'error');
    }
  };

  const handleAddLocal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{10}$/.test(form.hsCode.trim())) {
      onNotify('HS 编码必须是 10 位纯数字', 'error');
      return;
    }
    try {
      await api.saveHs({
        hsCode: form.hsCode.trim(),
        name: form.name.trim(),
        enName: form.enName.trim(),
        keywords: form.keywords.trim(),
        mfnDutyRate: Number(form.mfnDutyRate),
        vatRate: Number(form.vatRate),
        consumptionTaxRate: Number(form.consumptionTaxRate),
        regulatoryConditions: form.regulatoryConditions.trim().toUpperCase(),
        quarantineCategories: form.quarantineCategories.trim().toUpperCase(),
        legalUnit1: form.legalUnit1.trim() || '千克',
        legalUnit2: form.legalUnit2.trim(),
        declarationElements: form.declarationElementsText
          .split(/\n+/)
          .map((s) => s.trim())
          .filter(Boolean),
        riskTips: form.riskTips.trim(),
      });
      setShowAdd(false);
      onNotify('已保存到本地归类记忆库', 'success');
      void loadLocal('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存失败', 'error');
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`确定从本地归类库移除「${name}」吗？`)) return;
    try {
      await api.deleteHs(id);
      onNotify('已移除归类词条', 'info');
      void loadLocal(query);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '移除失败', 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-5 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">HS 智能归类 & 常用商品记忆库</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            优先毫秒级命中公司/个人常用归类记录；遇新品类一键调用 AI 推理候选税号、监管条件与规范申报要素
          </p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm"
        >
          <Plus className="w-4 h-4" /> 手动录入常用归类
        </button>
      </div>

      {/* 检索与 AI 推荐栏 */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as DeclarationDirection)}
            className="px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-slate-50 font-medium"
          >
            <option value="import">进口归类</option>
            <option value="export">出口归类</option>
          </select>
          <div className="relative flex-1 min-w-[260px]">
            <Search className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                void loadLocal(e.target.value);
              }}
              onKeyDown={(e) => e.key === 'Enter' && void handleAiSuggest()}
              placeholder="输入品名、材质、用途、功率或 10 位 HS 编码（如：伺服电机 2.5kW、锂电池、红酒）..."
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            onClick={() => void handleAiSuggest()}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg shadow-sm"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            AI 智能归类推理
          </button>
        </div>

        {aiNotice && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {aiNotice}
          </div>
        )}

        {/* AI 推荐结果卡片 */}
        {aiResults.length > 0 && (
          <div className="pt-2 space-y-2.5">
            <div className="text-xs font-semibold text-indigo-700 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" /> AI 候选归类建议（请务必结合最新《进出口税则》最终人工复核）
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {aiResults.map((s, idx) => (
                <div key={idx} className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-indigo-900 text-base">{s.hsCode}</div>
                      <div className="text-sm font-semibold text-slate-900">{s.name}</div>
                    </div>
                    <button
                      onClick={() => void handleSaveAiToLocal(s)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 bg-white hover:bg-indigo-100 border border-indigo-200 px-2.5 py-1 rounded-md shrink-0"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" /> 收录本地库
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{s.reason}</p>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                      最惠国税率 {s.mfnDutyRate}%
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                      增值税 {s.vatRate}%
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                      法1单位: {s.legalUnit1 || '千克'}
                    </span>
                    {s.regulatoryConditions && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                        监管: {s.regulatoryConditions}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600">
                    要素：{s.declarationElements.join(' | ')}
                  </div>
                  {s.riskWarning && (
                    <div className="text-xs text-amber-800 bg-amber-50 p-2 rounded border border-amber-200">
                      ⚠ {s.riskWarning}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 本地常用归类记忆库列表 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {localList.map((entry) => (
          <div
            key={entry.id}
            className="bg-white rounded-xl border border-slate-200 p-4 hover:border-blue-300 transition-colors flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-blue-700 text-base">{entry.hsCode}</span>
                    <span className="text-xs text-slate-600">已复用 {entry.usageCount} 次</span>
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {entry.name}
                    {entry.enName && <span className="text-xs font-normal text-slate-600 ml-2">{entry.enName}</span>}
                  </div>
                </div>
                {isAdmin && (
                  <button
                    onClick={() => void handleDelete(entry.id, entry.name)}
                    className="p-1.5 text-slate-600 hover:text-red-500 rounded"
                    title="删除（仅管理员）"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs">
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                  最惠国关税 {entry.mfnDutyRate}%
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                  增值税 {entry.vatRate}%
                </span>
                {entry.consumptionTaxRate > 0 && (
                  <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-medium">
                    消费税 {entry.consumptionTaxRate}%
                  </span>
                )}
                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                  法定单位: {entry.legalUnit1}
                  {entry.legalUnit2 ? ` / ${entry.legalUnit2}` : ''}
                </span>
                {entry.regulatoryConditions && (
                  <span
                    className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold inline-flex items-center gap-1"
                    title={entry.regulatoryConditions
                      .split('')
                      .map((c) => `${c}: ${REGULATORY_CONDITION_DESC[c] || c}`)
                      .join('；')}
                  >
                    <ShieldAlert className="w-3 h-3" /> 监管条件: {entry.regulatoryConditions}
                  </span>
                )}
                {entry.quarantineCategories && (
                  <span
                    className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-medium"
                    title={entry.quarantineCategories
                      .split('')
                      .map((c) => `${c}: ${QUARANTINE_CATEGORY_DESC[c] || c}`)
                      .join('；')}
                  >
                    检疫类别: {entry.quarantineCategories}
                  </span>
                )}
              </div>

              <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                <span className="font-semibold text-slate-700">规范申报要素：</span>
                {entry.declarationElements.map((el, i) => `${i}:${el}`).join(' | ')}
              </div>

              {entry.riskTips && (
                <div className="text-xs text-amber-800 bg-amber-50/80 rounded-lg p-2.5 border border-amber-200/80 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>{entry.riskTips}</span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* 手动新增归类词条弹窗 */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleAddLocal}
            className="bg-white w-full max-w-xl rounded-xl shadow-2xl border border-slate-200 p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-base font-bold text-slate-900">录入常用 HS 归类词条</h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">10 位 HS 编码 *</label>
                <input
                  required
                  value={form.hsCode}
                  onChange={(e) => setForm({ ...form, hsCode: e.target.value })}
                  placeholder="例如 8501520000"
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">规范中文品名 *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例如 工业交流伺服电机"
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">英文品名 / 别名</label>
                <input
                  value={form.enName}
                  onChange={(e) => setForm({ ...form, enName: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">检索关键词（空格分隔）</label>
                <input
                  value={form.keywords}
                  onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                  placeholder="客户常用俗称、型号前缀等"
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">最惠国关税率 (%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={form.mfnDutyRate}
                  onChange={(e) => setForm({ ...form, mfnDutyRate: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">增值税率 (%) / 消费税率 (%)</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.1"
                    value={form.vatRate}
                    onChange={(e) => setForm({ ...form, vatRate: Number(e.target.value) })}
                    className="w-1/2 border border-slate-300 rounded-lg px-3 py-1.5"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={form.consumptionTaxRate}
                    onChange={(e) => setForm({ ...form, consumptionTaxRate: Number(e.target.value) })}
                    className="w-1/2 border border-slate-300 rounded-lg px-3 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">监管条件 / 检疫类别</label>
                <div className="flex gap-2">
                  <input
                    value={form.regulatoryConditions}
                    onChange={(e) => setForm({ ...form, regulatoryConditions: e.target.value })}
                    placeholder="如 A / O / L"
                    className="w-1/2 border border-slate-300 rounded-lg px-3 py-1.5"
                  />
                  <input
                    value={form.quarantineCategories}
                    onChange={(e) => setForm({ ...form, quarantineCategories: e.target.value })}
                    placeholder="如 M / N / R"
                    className="w-1/2 border border-slate-300 rounded-lg px-3 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">法定第一 / 第二单位</label>
                <div className="flex gap-2">
                  <input
                    value={form.legalUnit1}
                    onChange={(e) => setForm({ ...form, legalUnit1: e.target.value })}
                    placeholder="台/千克"
                    className="w-1/2 border border-slate-300 rounded-lg px-3 py-1.5"
                  />
                  <input
                    value={form.legalUnit2}
                    onChange={(e) => setForm({ ...form, legalUnit2: e.target.value })}
                    placeholder="可选"
                    className="w-1/2 border border-slate-300 rounded-lg px-3 py-1.5"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">规范申报要素（每行一个）</label>
              <textarea
                rows={4}
                value={form.declarationElementsText}
                onChange={(e) => setForm({ ...form, declarationElementsText: e.target.value })}
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">归类与查验避坑备注</label>
              <input
                value={form.riskTips}
                onChange={(e) => setForm({ ...form, riskTips: e.target.value })}
                placeholder="例如：需核实功率区间、空运磁检、3C认证等"
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-1.5"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                取消
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                <Check className="w-4 h-4" /> 保存到本地库
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

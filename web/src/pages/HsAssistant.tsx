import React, { useEffect, useRef, useState } from 'react';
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
  Upload,
  Download,
  FileSpreadsheet,
  X,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import {
  DeclarationDirection,
  HsImportPreviewResult,
  HsLibraryEntry,
  QUARANTINE_CATEGORY_DESC,
  REGULATORY_CONDITION_DESC,
  TariffCatalogEntry,
  TariffSearchResponse,
} from '@shared/types/index.js';
import { AiHsSuggestion, api } from '../api';

const HS_INDUSTRIES = [
  { id: 'all', label: '全部行业' },
  { id: 'machinery', label: '机电设备' },
  { id: 'electronics', label: '电子芯片' },
  { id: 'new_energy', label: '新能源电池' },
  { id: 'auto', label: '汽车配件' },
  { id: 'hardware', label: '五金工具' },
  { id: 'plastics', label: '塑料化工' },
  { id: 'textile', label: '纺织鞋服' },
  { id: 'home', label: '家居小家电' },
  { id: 'food_beauty', label: '食品美妆' },
  { id: 'medical', label: '医疗仪器' },
] as const;

type HsIndustryId = (typeof HS_INDUSTRIES)[number]['id'];

function classifyHsIndustry(entry: HsLibraryEntry): Exclude<HsIndustryId, 'all'> {
  const c = (entry.hsCode || '').replace(/\D/g, '');
  const ch2 = c.slice(0, 2);
  const ch4 = c.slice(0, 4);
  const txt = `${entry.name} ${entry.keywords}`;

  if (ch4 === '8507' || ch4 === '8541' && /光伏|太阳能/.test(txt) || ch4 === '8502' || ch4 === '8537' || /逆变器|光伏|储能|充电桩|风力/.test(txt)) {
    return 'new_energy';
  }
  if (ch2 === '87' || ch4 === '4011' || ch4 === '7007' || ch4 === '8512') return 'auto';
  if (ch2 === '90') return 'medical';
  if (['09', '15', '18', '19', '20', '21', '22', '33'].includes(ch2)) return 'food_beauty';
  if (['42', '52', '54', '61', '62', '63', '64'].includes(ch2)) return 'textile';
  if (['28', '29', '35', '38', '39', '40'].includes(ch2)) return 'plastics';
  if (['69', '94', '95'].includes(ch2) || ['8508', '8516', '7323'].includes(ch4)) return 'home';
  if (['72', '73', '76', '82', '83'].includes(ch2) || ch4 === '8467') return 'hardware';
  if (['8471', '8517', '8518', '8525', '8528', '8534', '8536', '8541', '8542', '8544'].includes(ch4) || /适配器|充电头/.test(txt)) {
    return 'electronics';
  }
  return 'machinery';
}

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
  const [activeTab, setActiveTab] = useState<'tariff' | 'company'>('tariff');
  const [query, setQuery] = useState('');
  const [industry, setIndustry] = useState<HsIndustryId>('all');
  const [showAllRows, setShowAllRows] = useState(false);
  const [direction, setDirection] = useState<DeclarationDirection>('import');
  const [localList, setLocalList] = useState<HsLibraryEntry[]>([]);
  const [companyTotal, setCompanyTotal] = useState(0);
  const [tariffSection, setTariffSection] = useState('all');
  const [tariffPage, setTariffPage] = useState(1);
  const [tariffLoading, setTariffLoading] = useState(false);
  const [tariffRes, setTariffRes] = useState<TariffSearchResponse>({
    total: 0,
    catalogTotal: 8972,
    page: 1,
    pageSize: 24,
    totalPages: 1,
    sections: [],
    items: [],
  });
  const [aiResults, setAiResults] = useState<AiHsSuggestion[]>([]);
  const [aiNotice, setAiNotice] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  // 批量 Excel 导入弹窗状态
  const [showImport, setShowImport] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [importCommitting, setImportCommitting] = useState(false);
  const [importPreview, setImportPreview] = useState<HsImportPreviewResult | null>(null);
  const [duplicateStrategy, setDuplicateStrategy] = useState<'skip' | 'overwrite'>('skip');
  const [exportingHs, setExportingHs] = useState(false);
  const importFileRef = useRef<HTMLInputElement | null>(null);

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
      if (!kw || !kw.trim()) {
        setCompanyTotal(data.length);
        onHsCountChange(data.length);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '检索本地归类库失败', 'error');
    }
  };

  const loadTariff = async (kw: string, sec: string, pg: number) => {
    setTariffLoading(true);
    try {
      const data = await api.searchTariffCatalog({
        q: kw.trim(),
        section: sec,
        page: pg,
        pageSize: 24,
      });
      setTariffRes(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '检索 2026 全量税则库失败', 'error');
    } finally {
      setTariffLoading(false);
    }
  };

  useEffect(() => {
    void loadLocal('');
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTariff(query, tariffSection, tariffPage);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [query, tariffSection, tariffPage]);

  const handleOpenAddFromTariff = (entry: TariffCatalogEntry) => {
    setForm({
      hsCode: entry.baseHsCode10,
      name: entry.name,
      enName: '',
      keywords: `${entry.name} ${entry.hs4Description.slice(0, 40)}`.trim(),
      mfnDutyRate: entry.mfnDutyRate,
      vatRate: entry.vatRate,
      consumptionTaxRate: entry.consumptionTaxRate,
      regulatoryConditions: '',
      quarantineCategories: '',
      legalUnit1: entry.legalUnit1 || '千克',
      legalUnit2: '',
      declarationElementsText:
        entry.declarationElements.length > 0
          ? entry.declarationElements.join('\n')
          : '品牌类型\n出口享惠情况\n用途\n材质\n品牌(中文或外文名称)\n型号',
      riskTips: `源自 ${entry.basis}（8 位税则号 ${entry.formattedCode}），请核实 10 位扩展码及实时监管条件`,
    });
    setShowAdd(true);
  };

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

  const handleExportHs = async () => {
    setExportingHs(true);
    try {
      await api.downloadHsExport();
      onNotify('已导出《常用 HS 归类库.xlsx》', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出失败', 'error');
    } finally {
      setExportingHs(false);
    }
  };

  const handleImportFileChange = async (file: File) => {
    setImportLoading(true);
    setImportPreview(null);
    try {
      const preview = await api.previewHsImport(file);
      setImportPreview(preview);
      setDuplicateStrategy(isAdmin && preview.duplicateCount > 0 ? 'overwrite' : 'skip');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '解析文件失败', 'error');
    } finally {
      setImportLoading(false);
    }
  };

  const handleCommitImport = async () => {
    if (!importPreview || importPreview.items.length === 0) return;
    setImportCommitting(true);
    try {
      const strategy: 'skip' | 'overwrite' = isAdmin ? duplicateStrategy : 'skip';
      const res = await api.commitHsImport(importPreview.items, strategy);
      onNotify(
        `批量导入完成：新增 ${res.inserted} 条、更新 ${res.updated} 条、跳过 ${res.skipped} 条`,
        'success'
      );
      setShowImport(false);
      setImportPreview(null);
      void loadLocal('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批量导入失败', 'error');
    } finally {
      setImportCommitting(false);
    }
  };

  const industryCounts = localList.reduce<Record<string, number>>((acc, item) => {
    const ind = classifyHsIndustry(item);
    acc[ind] = (acc[ind] || 0) + 1;
    return acc;
  }, {});

  const filteredLocalList =
    industry === 'all'
      ? localList
      : localList.filter((item) => classifyHsIndustry(item) === industry);

  const shouldCollapse = industry === 'all' && !query.trim() && !showAllRows && filteredLocalList.length > 24;
  const visibleList = shouldCollapse ? filteredLocalList.slice(0, 24) : filteredLocalList;

  return (
    <div className="max-w-7xl mx-auto px-5 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">HS 智能归类 & 2026 全量海关税则库</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            内置 <strong>{tariffRes.catalogTotal.toLocaleString()}</strong> 条 2026 中国海关全量税则（覆盖全 21 类 97 章）+ <strong>{companyTotal || localList.length}</strong> 条公司 10 位精选实务库
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setImportPreview(null);
              setShowImport(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg"
          >
            <Upload className="w-4 h-4 text-blue-600" /> 批量导入 Excel
          </button>
          <button
            type="button"
            disabled={exportingHs}
            onClick={() => void handleExportHs()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-60"
          >
            {exportingHs ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
            导出 HS 库
          </button>
          <button
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white! bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm"
          >
            <Plus className="w-4 h-4" /> 手动录入常用归类
          </button>
        </div>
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
          <div className="relative flex-1 min-w-0 sm:min-w-[260px]">
            <Search className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                const v = e.target.value;
                setQuery(v);
                setTariffPage(1);
                void loadLocal(v);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void loadLocal(query);
                  void loadTariff(query, tariffSection, 1);
                }
              }}
              placeholder="输入品名、材质、用途或 2~10 位 HS 编码（同步秒搜 8,972 条全量税则与公司库；AI 推理请点右侧按钮）..."
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            onClick={() => void handleAiSuggest()}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white! bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg shadow-sm"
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

      {/* 双层词库切换 Tab：2026 全量税则库 vs 公司常用 10 位库 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('tariff')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === 'tariff'
                ? 'bg-[#0f294a] text-white! shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>2026 全量海关税则库</span>
            <span
              className={`font-mono text-xs px-1.5 py-0.5 rounded-full ${
                activeTab === 'tariff' ? 'bg-white/20 text-white!' : 'bg-white text-slate-700'
              }`}
            >
              {tariffRes.total.toLocaleString()}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('company')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === 'company'
                ? 'bg-[#0f294a] text-white! shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <BookmarkPlus className="w-4 h-4" />
            <span>公司常用 10 位实务库</span>
            <span
              className={`font-mono text-xs px-1.5 py-0.5 rounded-full ${
                activeTab === 'company' ? 'bg-white/20 text-white!' : 'bg-white text-slate-700'
              }`}
            >
              {localList.length}
            </span>
          </button>
        </div>

        {activeTab === 'tariff' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={tariffSection}
              onChange={(e) => {
                setTariffSection(e.target.value);
                setTariffPage(1);
              }}
              className="border border-slate-300 rounded-lg px-3 py-2 bg-white text-slate-800 font-medium max-w-xs"
            >
              <option value="all">全部 21 大类（共 {tariffRes.catalogTotal.toLocaleString()} 条）</option>
              {tariffRes.sections.map((sec) => (
                <option key={sec.section} value={sec.section}>
                  {sec.section}（{sec.count}）
                </option>
              ))}
            </select>
            {tariffLoading && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
          </div>
        )}
      </div>

      {/* 视图 A：2026 全量中国海关税则参考库（8,972 条，分页毫秒检索） */}
      {activeTab === 'tariff' && (
        <div className="space-y-4">
          <div className="text-xs text-slate-700 bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span>
              本视图收录 <strong>2026 版《中华人民共和国进出口税则》全部 21 类 97 章共 {tariffRes.catalogTotal.toLocaleString()} 条 8 位基础子目</strong>（支持直接搜「红酒/无人机/充电宝」等外贸俗称）。具体 10 位扩展码与动态监管条件可点卡片右上角「查 10 位/监管」一键核对，确认后收录至公司 10 位库。
            </span>
          </div>

          {tariffRes.matchedHint && (
            <div className="text-xs font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>{tariffRes.matchedHint}</span>
            </div>
          )}

          {tariffRes.items.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-800">
                2026 全量税则库暂未匹配到「{query}」
              </div>
              <p className="text-xs text-slate-600">
                可尝试精简关键词（例如搜材质、品类大词或前 4 位编码），或点击上方「AI 智能归类推理」让大模型推荐候选税号。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {tariffRes.items.map((entry) => {
                const alreadyInCompany = localList.some((h) => h.hsCode.startsWith(entry.code8));
                return (
                  <div
                    key={entry.code8}
                    className="bg-white rounded-xl border border-slate-200 p-4 hover:border-blue-300 transition-colors flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-blue-700 text-base">
                              {entry.formattedCode}
                            </span>
                            <span className="text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono">
                              第 {entry.chapter} 章
                            </span>
                            {alreadyInCompany && (
                              <span className="text-xs px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium inline-flex items-center gap-0.5">
                                <Check className="w-3 h-3" /> 公司库已有
                              </span>
                            )}
                          </div>
                          <div className="font-semibold text-slate-900 mt-1 leading-snug">
                            {entry.name}
                          </div>
                          {entry.hs4Description && (
                            <div className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                              税目 {entry.code8.slice(0, 4)}：{entry.hs4Description}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={`https://www.hsbianma.com/Search?keywords=${entry.code8}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 px-2.5 py-1.5 rounded-lg whitespace-nowrap"
                            title="新窗口查询该 8 位税号下的实时 10 位扩展码、监管条件与最新申报要素"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-slate-600" /> 查 10 位/监管
                          </a>
                          <button
                            type="button"
                            onClick={() => handleOpenAddFromTariff(entry)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1.5 rounded-lg whitespace-nowrap"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" /> 收录公司库
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                          参考关税 {entry.mfnDutyRate}%
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-medium ${
                            entry.vatRate === 9
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          增值税 {entry.vatRate}%
                        </span>
                        {entry.exportRebateRate !== null && (
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800">
                            出口退税 {entry.exportRebateRate}%
                          </span>
                        )}
                        {entry.consumptionTaxRate > 0 && (
                          <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-medium">
                            消费税 {entry.consumptionTaxRate}%
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 font-medium">
                          法定单位: {entry.legalUnit1}
                        </span>
                      </div>

                      {entry.declarationElements.length > 0 && (
                        <div className="text-xs text-slate-700 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                          <span className="font-semibold text-slate-800">参考申报要素：</span>
                          {entry.declarationElements.join(' | ')}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-0.5">
                        <span>{entry.section}</span>
                        <span>{entry.basis}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 分页控制条 */}
          {tariffRes.total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 px-4 py-3 text-sm">
              <div className="text-xs text-slate-700">
                共命中 <strong>{tariffRes.total.toLocaleString()}</strong> 条，当前第{' '}
                <strong className="font-mono">{tariffRes.page}</strong> /{' '}
                <span className="font-mono">{tariffRes.totalPages}</span> 页
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={tariffRes.page <= 1}
                  onClick={() => setTariffPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> 上一页
                </button>
                <button
                  type="button"
                  disabled={tariffRes.page >= tariffRes.totalPages}
                  onClick={() => setTariffPage((p) => Math.min(tariffRes.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg disabled:opacity-40"
                >
                  下一页 <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 视图 B：公司常用 10 位实务库（含 10 大行业筛选、完整监管条件与检疫类别） */}
      {activeTab === 'company' && (
        <div className="space-y-4">
          {filteredLocalList.length === 0 && query.trim() && tariffRes.total > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="text-slate-800">
                公司常用 10 位库暂未收录「<strong>{query}</strong>」，但 <strong>2026 全量海关税则库已命中 {tariffRes.total} 条</strong>。
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('tariff')}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white! text-xs font-semibold shrink-0"
              >
                切到全量税则库查看 →
              </button>
            </div>
          )}

          {/* 10 大主流行业快捷筛选胶囊 */}
          <div className="flex flex-wrap items-center gap-2">
            {HS_INDUSTRIES.map((ind) => {
              const cnt = ind.id === 'all' ? localList.length : industryCounts[ind.id] || 0;
              if (ind.id !== 'all' && cnt === 0) return null;
              const active = industry === ind.id;
              return (
                <button
                  key={ind.id}
                  type="button"
                  onClick={() => {
                    setIndustry(ind.id);
                    setShowAllRows(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[#0f294a] text-white! border-[#0f294a] shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:bg-blue-50/50'
                  }`}
                >
                  <span>{ind.label}</span>
                  <span
                    className={`font-mono text-xs ${
                      active ? 'text-blue-100' : 'text-slate-600'
                    }`}
                  >
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 本地常用归类记忆库列表 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleList.map((entry) => (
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

          {shouldCollapse && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setShowAllRows(true)}
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-sm font-semibold text-slate-800 shadow-xs"
              >
                展开查看全部 {filteredLocalList.length} 条编码（还有 {filteredLocalList.length - visibleList.length} 条）
              </button>
            </div>
          )}
        </div>
      )}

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
                className="inline-flex items-center gap-1 px-4 py-2 text-sm font-medium text-white! bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                <Check className="w-4 h-4" /> 保存到本地库
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 两步预检 Excel 批量导入弹窗 */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  批量导入公司常用 HS 编码表（Excel / CSV）
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  先预检纠错与查重，核对无误后再确认入库；支持自动识别老表格常见中文列名与 8501.5200.00 / 8% 格式
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-sm">
              {/* 第 1 步：下载模板 & 选择文件 */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="space-y-1">
                  <div className="font-semibold text-slate-900 text-sm">
                    第 1 步：选择公司的 HS 编码表（.xlsx 或 .csv）
                  </div>
                  <div className="text-xs text-slate-600">
                    表格只需包含「HS编码（10位）」与「中文品名」两列即可导入，其余税率、法定单位和申报要素自动补齐
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void api
                        .downloadHsTemplate()
                        .then(() => onNotify('已下载标准 HS 导入模板', 'success'))
                        .catch((err) => onNotify(err instanceof Error ? err.message : '下载失败', 'error'))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-600" />
                    下载标准模板 (.xlsx)
                  </button>
                  <button
                    type="button"
                    disabled={importLoading}
                    onClick={() => importFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white! text-xs font-semibold"
                  >
                    {importLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {importLoading ? '解析预检中...' : importPreview ? '重新选文件' : '选择文件预检'}
                  </button>
                  <input
                    ref={importFileRef}
                    type="file"
                    accept=".xlsx,.csv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportFileChange(f);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              {/* 第 2 步：预检汇总与明细 */}
              {importPreview && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-xl border border-slate-200 bg-white">
                      <div className="text-xs text-slate-600">检测到数据行</div>
                      <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">
                        {importPreview.totalRows}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/60">
                      <div className="text-xs text-emerald-800">可新增词条</div>
                      <div className="text-xl font-bold font-mono text-emerald-700 mt-0.5">
                        {importPreview.newCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/60">
                      <div className="text-xs text-amber-900">与库中编码重复</div>
                      <div className="text-xl font-bold font-mono text-amber-800 mt-0.5">
                        {importPreview.duplicateCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-rose-200 bg-rose-50/60">
                      <div className="text-xs text-rose-800">格式错误（自动跳过）</div>
                      <div className="text-xl font-bold font-mono text-rose-700 mt-0.5">
                        {importPreview.errorCount}
                      </div>
                    </div>
                  </div>

                  {/* 重复编码策略选择 */}
                  {importPreview.duplicateCount > 0 && (
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs space-y-2">
                      <div className="font-bold text-amber-950">
                        检测到 {importPreview.duplicateCount} 条 HS 编码在库中已存在，请选择处理方式：
                      </div>
                      {isAdmin ? (
                        <div className="flex flex-wrap items-center gap-5 text-slate-800">
                          <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                            <input
                              type="radio"
                              name="dupStrategy"
                              checked={duplicateStrategy === 'overwrite'}
                              onChange={() => setDuplicateStrategy('overwrite')}
                            />
                            覆盖更新已有词条（以本次 Excel 最新税率与要素为准）
                          </label>
                          <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                            <input
                              type="radio"
                              name="dupStrategy"
                              checked={duplicateStrategy === 'skip'}
                              onChange={() => setDuplicateStrategy('skip')}
                            />
                            跳过重复编码（仅导入新增词条，保留库内原数据）
                          </label>
                        </div>
                      ) : (
                        <div className="text-amber-900">
                          为防止误覆盖公司已有归类库，普通学员将自动按<strong>「仅导入新增，跳过重复编码」</strong>执行；如需批量更新旧税率请联系管理员导入。
                        </div>
                      )}
                    </div>
                  )}

                  {/* 格式错误清单 */}
                  {importPreview.errors.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5 text-xs">
                      <div className="font-bold text-rose-900">
                        以下 {importPreview.errors.length} 行存在格式问题，将自动跳过不入库：
                      </div>
                      <ul className="space-y-1 text-rose-800 max-h-28 overflow-y-auto">
                        {importPreview.errors.slice(0, 20).map((err, idx) => (
                          <li key={idx}>
                            第 {err.rowNumber} 行（{err.rawHsCode || '无编码'} / {err.rawName || '无品名'}）：{err.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* 合法记录预览表 */}
                  {importPreview.items.length > 0 && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                        待入库预览（共 {importPreview.items.length} 条有效记录
                        {importPreview.items.length > 30 ? '，此处展示前 30 条' : ''}）
                      </div>
                      <div className="overflow-x-auto max-h-56 overflow-y-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                              <th className="py-2 px-3">状态</th>
                              <th className="py-2 px-3">HS 编码</th>
                              <th className="py-2 px-3">中文品名</th>
                              <th className="py-2 px-3">关税 / 增值税</th>
                              <th className="py-2 px-3">法一单位</th>
                              <th className="py-2 px-3">监管</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {importPreview.items.slice(0, 30).map((it) => (
                              <tr key={it.hsCode}>
                                <td className="py-2 px-3">
                                  {it.isDuplicate ? (
                                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                                      重复
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                                      新增
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 font-mono font-semibold text-blue-700">
                                  {it.hsCode}
                                </td>
                                <td className="py-2 px-3 text-slate-900">
                                  {it.name}
                                  {it.isDuplicate && it.existingName && it.existingName !== it.name && (
                                    <span className="text-slate-600 ml-1">（原：{it.existingName}）</span>
                                  )}
                                </td>
                                <td className="py-2 px-3 font-mono text-slate-700">
                                  {it.mfnDutyRate}% / {it.vatRate}%
                                </td>
                                <td className="py-2 px-3 text-slate-700">{it.legalUnit1}</td>
                                <td className="py-2 px-3 font-mono text-amber-800">
                                  {it.regulatoryConditions || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-100"
              >
                取消
              </button>
              <button
                type="button"
                disabled={
                  !importPreview ||
                  importCommitting ||
                  (isAdmin
                    ? importPreview.validCount === 0
                    : importPreview.newCount === 0)
                }
                onClick={() => void handleCommitImport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white! text-sm font-semibold"
              >
                {importCommitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                {importCommitting
                  ? '正在入库...'
                  : importPreview
                    ? `确认导入 ${
                        isAdmin && duplicateStrategy === 'overwrite'
                          ? importPreview.validCount
                          : importPreview.newCount
                      } 条`
                    : '确认导入'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

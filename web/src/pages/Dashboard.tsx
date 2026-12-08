import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Copy,
  Trash2,
  ArrowRight,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  BookOpen,
  Ship,
  Plane,
  BookmarkPlus,
  LayoutTemplate,
  X,
  Users,
  User as UserIcon,
  Loader2,
  Upload,
  Sparkles,
  ClipboardList,
} from 'lucide-react';
import {
  AppSettings,
  DeclarationDirection,
  DeclarationStatus,
  DeclarationTemplate,
  HsLibraryEntry,
} from '@shared/types/index.js';
import { api, DeclarationWithSummary } from '../api';
import { SaveTemplateModal } from '../components/SaveTemplateModal';
import {
  enrichItemsFromTariff2026,
  mergeExtractionIntoDeclaration,
} from '../utils/declarationMerger';

interface DashboardProps {
  hsCount: number;
  isAdmin?: boolean;
  currentUserId?: string;
  settings?: AppSettings | null;
  hsLibrary?: HsLibraryEntry[];
  onOpenWorkspace: (
    id: string,
    opts?: { autoOpenCopyGuide?: boolean; missingToConfirm?: string[] }
  ) => void;
  onCreateNew: (direction: DeclarationDirection) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const STATUS_META: Record<DeclarationStatus, { label: string; cls: string }> = {
  draft: { label: '草稿制单', cls: 'bg-slate-100 text-slate-700' },
  auditing: { label: '审单核对中', cls: 'bg-amber-100 text-amber-800' },
  ready: { label: '可申报', cls: 'bg-emerald-100 text-emerald-800' },
  submitted: { label: '已发单一窗口', cls: 'bg-blue-100 text-blue-800' },
  cleared: { label: '已放行归档', cls: 'bg-indigo-100 text-indigo-800' },
};

export const Dashboard: React.FC<DashboardProps> = ({
  hsCount,
  isAdmin = false,
  currentUserId = '',
  settings = null,
  hsLibrary = [],
  onOpenWorkspace,
  onCreateNew,
  onNotify,
}) => {
  const [list, setList] = useState<DeclarationWithSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [direction, setDirection] = useState<string>('all');
  const [status, setStatus] = useState<string>('all');
  const [q, setQ] = useState('');

  // 极速三单合一拖放建单状态
  const [quickDirection, setQuickDirection] = useState<DeclarationDirection>('import');
  const [quickDragOver, setQuickDragOver] = useState(false);
  const [quickRunning, setQuickRunning] = useState(false);
  const [quickStageText, setQuickStageText] = useState('');
  const quickFileInputRef = React.useRef<HTMLInputElement | null>(null);

  // 常用客户模板库状态
  const [templates, setTemplates] = useState<DeclarationTemplate[]>([]);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [tplScopeFilter, setTplScopeFilter] = useState<'all' | 'team' | 'personal'>('all');
  const [tplQuery, setTplQuery] = useState('');
  const [applyingTplId, setApplyingTplId] = useState<string | null>(null);
  const [saveTplTarget, setSaveTplTarget] = useState<{ id: string; defaultName: string } | null>(null);

  const loadTemplates = async () => {
    try {
      const data = await api.listTemplates();
      setTemplates(data);
    } catch {
      // ignore
    }
  };

  const loadList = async () => {
    setLoading(true);
    try {
      const data = await api.listDeclarations({ direction, status, q });
      setList(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载台账失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, [direction, status]);

  useEffect(() => {
    void loadTemplates();
  }, []);

  const handleUseTemplate = async (tpl: DeclarationTemplate) => {
    setApplyingTplId(tpl.id);
    try {
      const res = await api.createDeclarationFromTemplate(tpl.id);
      setShowTemplatePicker(false);
      onNotify(
        `已套用模板「${res.templateName}」生成新单 ${res.declaration.internalNo}，请核对填入本次提单号、合同号与件重`,
        'success'
      );
      onOpenWorkspace(res.declaration.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '套用模板建单失败', 'error');
    } finally {
      setApplyingTplId(null);
    }
  };

  const handleDeleteTemplate = async (tpl: DeclarationTemplate) => {
    if (!window.confirm(`确定删除常用模板「${tpl.name}」吗？`)) return;
    try {
      await api.deleteTemplate(tpl.id);
      onNotify('已删除模板', 'info');
      void loadTemplates();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '删除模板失败', 'error');
    }
  };

  const filteredTemplates = templates.filter((t) => {
    if (tplScopeFilter !== 'all' && t.scope !== tplScopeFilter) return false;
    if (!tplQuery.trim()) return true;
    const kw = tplQuery.trim().toLowerCase();
    return `${t.name} ${t.customerTag} ${t.domesticConsignee} ${t.overseasConsignor} ${t.note}`
      .toLowerCase()
      .includes(kw);
  });

  const handleDuplicate = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const copy = await api.duplicateDeclaration(id);
      onNotify(`已基于历史单据生成新单：${copy.internalNo}`, 'success');
      onOpenWorkspace(copy.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '复制失败', 'error');
    }
  };

  const handleDelete = async (id: string, internalNo: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`确定删除报关单「${internalNo}」吗？删除后无法恢复。`)) return;
    try {
      await api.deleteDeclaration(id);
      onNotify('已删除报关单', 'info');
      void loadList();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '删除失败', 'error');
    }
  };

  const handleQuickBundleUpload = async (fileList: File[]) => {
    if (fileList.length === 0 || quickRunning) return;
    if (fileList.length > 6) {
      onNotify('单次打包识单最多支持 6 份单据，请精选主要发票、箱单与提单', 'info');
      return;
    }
    setQuickRunning(true);
    const hasImageOrPdf = fileList.some((f) => /\.(png|jpe?g|webp|bmp|pdf)$/i.test(f.name));
    setQuickStageText(
      `第 1 步 / 共 3 步：正在上传 ${fileList.length} 份单据并新建${quickDirection === 'import' ? '进口' : '出口'}报关单...`
    );
    const t1 = window.setTimeout(() => {
      setQuickStageText(
        hasImageOrPdf
          ? `第 2 步 / 共 3 步：免费本地 OCR 正在逐页识别图片/扫描 PDF 表格文字（共 ${fileList.length} 份），请稍候...`
          : `第 2 步 / 共 3 步：正在解析 ${fileList.length} 份单据表格文本...`
      );
    }, 2200);
    const t2 = window.setTimeout(() => {
      setQuickStageText(
        '第 3 步 / 共 3 步：DeepSeek 正在执行三单合一合并填表、三单核对并自动保存，约需 5~10 秒，请勿刷新页面...'
      );
    }, 7000);

    try {
      const created = await api.createDeclaration({ direction: quickDirection });
      const extractRes =
        fileList.length === 1
          ? await api.extractDocument(fileList[0], quickDirection, 'invoice')
          : await api.extractDocumentBundle(fileList, quickDirection);

      const merged = mergeExtractionIntoDeclaration(created, extractRes, {
        mode: 'all',
        settings,
        hsLibrary,
      });
      const enriched = await enrichItemsFromTariff2026(merged, hsLibrary);
      await api.updateDeclaration(enriched.id, enriched);

      onNotify(
        `已完成 ${fileList.length} 份单据识单并自动保存为 ${enriched.internalNo}，已为你直接打开单一窗口照抄底稿`,
        'success'
      );
      onOpenWorkspace(enriched.id, {
        autoOpenCopyGuide: true,
        missingToConfirm: extractRes.extraction.missingToConfirm,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '极速识单失败，请重试', 'error');
      void loadList();
    } finally {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setQuickRunning(false);
      setQuickStageText('');
    }
  };

  const totalCount = list.length;
  const errorDocsCount = list.filter((d) => (d.auditSummary?.errorCount || 0) > 0).length;
  const passedCount = list.filter((d) => d.auditSummary?.passed).length;

  return (
    <div className="max-w-7xl mx-auto px-5 py-6 space-y-6">
      {/* 顶部操作横幅 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">报关工作台账</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            集中管理进/出口制单草稿、实时审单风险状态与老客户单据一键复用
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              void loadTemplates();
              setShowTemplatePicker(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg"
          >
            <LayoutTemplate className="w-4 h-4 text-indigo-600" />
            从常用模板新建
            {templates.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800 font-mono text-xs font-bold">
                {templates.length}
              </span>
            )}
          </button>
          <button
            onClick={() => onCreateNew('import')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white! bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm"
          >
            <Plus className="w-4 h-4" /> 新建进口报关单
          </button>
          <button
            onClick={() => onCreateNew('export')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white! bg-teal-600 hover:bg-teal-700 rounded-lg shadow-sm"
          >
            <Plus className="w-4 h-4" /> 新建出口报关单
          </button>
        </div>
      </div>

      {/* 极速通道：拖入一套单据直接生成报关单并打开单一窗口照抄底稿 */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setQuickDragOver(true);
        }}
        onDragLeave={() => setQuickDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setQuickDragOver(false);
          const dropped = Array.from(e.dataTransfer.files || []);
          if (dropped.length > 0) void handleQuickBundleUpload(dropped);
        }}
        className={`rounded-2xl border-2 border-dashed p-5 transition-all ${
          quickDragOver
            ? 'border-blue-500 bg-blue-50/80'
            : 'border-blue-300/80 bg-gradient-to-r from-blue-50/70 via-white to-indigo-50/60'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#0f294a] text-white!">
                <Sparkles className="w-3.5 h-3.5" /> 一步直出照抄底稿
              </span>
              <span className="text-sm font-bold text-slate-900">
                把一整套发票 + 箱单 + 提单拖进来，自动建单保存并打开单一窗口照抄底稿
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {settings?.localOcrAvailable || settings?.visionConfigured
                ? '支持拍照图片、扫描 PDF、文字 PDF、Excel 多选一起上传（最多 6 份），自动识别各单据类型、互补合并防覆盖，只耗 1 次 AI 额度。'
                : '支持多选文字 PDF / Excel 一次合并建单，自动联动汇率、HS 税率并落库保存。'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-white text-xs">
              <button
                type="button"
                disabled={quickRunning}
                onClick={() => setQuickDirection('import')}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                  quickDirection === 'import' ? 'bg-blue-600 text-white!' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                进口单
              </button>
              <button
                type="button"
                disabled={quickRunning}
                onClick={() => setQuickDirection('export')}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                  quickDirection === 'export' ? 'bg-teal-600 text-white!' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                出口单
              </button>
            </div>
            <button
              type="button"
              disabled={quickRunning}
              onClick={() => quickFileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white! bg-[#0f294a] hover:bg-slate-800 disabled:opacity-60 rounded-xl shadow-sm"
            >
              {quickRunning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {quickRunning ? '正在识单并生成底稿...' : '选择/拖入一套单据直出底稿'}
              {!quickRunning && <ClipboardList className="w-4 h-4 text-blue-200" />}
            </button>
            <input
              ref={quickFileInputRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.webp,.bmp,.xlsx,.csv,.txt"
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length > 0) void handleQuickBundleUpload(picked);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {quickRunning && quickStageText && (
          <div className="mt-3.5 rounded-xl bg-white border border-blue-200 px-4 py-2.5 flex items-center gap-2.5 text-xs font-medium text-blue-900 shadow-xs">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
            <span>{quickStageText}</span>
          </div>
        )}
      </div>

      {/* 四项指标卡片 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-600">当前台账票数</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{totalCount}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600">
            <FileText className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-600">存在红灯待修改</div>
            <div className="text-2xl font-bold text-red-600 mt-1">{errorDocsCount}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-red-50 text-red-600">
            <AlertCircle className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-600">审单无阻断（可申报）</div>
            <div className="text-2xl font-bold text-emerald-600 mt-1">{passedCount}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-600">本地常用 HS 归类库</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{hsCount}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-600">
            <BookOpen className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 筛选栏 */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void loadList()}
            placeholder="搜索业务编号、提单号、企业名称、商品品名或 HS 编码..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
          />
        </div>
        <select
          value={direction}
          onChange={(e) => setDirection(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">全部方向（进/出口）</option>
          <option value="import">仅进口报关单</option>
          <option value="export">仅出口报关单</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">全部状态</option>
          {Object.entries(STATUS_META).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <button
          onClick={() => void loadList()}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
        >
          查询
        </button>
      </div>

      {/* 报关单列表 */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-600">正在加载台账数据...</div>
        ) : list.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-slate-600 text-sm">没有匹配的报关单，点击右上角即可新建一票。</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {list.map((dec) => {
              const summary = dec.auditSummary;
              const statusBadge = STATUS_META[dec.status] || STATUS_META.draft;
              const totalAmt = dec.items.reduce((s, it) => s + (Number(it.totalPrice) || 0), 0);
              return (
                <div
                  key={dec.id}
                  onClick={() => onOpenWorkspace(dec.id)}
                  className="p-4 hover:bg-blue-50/40 cursor-pointer transition-colors flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-[300px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 text-xs font-semibold rounded ${
                          dec.direction === 'import'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-teal-100 text-teal-800'
                        }`}
                      >
                        {dec.direction === 'import' ? '进口' : '出口'}
                      </span>
                      <span className="font-mono font-bold text-slate-900 text-sm">
                        {dec.internalNo}
                      </span>
                      <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${statusBadge.cls}`}>
                        {statusBadge.label}
                      </span>
                      <span className="text-xs text-slate-600 inline-flex items-center gap-1">
                        {dec.transportMode.includes('航空') ? (
                          <Plane className="w-3.5 h-3.5" />
                        ) : (
                          <Ship className="w-3.5 h-3.5" />
                        )}
                        {dec.blNo ? `提单: ${dec.blNo}` : '未填提单号'}
                      </span>
                    </div>
                    <div className="text-sm text-slate-700 font-medium">
                      {dec.domesticConsignee || '未填写境内收发货人'}
                      <span className="mx-2 text-slate-300">⇄</span>
                      <span className="text-slate-600">{dec.overseasConsignor || '未填写境外收发货人'}</span>
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        品名：
                        {dec.items.length > 0
                          ? dec.items.map((it) => it.name).join('、')
                          : '暂无商品明细'}
                      </span>
                      <span>
                        货值：<strong>{totalAmt.toFixed(2)} {dec.currency}</strong> ({dec.incoterm})
                      </span>
                      <span>
                        件/毛/净：{dec.packages}件 / {dec.grossWeight}kg / {dec.netWeight}kg
                      </span>
                    </div>
                  </div>

                  {/* 审单健康状态 + 快捷按钮 */}
                  <div className="flex items-center gap-4">
                    {summary && (
                      <div className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          {summary.errorCount > 0 ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                              <AlertCircle className="w-3.5 h-3.5" /> {summary.errorCount} 项必改
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                              <CheckCircle2 className="w-3.5 h-3.5" /> 硬规则通过
                            </span>
                          )}
                          {summary.warningCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                              <AlertTriangle className="w-3.5 h-3.5" /> {summary.warningCount} 预警
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 mt-1">
                          合规分 {summary.score} · 更新于{' '}
                          {new Date(dec.updatedAt).toLocaleString('zh-CN', {
                            year: 'numeric',
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const firstItem = dec.items[0]?.name || (dec.direction === 'import' ? '进口单' : '出口单');
                          const partner = dec.overseasConsignor || dec.domesticConsignee || '';
                          const defName = partner ? `${partner.slice(0, 16)} · ${firstItem}` : `${dec.internalNo} 模板`;
                          setSaveTplTarget({ id: dec.id, defaultName: defName });
                        }}
                        title="存为常用客户模板（自动清空提单号与日期）"
                        className="p-2 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg"
                      >
                        <BookmarkPlus className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => void handleDuplicate(dec.id, e)}
                        title="复制此单据快速开新单"
                        className="p-2 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => void handleDelete(dec.id, dec.internalNo, e)}
                        title="删除报关单"
                        className="p-2 text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <span className="p-2 text-blue-600">
                        <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 弹窗 1：从常用客户模板 30 秒建单 */}
      {showTemplatePicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 max-h-[86vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <LayoutTemplate className="w-4.5 h-4.5 text-indigo-600" />
                  常用客户 / 业务模板库（老客户 30 秒复单）
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  套用后自动带入企业、口岸、成交方式与常报品名，提单号/航次/日期保持空白，绝不串单
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplatePicker(false)}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-slate-200 flex flex-wrap items-center gap-3 shrink-0 bg-white">
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-xs">
                {[
                  { id: 'all', label: `全部 (${templates.length})` },
                  { id: 'team', label: `团队共享 (${templates.filter((t) => t.scope === 'team').length})` },
                  { id: 'personal', label: `我的模板 (${templates.filter((t) => t.scope === 'personal').length})` },
                ].map((tabItem) => (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setTplScopeFilter(tabItem.id as typeof tplScopeFilter)}
                    className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                      tplScopeFilter === tabItem.id ? 'bg-blue-600 text-white!' : 'text-slate-700'
                    }`}
                  >
                    {tabItem.label}
                  </button>
                ))}
              </div>
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={tplQuery}
                  onChange={(e) => setTplQuery(e.target.value)}
                  placeholder="搜模板名、客户名或备注..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-3">
              {filteredTemplates.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <div className="text-sm font-semibold text-slate-700">还没有保存的常用模板</div>
                  <p className="text-xs text-slate-600">
                    在报关单行末尾或真单工作台顶部点「存为模板」，即可把老客户成熟单据固定下来下次 30 秒复单。
                  </p>
                </div>
              ) : (
                filteredTemplates.map((tpl) => {
                  const canDelete = tpl.scope === 'team' ? isAdmin : tpl.userId === currentUserId;
                  return (
                    <div
                      key={tpl.id}
                      className="p-4 rounded-xl border border-slate-200 hover:border-blue-300 bg-white flex flex-wrap items-center justify-between gap-4 transition-colors"
                    >
                      <div className="space-y-1 min-w-[240px] flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-semibold ${
                              tpl.direction === 'import'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-teal-100 text-teal-800'
                            }`}
                          >
                            {tpl.direction === 'import' ? '进口' : '出口'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                              tpl.scope === 'team'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {tpl.scope === 'team' ? (
                              <>
                                <Users className="w-3 h-3" /> 团队共享
                              </>
                            ) : (
                              <>
                                <UserIcon className="w-3 h-3" /> 我的模板
                              </>
                            )}
                          </span>
                          <span className="font-bold text-slate-900 text-sm">{tpl.name}</span>
                        </div>
                        <div className="text-xs text-slate-700">
                          {tpl.domesticConsignee || '未指定境内单位'} ⇄ {tpl.overseasConsignor || '未指定境外单位'}
                        </div>
                        <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>成交/币制：{tpl.incoterm} · {tpl.currency}</span>
                          <span>预设商品：{tpl.itemCount} 项</span>
                          <span>已复单：{tpl.usageCount} 次</span>
                          {tpl.note && <span>备注：{tpl.note}</span>}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteTemplate(tpl)}
                            title="删除模板"
                            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={applyingTplId === tpl.id}
                          onClick={() => void handleUseTemplate(tpl)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white! text-xs font-semibold"
                        >
                          {applyingTplId === tpl.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ArrowRight className="w-3.5 h-3.5" />
                          )}
                          一键套用建单
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 弹窗 2：将台账单据存为常用模板 */}
      <SaveTemplateModal
        open={Boolean(saveTplTarget)}
        isAdmin={isAdmin}
        defaultName={saveTplTarget?.defaultName || ''}
        declarationId={saveTplTarget?.id}
        onClose={() => setSaveTplTarget(null)}
        onSaved={(tplName, scope) => {
          onNotify(
            `已保存为${scope === 'team' ? '团队共享' : '个人'}模板「${tplName}」`,
            'success'
          );
          void loadTemplates();
        }}
        onNotify={onNotify}
      />
    </div>
  );
};

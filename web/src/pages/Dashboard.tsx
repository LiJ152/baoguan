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
} from 'lucide-react';
import { DeclarationDirection, DeclarationStatus } from '@shared/types/index.js';
import { api, DeclarationWithSummary } from '../api';

interface DashboardProps {
  hsCount: number;
  onOpenWorkspace: (id: string) => void;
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
  onOpenWorkspace,
  onCreateNew,
  onNotify,
}) => {
  const [list, setList] = useState<DeclarationWithSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [direction, setDirection] = useState<string>('all');
  const [status, setStatus] = useState<string>('all');
  const [q, setQ] = useState('');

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
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onCreateNew('import')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm"
          >
            <Plus className="w-4 h-4" /> 新建进口报关单
          </button>
          <button
            onClick={() => onCreateNew('export')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-lg shadow-sm"
          >
            <Plus className="w-4 h-4" /> 新建出口报关单
          </button>
        </div>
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
    </div>
  );
};

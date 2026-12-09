import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Save,
  FileCode2,
  FileSpreadsheet,
  Printer,
  Sparkles,
  Upload,
  Plus,
  Trash2,
  AlertCircle,
  AlertTriangle,
  Info,
  CheckCircle2,
  SlidersHorizontal,
  BookOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Loader2,
  RefreshCw,
  FileCheck2,
  X,
  BookmarkPlus,
  ClipboardList,
  Wand2,
  MessageCircleQuestion,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  Scale,
  Calculator,
  ClipboardPaste,
  Share2,
  Database,
  Scissors,
  ReceiptText,
} from 'lucide-react';
import {
  AppSettings,
  AuditIssue,
  Declaration,
  DeclarationItem,
  DeclarationStatus,
  HsLibraryEntry,
  INCOTERMS,
  normalizePackageType,
  PACKAGE_TYPES,
  TariffCatalogEntry,
  TRADE_MODES,
  TRANSPORT_MODES,
} from '@shared/types/index.js';
import { runDeclarationAudit } from '@shared/rules/auditEngine.js';
import { calculateDeclarationTaxes } from '@shared/tax/taxCalculator.js';
import { api, ExtractResponse } from '../api';
import { SpecElementModal } from '../components/SpecElementModal';
import { DraftPreviewModal } from '../components/DraftPreviewModal';
import { SaveTemplateModal } from '../components/SaveTemplateModal';
import { CopyGuideModal } from '../components/CopyGuideModal';
import {
  enrichItemsFromTariff2026,
  mergeExtractionIntoDeclaration,
} from '../utils/declarationMerger';
import {
  allocateNetWeight,
  buildRoadHandoverSummary,
  fixPriceRoundingDiff,
  mergeDuplicateItems,
  parseTabularItemsPaste,
  splitDeclarationByCustomsLimit,
} from '@shared/utils/itemTools.js';
import { copyTextReliable } from '../utils/clipboard';

interface WorkspaceProps {
  declarationId: string;
  isAdmin?: boolean;
  uiMode?: 'pro' | 'training';
  settings: AppSettings | null;
  hsLibrary: HsLibraryEntry[];
  autoOpenCopyGuide?: boolean;
  initialMissingToConfirm?: string[];
  onRefreshHsLibrary?: (nextList?: HsLibraryEntry[]) => void;
  onSwitchDeclaration?: (nextId: string) => void;
  onBack: () => void;
  onAskMentor?: (displayQuestion: string, question: string, summary: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function isEvidenceReminderIssue(issue: AuditIssue): boolean {
  if (issue.severity === 'error') return false;
  if (issue.source === 'ai') return true;
  return (
    issue.code.startsWith('RISK_FAMOUS_BRAND') ||
    issue.code.startsWith('RISK_BATTERY_DANGEROUS') ||
    issue.code.startsWith('RISK_MAGNETIC') ||
    issue.code.startsWith('RISK_USED_EQUIPMENT') ||
    issue.code.startsWith('ITEM_REG_COND_') ||
    issue.code.startsWith('ITEM_QUARANTINE_') ||
    issue.code.startsWith('ITEM_REIMPORT_CN_') ||
    issue.code === 'WT_RATIO_HIGH' ||
    issue.code === 'INCOTERM_EXP_CIF_NO_DEDUCT' ||
    issue.code === 'HDR_BLNO_MISSING'
  );
}

function getIssueAckKey(issue: AuditIssue): string {
  return `${issue.code}|${issue.itemNo || 0}|${issue.title.replace(/^\[AI复核\]\s*/i, '').trim()}`;
}

export const Workspace: React.FC<WorkspaceProps> = ({
  declarationId,
  isAdmin = false,
  uiMode = 'pro',
  settings,
  hsLibrary,
  autoOpenCopyGuide = false,
  initialMissingToConfirm,
  onRefreshHsLibrary,
  onSwitchDeclaration,
  onBack,
  onAskMentor,
  onNotify,
}) => {
  const [dec, setDec] = useState<Declaration | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [archivingLib, setArchivingLib] = useState(false);
  const [splittingDecl, setSplittingDecl] = useState(false);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [mobilePane, setMobilePane] = useState<'docs' | 'form' | 'audit'>('form');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // 单据上传与提取状态
  const [docType, setDocType] = useState<'auto' | 'invoice' | 'packing_list' | 'bill_of_lading' | 'contract'>('auto');
  const [extractMode, setExtractMode] = useState<'file' | 'text'>('file');
  const [pastedText, setPastedText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractStageText, setExtractStageText] = useState('');
  const [dragOverLeft, setDragOverLeft] = useState(false);
  const [lastExtract, setLastExtract] = useState<ExtractResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 未保存脏状态与本地草稿防丢
  const savedSnapshotRef = useRef<string>('');
  const [recoverableDraft, setRecoverableDraft] = useState<Declaration | null>(null);
  const draftStorageKey = `tg_workspace_draft_${declarationId}`;

  // AI 深度复核、审单筛选与备证核实确认
  const [aiAuditLoading, setAiAuditLoading] = useState(false);
  const [aiIssues, setAiIssues] = useState<AuditIssue[]>([]);
  const [aiAuditSnapshot, setAiAuditSnapshot] = useState<string>('');
  const [auditFilter, setAuditFilter] = useState<'all' | 'error' | 'warning' | 'info'>('all');
  const ackStorageKey = `tg_ack_issues_${declarationId}`;
  const [ackedIssueKeys, setAckedIssueKeys] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(`tg_ack_issues_${declarationId}`);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [showAckedList, setShowAckedList] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(ackStorageKey);
      setAckedIssueKeys(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setAckedIssueKeys([]);
    }
  }, [ackStorageKey]);

  const toggleAckIssue = (issue: AuditIssue) => {
    const key = getIssueAckKey(issue);
    setAckedIssueKeys((prev) => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        window.localStorage.setItem(ackStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // 税费分摊方式
  const [allocMethod, setAllocMethod] = useState<'value' | 'weight'>('value');
  const [autoIns, setAutoIns] = useState(true);

  // 高亮定位字段
  const [highlightField, setHighlightField] = useState<string | null>(null);

  // 弹窗状态：规范申报要素 & 草单预览 & 照抄底稿 & HS 速选 & 存为常用模板
  const [specModalIndex, setSpecModalIndex] = useState<number | null>(null);
  const [showDraftModal, setShowDraftModal] = useState(false);
  const [showCopyGuideModal, setShowCopyGuideModal] = useState(false);
  const [showSaveTplModal, setShowSaveTplModal] = useState(false);
  const [hsPickerIndex, setHsPickerIndex] = useState<number | null>(null);
  const [hsPickerQuery, setHsPickerQuery] = useState('');
  const [hsPickerTab, setHsPickerTab] = useState<'company' | 'tariff'>('company');
  const [hsPickerTariffList, setHsPickerTariffList] = useState<TariffCatalogEntry[]>([]);
  const [hsPickerTariffTotal, setHsPickerTariffTotal] = useState(0);
  const [hsPickerTariffLoading, setHsPickerTariffLoading] = useState(false);

  useEffect(() => {
    if (hsPickerIndex === null) return;
    const timer = window.setTimeout(() => {
      setHsPickerTariffLoading(true);
      void api
        .searchTariffCatalog({ q: hsPickerQuery.trim(), page: 1, pageSize: 24 })
        .then((res) => {
          setHsPickerTariffList(res.items);
          setHsPickerTariffTotal(res.total);
        })
        .catch(() => {})
        .finally(() => setHsPickerTariffLoading(false));
    }, 160);
    return () => window.clearTimeout(timer);
  }, [hsPickerIndex, hsPickerQuery]);

  useEffect(() => {
    setLoading(true);
    setAiIssues([]);
    setLastExtract(null);
    setRecoverableDraft(null);
    void api
      .getDeclaration(declarationId)
      .then((loaded) => {
        setDec(loaded);
        const snap = JSON.stringify(loaded);
        savedSnapshotRef.current = snap;
        if (autoOpenCopyGuide) {
          setShowCopyGuideModal(true);
        }
        try {
          const cached = window.sessionStorage.getItem(draftStorageKey);
          if (cached && cached !== snap) {
            const parsed = JSON.parse(cached) as Declaration;
            if (parsed && parsed.id === loaded.id) {
              setRecoverableDraft(parsed);
            }
          }
        } catch {
          // ignore
        }
      })
      .catch((err) => onNotify(err instanceof Error ? err.message : '加载报关单失败', 'error'))
      .finally(() => setLoading(false));
  }, [declarationId]);

  const isDirty = useMemo(() => {
    if (!dec || !savedSnapshotRef.current) return false;
    return JSON.stringify(dec) !== savedSnapshotRef.current;
  }, [dec]);

  // 自动将未保存修改防抖暂存到 sessionStorage，防意外刷新丢失
  useEffect(() => {
    if (!dec || !isDirty) return;
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(draftStorageKey, JSON.stringify(dec));
      } catch {
        // ignore quota
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [dec, isDirty, draftStorageKey]);

  // 关闭/刷新标签页前防误触提醒
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const ruleAudit = useMemo(() => {
    if (!dec) return null;
    return runDeclarationAudit(dec, { hsLibrary });
  }, [dec, hsLibrary]);

  const combinedIssues = useMemo(() => {
    if (!ruleAudit) return [];
    const weightMap = { error: 0, warning: 1, info: 2 } as const;
    return [...ruleAudit.issues, ...aiIssues].sort((a, b) => {
      const diff = weightMap[a.severity] - weightMap[b.severity];
      if (diff !== 0) return diff;
      if (a.source !== b.source) return a.source === 'rule' ? -1 : 1;
      return 0;
    });
  }, [ruleAudit, aiIssues]);

  const ackedKeySet = useMemo(() => new Set(ackedIssueKeys), [ackedIssueKeys]);

  const activeIssues = useMemo(
    () =>
      combinedIssues.filter(
        (i) => !(isEvidenceReminderIssue(i) && ackedKeySet.has(getIssueAckKey(i)))
      ),
    [combinedIssues, ackedKeySet]
  );

  const ackedIssues = useMemo(
    () =>
      combinedIssues.filter(
        (i) => isEvidenceReminderIssue(i) && ackedKeySet.has(getIssueAckKey(i))
      ),
    [combinedIssues, ackedKeySet]
  );

  const errorCountTotal = useMemo(
    () => activeIssues.filter((i) => i.severity === 'error').length,
    [activeIssues]
  );
  const warningCountTotal = useMemo(
    () => activeIssues.filter((i) => i.severity === 'warning').length,
    [activeIssues]
  );
  const infoCountTotal = useMemo(
    () => activeIssues.filter((i) => i.severity === 'info').length,
    [activeIssues]
  );

  const visibleIssues = useMemo(() => {
    if (auditFilter === 'all') return activeIssues;
    return activeIssues.filter((i) => i.severity === auditFilter);
  }, [activeIssues, auditFilter]);

  const isAiAuditStale = useMemo(() => {
    if (!dec || aiIssues.length === 0 || !aiAuditSnapshot) return false;
    return JSON.stringify(dec) !== aiAuditSnapshot;
  }, [dec, aiIssues.length, aiAuditSnapshot]);

  const taxResult = useMemo(() => {
    if (!dec) return null;
    return calculateDeclarationTaxes(dec, {
      allocationMethod: allocMethod,
      autoEstimateInsurance: autoIns,
      customRates: settings?.defaultCurrencyRates,
    });
  }, [dec, allocMethod, autoIns, settings]);

  if (loading || !dec || !ruleAudit || !taxResult) {
    return <div className="p-12 text-center text-sm text-slate-600">正在加载制单与审单工作台...</div>;
  }

  const updateHeader = <K extends keyof Declaration>(key: K, value: Declaration[K]) => {
    setDec((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const updateItem = (idx: number, patch: Partial<DeclarationItem>) => {
    setDec((prev) => {
      if (!prev) return prev;
      const nextItems = prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
      return { ...prev, items: nextItems };
    });
  };

  const addItem = () => {
    setDec((prev) => {
      if (!prev) return prev;
      const newItem: DeclarationItem = {
        id: `item-${Date.now()}`,
        itemNo: prev.items.length + 1,
        hsCode: '',
        name: '',
        specModel: '',
        qty: 1,
        unit: '件',
        legalQty1: 1,
        legalUnit1: '千克',
        unitPrice: 0,
        totalPrice: 0,
        currency: prev.currency,
        netWeight: 0,
        originCountry: prev.direction === 'import' ? prev.originOrDestCountry || '' : '中国',
        destinationCountry: prev.direction === 'import' ? '中国' : prev.originOrDestCountry || '',
        dutyMode: '照章征税',
        mfnDutyRate: 0,
        vatRate: 13,
        consumptionTaxMode: 'none',
        consumptionTaxRate: 0,
      };
      return { ...prev, items: [...prev.items, newItem] };
    });
  };

  const removeItem = (idx: number) => {
    setDec((prev) => {
      if (!prev) return prev;
      const next = prev.items.filter((_, i) => i !== idx).map((it, i) => ({ ...it, itemNo: i + 1 }));
      return { ...prev, items: next };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await api.updateDeclaration(dec.id, dec);
      setDec(saved);
      savedSnapshotRef.current = JSON.stringify(saved);
      setRecoverableDraft(null);
      try {
        window.sessionStorage.removeItem(draftStorageKey);
      } catch {
        // ignore
      }
      onNotify('报关单已保存', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleBackSafely = () => {
    if (isDirty) {
      const leave = window.confirm('当前报关单还有尚未保存的修改，确定放弃修改并返回台账吗？（本地已暂存，重新打开仍可恢复）');
      if (!leave) return;
    }
    onBack();
  };

  const handleExportExcel = async () => {
    try {
      await api.downloadExcel(dec);
      onNotify('已生成并下载成套口岸单证包（报关草单 + 商品明细 + 商业发票 + 装箱单 + 核对报告）', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出成套口岸单证包失败', 'error');
    }
  };

  const handleExportXml = async () => {
    try {
      await api.downloadXml(dec);
      onNotify('已导出中国国际贸易单一窗口标准导入 XML 报文，可直接在单一窗口客户端导入', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出单一窗口 XML 失败', 'error');
    }
  };

  const handleExportInvoiceNotice = async () => {
    try {
      await api.downloadInvoiceNotice(dec);
      onNotify('已导出《工厂增值税开票通知单（出口退税核对）》Excel，可直接发给工厂会计', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出工厂开票通知单失败', 'error');
    }
  };

  const handleCopyRoadHandover = async () => {
    const summary = buildRoadHandoverSummary(dec);
    const ok = await copyTextReliable(summary);
    if (ok) {
      onNotify('已复制发给车行/口岸报关行的陆运微信交接摘要，可直接粘进群里', 'success');
    } else {
      onNotify('浏览器未授权剪贴板，请检查权限后重试', 'error');
    }
  };

  const handleArchiveToLibrary = async () => {
    if (archivingLib) return;
    setArchivingLib(true);
    try {
      await api.updateDeclaration(dec.id, dec);
      const res = await api.archiveDeclarationToLibrary(dec.id, dec);
      onRefreshHsLibrary?.(res.hsLibrary);
      onNotify(
        `已归档沉淀进公司品名库：新增 ${res.createdCount} 项、更新 ${res.updatedCount} 项${res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 项无完整编码商品）` : ''}，下次传同类货优先 100% 自动带出！`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '归档收录品名库失败', 'error');
    } finally {
      setArchivingLib(false);
    }
  };

  const handleMergeDuplicateItems = () => {
    const { items: nextItems, mergedCount } = mergeDuplicateItems(dec.items);
    if (mergedCount === 0) {
      onNotify('未发现可合并的同类重复商品项（按 HS编码 + 品名 + 单位 + 币制比对）', 'info');
      return;
    }
    setDec((prev) => (prev ? { ...prev, items: nextItems } : prev));
    onNotify(`已一键合并 ${mergedCount} 行重复商品，现剩 ${nextItems.length} 项并已重算加权单价`, 'success');
  };

  const handleAllocateNetWeight = () => {
    if (!dec.netWeight || dec.netWeight <= 0) {
      onNotify('请先在表头填写「净重(KG)」，再一键按货值分摊到各项商品', 'info');
      return;
    }
    if (dec.items.length === 0) {
      onNotify('当前没有商品明细可分摊', 'info');
      return;
    }
    const nextItems = allocateNetWeight(dec.items, dec.netWeight, 'value');
    setDec((prev) => (prev ? { ...prev, items: nextItems } : prev));
    onNotify(`已按货值比例将总净重 ${dec.netWeight} KG 精准分摊到 ${nextItems.length} 项商品（0 尾差）`, 'success');
  };

  const handleFixRoundingDiff = () => {
    const { items: nextItems, fixedCount } = fixPriceRoundingDiff(dec.items, 'keep_total');
    if (fixedCount === 0) {
      onNotify('所有商品行的「单价 × 数量 = 总价」均已对齐，无需拉平', 'info');
      return;
    }
    setDec((prev) => (prev ? { ...prev, items: nextItems } : prev));
    onNotify(`已以发票总价为准，自动反算高精度单价并拉平 ${fixedCount} 行金额尾差`, 'success');
  };

  const handleBatchSyncCountries = () => {
    if (dec.items.length === 0) return;
    const isExp = dec.direction === 'export';
    const defOrigin = isExp ? '中国' : dec.originOrDestCountry || dec.tradeCountry || '';
    const defDest = isExp ? dec.originOrDestCountry || dec.tradeCountry || '' : '中国';
    const nextItems = dec.items.map((it) => ({
      ...it,
      originCountry: defOrigin || it.originCountry,
      destinationCountry: defDest || it.destinationCountry,
      currency: dec.currency || it.currency,
    }));
    setDec((prev) => (prev ? { ...prev, items: nextItems } : prev));
    onNotify(`已将表头币制（${dec.currency}）与国别批量同步至全部 ${nextItems.length} 项商品`, 'success');
  };

  const handleSplitOver50Items = async () => {
    if (dec.items.length <= 50 || splittingDecl) return;
    const parts = splitDeclarationByCustomsLimit(dec, 50);
    if (parts.length <= 1) return;
    const confirmed = window.confirm(
      `当前单据共 ${dec.items.length} 项，超过单一窗口 50 项上限。\n确定自动拆分为 ${parts.length} 票报关单（本单保留前 50 项为 ${parts[0].internalNo}，其余自动生成 ${parts.length - 1} 票续单保存在台账）吗？`
    );
    if (!confirmed) return;
    setSplittingDecl(true);
    try {
      const [firstPart, ...restParts] = parts;
      const savedFirst = await api.updateDeclaration(dec.id, firstPart);
      setDec(savedFirst);
      let firstExtraId = '';
      for (const extra of restParts) {
        const { id: _ignoreId, createdAt: _c, updatedAt: _u, ...payload } = extra;
        const created = await api.createDeclaration(payload);
        if (!firstExtraId) firstExtraId = created.id;
      }
      onNotify(
        `拆单完成！本单已保留前 50 项（${savedFirst.internalNo}），并已在台账生成 ${restParts.length} 票续单`,
        'success'
      );
      if (firstExtraId && onSwitchDeclaration && window.confirm('拆单已完成并保存，是否现在跳转查看拆分出来的第 2 票续单？')) {
        onSwitchDeclaration(firstExtraId);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '超 50 项拆单失败', 'error');
    } finally {
      setSplittingDecl(false);
    }
  };

  const handleConfirmExcelPaste = async () => {
    if (!pasteText.trim()) {
      onNotify('请先在文本框里粘贴从 Excel 复制的多行商品明细', 'info');
      return;
    }
    const isExp = dec.direction === 'export';
    const rawItems = parseTabularItemsPaste(pasteText, {
      currency: dec.currency || 'USD',
      originCountry: isExp ? '中国' : dec.originOrDestCountry || '',
      destinationCountry: isExp ? dec.originOrDestCountry || '' : '中国',
      startItemNo: dec.items.length + 1,
    });
    if (rawItems.length === 0) {
      onNotify('未能解析出有效商品行，请确认每行至少包含「品名 + 数量 + 单价/总价」且用 Tab 或逗号分隔', 'error');
      return;
    }
    // 优先匹配公司历史私库自动带出 10 位 HS 码与规范要素
    const matchedItems = rawItems.map((it) => {
      const normName = it.name.trim().toLowerCase();
      const hit = hsLibrary.find(
        (h) =>
          (it.hsCode && h.hsCode === it.hsCode) ||
          (normName.length >= 2 && h.name.trim().toLowerCase() === normName)
      );
      if (!hit) return it;
      return {
        ...it,
        hsCode: it.hsCode || hit.hsCode,
        specModel: it.specModel || hit.defaultSpecModel || '',
        legalUnit1: hit.legalUnit1 || it.legalUnit1,
        mfnDutyRate: hit.mfnDutyRate,
        vatRate: hit.vatRate,
        exportRebateRate: hit.exportRebateRate ?? it.exportRebateRate,
        regulatoryConditions: hit.regulatoryConditions || it.regulatoryConditions,
      };
    });
    const nextDec: Declaration = {
      ...dec,
      items: [...dec.items, ...matchedItems].map((it, i) => ({ ...it, itemNo: i + 1 })),
    };
    setDec(nextDec);
    setPasteText('');
    setShowPasteModal(false);
    onNotify(`已从表格成功导入 ${matchedItems.length} 行商品，正在后台补齐 2026 税则参考信息`, 'success');
    void enrichItemsFromTariff2026(nextDec, hsLibrary).then((enriched) => {
      if (enriched !== nextDec) setDec(enriched);
    });
  };

  const handleAiDeepAudit = async () => {
    setAiAuditLoading(true);
    try {
      const res = await api.auditAi(dec);
      setAiIssues(res.issues);
      setAiAuditSnapshot(JSON.stringify(dec));
      if (res.notice) {
        onNotify(res.notice, 'info');
      } else if (res.issues.length === 0) {
        onNotify('AI 深度语义复核完成，未发现额外隐性归类或合规风险', 'success');
      } else {
        onNotify(`AI 深度复核新增 ${res.issues.length} 条语义与查验风险建议`, 'info');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI 复核失败', 'error');
    } finally {
      setAiAuditLoading(false);
    }
  };

  // 为当前单条审单问题构建上下文摘要并拉起 AI 报关老师傅手把手教改
  const handleAskMentorForIssue = (issue: AuditIssue) => {
    if (!onAskMentor) return;
    const cleanTitle = issue.title.replace(/^\[AI复核\]\s*/i, '');
    const cc = dec.crossCheck;
    const ccLines: string[] = [];
    if (cc?.invoice) {
      ccLines.push(
        `商业发票(总价=${cc.invoice.totalAmount || '空'} ${cc.invoice.currency || ''}，毛重=${cc.invoice.grossWeight || '空'}，件数=${cc.invoice.packages || '空'})`
      );
    }
    if (cc?.packingList) {
      ccLines.push(
        `装箱单(毛重=${cc.packingList.grossWeight || '空'}KG，净重=${cc.packingList.netWeight || '空'}KG，件数=${cc.packingList.packages || '空'})`
      );
    }
    if (cc?.billOfLading) {
      ccLines.push(
        `提运单(提单号=${cc.billOfLading.blNo || '空'}，毛重=${cc.billOfLading.grossWeight || '空'}KG，件数=${cc.billOfLading.packages || '空'})`
      );
    }
    const targetItem =
      issue.itemNo && issue.itemNo >= 1 ? dec.items[issue.itemNo - 1] : undefined;
    const summary = [
      `报关单方向：${dec.direction === 'import' ? '进口' : '出口'} | 成交方式：${dec.incoterm} | 币制：${dec.currency}`,
      `包装种类：${dec.packageType || '空'} | 件数：${dec.packages} | 毛重：${dec.grossWeight} KG | 净重：${dec.netWeight} KG`,
      `运费：${dec.freight} | 保费：${dec.insurance}（标记 ${dec.insuranceMark}） | 提运单号：${dec.blNo || '空'}`,
      `备注：${dec.marksAndRemarks || '空'}`,
      ccLines.length > 0 ? `三单核对基准：${ccLines.join('；')}` : '',
      targetItem
        ? `相关商品（第${targetItem.itemNo}项）：HS=${targetItem.hsCode || '空'}，品名=${targetItem.name}，数量=${targetItem.qty}${targetItem.unit}，单价=${targetItem.unitPrice}，总价=${targetItem.totalPrice}，规格=${targetItem.specModel || '空'}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const displayQuestion = `手把手教我怎么改：「${cleanTitle}」`;
    const fullQuestion = `我的报关单审单中心提示了这个问题：\n- 标题：${cleanTitle}（${issue.category}）\n- 详情：${issue.message}\n- 系统原建议：${issue.suggestion}\n\n请结合我上面这张报关单的具体数据，手把手教我怎么处理：1. 要不要改报关单、具体把哪一栏改成什么；2. 要不要先找货代或客户确认；3. 如果需要沟通请给我一句可直接发微信的话术。`;
    onAskMentor(displayQuestion, fullQuestion, summary);
  };

  // 针对 15 类高频审单问题的卡片内「一键操作 / 直达修正」按钮集合
  const getQuickActionsForIssue = (
    issue: AuditIssue
  ): Array<{ label: string; variant?: 'primary' | 'secondary'; apply: () => void }> => {
    const actions: Array<{ label: string; variant?: 'primary' | 'secondary'; apply: () => void }> = [];
    const cc = dec.crossCheck;

    // 1. 毛重与提单/箱单不一致 → 直接按提单或箱单同步
    if (issue.code.startsWith('CC_GW_')) {
      const blGw = cc?.billOfLading?.grossWeight;
      const plGw = cc?.packingList?.grossWeight;
      const invGw = cc?.invoice?.grossWeight;
      if (blGw && blGw > 0 && plGw && plGw > 0 && Math.abs(blGw - plGw) <= 0.1) {
        actions.push({
          label: `按提单/箱单改为 ${blGw} KG`,
          variant: 'primary',
          apply: () => {
            updateHeader('grossWeight', blGw);
            onNotify(`已按提运单与装箱单将毛重改为 ${blGw} KG`, 'success');
          },
        });
      } else {
        if (blGw && blGw > 0 && Math.abs(dec.grossWeight - blGw) > 0.1) {
          actions.push({
            label: `以提运单为准改为 ${blGw} KG`,
            variant: 'primary',
            apply: () => {
              updateHeader('grossWeight', blGw);
              onNotify(`已按提运单将毛重改为 ${blGw} KG`, 'success');
            },
          });
        }
        if (plGw && plGw > 0 && Math.abs(dec.grossWeight - plGw) > 0.1 && (!blGw || Math.abs(plGw - blGw) > 0.1)) {
          actions.push({
            label: `以装箱单为准改为 ${plGw} KG`,
            variant: actions.length === 0 ? 'primary' : 'secondary',
            apply: () => {
              updateHeader('grossWeight', plGw);
              onNotify(`已按装箱单将毛重改为 ${plGw} KG`, 'success');
            },
          });
        }
        if (actions.length === 0 && invGw && invGw > 0) {
          actions.push({
            label: `以发票为准改为 ${invGw} KG`,
            variant: 'primary',
            apply: () => {
              updateHeader('grossWeight', invGw);
              onNotify(`已按商业发票将毛重改为 ${invGw} KG`, 'success');
            },
          });
        }
      }
      return actions;
    }

    // 2. 净重与箱单/提单不一致
    if (issue.code.startsWith('CC_NW_')) {
      const targetNw = cc?.packingList?.netWeight || cc?.billOfLading?.netWeight || cc?.invoice?.netWeight;
      const srcLabel = cc?.packingList?.netWeight ? '装箱单' : cc?.billOfLading?.netWeight ? '提运单' : '商业发票';
      if (targetNw && targetNw > 0) {
        actions.push({
          label: `以${srcLabel}为准改为 ${targetNw} KG`,
          variant: 'primary',
          apply: () => {
            updateHeader('netWeight', targetNw);
            onNotify(`已按${srcLabel}将净重改为 ${targetNw} KG`, 'success');
          },
        });
      }
      return actions;
    }

    // 3. 件数与提单/箱单不一致
    if (issue.code.startsWith('CC_PKG_')) {
      const targetPkg = cc?.billOfLading?.packages || cc?.packingList?.packages || cc?.invoice?.packages;
      const srcLabel = cc?.billOfLading?.packages ? '提运单' : cc?.packingList?.packages ? '装箱单' : '商业发票';
      if (targetPkg && targetPkg > 0) {
        actions.push({
          label: `以${srcLabel}为准改为 ${targetPkg} 件`,
          variant: 'primary',
          apply: () => {
            updateHeader('packages', targetPkg);
            onNotify(`已按${srcLabel}将件数改为 ${targetPkg} 件`, 'success');
          },
        });
      }
      return actions;
    }

    // 4. 提运单号不一致
    if (issue.code.startsWith('CC_BLNO_')) {
      const targetBl = cc?.billOfLading?.blNo || cc?.packingList?.blNo || cc?.invoice?.blNo;
      if (targetBl) {
        actions.push({
          label: '以提运单为准同步提单号',
          variant: 'primary',
          apply: () => {
            updateHeader('blNo', targetBl);
            onNotify(`已同步提运单号为 ${targetBl}`, 'success');
          },
        });
      }
      return actions;
    }

    // 5. 币制不一致
    if (issue.code.startsWith('CC_CURR_')) {
      const targetCurr = cc?.invoice?.currency || cc?.packingList?.currency;
      if (targetCurr) {
        actions.push({
          label: `以发票为准改为 ${targetCurr}`,
          variant: 'primary',
          apply: () => {
            updateHeader('currency', targetCurr);
            onNotify(`已将表头币制改为 ${targetCurr}`, 'success');
          },
        });
      }
      return actions;
    }

    // 6. 非散装毛重等于净重 → 若提单/箱单有更大毛重则直接同步
    if (issue.code === 'WT_GROSS_EQ_NET') {
      const refGw = cc?.billOfLading?.grossWeight || cc?.packingList?.grossWeight;
      if (refGw && refGw > dec.netWeight) {
        actions.push({
          label: `同步提单/箱单毛重 ${refGw} KG`,
          variant: 'primary',
          apply: () => {
            updateHeader('grossWeight', refGw);
            onNotify(`已将毛重更新为 ${refGw} KG（大于净重 ${dec.netWeight} KG）`, 'success');
          },
        });
      }
      return actions;
    }

    // 7. 毛重小于净重 → 一键互换毛净重
    if (issue.code === 'WT_GROSS_LT_NET' && dec.grossWeight > 0 && dec.netWeight > 0) {
      actions.push({
        label: `互换毛净重（毛 ${dec.netWeight} / 净 ${dec.grossWeight}）`,
        variant: 'primary',
        apply: () => {
          setDec((prev) =>
            prev ? { ...prev, grossWeight: prev.netWeight, netWeight: prev.grossWeight } : prev
          );
          onNotify('已互换毛重与净重', 'success');
        },
      });
      return actions;
    }

    // 8. 天然木箱缺 IPPC → 提供二选一：补写 IPPC 或改选免熏蒸胶合板箱
    if (issue.code === 'HDR_WOOD_NO_IPPC') {
      actions.push(
        {
          label: '补写 IPPC 声明',
          variant: 'primary',
          apply: () => {
            const base = dec.marksAndRemarks?.trim();
            const nextMarks = base ? `${base}；已加施IPPC标识` : '已加施IPPC标识';
            updateHeader('marksAndRemarks', nextMarks);
            onNotify('已在备注栏补充「已加施IPPC标识」', 'success');
          },
        },
        {
          label: '改选免熏蒸胶合板箱',
          variant: 'secondary',
          apply: () => {
            updateHeader('packageType', '胶合板/再生木箱');
            onNotify('已将包装种类改为「胶合板/再生木箱」', 'success');
          },
        }
      );
      return actions;
    }

    // 9. 散装件数非 1
    if (issue.code === 'HDR_BULK_PACKAGES_WARN') {
      actions.push({
        label: '将件数改为 1',
        variant: 'primary',
        apply: () => {
          updateHeader('packages', 1);
          onNotify('已按散装规范将件数改为 1', 'success');
        },
      });
      return actions;
    }

    // 10. FOB / CFR 缺保费
    if (issue.code === 'INCOTERM_IMP_FOB_NO_INS' || issue.code === 'INCOTERM_IMP_CFR_NO_INS') {
      actions.push({
        label: '按 0.3% 费率填保费',
        variant: 'primary',
        apply: () => {
          setDec((prev) => (prev ? { ...prev, insuranceMark: '1', insurance: 0.3 } : prev));
          onNotify('已按海关惯例将保费设为「率(%) 0.3」', 'success');
        },
      });
      return actions;
    }

    // 11. 进口 CIF / 出口 FOB 多填了运保费
    if (issue.code === 'INCOTERM_IMP_CIF_EXTRA_FEE' || issue.code === 'INCOTERM_EXP_FOB_EXTRA_FEE') {
      actions.push({
        label: '一键清零表头运保费',
        variant: 'primary',
        apply: () => {
          setDec((prev) => (prev ? { ...prev, freight: 0, insurance: 0 } : prev));
          onNotify('已清零表头运费与保费', 'success');
        },
      });
      return actions;
    }

    // 12. 进口 CFR 多填了运费
    if (issue.code === 'INCOTERM_IMP_CFR_HAS_FREIGHT') {
      actions.push({
        label: '清零表头运费',
        variant: 'primary',
        apply: () => {
          updateHeader('freight', 0);
          onNotify('已清零 CFR 表头重复运费', 'success');
        },
      });
      return actions;
    }

    // 13. 明细净重之和 != 表头净重
    if (issue.code === 'WT_ITEMS_NET_MISMATCH') {
      const sumNet =
        Math.round(dec.items.reduce((s, it) => s + (Number(it.netWeight) || 0), 0) * 100) / 100;
      if (sumNet > 0) {
        actions.push({
          label: `同步表头净重为 ${sumNet} KG`,
          variant: 'primary',
          apply: () => {
            updateHeader('netWeight', sumNet);
            onNotify(`已将表头净重同步为明细合计 ${sumNet} KG`, 'success');
          },
        });
      }
      return actions;
    }

    // 14. 单价 × 数量 ≠ 总价
    if (issue.code.startsWith('ITEM_AMT_MISMATCH_')) {
      const idx = Number(issue.code.replace('ITEM_AMT_MISMATCH_', ''));
      const target = dec.items[idx];
      if (target && target.qty > 0 && target.unitPrice > 0) {
        const expected = Math.round((target.qty * target.unitPrice + Number.EPSILON) * 100) / 100;
        actions.push({
          label: `修正总价为 ${expected}`,
          variant: 'primary',
          apply: () => {
            updateItem(idx, { totalPrice: expected });
            onNotify(`已将第 ${idx + 1} 项总价修正为 ${expected}`, 'success');
          },
        });
      }
      return actions;
    }

    // 15. 缺 HS 编码 / 格式不对 → 直接打开 HS 速选弹窗
    if (issue.code.startsWith('ITEM_HS_MISSING_') || issue.code.startsWith('ITEM_HS_FORMAT_')) {
      const idx = Number(issue.code.replace(/^ITEM_HS_(MISSING|FORMAT)_/, ''));
      const target = dec.items[idx];
      if (target) {
        actions.push({
          label: '去选 10 位 HS 编码',
          variant: 'primary',
          apply: () => {
            setHsPickerQuery(target.name || '');
            setHsPickerIndex(idx);
          },
        });
      }
      return actions;
    }

    // 16. 规范申报要素问题（含 AI 提示的要素不全）→ 直接打开要素结构化拼装助手
    if (
      issue.code.startsWith('ITEM_SPEC_') ||
      (issue.source === 'ai' && issue.fieldPath?.endsWith('.specModel'))
    ) {
      const match = issue.fieldPath?.match(/^item\.(\d+)\.specModel$/);
      const idx = match ? Number(match[1]) : issue.itemNo ? issue.itemNo - 1 : -1;
      if (idx >= 0 && dec.items[idx]) {
        actions.push({
          label: '打开要素拼装助手',
          variant: 'primary',
          apply: () => setSpecModalIndex(idx),
        });
      }
      return actions;
    }

    return actions;
  };

  const persistDeclarationSilently = async (nextDec: Declaration) => {
    try {
      const saved = await api.updateDeclaration(nextDec.id, nextDec);
      savedSnapshotRef.current = JSON.stringify(saved);
      try {
        window.sessionStorage.removeItem(draftStorageKey);
      } catch {
        // ignore
      }
      setRecoverableDraft(null);
      setDec((cur) => (cur && cur.id === saved.id ? saved : cur));
    } catch {
      // 静默保存失败时仍保留前端未保存状态提示，不打断用户操作
    }
  };

  const handleFilesUpload = async (fileList: File[]) => {
    if (fileList.length === 0) return;
    if (fileList.length > 6) {
      onNotify('单次打包上传最多支持 6 份单据文件，请精选主要发票/箱单/提单', 'info');
      return;
    }
    setExtracting(true);
    const hasImageOrPdf = fileList.some((f) => /\.(png|jpe?g|webp|bmp|pdf)$/i.test(f.name));
    setExtractStageText(`第 1 步/共 3 步：正在上传 ${fileList.length} 份单据...`);
    const t1 = window.setTimeout(() => {
      setExtractStageText(
        hasImageOrPdf
          ? '第 2 步/共 3 步：本地 OCR 正在识别图片/扫描 PDF 表格文字...'
          : '第 2 步/共 3 步：正在解析单据文本内容...'
      );
    }, 2000);
    const t2 = window.setTimeout(() => {
      setExtractStageText('第 3 步/共 3 步：DeepSeek 正在合并填表与交叉核对，约需 5~10 秒，请勿刷新...');
    }, 6500);

    try {
      const res =
        fileList.length === 1 && docType !== 'auto'
          ? await api.extractDocument(fileList[0], dec.direction, docType)
          : await api.extractDocumentBundle(fileList, dec.direction);
      setLastExtract(res);
      const addedAtts =
        res.attachments && res.attachments.length > 0
          ? res.attachments
          : res.attachment
            ? [res.attachment]
            : [];
      if (addedAtts.length > 0) {
        setDec((prev) =>
          prev
            ? {
                ...prev,
                attachments: [...addedAtts, ...(prev.attachments || [])],
              }
            : prev
        );
      }
      if (res.extraction.notice) {
        onNotify(res.extraction.notice, 'info');
      } else {
        onNotify(
          res.extraction.rawSummary ||
            (fileList.length > 1
              ? `已完成 ${fileList.length} 份单据「三单合一」提取，请点下方回填`
              : '单据智能提取完成，请点下方回填'),
          'success'
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '单据上传解析失败', 'error');
    } finally {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setExtracting(false);
      setExtractStageText('');
    }
  };

  const handleTextExtract = async () => {
    const clean = pastedText.trim();
    if (clean.length < 15) {
      onNotify('请先粘贴完整的商业发票、装箱单或提单文字（至少 15 字）', 'info');
      return;
    }
    setExtracting(true);
    setExtractStageText('DeepSeek 正在解析粘贴的单据文字...');
    try {
      const resolvedType = docType === 'auto' ? 'invoice' : docType;
      const res = await api.extractDocumentText(clean, dec.direction, resolvedType);
      setLastExtract(res);
      if (res.extraction.notice) {
        onNotify(res.extraction.notice, 'info');
      } else {
        onNotify(res.extraction.rawSummary || '文字单据提取完成，请核对后点击一键回填', 'success');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '文字解析失败', 'error');
    } finally {
      setExtracting(false);
      setExtractStageText('');
    }
  };

  const applyExtraction = (mode: 'all' | 'crosscheck_only', openCopyGuide = false) => {
    if (!lastExtract || !dec) return;
    const merged = mergeExtractionIntoDeclaration(dec, lastExtract, {
      mode,
      settings,
      hsLibrary,
    });
    setDec(merged);
    if (mode === 'all') {
      setMobilePane('form');
    }
    if (openCopyGuide) {
      setShowCopyGuideModal(true);
    }
    onNotify(
      mode === 'all'
        ? '已回填报关单并自动保存至台账（可直接对照单一窗口照抄底稿）'
        : '已同步至三单一致性核对表并自动保存',
      'success'
    );

    void (async () => {
      const finalDec =
        mode === 'all' ? await enrichItemsFromTariff2026(merged, hsLibrary) : merged;
      if (finalDec !== merged) {
        setDec(finalDec);
      }
      await persistDeclarationSilently(finalDec);
    })();
  };

  const locateField = (fieldPath?: string) => {
    if (!fieldPath) return;
    setMobilePane('form');
    setHighlightField(fieldPath);
    window.setTimeout(() => {
      const el = document.querySelector(`[data-field="${fieldPath}"]`) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus?.();
      }
    }, 50);
    window.setTimeout(() => {
      setHighlightField((curr) => (curr === fieldPath ? null : curr));
    }, 2800);
  };

  const applyHsToRow = (idx: number, entry: HsLibraryEntry) => {
    updateItem(idx, {
      hsCode: entry.hsCode,
      name: entry.name,
      enName: entry.enName || dec.items[idx]?.enName,
      legalUnit1: entry.legalUnit1,
      legalUnit2: entry.legalUnit2,
      mfnDutyRate: entry.mfnDutyRate,
      vatRate: entry.vatRate,
      consumptionTaxRate: entry.consumptionTaxRate,
      consumptionTaxMode: entry.consumptionTaxRate > 0 ? 'ad_valorem' : 'none',
      regulatoryConditions: entry.regulatoryConditions,
      quarantineCategories: entry.quarantineCategories,
    });
    void api.markHsUsed(entry.id);
    setHsPickerIndex(null);
    setHsPickerQuery('');
    onNotify(`已套用 ${entry.hsCode}（${entry.name}）的税率与监管条件`, 'success');
  };

  const applyTariffToRow = (idx: number, entry: TariffCatalogEntry) => {
    updateItem(idx, {
      hsCode: entry.baseHsCode10,
      name: entry.name,
      legalUnit1: entry.legalUnit1 || '千克',
      mfnDutyRate: entry.mfnDutyRate,
      vatRate: entry.vatRate,
      consumptionTaxRate: entry.consumptionTaxRate,
      consumptionTaxMode: entry.consumptionTaxRate > 0 ? 'ad_valorem' : 'none',
    });
    setHsPickerIndex(null);
    setHsPickerQuery('');
    onNotify(
      `已从 2026 税则库套用 ${entry.baseHsCode10}（${entry.name}），请核实 10 位扩展码及监管条件`,
      'info'
    );
  };

  const fieldCls = (path: string, base = '') =>
    `${base} ${highlightField === path ? 'field-highlight ring-2 ring-red-400' : ''}`;

  const matchedSpecTemplate =
    specModalIndex !== null
      ? hsLibrary.find((h) => h.hsCode === dec.items[specModalIndex]?.hsCode)?.declarationElements
      : undefined;

  const filteredHsPicker = hsLibrary.filter((h) => {
    if (!hsPickerQuery.trim()) return true;
    const kw = hsPickerQuery.trim().toLowerCase();
    return `${h.hsCode} ${h.name} ${h.enName || ''} ${h.keywords}`.toLowerCase().includes(kw);
  });

  const domesticProfiles = settings?.companyProfiles.filter((c) => c.role === 'domestic') || [];
  const overseasProfiles = settings?.companyProfiles.filter((c) => c.role === 'overseas') || [];

  return (
    <div className="flex flex-col h-[calc(100vh-52px)] md:h-screen">
      {/* 顶部工作台操作条 */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-4 py-2 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 min-w-0">
          <button
            onClick={handleBackSafely}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1.5 rounded-lg hover:bg-slate-100"
          >
            <ArrowLeft className="w-4 h-4" /> 返回台账
          </button>
          <span className="h-4 w-px bg-slate-200 hidden lg:inline-block" />
          <button
            onClick={() => setShowLeftPanel((v) => !v)}
            className="hidden lg:inline-flex items-center gap-1 text-xs text-slate-600 hover:bg-slate-100 px-2 py-1.5 rounded-lg"
            title="折叠/展开原始单据与三单核对栏"
          >
            {showLeftPanel ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            单据与三单核对
          </button>

          {/* 进/出口切换 */}
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-100 text-xs">
            <button
              onClick={() => updateHeader('direction', 'import')}
              className={`px-2.5 py-1 rounded-md font-medium ${
                dec.direction === 'import' ? 'bg-blue-600 text-white! shadow-xs' : 'text-slate-600'
              }`}
            >
              进口单
            </button>
            <button
              onClick={() => updateHeader('direction', 'export')}
              className={`px-2.5 py-1 rounded-md font-medium ${
                dec.direction === 'export' ? 'bg-teal-600 text-white! shadow-xs' : 'text-slate-600'
              }`}
            >
              出口单
            </button>
          </div>

          <input
            value={dec.internalNo}
            onChange={(e) => updateHeader('internalNo', e.target.value)}
            className="font-mono font-bold text-sm text-slate-900 border border-transparent hover:border-slate-300 focus:border-blue-500 rounded px-2 py-1 w-36 sm:w-40 focus:outline-none"
          />

          <select
            value={dec.status}
            onChange={(e) => updateHeader('status', e.target.value as DeclarationStatus)}
            className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-slate-50 font-medium"
          >
            <option value="draft">草稿制单</option>
            <option value="auditing">审单核对中</option>
            <option value="ready">可申报</option>
            <option value="submitted">已发单一窗口</option>
            <option value="cleared">已放行归档</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => void handleAiDeepAudit()}
            disabled={aiAuditLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg"
          >
            {aiAuditLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            AI 深度复核
          </button>
          <button
            type="button"
            onClick={() => setShowCopyGuideModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white! bg-[#0f294a] hover:bg-slate-800 rounded-lg shadow-xs"
            title="按单一窗口录入顺序排列，逐栏一键复制，标清已填/默认/待补"
          >
            <ClipboardList className="w-3.5 h-3.5" /> 单一窗口照抄底稿
          </button>

          {/* 精简低频操作收纳进「导出 / 更多」下拉菜单 */}
          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => setMoreMenuOpen((v) => !v)}
              aria-expanded={moreMenuOpen}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg"
            >
              导出 / 更多
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            </button>
            {moreMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-40">
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleExportXml();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#0f294a] hover:bg-blue-50 flex items-center gap-2"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-blue-700 shrink-0" /> 导出单一窗口标准 XML（直接导入）
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleExportExcel();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-emerald-800 hover:bg-emerald-50 flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> 导出成套口岸单证包（发票+箱单+草单）
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleExportInvoiceNotice();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-teal-800 hover:bg-teal-50 flex items-center gap-2"
                >
                  <ReceiptText className="w-3.5 h-3.5 text-teal-600 shrink-0" /> 导出工厂开票通知单（出口退税核对）
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleCopyRoadHandover();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2"
                >
                  <Share2 className="w-3.5 h-3.5 text-blue-600 shrink-0" /> 复制发车行/报关行微信交接摘要
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setShowDraftModal(true);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-600 shrink-0" /> 预览 / 打印标准草单
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  disabled={archivingLib}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleArchiveToLibrary();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-indigo-800 hover:bg-indigo-50 flex items-center gap-2 disabled:opacity-60"
                >
                  <Database className="w-3.5 h-3.5 text-indigo-600 shrink-0" /> 归档并沉淀进公司品名库（下次秒出）
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setShowSaveTplModal(true);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-indigo-600 shrink-0" /> 存为常用客户模板
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white! rounded-lg shadow-xs transition-colors ${
              isDirty ? 'bg-amber-600 hover:bg-amber-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? '保存中...' : isDirty ? '保存改动*' : '已保存'}
          </button>
        </div>
      </div>

      {/* 极简「4 步办单自动导航条」：仅在新人培训模式下显示，熟手实战模式隐藏省出垂直空间 */}
      {uiMode === 'training' && (() => {
        const step1Done =
          dec.items.length > 0 &&
          Boolean(
            dec.domesticConsignee?.trim() || dec.overseasConsignor?.trim() || dec.blNo?.trim()
          );
        const step2Done = step1Done && errorCountTotal === 0;
        const firstIncompleteItemIdx = dec.items.findIndex(
          (it) =>
            !/^\d{10}$/.test((it.hsCode || '').replace(/\s+/g, '')) || !it.specModel?.trim()
        );
        const step3Done = step1Done && firstIncompleteItemIdx === -1;
        const currentStep = !step1Done ? 1 : !step2Done ? 2 : !step3Done ? 3 : 4;

        const steps = [
          {
            no: 1,
            label: step1Done ? '1. 单据已录入' : '1. 传单据自动填',
            done: step1Done,
            active: currentStep === 1,
            onClick: () => {
              setShowLeftPanel(true);
              setMobilePane('docs');
              if (!step1Done) {
                fileInputRef.current?.click();
              } else {
                onNotify('左侧可继续补传箱单/提单，或直接进入第 2 步清红灯', 'info');
              }
            },
          },
          {
            no: 2,
            label:
              errorCountTotal > 0
                ? `2. 清零红灯（剩 ${errorCountTotal} 项）`
                : '2. 红灯已清零',
            done: step2Done,
            active: currentStep === 2,
            onClick: () => {
              setMobilePane('audit');
              if (errorCountTotal > 0) {
                setAuditFilter('error');
                if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                  const firstErr = activeIssues.find((i) => i.severity === 'error');
                  if (firstErr?.fieldPath) locateField(firstErr.fieldPath);
                }
                onNotify(`已为你筛选出 ${errorCountTotal} 项红灯，可直接点卡片内一键修复或「教我怎么改」`, 'info');
              } else {
                setAuditFilter('all');
                onNotify('所有阻断红灯均已清零！', 'success');
              }
            },
          },
          {
            no: 3,
            label: step3Done ? '3. 税号与要素齐备' : '3. 核对税号与要素',
            done: step3Done,
            active: currentStep === 3,
            onClick: () => {
              if (dec.items.length === 0) {
                addItem();
                onNotify('已为你新增 1 行商品，请填写 10 位 HS 编码和规格型号', 'info');
              } else if (firstIncompleteItemIdx >= 0) {
                const target = dec.items[firstIncompleteItemIdx];
                const missHs = !/^\d{10}$/.test((target.hsCode || '').replace(/\s+/g, ''));
                locateField(`item.${firstIncompleteItemIdx}.${missHs ? 'hsCode' : 'specModel'}`);
                onNotify(
                  missHs
                    ? `第 ${firstIncompleteItemIdx + 1} 项缺少 10 位 HS 编码，可点该行「从 HS 库速选」`
                    : `第 ${firstIncompleteItemIdx + 1} 项缺少规范申报要素，可点该行「要素结构化拼装」`,
                  'info'
                );
              } else {
                locateField('items');
                onNotify('全部商品 10 位编码与申报要素已齐备，可直接打开照抄底稿', 'success');
              }
            },
          },
          {
            no: 4,
            label: '4. 打开照抄底稿录单',
            done: false,
            active: currentStep === 4,
            onClick: () => setShowCopyGuideModal(true),
          },
        ];

        return (
          <div
            data-workflow-stepper="true"
            className="bg-slate-50/90 border-b border-slate-200 px-4 py-1.5 flex items-center justify-between gap-2 overflow-x-auto shrink-0"
          >
            <div className="flex items-center gap-1.5 min-w-max">
              <span className="text-xs font-bold text-slate-600 mr-1 hidden xl:inline">
                办单向导：
              </span>
              {steps.map((st, idx) => (
                <React.Fragment key={st.no}>
                  <button
                    type="button"
                    onClick={st.onClick}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      st.active
                        ? st.no === 4
                          ? 'bg-[#0f294a] text-white! shadow-xs'
                          : 'bg-blue-600 text-white! shadow-xs'
                        : st.done
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {st.done && !st.active && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    <span>{st.label}</span>
                  </button>
                  {idx < steps.length - 1 && (
                    <span className="text-slate-400 text-xs select-none">→</span>
                  )}
                </React.Fragment>
              ))}
            </div>
            <div className="text-xs text-slate-600 hidden lg:block shrink-0">
              {currentStep === 4
                ? '全部就绪，点击「4. 打开照抄底稿录单」直接照抄进单一窗口'
                : currentStep === 2
                  ? '点右侧卡片「一键修复」或「教我怎么改」快速消红灯'
                  : '顺着蓝色高亮步骤点完即可轻松出单'}
            </div>
          </div>
        );
      })()}

      {recoverableDraft && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 shrink-0">
          <span>检测到本报关单上次有未保存的本地暂存草稿，是否一键恢复？</span>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setDec(recoverableDraft);
                setRecoverableDraft(null);
                onNotify('已恢复上次未保存草稿，核对后请点「保存改动」', 'info');
              }}
              className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white! font-semibold"
            >
              一键恢复草稿
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoverableDraft(null);
                try {
                  window.sessionStorage.removeItem(draftStorageKey);
                } catch {
                  // ignore
                }
              }}
              className="px-2.5 py-1 rounded-md border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 font-medium"
            >
              忽略并清除
            </button>
          </div>
        </div>
      )}

      {/* 手机/窄屏专属 3 页签切换条（桌面 lg 以上仍保持完整三栏并排） */}
      <div
        data-mobile-workspace-tabs="true"
        className="lg:hidden bg-white border-b border-slate-200 px-3 py-1.5 grid grid-cols-3 gap-1.5 shrink-0"
      >
        <button
          type="button"
          onClick={() => setMobilePane('docs')}
          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors ${
            mobilePane === 'docs'
              ? 'bg-[#0f294a] text-white! shadow-xs'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          ① 拍照传单
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('form')}
          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors ${
            mobilePane === 'form'
              ? 'bg-[#0f294a] text-white! shadow-xs'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          ② 报关表单
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('audit')}
          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1 ${
            mobilePane === 'audit'
              ? 'bg-[#0f294a] text-white! shadow-xs'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          <span>③ 审单</span>
          {errorCountTotal > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full bg-red-500 text-white text-xs font-mono leading-tight">
              {errorCountTotal}
            </span>
          ) : warningCountTotal > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-xs font-mono leading-tight">
              {warningCountTotal}
            </span>
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
        </button>
      </div>

      {/* 三栏主体区域（桌面三栏并排，手机单栏切换无挤压） */}
      <div className="flex-1 flex overflow-hidden">
        {/* 左栏：原始单据 AI 提取 + 三单交叉核对表 */}
        <aside
          className={`${mobilePane === 'docs' ? 'flex' : 'hidden'} ${
            showLeftPanel ? 'lg:flex' : 'lg:hidden'
          } w-full lg:w-72 shrink-0 bg-white lg:border-r border-slate-200 flex-col overflow-y-auto p-3.5 pb-20 lg:pb-3.5 space-y-4`}
        >
            {/* 上传 / 粘贴文字 AI 提取 */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 whitespace-nowrap">
                  <Upload className="w-4 h-4 text-blue-600 shrink-0" /> 原始单据 AI 提取
                </div>
                <div className="inline-flex shrink-0 rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setExtractMode('file')}
                    className={`px-2 py-0.5 rounded-md font-semibold whitespace-nowrap transition-colors ${
                      extractMode === 'file' ? 'bg-blue-600 text-white!' : 'text-slate-700'
                    }`}
                  >
                    传文件
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtractMode('text')}
                    className={`px-2 py-0.5 rounded-md font-semibold whitespace-nowrap transition-colors ${
                      extractMode === 'text' ? 'bg-blue-600 text-white!' : 'text-slate-700'
                    }`}
                  >
                    粘文字
                  </button>
                </div>
              </div>

              {extractMode === 'text' && (
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as typeof docType)}
                  className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                >
                  <option value="auto">自动判断单据类型（推荐）</option>
                  <option value="invoice">商业发票 (Invoice)</option>
                  <option value="packing_list">装箱单 (Packing List)</option>
                  <option value="bill_of_lading">公路运单/六联单/CMR 或 海空提运单</option>
                  <option value="contract">外贸合同 (Contract)</option>
                </select>
              )}

              {extractMode === 'file' ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverLeft(true);
                  }}
                  onDragLeave={() => setDragOverLeft(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverLeft(false);
                    const dropped = Array.from(e.dataTransfer.files || []);
                    if (dropped.length > 0) void handleFilesUpload(dropped);
                  }}
                  className={`rounded-xl border border-dashed p-2.5 space-y-2 transition-colors ${
                    dragOverLeft ? 'border-blue-500 bg-blue-50/70' : 'border-slate-300 bg-slate-50/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={extracting}
                    className="w-full px-3 py-2 text-xs font-semibold text-white! bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg inline-flex items-center justify-center gap-1.5"
                  >
                    {extracting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {extracting ? '正在识图并提取单据...' : '拖入或选单据（可多选三单合一）'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.bmp,.xlsx,.csv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length > 0) void handleFilesUpload(files);
                      e.target.value = '';
                    }}
                  />
                  {extracting && extractStageText ? (
                    <div className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-2 leading-relaxed font-medium">
                      {extractStageText}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {settings?.visionConfigured
                        ? '自动识别单据角色：支持拖入或多选发票+箱单+提单（照片/扫描PDF/Excel）一次合并。'
                        : settings?.localOcrAvailable
                          ? '已启用免费本地 OCR + DeepSeek：自动分辨发票/箱单/提单，直接多选拍照图、扫描 PDF 或 Excel 即可三单合一。'
                          : '自动识别单据类型：支持多选 Excel / 可复制文字 PDF，或切「粘文字」粘贴内容。'}
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea
                    rows={5}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="直接粘贴邮件、微信或 PDF 里复制出来的英文发票/箱单/提单文字..."
                    className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono leading-relaxed"
                  />
                  <button
                    type="button"
                    onClick={() => void handleTextExtract()}
                    disabled={extracting || pastedText.trim().length < 15}
                    className="w-full px-3 py-2 text-xs font-semibold text-white! bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg inline-flex items-center justify-center gap-1.5"
                  >
                    {extracting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {extracting ? 'AI 正在提取...' : 'AI 一键提取文字单据'}
                  </button>
                </div>
              )}

              {lastExtract && (
                <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200 space-y-2 text-xs">
                  <div className="font-semibold text-blue-900 flex items-center justify-between gap-1">
                    <span>提取结果已就绪</span>
                    <div className="flex items-center gap-1">
                      {lastExtract.extraction.ocrUsed && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                          本地OCR
                        </span>
                      )}
                      <span className="text-xs px-1.5 py-0.5 rounded bg-white text-blue-700 border border-blue-200">
                        {lastExtract.extraction.mode === 'live_ai' ? 'AI 实测识别' : '演示模式'}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{lastExtract.extraction.rawSummary}</p>
                  {lastExtract.fileSummaries && lastExtract.fileSummaries.length > 1 && (
                    <div className="space-y-1 bg-white/80 rounded p-2 border border-blue-100">
                      <div className="text-xs font-semibold text-slate-700">
                        已合并 {lastExtract.fileSummaries.length} 份配套单据：
                      </div>
                      {lastExtract.fileSummaries.map((fs, i) => (
                        <div key={i} className="text-xs text-slate-600 truncate">
                          • {fs.fileName} {fs.ocrUsed ? '(OCR识图)' : ''}
                        </div>
                      ))}
                    </div>
                  )}
                  {lastExtract.extraction.missingToConfirm && lastExtract.extraction.missingToConfirm.length > 0 && (
                    <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
                      单据未写明（需确认）：{lastExtract.extraction.missingToConfirm.slice(0, 6).join('、')}
                    </div>
                  )}
                  {lastExtract.attachment?.mimeType.startsWith('image/') && (
                    <img
                      src={lastExtract.attachment.url}
                      alt={lastExtract.attachment.fileName}
                      className="w-full max-h-36 object-contain rounded border border-slate-200 bg-white"
                    />
                  )}
                  <div className="flex gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => applyExtraction('all')}
                      className="flex-1 py-1.5 text-xs font-semibold text-white! bg-blue-600 hover:bg-blue-700 rounded-md"
                    >
                      一键回填报关单
                    </button>
                    <button
                      type="button"
                      onClick={() => applyExtraction('crosscheck_only')}
                      className="py-1.5 px-2 text-xs font-medium text-blue-700 bg-white hover:bg-blue-100 border border-blue-200 rounded-md"
                    >
                      仅填核对表
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyExtraction('all', true)}
                    className="w-full py-1.5 text-xs font-semibold text-white! bg-[#0f294a] hover:bg-slate-800 rounded-md inline-flex items-center justify-center gap-1"
                  >
                    <ClipboardList className="w-3.5 h-3.5" /> 回填保存并打开照抄底稿
                  </button>
                </div>
              )}

              {dec.attachments.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-slate-600">已归档附件 ({dec.attachments.length})</div>
                  {dec.attachments.map((att) => (
                    <a
                      key={att.id}
                      href={att.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-xs text-blue-700 hover:underline truncate bg-slate-50 px-2 py-1 rounded border border-slate-100"
                    >
                      📎 {att.fileName}
                    </a>
                  ))}
                </div>
              )}
            </div>

            <hr className="border-slate-200" />

            {/* 三单一致性交叉核对区 */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <FileCheck2 className="w-4 h-4 text-emerald-600" /> 三单交叉核对基准值
              </div>
              <p className="text-xs text-slate-600">
                填入发票/箱单/提单原件上的关键数，右侧审单中心会自动与报关单比对标红差异
              </p>

              {/* 发票 */}
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="font-semibold text-slate-700">1. 商业发票 (Invoice)</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="text-xs text-slate-600">发票总额</label>
                    <input
                      type="number"
                      value={dec.crossCheck?.invoice?.totalAmount ?? ''}
                      onChange={(e) =>
                        updateHeader('crossCheck', {
                          ...dec.crossCheck,
                          invoice: {
                            ...dec.crossCheck?.invoice,
                            totalAmount: e.target.value ? Number(e.target.value) : undefined,
                          },
                        })
                      }
                      className="w-full border border-slate-300 rounded px-2 py-1 font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-600">发票币制</label>
                    <input
                      value={dec.crossCheck?.invoice?.currency ?? ''}
                      placeholder="如 USD/EUR"
                      onChange={(e) =>
                        updateHeader('crossCheck', {
                          ...dec.crossCheck,
                          invoice: { ...dec.crossCheck?.invoice, currency: e.target.value.toUpperCase() },
                        })
                      }
                      className="w-full border border-slate-300 rounded px-2 py-1 font-mono bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* 装箱单 */}
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="font-semibold text-slate-700">2. 装箱单 (Packing List)</div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className="text-xs text-slate-600">件数</label>
                    <input
                      type="number"
                      value={dec.crossCheck?.packingList?.packages ?? ''}
                      onChange={(e) =>
                        updateHeader('crossCheck', {
                          ...dec.crossCheck,
                          packingList: {
                            ...dec.crossCheck?.packingList,
                            packages: e.target.value ? Number(e.target.value) : undefined,
                          },
                        })
                      }
                      className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-600">毛重 KG</label>
                    <input
                      type="number"
                      value={dec.crossCheck?.packingList?.grossWeight ?? ''}
                      onChange={(e) =>
                        updateHeader('crossCheck', {
                          ...dec.crossCheck,
                          packingList: {
                            ...dec.crossCheck?.packingList,
                            grossWeight: e.target.value ? Number(e.target.value) : undefined,
                          },
                        })
                      }
                      className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-600">净重 KG</label>
                    <input
                      type="number"
                      value={dec.crossCheck?.packingList?.netWeight ?? ''}
                      onChange={(e) =>
                        updateHeader('crossCheck', {
                          ...dec.crossCheck,
                          packingList: {
                            ...dec.crossCheck?.packingList,
                            netWeight: e.target.value ? Number(e.target.value) : undefined,
                          },
                        })
                      }
                      className="w-full border border-slate-300 rounded px-1.5 py-1 font-mono bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* 运单 / 公路舱单 */}
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="font-semibold text-slate-700">
                  {dec.transportMode.includes('公路')
                    ? '3. 公路运单 / 载货清单 (六联单 / CMR)'
                    : dec.transportMode.includes('铁路')
                      ? '3. 铁路运单 (SMGS)'
                      : dec.transportMode.includes('航空')
                        ? '3. 航空运单 (AWB)'
                        : '3. 提运单 (B/L)'}
                </div>
                <div>
                  <label className="text-xs text-slate-600">
                    {dec.transportMode.includes('公路') ? '公路舱单 / 运单号' : '提运单号'}
                  </label>
                  <input
                    value={dec.crossCheck?.billOfLading?.blNo ?? ''}
                    onChange={(e) =>
                      updateHeader('crossCheck', {
                        ...dec.crossCheck,
                        billOfLading: { ...dec.crossCheck?.billOfLading, blNo: e.target.value },
                      })
                    }
                    className="w-full border border-slate-300 rounded px-2 py-1 font-mono bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="text-xs text-slate-600">
                      {dec.transportMode.includes('公路') ? '舱单件数' : '提单件数'}
                    </label>
                    <input
                      type="number"
                      value={dec.crossCheck?.billOfLading?.packages ?? ''}
                      onChange={(e) =>
                        updateHeader('crossCheck', {
                          ...dec.crossCheck,
                          billOfLading: {
                            ...dec.crossCheck?.billOfLading,
                            packages: e.target.value ? Number(e.target.value) : undefined,
                          },
                        })
                      }
                      className="w-full border border-slate-300 rounded px-2 py-1 font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-600">
                      {dec.transportMode.includes('公路') ? '舱单毛重 KG' : '提单毛重 KG'}
                    </label>
                    <input
                      type="number"
                      value={dec.crossCheck?.billOfLading?.grossWeight ?? ''}
                      onChange={(e) =>
                        updateHeader('crossCheck', {
                          ...dec.crossCheck,
                          billOfLading: {
                            ...dec.crossCheck?.billOfLading,
                            grossWeight: e.target.value ? Number(e.target.value) : undefined,
                          },
                        })
                      }
                      className="w-full border border-slate-300 rounded px-2 py-1 font-mono bg-white"
                    />
                  </div>
                </div>
              </div>
            </div>
          </aside>

        {/* 中栏：报关单表头 + 商品明细 + 实时税费速览 */}
        <main
          className={`${
            mobilePane === 'form' ? 'block' : 'hidden'
          } lg:block flex-1 min-w-0 overflow-y-auto p-3 sm:p-4 pb-20 lg:pb-4 space-y-4 bg-slate-50`}
        >
          {/* 一、报关单表头区 */}
          <section className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h2 className="text-sm font-bold text-slate-900">
                一、报关单表头信息（{dec.direction === 'import' ? '进口' : '出口'}）
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {domesticProfiles.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const found = domesticProfiles.find((c) => c.id === e.target.value);
                      if (found) {
                        setDec((prev) =>
                          prev
                            ? {
                                ...prev,
                                domesticConsignee: found.name,
                                domesticCreditCode: found.creditCode,
                                consumptionUnit: found.name,
                              }
                            : prev
                        );
                      }
                    }}
                    className="border border-slate-200 rounded-md px-2 py-1 bg-slate-50 text-slate-600"
                  >
                    <option value="">快捷带入境内企业...</option>
                    {domesticProfiles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                {overseasProfiles.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const found = overseasProfiles.find((c) => c.id === e.target.value);
                      if (found) updateHeader('overseasConsignor', found.name);
                    }}
                    className="border border-slate-200 rounded-md px-2 py-1 bg-slate-50 text-slate-600"
                  >
                    <option value="">快捷带入境外企业...</option>
                    {overseasProfiles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-3.5 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-slate-600 mb-1">境内收发货人 *</label>
                <input
                  data-field="header.domesticConsignee"
                  value={dec.domesticConsignee}
                  onChange={(e) => updateHeader('domesticConsignee', e.target.value)}
                  className={fieldCls(
                    'header.domesticConsignee',
                    'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm'
                  )}
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">18 位统一社会信用代码</label>
                <input
                  data-field="header.domesticCreditCode"
                  value={dec.domesticCreditCode}
                  onChange={(e) => updateHeader('domesticCreditCode', e.target.value)}
                  className={fieldCls(
                    'header.domesticCreditCode',
                    'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-xs'
                  )}
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">监管方式（贸易方式）</label>
                <select
                  value={dec.tradeMode}
                  onChange={(e) => updateHeader('tradeMode', e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                >
                  {TRADE_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-600 mb-1">境外收发货人 *</label>
                <input
                  data-field="header.overseasConsignor"
                  value={dec.overseasConsignor}
                  onChange={(e) => updateHeader('overseasConsignor', e.target.value)}
                  className={fieldCls(
                    'header.overseasConsignor',
                    'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm'
                  )}
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  {dec.transportMode === '公路运输'
                    ? '公路舱单 / 载货清单号 / CMR'
                    : dec.transportMode === '铁路运输'
                      ? '铁路运单号（班列运单）*'
                      : '提运单号 (B/L / AWB) *'}
                </label>
                <input
                  data-field="header.blNo"
                  value={dec.blNo}
                  placeholder={
                    dec.transportMode === '公路运输'
                      ? '如六联单号 / 公路舱单号 / CMR'
                      : undefined
                  }
                  onChange={(e) => updateHeader('blNo', e.target.value)}
                  className={fieldCls(
                    'header.blNo',
                    'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono font-semibold'
                  )}
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">合同协议号</label>
                <input
                  value={dec.contractNo}
                  onChange={(e) => updateHeader('contractNo', e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-600 mb-1">运输方式</label>
                <select
                  value={dec.transportMode}
                  onChange={(e) => updateHeader('transportMode', e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                >
                  {TRANSPORT_MODES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  {dec.transportMode === '公路运输'
                    ? '车牌号 / 跨境车次'
                    : dec.transportMode === '铁路运输'
                      ? '列车车次 / 班列号'
                      : '运输工具名称及航次'}
                </label>
                <input
                  value={dec.vesselName}
                  placeholder={
                    dec.transportMode === '公路运输'
                      ? '如粤Z港牌或跨境汽运车牌号'
                      : undefined
                  }
                  onChange={(e) => updateHeader('vesselName', e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  {dec.direction === 'import' ? '启运国（地区）*' : '运抵国（地区）*'}
                </label>
                <input
                  data-field="header.originOrDestCountry"
                  value={dec.originOrDestCountry}
                  onChange={(e) => updateHeader('originOrDestCountry', e.target.value)}
                  className={fieldCls(
                    'header.originOrDestCountry',
                    'w-full border border-slate-300 rounded-lg px-2.5 py-1.5'
                  )}
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  {dec.direction === 'import' ? '装货港/经停港' : '指运港'}
                </label>
                <input
                  value={dec.portOfLoadingOrDest}
                  onChange={(e) => updateHeader('portOfLoadingOrDest', e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
              </div>

              {/* 成交、币制、件数、包装、毛净重 */}
              <div>
                <label className="block text-slate-600 mb-1">成交方式 *</label>
                <select
                  value={dec.incoterm}
                  onChange={(e) => updateHeader('incoterm', e.target.value as Declaration['incoterm'])}
                  className="w-full border border-slate-300 rounded-lg px-2 py-1.5 bg-white font-semibold"
                >
                  {INCOTERMS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">币制 & 计征汇率</label>
                <div className="flex gap-1.5 min-w-0">
                  <select
                    data-field="header.currency"
                    value={dec.currency}
                    onChange={(e) => {
                      const curr = e.target.value;
                      const rate = settings?.defaultCurrencyRates[curr];
                      setDec((prev) =>
                        prev
                          ? {
                              ...prev,
                              currency: curr,
                              exchangeRate: rate || prev.exchangeRate,
                              freightCurrency: curr,
                              insuranceCurrency: curr,
                            }
                          : prev
                      );
                    }}
                    className={fieldCls(
                      'header.currency',
                      'w-[66px] shrink-0 border border-slate-300 rounded-lg px-1 py-1.5 bg-white font-mono font-semibold'
                    )}
                  >
                    {['USD', 'EUR', 'JPY', 'HKD', 'GBP', 'AUD', 'CNY'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.001"
                    value={dec.exchangeRate}
                    onChange={(e) => updateHeader('exchangeRate', Number(e.target.value))}
                    className="min-w-0 flex-1 border border-slate-300 rounded-lg px-2 py-1.5 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">件数 * / 包装种类 *</label>
                <div className="flex gap-1.5 min-w-0">
                  <input
                    data-field="header.packages"
                    type="number"
                    value={dec.packages}
                    onChange={(e) => updateHeader('packages', Number(e.target.value))}
                    className={fieldCls(
                      'header.packages',
                      'w-16 shrink-0 border border-slate-300 rounded-lg px-2 py-1.5 font-mono font-semibold'
                    )}
                  />
                  <select
                    data-field="header.packageType"
                    value={dec.packageType}
                    onChange={(e) => updateHeader('packageType', e.target.value)}
                    className={fieldCls(
                      'header.packageType',
                      'min-w-0 flex-1 border border-slate-300 rounded-lg px-1.5 py-1.5 bg-white'
                    )}
                  >
                    {dec.packageType && !PACKAGE_TYPES.includes(dec.packageType) && (
                      <option value={dec.packageType}>{dec.packageType}</option>
                    )}
                    {PACKAGE_TYPES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="flex items-center justify-between gap-1 text-slate-600 mb-1 whitespace-nowrap">
                  <span>毛重 / 净重 (KG) *</span>
                  <button
                    type="button"
                    onClick={() => {
                      const sumNet = Number(
                        dec.items.reduce((s, it) => s + (Number(it.netWeight) || 0), 0).toFixed(2)
                      );
                      updateHeader('netWeight', sumNet);
                      onNotify(`已将表头净重同步为明细净重之和：${sumNet} KG`, 'info');
                    }}
                    className="text-xs text-blue-600 hover:underline inline-flex items-center gap-0.5 shrink-0"
                  >
                    <RefreshCw className="w-2.5 h-2.5" /> 同步净重
                  </button>
                </label>
                <div className="flex gap-1.5 min-w-0">
                  <input
                    data-field="header.grossWeight"
                    type="number"
                    step="0.01"
                    placeholder="毛重"
                    value={dec.grossWeight}
                    onChange={(e) => updateHeader('grossWeight', Number(e.target.value))}
                    className={fieldCls(
                      'header.grossWeight',
                      'min-w-0 w-1/2 border border-slate-300 rounded-lg px-2 py-1.5 font-mono font-semibold'
                    )}
                  />
                  <input
                    data-field="header.netWeight"
                    type="number"
                    step="0.01"
                    placeholder="净重"
                    value={dec.netWeight}
                    onChange={(e) => updateHeader('netWeight', Number(e.target.value))}
                    className={fieldCls(
                      'header.netWeight',
                      'min-w-0 w-1/2 border border-slate-300 rounded-lg px-2 py-1.5 font-mono font-semibold'
                    )}
                  />
                </div>
              </div>

              {/* 运费 / 保费 / 杂费 / 备注 */}
              <div>
                <label className="block text-slate-600 mb-1">运费（{dec.freightCurrency}）</label>
                <div className="flex gap-1 min-w-0">
                  <select
                    value={dec.freightMark}
                    onChange={(e) => updateHeader('freightMark', e.target.value as Declaration['freightMark'])}
                    className="w-[62px] shrink-0 border border-slate-300 rounded-lg px-1 py-1.5 bg-white text-xs"
                  >
                    <option value="3">总价</option>
                    <option value="1">率%</option>
                    <option value="2">单价</option>
                  </select>
                  <input
                    data-field="header.freight"
                    type="number"
                    step="0.01"
                    value={dec.freight}
                    onChange={(e) => updateHeader('freight', Number(e.target.value))}
                    className={fieldCls(
                      'header.freight',
                      'min-w-0 flex-1 border border-slate-300 rounded-lg px-2 py-1.5 font-mono'
                    )}
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">保费（{dec.insuranceMark === '1' ? '%' : dec.insuranceCurrency}）</label>
                <div className="flex gap-1 min-w-0">
                  <select
                    value={dec.insuranceMark}
                    onChange={(e) => updateHeader('insuranceMark', e.target.value as Declaration['insuranceMark'])}
                    className="w-[62px] shrink-0 border border-slate-300 rounded-lg px-1 py-1.5 bg-white text-xs"
                  >
                    <option value="1">率%</option>
                    <option value="3">总价</option>
                    <option value="2">单价</option>
                  </select>
                  <input
                    data-field="header.insurance"
                    type="number"
                    step="0.01"
                    value={dec.insurance}
                    onChange={(e) => updateHeader('insurance', Number(e.target.value))}
                    className={fieldCls(
                      'header.insurance',
                      'min-w-0 flex-1 border border-slate-300 rounded-lg px-2 py-1.5 font-mono'
                    )}
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">集装箱号</label>
                <input
                  data-field="header.containerNo"
                  value={dec.containerNo}
                  onChange={(e) => updateHeader('containerNo', e.target.value)}
                  className={fieldCls(
                    'header.containerNo',
                    'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono'
                  )}
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">进/出境关别</label>
                <input
                  data-field="header.entryPort"
                  value={dec.entryPort}
                  onChange={(e) => updateHeader('entryPort', e.target.value)}
                  className={fieldCls(
                    'header.entryPort',
                    'w-full border border-slate-300 rounded-lg px-2.5 py-1.5'
                  )}
                />
              </div>

              <div className="sm:col-span-2 2xl:col-span-4">
                <label className="block text-slate-600 mb-1">标记唛码及备注（木包装 IPPC、危包证号、减免说明等）</label>
                <input
                  data-field="header.marksAndRemarks"
                  value={dec.marksAndRemarks}
                  onChange={(e) => updateHeader('marksAndRemarks', e.target.value)}
                  className={fieldCls(
                    'header.marksAndRemarks',
                    'w-full border border-slate-300 rounded-lg px-2.5 py-1.5'
                  )}
                />
              </div>
            </div>
          </section>

          {/* 二、商品明细列表区 */}
          <section data-field="items" className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  二、商品明细与规范申报（共 {dec.items.length} 项）
                </h2>
                {dec.items.length > 50 && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700 border border-red-200">
                    超单一窗口 50 项上限
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowPasteModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200"
                  title="从 Excel / WPS 直接复制多行商品明细批量粘贴导入"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-blue-600" /> Excel 多行粘贴
                </button>
                <button
                  type="button"
                  onClick={addItem}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200"
                >
                  <Plus className="w-3.5 h-3.5" /> 新增商品项
                </button>
              </div>
            </div>

            {/* 熟手批量洗单与一键凑平工具条 */}
            {dec.items.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2 text-xs">
                <span className="text-slate-600 font-semibold mr-1">快捷洗单：</span>
                <button
                  type="button"
                  onClick={handleMergeDuplicateItems}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 font-medium"
                  title="按 HS编码 + 品名 + 单位合并重复项并重算加权单价"
                >
                  <Layers className="w-3 h-3" /> 合并同类项
                </button>
                <button
                  type="button"
                  onClick={handleAllocateNetWeight}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 font-medium"
                  title="将表头总净重按货值比例精准分摊到各项（0 尾差）"
                >
                  <Scale className="w-3 h-3" /> 按货值分摊净重
                </button>
                <button
                  type="button"
                  onClick={handleFixRoundingDiff}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 font-medium"
                  title="以发票总价为准反算高精度单价，一键消除 0.01 尾差"
                >
                  <Calculator className="w-3 h-3" /> 一键平金额尾差
                </button>
                <button
                  type="button"
                  onClick={handleBatchSyncCountries}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 font-medium"
                  title="将表头币制与起运/运抵国批量同步到全部商品行"
                >
                  <RefreshCw className="w-3 h-3" /> 同步币制国别
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyRoadHandover()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium"
                  title="一键复制发给车行或口岸报关行的陆运微信交接消息"
                >
                  <Share2 className="w-3 h-3" /> 复制车行交接
                </button>
                <button
                  type="button"
                  disabled={archivingLib}
                  onClick={() => void handleArchiveToLibrary()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-semibold disabled:opacity-60"
                  title="将本单已核准的 10 位编码、规范要素和单价归档沉淀进公司库"
                >
                  <Database className="w-3 h-3" /> {archivingLib ? '收录中...' : '收录进公司库'}
                </button>
                {dec.items.length > 50 && (
                  <button
                    type="button"
                    disabled={splittingDecl}
                    onClick={() => void handleSplitOver50Items()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white! font-semibold shadow-xs disabled:opacity-60"
                  >
                    <Scissors className="w-3 h-3" /> {splittingDecl ? '拆单中...' : '超50项一键拆单'}
                  </button>
                )}
              </div>
            )}

            {dec.items.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-600 border border-dashed border-slate-200 rounded-lg">
                暂无商品明细，可在左侧上传商业发票自动提取，或点击右上角「新增商品项」手工录入
              </div>
            ) : (
              <div className="space-y-3">
                {dec.items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-white font-mono font-bold">
                          第 {item.itemNo} 项
                        </span>
                        {item.regulatoryConditions && (
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                            监管条件: {item.regulatoryConditions}
                          </span>
                        )}
                        {item.quarantineCategories && (
                          <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-medium">
                            检疫: {item.quarantineCategories}
                          </span>
                        )}
                        {typeof item.aiConfidence === 'number' && item.aiConfidence < 0.88 && (
                          <span className="px-2 py-0.5 rounded bg-yellow-100 text-yellow-800">
                            AI 置信度 {Math.round(item.aiConfidence * 100)}% · 建议重点复核
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setHsPickerIndex(idx);
                            setHsPickerQuery(item.name || item.hsCode || '');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md"
                        >
                          <BookOpen className="w-3 h-3" /> 从 HS 库速选
                        </button>
                        <button
                          type="button"
                          onClick={() => setSpecModalIndex(idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md"
                        >
                          <SlidersHorizontal className="w-3 h-3" /> 要素结构化拼装
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          className="p-1 text-slate-600 hover:text-red-500 rounded"
                          title="删除此商品行"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
                      <div>
                        <label className="block text-xs text-slate-600 mb-0.5">10 位 HS 编码 *</label>
                        <input
                          data-field={`item.${idx}.hsCode`}
                          value={item.hsCode}
                          onChange={(e) => updateItem(idx, { hsCode: e.target.value })}
                          placeholder="10位纯数字"
                          className={fieldCls(
                            `item.${idx}.hsCode`,
                            'w-full border border-slate-300 rounded-md px-2 py-1.5 font-mono font-bold bg-white'
                          )}
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-xs text-slate-600 mb-0.5">规范中文品名 *</label>
                        <input
                          value={item.name}
                          onChange={(e) => updateItem(idx, { name: e.target.value })}
                          className="w-full border border-slate-300 rounded-md px-2 py-1.5 bg-white font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-0.5">成交数量 & 单位</label>
                        <div className="flex gap-1">
                          <input
                            type="number"
                            value={item.qty}
                            onChange={(e) => {
                              const qty = Number(e.target.value);
                              updateItem(idx, {
                                qty,
                                totalPrice: Number((qty * item.unitPrice).toFixed(2)),
                              });
                            }}
                            className="w-3/5 border border-slate-300 rounded-md px-2 py-1.5 font-mono bg-white"
                          />
                          <input
                            value={item.unit}
                            onChange={(e) => updateItem(idx, { unit: e.target.value })}
                            className="w-2/5 border border-slate-300 rounded-md px-1.5 py-1.5 bg-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-0.5">单价 ({dec.currency})</label>
                        <input
                          type="number"
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) => {
                            const unitPrice = Number(e.target.value);
                            updateItem(idx, {
                              unitPrice,
                              totalPrice: Number((item.qty * unitPrice).toFixed(2)),
                            });
                          }}
                          className="w-full border border-slate-300 rounded-md px-2 py-1.5 font-mono bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-0.5">总价 ({dec.currency})</label>
                        <input
                          data-field={`item.${idx}.totalPrice`}
                          type="number"
                          step="0.01"
                          value={item.totalPrice}
                          onChange={(e) => updateItem(idx, { totalPrice: Number(e.target.value) })}
                          className={fieldCls(
                            `item.${idx}.totalPrice`,
                            'w-full border border-slate-300 rounded-md px-2 py-1.5 font-mono font-bold bg-white'
                          )}
                        />
                      </div>

                      {/* 第二行：法定单位、净重、原产国、税率 */}
                      <div>
                        <label className="block text-xs text-slate-600 mb-0.5">法定第一数量/单位</label>
                        <div className="flex gap-1">
                          <input
                            data-field={`item.${idx}.legalQty1`}
                            type="number"
                            value={item.legalQty1}
                            onChange={(e) => updateItem(idx, { legalQty1: Number(e.target.value) })}
                            className={fieldCls(
                              `item.${idx}.legalQty1`,
                              'w-3/5 border border-slate-300 rounded-md px-2 py-1.5 font-mono bg-white'
                            )}
                          />
                          <input
                            value={item.legalUnit1}
                            onChange={(e) => updateItem(idx, { legalUnit1: e.target.value })}
                            className="w-2/5 border border-slate-300 rounded-md px-1.5 py-1.5 bg-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-0.5">净重 (KG)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={item.netWeight}
                          onChange={(e) => updateItem(idx, { netWeight: Number(e.target.value) })}
                          className="w-full border border-slate-300 rounded-md px-2 py-1.5 font-mono bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-0.5">原产国(地区) *</label>
                        <input
                          data-field={`item.${idx}.originCountry`}
                          value={item.originCountry}
                          onChange={(e) => updateItem(idx, { originCountry: e.target.value })}
                          className={fieldCls(
                            `item.${idx}.originCountry`,
                            'w-full border border-slate-300 rounded-md px-2 py-1.5 bg-white'
                          )}
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-0.5">最终目的国</label>
                        <input
                          value={item.destinationCountry}
                          onChange={(e) => updateItem(idx, { destinationCountry: e.target.value })}
                          className="w-full border border-slate-300 rounded-md px-2 py-1.5 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-0.5">关税% / 增值税%</label>
                        <div className="flex gap-1">
                          <input
                            type="number"
                            step="0.1"
                            value={item.mfnDutyRate}
                            onChange={(e) => updateItem(idx, { mfnDutyRate: Number(e.target.value) })}
                            className="w-1/2 border border-slate-300 rounded-md px-1.5 py-1.5 font-mono bg-white"
                          />
                          <input
                            type="number"
                            step="0.1"
                            value={item.vatRate}
                            onChange={(e) => updateItem(idx, { vatRate: Number(e.target.value) })}
                            className="w-1/2 border border-slate-300 rounded-md px-1.5 py-1.5 font-mono bg-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-0.5">消费税% / 监管</label>
                        <div className="flex gap-1">
                          <input
                            type="number"
                            step="0.1"
                            value={item.consumptionTaxRate || 0}
                            onChange={(e) => {
                              const rate = Number(e.target.value);
                              updateItem(idx, {
                                consumptionTaxRate: rate,
                                consumptionTaxMode: rate > 0 ? 'ad_valorem' : 'none',
                              });
                            }}
                            className="w-1/2 border border-slate-300 rounded-md px-1.5 py-1.5 font-mono bg-white"
                          />
                          <input
                            value={item.regulatoryConditions || ''}
                            placeholder="A/O"
                            onChange={(e) => updateItem(idx, { regulatoryConditions: e.target.value.toUpperCase() })}
                            className="w-1/2 border border-slate-300 rounded-md px-1.5 py-1.5 bg-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 规范申报要素整行 */}
                    <div>
                      <label className="flex items-center justify-between text-xs text-slate-600 mb-0.5">
                        <span>规格型号（规范申报要素，半角竖线「|」分隔）*</span>
                        <span className="font-mono text-xs">
                          {new TextEncoder().encode(item.specModel || '').length} / 255 字节
                        </span>
                      </label>
                      <input
                        data-field={`item.${idx}.specModel`}
                        value={item.specModel}
                        onChange={(e) => updateItem(idx, { specModel: e.target.value })}
                        placeholder="点击右上角「要素结构化拼装」按海关规范自动生成..."
                        className={fieldCls(
                          `item.${idx}.specModel`,
                          'w-full border border-slate-300 rounded-md px-2.5 py-1.5 font-mono text-xs bg-white'
                        )}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 三、实时完税价格与税费汇总条 */}
          <section className="bg-slate-900 text-white rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-blue-300">
                三、实时{dec.direction === 'import' ? '进口完税价格与应缴税费' : '出口离岸货值参考'}测算
              </div>
              <div className="flex items-center gap-3 text-slate-300">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <span>运保分摊：</span>
                  <select
                    value={allocMethod}
                    onChange={(e) => setAllocMethod(e.target.value as 'value' | 'weight')}
                    className="bg-slate-800 border border-slate-700 rounded px-1.5 py-0.5 text-white"
                  >
                    <option value="value">按货值占比</option>
                    <option value="weight">按净重占比</option>
                  </select>
                </label>
                {dec.direction === 'import' && (
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoIns}
                      onChange={(e) => setAutoIns(e.target.checked)}
                    />
                    未填保费按 0.3% 估算
                  </label>
                )}
              </div>
            </div>

            {dec.direction === 'import' ? (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="bg-slate-800/80 rounded-lg p-2.5">
                  <div className="text-slate-200">总货值 ({dec.currency})</div>
                  <div className="font-mono font-bold text-sm mt-0.5">
                    {taxResult.totalGoodsValueForeign.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="bg-slate-800/80 rounded-lg p-2.5">
                  <div className="text-slate-200">海关完税总价 (CNY)</div>
                  <div className="font-mono font-bold text-sm mt-0.5">
                    ¥ {taxResult.totalDutiableValueCny.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="bg-slate-800/80 rounded-lg p-2.5">
                  <div className="text-slate-200">关税 / 消费税</div>
                  <div className="font-mono font-bold text-sm text-amber-300 mt-0.5">
                    ¥ {taxResult.totalDuty.toFixed(2)} / ¥ {taxResult.totalConsumptionTax.toFixed(2)}
                  </div>
                </div>
                <div className="bg-slate-800/80 rounded-lg p-2.5">
                  <div className="text-slate-200">进口增值税</div>
                  <div className="font-mono font-bold text-sm text-sky-300 mt-0.5">
                    ¥ {taxResult.totalVat.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="bg-emerald-950/80 border border-emerald-700/60 rounded-lg p-2.5">
                  <div className="text-emerald-300">预计税费合计 ({taxResult.comprehensiveTaxRate}%)</div>
                  <div className="font-mono font-bold text-base text-emerald-400 mt-0.5">
                    ¥ {taxResult.totalTax.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
            ) : (() => {
              const fxRate = Number(dec.exchangeRate || 7.2);
              const itemsWithRebate = dec.items.filter(
                (it) => typeof it.exportRebateRate === 'number'
              );
              const estExportRebateCny = dec.items.reduce((sum, it) => {
                const r = typeof it.exportRebateRate === 'number' ? it.exportRebateRate : 0;
                return sum + (Number(it.totalPrice || 0) * fxRate * r) / 100;
              }, 0);
              return (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-slate-800/80 rounded-lg p-2.5">
                    <div className="text-slate-200">出口成交总货值 ({dec.currency})</div>
                    <div className="font-mono font-bold text-sm mt-0.5">
                      {taxResult.totalGoodsValueForeign.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="bg-slate-800/80 rounded-lg p-2.5">
                    <div className="text-slate-200">折合人民币离岸参考 (CNY)</div>
                    <div className="font-mono font-bold text-sm text-amber-300 mt-0.5">
                      ¥ {taxResult.totalDutiableValueCny.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="bg-emerald-950/80 border border-emerald-700/60 rounded-lg p-2.5">
                    <div className="text-emerald-300">
                      预计出口退税参考 ({itemsWithRebate.length}/{dec.items.length} 项已配退税率)
                    </div>
                    <div className="font-mono font-bold text-base text-emerald-400 mt-0.5">
                      {itemsWithRebate.length > 0
                        ? `¥ ${estExportRebateCny.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`
                        : '补齐 10 位 HS 码自动算'}
                    </div>
                  </div>
                  <div className="bg-slate-800/80 rounded-lg p-2.5">
                    <div className="text-sky-300 font-semibold">退税开票核对提醒</div>
                    <div className="text-xs text-slate-200 mt-0.5 leading-snug">
                      报关单品名、法定单位与数量须与工厂增值税专票一致，留存公路舱单/运单与收汇水单备查
                    </div>
                  </div>
                </div>
              );
            })()}
          </section>
        </main>

        {/* 右栏：实时智能审单中心 */}
        <aside
          className={`${
            mobilePane === 'audit' ? 'flex' : 'hidden'
          } lg:flex w-full lg:w-80 shrink-0 bg-white lg:border-l border-slate-200 flex-col overflow-hidden`}
        >
          <div className="p-4 border-b border-slate-200 space-y-3 bg-slate-50/70">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">智能审单中心</h3>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                  errorCountTotal === 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-red-100 text-red-700'
                }`}
              >
                合规分 {ruleAudit.score}
              </span>
            </div>

            {/* 健康分进度条 */}
            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  ruleAudit.score >= 85
                    ? 'bg-emerald-500'
                    : ruleAudit.score >= 60
                      ? 'bg-amber-500'
                      : 'bg-red-500'
                }`}
                style={{ width: `${ruleAudit.score}%` }}
              />
            </div>

            {/* 可点击的红/黄/蓝三色筛选按钮 */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <button
                type="button"
                onClick={() => setAuditFilter((f) => (f === 'error' ? 'all' : 'error'))}
                aria-pressed={auditFilter === 'error'}
                title={auditFilter === 'error' ? '再次点击显示全部审单提示' : '点击只看红灯必改项'}
                className={`rounded-lg py-1.5 border transition-all cursor-pointer ${
                  auditFilter === 'error'
                    ? 'bg-red-600 border-red-700 text-white! ring-2 ring-red-200 shadow-xs'
                    : 'bg-red-50 border-red-200/80 hover:bg-red-100/80 hover:border-red-300'
                }`}
              >
                <div className={`font-bold text-sm ${auditFilter === 'error' ? 'text-white' : 'text-red-600'}`}>
                  {errorCountTotal}
                </div>
                <div className={`text-xs font-medium ${auditFilter === 'error' ? 'text-red-50' : 'text-red-700'}`}>
                  红灯必改
                </div>
              </button>

              <button
                type="button"
                onClick={() => setAuditFilter((f) => (f === 'warning' ? 'all' : 'warning'))}
                aria-pressed={auditFilter === 'warning'}
                title={auditFilter === 'warning' ? '再次点击显示全部审单提示' : '点击只看黄灯预警项'}
                className={`rounded-lg py-1.5 border transition-all cursor-pointer ${
                  auditFilter === 'warning'
                    ? 'bg-amber-500 border-amber-600 text-white! ring-2 ring-amber-200 shadow-xs'
                    : 'bg-amber-50 border-amber-200/80 hover:bg-amber-100/80 hover:border-amber-300'
                }`}
              >
                <div className={`font-bold text-sm ${auditFilter === 'warning' ? 'text-white' : 'text-amber-700'}`}>
                  {warningCountTotal}
                </div>
                <div className={`text-xs font-medium ${auditFilter === 'warning' ? 'text-amber-50' : 'text-amber-800'}`}>
                  黄灯预警
                </div>
              </button>

              <button
                type="button"
                onClick={() => setAuditFilter((f) => (f === 'info' ? 'all' : 'info'))}
                aria-pressed={auditFilter === 'info'}
                title={auditFilter === 'info' ? '再次点击显示全部审单提示' : '点击只看蓝灯建议项'}
                className={`rounded-lg py-1.5 border transition-all cursor-pointer ${
                  auditFilter === 'info'
                    ? 'bg-sky-600 border-sky-700 text-white! ring-2 ring-sky-200 shadow-xs'
                    : 'bg-sky-50 border-sky-200/80 hover:bg-sky-100/80 hover:border-sky-300'
                }`}
              >
                <div className={`font-bold text-sm ${auditFilter === 'info' ? 'text-white' : 'text-sky-700'}`}>
                  {infoCountTotal}
                </div>
                <div className={`text-xs font-medium ${auditFilter === 'info' ? 'text-sky-50' : 'text-sky-800'}`}>
                  蓝灯建议
                </div>
              </button>
            </div>

            {auditFilter !== 'all' ? (
              <div className="flex items-center justify-between text-xs bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                <span className="text-slate-700 font-medium">
                  已筛选：
                  {auditFilter === 'error'
                    ? '仅红灯必改'
                    : auditFilter === 'warning'
                      ? '仅黄灯预警'
                      : '仅蓝灯建议'}
                  （{visibleIssues.length}/{activeIssues.length}）
                </span>
                <button
                  type="button"
                  onClick={() => setAuditFilter('all')}
                  className="text-blue-700 hover:underline font-semibold"
                >
                  显示全部
                </button>
              </div>
            ) : activeIssues.length > 0 ? (
              <div className="text-xs text-slate-600 text-center">
                点击色块按级别筛选 · 点「教我怎么改」由老师傅带改
              </div>
            ) : null}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 pb-20 space-y-2.5">
            {isAiAuditStale && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 px-3 py-2 text-xs text-indigo-950 flex items-center justify-between gap-2">
                <span>单据已修改，旧 AI 建议可能已过期</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={aiAuditLoading}
                    onClick={() => void handleAiDeepAudit()}
                    className="font-bold text-indigo-700 hover:underline"
                  >
                    重新复核
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAiIssues([]);
                      setAiAuditSnapshot('');
                    }}
                    className="text-slate-600 hover:text-slate-900"
                  >
                    清空
                  </button>
                </div>
              </div>
            )}

            {activeIssues.length === 0 ? (
              <div className="p-6 text-center space-y-2 bg-emerald-50/70 rounded-xl border border-emerald-200">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <div className="text-sm font-semibold text-emerald-900">
                  {ackedIssues.length > 0 ? '全部表内红灯已清零，备证也已核实！' : '全部硬规则审单通过！'}
                </div>
                <p className="text-xs text-emerald-700">
                  单单数据一致、权重金额合规，可打开单一窗口照抄底稿直接录单或预览草单确认。
                </p>
              </div>
            ) : visibleIssues.length === 0 ? (
              <div className="p-6 text-center space-y-2 bg-slate-50 rounded-xl border border-slate-200">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                <div className="text-sm font-semibold text-slate-800">当前筛选级别下无待处理项</div>
                <button
                  type="button"
                  onClick={() => setAuditFilter('all')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  查看全部 {activeIssues.length} 条待处理审单提示 →
                </button>
              </div>
            ) : (
              visibleIssues.map((issue) => {
                const style =
                  issue.severity === 'error'
                    ? {
                        box: 'border-red-200 bg-red-50/60 hover:bg-red-50',
                        icon: <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />,
                        badge: 'bg-red-100 text-red-700',
                      }
                    : issue.severity === 'warning'
                      ? {
                          box: 'border-amber-200 bg-amber-50/60 hover:bg-amber-50',
                          icon: <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />,
                          badge: 'bg-amber-100 text-amber-800',
                        }
                      : {
                          box: 'border-sky-200 bg-sky-50/60 hover:bg-sky-50',
                          icon: <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />,
                          badge: 'bg-sky-100 text-sky-800',
                        };
                const quickActions = getQuickActionsForIssue(issue);
                const isEvidenceReminder = isEvidenceReminderIssue(issue);

                return (
                  <div
                    key={issue.id}
                    onClick={() => locateField(issue.fieldPath)}
                    className={`rounded-xl border p-3 space-y-2 transition-colors ${style.box} ${
                      issue.fieldPath ? 'cursor-pointer' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {style.icon}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-xs font-bold text-slate-900 leading-snug">
                            {issue.title.replace(/^\[AI复核\]\s*/i, '')}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {issue.source === 'ai' && (
                              <span className="text-xs px-1.5 py-0.5 rounded font-semibold bg-indigo-100 text-indigo-700">
                                AI
                              </span>
                            )}
                            <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${style.badge}`}>
                              {issue.category}
                            </span>
                          </div>
                        </div>

                        {/* 明确标清性质：须改表内数据 vs 现场备证提醒 */}
                        <div className="mt-1">
                          <span
                            className={`inline-block text-xs px-1.5 py-0.5 rounded font-medium ${
                              isEvidenceReminder
                                ? 'bg-slate-200/80 text-slate-700'
                                : 'bg-white/90 border border-slate-200/80 text-slate-800'
                            }`}
                          >
                            {isEvidenceReminder
                              ? '现场备证提醒（核实备齐后可点下方收起）'
                              : '须修改报关单表内数据'}
                          </span>
                        </div>

                        <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">{issue.message}</p>
                        <p className="text-xs text-slate-600 mt-1 bg-white/85 rounded p-1.5 border border-slate-200/60 leading-relaxed">
                          💡 {issue.suggestion}
                        </p>

                        {/* 快捷操作按钮行 */}
                        {(quickActions.length > 0 || isEvidenceReminder) && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            {quickActions.map((act, aIdx) => (
                              <button
                                key={aIdx}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  act.apply();
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold shadow-xs transition-colors ${
                                  act.variant === 'secondary'
                                    ? 'bg-white hover:bg-slate-100 text-slate-800 border border-slate-300'
                                    : 'bg-[#0f294a] hover:bg-blue-900 text-white!'
                                }`}
                              >
                                <Wand2 className="w-3 h-3" />
                                {act.label}
                              </button>
                            ))}

                            {isEvidenceReminder && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleAckIssue(issue);
                                  onNotify('已标记为「已核实备齐」，可在下方折叠栏随时撤销', 'success');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white! text-xs font-semibold shadow-xs transition-colors"
                              >
                                <Check className="w-3 h-3" />
                                已核实备齐
                              </button>
                            )}
                          </div>
                        )}

                        {/* 底部辅助操作：教我怎么改 + 定位出错字段 */}
                        <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-1.5 border-t border-slate-200/60">
                          {onAskMentor ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAskMentorForIssue(issue);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 hover:underline"
                            >
                              <MessageCircleQuestion className="w-3.5 h-3.5" />
                              教我怎么改
                            </button>
                          ) : (
                            <span />
                          )}
                          {issue.fieldPath && (
                            <span className="text-xs text-blue-700 font-medium">
                              定位出错字段 →
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}

            {/* 已核实备齐的备证提醒折叠归档栏 */}
            {ackedIssues.length > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAckedList((v) => !v)}
                  className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-emerald-900 hover:bg-emerald-100/50 transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    已核实备齐（{ackedIssues.length} 项）
                  </span>
                  {showAckedList ? (
                    <ChevronUp className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-emerald-700" />
                  )}
                </button>
                {showAckedList && (
                  <div className="px-3 pb-2.5 space-y-1.5 border-t border-emerald-200/70 pt-2">
                    {ackedIssues.map((issue) => (
                      <div
                        key={issue.id}
                        className="flex items-start justify-between gap-2 bg-white rounded-lg p-2 border border-emerald-100 text-xs"
                      >
                        <span className="text-slate-700 leading-snug">
                          {issue.title.replace(/^\[AI复核\]\s*/i, '')}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleAckIssue(issue)}
                          className="text-blue-700 hover:underline font-medium shrink-0"
                        >
                          撤销
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* 弹窗 1：规范申报要素结构化拼装 */}
      {specModalIndex !== null && dec.items[specModalIndex] && (
        <SpecElementModal
          open
          direction={dec.direction}
          itemName={dec.items[specModalIndex].name}
          hsCode={dec.items[specModalIndex].hsCode}
          initialSpecModel={dec.items[specModalIndex].specModel}
          templateElements={matchedSpecTemplate}
          onClose={() => setSpecModalIndex(null)}
          onConfirm={(specModel, specFields) => {
            const nextItems = [...dec.items];
            nextItems[specModalIndex] = { ...nextItems[specModalIndex], specModel, specFields };
            const nextDec: Declaration = { ...dec, items: nextItems };
            setDec(nextDec);
            setSpecModalIndex(null);
            onNotify('已按规范申报顺序自动拼装回填并保存', 'success');
            void persistDeclarationSilently(nextDec);
          }}
        />
      )}

      {/* 弹窗 2：从本地 HS 库速选 */}
      {hsPickerIndex !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-slate-200 flex flex-col max-h-[82vh]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <div className="text-sm font-bold text-slate-900">
                为第 {hsPickerIndex + 1} 项商品速选 HS 归类模板
              </div>
              <button
                onClick={() => setHsPickerIndex(null)}
                className="p-1 text-slate-600 hover:text-slate-600 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 border-b border-slate-100 space-y-2.5">
              <input
                autoFocus
                value={hsPickerQuery}
                onChange={(e) => setHsPickerQuery(e.target.value)}
                placeholder="输入品名、关键词或 2~10 位 HS 编码，同步检索公司库与 2026 全量 8,972 条税则..."
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"
              />
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setHsPickerTab('company')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    hsPickerTab === 'company'
                      ? 'bg-[#0f294a] text-white!'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  公司常用 10 位库（{filteredHsPicker.length}）
                </button>
                <button
                  type="button"
                  onClick={() => setHsPickerTab('tariff')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    hsPickerTab === 'tariff'
                      ? 'bg-[#0f294a] text-white!'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  2026 全量税则库（{hsPickerTariffTotal.toLocaleString()}）
                </button>
                {hsPickerTariffLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
              </div>
            </div>
            <div className="p-3 overflow-y-auto space-y-2 flex-1">
              {hsPickerTab === 'company' ? (
                filteredHsPicker.length === 0 ? (
                  <div className="p-6 text-center space-y-2">
                    <div className="text-xs text-slate-700">
                      公司常用库未命中，
                      {hsPickerTariffTotal > 0
                        ? `但 2026 全量税则库已命中 ${hsPickerTariffTotal} 条！`
                        : '可切换「2026 全量税则库」或前往「HS 归类库」用 AI 推理'}
                    </div>
                    {hsPickerTariffTotal > 0 && (
                      <button
                        type="button"
                        onClick={() => setHsPickerTab('tariff')}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white! text-xs font-semibold"
                      >
                        查看 2026 全量税则命中项 →
                      </button>
                    )}
                  </div>
                ) : (
                  filteredHsPicker.map((entry) => (
                    <div
                      key={entry.id}
                      onClick={() => applyHsToRow(hsPickerIndex, entry)}
                      className="p-3 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 cursor-pointer flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <span className="font-mono font-bold text-blue-700 text-sm">{entry.hsCode}</span>
                          <span className="font-semibold text-slate-900 text-sm">{entry.name}</span>
                        </div>
                        <div className="text-xs text-slate-600 mt-1">
                          关税 {entry.mfnDutyRate}% · 增值税 {entry.vatRate}% · 法1单位 {entry.legalUnit1}
                          {entry.regulatoryConditions ? ` · 监管 ${entry.regulatoryConditions}` : ''}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-blue-600 shrink-0">点击套用 →</span>
                    </div>
                  ))
                )
              ) : hsPickerTariffList.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-600">
                  2026 全量税则库未命中，请尝试精简品名关键词或按前 4 位编码查询
                </div>
              ) : (
                hsPickerTariffList.map((entry) => (
                  <div
                    key={entry.code8}
                    onClick={() => applyTariffToRow(hsPickerIndex, entry)}
                    className="p-3 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="font-mono font-bold text-blue-700 text-sm">{entry.formattedCode}</span>
                        <span className="font-semibold text-slate-900 text-sm truncate">{entry.name}</span>
                      </div>
                      {entry.hs4Description && (
                        <div className="text-xs text-slate-600 truncate mt-0.5">{entry.hs4Description}</div>
                      )}
                      <div className="text-xs text-slate-600 mt-1">
                        参考关税 {entry.mfnDutyRate}% · 增值税 {entry.vatRate}% · 法1单位 {entry.legalUnit1} · {entry.basis}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-blue-600 shrink-0">套用基础码 →</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 弹窗 3：标准报关草单预览与打印/存 PDF */}
      <DraftPreviewModal
        open={showDraftModal}
        declaration={dec}
        onClose={() => setShowDraftModal(false)}
        onExportExcel={() => void handleExportExcel()}
      />

      {/* 弹窗 3.5：单一窗口逐栏照抄底稿 */}
      {ruleAudit && taxResult && (
        <CopyGuideModal
          open={showCopyGuideModal}
          declaration={dec}
          auditReport={ruleAudit}
          taxResult={taxResult}
          missingFromAi={lastExtract?.extraction.missingToConfirm || initialMissingToConfirm}
          onClose={() => setShowCopyGuideModal(false)}
          onLocateField={(fp) => locateField(fp)}
          onQuickPatchHeader={(patch, noticeMsg) => {
            const nextDec: Declaration = { ...dec, ...patch };
            setDec(nextDec);
            onNotify(noticeMsg, 'success');
            void persistDeclarationSilently(nextDec);
          }}
          onOpenSpecModal={(idx) => setSpecModalIndex(idx)}
          onOpenDraftPreview={() => setShowDraftModal(true)}
          onExportExcel={() => void handleExportExcel()}
          onExportXml={() => void handleExportXml()}
          onNotify={onNotify}
        />
      )}

      {/* 弹窗 4：将当前报关单清洗并存为常用客户模板 */}
      <SaveTemplateModal
        open={showSaveTplModal}
        isAdmin={isAdmin}
        defaultName={
          dec.overseasConsignor || dec.domesticConsignee
            ? `${(dec.overseasConsignor || dec.domesticConsignee).slice(0, 18)} · ${dec.items[0]?.name || (dec.direction === 'import' ? '进口单' : '出口单')}`
            : `${dec.internalNo} 模板`
        }
        declaration={dec}
        onClose={() => setShowSaveTplModal(false)}
        onSaved={(tplName, scope) =>
          onNotify(
            `已保存为${scope === 'team' ? '团队共享' : '个人'}模板「${tplName}」，下次在台账可 30 秒建单`,
            'success'
          )
        }
        onNotify={onNotify}
      />

      {/* 弹窗 5：Excel / WPS 多行商品快速粘贴导入 */}
      {showPasteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Excel / WPS 多行商品快速粘贴导入</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  直接从客户表格选中多行 Ctrl+C 粘贴到下方（自动跳过空行和小计行，自动匹配公司库与 2026 税则库）
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="text-xs text-slate-600 bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-2">
                支持常见列顺序（Tab 或逗号分隔）：<span className="font-mono font-semibold text-slate-800">品名  HS编码(选填)  规格型号(选填)  数量  单位  单价  总价(选填)  净重KG(选填)</span>
              </div>
              <textarea
                rows={8}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'示例（直接从 Excel 复制粘贴）：\n不锈钢法兰盘\t7307210000\t304不锈钢|工业管道用\t200\t个\t12.5\t2500\t180\n精密伺服电机\t8501520000\t交流伺服|750W\t10\t台\t320\t3200\t65'}
                className="w-full border border-slate-300 rounded-xl p-3 text-xs font-mono focus:outline-none focus:border-blue-500"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteModal(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmExcelPaste()}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white! bg-[#0f294a] hover:bg-blue-900"
                >
                  解析并导入明细
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

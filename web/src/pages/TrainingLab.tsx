import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Send,
  RotateCcw,
  Lightbulb,
  Star,
  CheckCircle2,
  XCircle,
  BookOpen,
  SlidersHorizontal,
  RefreshCw,
  Sparkles,
  Loader2,
  X,
  Zap,
  Printer,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  ShieldCheck,
  Target,
  Calculator,
  Clock,
  FileCheck2,
} from 'lucide-react';
import {
  AuditIssue,
  Declaration,
  DeclarationItem,
  HsLibraryEntry,
  INCOTERMS,
  PACKAGE_TYPES,
  TRADE_MODES,
  TRANSPORT_MODES,
} from '@shared/types/index.js';
import { GradingReport, TrainingLesson } from '@shared/types/training.js';
import { calculateDeclarationTaxes } from '@shared/tax/taxCalculator.js';
import { runDeclarationAudit } from '@shared/rules/auditEngine.js';
import { sanitizeValueForField } from '@shared/training/docFieldMatcher.js';
import { deriveAttachedDocsChecklist } from '@shared/training/learningLibrary.js';
import { api } from '../api';
import { SimulatedDocViewer } from '../components/SimulatedDocViewer';
import { FieldTooltip } from '../components/FieldTooltip';
import { SpecElementModal } from '../components/SpecElementModal';
import { DraftPreviewModal } from '../components/DraftPreviewModal';
import { CustomsReceiptCard } from '../components/CustomsReceiptCard';

interface TrainingLabProps {
  lessonId?: string;
  isRandomDrill?: boolean;
  drillFocusCategory?: string;
  customLesson?: TrainingLesson;
  customDeclaration?: Declaration;
  hsLibrary: HsLibraryEntry[];
  onBackToMap: () => void;
  onGoNextLesson: (nextLessonId: string) => void;
  onContextChange: (ctx: { lessonTitle?: string; briefing?: string; currentSummary?: string }) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type LabStep = 'header' | 'items' | 'result';

const DRAFT_STORAGE_PREFIX = 'baoguan_training_draft_v1_';

const FieldLiveHint: React.FC<{ fieldPath: string; issues: AuditIssue[] }> = ({
  fieldPath,
  issues,
}) => {
  const matched = issues.filter(
    (it) => it.fieldPath === fieldPath && (it.severity === 'error' || it.severity === 'warning')
  );
  if (matched.length === 0) return null;
  const top = matched.find((it) => it.severity === 'error') || matched[0];
  const isError = top.severity === 'error';
  return (
    <div
      className={`mt-1.5 flex items-start gap-1.5 text-xs font-medium leading-snug ${
        isError ? 'text-rose-700' : 'text-amber-800'
      }`}
    >
      <span
        className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${
          isError ? 'bg-rose-600' : 'bg-amber-500'
        }`}
      />
      <span>{top.title}</span>
    </div>
  );
};

export const TrainingLab: React.FC<TrainingLabProps> = ({
  lessonId,
  isRandomDrill = false,
  drillFocusCategory,
  customLesson,
  customDeclaration,
  hsLibrary,
  onBackToMap,
  onGoNextLesson,
  onContextChange,
  onNotify,
}) => {
  const [lesson, setLesson] = useState<TrainingLesson | null>(null);
  const [dec, setDec] = useState<Declaration | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [report, setReport] = useState<GradingReport | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [checkedDocs, setCheckedDocs] = useState<Record<string, boolean>>({});
  const [attachedDocsOpen, setAttachedDocsOpen] = useState(false);
  const [aiSpecLoadingIdx, setAiSpecLoadingIdx] = useState<number | null>(null);
  const rightScrollRef = useRef<HTMLDivElement | null>(null);

  // 分步交互状态
  const [step, setStep] = useState<LabStep>('header');
  const [mobilePane, setMobilePane] = useState<'docs' | 'form'>('form');
  const [showTooltips, setShowTooltips] = useState(true);
  const [revealedHints, setRevealedHints] = useState(0);
  const [briefExpanded, setBriefExpanded] = useState(true);

  useEffect(() => {
    if (step === 'result' && rightScrollRef.current) {
      rightScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [step, report?.gradedAt]);

  // 老师傅点评
  const [mentorComment, setMentorComment] = useState('');
  const [mentorLoading, setMentorLoading] = useState(false);

  // 高亮定位与单据双向联动
  const [highlightField, setHighlightField] = useState<string | null>(null);
  const [activeFieldPath, setActiveFieldPath] = useState<string | null>(null);
  const [showAuditDrawer, setShowAuditDrawer] = useState(false);

  // 弹窗状态
  const [specModalIndex, setSpecModalIndex] = useState<number | null>(null);
  const [hsPickerIndex, setHsPickerIndex] = useState<number | null>(null);
  const [hsPickerQuery, setHsPickerQuery] = useState('');
  const [showDraftModal, setShowDraftModal] = useState(false);

  const loadContent = async () => {
    setLoading(true);
    setReport(null);
    setMentorComment('');
    setRevealedHints(0);
    setActiveFieldPath(null);
    setShowAuditDrawer(false);
    setElapsedSeconds(0);
    setCheckedDocs({});
    setStep('header');
    try {
      if (customLesson && customDeclaration) {
        setLesson(customLesson);
        setDec(structuredClone(customDeclaration));
        setShowTooltips(customLesson.mode !== 'exam');
      } else if (isRandomDrill) {
        const res = await api.createRandomDrill(3, drillFocusCategory);
        setLesson(res.lesson);
        setDec(res.declaration);
        setShowTooltips(true);
      } else if (lessonId) {
        const res = await api.getTrainingLesson(lessonId);
        setLesson(res.lesson);
        // 尝试恢复本地暂存草稿，防止切去查手册或刷新丢失进度
        let restored: Declaration | null = null;
        try {
          const saved = window.sessionStorage.getItem(`${DRAFT_STORAGE_PREFIX}${res.lesson.id}`);
          if (saved) {
            const parsed = JSON.parse(saved) as Declaration;
            if (parsed && Array.isArray(parsed.items)) restored = parsed;
          }
        } catch {
          restored = null;
        }
        setDec(restored || res.declaration);
        if (restored) {
          onNotify('已为你自动恢复上次未交卷的填单进度', 'info');
        }
        setShowTooltips(res.lesson.mode !== 'exam');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载实训关卡失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadContent();
  }, [lessonId, isRandomDrill, drillFocusCategory, customLesson?.id]);

  // 实操计时器（处于填单步骤时每秒递增，交卷查看成绩单时暂停，返回修改自动续计）
  useEffect(() => {
    if (loading || !lesson || step === 'result') return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loading, step, lesson?.id]);

  useEffect(() => {
    if (lesson && dec) {
      onContextChange({
        lessonTitle: lesson.title,
        briefing: lesson.briefing,
        currentSummary: `方向:${dec.direction}, 提单:${dec.blNo}, 成交:${dec.incoterm}, 件/毛/净:${dec.packages}/${dec.grossWeight}/${dec.netWeight}, 运/保:${dec.freight}/${dec.insurance}`,
      });
    }
  }, [lesson?.id, dec?.blNo, dec?.incoterm, dec?.grossWeight, dec?.freight]);

  const taxResult = useMemo(() => {
    if (!dec) return null;
    return calculateDeclarationTaxes(dec, {
      allocationMethod: 'value',
      autoEstimateInsurance: true,
    });
  }, [dec]);

  // 实时运行 22 条中国海关审单硬规则（不剧透关卡标准答案）
  const liveAudit = useMemo(() => {
    if (!dec) return null;
    return runDeclarationAudit(dec);
  }, [dec]);

  // 自动暂存草稿到 sessionStorage，切换页面或刷新不丢失进度
  useEffect(() => {
    if (!lesson || !dec || lesson.isRandomDrill) return;
    try {
      window.sessionStorage.setItem(`${DRAFT_STORAGE_PREFIX}${lesson.id}`, JSON.stringify(dec));
    } catch {
      // 忽略存储空间不足
    }
  }, [lesson?.id, lesson?.isRandomDrill, dec]);

  // 快捷键 Ctrl + Enter / Cmd + Enter 提交交卷
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !submitting && lesson && dec) {
        e.preventDefault();
        void handleSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (loading || !lesson || !dec || !taxResult || !liveAudit) {
    return <div className="p-16 text-center text-sm text-slate-600">正在准备仿真单据与实操表单...</div>;
  }

  const updateHeader = <K extends keyof Declaration>(key: K, value: Declaration[K]) => {
    setDec((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const updateItem = (idx: number, patch: Partial<DeclarationItem>) => {
    setDec((prev) => {
      if (!prev) return prev;
      const next = prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
      return { ...prev, items: next };
    });
  };

  // 从左侧单据一键清洗并填入右侧当前聚焦输入框
  const handleQuickFill = (fieldPath: string, rawValue: string) => {
    const cleaned = sanitizeValueForField(fieldPath, rawValue);
    if (fieldPath.startsWith('header.')) {
      const key = fieldPath.slice('header.'.length) as keyof Declaration;
      updateHeader(key, cleaned as Declaration[typeof key]);
      onNotify(`已从单据填入：${cleaned}`, 'success');
      return;
    }
    const itemMatch = fieldPath.match(/^item\.(\d+)\.(.+)$/);
    if (itemMatch) {
      const idx = Number(itemMatch[1]);
      const prop = itemMatch[2] as keyof DeclarationItem;
      const patch: Partial<DeclarationItem> = { [prop]: cleaned };
      if (prop === 'consumptionTaxRate') {
        const rate = Number(cleaned) || 0;
        patch.consumptionTaxMode = rate > 0 ? 'ad_valorem' : 'none';
      }
      updateItem(idx, patch);
      onNotify(`已从单据填入商品 ${idx + 1}：${cleaned}`, 'success');
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setMentorComment('');
    setShowAuditDrawer(false);
    try {
      const res = lesson.isRandomDrill
        ? await api.submitRandomDrill(lesson.id, dec, elapsedSeconds)
        : await api.submitLesson(lesson.id, dec, elapsedSeconds);
      setReport(res.report);
      setStep('result');
      setMobilePane('form');
      if (res.report.passed && !lesson.isRandomDrill) {
        try {
          window.sessionStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${lesson.id}`);
        } catch {
          // ignore
        }
      }
      if (res.report.passed) {
        onNotify(`恭喜通关！本次得分 ${res.report.score} 分（${res.report.stars} 星）`, 'success');
      } else {
        onNotify(`本次得分 ${res.report.score} 分，点击下方红叉项即可跳回修改`, 'info');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '交卷批改失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async () => {
    if (lesson.isRandomDrill) {
      void loadContent();
      return;
    }
    try {
      window.sessionStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${lesson.id}`);
    } catch {
      // ignore
    }
    try {
      const res = await api.resetLesson(lesson.id);
      setDec(res.declaration);
      setReport(null);
      setMentorComment('');
      setActiveFieldPath(null);
      setStep('header');
      onNotify('已重置本关初始单据', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '重置失败', 'error');
    }
  };

  const handleAskMentorReview = async () => {
    if (!report) return;
    setMentorLoading(true);
    try {
      const res = await api.reviewSubmission({
        lessonTitle: lesson.title,
        score: report.score,
        failedTitles: report.checkpointResults.filter((c) => !c.passed).map((c) => c.title),
        auditErrorTitles: report.auditReport.issues
          .filter((i) => i.severity === 'error')
          .map((i) => i.title),
      });
      setMentorComment(res.comment);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '点评生成失败', 'error');
    } finally {
      setMentorLoading(false);
    }
  };

  // 点击错题自动切回对应步骤并定位高亮
  const locateField = (fieldPath?: string) => {
    if (!fieldPath) return;
    const targetStep: LabStep = fieldPath.startsWith('item.') ? 'items' : 'header';
    setStep(targetStep);
    setHighlightField(fieldPath);
    window.setTimeout(() => {
      const el = document.querySelector(`[data-field="${fieldPath}"]`) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus?.();
      }
    }, 80);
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
    setHsPickerIndex(null);
    setHsPickerQuery('');
    onNotify(`已套用 ${entry.hsCode}（${entry.name}）`, 'success');
  };

  const liveErrors = liveAudit.issues.filter((i) => i.severity === 'error');
  const liveWarnings = liveAudit.issues.filter((i) => i.severity === 'warning');
  const errorFieldSet = new Set(liveErrors.map((e) => e.fieldPath).filter(Boolean) as string[]);

  // 统计两步的待填必填栏位与红灯报错，形成进度雷达（不剧透关卡标准答案）
  const headerEmptyFields: string[] = [];
  if (!dec.domesticConsignee.trim()) headerEmptyFields.push('header.domesticConsignee');
  if (!dec.overseasConsignor.trim()) headerEmptyFields.push('header.overseasConsignor');
  if (!dec.blNo.trim()) headerEmptyFields.push('header.blNo');
  if (!dec.originOrDestCountry.trim()) headerEmptyFields.push('header.originOrDestCountry');
  if (!dec.packages || dec.packages <= 0) headerEmptyFields.push('header.packages');
  if (!dec.grossWeight || dec.grossWeight <= 0) headerEmptyFields.push('header.grossWeight');
  if (!dec.netWeight || dec.netWeight <= 0) headerEmptyFields.push('header.netWeight');

  const itemEmptyFields: string[] = [];
  dec.items.forEach((it, idx) => {
    if (!it.hsCode.trim()) itemEmptyFields.push(`item.${idx}.hsCode`);
    if (!it.name.trim()) itemEmptyFields.push(`item.${idx}.name`);
    if (!it.specModel.trim()) itemEmptyFields.push(`item.${idx}.specModel`);
  });

  const headerErrorFields = [...errorFieldSet].filter((f) => f.startsWith('header.'));
  const itemErrorFields = [...errorFieldSet].filter((f) => f.startsWith('item.'));

  const headerPendingSet = new Set([...headerErrorFields, ...headerEmptyFields]);
  const itemPendingSet = new Set([...itemErrorFields, ...itemEmptyFields]);
  const allPendingList = [...headerPendingSet, ...itemPendingSet];

  const jumpToNextPending = () => {
    if (allPendingList.length === 0) return;
    const currIdx = activeFieldPath ? allPendingList.indexOf(activeFieldPath) : -1;
    const nextField = allPendingList[(currIdx + 1) % allPendingList.length];
    locateField(nextField);
    setActiveFieldPath(nextField);
  };

  const fieldCls = (path: string, base = '', isEmpty = false) =>
    `${base} ${
      highlightField === path
        ? 'field-highlight ring-2 ring-rose-500'
        : errorFieldSet.has(path)
          ? 'bg-rose-50/50 border-rose-400 focus:bg-white focus:border-rose-500'
          : activeFieldPath === path
            ? 'bg-white border-amber-500 ring-2 ring-amber-400/30'
            : isEmpty
              ? 'bg-blue-50/50 border-blue-300 focus:bg-white'
              : 'bg-white border-slate-300'
    }`;

  const matchedSpecTemplate =
    specModalIndex !== null
      ? hsLibrary.find((h) => h.hsCode === dec.items[specModalIndex]?.hsCode)?.declarationElements
      : undefined;

  const handleAiSpecHelper = async (idx: number) => {
    const item = dec.items[idx];
    if (!item) return;
    setAiSpecLoadingIdx(idx);
    try {
      const tpl = hsLibrary.find((h) => h.hsCode === item.hsCode)?.declarationElements;
      const res = await api.suggestSpecModel({
        direction: dec.direction,
        itemName: item.name,
        enName: item.enName,
        hsCode: item.hsCode,
        currentSpec: item.specModel,
        templateElements: tpl,
      });
      updateItem(idx, { specModel: res.specModel });
      onNotify(
        `${res.mode === 'live_ai' ? 'DeepSeek 已生成规范要素：' : '已套用参考模板：'}${res.explanation}`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI 拟要素失败', 'error');
    } finally {
      setAiSpecLoadingIdx(null);
    }
  };

  const attachedDocs = deriveAttachedDocsChecklist(dec);
  const checkedDocCount = attachedDocs.filter((d) => checkedDocs[d.code]).length;

  const filteredHsPicker = hsLibrary.filter((h) => {
    if (!hsPickerQuery.trim()) return true;
    const kw = hsPickerQuery.trim().toLowerCase();
    return `${h.hsCode} ${h.name} ${h.enName || ''} ${h.keywords}`.toLowerCase().includes(kw);
  });

  const nextLessonId = !lesson.isRandomDrill && lesson.order < 8 ? `lesson-${lesson.order + 1}` : null;
  const formattedClock = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:${String(
    elapsedSeconds % 60
  ).padStart(2, '0')}`;

  return (
    <div className="flex flex-col h-[calc(100vh-52px)] md:h-screen bg-slate-50">
      {/* 极简任务顶栏 */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToMap}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 px-2 py-1.5 rounded-lg hover:bg-slate-100"
          >
            <ArrowLeft className="w-4 h-4" /> 返回
          </button>
          <span className="h-4 w-px bg-slate-200" />
          <span
            className={`px-2 py-0.5 text-xs font-semibold rounded-md ${
              dec.direction === 'import' ? 'bg-blue-50 text-blue-700' : 'bg-teal-50 text-teal-700'
            }`}
          >
            {dec.direction === 'import' ? '进口' : '出口'}
          </span>
          <h1 className="font-bold text-sm text-slate-900">{lesson.title}</h1>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-bold"
            title="本次实操制单计时"
          >
            <Clock className="w-3.5 h-3.5 text-[#0f294a]" />
            {formattedClock}
          </span>
          <button
            onClick={() => setShowDraftModal(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <Printer className="w-3.5 h-3.5" /> 草单
          </button>
          <button
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
          >
            {lesson.isRandomDrill ? <Zap className="w-3.5 h-3.5 text-amber-500" /> : <RotateCcw className="w-3.5 h-3.5" />}
            {lesson.isRandomDrill ? '换一题' : '重置'}
          </button>
          <button
            onClick={() => void handleSubmit()}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white! bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg shadow-xs"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            交卷批改
          </button>
        </div>
      </div>

      {/* 手机/窄屏专属双页签切换条（桌面 lg 以上保持原双屏并排） */}
      <div
        data-mobile-training-tabs="true"
        className="lg:hidden bg-white border-b border-slate-200 px-3 py-1.5 grid grid-cols-2 gap-2 shrink-0"
      >
        <button
          type="button"
          onClick={() => setMobilePane('docs')}
          className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors ${
            mobilePane === 'docs'
              ? 'bg-[#0f294a] text-white! shadow-xs'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          ① 看原始单据（发票/提单）
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('form')}
          className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors ${
            mobilePane === 'form'
              ? 'bg-[#0f294a] text-white! shadow-xs'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          ② 填报关单 & 成绩单
        </button>
      </div>

      {/* 黄金两栏主体：左 42% 微点阵单据桌面，右 58% 分层作答区（手机端单栏页签切换） */}
      <div className="flex-1 flex overflow-hidden">
        {/* 左栏：单据工作台（微点阵灰蓝桌面，单据纸张立体浮起） */}
        <aside
          className={`${
            mobilePane === 'docs' ? 'block' : 'hidden'
          } lg:block w-full lg:w-[42%] lg:min-w-[360px] lg:max-w-[540px] shrink-0 doc-desk-bg lg:border-r border-slate-300/80 overflow-y-auto p-4 sm:p-5 pb-20 lg:pb-5 space-y-4`}
        >
          {/* 可折叠任务卡（带深海蓝左色条） */}
          <div className="bg-white rounded-xl border border-slate-200 border-l-4 border-l-blue-600 p-3.5 space-y-2 shadow-sm">
            <button
              type="button"
              onClick={() => setBriefExpanded((v) => !v)}
              className="w-full flex items-center justify-between text-left"
            >
              <span className="text-xs font-bold text-[#0f294a]">本关实战任务与锦囊</span>
              {briefExpanded ? (
                <ChevronUp className="w-4 h-4 text-slate-600" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-600" />
              )}
            </button>

            {briefExpanded && (
              <div className="space-y-2.5 pt-1">
                <p className="text-[13px] text-slate-700 leading-relaxed">{lesson.briefing}</p>

                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-amber-800 inline-flex items-center gap-1">
                      <Lightbulb className="w-3.5 h-3.5" /> 卡壳了？按需看锦囊
                    </span>
                    {revealedHints < lesson.hints.length && (
                      <button
                        type="button"
                        onClick={() => setRevealedHints((n) => n + 1)}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        看第 {revealedHints + 1} 条 ({revealedHints}/{lesson.hints.length})
                      </button>
                    )}
                  </div>
                  {revealedHints > 0 && (
                    <div className="space-y-1.5">
                      {lesson.hints.slice(0, revealedHints).map((h, i) => (
                        <div key={i} className="text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
                          {h}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 仿真外贸单据（支持右侧聚焦自动翻页高亮 + 练习模式一键回填） */}
          <SimulatedDocViewer
            documents={lesson.documents}
            activeFieldPath={activeFieldPath}
            direction={dec.direction}
            allowQuickFill={lesson.mode !== 'exam'}
            onQuickFill={handleQuickFill}
          />
        </aside>

        {/* 右栏：浅灰蓝底面 + 独立白卡分步作答区 */}
        <section
          className={`${
            mobilePane === 'form' ? 'flex' : 'hidden'
          } lg:flex relative flex-1 min-w-0 flex-col overflow-hidden bg-[#f1f5f9]`}
        >
          {/* 3 步高对比切换条（带实时进度雷达徽章 + 下一待处理项快捷跳转） */}
          <div className="px-3 sm:px-6 py-2.5 sm:py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2 sm:gap-3 shrink-0 shadow-2xs overflow-x-auto">
            <div className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200/80 shrink-0">
              {[
                {
                  id: 'header',
                  num: '1',
                  label: '表头信息',
                  pending: headerPendingSet.size,
                  hasError: headerErrorFields.length > 0,
                },
                {
                  id: 'items',
                  num: '2',
                  label: `商品与申报 (${dec.items.length})`,
                  pending: itemPendingSet.size,
                  hasError: itemErrorFields.length > 0,
                },
                {
                  id: 'result',
                  num: '3',
                  label: report ? `成绩单 (${report.score}分)` : '批改成绩单',
                  pending: -1,
                  hasError: false,
                },
              ].map((s) => {
                const active = step === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStep(s.id as LabStep)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors duration-100 ${
                      active
                        ? 'bg-[#0f294a] text-white! shadow-sm'
                        : 'bg-transparent text-slate-800 hover:text-slate-950 hover:bg-white'
                    }`}
                  >
                    <span
                      className={`w-4.5 h-4.5 rounded-full text-xs font-mono flex items-center justify-center shrink-0 ${
                        active ? 'bg-amber-400 text-slate-950 font-bold' : 'bg-slate-300/80 text-slate-700'
                      }`}
                    >
                      {s.num}
                    </span>
                    {s.label}
                    {s.pending === 0 && (
                      <CheckCircle2
                        className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-300' : 'text-emerald-600'}`}
                      />
                    )}
                    {s.pending > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-xs font-mono font-bold leading-none ${
                          s.hasError
                            ? 'bg-rose-500 text-white'
                            : active
                              ? 'bg-amber-300 text-slate-950'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {s.pending}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {report ? (
              <span
                className={`text-xs font-bold px-3 py-1 rounded-full whitespace-nowrap shrink-0 ${
                  report.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                }`}
              >
                {report.passed ? `已通关 · ${report.score} 分` : `待修正 · ${report.score} 分`}
              </span>
            ) : allPendingList.length > 0 ? (
              <button
                type="button"
                onClick={jumpToNextPending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 whitespace-nowrap shrink-0 transition-colors"
                title="自动跳到下一个未填必填或红灯报错项"
              >
                <Target className="w-3.5 h-3.5 text-amber-700" />
                下一待填 ({allPendingList.length})
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full whitespace-nowrap shrink-0">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                已就绪 · 可交卷
              </span>
            )}
          </div>

          {/* 步骤内容滚动区（统一捕获表单焦点，实现右侧点哪格左侧高亮哪行） */}
          <div
            ref={rightScrollRef}
            className="flex-1 overflow-y-auto px-6 py-5"
            onFocusCapture={(e) => {
              const target = e.target as HTMLElement | null;
              const field = target?.getAttribute?.('data-field');
              if (field) {
                setActiveFieldPath(field);
              }
            }}
          >
            {/* 步骤 1：表头信息（三张清晰浮起的独立卡片） */}
            {step === 'header' && (
              <div className="max-w-2xl space-y-4">
                {/* 卡片 A：收发货人与核心单号 */}
                <div className="bg-white rounded-2xl border border-slate-200/90 card-elevated overflow-visible">
                  <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 rounded-t-2xl flex items-center gap-2">
                    <span className="w-1.5 h-4 rounded-full bg-blue-600" />
                    <h3 className="text-xs font-bold text-slate-800">收发货人与核心单号</h3>
                  </div>
                  <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div className="sm:col-span-2">
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        境内收发货人 * <FieldTooltip fieldKey="header.domesticConsignee" enabled={showTooltips} />
                      </label>
                      <input
                        data-field="header.domesticConsignee"
                        value={dec.domesticConsignee}
                        onChange={(e) => updateHeader('domesticConsignee', e.target.value)}
                        className={fieldCls('header.domesticConsignee', 'w-full border rounded-xl px-3 py-2 focus:border-blue-500 focus:outline-none', !dec.domesticConsignee)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        境外收发货人 * <FieldTooltip fieldKey="header.overseasConsignor" enabled={showTooltips} />
                      </label>
                      <input
                        data-field="header.overseasConsignor"
                        value={dec.overseasConsignor}
                        onChange={(e) => updateHeader('overseasConsignor', e.target.value)}
                        placeholder="点击左侧发方名称旁复制按钮，直接粘贴到这里"
                        className={fieldCls('header.overseasConsignor', 'w-full border rounded-xl px-3 py-2 focus:border-blue-500 focus:outline-none', !dec.overseasConsignor)}
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        提运单号 (B/L 或 AWB) * <FieldTooltip fieldKey="header.blNo" enabled={showTooltips} />
                      </label>
                      <input
                        data-field="header.blNo"
                        value={dec.blNo}
                        onChange={(e) => updateHeader('blNo', e.target.value)}
                        placeholder="点此自动定位提单，可一键填入"
                        className={fieldCls('header.blNo', 'w-full border rounded-xl px-3 py-2 font-mono font-semibold focus:border-blue-500 focus:outline-none', !dec.blNo)}
                      />
                      <FieldLiveHint fieldPath="header.blNo" issues={liveAudit.issues} />
                    </div>
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        合同协议号 <FieldTooltip fieldKey="header.contractNo" enabled={showTooltips} />
                      </label>
                      <input
                        data-field="header.contractNo"
                        value={dec.contractNo}
                        onChange={(e) => updateHeader('contractNo', e.target.value)}
                        className={fieldCls('header.contractNo', 'w-full border rounded-xl px-3 py-2 font-mono focus:border-blue-500 focus:outline-none', !dec.contractNo)}
                      />
                    </div>
                  </div>
                </div>

                {/* 卡片 B：运输与成交条款 */}
                <div className="bg-white rounded-2xl border border-slate-200/90 card-elevated overflow-visible">
                  <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 rounded-t-2xl flex items-center gap-2">
                    <span className="w-1.5 h-4 rounded-full bg-indigo-600" />
                    <h3 className="text-xs font-bold text-slate-800">运输与成交条款</h3>
                  </div>
                  <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        {dec.direction === 'import' ? '启运国（地区）*' : '运抵国（地区）*'}
                        <FieldTooltip fieldKey="header.originOrDestCountry" enabled={showTooltips} />
                      </label>
                      <input
                        data-field="header.originOrDestCountry"
                        value={dec.originOrDestCountry}
                        onChange={(e) => updateHeader('originOrDestCountry', e.target.value)}
                        className={fieldCls('header.originOrDestCountry', 'w-full border rounded-xl px-3 py-2 focus:border-blue-500 focus:outline-none', !dec.originOrDestCountry)}
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        成交方式 * <FieldTooltip fieldKey="header.incoterm" enabled={showTooltips} />
                      </label>
                      <select
                        data-field="header.incoterm"
                        value={dec.incoterm}
                        onChange={(e) => updateHeader('incoterm', e.target.value as Declaration['incoterm'])}
                        className={fieldCls('header.incoterm', 'w-full border rounded-xl px-3 py-2 font-semibold focus:border-blue-500 focus:outline-none')}
                      >
                        {INCOTERMS.map((t) => (
                          <option key={t.value} value={t.value}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        结算币制 & 计征汇率 <FieldTooltip fieldKey="header.currency" enabled={showTooltips} />
                      </label>
                      <div className="flex gap-3">
                        <select
                          data-field="header.currency"
                          value={dec.currency}
                          onChange={(e) => updateHeader('currency', e.target.value)}
                          className={fieldCls('header.currency', 'w-28 border rounded-xl px-3 py-2 font-mono font-semibold')}
                        >
                          {['USD', 'EUR', 'JPY', 'HKD', 'GBP', 'CNY'].map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="0.001"
                          value={dec.exchangeRate}
                          onChange={(e) => updateHeader('exchangeRate', Number(e.target.value))}
                          className="flex-1 border border-slate-300 rounded-xl px-3 py-2 font-mono bg-white"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        运输方式 / 监管方式 <FieldTooltip fieldKey="header.transportMode" enabled={showTooltips} />
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <select
                          value={dec.transportMode}
                          onChange={(e) => updateHeader('transportMode', e.target.value)}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm"
                        >
                          {TRANSPORT_MODES.map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                        <select
                          value={dec.tradeMode}
                          onChange={(e) => updateHeader('tradeMode', e.target.value)}
                          className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm"
                        >
                          {TRADE_MODES.map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* 单一窗口高频必勾：价格申报三项确认 */}
                    {dec.direction === 'import' && (
                      <div className="sm:col-span-2 pt-2 border-t border-slate-100 space-y-2">
                        <label className="block text-[13px] font-semibold text-slate-700">
                          价格申报三项确认（单一窗口必勾项）{' '}
                          <FieldTooltip fieldKey="header.priceConfirmations" enabled={showTooltips} />
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {[
                            {
                              key: 'specialRelationshipConfirm' as const,
                              path: 'header.specialRelationshipConfirm',
                              label: '特殊关系确认',
                            },
                            {
                              key: 'priceImpactConfirm' as const,
                              path: 'header.priceImpactConfirm',
                              label: '价格影响确认',
                            },
                            {
                              key: 'royaltyConfirm' as const,
                              path: 'header.royaltyConfirm',
                              label: '支付特许权使用费',
                            },
                          ].map((cf) => (
                            <div
                              key={cf.key}
                              className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <span className="text-xs font-semibold text-slate-800">{cf.label}</span>
                              <select
                                data-field={cf.path}
                                value={dec[cf.key] ? 'yes' : 'no'}
                                onChange={(e) => updateHeader(cf.key, e.target.value === 'yes')}
                                className={fieldCls(
                                  cf.path,
                                  'w-16 border rounded-lg px-2 py-1 text-xs font-bold'
                                )}
                              >
                                <option value="no">否</option>
                                <option value="yes">是</option>
                              </select>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 卡片 C：件毛净、运保费与备注 */}
                <div className="bg-white rounded-2xl border border-slate-200/90 card-elevated overflow-visible">
                  <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 rounded-t-2xl flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-4 rounded-full bg-amber-500" />
                      <h3 className="text-xs font-bold text-slate-800">件数、重量、运保费与备注</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const sumNet = Number(dec.items.reduce((s, it) => s + (Number(it.netWeight) || 0), 0).toFixed(2));
                        updateHeader('netWeight', sumNet);
                        onNotify(`已将表头净重同步为商品净重之和：${sumNet} KG`, 'info');
                      }}
                      className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" /> 同步明细净重
                    </button>
                  </div>

                  <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        总件数 * <FieldTooltip fieldKey="header.packages" enabled={showTooltips} />
                      </label>
                      <input
                        data-field="header.packages"
                        type="number"
                        value={dec.packages}
                        onChange={(e) => updateHeader('packages', Number(e.target.value))}
                        className={fieldCls('header.packages', 'w-full border rounded-xl px-3 py-2 font-mono font-semibold', !dec.packages)}
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        包装种类 * <FieldTooltip fieldKey="header.packageType" enabled={showTooltips} />
                      </label>
                      <select
                        data-field="header.packageType"
                        value={dec.packageType}
                        onChange={(e) => updateHeader('packageType', e.target.value)}
                        className={fieldCls('header.packageType', 'w-full border rounded-xl px-3 py-2')}
                      >
                        {PACKAGE_TYPES.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        总毛重 (KG) * <FieldTooltip fieldKey="header.grossWeight" enabled={showTooltips} />
                      </label>
                      <input
                        data-field="header.grossWeight"
                        type="number"
                        step="0.01"
                        value={dec.grossWeight}
                        onChange={(e) => updateHeader('grossWeight', Number(e.target.value))}
                        className={fieldCls('header.grossWeight', 'w-full border rounded-xl px-3 py-2 font-mono font-semibold', !dec.grossWeight)}
                      />
                      <FieldLiveHint fieldPath="header.grossWeight" issues={liveAudit.issues} />
                    </div>
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        总净重 (KG) * <FieldTooltip fieldKey="header.netWeight" enabled={showTooltips} />
                      </label>
                      <input
                        data-field="header.netWeight"
                        type="number"
                        step="0.01"
                        value={dec.netWeight}
                        onChange={(e) => updateHeader('netWeight', Number(e.target.value))}
                        className={fieldCls('header.netWeight', 'w-full border rounded-xl px-3 py-2 font-mono font-semibold', !dec.netWeight)}
                      />
                      <FieldLiveHint fieldPath="header.netWeight" issues={liveAudit.issues} />
                    </div>
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        国际运费 ({dec.currency}) <FieldTooltip fieldKey="header.freight" enabled={showTooltips} />
                      </label>
                      <input
                        data-field="header.freight"
                        type="number"
                        step="0.01"
                        value={dec.freight}
                        onChange={(e) => updateHeader('freight', Number(e.target.value))}
                        className={fieldCls('header.freight', 'w-full border rounded-xl px-3 py-2 font-mono')}
                      />
                      <FieldLiveHint fieldPath="header.freight" issues={liveAudit.issues} />
                    </div>
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        保险费 ({dec.insuranceMark === '1' ? '费率%' : dec.currency}) <FieldTooltip fieldKey="header.insurance" enabled={showTooltips} />
                      </label>
                      <div className="flex gap-2 min-w-0">
                        <select
                          value={dec.insuranceMark}
                          onChange={(e) => updateHeader('insuranceMark', e.target.value as Declaration['insuranceMark'])}
                          className="w-22 shrink-0 border border-slate-300 rounded-xl px-2 py-2 bg-white text-xs"
                        >
                          <option value="1">率%</option>
                          <option value="3">总价</option>
                        </select>
                        <input
                          data-field="header.insurance"
                          type="number"
                          step="0.01"
                          value={dec.insurance}
                          onChange={(e) => updateHeader('insurance', Number(e.target.value))}
                          className={fieldCls('header.insurance', 'min-w-0 flex-1 border rounded-xl px-3 py-2 font-mono')}
                        />
                      </div>
                      <FieldLiveHint fieldPath="header.insurance" issues={liveAudit.issues} />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1.5">
                        标记唛码及备注（木包装 IPPC、危包证号等） <FieldTooltip fieldKey="header.marksAndRemarks" enabled={showTooltips} />
                      </label>
                      <input
                        data-field="header.marksAndRemarks"
                        value={dec.marksAndRemarks}
                        onChange={(e) => updateHeader('marksAndRemarks', e.target.value)}
                        className={fieldCls('header.marksAndRemarks', 'w-full border rounded-xl px-3 py-2')}
                      />
                      <FieldLiveHint fieldPath="header.marksAndRemarks" issues={liveAudit.issues} />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 步骤 2：商品与规范申报 */}
            {step === 'items' && (
              <div className="max-w-3xl space-y-5">
                {dec.items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-200/90 bg-white card-elevated p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white font-mono text-xs font-bold">
                          商品 {item.itemNo}
                        </span>
                        <span className="font-bold text-slate-900 text-sm">{item.name || '未命名商品'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setHsPickerIndex(idx);
                            setHsPickerQuery(item.name || item.hsCode || '');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg"
                        >
                          <BookOpen className="w-3.5 h-3.5" /> HS 库速选
                        </button>
                        <button
                          type="button"
                          onClick={() => setSpecModalIndex(idx)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" /> 要素拼装器
                        </button>
                        {lesson.mode !== 'exam' && (
                          <button
                            type="button"
                            disabled={aiSpecLoadingIdx === idx}
                            onClick={() => void handleAiSpecHelper(idx)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg"
                            title="由 DeepSeek 根据品名与 HS 编码一键生成符合 255 字节规范的申报要素"
                          >
                            {aiSpecLoadingIdx === idx ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                            )}
                            AI 拟要素
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                      <div>
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                          10位 HS 编码 * <FieldTooltip fieldKey="item.hsCode" enabled={showTooltips} />
                        </label>
                        <input
                          data-field={`item.${idx}.hsCode`}
                          value={item.hsCode}
                          onChange={(e) => updateItem(idx, { hsCode: e.target.value })}
                          className={fieldCls(`item.${idx}.hsCode`, 'w-full border rounded-xl px-3 py-2 font-mono font-bold', !item.hsCode)}
                        />
                        <FieldLiveHint fieldPath={`item.${idx}.hsCode`} issues={liveAudit.issues} />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">规范中文品名 *</label>
                        <input
                          data-field={`item.${idx}.name`}
                          value={item.name}
                          onChange={(e) => updateItem(idx, { name: e.target.value })}
                          className={fieldCls(`item.${idx}.name`, 'w-full border rounded-xl px-3 py-2', !item.name)}
                        />
                        <FieldLiveHint fieldPath={`item.${idx}.name`} issues={liveAudit.issues} />
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">成交数量 & 单位</label>
                        <div className="flex gap-1.5">
                          <input
                            data-field={`item.${idx}.qty`}
                            type="number"
                            value={item.qty}
                            onChange={(e) => updateItem(idx, { qty: Number(e.target.value) })}
                            className={fieldCls(`item.${idx}.qty`, 'w-3/5 border rounded-xl px-3 py-2 font-mono')}
                          />
                          <input
                            value={item.unit}
                            onChange={(e) => updateItem(idx, { unit: e.target.value })}
                            className="w-2/5 border border-slate-300 rounded-xl px-2.5 py-2 bg-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">单价 ({dec.currency})</label>
                        <input
                          data-field={`item.${idx}.unitPrice`}
                          type="number"
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) => updateItem(idx, { unitPrice: Number(e.target.value) })}
                          className={fieldCls(`item.${idx}.unitPrice`, 'w-full border rounded-xl px-3 py-2 font-mono')}
                        />
                      </div>
                      <div>
                        <label className="flex items-center justify-between text-[13px] font-semibold text-slate-700 mb-1">
                          <span>
                            总价 ({dec.currency}) <FieldTooltip fieldKey="item.totalPrice" enabled={showTooltips} />
                          </span>
                          {item.qty > 0 &&
                            item.unitPrice > 0 &&
                            Math.abs(item.qty * item.unitPrice - item.totalPrice) > 0.01 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const aligned = Number((item.qty * item.unitPrice).toFixed(2));
                                  updateItem(idx, { totalPrice: aligned });
                                  onNotify(`已将商品 ${item.itemNo} 总价对齐为 ${aligned}`, 'success');
                                }}
                                className="inline-flex items-center gap-0.5 text-xs font-mono font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 px-1.5 py-0.5 rounded"
                                title="按 数量 × 单价 一键算准总价"
                              >
                                <Calculator className="w-3 h-3" />={(item.qty * item.unitPrice).toFixed(2)}
                              </button>
                            )}
                        </label>
                        <input
                          data-field={`item.${idx}.totalPrice`}
                          type="number"
                          step="0.01"
                          value={item.totalPrice}
                          onChange={(e) => updateItem(idx, { totalPrice: Number(e.target.value) })}
                          className={fieldCls(`item.${idx}.totalPrice`, 'w-full border rounded-xl px-3 py-2 font-mono font-bold')}
                        />
                        <FieldLiveHint fieldPath={`item.${idx}.totalPrice`} issues={liveAudit.issues} />
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                          法定第一数量/单位 <FieldTooltip fieldKey="item.legalQty1" enabled={showTooltips} />
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            data-field={`item.${idx}.legalQty1`}
                            type="number"
                            value={item.legalQty1}
                            onChange={(e) => updateItem(idx, { legalQty1: Number(e.target.value) })}
                            className={fieldCls(`item.${idx}.legalQty1`, 'w-3/5 border border-slate-300 rounded-xl px-3 py-2 font-mono bg-white')}
                          />
                          <input
                            value={item.legalUnit1}
                            onChange={(e) => updateItem(idx, { legalUnit1: e.target.value })}
                            className="w-2/5 border border-slate-300 rounded-xl px-2.5 py-2 bg-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">消费税率 (%) / 监管条件</label>
                        <div className="flex gap-1.5">
                          <input
                            data-field={`item.${idx}.consumptionTaxRate`}
                            type="number"
                            step="0.1"
                            placeholder="消费税%"
                            value={item.consumptionTaxRate || 0}
                            onChange={(e) => {
                              const rate = Number(e.target.value);
                              updateItem(idx, {
                                consumptionTaxRate: rate,
                                consumptionTaxMode: rate > 0 ? 'ad_valorem' : 'none',
                              });
                            }}
                            className={fieldCls(`item.${idx}.consumptionTaxRate`, 'w-1/2 border border-slate-300 rounded-xl px-2.5 py-2 font-mono bg-white')}
                          />
                          <input
                            data-field={`item.${idx}.regulatoryConditions`}
                            placeholder="如 A/O"
                            value={item.regulatoryConditions || ''}
                            onChange={(e) => updateItem(idx, { regulatoryConditions: e.target.value.toUpperCase() })}
                            className={fieldCls(`item.${idx}.regulatoryConditions`, 'w-1/2 border border-slate-300 rounded-xl px-2.5 py-2 font-mono bg-white')}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                          净重 (KG) / 原产国 <FieldTooltip fieldKey="item.originCountry" enabled={showTooltips} />
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            data-field={`item.${idx}.netWeight`}
                            type="number"
                            step="0.01"
                            value={item.netWeight}
                            onChange={(e) => updateItem(idx, { netWeight: Number(e.target.value) })}
                            className={fieldCls(`item.${idx}.netWeight`, 'w-1/2 border rounded-xl px-2.5 py-2 font-mono')}
                          />
                          <input
                            data-field={`item.${idx}.originCountry`}
                            value={item.originCountry}
                            onChange={(e) => updateItem(idx, { originCountry: e.target.value })}
                            className={fieldCls(`item.${idx}.originCountry`, 'w-1/2 border rounded-xl px-2.5 py-2')}
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
                        <span>
                          规格型号（规范申报要素，竖线「|」分隔）*{' '}
                          <FieldTooltip fieldKey="item.specModel" enabled={showTooltips} />
                        </span>
                        <span className="font-mono text-xs text-slate-600">
                          {new TextEncoder().encode(item.specModel || '').length} / 255 字节
                        </span>
                      </label>
                      <input
                        data-field={`item.${idx}.specModel`}
                        value={item.specModel}
                        onChange={(e) => updateItem(idx, { specModel: e.target.value })}
                        className={fieldCls(`item.${idx}.specModel`, 'w-full border rounded-xl px-3 py-2 font-mono text-xs', !item.specModel)}
                      />
                      <FieldLiveHint fieldPath={`item.${idx}.specModel`} issues={liveAudit.issues} />
                    </div>
                  </div>
                ))}

                {/* 真实单一窗口申报必查：随附单证清单核对（默认折叠保持页面清爽，点击展开核对） */}
                <div className="rounded-2xl border border-slate-200 bg-white card-elevated overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setAttachedDocsOpen((v) => !v)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <FileCheck2 className="w-4 h-4 text-blue-700 shrink-0" />
                      <span className="text-sm font-bold text-slate-900">
                        随附单证核对清单（本单共 {attachedDocs.length} 项）
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                      <span className="font-mono">
                        已核对 {checkedDocCount} / {attachedDocs.length}
                      </span>
                      {attachedDocsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </button>

                  {attachedDocsOpen && (
                    <div className="px-5 pb-5 pt-1 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {attachedDocs.map((doc) => {
                        const checked = Boolean(checkedDocs[doc.code]);
                        return (
                          <label
                            key={doc.code}
                            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                              checked
                                ? 'bg-emerald-50/70 border-emerald-300'
                                : doc.required === 'conditional'
                                  ? 'bg-amber-50/60 border-amber-200 hover:bg-amber-50'
                                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100/70'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setCheckedDocs((prev) => ({ ...prev, [doc.code]: e.target.checked }))
                              }
                              className="mt-1 rounded border-slate-300 text-emerald-600"
                            />
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-slate-900">{doc.name}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-xs font-bold ${
                                    doc.required === 'mandatory'
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-amber-200 text-amber-950'
                                  }`}
                                >
                                  {doc.required === 'mandatory' ? '基础必传' : '本单重点'}
                                </span>
                              </div>
                              <p className="text-xs text-slate-700 leading-snug">{doc.reason}</p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 步骤 3：自动阅卷成绩单 */}
            {step === 'result' && (
              <div className="max-w-2xl space-y-5 pb-16">
                {!report ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 p-12 text-center space-y-3">
                    <div className="text-sm font-semibold text-slate-700">还没提交交卷哦</div>
                    <p className="text-xs text-slate-700">
                      核对完「1. 表头信息」和「2. 商品与申报」后，点击下方按钮立刻自动批改打分。
                    </p>
                    <button
                      onClick={() => void handleSubmit()}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white! text-sm font-semibold"
                    >
                      <Send className="w-4 h-4" /> 提交交卷批改
                    </button>
                  </div>
                ) : (
                  <>
                    {/* 高仿真海关电子回执 + 模拟税款缴款书 */}
                    {report.receipt && <CustomsReceiptCard receipt={report.receipt} />}

                    {/* 成绩总览卡 */}
                    <div
                      className={`rounded-2xl border p-5 space-y-3 ${
                        report.passed
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : 'bg-red-50/60 border-red-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-baseline gap-3">
                          <span className="text-4xl font-extrabold font-mono text-slate-900">
                            {report.score}
                          </span>
                          <span className="text-xs text-slate-700">/ 100 分（通关线 {report.passScore}）</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3].map((s) => (
                            <Star
                              key={s}
                              className={`w-5 h-5 ${
                                s <= report.stars ? 'text-amber-400 fill-amber-400' : 'text-slate-300'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-sm text-slate-700">{report.summaryText}</p>

                      <div className="flex flex-wrap gap-2 pt-1 pr-28">
                        <button
                          onClick={() => void handleAskMentorReview()}
                          disabled={mentorLoading}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-white hover:bg-indigo-50 border border-indigo-200 rounded-xl"
                        >
                          {mentorLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                          听老师傅复盘点评
                        </button>
                        {report.passed && nextLessonId && (
                          <button
                            onClick={() => onGoNextLesson(nextLessonId)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white! bg-emerald-600 hover:bg-emerald-700 rounded-xl"
                          >
                            进入下一关 <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {lesson.isRandomDrill && (
                          <button
                            onClick={() => void loadContent()}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-amber-950 bg-amber-300 hover:bg-amber-400 rounded-xl"
                          >
                            <Zap className="w-3.5 h-3.5" /> 再来一局
                          </button>
                        )}
                      </div>

                      {mentorComment && (
                        <div className="text-xs text-indigo-950 bg-white border border-indigo-200 rounded-xl p-3.5 leading-relaxed">
                          {mentorComment}
                        </div>
                      )}
                    </div>

                    {/* 逐项批改列表 */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-bold text-slate-700">
                        逐项考点核对（点击红叉项自动跳回对应格子修改）
                      </div>
                      {report.checkpointResults.map((cp) => (
                        <div
                          key={cp.id}
                          onClick={() => locateField(cp.fieldPath)}
                          className={`rounded-xl border p-4 space-y-2 cursor-pointer transition-colors ${
                            cp.passed
                              ? 'border-slate-200 bg-white'
                              : 'border-red-200 bg-red-50/40 hover:bg-red-50/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              {cp.passed ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : (
                                <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                              )}
                              <span className="text-sm font-semibold text-slate-900">{cp.title}</span>
                            </div>
                            <span className="text-xs font-mono font-bold text-slate-600">
                              {cp.earnedScore} / {cp.maxScore}
                            </span>
                          </div>
                          {!cp.passed && (
                            <div className="pl-6 space-y-1.5 text-xs">
                              <div className="flex flex-wrap gap-4">
                                <span className="text-red-600">
                                  你的填报：<strong className="font-mono">{cp.actualDisplay}</strong>
                                </span>
                                <span className="text-emerald-700">
                                  参考答案：<strong className="font-mono">{cp.expectedDisplay}</strong>
                                </span>
                              </div>
                              <p className="text-slate-600">{cp.explanation}</p>
                              <p className="text-amber-900 bg-amber-50 rounded-lg px-2.5 py-1.5 border border-amber-200/60">
                                现场后果：{cp.consequence}
                              </p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* 实时体检可展开浮层（高于右下角浮动按钮，不互相遮挡） */}
          {showAuditDrawer && (liveErrors.length > 0 || liveWarnings.length > 0) && (
            <div className="absolute bottom-[68px] left-6 right-6 z-40 max-h-64 overflow-y-auto rounded-2xl bg-white border border-slate-300 shadow-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="text-xs font-bold text-slate-900">
                  实时审单体检（点任意一条直接跳回对应格子修改）
                </div>
                <button
                  type="button"
                  onClick={() => setShowAuditDrawer(false)}
                  className="p-1 text-slate-700 hover:text-slate-800 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-1.5">
                {[...liveErrors, ...liveWarnings].map((issue) => (
                  <button
                    key={issue.id}
                    type="button"
                    onClick={() => {
                      setShowAuditDrawer(false);
                      if (issue.fieldPath) {
                        locateField(issue.fieldPath);
                        setActiveFieldPath(issue.fieldPath);
                      }
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-colors ${
                      issue.severity === 'error'
                        ? 'bg-rose-50/70 border-rose-200 hover:bg-rose-100/70 text-rose-950'
                        : 'bg-amber-50/70 border-amber-200 hover:bg-amber-100/70 text-amber-950'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          issue.severity === 'error' ? 'bg-rose-600' : 'bg-amber-500'
                        }`}
                      />
                      {issue.title}
                    </div>
                    <div className="text-slate-700 mt-0.5 pl-3.5">{issue.suggestion}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 底部高对比步骤引导条 + 实时体检药丸 + 税费摘要 */}
          <div className="px-6 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-[0_-2px_10px_rgba(15,41,74,0.04)]">
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
              {/* 实时硬规则体检药丸 */}
              <button
                type="button"
                onClick={() => {
                  if (liveErrors.length > 0 || liveWarnings.length > 0) {
                    setShowAuditDrawer((v) => !v);
                  } else {
                    onNotify('当前 22 条海关硬规则体检全部通过！', 'success');
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold transition-colors ${
                  liveErrors.length > 0
                    ? 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                    : liveWarnings.length > 0
                      ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                      : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {liveErrors.length > 0 ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                    {liveErrors.length} 项红灯
                  </>
                ) : liveWarnings.length > 0 ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    {liveWarnings.length} 项提醒
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    0 红灯
                  </>
                )}
              </button>

              <span>
                完税价 <strong className="font-mono text-slate-900 text-sm">¥{taxResult.totalDutiableValueCny.toFixed(0)}</strong>
              </span>
              {dec.direction === 'import' && (
                <span>
                  预计税费 <strong className="font-mono text-emerald-700 text-sm">¥{taxResult.totalTax.toFixed(2)}</strong>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {step === 'items' && (
                <button
                  type="button"
                  onClick={() => setStep('header')}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  上一步：表头
                </button>
              )}
              {step === 'header' && (
                <button
                  type="button"
                  onClick={() => setStep('items')}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#0f294a] to-blue-700 hover:from-blue-800 hover:to-blue-600 rounded-xl shadow-sm"
                >
                  下一步：核对商品与申报 <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              {step === 'items' && (
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl shadow-sm"
                >
                  {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  提交交卷批改
                </button>
              )}
              {step === 'result' && (
                <button
                  type="button"
                  onClick={() => setStep('header')}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  返回修改重交
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* 规范申报要素拼装弹窗 */}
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
            updateItem(specModalIndex, { specModel, specFields });
            setSpecModalIndex(null);
            onNotify('已按规范申报顺序拼装并回填', 'success');
          }}
        />
      )}

      {/* HS 库速选弹窗 */}
      {hsPickerIndex !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[82vh]">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <div className="text-sm font-bold text-slate-900">
                为商品 {hsPickerIndex + 1} 速选 HS 归类
              </div>
              <button onClick={() => setHsPickerIndex(null)} className="p-1 text-slate-600 hover:text-slate-600 rounded">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3.5 border-b border-slate-100">
              <input
                autoFocus
                value={hsPickerQuery}
                onChange={(e) => setHsPickerQuery(e.target.value)}
                placeholder="输入品名、关键词或 HS 编码筛选..."
                className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="p-3.5 overflow-y-auto space-y-2 flex-1">
              {filteredHsPicker.map((entry) => (
                <div
                  key={entry.id}
                  onClick={() => applyHsToRow(hsPickerIndex, entry)}
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 cursor-pointer flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-blue-700 text-sm">{entry.hsCode}</span>
                      <span className="font-semibold text-slate-900 text-sm">{entry.name}</span>
                    </div>
                    <div className="text-xs text-slate-700 mt-1">
                      关税 {entry.mfnDutyRate}% · 增值税 {entry.vatRate}% · 法1单位 {entry.legalUnit1}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-blue-600 shrink-0">套用 →</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 草单预览弹窗 */}
      <DraftPreviewModal
        open={showDraftModal}
        declaration={dec}
        onClose={() => setShowDraftModal(false)}
        onExportExcel={() => void api.downloadExcel(dec)}
      />
    </div>
  );
};

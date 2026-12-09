import React, { useMemo, useState } from 'react';
import {
  X,
  Copy,
  Check,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  Printer,
  ClipboardList,
  ArrowUpRight,
  SlidersHorizontal,
  Wand2,
} from 'lucide-react';
import { AuditReport, Declaration, TaxCalculationResult } from '@shared/types/index.js';
import { deriveAttachedDocsChecklist } from '@shared/training/learningLibrary.js';
import { copyTextReliable } from '../utils/clipboard';

interface CopyGuideModalProps {
  open: boolean;
  declaration: Declaration;
  auditReport: AuditReport;
  taxResult: TaxCalculationResult;
  missingFromAi?: string[];
  onClose: () => void;
  onLocateField: (fieldPath: string) => void;
  onQuickPatchHeader: (patch: Partial<Declaration>, noticeMsg: string) => void;
  onOpenSpecModal: (itemIndex: number) => void;
  onOpenDraftPreview: () => void;
  onExportExcel: () => void;
  onExportXml?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type FieldStatus = 'ready' | 'confirm' | 'missing';

interface GuideRow {
  id: string;
  label: string;
  value: string;
  copyText?: string;
  fieldPath?: string;
  status: FieldStatus;
  tip?: string;
}

function getUtf8Bytes(str: string): number {
  return new TextEncoder().encode(str || '').length;
}

export const CopyGuideModal: React.FC<CopyGuideModalProps> = ({
  open,
  declaration: dec,
  auditReport,
  taxResult,
  missingFromAi = [],
  onClose,
  onLocateField,
  onQuickPatchHeader,
  onOpenSpecModal,
  onOpenDraftPreview,
  onExportExcel,
  onExportXml,
  onNotify,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const errorFieldSet = useMemo(() => {
    const set = new Set<string>();
    for (const iss of auditReport.issues) {
      if (iss.severity === 'error' && iss.fieldPath) set.add(iss.fieldPath);
    }
    return set;
  }, [auditReport.issues]);

  const warningFieldSet = useMemo(() => {
    const set = new Set<string>();
    for (const iss of auditReport.issues) {
      if (iss.severity === 'warning' && iss.fieldPath) set.add(iss.fieldPath);
    }
    return set;
  }, [auditReport.issues]);

  const isImport = dec.direction === 'import';
  const isRoad = (dec.transportMode || '').includes('公路');
  const isRail = (dec.transportMode || '').includes('铁路');

  const headerRows = useMemo<GuideRow[]>(() => {
    const resolveStatus = (
      fieldPath: string,
      value: string | number,
      opts?: { required?: boolean; defaultLike?: boolean }
    ): FieldStatus => {
      const str = String(value ?? '').trim();
      if (errorFieldSet.has(fieldPath)) return 'missing';
      if (opts?.required && (!str || str === '0')) return 'missing';
      if (warningFieldSet.has(fieldPath)) return 'confirm';
      if (opts?.defaultLike) return 'confirm';
      if (!str || str === '0') return 'confirm';
      return 'ready';
    };

    const feeMarkText = (m: string) => (m === '1' ? '率(%)' : m === '2' ? '单价' : '总价');

    const rows: GuideRow[] = [
      {
        id: 'entryPort',
        label: isImport ? '进境关别' : '离境口岸',
        value: dec.entryPort,
        fieldPath: 'header.entryPort',
        status: resolveStatus('header.entryPort', dec.entryPort, { required: true, defaultLike: true }),
        tip: '请核对实际进出境口岸 4 位关区代码',
      },
      {
        id: 'declarePort',
        label: '申报地海关',
        value: dec.declarePort,
        fieldPath: 'header.declarePort',
        status: resolveStatus('header.declarePort', dec.declarePort, { defaultLike: true }),
        tip: '全国通关一体化下一般为企业所在地或口岸海关',
      },
      {
        id: 'importExportDate',
        label: isImport ? '进口日期' : '出口日期',
        value: dec.importExportDate,
        fieldPath: 'header.importExportDate',
        status: resolveStatus('header.importExportDate', dec.importExportDate, { defaultLike: true }),
        tip: isRoad
          ? '陆运进口按到口岸日期，出口按预计发车/过卡日期'
          : '进口按到港申报日期，出口按预计装船/起飞日期',
      },
      {
        id: 'domesticConsignee',
        label: isImport ? '境内收货人' : '境内发货人',
        value: dec.domesticConsignee,
        fieldPath: 'header.domesticConsignee',
        status: resolveStatus('header.domesticConsignee', dec.domesticConsignee, { required: true }),
      },
      {
        id: 'domesticCreditCode',
        label: '18 位统一社会信用代码',
        value: dec.domesticCreditCode,
        fieldPath: 'header.domesticCreditCode',
        status: resolveStatus('header.domesticCreditCode', dec.domesticCreditCode, { required: true }),
        tip: '单一窗口录入 18 位码后会自动带出企业海关编码',
      },
      {
        id: 'overseasConsignor',
        label: isImport ? '境外发货人' : '境外收货人',
        value: dec.overseasConsignor,
        fieldPath: 'header.overseasConsignor',
        status: resolveStatus('header.overseasConsignor', dec.overseasConsignor, { required: true }),
      },
      {
        id: 'consumptionUnit',
        label: isImport ? '消费使用单位' : '生产销售单位',
        value: dec.consumptionUnit || dec.domesticConsignee,
        fieldPath: 'header.consumptionUnit',
        status: dec.consumptionUnit ? 'ready' : 'confirm',
        tip: dec.consumptionUnit ? undefined : '单据未单独列明，自营一般与境内收发货人一致',
      },
      {
        id: 'transportMode',
        label: '运输方式',
        value: dec.transportMode,
        fieldPath: 'header.transportMode',
        status: resolveStatus('header.transportMode', dec.transportMode, { required: true }),
      },
      {
        id: 'vesselName',
        label: isRoad ? '车牌号 / 跨境车次' : isRail ? '班列车次 / 车皮号' : '运输工具名称及航次号',
        value: dec.vesselName,
        fieldPath: 'header.vesselName',
        status: resolveStatus('header.vesselName', dec.vesselName, { required: !isRoad }),
        tip: isRoad ? '填写与电子公路舱单绑定的跨境车牌号（中港车/中越车/中亚卡车）' : undefined,
      },
      {
        id: 'blNo',
        label: isRoad ? '公路舱单 / 载货清单号 / CMR' : isRail ? '国际铁路运单号' : '提运单号',
        value: dec.blNo,
        fieldPath: 'header.blNo',
        status: resolveStatus('header.blNo', dec.blNo, { required: !isRoad }),
        tip: isRoad ? '中港六联单号、公路电子舱单号或 CMR 运单号，部分小口岸无单可核实留空' : undefined,
      },
      {
        id: 'tradeMode',
        label: '监管方式（贸易方式）',
        value: dec.tradeMode,
        fieldPath: 'header.tradeMode',
        status: resolveStatus('header.tradeMode', dec.tradeMode, { defaultLike: true }),
        tip: '常规买卖为「一般贸易 (0110)」',
      },
      {
        id: 'levyNature',
        label: '征免性质',
        value: dec.levyNature,
        fieldPath: 'header.levyNature',
        status: resolveStatus('header.levyNature', dec.levyNature, { defaultLike: true }),
      },
      {
        id: 'contractNo',
        label: '合同协议号',
        value: dec.contractNo,
        fieldPath: 'header.contractNo',
        status: resolveStatus('header.contractNo', dec.contractNo, { required: true }),
      },
      {
        id: 'tradeCountry',
        label: '贸易国（地区）',
        value: dec.tradeCountry || dec.originOrDestCountry,
        fieldPath: 'header.tradeCountry',
        status: resolveStatus('header.tradeCountry', dec.tradeCountry || dec.originOrDestCountry, { required: true }),
      },
      {
        id: 'originOrDestCountry',
        label: isImport ? '启运国（地区）' : '运抵国（地区）',
        value: dec.originOrDestCountry,
        fieldPath: 'header.originOrDestCountry',
        status: resolveStatus('header.originOrDestCountry', dec.originOrDestCountry, { required: true }),
      },
      {
        id: 'portOfLoadingOrDest',
        label: isImport
          ? isRoad
            ? '境外起运口岸 / 启运地'
            : '经停港 / 装货港'
          : isRoad
            ? '境外目的地 / 边境口岸'
            : '指运港',
        value: dec.portOfLoadingOrDest,
        fieldPath: 'header.portOfLoadingOrDest',
        status: resolveStatus('header.portOfLoadingOrDest', dec.portOfLoadingOrDest, { required: true }),
      },
      {
        id: 'incoterm',
        label: '成交方式',
        value: dec.incoterm,
        fieldPath: 'header.incoterm',
        status: resolveStatus('header.incoterm', dec.incoterm, { required: true }),
      },
      {
        id: 'currency',
        label: '币制（参考汇率）',
        value: `${dec.currency}（${dec.exchangeRate}）`,
        copyText: dec.currency,
        fieldPath: 'header.currency',
        status: resolveStatus('header.currency', dec.currency, { required: true }),
      },
      {
        id: 'packages',
        label: '件数',
        value: String(dec.packages || ''),
        fieldPath: 'header.packages',
        status: resolveStatus('header.packages', dec.packages, { required: true }),
      },
      {
        id: 'packageType',
        label: '包装种类',
        value: dec.packageType,
        fieldPath: 'header.packageType',
        status: resolveStatus('header.packageType', dec.packageType, { required: true }),
      },
      {
        id: 'grossWeight',
        label: '毛重 (KG)',
        value: String(dec.grossWeight || ''),
        fieldPath: 'header.grossWeight',
        status: resolveStatus('header.grossWeight', dec.grossWeight, { required: true }),
      },
      {
        id: 'netWeight',
        label: '净重 (KG)',
        value: String(dec.netWeight || ''),
        fieldPath: 'header.netWeight',
        status: resolveStatus('header.netWeight', dec.netWeight, { required: true }),
      },
      {
        id: 'freight',
        label: '运费',
        value:
          dec.freight > 0
            ? `${dec.freightCurrency || dec.currency} / ${dec.freight} / ${feeMarkText(dec.freightMark)}`
            : isImport && dec.incoterm === 'FOB'
              ? ''
              : '无需填报（已含或免填）',
        copyText: dec.freight > 0 ? String(dec.freight) : '',
        fieldPath: 'header.freight',
        status: resolveStatus('header.freight', dec.freight, {
          required: isImport && dec.incoterm === 'FOB',
        }),
        tip:
          isImport && dec.incoterm === 'FOB'
            ? isRoad
              ? '陆运进口 FOB 必填「境外起运地→我国边境口岸」境外段运费'
              : '进口 FOB 必填实际国际运费'
            : undefined,
      },
      {
        id: 'insurance',
        label: '保费',
        value:
          dec.insurance > 0
            ? `${dec.insuranceCurrency || dec.currency} / ${dec.insurance} / ${feeMarkText(dec.insuranceMark)}`
            : isImport && (dec.incoterm === 'FOB' || dec.incoterm === 'CFR')
              ? '未投保可按海关 0.3% 费率(标记1)申报'
              : '无需填报（已含或免填）',
        copyText: dec.insurance > 0 ? String(dec.insurance) : '',
        fieldPath: 'header.insurance',
        status: resolveStatus('header.insurance', dec.insurance, {
          defaultLike: isImport && (dec.incoterm === 'FOB' || dec.incoterm === 'CFR') && dec.insurance <= 0,
        }),
      },
      {
        id: 'containerNo',
        label: isRoad ? '挂车号 / 厢号（选填）' : '集装箱号',
        value: dec.containerNo || '',
        fieldPath: 'header.containerNo',
        status: dec.containerNo ? 'ready' : 'confirm',
        tip: dec.containerNo
          ? undefined
          : isRoad
            ? '陆运普通厢式货车/零担拼车可留空，集装箱拖车再填柜号'
            : '海运整柜请核对提单柜号，拼箱/空运留空',
      },
      {
        id: 'marksAndRemarks',
        label: '标记唛码及备注',
        value: dec.marksAndRemarks || 'N/M',
        fieldPath: 'header.marksAndRemarks',
        status: resolveStatus('header.marksAndRemarks', dec.marksAndRemarks || 'N/M', {
          defaultLike: !dec.marksAndRemarks,
        }),
        tip: dec.packageType.includes('天然木')
          ? '涉及天然木包装，备注请注明「已加施IPPC标识」'
          : undefined,
      },
      {
        id: 'priceConfirms',
        label: '三项价格声明（特殊关系 / 价格影响 / 特许权）',
        value: `${dec.specialRelationshipConfirm ? '是' : '否'} / ${dec.priceImpactConfirm ? '是' : '否'} / ${dec.royaltyConfirm ? '是' : '否'}`,
        copyText: '',
        status: 'confirm',
        tip: '非关联买卖方常规贸易一般均勾选「否」',
      },
    ];
    return rows;
  }, [dec, errorFieldSet, warningFieldSet, isImport, isRoad, isRail]);

  const attachedDocs = useMemo(() => deriveAttachedDocsChecklist(dec), [dec]);

  if (!open) return null;

  const readyCount = headerRows.filter((r) => r.status === 'ready').length;
  const confirmCount = headerRows.filter((r) => r.status === 'confirm').length;
  const missingCount = headerRows.filter((r) => r.status === 'missing').length;

  const copyText = async (key: string, val: string, label: string) => {
    if (!val.trim()) {
      onNotify(`「${label}」当前为空，无需复制`, 'info');
      return;
    }
    const ok = await copyTextReliable(val);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } else {
      onNotify('浏览器未授权剪贴板，请手动选中复制', 'error');
    }
  };

  const copyFullTextGuide = async () => {
    const lines: string[] = [
      `=== 单一窗口照抄底稿（${isImport ? '进口' : '出口'}报关单 · ${dec.internalNo}）===`,
      '',
      '【一、表头栏位】',
      ...headerRows.map((r) => `- ${r.label}：${r.value || '（待补充）'}`),
      '',
      '【二、商品明细】',
      ...dec.items.flatMap((it, i) => [
        `第 ${i + 1} 项：${it.name || '未填品名'} | HS编码：${it.hsCode || '待填'}`,
        `  规格型号：${it.specModel || '待填'}`,
        `  成交数量/单价/总价：${it.qty} ${it.unit} | 单价 ${it.unitPrice} | 总价 ${it.totalPrice} ${it.currency || dec.currency}`,
        `  法定第一数量/单位：${it.legalQty1} ${it.legalUnit1} | 净重：${it.netWeight} KG`,
        `  原产国 / 最终目的国：${it.originCountry || '待填'} -> ${it.destinationCountry || '待填'}`,
        `  参考税率：关税 ${it.mfnDutyRate}% / 增值税 ${it.vatRate}%${(it.consumptionTaxRate || 0) > 0 ? ` / 消费税 ${it.consumptionTaxRate}%` : ''}${it.regulatoryConditions ? ` / 监管条件 ${it.regulatoryConditions}` : ''}`,
      ]),
      '',
      `【三、参考税费测算】完税总价 ¥${taxResult.totalDutiableValueCny.toFixed(2)} | 预计税费合计 ¥${taxResult.totalTax.toFixed(2)}`,
    ];
    await copyText('full_guide', lines.join('\n'), '整单文字底稿');
    onNotify('已复制完整单一窗口文字底稿，可直接发微信或对照录入', 'success');
  };

  const badgeCls = (s: FieldStatus) =>
    s === 'ready'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : s === 'missing'
        ? 'bg-red-50 text-red-700 border-red-200'
        : 'bg-amber-50 text-amber-800 border-amber-200';

  const badgeText = (s: FieldStatus) =>
    s === 'ready' ? '已填好 · 直接抄' : s === 'missing' ? '缺填/报错 · 须补' : '默认/待确认';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2 sm:p-4">
      <div className="w-full max-w-5xl bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[94vh] sm:max-h-[92vh]">
        {/* 顶栏 */}
        <div className="flex items-center justify-between px-3.5 sm:px-5 py-3 sm:py-4 border-b border-slate-200 bg-slate-50 rounded-t-2xl gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0f294a] text-white! flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                单一窗口逐栏照抄底稿 · {isImport ? '进口' : '出口'}报关单（{dec.internalNo}）
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                按中国国际贸易单一窗口真实录入顺序排好，点右侧「复制」直接粘贴进单一窗口，省去手打抄错风险
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 三色准备度总览条 */}
        <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5" /> 可直接照抄 {readyCount} 栏
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              <AlertTriangle className="w-3.5 h-3.5" /> 默认/待扫一眼确认 {confirmCount} 栏
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold border ${
                missingCount > 0 || auditReport.errorCount > 0
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5" /> 缺填或红灯报错 {missingCount} 栏（审单红灯 {auditReport.errorCount} 项）
            </span>
          </div>
          <div className="text-slate-700 font-medium">
            预计完税总价 <strong className="font-mono">¥{taxResult.totalDutiableValueCny.toFixed(2)}</strong> · 预计税费{' '}
            <strong className="font-mono text-blue-700">¥{taxResult.totalTax.toFixed(2)}</strong>
          </div>
        </div>

        {/* 主体内容 */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-5 sm:space-y-6">
          {/* 审单红灯顶部直击提示 */}
          {(auditReport.errorCount > 0 || missingFromAi.length > 0) && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 p-3.5 space-y-2 text-xs">
              <div className="font-bold text-red-800 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" /> 抄单前请先处理以下待补/红灯项（避免单一窗口退单）：
              </div>
              {auditReport.issues
                .filter((i) => i.severity === 'error')
                .map((iss) => (
                  <div key={iss.id} className="flex items-center justify-between gap-2 text-red-800 bg-white/80 px-3 py-1.5 rounded-lg border border-red-100">
                    <span>
                      <strong>{iss.title}</strong>：{iss.message}
                    </span>
                    {iss.fieldPath && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onLocateField(iss.fieldPath!);
                        }}
                        className="text-xs font-semibold text-red-700 hover:underline shrink-0 inline-flex items-center gap-0.5"
                      >
                        去修改 <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              {missingFromAi.length > 0 && (
                <div className="text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                  <strong>原始单据未写明、建议人工核对：</strong>
                  {missingFromAi.join('、')}
                </div>
              )}
            </div>
          )}

          {/* 一、表头逐栏照抄 */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">一、报关单表头（按单一窗口从上到下顺序）</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {headerRows.map((row) => {
                const textToCopy = row.copyText !== undefined ? row.copyText : row.value;
                const isCopied = copiedKey === row.id;
                return (
                  <div
                    key={row.id}
                    className={`rounded-xl border p-3 flex flex-col justify-between gap-1.5 ${
                      row.status === 'missing'
                        ? 'border-red-200 bg-red-50/30'
                        : row.status === 'confirm'
                          ? 'border-amber-200/80 bg-amber-50/20'
                          : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">{row.label}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${badgeCls(row.status)}`}>
                        {badgeText(row.status)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`text-sm font-semibold break-all ${
                          row.value ? 'text-slate-900' : 'text-red-600 italic'
                        }`}
                      >
                        {row.value || '（空 · 需人工补充）'}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {row.id === 'marksAndRemarks' &&
                          dec.packageType.includes('天然木') &&
                          !/IPPC/i.test(dec.marksAndRemarks || '') && (
                            <button
                              type="button"
                              onClick={() => {
                                const cur = (dec.marksAndRemarks || '').trim();
                                const next = cur && cur !== 'N/M' ? `${cur}；已加施IPPC标识` : '已加施IPPC标识';
                                onQuickPatchHeader({ marksAndRemarks: next }, '已一键补全「已加施IPPC标识」并自动保存');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-md whitespace-nowrap"
                            >
                              <Wand2 className="w-3 h-3" /> 补 IPPC 声明
                            </button>
                          )}
                        {row.id === 'consumptionUnit' && !dec.consumptionUnit && dec.domesticConsignee && (
                          <button
                            type="button"
                            onClick={() =>
                              onQuickPatchHeader(
                                { consumptionUnit: dec.domesticConsignee },
                                '已将消费使用/生产销售单位同步为境内收发货人并保存'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md whitespace-nowrap"
                          >
                            <Wand2 className="w-3 h-3" /> 同境内收发货人
                          </button>
                        )}
                        {row.status === 'missing' && row.fieldPath && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onLocateField(row.fieldPath!);
                            }}
                            className="px-2 py-1 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-md"
                          >
                            去补填
                          </button>
                        )}
                        {textToCopy && (
                          <button
                            type="button"
                            onClick={() => void copyText(row.id, textToCopy, row.label)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors ${
                              isCopied
                                ? 'bg-emerald-600 text-white! border-emerald-600'
                                : 'bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border-slate-200'
                            }`}
                          >
                            {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {isCopied ? '已复制' : '复制'}
                          </button>
                        )}
                      </div>
                    </div>
                    {row.tip && <div className="text-xs text-slate-600">{row.tip}</div>}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 二、商品明细逐项照抄 */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              二、商品明细（共 {dec.items.length} 项，高频长字段均支持一键复制）
            </h3>
            {dec.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-red-300 bg-red-50/40 p-6 text-center text-sm text-red-700">
                当前还没有商品明细行，请先上传发票或手动添加商品。
              </div>
            ) : (
              dec.items.map((it, idx) => {
                const specBytes = getUtf8Bytes(it.specModel);
                const hsDigits = (it.hsCode || '').replace(/\D/g, '');
                const code8 = hsDigits.slice(0, 8);
                return (
                  <div key={it.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[#0f294a] text-white! font-mono text-xs font-bold">
                          第 {idx + 1} 项
                        </span>
                        <span className="font-mono font-bold text-blue-700 text-base">
                          {it.hsCode || '待填 10 位 HS 编码'}
                        </span>
                        <span className="font-semibold text-slate-900 text-sm">{it.name || '待填品名'}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {code8.length === 8 && (
                          <a
                            href={`https://www.hsbianma.com/Search?keywords=${code8}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md"
                          >
                            <ExternalLink className="w-3 h-3" /> 查 10 位/监管
                          </a>
                        )}
                        {it.hsCode && (
                          <button
                            type="button"
                            onClick={() => void copyText(`item_hs_${idx}`, it.hsCode, 'HS编码')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md"
                          >
                            {copiedKey === `item_hs_${idx}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            复制 HS 码
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 规范申报规格型号（最容易抄错的一栏，重点高亮+一键复制） */}
                    <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">
                          规范申报规格型号（直接整串贴进单一窗口）
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-mono font-semibold ${
                              specBytes > 255 ? 'text-red-600' : 'text-emerald-700'
                            }`}
                          >
                            {specBytes} / 255 字节
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenSpecModal(idx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md whitespace-nowrap"
                            title="不关闭底稿，就地微调或补齐品牌类型与申报要素并自动保存"
                          >
                            <SlidersHorizontal className="w-3 h-3" /> 拼装/微调要素
                          </button>
                          <button
                            type="button"
                            onClick={() => void copyText(`item_spec_${idx}`, it.specModel, '规格型号')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border ${
                              copiedKey === `item_spec_${idx}`
                                ? 'bg-emerald-600 text-white! border-emerald-600'
                                : 'bg-blue-600 hover:bg-blue-700 text-white! border-blue-600'
                            }`}
                          >
                            {copiedKey === `item_spec_${idx}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {copiedKey === `item_spec_${idx}` ? '已复制' : '复制整串规格型号'}
                          </button>
                        </div>
                      </div>
                      <div className="font-mono text-xs text-slate-900 break-all bg-slate-50 rounded px-2.5 py-2 border border-slate-200">
                        {it.specModel || '（未填写，请返回点击「要素结构化拼装」补齐）'}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                      <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                        <div className="text-slate-600">成交数量 / 单位</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">
                          {it.qty} {it.unit}
                        </div>
                      </div>
                      <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                        <div className="text-slate-600">法定第一数量 / 单位</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">
                          {it.legalQty1} {it.legalUnit1}
                        </div>
                      </div>
                      <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                        <div className="text-slate-600">单价 / 总价</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">
                          {it.unitPrice} / {it.totalPrice} {it.currency || dec.currency}
                        </div>
                      </div>
                      <div className="bg-white rounded-lg border border-slate-200 p-2.5">
                        <div className="text-slate-600">原产国 → 最终目的国</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {it.originCountry || '待填'} → {it.destinationCountry || '待填'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* 三、随附单证清单 */}
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">三、单一窗口需上传的随附单证清单</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {attachedDocs.map((doc) => (
                <div
                  key={doc.code}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      [{doc.code}] {doc.name}
                    </div>
                    <div className="text-slate-600 mt-0.5">{doc.reason}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
                      doc.required
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {doc.required ? '必交' : '按需'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 底部操作栏 */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 rounded-b-2xl flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            提示：首次申报的新品 HS 10 位编码与监管条件请点「查 10 位/监管」核对，核完收录进公司库后下次即可直接照抄。
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void copyFullTextGuide()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
            >
              <Copy className="w-3.5 h-3.5" /> 复制整单文字底稿
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDraftPreview();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" /> 打印标准草单
            </button>
            {onExportXml && (
              <button
                type="button"
                onClick={onExportXml}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white! bg-[#0f294a] hover:bg-blue-900 rounded-lg shadow-xs"
              >
                <FileCode2 className="w-3.5 h-3.5" /> 导出单一窗口 XML（直接导入）
              </button>
            )}
            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white! bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> 导出成套口岸单证包 Excel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

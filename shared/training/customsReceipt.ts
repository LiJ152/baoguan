import { Declaration } from '../types/index.js';
import { CustomsReceipt, GradingReport, SimulatedTaxBill } from '../types/training.js';
import { calculateDeclarationTaxes } from '../tax/taxCalculator.js';

function formatReceiptDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function getEfficiencyLabel(elapsedSeconds?: number, passed = true): string | undefined {
  if (!elapsedSeconds || elapsedSeconds <= 0) return undefined;
  if (!passed) return '未通关（建议对照单据细心核对再交）';
  if (elapsedSeconds <= 120) return '闪电制单（专业老手节奏）';
  if (elapsedSeconds <= 300) return '高效通关（熟练达标）';
  if (elapsedSeconds <= 600) return '稳健核对（细心审单）';
  return '精雕细琢（建议再刷提速）';
}

/**
 * 模拟「中国国际贸易单一窗口」电子申报回执与税款缴款书生成器
 */
export function buildCustomsReceipt(
  declaration: Declaration,
  report: GradingReport,
  elapsedSeconds?: number
): CustomsReceipt {
  const nowIso = report.gradedAt || new Date().toISOString();
  const suffix = nowIso.replace(/\D/g, '').slice(-8);
  const customsOffice = declaration.declarePort || declaration.entryPort || '2200 上海海关';

  const errorIssues = report.auditReport.issues.filter((i) => i.severity === 'error');
  const warningIssues = report.auditReport.issues.filter((i) => i.severity === 'warning');
  const failedCps = report.checkpointResults.filter((c) => !c.passed);

  // 进口单生成模拟税单预览
  let taxBill: SimulatedTaxBill | undefined;
  if (declaration.direction === 'import') {
    const tax = calculateDeclarationTaxes(declaration, {
      allocationMethod: 'value',
      autoEstimateInsurance: true,
    });
    taxBill = {
      billNo: `TAX-${suffix}-${declaration.internalNo.slice(-3) || '001'}`,
      dutiableValueCny: tax.totalDutiableValueCny,
      dutyAmount: tax.totalDuty,
      consumptionTaxAmount: tax.totalConsumptionTax,
      vatAmount: tax.totalVat,
      totalTax: tax.totalTax,
      currencyNote: `${declaration.currency} 计征汇率 ${declaration.exchangeRate}（${declaration.incoterm}）`,
    };
  }

  // 1) 未过及格线 或 存在致命红灯错误 -> 退单通知书
  if (!report.passed || errorIssues.length > 0) {
    const actionItems: string[] = [];
    for (const err of errorIssues.slice(0, 3)) {
      actionItems.push(`【红灯驳回】${err.title}：${err.suggestion}`);
    }
    for (const cp of failedCps.slice(0, 3)) {
      if (actionItems.length < 4) {
        actionItems.push(`【考点未过】${cp.title}（参考：${cp.expectedDisplay}）`);
      }
    }
    return {
      receiptNo: `CUS-RET-${suffix}`,
      status: 'rejected',
      statusTitle: '海关电子审单退单通知书',
      stampText: '退单整改',
      customsOffice,
      processedAt: formatReceiptDate(nowIso),
      elapsedSeconds,
      efficiencyLabel: getEfficiencyLabel(elapsedSeconds, false),
      officialMessage: `报关单（内部号 ${declaration.internalNo}）经电子审单中心逻辑校验未通过，系统已作退单处理。请逐项修改下方驳回项后重新申报。`,
      actionItems,
    };
  }

  // 2) 已过及格线，但存在风险预警词或分数在及格线~89分之间 -> 布控查验 / 补充申报提示
  if (warningIssues.length > 0 || report.score < 90) {
    const actionItems: string[] = [];
    for (const w of warningIssues.slice(0, 3)) {
      actionItems.push(`【布控核查】${w.title}：${w.suggestion}`);
    }
    for (const cp of failedCps.slice(0, 2)) {
      actionItems.push(`【细节待完善】${cp.title} — 可返回修至满分`);
    }
    if (actionItems.length === 0) {
      actionItems.push('电子审单已放行通道，请备齐商业发票、箱单、提单原件以备抽查。');
    }
    return {
      receiptNo: `CUS-CHK-${suffix}`,
      status: 'inspection',
      statusTitle: '审单通过 · 触发重点布控查验提示',
      stampText: '布控核查',
      customsOffice,
      processedAt: formatReceiptDate(nowIso),
      elapsedSeconds,
      efficiencyLabel: getEfficiencyLabel(elapsedSeconds, true),
      officialMessage: `报关单已通过电子审单（得分 ${report.score} 分），但命中海关现场查验/风险布控关注项。真实现场需提前备齐对应证明文件，以免查验滞港。`,
      actionItems,
      taxBill,
    };
  }

  // 3) >= 90 分且 0 红灯 0 预警 -> 海关放行结关！
  return {
    receiptNo: `CUS-REL-${suffix}`,
    status: 'released',
    statusTitle: '海关电子审单通过 · 准予放行结关',
    stampText: '海关放行',
    customsOffice,
    processedAt: formatReceiptDate(nowIso),
    elapsedSeconds,
    efficiencyLabel: getEfficiencyLabel(elapsedSeconds),
    officialMessage:
      declaration.direction === 'import'
        ? `恭喜！报关单各项单证勾稽、规范申报与合规风控全部合格，海关已生成《模拟进口税款缴款书》，缴税核销后即可提货放行。`
        : `恭喜！出口报关单经电子审单中心审核无误，已发送运抵放行指令，货物准予装船离境并可按规办理出口退税。`,
    actionItems: [
      '全部关键考点与 22 条海关审单硬规则零报错通过',
      declaration.direction === 'import'
        ? '已自动生成下方《海关进口税款模拟缴款书》，建议核对完税价与税额构成'
        : '建议导出「单一窗口草单」留档，作为退税与关务复盘凭证',
    ],
    taxBill,
  };
}

import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { runDeclarationAudit } from '../shared/rules/auditEngine.js';
import { calculateDeclarationTaxes } from '../shared/tax/taxCalculator.js';
import { INITIAL_DECLARATIONS } from '../server/db/seedData.js';
import { exportDeclarationExcel } from '../server/services/exporter/excelExporter.js';
import { exportSingleWindowXml } from '../server/services/exporter/singleWindowXmlExporter.js';
import { Declaration, normalizePackageType } from '../shared/types/index.js';
import {
  enrichExtractedItemsWithCatalog,
  filterAndDedupAiIssues,
} from '../server/services/ai/aiService.js';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('海关审单硬规则引擎 (auditEngine)', () => {
  it('合规的出口演示单应通过全部红灯阻断规则', () => {
    const expDec = clone(INITIAL_DECLARATIONS[1]);
    const report = runDeclarationAudit(expDec);
    expect(report.passed).toBe(true);
    expect(report.errorCount).toBe(0);
    // 锂电池模组应触发带电/危险品查验预警
    expect(report.issues.some((i) => i.code.startsWith('RISK_BATTERY_DANGEROUS'))).toBe(true);
  });

  it('进口演示单应精准识别单单不一致、单价金额误差、FOB缺保费及木箱风险', () => {
    const impDec = clone(INITIAL_DECLARATIONS[0]);
    const report = runDeclarationAudit(impDec);
    expect(report.passed).toBe(false);
    expect(report.errorCount).toBeGreaterThanOrEqual(3);

    const codes = report.issues.map((i) => i.code);
    expect(codes).toContain('ITEM_AMT_MISMATCH_1'); // 20*315 != 6350
    expect(codes).toContain('CC_INVOICE_AMOUNT_DIFF'); // 22750 vs 22700
    expect(codes).toContain('CC_GW_MISMATCH'); // 685 vs 箱单/提单 690（聚合为 1 条不重复轰炸）
    expect(report.issues.filter((i) => i.code.startsWith('CC_GW_')).length).toBe(1);
    expect(codes).toContain('INCOTERM_IMP_FOB_NO_INS'); // FOB 漏填保费
    expect(codes).toContain('HDR_WOOD_NO_IPPC'); // 天然木箱未注明 IPPC
  });

  it('毛重小于净重、非10位HS编码及规范申报超255字节应触发红灯', () => {
    const dec: Declaration = clone(INITIAL_DECLARATIONS[1]);
    dec.grossWeight = 100;
    dec.netWeight = 150;
    dec.items[0].hsCode = '85044030'; // 只有 8 位
    dec.items[0].specModel = '规范申报要素测试|'.repeat(30); // 超 255 字节

    const report = runDeclarationAudit(dec);
    const codes = report.issues.map((i) => i.code);
    expect(codes).toContain('WT_GROSS_LT_NET');
    expect(codes).toContain('ITEM_HS_FORMAT_0');
    expect(codes).toContain('ITEM_SPEC_TOO_LONG_0');
  });
});

describe('完税价格与综合税费计算引擎 (taxCalculator)', () => {
  it('准确计算进口 FOB + 运费 + 0.3% 自动估算保费的关税与增值税', () => {
    const dec = clone(INITIAL_DECLARATIONS[0]);
    dec.currency = 'USD';
    dec.exchangeRate = 7.0;
    dec.incoterm = 'FOB';
    dec.freight = 1000;
    dec.freightCurrency = 'USD';
    dec.freightMark = '3';
    dec.insurance = 0;
    dec.items = [
      {
        ...dec.items[0],
        qty: 10,
        unitPrice: 1000,
        totalPrice: 10000,
        netWeight: 100,
        mfnDutyRate: 10,
        vatRate: 13,
        consumptionTaxMode: 'none',
        consumptionTaxRate: 0,
      },
    ];

    const res = calculateDeclarationTaxes(dec, { autoEstimateInsurance: true });
    // 货值 70000 + 运费 7000 = 77000；保费 77000 * 0.003 = 231；完税价 = 77231
    expect(res.totalGoodsValueCny).toBe(70000);
    expect(res.totalFreightCny).toBe(7000);
    expect(res.totalInsuranceCny).toBe(231);
    expect(res.totalDutiableValueCny).toBe(77231);
    // 关税 77231 * 0.1 = 7723.1
    expect(res.totalDuty).toBe(7723.1);
    // 增值税 (77231 + 7723.1) * 0.13 = 11044.03
    expect(res.totalVat).toBe(11044.03);
    expect(res.totalTax).toBe(18767.13);
  });

  it('准确计算含从价消费税商品（如进口红酒 14% 关税 + 10% 消费税 + 13% 增值税）', () => {
    const dec = clone(INITIAL_DECLARATIONS[0]);
    dec.currency = 'CNY';
    dec.exchangeRate = 1;
    dec.incoterm = 'CIF';
    dec.freight = 0;
    dec.insurance = 0;
    dec.items = [
      {
        ...dec.items[0],
        qty: 100,
        unitPrice: 100,
        totalPrice: 10000,
        mfnDutyRate: 14,
        vatRate: 13,
        consumptionTaxMode: 'ad_valorem',
        consumptionTaxRate: 10,
      },
    ];

    const res = calculateDeclarationTaxes(dec);
    // 完税价 10000，关税 1400
    // 组成计税价格 = (10000 + 1400) / (1 - 0.1) = 12666.6667，消费税 = 1266.67
    // 增值税 = (10000 + 1400 + 1266.67) * 0.13 = 1646.67
    expect(res.totalDuty).toBe(1400);
    expect(res.totalConsumptionTax).toBe(1266.67);
    expect(res.totalVat).toBe(1646.67);
    expect(res.totalTax).toBe(4313.34);
  });
});

describe('成套口岸单证包 Excel 导出 (excelExporter)', () => {
  it('生成包含表头、商品明细、商业发票、装箱单与审单报告 5 个工作表的合法 xlsx 文件', async () => {
    const dec = clone(INITIAL_DECLARATIONS[0]);
    const buf = await exportDeclarationExcel(dec);
    expect(buf.byteLength).toBeGreaterThan(5000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const sheetNames = wb.worksheets.map((s) => s.name);
    expect(sheetNames).toEqual([
      '报关单表头',
      '商品明细（单一窗口导入）',
      '商业发票 (Invoice)',
      '装箱单 (Packing List)',
      '审单与税费核对报告',
    ]);
    expect(wb.getWorksheet('商品明细（单一窗口导入）')?.rowCount).toBe(3); // 标题行 + 2项商品
  });
});

describe('单一窗口标准 XML 导入报文导出 (singleWindowXmlExporter)', () => {
  it('准确映射公路运输(4)、边境小额(0139)、出口标记(E)并安全转义 XML 特殊字符', () => {
    const dec = clone(INITIAL_DECLARATIONS[1]);
    dec.transportMode = '公路运输';
    dec.tradeMode = '边境小额贸易(0139)';
    dec.overseasConsignor = 'VIETNAM A & B TRADING <CO.>';
    const xml = exportSingleWindowXml(dec);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<IEFlag>E</IEFlag>');
    expect(xml).toContain('<TrafMode>4</TrafMode>');
    expect(xml).toContain('<TradeMode>0139</TradeMode>');
    expect(xml).toContain('VIETNAM A &amp; B TRADING &lt;CO.&gt;');
    expect(xml).toContain('<DecLists>');
    expect(xml).toContain('<CodeTS>');
  });
});

describe('AI 识单 2026 税则库兜底自动补全 HS 码与退税率 (enrichExtractedItemsWithCatalog)', () => {
  it('当 AI 未返回 HS 编码时自动按品名命中 2026 全量税则库补回 10 位参考码与出口退税率', () => {
    const enriched = enrichExtractedItemsWithCatalog([
      {
        name: '锂离子蓄电池',
        enName: 'Lithium-ion battery',
        qty: 20,
        unit: '套',
        unitPrice: 500,
        totalPrice: 10000,
      },
    ]);
    expect(enriched.length).toBe(1);
    expect(enriched[0].hsCode).toMatch(/^\d{10}$/);
    expect(enriched[0].hsCode?.startsWith('850760')).toBe(true);
    expect(enriched[0].legalUnit1).toBeTruthy();
    expect(typeof enriched[0].exportRebateRate).toBe('number');
  });
});

describe('包装种类归一化 (normalizePackageType)', () => {
  it('将 AI 提取的常见中英文包装描述映射为海关标准枚举，避免下拉错位', () => {
    expect(normalizePackageType('木箱')).toBe('天然木箱');
    expect(normalizePackageType('5 WOODEN CASES')).toBe('天然木箱');
    expect(normalizePackageType('胶合板箱')).toBe('胶合板/再生木箱');
    expect(normalizePackageType('PLYWOOD CASE')).toBe('胶合板/再生木箱');
    expect(normalizePackageType('纸箱')).toBe('纸制或纤维板制盒/箱');
    expect(normalizePackageType('CARTONS')).toBe('纸制或纤维板制盒/箱');
    expect(normalizePackageType('托盘')).toBe('天然木托盘');
    expect(normalizePackageType('天然木箱')).toBe('天然木箱');
    expect(normalizePackageType('')).toBe('');
  });
});

describe('AI 深度复核去重与防误判 (filterAndDedupAiIssues)', () => {
  it('拦截把进口标准要素 3:不适用于进口报关单 判错的幻觉，并去重本地规则已查出的保费问题', () => {
    const impDec = clone(INITIAL_DECLARATIONS[0]);
    const ruleReport = runDeclarationAudit(impDec);
    const cleaned = filterAndDedupAiIssues(
      [
        {
          severity: 'error',
          category: '规范申报',
          title: '[AI复核] 规格型号含矛盾申报要素',
          message: '两项商品申报“3:不适用于进口报关单”，与进口报关单类型矛盾。',
          suggestion: '删除“3:不适用于进口报关单”。',
          itemNo: 1,
        },
        {
          severity: 'warning',
          category: '成交运保',
          title: '[AI复核] FOB进口未申报保险费',
          message: '成交方式为FOB但保险费为0。',
          suggestion: '补报保费。',
        },
        {
          severity: 'warning',
          category: '查验风险',
          title: '[AI复核] 备注含加急查验放行表述',
          message: '备注栏“请加急查验放行”属于非规范请求。',
          suggestion: '删除非规范表述。',
        },
      ],
      ruleReport.issues,
      impDec
    );

    expect(cleaned.length).toBe(1);
    expect(cleaned[0].title).toBe('备注含加急查验放行表述');
    expect(cleaned[0].fieldPath).toBe('header.marksAndRemarks');
  });
});

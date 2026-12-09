import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  allocateNetWeight,
  buildRoadHandoverSummary,
  fixPriceRoundingDiff,
  mergeDuplicateItems,
  parseTabularItemsPaste,
  splitDeclarationByCustomsLimit,
} from '../shared/utils/itemTools.js';
import { runDeclarationAudit } from '../shared/rules/auditEngine.js';
import { INITIAL_DECLARATIONS } from '../server/db/seedData.js';
import {
  archiveDeclarationToHsLibrary,
  searchHsLibrary,
} from '../server/db/database.js';
import {
  exportFactoryInvoiceNoticeExcel,
  exportMonthlyLedgerExcel,
} from '../server/services/exporter/excelExporter.js';
import { Declaration, DeclarationItem, HsLibraryEntry } from '../shared/types/index.js';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('熟手杂货清洗与一键凑平工具箱 (itemTools)', () => {
  it('合并同类商品项并按加权平均重算单价与总净重', () => {
    const baseItem = clone(INITIAL_DECLARATIONS[1].items[0]);
    const itemA: DeclarationItem = {
      ...baseItem,
      id: 'a',
      itemNo: 1,
      qty: 10,
      unitPrice: 100,
      totalPrice: 1000,
      netWeight: 50,
      legalQty1: 10,
    };
    const itemB: DeclarationItem = {
      ...baseItem,
      id: 'b',
      itemNo: 2,
      qty: 30,
      unitPrice: 120,
      totalPrice: 3600,
      netWeight: 150,
      legalQty1: 30,
    };

    const { items, mergedCount } = mergeDuplicateItems([itemA, itemB]);
    expect(mergedCount).toBe(1);
    expect(items.length).toBe(1);
    expect(items[0].qty).toBe(40);
    expect(items[0].totalPrice).toBe(4600);
    expect(items[0].unitPrice).toBe(115);
    expect(items[0].netWeight).toBe(200);
  });

  it('按货值精准分摊总净重并消除四舍五入尾差（合计严格等于表头总净重）', () => {
    const base = clone(INITIAL_DECLARATIONS[1].items[0]);
    const items: DeclarationItem[] = [
      { ...base, id: '1', itemNo: 1, totalPrice: 100, legalUnit1: '千克', netWeight: 0 },
      { ...base, id: '2', itemNo: 2, totalPrice: 100, legalUnit1: '千克', netWeight: 0 },
      { ...base, id: '3', itemNo: 3, totalPrice: 100, legalUnit1: '个', netWeight: 0 },
    ];
    const res = allocateNetWeight(items, 100, 'value');
    const sumNet = Math.round(res.reduce((s, i) => s + i.netWeight, 0) * 100) / 100;
    expect(sumNet).toBe(100);
    expect(res[0].legalQty1).toBe(res[0].netWeight);
  });

  it('以商业发票总价为锚一键拉平 0.01~0.5 金额尾差', () => {
    const base = clone(INITIAL_DECLARATIONS[0].items[0]);
    const skewed: DeclarationItem = {
      ...base,
      qty: 3,
      unitPrice: 33.33,
      totalPrice: 100,
    };
    const { items, fixedCount } = fixPriceRoundingDiff([skewed], 'keep_total');
    expect(fixedCount).toBe(1);
    expect(items[0].unitPrice).toBe(33.3333);
    expect(Math.abs(items[0].qty * items[0].unitPrice - items[0].totalPrice)).toBeLessThan(0.01);
  });

  it('超过 50 项商品时一键拆分为主单 + 续单且项数与总件重守恒', () => {
    const dec = clone(INITIAL_DECLARATIONS[1]);
    const templateItem = dec.items[0];
    dec.packages = 130;
    dec.grossWeight = 1300;
    dec.netWeight = 650;
    dec.items = Array.from({ length: 65 }, (_, i) => ({
      ...templateItem,
      id: `bulk-${i}`,
      itemNo: i + 1,
      name: `陆运配件-${i + 1}`,
      netWeight: 10,
      totalPrice: 100,
    }));

    const parts = splitDeclarationByCustomsLimit(dec, 50);
    expect(parts.length).toBe(2);
    expect(parts[0].items.length).toBe(50);
    expect(parts[1].items.length).toBe(15);
    expect(parts[0].internalNo.endsWith('-P1')).toBe(true);
    expect(parts[1].internalNo.endsWith('-P2')).toBe(true);
    expect(parts[0].packages + parts[1].packages).toBe(130);
    expect(parts[0].netWeight + parts[1].netWeight).toBe(650);
  });

  it('支持直接粘贴 Excel 多行商品并自动跳过表头和合计行', () => {
    const paste = [
      '品名\tHS编码\t规格型号\t数量\t单位\t单价\t总价\t净重',
      '不锈钢法兰盘\t7307210000\t304不锈钢|工业用\t200\t个\t12.5\t2500\t180',
      '精密伺服电机\t8501520000\t交流伺服|750W\t10\t台\t320\t3200\t65',
      '合计\t\t\t210\t\t\t5700\t245',
    ].join('\n');

    const items = parseTabularItemsPaste(paste, {
      currency: 'USD',
      originCountry: '中国',
      destinationCountry: '越南',
      startItemNo: 1,
    });
    expect(items.length).toBe(2);
    expect(items[0].hsCode).toBe('7307210000');
    expect(items[0].totalPrice).toBe(2500);
    expect(items[1].netWeight).toBe(65);
  });

  it('生成发给车行/口岸报关行的标准陆运微信交接摘要', () => {
    const dec = clone(INITIAL_DECLARATIONS[1]);
    dec.transportMode = '公路运输';
    dec.entryPort = '7207 友谊关海关';
    dec.vesselName = '桂A66888';
    dec.blNo = 'CMR-20261209';
    const text = buildRoadHandoverSummary(dec);
    expect(text).toContain('陆运出口报关交接单');
    expect(text).toContain('7207 友谊关海关');
    expect(text).toContain('桂A66888');
    expect(text).toContain('CMR-20261209');
  });
});

describe('熟手隐性风控规则与公司私库沉淀', () => {
  it('准确触发超 50 项红灯、异常公斤单价黄灯与历史单价 ±25% 波动审价预警', () => {
    const dec = clone(INITIAL_DECLARATIONS[1]);
    const templateItem = dec.items[0];
    dec.items = Array.from({ length: 51 }, (_, i) => ({
      ...templateItem,
      id: `r-${i}`,
      itemNo: i + 1,
      name: i === 0 ? '工业储能锂电池模组' : `常规配件-${i}`,
      unitPrice: i === 0 ? 100 : 50,
      qty: 1,
      totalPrice: i === 0 ? 100 : 50,
      netWeight: i === 1 ? 5000 : 10, // 第 2 项公斤单价仅 ~0.07 元/KG
    }));

    const mockLib: HsLibraryEntry[] = [
      {
        id: 'hs-hist-1',
        hsCode: templateItem.hsCode,
        name: '工业储能锂电池模组',
        keywords: '',
        mfnDutyRate: 0,
        generalDutyRate: 0,
        vatRate: 13,
        consumptionTaxRate: 0,
        regulatoryConditions: '',
        quarantineCategories: '',
        legalUnit1: '个',
        declarationElements: [],
        lastUnitPrice: 200, // 本次 100 较历史 200 偏低 50%
        lastCurrency: dec.currency,
        usageCount: 5,
        updatedAt: new Date().toISOString(),
      },
    ];

    const report = runDeclarationAudit(dec, { hsLibrary: mockLib });
    const codes = report.issues.map((i) => i.code);
    expect(codes).toContain('OVER_50_ITEMS');
    expect(codes.some((c) => c.startsWith('ABNORMAL_KG_PRICE_LOW'))).toBe(true);
    expect(codes.some((c) => c.startsWith('PRICE_DEVIATION_WARN'))).toBe(true);
  });

  it('一键归档报关单商品沉淀进公司共享品名库并记住规范申报要素与历史单价', () => {
    const dec = clone(INITIAL_DECLARATIONS[1]);
    const uniqueName = `熟手测试专用品名_${Date.now()}`;
    dec.overseasConsignor = 'VIETNAM PARTNER LTD';
    dec.items[0].name = uniqueName;
    dec.items[0].hsCode = '8507600090';
    dec.items[0].unitPrice = 468.5;
    dec.items[0].specModel = '4:境外品牌(其他)|1:不享惠|工业储能用|锂离子|12V';

    const res1 = archiveDeclarationToHsLibrary(dec);
    expect(res1.createdCount).toBe(1);

    const found = searchHsLibrary(uniqueName);
    expect(found.length).toBeGreaterThanOrEqual(1);
    expect(found[0].defaultSpecModel).toContain('工业储能用');
    expect(found[0].lastUnitPrice).toBe(468.5);
    expect(found[0].customerTag).toBe('VIETNAM PARTNER LTD');

    // 再次归档应全部原位更新而非重复建行
    dec.items[0].unitPrice = 499;
    const res2 = archiveDeclarationToHsLibrary(dec);
    expect(res2.createdCount).toBe(0);
    expect(res2.updatedCount).toBe(dec.items.length);
    const found2 = searchHsLibrary(uniqueName);
    expect(found2.length).toBe(1);
    expect(found2[0].lastUnitPrice).toBe(499);
  });

  it('成功导出《工厂开票通知单》与《月度报关汇总对账表》合法 Excel 文件', async () => {
    const dec: Declaration = clone(INITIAL_DECLARATIONS[1]);
    dec.items[0].exportRebateRate = 9;

    const invBuf = await exportFactoryInvoiceNoticeExcel(dec);
    expect(invBuf.byteLength).toBeGreaterThan(4000);
    const wb1 = new ExcelJS.Workbook();
    await wb1.xlsx.load(invBuf as unknown as ArrayBuffer);
    expect(wb1.worksheets.map((s) => s.name)).toEqual(['工厂开票通知单（退税核对）']);

    const ledgerBuf = await exportMonthlyLedgerExcel([dec], '2026-12');
    expect(ledgerBuf.byteLength).toBeGreaterThan(4000);
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(ledgerBuf as unknown as ArrayBuffer);
    expect(wb2.worksheets.map((s) => s.name)).toEqual(['月度报关业务明细', '按客户对账汇总']);
  });
});

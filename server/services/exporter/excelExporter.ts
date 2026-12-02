import ExcelJS from 'exceljs';
import { Declaration } from '../../../shared/types/index.js';
import { runDeclarationAudit } from '../../../shared/rules/auditEngine.js';
import { calculateDeclarationTaxes } from '../../../shared/tax/taxCalculator.js';

/**
 * 生成《单一窗口标准导入模板 & 审单核对报告》Excel Buffer
 */
export async function exportDeclarationExcel(declaration: Declaration): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = '通关助手 - 海关报关员 AI 辅助工具';
  wb.created = new Date();

  const audit = runDeclarationAudit(declaration);
  const tax = calculateDeclarationTaxes(declaration, { autoEstimateInsurance: true });

  const headerFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A5F' },
  };
  const headerFont: Partial<ExcelJS.Font> = {
    bold: true,
    color: { argb: 'FFFFFFFF' },
    size: 11,
  };

  // ========================================================
  // Sheet 1: 报关单表头（单一窗口导入参考）
  // ========================================================
  const wsHeader = wb.addWorksheet('报关单表头');
  wsHeader.columns = [
    { header: '单一窗口字段名', key: 'field', width: 24 },
    { header: '申报内容', key: 'value', width: 42 },
    { header: '字段说明', key: 'note', width: 32 },
  ];
  wsHeader.getRow(1).eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  const dirLabel = declaration.direction === 'import' ? '进口货物报关单' : '出口货物报关单';
  const headerRows: Array<[string, string | number, string]> = [
    ['业务类型', dirLabel, '进口 / 出口'],
    ['内部业务编号', declaration.internalNo, '报关行内部归档号'],
    ['进/出境关别', declaration.entryPort, ''],
    ['申报地海关', declaration.declarePort, ''],
    ['进/出口日期', declaration.importExportDate, 'YYYY-MM-DD'],
    ['申报日期', declaration.declareDate, 'YYYY-MM-DD'],
    ['境内收发货人', declaration.domesticConsignee, `信用代码: ${declaration.domesticCreditCode || '-'}`],
    ['境外收发货人', declaration.overseasConsignor, ''],
    ['消费使用/生产销售单位', declaration.consumptionUnit, ''],
    ['运输方式', declaration.transportMode, ''],
    ['运输工具名称及航次', declaration.vesselName, ''],
    ['提运单号', declaration.blNo, '须与舱单完全一致'],
    ['监管方式', declaration.tradeMode, ''],
    ['征免性质', declaration.levyNature, ''],
    ['合同协议号', declaration.contractNo, ''],
    ['贸易国(地区)', declaration.tradeCountry, ''],
    [declaration.direction === 'import' ? '启运国(地区)' : '运抵国(地区)', declaration.originOrDestCountry, ''],
    [declaration.direction === 'import' ? '经停港/装货港' : '指运港', declaration.portOfLoadingOrDest, ''],
    ['成交方式', declaration.incoterm, ''],
    ['币制', declaration.currency, `核算汇率: ${declaration.exchangeRate}`],
    ['件数', declaration.packages, ''],
    ['包装种类', declaration.packageType, ''],
    ['毛重(千克)', declaration.grossWeight, ''],
    ['净重(千克)', declaration.netWeight, ''],
    ['运费', `${declaration.freight} (${declaration.freightCurrency}, 标记:${declaration.freightMark})`, '标记:1率/2单价/3总价'],
    ['保费', `${declaration.insurance} (${declaration.insuranceCurrency}, 标记:${declaration.insuranceMark})`, '标记:1率/2单价/3总价'],
    ['杂费', `${declaration.otherFee} (${declaration.otherFeeCurrency}, 标记:${declaration.otherFeeMark})`, ''],
    ['集装箱号', declaration.containerNo, ''],
    ['标记唛码及备注', declaration.marksAndRemarks, ''],
    ['特殊关系确认', declaration.specialRelationshipConfirm ? '是' : '否', ''],
    ['价格影响确认', declaration.priceImpactConfirm ? '是' : '否', ''],
    ['支付特许权使用费确认', declaration.royaltyConfirm ? '是' : '否', ''],
  ];

  headerRows.forEach(([field, value, note]) => {
    wsHeader.addRow({ field, value, note });
  });

  // ========================================================
  // Sheet 2: 商品明细（单一窗口批量导入模板格式）
  // ========================================================
  const wsItems = wb.addWorksheet('商品明细（单一窗口导入）');
  wsItems.columns = [
    { header: '项号', key: 'itemNo', width: 8 },
    { header: '商品编号(HS编码)', key: 'hsCode', width: 16 },
    { header: '商品名称', key: 'name', width: 24 },
    { header: '规格型号(规范申报要素)', key: 'specModel', width: 52 },
    { header: '成交数量', key: 'qty', width: 12 },
    { header: '成交单位', key: 'unit', width: 10 },
    { header: '单价', key: 'unitPrice', width: 12 },
    { header: '总价', key: 'totalPrice', width: 14 },
    { header: '币制', key: 'currency', width: 8 },
    { header: '法定第一数量', key: 'legalQty1', width: 14 },
    { header: '法定第一单位', key: 'legalUnit1', width: 12 },
    { header: '法定第二数量', key: 'legalQty2', width: 14 },
    { header: '法定第二单位', key: 'legalUnit2', width: 12 },
    { header: '净重(KG)', key: 'netWeight', width: 12 },
    { header: '原产国(地区)', key: 'originCountry', width: 14 },
    { header: '最终目的国(地区)', key: 'destinationCountry', width: 16 },
    { header: '征免方式', key: 'dutyMode', width: 14 },
    { header: '监管条件', key: 'regulatoryConditions', width: 12 },
  ];
  wsItems.getRow(1).eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  for (const item of declaration.items) {
    wsItems.addRow({
      itemNo: item.itemNo,
      hsCode: item.hsCode,
      name: item.name,
      specModel: item.specModel,
      qty: item.qty,
      unit: item.unit,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
      currency: item.currency || declaration.currency,
      legalQty1: item.legalQty1,
      legalUnit1: item.legalUnit1,
      legalQty2: item.legalQty2 || '',
      legalUnit2: item.legalUnit2 || '',
      netWeight: item.netWeight,
      originCountry: item.originCountry,
      destinationCountry: item.destinationCountry,
      dutyMode: item.dutyMode || '照章征税',
      regulatoryConditions: item.regulatoryConditions || '',
    });
  }

  // ========================================================
  // Sheet 3: 审单与税费测算报告
  // ========================================================
  const wsAudit = wb.addWorksheet('审单与税费核对报告');
  wsAudit.columns = [
    { header: '严重级别 / 项目', key: 'col1', width: 18 },
    { header: '类别 / 数值', key: 'col2', width: 20 },
    { header: '问题标题 / 明细', key: 'col3', width: 34 },
    { header: '具体说明与修复建议', key: 'col4', width: 64 },
  ];
  wsAudit.getRow(1).eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  wsAudit.addRow({
    col1: '审单健康分',
    col2: `${audit.score} 分`,
    col3: audit.passed ? '通过（无阻断红灯）' : `未通过（发现 ${audit.errorCount} 项必改错误）`,
    col4: `红灯 ${audit.errorCount} 项 | 黄灯 ${audit.warningCount} 项 | 提示 ${audit.infoCount} 项`,
  });

  for (const issue of audit.issues) {
    const row = wsAudit.addRow({
      col1: issue.severity === 'error' ? '红灯（必改）' : issue.severity === 'warning' ? '黄灯（预警）' : '蓝灯（建议）',
      col2: issue.category,
      col3: issue.title,
      col4: `${issue.message} 建议：${issue.suggestion}`,
    });
    const color =
      issue.severity === 'error' ? 'FFFEE2E2' : issue.severity === 'warning' ? 'FFFEF3C7' : 'FFE0F2FE';
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
  }

  wsAudit.addRow({});
  wsAudit.addRow({
    col1: '税费测算汇总',
    col2: `汇率 ${tax.exchangeRate}`,
    col3: `总完税价格：¥${tax.totalDutiableValueCny.toFixed(2)}`,
    col4: `关税 ¥${tax.totalDuty.toFixed(2)} | 消费税 ¥${tax.totalConsumptionTax.toFixed(2)} | 增值税 ¥${tax.totalVat.toFixed(2)} | 税费合计 ¥${tax.totalTax.toFixed(2)} (综合税负 ${tax.comprehensiveTaxRate}%)`,
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

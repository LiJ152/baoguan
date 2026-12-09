import ExcelJS from 'exceljs';
import { Declaration } from '../../../shared/types/index.js';
import { runDeclarationAudit } from '../../../shared/rules/auditEngine.js';
import { calculateDeclarationTaxes } from '../../../shared/tax/taxCalculator.js';

/**
 * 生成《成套口岸报关单证包 & 单一窗口导入模板》5 合 1 Excel Buffer：
 * 1. 报关单表头（适配陆运/铁路/海运/空运字段说明）
 * 2. 商品明细（单一窗口导入，含出口退税率与预计出口退税额）
 * 3. 商业发票 (Commercial Invoice) — 可直接打印或发给陆路口岸报关行
 * 4. 装箱单 (Packing List) — 可直接打印或发给车队/口岸报关行
 * 5. 审单与税费核对报告（出口模式附退税开票核对要点）
 */
export async function exportDeclarationExcel(declaration: Declaration): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = '通关学院 - 陆运与全场景海关报关实操平台';
  wb.created = new Date();

  const audit = runDeclarationAudit(declaration);
  const tax = calculateDeclarationTaxes(declaration, { autoEstimateInsurance: true });
  const isExport = declaration.direction === 'export';
  const isRoad = (declaration.transportMode || '').includes('公路');
  const isRail = (declaration.transportMode || '').includes('铁路');

  const headerFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A5F' },
  };
  const subHeaderFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1F5F9' },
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
    { header: '单一窗口字段名', key: 'field', width: 26 },
    { header: '申报内容', key: 'value', width: 44 },
    { header: '字段说明', key: 'note', width: 34 },
  ];
  wsHeader.getRow(1).eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  const dirLabel = isExport ? '出口货物报关单' : '进口货物报关单';
  const headerRows: Array<[string, string | number, string]> = [
    ['业务类型', dirLabel, '进口 / 出口'],
    ['内部业务编号', declaration.internalNo, '报关行内部归档号'],
    [isExport ? '出境关别' : '进境关别', declaration.entryPort, isRoad ? '如皇岗/莲塘/友谊关/霍尔果斯等陆路口岸' : ''],
    ['申报地海关', declaration.declarePort, ''],
    [isExport ? '出口日期' : '进口日期', declaration.importExportDate, isRoad ? '预计过卡/发车日期 (YYYY-MM-DD)' : 'YYYY-MM-DD'],
    ['申报日期', declaration.declareDate, 'YYYY-MM-DD'],
    [isExport ? '境内发货人' : '境内收货人', declaration.domesticConsignee, `信用代码: ${declaration.domesticCreditCode || '-'}`],
    [isExport ? '境外收货人' : '境外发货人', declaration.overseasConsignor, ''],
    [isExport ? '生产销售单位' : '消费使用单位', declaration.consumptionUnit, isExport ? '退税主体须与开票工厂/外贸公司核对一致' : ''],
    ['运输方式', declaration.transportMode, '公路运输=4 / 铁路=3 / 水路=2 / 航空=5'],
    [
      isRoad ? '车牌号 / 跨境车次' : isRail ? '班列车次 / 车皮号' : '运输工具名称及航次',
      declaration.vesselName,
      isRoad ? '须与电子公路舱单绑定的车牌号完全一致' : '',
    ],
    [
      isRoad ? '公路舱单 / 载货清单号 / CMR' : isRail ? '国际铁路运单号' : '提运单号',
      declaration.blNo,
      isRoad ? '中港六联单号、公路电子舱单号或 CMR 运单号' : '须与舱单完全一致',
    ],
    ['监管方式', declaration.tradeMode, '一般贸易0110 / 边境小额0139 / 市场采购1039 / 9710 等'],
    ['征免性质', declaration.levyNature, ''],
    ['合同协议号', declaration.contractNo, ''],
    ['贸易国(地区)', declaration.tradeCountry, ''],
    [isExport ? '运抵国(地区)' : '启运国(地区)', declaration.originOrDestCountry, ''],
    [
      isExport
        ? isRoad
          ? '境外目的地 / 口岸'
          : '指运港'
        : isRoad
          ? '境外起运口岸'
          : '经停港/装货港',
      declaration.portOfLoadingOrDest,
      '',
    ],
    ['成交方式', declaration.incoterm, ''],
    ['币制', declaration.currency, `核算汇率: ${declaration.exchangeRate}`],
    ['件数', declaration.packages, ''],
    ['包装种类', declaration.packageType, ''],
    ['毛重(千克)', declaration.grossWeight, '须与实际过磅及舱单一致'],
    ['净重(千克)', declaration.netWeight, '须等于商品明细净重之和'],
    ['运费', `${declaration.freight} (${declaration.freightCurrency}, 标记:${declaration.freightMark})`, '标记:1率/2单价/3总价'],
    ['保费', `${declaration.insurance} (${declaration.insuranceCurrency}, 标记:${declaration.insuranceMark})`, '标记:1率/2单价/3总价'],
    ['杂费', `${declaration.otherFee} (${declaration.otherFeeCurrency}, 标记:${declaration.otherFeeMark})`, ''],
    [isRoad ? '挂车号 / 厢号（如有）' : '集装箱号', declaration.containerNo, isRoad ? '普通厢式货车/零担可留空' : ''],
    ['标记唛码及备注', declaration.marksAndRemarks, ''],
    ['特殊关系确认', declaration.specialRelationshipConfirm ? '是' : '否', ''],
    ['价格影响确认', declaration.priceImpactConfirm ? '是' : '否', ''],
    ['支付特许权使用费确认', declaration.royaltyConfirm ? '是' : '否', ''],
  ];

  headerRows.forEach(([field, value, note]) => {
    wsHeader.addRow({ field, value, note });
  });

  // ========================================================
  // Sheet 2: 商品明细（单一窗口批量导入模板格式，含出口退税）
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
    { header: '出口退税率(%)', key: 'exportRebateRate', width: 14 },
    { header: '预计出口退税额(CNY)', key: 'estimatedRebateCny', width: 20 },
  ];
  wsItems.getRow(1).eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  const fxRate = Number(declaration.exchangeRate || 7.2);
  let totalExportRebateCny = 0;
  let totalGoodsForeign = 0;

  for (const item of declaration.items) {
    const itemTotal = Number(item.totalPrice || 0);
    totalGoodsForeign += itemTotal;
    const rebateRate = typeof item.exportRebateRate === 'number' ? item.exportRebateRate : null;
    const estRebateCny =
      isExport && rebateRate !== null && rebateRate > 0
        ? Number(((itemTotal * fxRate * rebateRate) / 100).toFixed(2))
        : 0;
    totalExportRebateCny += estRebateCny;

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
      exportRebateRate: rebateRate !== null ? rebateRate : '-',
      estimatedRebateCny: isExport && rebateRate !== null ? estRebateCny : '-',
    });
  }

  // ========================================================
  // Sheet 3: 商业发票 (Commercial Invoice) — 可直接发口岸报关行/客户
  // ========================================================
  const wsInvoice = wb.addWorksheet('商业发票 (Invoice)');
  wsInvoice.columns = [
    { key: 'col1', width: 10 },
    { key: 'col2', width: 28 },
    { key: 'col3', width: 34 },
    { key: 'col4', width: 14 },
    { key: 'col5', width: 14 },
    { key: 'col6', width: 16 },
    { key: 'col7', width: 18 },
  ];
  wsInvoice.mergeCells('A1:G1');
  const invTitle = wsInvoice.getCell('A1');
  invTitle.value = 'COMMERCIAL INVOICE / 商业发票';
  invTitle.font = { bold: true, size: 15, color: { argb: 'FF1E3A5F' } };
  invTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  wsInvoice.getRow(1).height = 28;

  const sellerName = isExport ? declaration.domesticConsignee : declaration.overseasConsignor;
  const buyerName = isExport ? declaration.overseasConsignor : declaration.domesticConsignee;

  wsInvoice.addRow(['卖方 Seller:', sellerName || '-', '', '', '发票/合同号 Invoice/Contract No.:', declaration.contractNo || declaration.internalNo || '-', '']);
  wsInvoice.addRow(['买方 Buyer:', buyerName || '-', '', '', '日期 Date:', declaration.declareDate || '-', '']);
  wsInvoice.addRow(['运输方式 Transport:', declaration.transportMode || '-', '', '', '成交方式 Trade Term:', `${declaration.incoterm} (${declaration.currency})`, '']);
  wsInvoice.addRow([
    isRoad ? '口岸 / 车牌:' : '起运/目的港:',
    `${declaration.entryPort || '-'} → ${declaration.portOfLoadingOrDest || declaration.originOrDestCountry || '-'}`,
    '',
    '',
    isRoad ? '公路舱单/运单号:' : '提运单号 B/L No.:',
    declaration.blNo || '-',
    '',
  ]);
  wsInvoice.addRow([]);

  const invHeaderRow = wsInvoice.addRow([
    '项号 No.',
    '商品名称 Description',
    'HS 编码 & 规格型号 Spec',
    '数量 Qty',
    '单位 Unit',
    `单价 Unit Price (${declaration.currency})`,
    `总价 Amount (${declaration.currency})`,
  ]);
  invHeaderRow.eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  for (const item of declaration.items) {
    wsInvoice.addRow([
      item.itemNo,
      item.enName ? `${item.name} / ${item.enName}` : item.name,
      `${item.hsCode || '待核'} | ${item.specModel || '-'}`,
      item.qty,
      item.unit,
      Number(item.unitPrice || 0),
      Number(item.totalPrice || 0),
    ]);
  }

  const invTotalRow = wsInvoice.addRow([
    'TOTAL',
    `共 ${declaration.items.length} 项商品`,
    `件数: ${declaration.packages} (${declaration.packageType})`,
    declaration.items.reduce((s, i) => s + Number(i.qty || 0), 0),
    '',
    '合计总额:',
    `${declaration.currency} ${totalGoodsForeign.toFixed(2)}`,
  ]);
  invTotalRow.eachCell((c) => {
    c.fill = subHeaderFill;
    c.font = { bold: true };
  });

  // ========================================================
  // Sheet 4: 装箱单 (Packing List) — 可直接发车队/口岸报关行
  // ========================================================
  const wsPacking = wb.addWorksheet('装箱单 (Packing List)');
  wsPacking.columns = [
    { key: 'col1', width: 10 },
    { key: 'col2', width: 28 },
    { key: 'col3', width: 20 },
    { key: 'col4', width: 14 },
    { key: 'col5', width: 12 },
    { key: 'col6', width: 16 },
    { key: 'col7', width: 16 },
  ];
  wsPacking.mergeCells('A1:G1');
  const plTitle = wsPacking.getCell('A1');
  plTitle.value = 'PACKING LIST / 装箱单';
  plTitle.font = { bold: true, size: 15, color: { argb: 'FF1E3A5F' } };
  plTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  wsPacking.getRow(1).height = 28;

  wsPacking.addRow(['发货人 Shipper:', sellerName || '-', '', '', '合同/单号 Ref No.:', declaration.contractNo || declaration.internalNo || '-', '']);
  wsPacking.addRow(['收货人 Consignee:', buyerName || '-', '', '', '日期 Date:', declaration.declareDate || '-', '']);
  wsPacking.addRow(['总件数 Total Pkgs:', `${declaration.packages} (${declaration.packageType})`, '', '', '总毛重 G.W. (KG):', declaration.grossWeight, '']);
  wsPacking.addRow([
    isRoad ? '车牌/车次 Truck No.:' : '船名航次 / 航班:',
    declaration.vesselName || '-',
    '',
    '',
    '总净重 N.W. (KG):',
    declaration.netWeight,
    '',
  ]);
  wsPacking.addRow([]);

  const plHeaderRow = wsPacking.addRow([
    '项号 No.',
    '商品名称 Description',
    'HS 编码',
    '数量 Qty',
    '单位 Unit',
    '分项净重 N.W.(KG)',
    '包装与唛头 Marks',
  ]);
  plHeaderRow.eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  for (const item of declaration.items) {
    wsPacking.addRow([
      item.itemNo,
      item.enName ? `${item.name} / ${item.enName}` : item.name,
      item.hsCode || '待核',
      item.qty,
      item.unit,
      Number(item.netWeight || 0),
      declaration.marksAndRemarks || 'N/M',
    ]);
  }

  const plTotalRow = wsPacking.addRow([
    'TOTAL',
    `总包装：${declaration.packages} ${declaration.packageType}`,
    '',
    declaration.items.reduce((s, i) => s + Number(i.qty || 0), 0),
    '',
    `总净重 ${declaration.netWeight} KG`,
    `总毛重 ${declaration.grossWeight} KG`,
  ]);
  plTotalRow.eachCell((c) => {
    c.fill = subHeaderFill;
    c.font = { bold: true };
  });

  // ========================================================
  // Sheet 5: 审单与税费测算报告（兼容旧工作表名，出口附加退税核对）
  // ========================================================
  const wsAudit = wb.addWorksheet('审单与税费核对报告');
  wsAudit.columns = [
    { header: '严重级别 / 项目', key: 'col1', width: 20 },
    { header: '类别 / 数值', key: 'col2', width: 22 },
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
  if (isExport) {
    const fobCny = totalGoodsForeign * fxRate;
    wsAudit.addRow({
      col1: '出口货值与退税测算',
      col2: `汇率 ${fxRate}`,
      col3: `出口申报货值：¥${fobCny.toFixed(2)}`,
      col4: `预计出口退税额参考：¥${totalExportRebateCny.toFixed(2)}（按 2026 税则参考退税率估算，实际以税务退税文库与工厂进项发票为准）`,
    });
    wsAudit.addRow({
      col1: '退税开票核对要点',
      col2: '出口必查',
      col3: '报关单 × 增值税专票三一致',
      col4: '请核对：① 报关单商品名称/规格与工厂增值税专用发票品名一致；② 成交/法定计量单位与发票单位一致或有清晰换算；③ 出口结关后 90 天内留存收汇水单、公路运单/舱单与提单底单备查。',
    });
  } else {
    wsAudit.addRow({
      col1: '税费测算汇总',
      col2: `汇率 ${tax.exchangeRate}`,
      col3: `总完税价格：¥${tax.totalDutiableValueCny.toFixed(2)}`,
      col4: `关税 ¥${tax.totalDuty.toFixed(2)} | 消费税 ¥${tax.totalConsumptionTax.toFixed(2)} | 增值税 ¥${tax.totalVat.toFixed(2)} | 税费合计 ¥${tax.totalTax.toFixed(2)} (综合税负 ${tax.comprehensiveTaxRate}%)`,
    });
  }

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * 熟手出口专享：生成《工厂增值税专用发票开票通知单（出口退税核对）》Excel。
 * 直接发给工厂会计，避免品名、单位或数量与出口报关单不一致导致退税卡死。
 */
export async function exportFactoryInvoiceNoticeExcel(declaration: Declaration): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = '通关助手 - 熟手陆运单证工作台';
  wb.created = new Date();

  const ws = wb.addWorksheet('工厂开票通知单（退税核对）');
  const headerFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F294A' },
  };
  const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };

  ws.columns = [
    { key: 'c1', width: 8 },
    { key: 'c2', width: 26 },
    { key: 'c3', width: 16 },
    { key: 'c4', width: 34 },
    { key: 'c5', width: 14 },
    { key: 'c6', width: 12 },
    { key: 'c7', width: 16 },
    { key: 'c8', width: 16 },
    { key: 'c9', width: 14 },
    { key: 'c10', width: 18 },
  ];

  ws.mergeCells('A1:J1');
  const titleCell = ws.getCell('A1');
  titleCell.value = '出口退税 · 工厂增值税专用发票开票通知单';
  titleCell.font = { bold: true, size: 15, color: { argb: 'FF0F294A' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.addRow([
    '购货单位(出口方):',
    declaration.domesticConsignee || '-',
    '',
    `纳税人识别号/信用代码: ${declaration.domesticCreditCode || '-'}`,
    '',
    '',
    '内部业务号:',
    declaration.internalNo || '-',
    '申报日期:',
    declaration.declareDate || '-',
  ]);
  ws.addRow([
    '出境口岸/运输:',
    `${declaration.entryPort || '-'} (${declaration.transportMode || '公路运输'})`,
    '',
    `合同/发票号: ${declaration.contractNo || '-'}`,
    '',
    '',
    '币制与参考汇率:',
    `${declaration.currency} (${declaration.exchangeRate || 7.2})`,
    '运抵国:',
    declaration.originOrDestCountry || '-',
  ]);
  ws.addRow([]);

  const headRow = ws.addRow([
    '项号',
    '报关中文品名（开票须一致）',
    'HS 编码',
    '报关规格型号参考',
    '报关数量',
    '开票建议单位',
    '法定第一数量/单位',
    `报关总价 (${declaration.currency})`,
    '参考退税率(%)',
    '预计退税额(CNY)',
  ]);
  headRow.eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  const fx = Number(declaration.exchangeRate || 7.2);
  let sumForeign = 0;
  let sumRebate = 0;

  for (const item of declaration.items || []) {
    const amt = Number(item.totalPrice || 0);
    sumForeign += amt;
    const rebate = typeof item.exportRebateRate === 'number' ? item.exportRebateRate : null;
    const estRebate = rebate !== null && rebate > 0 ? Number(((amt * fx * rebate) / 100).toFixed(2)) : 0;
    sumRebate += estRebate;
    ws.addRow([
      item.itemNo,
      item.name,
      item.hsCode || '待核',
      item.specModel || '-',
      item.qty,
      item.unit,
      `${item.legalQty1} ${item.legalUnit1}`,
      amt,
      rebate !== null ? rebate : '-',
      rebate !== null ? estRebate : '-',
    ]);
  }

  const totalRow = ws.addRow([
    '合计',
    `共 ${(declaration.items || []).length} 项商品`,
    '',
    `总件数 ${declaration.packages} / 毛重 ${declaration.grossWeight} KG / 净重 ${declaration.netWeight} KG`,
    '',
    '',
    '外币合计:',
    Number(sumForeign.toFixed(2)),
    '预计退税合计:',
    Number(sumRebate.toFixed(2)),
  ]);
  totalRow.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    c.font = { bold: true };
  });

  ws.addRow([]);
  ws.addRow(['财务开票 4 条防退税卡死红线：']);
  ws.addRow(['1. 增值税专用发票「货物或应税劳务名称」必须与上表【报关中文品名】保持一致，切勿随意简写或换用俗称；']);
  ws.addRow(['2. 发票「计量单位」须与上表【开票建议单位】或【法定第一单位】一致（若工厂按不同单位开票，请提前核算准确换算比例）；']);
  ws.addRow(['3. 发票「数量」原则上不得超过对应报关单出口数量，多批次拼开时务必注明对应合同号/内部编号；']);
  ws.addRow(['4. 留存与本票对应的公路电子舱单/六联单/CMR 运单、装箱单及收汇水单，以备税务局出口退税单证备案核查。']);

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

const STATUS_CN: Record<string, string> = {
  draft: '草稿制单',
  auditing: '审单核对中',
  ready: '可申报',
  submitted: '已发单一窗口',
  cleared: '已放行归档',
};

/**
 * 熟手月度台账对账汇总表 Excel：一键按月份导出全量报关明细与客户汇总，10 秒搞定月底对账。
 */
export async function exportMonthlyLedgerExcel(
  declarations: Declaration[],
  monthLabel: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = '通关助手 - 月度报关对账汇总';
  wb.created = new Date();

  const headerFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F294A' },
  };
  const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };

  // Sheet 1: 逐票报关业务台账明细
  const ws = wb.addWorksheet('月度报关业务明细');
  ws.columns = [
    { header: '内部业务编号', key: 'internalNo', width: 18 },
    { header: '申报日期', key: 'declareDate', width: 13 },
    { header: '业务方向', key: 'direction', width: 10 },
    { header: '状态', key: 'status', width: 14 },
    { header: '运输方式', key: 'transportMode', width: 12 },
    { header: '进出境口岸', key: 'entryPort', width: 18 },
    { header: '车牌/船名航次', key: 'vesselName', width: 18 },
    { header: '公路舱单/提运单号', key: 'blNo', width: 20 },
    { header: '境内收发货人', key: 'domestic', width: 26 },
    { header: '境外收发货人(客户)', key: 'overseas', width: 26 },
    { header: '主要品名(项数)', key: 'mainItem', width: 26 },
    { header: '件数', key: 'packages', width: 8 },
    { header: '毛重(KG)', key: 'grossWeight', width: 11 },
    { header: '净重(KG)', key: 'netWeight', width: 11 },
    { header: '成交/币制', key: 'termCurr', width: 12 },
    { header: '申报外币总额', key: 'foreignTotal', width: 15 },
    { header: '折合人民币(CNY)', key: 'cnyTotal', width: 16 },
    { header: '预计出口退税(CNY)', key: 'rebateCny', width: 17 },
  ];
  ws.getRow(1).eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  const customerAgg = new Map<
    string,
    { customer: string; count: number; exportCount: number; importCount: number; cnyTotal: number; rebateCny: number }
  >();

  let totalCnyAll = 0;
  let totalRebateAll = 0;

  for (const dec of declarations) {
    const fx = Number(dec.exchangeRate || 7.2);
    const foreignTotal = Number(
      (dec.items || []).reduce((s, i) => s + Number(i.totalPrice || 0), 0).toFixed(2)
    );
    const cnyTotal = Number((foreignTotal * fx).toFixed(2));
    const rebateCny =
      dec.direction === 'export'
        ? Number(
            (dec.items || [])
              .reduce((s, i) => {
                const r = typeof i.exportRebateRate === 'number' ? i.exportRebateRate : 0;
                return s + (Number(i.totalPrice || 0) * fx * r) / 100;
              }, 0)
              .toFixed(2)
          )
        : 0;

    totalCnyAll += cnyTotal;
    totalRebateAll += rebateCny;

    const firstItemName = dec.items?.[0]?.name || '未录商品';
    const itemCount = (dec.items || []).length;

    ws.addRow({
      internalNo: dec.internalNo,
      declareDate: dec.declareDate || (dec.createdAt || '').slice(0, 10),
      direction: dec.direction === 'export' ? '出口' : '进口',
      status: STATUS_CN[dec.status] || dec.status,
      transportMode: dec.transportMode || '-',
      entryPort: dec.entryPort || '-',
      vesselName: dec.vesselName || '-',
      blNo: dec.blNo || '-',
      domestic: dec.domesticConsignee || '-',
      overseas: dec.overseasConsignor || '-',
      mainItem: itemCount > 1 ? `${firstItemName} 等${itemCount}项` : firstItemName,
      packages: dec.packages || 0,
      grossWeight: dec.grossWeight || 0,
      netWeight: dec.netWeight || 0,
      termCurr: `${dec.incoterm} ${dec.currency}`,
      foreignTotal,
      cnyTotal,
      rebateCny: dec.direction === 'export' ? rebateCny : '-',
    });

    const custKey = (dec.overseasConsignor || '未填境外客户').trim();
    const cur = customerAgg.get(custKey) || {
      customer: custKey,
      count: 0,
      exportCount: 0,
      importCount: 0,
      cnyTotal: 0,
      rebateCny: 0,
    };
    cur.count += 1;
    if (dec.direction === 'export') cur.exportCount += 1;
    else cur.importCount += 1;
    cur.cnyTotal = Number((cur.cnyTotal + cnyTotal).toFixed(2));
    cur.rebateCny = Number((cur.rebateCny + rebateCny).toFixed(2));
    customerAgg.set(custKey, cur);
  }

  // Sheet 2: 按客户汇总统计
  const wsSummary = wb.addWorksheet('按客户对账汇总');
  wsSummary.columns = [
    { header: `统计周期（${monthLabel}）`, key: 'customer', width: 32 },
    { header: '总票数', key: 'count', width: 12 },
    { header: '出口票数', key: 'exportCount', width: 12 },
    { header: '进口票数', key: 'importCount', width: 12 },
    { header: '折合人民币总货值(CNY)', key: 'cnyTotal', width: 22 },
    { header: '预计出口退税合计(CNY)', key: 'rebateCny', width: 22 },
  ];
  wsSummary.getRow(1).eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  for (const row of Array.from(customerAgg.values()).sort((a, b) => b.cnyTotal - a.cnyTotal)) {
    wsSummary.addRow(row);
  }
  const sumRow = wsSummary.addRow({
    customer: '全部合计',
    count: declarations.length,
    exportCount: declarations.filter((d) => d.direction === 'export').length,
    importCount: declarations.filter((d) => d.direction === 'import').length,
    cnyTotal: Number(totalCnyAll.toFixed(2)),
    rebateCny: Number(totalRebateAll.toFixed(2)),
  });
  sumRow.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    c.font = { bold: true };
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

import { Declaration, DeclarationItem } from '../types/index.js';

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

/**
 * 1. 同类商品一键归并：
 * 按「HS编码 + 中文品名 + 成交单位 + 币制 + 原产国」合并重复明细，
 * 自动累加数量、总价、净重、法定数量并按加权平均重算单价，大幅缩减杂货单据项数。
 */
export function mergeDuplicateItems(items: DeclarationItem[]): {
  items: DeclarationItem[];
  mergedCount: number;
} {
  if (!items || items.length <= 1) return { items: items || [], mergedCount: 0 };
  const map = new Map<string, DeclarationItem>();
  let mergedCount = 0;

  for (const it of items) {
    const cleanHs = (it.hsCode || '').replace(/\D/g, '');
    const key = [
      cleanHs || 'NOHS',
      (it.name || '').trim().toLowerCase(),
      (it.unit || '').trim().toLowerCase(),
      (it.currency || '').trim().toUpperCase(),
      (it.originCountry || '').trim().toLowerCase(),
    ].join('||');

    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...it });
    } else {
      mergedCount += 1;
      const nextQty = round4((Number(existing.qty) || 0) + (Number(it.qty) || 0));
      const nextTotal = round2((Number(existing.totalPrice) || 0) + (Number(it.totalPrice) || 0));
      const nextNet = round2((Number(existing.netWeight) || 0) + (Number(it.netWeight) || 0));
      const nextLegal1 = round4((Number(existing.legalQty1) || 0) + (Number(it.legalQty1) || 0));
      const nextLegal2 =
        existing.legalQty2 || it.legalQty2
          ? round4((Number(existing.legalQty2) || 0) + (Number(it.legalQty2) || 0))
          : undefined;

      existing.qty = nextQty;
      existing.totalPrice = nextTotal;
      existing.unitPrice = nextQty > 0 ? round4(nextTotal / nextQty) : existing.unitPrice;
      existing.netWeight = nextNet;
      existing.legalQty1 = nextLegal1;
      if (nextLegal2 !== undefined) existing.legalQty2 = nextLegal2;
      if (!existing.specModel && it.specModel) existing.specModel = it.specModel;
      if (existing.exportRebateRate === undefined && it.exportRebateRate !== undefined) {
        existing.exportRebateRate = it.exportRebateRate;
      }
    }
  }

  const nextItems = Array.from(map.values()).map((it, idx) => ({
    ...it,
    itemNo: idx + 1,
  }));

  return { items: nextItems, mergedCount };
}

/**
 * 2. 总净重按货值/数量精准分摊（带尾差兜底）：
 * 客户箱单往往只给一个总净重、不给每项商品净重；本函数一键分摊并确保分项净重之和 100% 严格等于表头总净重。
 * 若某项法定第一单位为「千克/KG」，同步联动更新其法定第一数量。
 */
export function allocateNetWeight(
  items: DeclarationItem[],
  totalNetWeight: number,
  basis: 'value' | 'qty' = 'value'
): DeclarationItem[] {
  const target = round2(totalNetWeight);
  if (!items || items.length === 0 || target <= 0) return items;

  const weights = items.map((it) => {
    const raw = basis === 'value' ? Number(it.totalPrice) || 0 : Number(it.qty) || 0;
    return raw > 0 ? raw : 1;
  });
  const sumBasis = weights.reduce((a, b) => a + b, 0) || items.length;

  const allocated = items.map((it, i) => {
    const share = round2((target * weights[i]) / sumBasis);
    const isKgLegal = /千克|公斤|kg/i.test(it.legalUnit1 || '');
    return {
      ...it,
      netWeight: share,
      legalQty1: isKgLegal ? share : it.legalQty1,
    };
  });

  // 消除四舍五入尾差，将 0.01~0.05 KG 尾差补进权重最大项
  const currentSum = round2(allocated.reduce((s, it) => s + (Number(it.netWeight) || 0), 0));
  const diff = round2(target - currentSum);
  if (Math.abs(diff) > 0) {
    let maxIdx = 0;
    for (let i = 1; i < weights.length; i++) {
      if (weights[i] > weights[maxIdx]) maxIdx = i;
    }
    const fixedNet = round2(Math.max(0.01, allocated[maxIdx].netWeight + diff));
    allocated[maxIdx].netWeight = fixedNet;
    if (/千克|公斤|kg/i.test(allocated[maxIdx].legalUnit1 || '')) {
      allocated[maxIdx].legalQty1 = fixedNet;
    }
  }

  return allocated;
}

/**
 * 3. 一键拉平金额尾差（单价 × 数量 ≠ 总价）：
 * mode = 'keep_total'（默认，按商业发票总价为准反算 4 位高精度单价）；
 * mode = 'recalc_total'（按单价 × 数量重算每行总价）。
 */
export function fixPriceRoundingDiff(
  items: DeclarationItem[],
  mode: 'keep_total' | 'recalc_total' = 'keep_total'
): { items: DeclarationItem[]; fixedCount: number } {
  let fixedCount = 0;
  const next = items.map((it) => {
    const qty = Number(it.qty) || 0;
    const unitPrice = Number(it.unitPrice) || 0;
    const totalPrice = Number(it.totalPrice) || 0;
    if (qty <= 0) return it;
    const calc = round2(qty * unitPrice);
    if (Math.abs(calc - totalPrice) <= 0.005) return it;

    fixedCount += 1;
    if (mode === 'keep_total' && totalPrice > 0) {
      return { ...it, unitPrice: round4(totalPrice / qty) };
    }
    return { ...it, totalPrice: calc };
  });
  return { items: next, fixedCount };
}

/**
 * 4. 单一窗口超 50 项一键智能拆单：
 * 中国国际贸易单一窗口单票报关单商品上限为 50 项，超出时按每票最多 50 项拆成主单 + 续单，
 * 按货值/净重比例自动分配总件数、总毛重与总净重，生成 `-P1` / `-P2` 子单编号。
 */
export function splitDeclarationByCustomsLimit(
  declaration: Declaration,
  maxItemsPerDecl = 50
): Declaration[] {
  const allItems = declaration.items || [];
  if (allItems.length <= maxItemsPerDecl) return [declaration];

  const chunks: DeclarationItem[][] = [];
  for (let i = 0; i < allItems.length; i += maxItemsPerDecl) {
    chunks.push(
      allItems.slice(i, i + maxItemsPerDecl).map((it, idx) => ({
        ...it,
        itemNo: idx + 1,
      }))
    );
  }

  const totalNetAll = allItems.reduce((s, i) => s + (Number(i.netWeight) || 0), 0);
  const totalValAll = allItems.reduce((s, i) => s + (Number(i.totalPrice) || 0), 0);
  const baseNo = (declaration.internalNo || 'DEC').replace(/-P\d+$/, '');

  let usedPkgs = 0;
  let usedGross = 0;

  return chunks.map((chunk, idx) => {
    const isLast = idx === chunks.length - 1;
    const chunkNet = round2(chunk.reduce((s, i) => s + (Number(i.netWeight) || 0), 0));
    const chunkVal = round2(chunk.reduce((s, i) => s + (Number(i.totalPrice) || 0), 0));
    const ratio =
      totalNetAll > 0
        ? chunkNet / totalNetAll
        : totalValAll > 0
          ? chunkVal / totalValAll
          : 1 / chunks.length;

    const pkgs = isLast
      ? Math.max(1, Math.round((declaration.packages || 0) - usedPkgs))
      : Math.max(1, Math.round((declaration.packages || 0) * ratio));
    usedPkgs += pkgs;

    const gross = isLast
      ? round2(Math.max(chunkNet, (declaration.grossWeight || 0) - usedGross))
      : round2(Math.max(chunkNet, (declaration.grossWeight || 0) * ratio));
    usedGross = round2(usedGross + gross);

    return {
      ...declaration,
      id: idx === 0 ? declaration.id : `${declaration.id}-p${idx + 1}`,
      internalNo: `${baseNo}-P${idx + 1}`,
      packages: pkgs,
      grossWeight: gross,
      netWeight: chunkNet > 0 ? chunkNet : round2((declaration.netWeight || 0) * ratio),
      items: chunk,
      crossCheck: undefined, // 拆单后原整票三单快照不再适用单张子单
    };
  });
}

/**
 * 5. 从 Excel / WPS 直接复制多行商品表格粘贴解析：
 * 支持 Tab 或逗号分隔，自动跳过空行与小计/合计行，按常见列序识别：
 * [中文品名, HS编码(可选), 规格型号(可选), 数量, 单位, 单价, 总价(可选), 净重KG(可选)]
 */
export function parseTabularItemsPaste(
  rawText: string,
  defaults: {
    currency: string;
    originCountry: string;
    destinationCountry: string;
    startItemNo: number;
  }
): DeclarationItem[] {
  const lines = rawText
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: DeclarationItem[] = [];
  const skipHeaderRe = /^(项号|序号|品名|商品名称|名称|HS|编码|合计|小计|total|subtotal|no\.?)/i;

  for (const line of lines) {
    const cols = line.includes('\t') ? line.split('\t') : line.split(/[,，]/);
    const trimmed = cols.map((c) => c.trim());
    if (trimmed.length < 2) continue;
    if (skipHeaderRe.test(trimmed[0])) continue;

    // 自动探测首列是否为纯序号（1, 2, 3...），如果是则右移一列
    let offset = 0;
    if (/^\d{1,3}$/.test(trimmed[0]) && trimmed.length >= 4) {
      offset = 1;
    }

    const col0 = trimmed[offset] || '';
    const col1 = trimmed[offset + 1] || '';

    // 判断前两列谁是 HS 编码、谁是品名
    const digits0 = col0.replace(/\D/g, '');
    const digits1 = col1.replace(/\D/g, '');
    let hsCode = '';
    let name = '';
    let specModel = '';
    let restStart = offset + 2;

    if (digits0.length >= 8 && digits0.length <= 10 && digits0.length === col0.replace(/[\s.-]/g, '').length) {
      hsCode = digits0;
      name = col1;
      specModel = trimmed[offset + 2] || '';
      restStart = offset + 3;
    } else if (digits1.length >= 8 && digits1.length <= 10 && digits1.length === col1.replace(/[\s.-]/g, '').length) {
      name = col0;
      hsCode = digits1;
      specModel = trimmed[offset + 2] || '';
      restStart = offset + 3;
    } else {
      name = col0;
      // 如果第 2 列不是纯数字，可能是规格型号
      if (Number.isNaN(Number(col1.replace(/,/g, '')))) {
        specModel = col1;
        restStart = offset + 2;
      } else {
        restStart = offset + 1;
      }
    }

    if (!name || skipHeaderRe.test(name)) continue;

    const rest = trimmed.slice(restStart);
    const numVal = (s?: string) => {
      if (!s) return 0;
      const n = Number(s.replace(/[,￥$€\s]/g, ''));
      return Number.isFinite(n) ? n : 0;
    };

    const qty = numVal(rest[0]) || 1;
    let unit = '件';
    let priceIdx = 1;
    if (rest[1] && Number.isNaN(Number(rest[1].replace(/[,￥$€\s]/g, '')))) {
      unit = rest[1];
      priceIdx = 2;
    }

    const unitPrice = numVal(rest[priceIdx]);
    const rawTotal = numVal(rest[priceIdx + 1]);
    const totalPrice = rawTotal > 0 ? round2(rawTotal) : round2(qty * unitPrice);
    const finalUnitPrice = unitPrice > 0 ? unitPrice : qty > 0 ? round4(totalPrice / qty) : 0;
    const netWeight = numVal(rest[priceIdx + 2]);

    parsed.push({
      id: `item-paste-${Date.now()}-${parsed.length}`,
      itemNo: defaults.startItemNo + parsed.length,
      hsCode,
      name,
      specModel,
      qty,
      unit,
      legalQty1: netWeight > 0 ? netWeight : qty,
      legalUnit1: netWeight > 0 ? '千克' : unit,
      unitPrice: finalUnitPrice,
      totalPrice,
      currency: defaults.currency,
      netWeight,
      originCountry: defaults.originCountry,
      destinationCountry: defaults.destinationCountry,
      dutyMode: '照章征税',
      mfnDutyRate: 0,
      vatRate: 13,
      consumptionTaxMode: 'none',
      consumptionTaxRate: 0,
    });
  }

  return parsed;
}

/**
 * 6. 生成发给陆运车行 / 口岸报关行的标准微信交接摘要：
 * 1 秒复制直接发群，包含口岸、车牌、公路舱单/六联单号、件重、货值与特殊监管提醒。
 */
export function buildRoadHandoverSummary(dec: Declaration): string {
  const isExport = dec.direction === 'export';
  const isRoad = (dec.transportMode || '').includes('公路');
  const totalForeign = round2((dec.items || []).reduce((s, i) => s + (Number(i.totalPrice) || 0), 0));

  const alerts: string[] = [];
  const fullText = `${dec.packageType} ${dec.marksAndRemarks} ${(dec.items || [])
    .map((i) => `${i.name} ${i.specModel} ${i.regulatoryConditions || ''}`)
    .join(' ')}`;
  if (/(天然木|实木|原木)/i.test(fullText)) alerts.push('含天然木质包装(核实IPPC标识)');
  if (/(锂电池|蓄电池|危包|lithium|battery)/i.test(fullText)) alerts.push('含锂电池/带电货物(核实UN38.3/危包)');
  if ((dec.items || []).some((i) => (i.regulatoryConditions || '').includes('A'))) alerts.push('涉及法检(A)');
  if ((dec.items || []).length > 50) alerts.push(`商品共${dec.items.length}项(需拆单申报)`);

  const topItems = (dec.items || [])
    .slice(0, 3)
    .map((i) => `${i.name}(${i.qty}${i.unit})`)
    .join('、');
  const moreTag = (dec.items || []).length > 3 ? ` 等共 ${dec.items.length} 项` : '';

  const lines = [
    `【${isRoad ? '陆运' : dec.transportMode}${isExport ? '出口' : '进口'}报关交接单 · ${dec.internalNo}】`,
    `• 申报单位：${dec.domesticConsignee || '待确认'}`,
    `• 进出境口岸：${dec.entryPort || '待确认'} ｜ 监管方式：${dec.tradeMode || '一般贸易(0110)'}`,
    `• ${isRoad ? '车牌/车次' : '运输工具'}：${dec.vesselName || '待车队提供'} ｜ ${isRoad ? '公路舱单/六联单/CMR' : '提运单号'}：${dec.blNo || '待绑舱单'}`,
    `• 货物件重：${dec.packages || 0} 件（${dec.packageType || '-'}）｜ 毛重 ${dec.grossWeight || 0} KG ｜ 净重 ${dec.netWeight || 0} KG`,
    `• 申报货值：${dec.incoterm} ${dec.currency} ${totalForeign.toLocaleString('zh-CN', { minimumFractionDigits: 2 })} ｜ ${isExport ? '运抵国' : '启运国'}：${dec.originOrDestCountry || '-'}`,
    `• 主要品名：${topItems || '待补'}${moreTag}`,
    `• 特殊提醒：${alerts.length > 0 ? alerts.join('；') : '常规普货，无特殊木箱/危品标注'}`,
    '请车行/口岸核对舱单件数与毛重一致后安排过卡申报，谢谢！',
  ];
  return lines.join('\n');
}

import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {
  HsImportItemInput,
  HsImportPreviewResult,
  HsImportRowError,
  HsLibraryEntry,
} from '../../../shared/types/index.js';

const HS_COLUMNS = [
  { header: 'HS编码*', key: 'hsCode', width: 15 },
  { header: '中文品名*', key: 'name', width: 22 },
  { header: '英文品名', key: 'enName', width: 24 },
  { header: '检索关键词', key: 'keywords', width: 22 },
  { header: '最惠国关税(%)', key: 'mfnDutyRate', width: 14 },
  { header: '增值税(%)', key: 'vatRate', width: 12 },
  { header: '消费税(%)', key: 'consumptionTaxRate', width: 12 },
  { header: '法定第一单位', key: 'legalUnit1', width: 14 },
  { header: '法定第二单位', key: 'legalUnit2', width: 14 },
  { header: '监管条件', key: 'regulatoryConditions', width: 12 },
  { header: '检疫类别', key: 'quarantineCategories', width: 12 },
  { header: '规范申报要素(用|分隔)', key: 'declarationElements', width: 38 },
  { header: '查验风险提示', key: 'riskTips', width: 32 },
] as const;

type FieldKey = (typeof HS_COLUMNS)[number]['key'];

const HEADER_ALIASES: Record<FieldKey, string[]> = {
  hsCode: ['hs编码', '商品编码', '税号', 'hscode', 'hs', '编码', '10位hs'],
  name: ['中文品名', '品名', '商品名称', '货名', '货物名称', '名称'],
  enName: ['英文品名', '英文名', '英文名称', 'englishname', 'enname'],
  keywords: ['检索关键词', '关键词', '俗称', '别名', '关键字', 'keywords'],
  mfnDutyRate: ['最惠国关税', '最惠国税率', '最惠国', '关税率', '关税', 'mfn', 'duty'],
  vatRate: ['增值税率', '增值税', 'vat'],
  consumptionTaxRate: ['消费税率', '消费税', 'consumption'],
  legalUnit1: ['法定第一单位', '法一单位', '第一法定单位', '法1单位', '第一单位', '法1'],
  legalUnit2: ['法定第二单位', '法二单位', '第二法定单位', '法2单位', '第二单位', '法2'],
  regulatoryConditions: ['监管条件', '监管证件', '监管'],
  quarantineCategories: ['检疫类别', '检验检疫类别', '检验检疫', '检疫'],
  declarationElements: ['规范申报要素', '申报要素', '要素'],
  riskTips: ['查验风险提示', '风险提示', '风控提示', '备注', '提醒'],
};

function toHalfWidth(str: string): string {
  return str.replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

function normalizeHeaderText(raw: string): string {
  return toHalfWidth(String(raw || ''))
    .toLowerCase()
    .replace(/[\s*()（）【】\[\]_%％:：|｜/／-]+/g, '');
}

function matchHeaderKey(headerText: string): FieldKey | null {
  const norm = normalizeHeaderText(headerText);
  if (!norm) return null;
  for (const [key, aliases] of Object.entries(HEADER_ALIASES) as Array<[FieldKey, string[]]>) {
    if (aliases.some((alias) => norm === alias || norm.includes(alias))) {
      return key;
    }
  }
  return null;
}

function parseRateValue(
  rawValue: unknown,
  defaultVal: number,
  isPercentFmt = false
): { ok: boolean; value: number } {
  if (rawValue === null || rawValue === undefined) {
    return { ok: true, value: defaultVal };
  }
  const str = toHalfWidth(String(rawValue)).trim();
  if (!str) return { ok: true, value: defaultVal };
  if (/^(无|免|免税|-|—|none)$/i.test(str)) {
    return { ok: true, value: 0 };
  }
  const hasPercentSign = str.includes('%');
  const cleaned = str.replace(/[%％,\s]/g, '');
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 200) {
    return { ok: false, value: defaultVal };
  }
  // 处理 Excel 百分数小数格式（如 0.08 表示 8%，0.13 表示 13%）
  if (!hasPercentSign && num > 0 && num < 1 && (isPercentFmt || Number((num * 100).toFixed(4)) <= 100)) {
    return { ok: true, value: Number((num * 100).toFixed(2)) };
  }
  return { ok: true, value: Number(num.toFixed(2)) };
}

function parseElementsList(raw: string): string[] {
  const clean = String(raw || '').trim();
  if (!clean) {
    return ['品牌类型', '出口享惠情况', '用途', '材质', '品牌(中文或外文名称)', '型号'];
  }
  return clean
    .split(/[|｜\n;；/]+/)
    .map((s) => s.replace(/^\d+\s*[:：.、]\s*/, '').trim())
    .filter(Boolean);
}

function parseCsvLines(content: string): string[][] {
  const cleaned = content.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"' && cleaned[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

export async function generateHsImportTemplateExcel(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = '通关学院';
  wb.created = new Date();

  const sheet = wb.addWorksheet('公司常用HS归类导入模板');
  sheet.columns = HS_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));

  const headerRow = sheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F294A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  // 第 2 行：填写说明行（解析器会自动识别跳过）
  const guideRow = sheet.addRow({
    hsCode: '必填·10位数字',
    name: '必填·规范中文品名',
    enName: '选填·英文名',
    keywords: '选填·空格分隔俗称',
    mfnDutyRate: '填数字如 8',
    vatRate: '默认 13',
    consumptionTaxRate: '默认 0',
    legalUnit1: '如 台/千克/个',
    legalUnit2: '无则留空',
    regulatoryConditions: '如 A/O/L',
    quarantineCategories: '如 M/N',
    declarationElements: '用 | 分隔，留空按通用要素',
    riskTips: '选填·查验注意点',
  });
  guideRow.eachCell((cell) => {
    cell.font = { italic: true, color: { argb: 'FF475569' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  });

  // 2 条标准示范数据
  sheet.addRow({
    hsCode: '8536500000',
    name: '光电接近开关传感器',
    enName: 'Photoelectric Proximity Switch Sensor',
    keywords: '传感器 开关 光电 sensor switch',
    mfnDutyRate: 0,
    vatRate: 13,
    consumptionTaxRate: 0,
    legalUnit1: '个',
    legalUnit2: '千克',
    regulatoryConditions: '',
    quarantineCategories: '',
    declarationElements: '品牌类型|出口享惠情况|用途|工作原理|电压|品牌(中文或外文名称)|型号',
    riskTips: '注意区分额定电压是否超过1000V，超1000V归入8535。',
  });

  sheet.addRow({
    hsCode: '8481804090',
    name: '工业不锈钢球阀',
    enName: 'Industrial Stainless Steel Ball Valve',
    keywords: '球阀 阀门 valve 不锈钢',
    mfnDutyRate: 5,
    vatRate: 13,
    consumptionTaxRate: 0,
    legalUnit1: '套',
    legalUnit2: '千克',
    regulatoryConditions: '',
    quarantineCategories: '',
    declarationElements: '品牌类型|出口享惠情况|用途|材质|公称通径|品牌(中文或外文名称)|型号',
    riskTips: '需明确阀体材质和公称通径，避免归入其他阀门争议。',
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function exportHsLibraryExcel(entries: HsLibraryEntry[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = '通关学院';
  wb.created = new Date();

  const sheet = wb.addWorksheet('团队常用HS归类库');
  sheet.columns = HS_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));

  const headerRow = sheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F294A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  for (const e of entries) {
    sheet.addRow({
      hsCode: e.hsCode,
      name: e.name,
      enName: e.enName || '',
      keywords: e.keywords || '',
      mfnDutyRate: e.mfnDutyRate,
      vatRate: e.vatRate,
      consumptionTaxRate: e.consumptionTaxRate,
      legalUnit1: e.legalUnit1,
      legalUnit2: e.legalUnit2 || '',
      regulatoryConditions: e.regulatoryConditions || '',
      quarantineCategories: e.quarantineCategories || '',
      declarationElements: (e.declarationElements || []).join('|'),
      riskTips: e.riskTips || '',
    });
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

interface RawParsedRow {
  rowNumber: number;
  values: Array<{ text: string; raw: unknown; isPercentFmt: boolean }>;
}

export async function parseHsImportFile(
  filePath: string,
  originalName: string,
  existingEntries: HsLibraryEntry[]
): Promise<HsImportPreviewResult> {
  const ext = path.extname(originalName).toLowerCase();
  const buffer = await fs.readFile(filePath);
  const rawRows: RawParsedRow[] = [];

  if (ext === '.csv' || ext === '.txt') {
    const csvRows = parseCsvLines(buffer.toString('utf8'));
    csvRows.forEach((cols, idx) => {
      rawRows.push({
        rowNumber: idx + 1,
        values: cols.map((c) => ({ text: c, raw: c, isPercentFmt: c.includes('%') })),
      });
    });
  } else if (ext === '.xlsx') {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = wb.worksheets[0];
    if (!sheet) {
      throw new Error('Excel 文件中没有可读取的工作表');
    }
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rawRows.length >= 1010) return;
      const colCount = Math.max(row.cellCount, 15);
      const vals: Array<{ text: string; raw: unknown; isPercentFmt: boolean }> = [];
      let hasAny = false;
      for (let c = 1; c <= colCount; c += 1) {
        const cell = row.getCell(c);
        const raw =
          cell.value && typeof cell.value === 'object' && 'result' in cell.value
            ? (cell.value as { result: unknown }).result
            : cell.value;
        const text =
          cell.text !== undefined && cell.text !== null && cell.text !== ''
            ? String(cell.text).trim()
            : raw !== null && raw !== undefined
              ? String(raw).trim()
              : '';
        if (text) hasAny = true;
        const isPercentFmt = typeof cell.numFmt === 'string' && cell.numFmt.includes('%');
        vals.push({ text, raw, isPercentFmt });
      }
      if (hasAny) {
        rawRows.push({ rowNumber, values: vals });
      }
    });
  } else {
    throw new Error('仅支持 .xlsx 或 .csv 格式的 HS 编码表，请先下载标准模板或另存为 .xlsx');
  }

  if (rawRows.length === 0) {
    throw new Error('文件中没有读取到有效数据行');
  }

  // 在前 5 行中智能定位表头行
  let headerIdx = -1;
  let colMap = new Map<FieldKey, number>();

  for (let i = 0; i < Math.min(5, rawRows.length); i += 1) {
    const candidate = new Map<FieldKey, number>();
    rawRows[i].values.forEach((cell, colIndex) => {
      const key = matchHeaderKey(cell.text);
      if (key && !candidate.has(key)) {
        candidate.set(key, colIndex);
      }
    });
    if (candidate.has('hsCode') && candidate.has('name')) {
      headerIdx = i;
      colMap = candidate;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      '未能识别到「HS编码」和「中文品名」表头列，请核对首行列名，或直接下载标准 Excel 模板填写。'
    );
  }

  const existingByCode = new Map<string, HsLibraryEntry>();
  for (const e of existingEntries) {
    existingByCode.set(e.hsCode.replace(/\D/g, ''), e);
  }

  const seenInFile = new Map<string, number>();
  const items: HsImportItemInput[] = [];
  const errors: HsImportRowError[] = [];
  let totalDataRows = 0;

  const getCell = (row: RawParsedRow, key: FieldKey) => {
    const idx = colMap.get(key);
    if (idx === undefined) return { text: '', raw: undefined, isPercentFmt: false };
    return row.values[idx] || { text: '', raw: undefined, isPercentFmt: false };
  };

  for (let i = headerIdx + 1; i < rawRows.length; i += 1) {
    const row = rawRows[i];
    const hsCell = getCell(row, 'hsCode');
    const nameCell = getCell(row, 'name');

    // 自动跳过模板第 2 行的填写说明行
    if (
      /必填|说明|示例提示|10位数字/.test(hsCell.text) ||
      /必填·规范中文品名/.test(nameCell.text)
    ) {
      continue;
    }

    if (!hsCell.text && !nameCell.text) continue;
    totalDataRows += 1;
    if (totalDataRows > 1000) {
      errors.push({
        rowNumber: row.rowNumber,
        rawHsCode: hsCell.text,
        rawName: nameCell.text,
        reason: '超出单次 1000 条导入上限，后续行已跳过',
      });
      break;
    }

    const cleanHs = toHalfWidth(hsCell.text).replace(/[\s.\-_]/g, '');
    const cleanName = nameCell.text.trim();

    if (!/^\d{10}$/.test(cleanHs)) {
      errors.push({
        rowNumber: row.rowNumber,
        rawHsCode: hsCell.text || '（空）',
        rawName: cleanName,
        reason: `HS 编码必须为 10 位纯数字（清洗后为「${cleanHs || '空'}」）`,
      });
      continue;
    }

    if (!cleanName) {
      errors.push({
        rowNumber: row.rowNumber,
        rawHsCode: cleanHs,
        rawName: '（空）',
        reason: '缺少必填项「中文品名」',
      });
      continue;
    }

    const mfn = parseRateValue(getCell(row, 'mfnDutyRate').raw ?? getCell(row, 'mfnDutyRate').text, 0, getCell(row, 'mfnDutyRate').isPercentFmt);
    const vat = parseRateValue(getCell(row, 'vatRate').raw ?? getCell(row, 'vatRate').text, 13, getCell(row, 'vatRate').isPercentFmt);
    const ctax = parseRateValue(getCell(row, 'consumptionTaxRate').raw ?? getCell(row, 'consumptionTaxRate').text, 0, getCell(row, 'consumptionTaxRate').isPercentFmt);

    if (!mfn.ok || !vat.ok || !ctax.ok) {
      errors.push({
        rowNumber: row.rowNumber,
        rawHsCode: cleanHs,
        rawName: cleanName,
        reason: '税率格式不正确（请填写 0~200 之间的数字或百分比，如 8 或 8%）',
      });
      continue;
    }

    if (seenInFile.has(cleanHs)) {
      errors.push({
        rowNumber: row.rowNumber,
        rawHsCode: cleanHs,
        rawName: cleanName,
        reason: `与本文件第 ${seenInFile.get(cleanHs)} 行的 HS 编码重复，已保留靠前的记录`,
      });
      continue;
    }
    seenInFile.set(cleanHs, row.rowNumber);

    const existing = existingByCode.get(cleanHs);
    items.push({
      rowNumber: row.rowNumber,
      hsCode: cleanHs,
      name: cleanName,
      enName: getCell(row, 'enName').text.trim(),
      keywords: getCell(row, 'keywords').text.trim() || cleanName,
      mfnDutyRate: mfn.value,
      vatRate: vat.value,
      consumptionTaxRate: ctax.value,
      legalUnit1: getCell(row, 'legalUnit1').text.trim() || '千克',
      legalUnit2: getCell(row, 'legalUnit2').text.trim(),
      regulatoryConditions: toHalfWidth(getCell(row, 'regulatoryConditions').text)
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase(),
      quarantineCategories: toHalfWidth(getCell(row, 'quarantineCategories').text)
        .replace(/[^A-Za-z]/g, '')
        .toUpperCase(),
      declarationElements: parseElementsList(getCell(row, 'declarationElements').text),
      riskTips: getCell(row, 'riskTips').text.trim(),
      isDuplicate: Boolean(existing),
      existingName: existing?.name,
    });
  }

  const duplicateCount = items.filter((it) => it.isDuplicate).length;
  const newCount = items.length - duplicateCount;

  return {
    fileName: originalName,
    totalRows: totalDataRows,
    validCount: items.length,
    newCount,
    duplicateCount,
    errorCount: errors.length,
    errors,
    items,
  };
}

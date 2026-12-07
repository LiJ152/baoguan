import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  TariffCatalogEntry,
  TariffSearchResponse,
  TariffSectionStat,
} from '../../shared/types/index.js';

interface RawTariffRow {
  c: string; // 8位税则号
  n: string; // 中文品名
  h4: string; // 4位税目说明
  s: string; // 21大类名称
  m: number; // 最惠国关税率(%)
  v: number; // 增值税率(%)
  ct: number; // 消费税率(%)
  er: number | null; // 出口退税率(%)
  u: string; // 法定计量单位
  e: string; // 官方规范申报要素(分号分隔)
  b: string; // 2026税则出处页码
}

interface IndexedTariffItem {
  entry: TariffCatalogEntry;
  code8: string;
  chapter: string;
  nameLower: string;
  hs4Lower: string;
  searchBlob: string;
}

let cachedItems: IndexedTariffItem[] | null = null;
let cachedByCode8: Map<string, TariffCatalogEntry> | null = null;
let cachedSections: TariffSectionStat[] | null = null;

function resolveDataFilePath(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(currentDir, 'tariff2026.json.gz'),
    path.resolve(process.cwd(), 'server/db/tariff2026.json.gz'),
    path.resolve(process.cwd(), 'dist/server/db/tariff2026.json.gz'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('未找到 2026 全量海关税则数据包 tariff2026.json.gz');
}

function parseElements(raw: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[;；\n]+/)
    .map((s) => s.replace(/^\d+[.、:：\s]*/, '').trim())
    .filter(Boolean);
}

function ensureLoaded(): {
  items: IndexedTariffItem[];
  byCode8: Map<string, TariffCatalogEntry>;
  sections: TariffSectionStat[];
} {
  if (cachedItems && cachedByCode8 && cachedSections) {
    return { items: cachedItems, byCode8: cachedByCode8, sections: cachedSections };
  }

  const filePath = resolveDataFilePath();
  const gz = fs.readFileSync(filePath);
  const rawList = JSON.parse(zlib.gunzipSync(gz).toString('utf8')) as RawTariffRow[];

  const items: IndexedTariffItem[] = [];
  const byCode8 = new Map<string, TariffCatalogEntry>();
  const sectionCounts = new Map<string, number>();

  for (const row of rawList) {
    const code8 = String(row.c || '').replace(/\D/g, '');
    if (code8.length !== 8) continue;
    const chapter = code8.slice(0, 2);
    const section = row.s || '其他税则分类';
    const entry: TariffCatalogEntry = {
      code8,
      formattedCode: `${code8.slice(0, 4)}.${code8.slice(4)}`,
      baseHsCode10: `${code8}00`,
      chapter,
      section,
      name: row.n || '',
      hs4Description: row.h4 || '',
      mfnDutyRate: Number(row.m) || 0,
      vatRate: Number(row.v) || 13,
      consumptionTaxRate: Number(row.ct) || 0,
      exportRebateRate: row.er === null || row.er === undefined ? null : Number(row.er),
      legalUnit1: row.u || '千克',
      declarationElements: parseElements(row.e || ''),
      basis: row.b || '2026年进出口税则',
    };

    const nameLower = entry.name.toLowerCase();
    const hs4Lower = entry.hs4Description.toLowerCase();
    const elementsText = entry.declarationElements.join(' ').toLowerCase();
    items.push({
      entry,
      code8,
      chapter,
      nameLower,
      hs4Lower,
      searchBlob: `${code8} ${entry.formattedCode} ${nameLower} ${hs4Lower} ${section.toLowerCase()} ${elementsText}`,
    });
    byCode8.set(code8, entry);
    sectionCounts.set(section, (sectionCounts.get(section) || 0) + 1);
  }

  const sections: TariffSectionStat[] = Array.from(sectionCounts.entries()).map(([section, count]) => ({
    section,
    count,
  }));

  cachedItems = items;
  cachedByCode8 = byCode8;
  cachedSections = sections;
  return { items, byCode8, sections };
}

export function getTariffCatalogTotal(): number {
  return ensureLoaded().items.length;
}

export function lookupTariffByHsCode(hsCode: string): TariffCatalogEntry | null {
  const digits = String(hsCode || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  const code8 = digits.slice(0, 8);
  return ensureLoaded().byCode8.get(code8) || null;
}

export function searchTariffCatalog(params: {
  q?: string;
  section?: string;
  chapter?: string;
  page?: number;
  pageSize?: number;
}): TariffSearchResponse {
  const { items, sections } = ensureLoaded();
  const rawQ = (params.q || '').trim();
  const section = (params.section || '').trim();
  const chapter = (params.chapter || '').replace(/\D/g, '').slice(0, 2);
  const pageSize = Math.min(Math.max(Number(params.pageSize) || 24, 1), 60);
  const requestedPage = Math.max(Number(params.page) || 1, 1);

  const digitsOnly = rawQ.replace(/[\s.-]/g, '');
  const isCodeQuery = /^\d{2,10}$/.test(digitsOnly);
  const normalizedCodePrefix = isCodeQuery ? digitsOnly.slice(0, 8) : '';
  const tokens = !isCodeQuery
    ? rawQ
        .toLowerCase()
        .split(/\s+/)
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  const matched: Array<{ item: IndexedTariffItem; score: number }> = [];

  for (const item of items) {
    if (section && section !== 'all' && item.entry.section !== section) continue;
    if (chapter && item.chapter !== chapter) continue;

    if (isCodeQuery) {
      if (item.code8 === normalizedCodePrefix) {
        matched.push({ item, score: 100 });
      } else if (item.code8.startsWith(normalizedCodePrefix)) {
        matched.push({ item, score: 80 });
      }
      continue;
    }

    if (tokens.length === 0) {
      matched.push({ item, score: 1 });
      continue;
    }

    let ok = true;
    for (const tk of tokens) {
      if (!item.searchBlob.includes(tk)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    const fullLower = rawQ.toLowerCase();
    let score = 20;
    if (item.nameLower === fullLower) score = 100;
    else if (item.nameLower.startsWith(fullLower)) score = 75;
    else if (item.nameLower.includes(fullLower)) score = 60;
    else if (tokens.every((tk) => item.nameLower.includes(tk))) score = 50;
    else if (item.hs4Lower.includes(fullLower)) score = 35;

    matched.push({ item, score });
  }

  if (rawQ) {
    matched.sort((a, b) => b.score - a.score || a.item.code8.localeCompare(b.item.code8));
  }

  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const start = (page - 1) * pageSize;
  const slice = matched.slice(start, start + pageSize).map((m) => m.item.entry);

  return {
    total,
    catalogTotal: items.length,
    page,
    pageSize,
    totalPages,
    sections,
    items: slice,
  };
}

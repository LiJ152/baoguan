import {
  AppSettings,
  Declaration,
  DeclarationItem,
  HsLibraryEntry,
  normalizePackageType,
} from '@shared/types/index.js';
import { api, ExtractResponse } from '../api';

/**
 * 将 AI 单文件或三单合一提取结果无损合并进报关单对象：
 * - 自动归一化包装种类（避免下拉回显错位）
 * - 自动联动币制汇率与运保费币制
 * - 优先匹配公司 10 位 HS 库，带出税率、法定单位与监管条件
 */
export function mergeExtractionIntoDeclaration(
  prev: Declaration,
  extractRes: ExtractResponse,
  options: {
    mode: 'all' | 'crosscheck_only';
    settings?: AppSettings | null;
    hsLibrary?: HsLibraryEntry[];
  }
): Declaration {
  const { headerPatch, items, crossCheck } = extractRes.extraction;
  const mergedCrossCheck = {
    ...(prev.crossCheck || {}),
    ...(crossCheck || {}),
  };

  if (options.mode === 'crosscheck_only') {
    return { ...prev, crossCheck: mergedCrossCheck };
  }

  const nextHeader: Partial<Declaration> = {};
  for (const [k, v] of Object.entries(headerPatch || {})) {
    if (v !== '' && v !== null && v !== undefined && v !== 0) {
      (nextHeader as Record<string, unknown>)[k] = v;
    }
  }
  if (nextHeader.packageType) {
    nextHeader.packageType = normalizePackageType(String(nextHeader.packageType));
  }

  const nextCurrency = String(nextHeader.currency || prev.currency || 'USD').toUpperCase();
  if (nextHeader.currency && nextCurrency !== prev.currency) {
    const mappedRate = options.settings?.defaultCurrencyRates?.[nextCurrency];
    if (mappedRate && !nextHeader.exchangeRate) {
      nextHeader.exchangeRate = mappedRate;
    }
    if (!nextHeader.freightCurrency) nextHeader.freightCurrency = nextCurrency;
    if (!nextHeader.insuranceCurrency) nextHeader.insuranceCurrency = nextCurrency;
  }

  const hsLibrary = options.hsLibrary || [];
  const customerHint = String(
    nextHeader.overseasConsignor || prev.overseasConsignor || ''
  )
    .trim()
    .toLowerCase();

  const findBestCompanyHs = (rawHs: string, rawName: string, rawEn: string): HsLibraryEntry | undefined => {
    const nameNorm = rawName.trim().toLowerCase();
    const enNorm = rawEn.trim().toLowerCase();
    // 1. 优先命中本公司同客户 + 同品名历史归档记录（100% 稳定复原历史核准编码与规范要素）
    if (customerHint && nameNorm) {
      const exactCust = hsLibrary.find(
        (h) =>
          h.customerTag &&
          customerHint.includes(h.customerTag.toLowerCase()) &&
          h.name.trim().toLowerCase() === nameNorm
      );
      if (exactCust) return exactCust;
    }
    // 2. 精确命中本公司同中文品名或英文品名（且优先有历史沉淀 defaultSpecModel / 使用次数高）
    if (nameNorm) {
      const exactName = hsLibrary.find((h) => h.name.trim().toLowerCase() === nameNorm);
      if (exactName) return exactName;
    }
    if (enNorm.length >= 4) {
      const exactEn = hsLibrary.find((h) => (h.enName || '').trim().toLowerCase() === enNorm);
      if (exactEn) return exactEn;
    }
    // 3. 命中同 10 位 HS 编码
    if (rawHs.length >= 10) {
      const exactHs = hsLibrary.find((h) => h.hsCode === rawHs);
      if (exactHs) return exactHs;
    }
    return undefined;
  };

  const mappedItems: DeclarationItem[] =
    items && items.length > 0
      ? items.map((it, idx) => {
          const rawHs = String(it.hsCode || '').replace(/\s+/g, '');
          const matchedHs = findBestCompanyHs(rawHs, String(it.name || ''), String(it.enName || ''));
          const cleanHs = matchedHs?.hsCode || rawHs;
          const qtyNum = Number(it.qty) || 1;
          const unitStr = it.unit || matchedHs?.legalUnit1 || '件';
          const legalUnit1 = matchedHs?.legalUnit1 || it.legalUnit1 || '千克';
          const isWeightLegalUnit = /千克|公斤|克|KG/i.test(legalUnit1);
          const computedLegalQty1 = isWeightLegalUnit
            ? Number(it.netWeight || it.legalQty1 || qtyNum) || 1
            : qtyNum;
          const cTaxRate = matchedHs?.consumptionTaxRate ?? Number(it.consumptionTaxRate || 0);
          const bestSpec = matchedHs?.defaultSpecModel?.trim() || it.specModel || '';
          const bestRebate =
            typeof matchedHs?.exportRebateRate === 'number'
              ? matchedHs.exportRebateRate
              : typeof it.exportRebateRate === 'number'
                ? it.exportRebateRate
                : undefined;
          return {
            id: `item-ai-${Date.now()}-${idx}`,
            itemNo: idx + 1,
            hsCode: cleanHs,
            name: it.name || matchedHs?.name || '待确认品名',
            enName: it.enName || matchedHs?.enName || '',
            specModel: bestSpec,
            qty: qtyNum,
            unit: unitStr,
            legalQty1: computedLegalQty1,
            legalUnit1,
            legalUnit2: matchedHs?.legalUnit2 || it.legalUnit2 || '',
            unitPrice: Number(it.unitPrice) || 0,
            totalPrice: Number(it.totalPrice) || 0,
            currency: it.currency || nextCurrency,
            netWeight: Number(it.netWeight) || 0,
            originCountry:
              it.originCountry ||
              (prev.direction === 'import'
                ? String(nextHeader.originOrDestCountry || prev.originOrDestCountry)
                : '中国'),
            destinationCountry:
              it.destinationCountry ||
              (prev.direction === 'import'
                ? '中国'
                : String(nextHeader.originOrDestCountry || prev.originOrDestCountry)),
            dutyMode: '照章征税',
            mfnDutyRate: matchedHs ? matchedHs.mfnDutyRate : Number(it.mfnDutyRate) || 0,
            vatRate: matchedHs ? matchedHs.vatRate : Number(it.vatRate ?? 13),
            exportRebateRate: bestRebate,
            consumptionTaxRate: cTaxRate,
            consumptionTaxMode: cTaxRate > 0 ? 'ad_valorem' : 'none',
            regulatoryConditions: matchedHs?.regulatoryConditions || it.regulatoryConditions || '',
            quarantineCategories: matchedHs?.quarantineCategories || it.quarantineCategories || '',
            aiConfidence: matchedHs?.defaultSpecModel ? 0.99 : it.aiConfidence,
          };
        })
      : prev.items;

  const addedAtts =
    extractRes.attachments && extractRes.attachments.length > 0
      ? extractRes.attachments
      : extractRes.attachment
        ? [extractRes.attachment]
        : [];
  const existingIds = new Set((prev.attachments || []).map((a) => a.storedName || a.id));
  const mergedAttachments = [
    ...addedAtts.filter((a) => !existingIds.has(a.storedName || a.id)),
    ...(prev.attachments || []),
  ];

  return {
    ...prev,
    ...nextHeader,
    items: mappedItems,
    attachments: mergedAttachments,
    crossCheck: mergedCrossCheck,
  };
}

/**
 * 对未命中公司 10 位 HS 库的商品项，自动按前 8 位查询 2026 全量 8,972 条税则库兜底补齐法定单位与增值税率。
 */
export async function enrichItemsFromTariff2026(
  dec: Declaration,
  hsLibrary: HsLibraryEntry[]
): Promise<Declaration> {
  if (!dec.items || dec.items.length === 0) return dec;
  const nextItems = [...dec.items];
  let changed = false;

  await Promise.all(
    nextItems.map(async (cur, idx) => {
      const cleanHs = (cur.hsCode || '').replace(/\D/g, '');
      if (cleanHs.length < 8 || hsLibrary.some((h) => h.hsCode === cleanHs)) return;
      try {
        const tariff = await api.lookupTariffByCode(cleanHs);
        const isWeightUnit = /千克|公斤|克|KG/i.test(tariff.legalUnit1);
        nextItems[idx] = {
          ...cur,
          legalUnit1: tariff.legalUnit1 || cur.legalUnit1,
          legalQty1: isWeightUnit ? Number(cur.netWeight || cur.qty || 1) : Number(cur.qty || 1),
          vatRate: tariff.vatRate,
          mfnDutyRate: cur.mfnDutyRate > 0 ? cur.mfnDutyRate : tariff.mfnDutyRate,
          exportRebateRate:
            cur.exportRebateRate !== undefined
              ? cur.exportRebateRate
              : tariff.exportRebateRate !== null
                ? tariff.exportRebateRate
                : undefined,
        };
        changed = true;
      } catch {
        // 未命中则保留原值
      }
    })
  );

  return changed ? { ...dec, items: nextItems } : dec;
}

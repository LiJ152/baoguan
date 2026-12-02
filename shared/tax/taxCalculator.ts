import {
  Declaration,
  DEFAULT_CURRENCY_RATES,
  FeeMark,
  ItemTaxResult,
  TaxCalculationResult,
} from '../types/index.js';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function getRate(currency: string, fallbackRate: number, customRates?: Record<string, number>): number {
  const code = (currency || 'USD').toUpperCase();
  if (code === 'CNY') return 1;
  if (customRates && typeof customRates[code] === 'number' && customRates[code] > 0) {
    return customRates[code];
  }
  if (DEFAULT_CURRENCY_RATES[code]) return DEFAULT_CURRENCY_RATES[code];
  return fallbackRate > 0 ? fallbackRate : 7.185;
}

/**
 * 计算表头运费/保费/杂费对应的人民币总金额
 * mark: '1'=百分比费率(如 0.3 表示 0.3%), '2'=单价(暂按总重/总件计), '3'=总价
 */
function resolveFeeCny(
  amount: number,
  mark: FeeMark,
  feeCurrency: string,
  mainCurrency: string,
  baseCny: number,
  totalWeightOrQty: number,
  mainRate: number,
  customRates?: Record<string, number>
): number {
  if (!amount || amount <= 0) return 0;
  if (mark === '1') {
    // 百分比费率，例如保费 0.3 表示 0.3%
    return round2(baseCny * (amount / 100));
  }
  const sameCurrency = (feeCurrency || mainCurrency).toUpperCase() === (mainCurrency || 'USD').toUpperCase();
  const rate = sameCurrency ? mainRate : getRate(feeCurrency, mainRate, customRates);
  if (mark === '2') {
    return round2(amount * Math.max(totalWeightOrQty, 1) * rate);
  }
  return round2(amount * rate);
}

export interface TaxCalcOptions {
  allocationMethod?: 'value' | 'weight';
  customRates?: Record<string, number>;
  /** 进口 FOB/CFR 未填保费时是否按海关默认 0.3% 估算保费 */
  autoEstimateInsurance?: boolean;
}

/**
 * 精准计算中国海关完税价格、关税、消费税（从价/从量/复合）与进口增值税
 */
export function calculateDeclarationTaxes(
  declaration: Declaration,
  options: TaxCalcOptions = {}
): TaxCalculationResult {
  const allocationMethod = options.allocationMethod ?? 'value';
  const mainRate =
    declaration.exchangeRate && declaration.exchangeRate > 0
      ? declaration.exchangeRate
      : getRate(declaration.currency, 7.185, options.customRates);

  const items = declaration.items || [];
  const totalGoodsValueForeign = round2(items.reduce((s, it) => s + (Number(it.totalPrice) || 0), 0));
  const totalGoodsValueCny = round2(totalGoodsValueForeign * mainRate);
  const totalWeight = items.reduce((s, it) => s + (Number(it.netWeight) || 0), 0) || declaration.netWeight || 1;

  // 计算整票运费、保费、杂费（人民币）
  const totalFreightCny = resolveFeeCny(
    declaration.freight,
    declaration.freightMark || '3',
    declaration.freightCurrency || declaration.currency,
    declaration.currency,
    totalGoodsValueCny,
    totalWeight,
    mainRate,
    options.customRates
  );

  let totalInsuranceCny = resolveFeeCny(
    declaration.insurance,
    declaration.insuranceMark || '3',
    declaration.insuranceCurrency || declaration.currency,
    declaration.currency,
    totalGoodsValueCny + totalFreightCny,
    totalWeight,
    mainRate,
    options.customRates
  );

  // 进口 FOB/EXW/CFR/FCA 且未填保费，如开启自动估算则按（货价+运费）× 0.3%
  if (
    declaration.direction === 'import' &&
    options.autoEstimateInsurance &&
    totalInsuranceCny === 0 &&
    ['FOB', 'EXW', 'CFR', 'FCA'].includes(declaration.incoterm)
  ) {
    totalInsuranceCny = round2((totalGoodsValueCny + totalFreightCny) * 0.003);
  }

  const totalOtherFeeCny = resolveFeeCny(
    declaration.otherFee,
    declaration.otherFeeMark || '3',
    declaration.otherFeeCurrency || declaration.currency,
    declaration.currency,
    totalGoodsValueCny,
    totalWeight,
    mainRate,
    options.customRates
  );

  // 决定是否将运保费计入完税价格（进口 FOB/EXW/FCA 加运保杂；CFR 加保杂；CIF 仅加杂费；出口为离岸审价参考）
  let addFreightToDutiable = false;
  let addInsuranceToDutiable = false;
  let deductFreightAndInsForExport = false;

  if (declaration.direction === 'import') {
    if (['FOB', 'EXW', 'FCA'].includes(declaration.incoterm)) {
      addFreightToDutiable = true;
      addInsuranceToDutiable = true;
    } else if (declaration.incoterm === 'CFR') {
      addInsuranceToDutiable = true;
    }
  } else {
    if (declaration.incoterm === 'CIF' || declaration.incoterm === 'CFR') {
      deductFreightAndInsForExport = true;
    }
  }

  const itemResults: ItemTaxResult[] = items.map((item) => {
    const goodsValueForeign = round2(Number(item.totalPrice) || 0);
    const goodsValueCny = round2(goodsValueForeign * mainRate);

    // 计算分摊比例
    let ratio = 0;
    if (allocationMethod === 'weight' && totalWeight > 0) {
      ratio = (Number(item.netWeight) || 0) / totalWeight;
    } else if (totalGoodsValueForeign > 0) {
      ratio = goodsValueForeign / totalGoodsValueForeign;
    } else if (items.length > 0) {
      ratio = 1 / items.length;
    }

    const allocatedFreightCny = round2(totalFreightCny * ratio);
    const allocatedInsuranceCny = round2(totalInsuranceCny * ratio);
    const allocatedOtherFeeCny = round2(totalOtherFeeCny * ratio);

    let dutiableValueCny = goodsValueCny;
    if (declaration.direction === 'import') {
      if (addFreightToDutiable) dutiableValueCny += allocatedFreightCny;
      if (addInsuranceToDutiable) dutiableValueCny += allocatedInsuranceCny;
      dutiableValueCny += allocatedOtherFeeCny;
    } else if (deductFreightAndInsForExport) {
      dutiableValueCny = Math.max(0, goodsValueCny - allocatedFreightCny - allocatedInsuranceCny);
    }
    dutiableValueCny = round2(dutiableValueCny);

    // 出口一般免征增值税与消费税（除个别出口关税商品外，这里按项关税率算出口关税参考）
    const dutyRate = Math.max(0, Number(item.mfnDutyRate) || 0) / 100;
    const dutyAmount =
      declaration.direction === 'import'
        ? round2(dutiableValueCny * dutyRate)
        : 0; // 出口常见商品无出口关税

    let consumptionTaxAmount = 0;
    let vatAmount = 0;

    if (declaration.direction === 'import') {
      const cMode = item.consumptionTaxMode || ((item.consumptionTaxRate || 0) > 0 ? 'ad_valorem' : 'none');
      const cRate = Math.max(0, Number(item.consumptionTaxRate) || 0) / 100;
      const cSpecific = Math.max(0, Number(item.consumptionTaxSpecific) || 0);
      const qtyForSpecific = Number(item.legalQty1 || item.qty) || 0;

      if (cMode === 'ad_valorem' && cRate > 0 && cRate < 1) {
        // 组成计税价格 = (完税价格 + 关税) / (1 - 消费税比例税率)
        const compositePrice = (dutiableValueCny + dutyAmount) / (1 - cRate);
        consumptionTaxAmount = round2(compositePrice * cRate);
      } else if (cMode === 'specific' && cSpecific > 0) {
        consumptionTaxAmount = round2(qtyForSpecific * cSpecific);
      } else if (cMode === 'compound' && cRate > 0 && cRate < 1) {
        // 复合计税：组成计税价格 = (完税价格 + 关税 + 数量 × 定额税率) / (1 - 比例税率)
        const specificPart = qtyForSpecific * cSpecific;
        const compositePrice = (dutiableValueCny + dutyAmount + specificPart) / (1 - cRate);
        consumptionTaxAmount = round2(compositePrice * cRate + specificPart);
      }

      const vatRate = Math.max(0, Number(item.vatRate ?? 13)) / 100;
      const vatBase = dutiableValueCny + dutyAmount + consumptionTaxAmount;
      vatAmount = round2(vatBase * vatRate);
    }

    const totalTax = round2(dutyAmount + consumptionTaxAmount + vatAmount);
    const comprehensiveRate =
      dutiableValueCny > 0 ? round2((totalTax / dutiableValueCny) * 100) : 0;

    return {
      itemNo: item.itemNo,
      hsCode: item.hsCode,
      name: item.name,
      goodsValueForeign,
      goodsValueCny,
      allocatedFreightCny,
      allocatedInsuranceCny,
      allocatedOtherFeeCny,
      dutiableValueCny,
      dutyAmount,
      consumptionTaxAmount,
      vatAmount,
      totalTax,
      comprehensiveRate,
    };
  });

  const totalDutiableValueCny = round2(itemResults.reduce((s, it) => s + it.dutiableValueCny, 0));
  const totalDuty = round2(itemResults.reduce((s, it) => s + it.dutyAmount, 0));
  const totalConsumptionTax = round2(itemResults.reduce((s, it) => s + it.consumptionTaxAmount, 0));
  const totalVat = round2(itemResults.reduce((s, it) => s + it.vatAmount, 0));
  const totalTax = round2(totalDuty + totalConsumptionTax + totalVat);
  const comprehensiveTaxRate =
    totalDutiableValueCny > 0 ? round2((totalTax / totalDutiableValueCny) * 100) : 0;

  return {
    direction: declaration.direction,
    incoterm: declaration.incoterm,
    currency: declaration.currency,
    exchangeRate: mainRate,
    allocationMethod,
    totalGoodsValueForeign,
    totalGoodsValueCny,
    totalFreightCny,
    totalInsuranceCny,
    totalOtherFeeCny,
    totalDutiableValueCny,
    totalDuty,
    totalConsumptionTax,
    totalVat,
    totalTax,
    comprehensiveTaxRate,
    items: itemResults,
  };
}

import React, { useMemo, useState } from 'react';
import { Calculator, RefreshCw } from 'lucide-react';
import {
  ConsumptionTaxMode,
  Declaration,
  DEFAULT_CURRENCY_RATES,
  Incoterm,
  INCOTERMS,
  TRANSPORT_MODES,
} from '@shared/types/index.js';
import { calculateDeclarationTaxes } from '@shared/tax/taxCalculator.js';

export const TaxCalculator: React.FC = () => {
  const [transportMode, setTransportMode] = useState<string>('公路运输');
  const [incoterm, setIncoterm] = useState<Incoterm>('FOB');
  const [currency, setCurrency] = useState('USD');
  const [exchangeRate, setExchangeRate] = useState(DEFAULT_CURRENCY_RATES.USD);
  const [goodsValue, setGoodsValue] = useState(25000);
  const [freight, setFreight] = useState(1200);
  const [insurance, setInsurance] = useState(0);
  const [otherFee, setOtherFee] = useState(0);
  const [autoIns, setAutoIns] = useState(true);
  const [qty, setQty] = useState(100);
  const [dutyRate, setDutyRate] = useState(8);
  const [vatRate, setVatRate] = useState(13);
  const [cMode, setCMode] = useState<ConsumptionTaxMode>('none');
  const [cRate, setCRate] = useState(10);
  const [cSpecific, setCSpecific] = useState(0);

  const mockDeclaration: Declaration = useMemo(
    () => ({
      id: 'calc-temp',
      internalNo: 'CALC',
      direction: 'import',
      status: 'draft',
      entryPort: '',
      declarePort: '',
      importExportDate: '',
      declareDate: '',
      domesticConsignee: '',
      domesticCreditCode: '',
      overseasConsignor: '',
      consumptionUnit: '',
      transportMode,
      vesselName: '',
      blNo: '',
      tradeMode: '一般贸易',
      levyNature: '一般征税',
      contractNo: '',
      tradeCountry: '',
      originOrDestCountry: '',
      portOfLoadingOrDest: '',
      incoterm,
      currency,
      exchangeRate,
      packages: 1,
      packageType: '纸制或纤维板制盒/箱',
      grossWeight: 100,
      netWeight: 90,
      freight,
      freightCurrency: currency,
      freightMark: '3',
      insurance,
      insuranceCurrency: currency,
      insuranceMark: '3',
      otherFee,
      otherFeeCurrency: currency,
      otherFeeMark: '3',
      containerNo: '',
      marksAndRemarks: '',
      specialRelationshipConfirm: false,
      priceImpactConfirm: false,
      royaltyConfirm: false,
      items: [
        {
          id: 'c-1',
          itemNo: 1,
          hsCode: '0000000000',
          name: '测算商品',
          specModel: '',
          qty,
          unit: '件',
          legalQty1: qty,
          legalUnit1: '件',
          unitPrice: qty > 0 ? goodsValue / qty : goodsValue,
          totalPrice: goodsValue,
          currency,
          netWeight: 90,
          originCountry: '',
          destinationCountry: '中国',
          dutyMode: '照章征税',
          mfnDutyRate: dutyRate,
          vatRate,
          consumptionTaxMode: cMode,
          consumptionTaxRate: cRate,
          consumptionTaxSpecific: cSpecific,
        },
      ],
      attachments: [],
      createdAt: '',
      updatedAt: '',
    }),
    [transportMode, incoterm, currency, exchangeRate, goodsValue, freight, insurance, otherFee, qty, dutyRate, vatRate, cMode, cRate, cSpecific]
  );

  const result = useMemo(
    () =>
      calculateDeclarationTaxes(mockDeclaration, {
        allocationMethod: 'value',
        autoEstimateInsurance: autoIns,
      }),
    [mockDeclaration, autoIns]
  );

  const totalCostCny = result.totalDutiableValueCny + result.totalTax;
  const unitLandedCost = qty > 0 ? totalCostCny / qty : totalCostCny;

  return (
    <div className="max-w-5xl mx-auto px-5 py-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">进口完税价格与综合税费秒算器</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            客户报关前快速报价专用：自动区分 CIF / FOB / CFR / EXW 完税价格，支持从价/从量/复合消费税
          </p>
        </div>
        <button
          onClick={() => {
            setTransportMode('公路运输');
            setIncoterm('FOB');
            setCurrency('USD');
            setExchangeRate(DEFAULT_CURRENCY_RATES.USD);
            setGoodsValue(25000);
            setFreight(1200);
            setInsurance(0);
            setOtherFee(0);
            setDutyRate(8);
            setVatRate(13);
            setCMode('none');
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
        >
          <RefreshCw className="w-3.5 h-3.5" /> 重置示例
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 左侧参数表单 */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          {(transportMode.includes('公路') || transportMode.includes('铁路')) && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
              <strong>陆运完税价格提醒：</strong>
              公路/铁路进口运费仅计入「境外起运地 → 我国陆路口岸边境」的境外段运费，过关后的国内段拖车费不计入海关完税价格（需在运单/发票上拆分列明）。
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">运输方式</label>
              <select
                value={transportMode}
                onChange={(e) => setTransportMode(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
              >
                {TRANSPORT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">成交方式</label>
              <select
                value={incoterm}
                onChange={(e) => setIncoterm(e.target.value as Incoterm)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
              >
                {INCOTERMS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">结算币制 & 计征汇率</label>
              <div className="flex gap-2 min-w-0">
                <select
                  value={currency}
                  onChange={(e) => {
                    const c = e.target.value;
                    setCurrency(c);
                    if (DEFAULT_CURRENCY_RATES[c]) setExchangeRate(DEFAULT_CURRENCY_RATES[c]);
                  }}
                  className="w-22 shrink-0 border border-slate-300 rounded-lg px-2 py-2 bg-white"
                >
                  {Object.keys(DEFAULT_CURRENCY_RATES).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.001"
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(Number(e.target.value))}
                  className="min-w-0 flex-1 border border-slate-300 rounded-lg px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">货值总额 ({currency})</label>
              <input
                type="number"
                value={goodsValue}
                onChange={(e) => setGoodsValue(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">商品数量（用于单件成本/从量税）</label>
              <input
                type="number"
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {transportMode.includes('公路') || transportMode.includes('铁路')
                  ? `境外段运费 (${currency})`
                  : `国际运费 (${currency})`}
              </label>
              <input
                type="number"
                value={freight}
                onChange={(e) => setFreight(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">保险费 ({currency})</label>
              <input
                type="number"
                value={insurance}
                onChange={(e) => setInsurance(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">杂费 ({currency})</label>
              <input
                type="number"
                value={otherFee}
                onChange={(e) => setOtherFee(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoIns}
                  onChange={(e) => setAutoIns(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                FOB/CFR 未填保费时自动按 0.3% 计征
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">最惠国关税率 (%)</label>
              <input
                type="number"
                step="0.1"
                value={dutyRate}
                onChange={(e) => setDutyRate(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">进口增值税率 (%)</label>
              <select
                value={vatRate}
                onChange={(e) => setVatRate(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
              >
                <option value={13}>13%（一般工业/消费品）</option>
                <option value={9}>9%（农产品/图书/饲料等）</option>
                <option value={0}>0%（免征）</option>
              </select>
            </div>

            <div className="col-span-2 pt-2 border-t border-slate-100">
              <label className="block text-xs font-medium text-slate-600 mb-1">消费税计税模式（红酒/化妆品/豪车/卷烟等适用）</label>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={cMode}
                  onChange={(e) => setCMode(e.target.value as ConsumptionTaxMode)}
                  className="border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-xs"
                >
                  <option value="none">无消费税</option>
                  <option value="ad_valorem">从价定率（如红酒10%/高档化妆品15%）</option>
                  <option value="specific">从量定额（元/单位）</option>
                  <option value="compound">复合计税（比例+定额）</option>
                </select>
                {(cMode === 'ad_valorem' || cMode === 'compound') && (
                  <input
                    type="number"
                    step="0.1"
                    value={cRate}
                    onChange={(e) => setCRate(Number(e.target.value))}
                    placeholder="比例税率 %"
                    className="border border-slate-300 rounded-lg px-3 py-2 font-mono text-xs"
                  />
                )}
                {(cMode === 'specific' || cMode === 'compound') && (
                  <input
                    type="number"
                    step="0.1"
                    value={cSpecific}
                    onChange={(e) => setCSpecific(Number(e.target.value))}
                    placeholder="定额（元/单位）"
                    className="border border-slate-300 rounded-lg px-3 py-2 font-mono text-xs"
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 右侧计算结果面板 */}
        <div className="lg:col-span-5 bg-slate-900 text-white rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-blue-300 text-xs font-semibold">
              <Calculator className="w-4 h-4" /> 海关计税核算明细（人民币 CNY）
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-300">
                <span>折合人民币货值</span>
                <span className="font-mono">¥ {result.totalGoodsValueCny.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>计入运费 / 保费 / 杂费</span>
                <span className="font-mono text-xs">
                  ¥{result.totalFreightCny.toFixed(2)} / ¥{result.totalInsuranceCny.toFixed(2)} / ¥{result.totalOtherFeeCny.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-white pt-2 border-t border-slate-700">
                <span>海关完税价格</span>
                <span className="font-mono">¥ {result.totalDutiableValueCny.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>

            <div className="bg-slate-800/90 rounded-lg p-3.5 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-300">关税（{dutyRate}%）</span>
                <span className="font-mono text-amber-300">¥ {result.totalDuty.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-300">消费税</span>
                <span className="font-mono text-rose-300">¥ {result.totalConsumptionTax.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-300">进口增值税（{vatRate}%）</span>
                <span className="font-mono text-sky-300">¥ {result.totalVat.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-700 space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-slate-300 text-sm">预计应缴税费总额</span>
              <span className="text-2xl font-bold font-mono text-emerald-400">
                ¥ {result.totalTax.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between text-xs text-slate-200">
              <span>综合税负率：{result.comprehensiveTaxRate}%</span>
              <span>含税总成本：¥ {totalCostCny.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="text-xs text-slate-200 text-right">
              折合单件含税到岸成本：¥ {unitLandedCost.toFixed(2)} / 单位
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

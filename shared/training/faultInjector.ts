import { Declaration } from '../types/index.js';
import { LessonCheckpoint, SimulatedDocument, TrainingLesson } from '../types/training.js';

interface FaultSpec {
  id: string;
  apply: (dec: Declaration) => LessonCheckpoint;
}

function createCleanTemplate(): { dec: Declaration; docs: SimulatedDocument[] } {
  const dec: Declaration = {
    id: `drill-dec-${Date.now()}`,
    internalNo: `DRILL-${String(Math.floor(1000 + Math.random() * 9000))}`,
    direction: 'import',
    status: 'draft',
    entryPort: '2200 上海海关',
    declarePort: '2225 外港海关',
    importExportDate: '2026-12-01',
    declareDate: '2026-12-01',
    domesticConsignee: '上海智造精密机电进出口有限公司',
    domesticCreditCode: '91310115MA1K48921X',
    overseasConsignor: 'SIEMENS INDUSTRIAL DRIVES GMBH',
    consumptionUnit: '上海智造精密机电进出口有限公司',
    transportMode: '水路运输',
    vesselName: 'COSCO SHIPPING UNIVERSE / 042E',
    blNo: 'COSU6391827450',
    tradeMode: '一般贸易',
    levyNature: '一般征税',
    contractNo: 'SHZM-DE-20261201',
    tradeCountry: '德国',
    originOrDestCountry: '德国',
    portOfLoadingOrDest: '汉堡港 (HAMBURG)',
    incoterm: 'FOB',
    currency: 'EUR',
    exchangeRate: 7.762,
    packages: 12,
    packageType: '天然木箱',
    grossWeight: 690,
    netWeight: 590,
    freight: 1450,
    freightCurrency: 'EUR',
    freightMark: '3',
    insurance: 0.3,
    insuranceCurrency: 'EUR',
    insuranceMark: '1',
    otherFee: 0,
    otherFeeCurrency: 'EUR',
    otherFeeMark: '3',
    containerNo: 'CSNU7284910 (20GP)',
    marksAndRemarks: '天然木箱已加施IPPC标识，已备妥品牌授权书',
    specialRelationshipConfirm: false,
    priceImpactConfirm: false,
    royaltyConfirm: false,
    crossCheck: {
      invoice: { blNo: 'COSU6391827450', totalAmount: 22700, currency: 'EUR' },
      packingList: { packages: 12, grossWeight: 690, netWeight: 590 },
      billOfLading: { blNo: 'COSU6391827450', packages: 12, grossWeight: 690 },
    },
    items: [
      {
        id: 'dr-item-1',
        itemNo: 1,
        hsCode: '8501520000',
        name: '工业交流伺服电机',
        specModel: '4:境外品牌(其他)|3:不适用于进口报关单|交流多相伺服电动机|2.5kW|400V|数控机床驱动用|SIEMENS|1FK2206-2AF00',
        qty: 20,
        unit: '台',
        legalQty1: 20,
        legalUnit1: '台',
        unitPrice: 820,
        totalPrice: 16400,
        currency: 'EUR',
        netWeight: 380,
        originCountry: '德国',
        destinationCountry: '中国',
        dutyMode: '照章征税',
        mfnDutyRate: 8,
        vatRate: 13,
      },
      {
        id: 'dr-item-2',
        itemNo: 2,
        hsCode: '8483409000',
        name: '精密行星减速机',
        specModel: '4:境外品牌(其他)|3:不适用于进口报关单|伺服电机配套减速用|行星齿轮减速机|NEUGART|PLE080-010',
        qty: 20,
        unit: '台',
        legalQty1: 210,
        legalUnit1: '千克',
        unitPrice: 315,
        totalPrice: 6300,
        currency: 'EUR',
        netWeight: 210,
        originCountry: '德国',
        destinationCountry: '中国',
        dutyMode: '照章征税',
        mfnDutyRate: 8,
        vatRate: 13,
      },
    ],
    attachments: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const docs: SimulatedDocument[] = [
    {
      id: 'dr-inv',
      docType: 'commercial_invoice',
      title: '商业发票 (COMMERCIAL INVOICE)',
      docNo: 'SHZM-DE-20261201',
      date: '2026-12-01',
      sellerOrShipper: 'SIEMENS INDUSTRIAL DRIVES GMBH',
      buyerOrConsignee: '上海智造精密机电进出口有限公司',
      highlights: [
        { label: '价格条款', value: 'FOB HAMBURG (运费 EUR 1,450 / 保费 0.3%)', emphasis: true },
        { label: '结算币制', value: 'EUR (欧元)', emphasis: true },
      ],
      items: [
        {
          lineNo: 1,
          description: '工业交流伺服电机 (HS 8501520000)',
          qty: '20 台',
          unitPrice: 'EUR 820',
          amount: 'EUR 16,400',
          netWeight: '380 KG',
          origin: '德国',
        },
        {
          lineNo: 2,
          description: '精密行星减速机 (HS 8483409000)',
          qty: '20 台',
          unitPrice: 'EUR 315',
          amount: 'EUR 6,300',
          netWeight: '210 KG',
          origin: '德国',
        },
      ],
      summaryLines: [{ label: '发票总金额', value: 'EUR 22,700.00', emphasis: true }],
    },
    {
      id: 'dr-bl',
      docType: 'bill_of_lading',
      title: '海运提单 & 装箱单摘要 (B/L & P/L)',
      docNo: 'COSU6391827450',
      date: '2026-12-01',
      sellerOrShipper: 'SIEMENS INDUSTRIAL DRIVES GMBH',
      buyerOrConsignee: '上海智造精密机电进出口有限公司',
      highlights: [
        { label: '提运单号', value: 'COSU6391827450', emphasis: true },
        { label: '件数 / 包装', value: '12 天然木箱（已加施 IPPC 标识）', emphasis: true },
        { label: '毛重 / 净重', value: '690 KG / 590 KG', emphasis: true },
      ],
      summaryLines: [{ label: '明细净重', value: '380 KG + 210 KG = 590 KG' }],
    },
  ];

  return { dec, docs };
}

const FAULT_POOL: FaultSpec[] = [
  {
    id: 'fault-bl',
    apply: (dec) => {
      dec.blNo = 'COSU6391827458';
      return {
        id: 'dr-cp-bl',
        title: '修正提运单号（COSU6391827450）',
        category: '单单一致',
        weight: 25,
        fieldPath: 'header.blNo',
        ruleType: 'exact_text',
        expectedValue: 'COSU6391827450',
        explanation: '提运单号最后一位被篡改为 8，需按正本提单改为 COSU6391827450。',
        consequence: '舱单比对失败直接退单。',
      };
    },
  },
  {
    id: 'fault-gw',
    apply: (dec) => {
      dec.grossWeight = 560;
      return {
        id: 'dr-cp-gw',
        title: '修正表头毛重（690 KG）',
        category: '权重校验',
        weight: 25,
        fieldPath: 'header.grossWeight',
        ruleType: 'number_close',
        expectedValue: 690,
        tolerance: 0.1,
        explanation: '当前毛重 560 KG 小于净重 590 KG 且与提单 690 KG 不一致。',
        consequence: '毛重小于净重必然退单。',
      };
    },
  },
  {
    id: 'fault-pkg',
    apply: (dec) => {
      dec.packages = 15;
      return {
        id: 'dr-cp-pkg',
        title: '修正整票件数（12 件）',
        category: '单单一致',
        weight: 25,
        fieldPath: 'header.packages',
        ruleType: 'number_close',
        expectedValue: 12,
        tolerance: 0,
        explanation: '提单与箱单均为 12 件，当前草单误录为 15 件。',
        consequence: '件数与舱单不符无法放行。',
      };
    },
  },
  {
    id: 'fault-price',
    apply: (dec) => {
      dec.items[1].totalPrice = 6380;
      return {
        id: 'dr-cp-price',
        title: '修正第 2 项商品总价（6300 EUR）',
        category: '金额核对',
        weight: 25,
        fieldPath: 'item.1.totalPrice',
        ruleType: 'number_close',
        expectedValue: 6300,
        tolerance: 0.05,
        explanation: '20 × 315 = 6300 EUR，草单多录了 80 EUR，导致与发票总额 22700 EUR 不一致。',
        consequence: '总价算错导致多缴税款且单单不符。',
      };
    },
  },
  {
    id: 'fault-freight',
    apply: (dec) => {
      dec.freight = 0;
      return {
        id: 'dr-cp-freight',
        title: '补填进口 FOB 运费（1450 EUR）',
        category: '成交运保',
        weight: 25,
        fieldPath: 'header.freight',
        ruleType: 'number_close',
        expectedValue: 1450,
        tolerance: 1,
        explanation: '进口 FOB 成交必须填报国际运费 1450 EUR。',
        consequence: '漏报运费构成少报完税价格风险。',
      };
    },
  },
  {
    id: 'fault-hs',
    apply: (dec) => {
      dec.items[0].hsCode = '85015200';
      return {
        id: 'dr-cp-hs',
        title: '补全第 1 项 10 位 HS 编码（8501520000）',
        category: '规范申报',
        weight: 25,
        fieldPath: 'item.0.hsCode',
        ruleType: 'hs_exact',
        expectedValue: '8501520000',
        explanation: '中国海关申报必须填满 10 位纯数字 HS 编码，当前少了末尾两位 00。',
        consequence: '单一窗口格式校验直接报错退回。',
      };
    },
  },
];

/**
 * 动态生成一局包含 3~4 个随机退单坑的「随机错单找茬」实训关卡
 * 可选传入 focusCategory，优先注入对应薄弱维度的坑点实现定向特训
 */
export function generateRandomDrill(faultCount = 3, focusCategory?: string): TrainingLesson {
  const { dec, docs } = createCleanTemplate();
  const focusKw = focusCategory?.trim() || '';

  let orderedPool = [...FAULT_POOL].sort(() => Math.random() - 0.5);
  if (focusKw) {
    // 预检每个 fault 的分类标签，把命中的薄弱维度坑点排在最前面
    const scored = orderedPool.map((f) => {
      const probe = structuredClone(dec);
      const cp = f.apply(probe);
      const hit =
        cp.category.includes(focusKw) ||
        focusKw.includes(cp.category) ||
        (focusKw.includes('运保') && f.id === 'fault-freight') ||
        (focusKw.includes('单单') && (f.id === 'fault-gw' || f.id === 'fault-price' || f.id === 'fault-bl')) ||
        (focusKw.includes('归类') && f.id === 'fault-hs');
      return { f, hit };
    });
    orderedPool = [
      ...scored.filter((x) => x.hit).map((x) => x.f),
      ...scored.filter((x) => !x.hit).map((x) => x.f),
    ];
  }

  const picked = orderedPool.slice(0, Math.min(faultCount, FAULT_POOL.length));
  const checkpoints = picked.map((f) => f.apply(dec));

  return {
    id: `random-drill-${Date.now()}`,
    order: 99,
    title: focusKw ? `🎯 错题定向特训（主攻：${focusKw}）` : '⚡ 随机错单找茬特训',
    subtitle: focusKw
      ? `已针对你的薄弱维度「${focusKw}」定向注入 ${checkpoints.length} 个高发退单坑，逐一攻克！`
      : `本局系统已随机藏入 ${checkpoints.length} 个经典退单隐患，限时找出并全部修对！`,
    difficulty: 2,
    estimatedMinutes: 4,
    mode: 'fix_errors',
    tags: focusKw ? ['定向特训', focusKw, '错题攻克'] : ['随机找茬', '无限刷题', '火眼金睛'],
    briefing: focusKw
      ? `本局定向特训根据你的历史薄弱项「${focusKw}」，在一票标准德国进口单里定向埋入了 ${checkpoints.length} 处隐患。请对照左侧正本单据仔细核对并全部修对！`
      : `本局随机找茬已在一份标准德国进口单里偷偷篡改了 ${checkpoints.length} 处关键数据。请对照左侧正本单据逐栏核对，揪出全部隐患并点击「交卷批改」！`,
    objectives: [
      `找出并修复隐藏在本单中的全部 ${checkpoints.length} 个退单隐患`,
      '确保最终交卷 0 红灯，全部考点一次通过',
    ],
    hints: checkpoints.map((c) => `排查方向：留意「${c.category}」相关栏位`),
    documents: docs,
    initialDeclaration: dec,
    checkpoints,
    passScore: 80,
    isRandomDrill: true,
  };
}

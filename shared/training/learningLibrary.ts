import { Declaration } from '../types/index.js';

export interface CustomsFlowStep {
  stepNo: number;
  title: string;
  actor: string;
  plainSummary: string;
  keyDocs: string[];
  pitfall: string;
  recommendedLessonId?: string;
  recommendedLessonLabel?: string;
}

export interface GlossaryEntry {
  id: string;
  term: string;
  abbr?: string;
  cn: string;
  category: '价格条款' | '提单与运输' | '发票与箱单' | '包装与重量' | '合规与检疫';
  whereSeen: string;
  example: string;
}

export interface CrisisOption {
  id: string;
  label: string;
  isBest: boolean;
  feedback: string;
}

export interface CrisisScenario {
  id: string;
  title: string;
  tag: string;
  urgency: '高危' | '高频' | '必考';
  situation: string;
  options: CrisisOption[];
  standardSteps: string[];
  clientScript: string;
}

export interface AttachedDocCheckItem {
  code: string;
  name: string;
  required: 'mandatory' | 'conditional';
  reason: string;
}

/**
 * 报关全流程交互全景课：进口 7 步 + 出口 7 步
 */
export const CUSTOMS_FLOW_STEPS: Record<'import' | 'export', CustomsFlowStep[]> = {
  import: [
    {
      stepNo: 1,
      title: '海外发货 & 收集三单原件',
      actor: '海外卖方 / 进口商',
      plainSummary: '国外装船或起飞后，买方会收到三份最核心的单据：商业发票（多少钱）、装箱单（多少件、多重）、提运单（谁运的、提单号是多少）。',
      keyDocs: ['商业发票 (Commercial Invoice)', '装箱单 (Packing List)', '海运提单 (B/L) 或空运主单 (AWB)'],
      pitfall: '新手最容易漏掉审单这一步——直接把客户发的单子照抄，结果发票金额、箱单件数和提单毛重互相打架！',
      recommendedLessonId: 'lesson-1',
      recommendedLessonLabel: '去练第 1 关：看单录表头',
    },
    {
      stepNo: 2,
      title: '三单交叉核对（单单一致）',
      actor: '报关制单员',
      plainSummary: '开录前先把发票、箱单、提单摆在一起对 4 组死数字：提单号一致、总件数一致、总毛重一致、总净重等于各商品净重之和且小于毛重。',
      keyDocs: ['三单核对草稿', '买卖合同 (Contract)'],
      pitfall: '客户经常改了箱数却忘了改提单，或者单价×数量算错几美元，必须申报前找客户确认出更正单据。',
      recommendedLessonId: 'lesson-2',
      recommendedLessonLabel: '去练第 2 关：三单找茬',
    },
    {
      stepNo: 3,
      title: 'HS 商品归类 & 监管/协定税率核查',
      actor: '归类专员 / 报关员',
      plainSummary: '根据中文品名、材质、原理、功率和用途确定中国海关 10 位 HS 编码，查清关税、增值税、消费税及是否需要法检（A）、自动进口许可证（O）或 RCEP 原产地证降税。',
      keyDocs: ['产品说明书 / 铭牌照片', '原产地证 (CO / RCEP / FORM E)', '品牌授权书 / 3C / 旧机电中检证'],
      pitfall: '切忌凭英文直译猜编码！机电看功率/功能、食品看加工程度、服装先分针织(61章)还是梭织(62章)。',
      recommendedLessonId: 'lesson-4',
      recommendedLessonLabel: '去练第 4 关：HS归类与规范申报',
    },
    {
      stepNo: 4,
      title: '单一窗口预录入 & 随附单证上传',
      actor: '报关制单员',
      plainSummary: '登录「中国国际贸易单一窗口」填报报关单表头（含 FOB/CIF/CFR 运保费、价格三项确认）、商品明细（规范申报要素用 | 隔开），并把发票/箱单/提单/证照扫描件作为随附单证上传。',
      keyDocs: ['进出口货物报关单预录入草单', '全套随附单证 PDF'],
      pitfall: 'FOB 漏填运保费、CIF 重复填运费、规范要素超 255 字节、天然木箱漏填 IPPC 备注是最高发 4 大退单雷区。',
      recommendedLessonId: 'lesson-3',
      recommendedLessonLabel: '去练第 3 关：成交方式与运保费',
    },
    {
      stepNo: 5,
      title: '发送电子申报 & 海关审单/查验',
      actor: '海关电子审单中心 / 现场海关',
      plainSummary: '点击申报后，先过海关电脑逻辑审单，再分流：绿色通道直接出税单；如命中布控（如高风险品名、随机抽查、价格质疑），则转人工审价或现场开箱查验。',
      keyDocs: ['海关电子回执', '查验通知书 / 价格说明'],
      pitfall: '碰到布控查验不要慌，第一时间核对货物的实物数量、铭牌、包装 IPPC 章与报关单是否完全一致。',
      recommendedLessonId: 'lesson-8',
      recommendedLessonLabel: '去练第 8 关：品牌与旧机电合规大考',
    },
    {
      stepNo: 6,
      title: '出税单 & 电子缴税核销',
      actor: '企业财务 / 报关行',
      plainSummary: '审单通过后，单一窗口会推送《海关进口关税/消费税/增值税专用缴款书》，通过企业三方协议在线扣款完成缴税核销。',
      keyDocs: ['海关进口关税/增值税专用缴款书'],
      pitfall: '消费税属于价内税，红酒/高档化妆品必须用 (完税价+关税) ÷ (1-消费税率) × 消费税率 核算。',
      recommendedLessonId: 'lesson-5',
      recommendedLessonLabel: '去练第 5 关：红酒消费税与木箱IPPC',
    },
    {
      stepNo: 7,
      title: '海关放行 & 换单提货归档',
      actor: '货代 / 拖车行 / 单证员',
      plainSummary: '缴税核销且查验无异常后，海关下发「放行」电子回执；持提货单（D/O）去码头或机场提货，最后把报关单、税单、发票箱单整理归档留存至少 3 年备查。',
      keyDocs: ['放行通知书', '提货单 (D/O)', '全套归档凭证'],
      pitfall: '提货前注意核查港区免费堆存期和免箱期，放行后拖延提柜会产生高额滞港/滞箱费。',
      recommendedLessonId: 'lesson-7',
      recommendedLessonLabel: '去练第 7 关：CFR与RCEP享惠',
    },
  ],
  export: [
    {
      stepNo: 1,
      title: '备货订舱 & 确认截关时间',
      actor: '外贸业务 / 货代',
      plainSummary: '工厂生产备货完成后向货代订舱，拿到订舱确认书（S/O）和提单号，明确截单、截港、截关三大死线时间。',
      keyDocs: ['订舱委托书', '订舱确认书 (S/O)'],
      pitfall: '千万看准截关时间！报关单如果临近截关才因低级错误退单，极易导致货物赶不上船被甩柜。',
    },
    {
      stepNo: 2,
      title: '装箱进港 & 传输预配舱单',
      actor: '拖车行 / 船代',
      plainSummary: '货物装柜送进码头堆场（运抵），船代向海关发送「预配舱单」，码头向海关发送「运抵报告」。有预配舱单和运抵数据才能正式报关。',
      keyDocs: ['装箱单 (Packing List)', '集装箱封条号', '预配舱单回执'],
      pitfall: '报关单上的提运单号、件数、总毛重必须与船代发送的预配舱单 100% 一致，差 1 公斤都过不了比对。',
    },
    {
      stepNo: 3,
      title: '制作出口报关单证 & 危品/商检核查',
      actor: '出口单证员 / 报关员',
      plainSummary: '整理商业发票、装箱单、合同，核对 10 位出口 HS 编码及出口退税率；如涉及锂电池、化工品或法检品，须提前办妥危包证（N）或出境电子底账。',
      keyDocs: ['出口商业发票', '出口装箱单', '危包证 / UN38.3 / 商检底账号'],
      pitfall: '锂电池出口最忌瞒报或漏填危包证号，海事与海关联合查验扣柜代价极高。',
      recommendedLessonId: 'lesson-6',
      recommendedLessonLabel: '去练第 6 关：新能源逆变器+锂电池出口',
    },
    {
      stepNo: 4,
      title: '单一窗口录单 & 运保费核算',
      actor: '报关制单员',
      plainSummary: '在单一窗口填报出口报关单；注意出口 CIF 成交时应如实填写已包含的运费和保费，方便海关反推实际离岸价（FOB）供后续出口退税使用。',
      keyDocs: ['出口报关单草单', '随附单证 PDF'],
      pitfall: '出口填报「出口享惠情况」要选清楚（一般选 0:出口货物在最终目的国不享受优惠关税，有产地证享惠则选 1）。',
      recommendedLessonId: 'lesson-6',
      recommendedLessonLabel: '去练第 6 关出口实战',
    },
    {
      stepNo: 5,
      title: '电子申报 & 审单/查验',
      actor: '海关电子审单中心',
      plainSummary: '系统自动比对预配舱单与报关单数据，通过则进入放行队列；若命中查验（品牌知识产权、退税高风险、危化品），现场开箱查验。',
      keyDocs: ['报关单电子回执', '品牌授权书 / 厂检单'],
      pitfall: '出口带知名 Logo 货物一定先在海关总署知识产权备案系统查询，无授权切勿擅自申报。',
    },
    {
      stepNo: 6,
      title: '海关放行 & 装船离境结关',
      actor: '码头 / 船公司',
      plainSummary: '海关放行后码头安排装船，船舶开航后船公司发清洁载货舱单，海关完成「结关」确认。',
      keyDocs: ['海关放行回执', '正本海运提单 (B/L)'],
      pitfall: '装船开航后要及时核对船公司结关状态，如长期未结关会影响财务出口退税。',
    },
    {
      stepNo: 7,
      title: '下载电子报关单 & 财务退税归档',
      actor: '外贸财务 / 单证员',
      plainSummary: '结关后在单一窗口下载带海关电子签章的正式出口报关单，连同增值税发票、提单、结汇水单交财务办理出口退税。',
      keyDocs: ['正式出口货物报关单 PDF', '退税全套备案单证'],
      pitfall: '报关单品名、数量、金额必须与工厂开具的增值税专用发票严格一致，否则税务局不予退税！',
    },
  ],
};

/**
 * 52 条报关员每日必看的外贸英文单证速查词典
 */
export const TRADE_DOC_GLOSSARY: GlossaryEntry[] = [
  // 价格条款
  { id: 'g-1', term: 'Cost, Insurance and Freight', abbr: 'CIF', cn: '成本+保险费+运费（到岸价）', category: '价格条款', whereSeen: '商业发票 / 合同', example: 'CIF SHANGHAI（卖方付海运费和保费，进口报关运保填0）' },
  { id: 'g-2', term: 'Free On Board', abbr: 'FOB', cn: '船上交货（离岸价）', category: '价格条款', whereSeen: '商业发票 / 合同', example: 'FOB LOS ANGELES（进口报关必须补填运费和保费）' },
  { id: 'g-3', term: 'Cost and Freight', abbr: 'CFR / C&F', cn: '成本加运费', category: '价格条款', whereSeen: '商业发票 / 合同', example: 'CFR QINGDAO（进口运费填0，只补填保险费）' },
  { id: 'g-4', term: 'Ex Works', abbr: 'EXW', cn: '工厂交货价', category: '价格条款', whereSeen: '商业发票 / 报价单', example: 'EXW MUNICH（进口要把国外提货费+国际运保费全算进去）' },
  { id: 'g-5', term: 'Delivered Duty Paid', abbr: 'DDP', cn: '完税后交货', category: '价格条款', whereSeen: '跨境电商/门到门合同', example: 'DDP HAMBURG（卖方承担至目的地的全部运费与清关税费）' },
  { id: 'g-6', term: 'Free Carrier', abbr: 'FCA', cn: '货交承运人', category: '价格条款', whereSeen: '空运/多式联运发票', example: 'FCA FRANKFURT AIRPORT（常用于空运和集装箱交货）' },
  { id: 'g-7', term: 'Delivered At Place', abbr: 'DAP', cn: '目的地交货（不含进口关税）', category: '价格条款', whereSeen: '欧洲陆运/铁路单据', example: 'DAP BERLIN WAREHOUSE' },

  // 提单与运输
  { id: 'g-8', term: 'Bill of Lading', abbr: 'B/L', cn: '海运提单（物权凭证）', category: '提单与运输', whereSeen: '海运提单抬头', example: 'B/L No.: OOLU2719048820（填进报关单「提运单号」）' },
  { id: 'g-9', term: 'Air Waybill', abbr: 'AWB / MAWB', cn: '航空运单 / 空运主单', category: '提单与运输', whereSeen: '空运单右上角', example: 'AWB No.: 999-82741055（前3位是航空公司代码）' },
  { id: 'g-10', term: 'House Air Waybill', abbr: 'HAWB', cn: '空运分运单', category: '提单与运输', whereSeen: '货代空运分单', example: '报关通常需按舱单格式填「主单号_分单号」或主单号' },
  { id: 'g-11', term: 'Freight Prepaid', abbr: 'PP / PREPAID', cn: '运费预付（发货人已付）', category: '提单与运输', whereSeen: '提单底部运费条款', example: 'FREIGHT PREPAID（通常对应 CIF / CFR 成交条款）' },
  { id: 'g-12', term: 'Freight Collect', abbr: 'CC / COLLECT', cn: '运费到付（收货人付）', category: '提单与运输', whereSeen: '提单底部运费条款', example: 'FREIGHT COLLECT（通常对应 FOB / EXW，进口须申报运费）' },
  { id: 'g-13', term: 'Shipper / Consignor', abbr: 'SHPR', cn: '托运人 / 发货人', category: '提单与运输', whereSeen: '提单左上角', example: '进口看这里找「境外发货人」' },
  { id: 'g-14', term: 'Consignee', abbr: 'CNEE', cn: '收货人', category: '提单与运输', whereSeen: '提单左侧第二栏', example: '进口看这里找「境内收货人」；若写 TO ORDER 需背书' },
  { id: 'g-15', term: 'Notify Party', abbr: 'NOTIFY', cn: '通知人（到港通知对象）', category: '提单与运输', whereSeen: '提单左侧第三栏', example: 'SAME AS CONSIGNEE（同收货人）' },
  { id: 'g-16', term: 'Vessel / Voyage', abbr: 'VSL / VOY', cn: '船名 / 航次', category: '提单与运输', whereSeen: '提单中部航运栏', example: 'OOCL JAPAN / 118W（填报「运输工具名称及航次号」）' },
  { id: 'g-17', term: 'Port of Loading', abbr: 'POL', cn: '装货港 / 启运港', category: '提单与运输', whereSeen: '提单港口栏', example: 'POL: OSAKA, JAPAN（可据此判断启运国：日本）' },
  { id: 'g-18', term: 'Port of Discharge', abbr: 'POD', cn: '卸货港 / 目的港', category: '提单与运输', whereSeen: '提单港口栏', example: 'POD: SHANGHAI, CHINA' },
  { id: 'g-19', term: 'Full Container Load', abbr: 'FCL', cn: '整箱货（包整个集装箱）', category: '提单与运输', whereSeen: '提单运输条款', example: '1x40HQ FCL / CY-CY' },
  { id: 'g-20', term: 'Less than Container Load', abbr: 'LCL', cn: '拼箱货（和别人拼一个柜）', category: '提单与运输', whereSeen: '提单运输条款', example: 'LCL / CFS-CFS（小批量散货常见）' },
  { id: 'g-21', term: 'Container Yard to Container Yard', abbr: 'CY-CY', cn: '堆场到堆场（标准整箱交接）', category: '提单与运输', whereSeen: '提单交接条款', example: 'FCL/FCL CY-CY' },
  { id: 'g-22', term: 'Estimated Time of Departure / Arrival', abbr: 'ETD / ETA', cn: '预计开船日 / 预计到港日', category: '提单与运输', whereSeen: '船期表 / 到货通知', example: 'ETA: 2026-12-05（用来安排提前申报时间）' },
  { id: 'g-23', term: 'Delivery Order', abbr: 'D/O', cn: '提货单（换单凭证）', category: '提单与运输', whereSeen: '码头提货环节', example: '放行后凭 D/O 安排拖车去港区提柜' },
  { id: 'g-24', term: 'Telex Release', abbr: 'TELEX', cn: '电放（免寄纸质正本提单）', category: '提单与运输', whereSeen: '提单放货方式', example: 'SURRENDERED / TELEX RELEASE（近洋航线极常见）' },
  { id: 'g-25', term: 'Container No. / Seal No.', abbr: 'CNTR / SEAL', cn: '集装箱号 / 铅封号', category: '提单与运输', whereSeen: '提单底部箱封栏', example: 'OOLU4829102 / SL882910（箱号为4字母+7数字）' },

  // 发票与箱单
  { id: 'g-26', term: 'Commercial Invoice', abbr: 'CI / INV', cn: '商业发票（报关核心价格凭证）', category: '发票与箱单', whereSeen: '单据顶部标题', example: 'INVOICE NO. JP-INV-20261129' },
  { id: 'g-27', term: 'Packing List', abbr: 'PL / P/L', cn: '装箱单（件数、毛重、净重核心凭证）', category: '发票与箱单', whereSeen: '单据顶部标题', example: '用来核对总件数、包装种类与逐项净重' },
  { id: 'g-28', term: 'Proforma Invoice', abbr: 'PI', cn: '形式发票（报价/预付凭证）', category: '发票与箱单', whereSeen: '成交前确认单', example: '注意：正式报关应以 Commercial Invoice 为准，不能拿旧 PI 凑数' },
  { id: 'g-29', term: 'Shipping Marks / No Marks', abbr: 'N/M', cn: '唛头 / 无唛头', category: '发票与箱单', whereSeen: '箱单/发票左侧栏', example: '外箱没印特殊图案/编号时，报关单备注填 N/M' },
  { id: 'g-30', term: 'Country of Origin', abbr: 'C/O / COO', cn: '原产国（实际制造国）', category: '发票与箱单', whereSeen: '发票商品列 / 原产地证', example: 'Country of Origin: GERMANY（决定能否享协定税率）' },
  { id: 'g-31', term: 'Unit Price / Total Amount', abbr: 'U/P / AMT', cn: '单价 / 总金额', category: '发票与箱单', whereSeen: '发票金额栏', example: '审单必算：Qty × Unit Price 必须等于 Amount' },
  { id: 'g-32', term: 'Harmonized System Code', abbr: 'HS Code', cn: '海关商品编码（税号）', category: '发票与箱单', whereSeen: '发票参考栏 / 报关单', example: '国外发票常只写前6位，中国报关必须补齐为 10 位纯数字' },
  { id: 'g-33', term: 'Sales Contract / Purchase Order', abbr: 'S/C / P/O', cn: '销售合同号 / 采购订单号', category: '发票与箱单', whereSeen: '发票头部参考号', example: '可填进报关单「合同协议号」栏位' },
  { id: 'g-34', term: 'Free of Charge / No Commercial Value', abbr: 'FOC / NCV', cn: '免费赠送 / 无商业价值', category: '发票与箱单', whereSeen: '样品/免费备件发票', example: '海关提醒：就算免费样品也要申报合理货值，不能填 0 元报关！' },

  // 包装与重量
  { id: 'g-35', term: 'Gross Weight', abbr: 'G.W.', cn: '毛重（货物 + 外箱/托盘总重）', category: '包装与重量', whereSeen: '箱单 / 提单汇总栏', example: '铁律：总毛重必须严格大于（或至少等于）总净重！' },
  { id: 'g-36', term: 'Net Weight', abbr: 'N.W.', cn: '净重（去掉外包装的纯货重）', category: '包装与重量', whereSeen: '箱单 / 发票明细', example: '铁律：表头总净重必须等于所有商品净重之和' },
  { id: 'g-37', term: 'Cubic Meter / Measurement', abbr: 'CBM / MEAS', cn: '体积（立方米）', category: '包装与重量', whereSeen: '箱单 / 提单尺码栏', example: '12.5 CBM（拼箱与空运泡货计费核心依据）' },
  { id: 'g-38', term: 'Cartons / Boxes', abbr: 'CTNS / CTN', cn: '纸箱', category: '包装与重量', whereSeen: '件数包装栏', example: '18 CTNS → 报关单选「纸制或纤维板制盒/箱」' },
  { id: 'g-39', term: 'Plywood Cases', abbr: 'PLYWOOD', cn: '胶合板箱（人造免熏蒸木箱）', category: '包装与重量', whereSeen: '箱单包装说明', example: '对应报关单「再生木箱/胶合板箱」，无需 IPPC 熏蒸章' },
  { id: 'g-40', term: 'Natural Wooden Cases / Crates', abbr: 'WOODEN', cn: '天然实木箱（原木包装）', category: '包装与重量', whereSeen: '箱单包装说明', example: '必须具备 IPPC 熏蒸/热处理标识，否则口岸查验直接扣货！' },
  { id: 'g-41', term: 'Pallets / Skids', abbr: 'PLTS / PALLET', cn: '托盘 / 栈板', category: '包装与重量', whereSeen: '箱单件数栏', example: '注意区分塑料托盘、胶合板托盘还是天然实木托盘' },
  { id: 'g-42', term: 'Pieces / Sets / Units', abbr: 'PCS / SETS', cn: '件 / 个 / 套 / 台', category: '包装与重量', whereSeen: '数量栏', example: '注意成交单位与海关法定第一单位（如千克/升/台）的换算' },

  // 合规与检疫
  { id: 'g-43', term: 'International Plant Protection Convention', abbr: 'IPPC', cn: '国际木质包装检疫熏蒸标识', category: '合规与检疫', whereSeen: '天然木箱外侧 / 熏蒸证明', example: '麦穗图标 + 国家码 + 处理商码 + HT/MB（实木进出境必查）' },
  { id: 'g-44', term: 'Regional Comprehensive Economic Partnership', abbr: 'RCEP', cn: '区域全面经济伙伴关系协定（原产地降税）', category: '合规与检疫', whereSeen: '日韩澳新东盟原产地证', example: '凭有效 RCEP 原产地证可享协定优惠关税' },
  { id: 'g-45', term: 'Certificate of Origin', abbr: 'CO / FORM E', cn: '原产地证书（一般/东盟优惠产地证）', category: '合规与检疫', whereSeen: '随附单证原件', example: 'FORM E 适用于中国-东盟自贸区享惠进口' },
  { id: 'g-46', term: 'Material Safety Data Sheet', abbr: 'MSDS / SDS', cn: '化学品安全技术说明书', category: '合规与检疫', whereSeen: '化工品/电池/液体出口', example: '判断货物是否属危险品及危化分类的核心技术文件' },
  { id: 'g-47', term: 'UN38.3 Test Report', abbr: 'UN38.3', cn: '锂电池联合国安全运输测试报告', category: '合规与检疫', whereSeen: '锂电池/带电产品海空运', example: '锂电池进出境运输与危包鉴定的必备测试报告' },
  { id: 'g-48', term: 'China Compulsory Certification', abbr: '3C / CCC', cn: '中国强制性产品认证（或免办证明）', category: '合规与检疫', whereSeen: '电器/机电产品进口', example: '监管条件含 L 时需核查是否需 3C 证书或科研/产线免办证明' },
  { id: 'g-49', term: 'Pre-shipment Inspection (CCIC)', abbr: 'CCIC', cn: '旧机电装运前检验（中检）', category: '合规与检疫', whereSeen: '二手设备/旧机电进口', example: '进口旧机电必须在国外发运前做好 CCIC 装运前检验' },
  { id: 'g-50', term: 'Dangerous Goods', abbr: 'DG / HAZMAT', cn: '危险货物（如 9 类锂电池/3 类易燃液）', category: '合规与检疫', whereSeen: '海空运订舱与危申报', example: '出口须办《出境危险货物运输包装使用鉴定结果单》（危包证）' },
  { id: 'g-51', term: 'Royalty / License Fee', abbr: 'ROYALTY', cn: '特许权使用费（专利/商标许可费）', category: '合规与检疫', whereSeen: '价格申报三项确认', example: '若合同约定另行向境外支付专利/品牌提成，须如实确认申报' },
  { id: 'g-52', term: 'Authorized Economic Operator', abbr: 'AEO', cn: '海关经认证的经营者（高信用企业）', category: '合规与检疫', whereSeen: '企业资质与信用等级', example: 'AEO 高级认证企业可享受极低查验率与优先通关便利' },

  // 陆运公路/铁路口岸高频术语
  { id: 'g-53', term: 'Road Manifest / Six-Copy Manifest', abbr: '六联单 / 载货清单', cn: '公路电子舱单 / 跨境公路载货清单', category: '提单与运输', whereSeen: '中港车 / 陆路口岸过卡申报', example: '报关单件数、毛重必须与车行申报的电子公路舱单（六联单）100% 捆绑一致，否则卡口直接拦车' },
  { id: 'g-54', term: 'CMR Road Consignment Note', abbr: 'CMR', cn: '国际公路货物运输运单（国际汽运提单）', category: '提单与运输', whereSeen: '中亚/中欧/东南亚跨境公路整车与零担', example: '公路运输对应的运单号可填入报关单「提运单号」栏位，随附扫描件备查' },
  { id: 'g-55', term: 'Transports Internationaux Routiers', abbr: 'TIR', cn: '国际公路运输公约（跨境一车到底封志通关）', category: '提单与运输', whereSeen: '中俄 / 中哈 / 中欧跨境卡航', example: '持 TIR 证并加施海关封志的货车，途经缔约国过境通常免开箱查验' },
  { id: 'g-56', term: 'H986 Large Container/Vehicle Scanner', abbr: 'H986 机检', cn: '大型集装箱/货车非侵入式 X 光机检系统', category: '合规与检疫', whereSeen: '陆路口岸卡口查验通道', example: '布控机检时司机直接开车过 H986 通道扫描，图像与申报品名/件数一致即可秒放，免掏箱' },
  { id: 'g-57', term: 'Truck Detention / Demurrage Fee', abbr: '压车费', cn: '陆路口岸滞留压车费（按天/按小时计费）', category: '提单与运输', whereSeen: '跨境车队结算单 / 异常费用', example: '单证没齐、舱单报错或查验延误导致货车在口岸过夜，通常按 800~2,500 元/天收压车费' },
  { id: 'g-58', term: 'Transshipment / Cross-docking at Border', abbr: '过驳 / 换装', cn: '陆路口岸货场吊装换车（中国车换外籍车）', category: '提单与运输', whereSeen: '友谊关 / 霍尔果斯 / 满洲里等边境口岸', example: '部分边境口岸需在监管货场由国内车过驳到外籍货车，换装前后务必核对实际件数与包装完好' },
  { id: 'g-59', term: 'Border Petty Trade (0139)', abbr: '0139 边境小额', cn: '边境小额贸易（陆路边境口岸高频监管方式）', category: '合规与检疫', whereSeen: '报关单「监管方式」栏（广西/云南/新疆/内蒙古等）', example: '经批准的边境地区企业通过陆路口岸与毗邻国家开展贸易时常见监管代码 0139' },
  { id: 'g-60', term: 'International Railway Consignment Note', abbr: 'SMGS 铁路运单', cn: '国际铁路联运运单（中欧/中亚班列）', category: '提单与运输', whereSeen: '中欧班列 / 铁路口岸报关', example: '铁路运输方式对应监管申报的运单凭证，注意确认箱号、车皮号与始发/目的站' },
];

/**
 * 10 大一线口岸突发应急情景演练库（带标准处置流程 + 可直接复制的沟通话术）
 */
export const CRISIS_SCENARIOS: CrisisScenario[] = [
  {
    id: 'cr-01',
    title: '客户发来的箱单总毛重比提单少 30 KG，今晚 8 点截关！',
    tag: '单单冲突',
    urgency: '高频',
    situation: '出口海运整箱单，船代刚发来预配舱单显示毛重 1,850 KG，但工厂给的装箱单写的是 1,820 KG。业务员催你：“就差 30 公斤，你先随便按箱单报了再说！”你应该怎么做？',
    options: [
      { id: 'a', label: '听业务员的，先按箱单 1,820 KG 发申报，能过就行', isBest: false, feedback: '肯定退单！出口报关单毛重必须与预配舱单比对一致，强行申报会被系统直接秒退，反而耽误截关。' },
      { id: 'b', label: '立刻核实实际过磅重量，同步让工厂改箱单或货代改舱单，统一后再报', isBest: true, feedback: '完全正确！一线铁律是“实货为准、舱单与报关单 100% 匹配”，先查进港磅单定真实重量，把不一致的那一方立刻改平再申报，才能一次放行不甩柜。' },
      { id: 'c', label: '直接把箱单和提单都改成 1,850 KG，不用通知工厂和客户', isBest: false, feedback: '私自改单不告知客户会导致后期国外清关单据与报关底单冲突，留下严重风险隐患。' },
    ],
    standardSteps: [
      '第一步：立刻找拖车行/码头要实际进港过磅单，确认真实毛重到底是 1,850 KG 还是 1,820 KG；',
      '第二步：若以舱单 1,850 KG 为准，让工厂/业务 5 分钟内重出一份 1,850 KG 的电子箱单；若以箱单为准，立刻通知货代向船代申请更正预配舱单；',
      '第三步：确认舱单、箱单、报关单三者数字完全一致后再点击申报。',
    ],
    clientScript: '【发给业务/客户】您好，这票货系统比对发现船代预配舱单毛重为 1,850 KG，但箱单为 1,820 KG（差 30 KG）。海关系统会自动比对舱单重量，不一致会直接退单影响今晚 8 点截关。麻烦立刻确认一下实际进港过磅重，如果是 1,850 KG 请 10 分钟内更新一下电子箱单，我们马上申报确保准时上船！',
  },
  {
    id: 'cr-02',
    title: '客户嫌麻烦，让你把「天然实木箱」写成「胶合板箱」躲检疫',
    tag: '木箱 IPPC',
    urgency: '高危',
    situation: '一票从欧洲进口的精密设备装在天然松木箱里，国外忘记加施 IPPC 熏蒸章。客户私信你：“报关单包装你选再生木/胶合板箱不就不用查 IPPC 了吗？帮个忙！”你该怎么处理？',
    options: [
      { id: 'a', label: '帮客户选成胶合板箱，赌海关不会抽到查验', isBest: false, feedback: '绝对红线！这属于伪报包装性质、逃避进境检疫监管，一旦查验开箱发现原木无 IPPC 章，轻则退运/销毁，重则行政处罚并拉低企业信用等级！' },
      { id: 'b', label: '坚决拒绝伪报，如实申报「天然木箱」，并告知客户需配合海关现场熏蒸或整改处理', isBest: true, feedback: '专业过硬！守住合规底线既保护自己也保护客户免受巨额罚款和信用降级，主动给出后续除害处理方案才是资深关务的做法。' },
      { id: 'c', label: '把包装种类留空，选「其他包装」蒙混过关', isBest: false, feedback: '选其他包装同样属于申报不实，无法规避木质包装检疫查验责任。' },
    ],
    standardSteps: [
      '第一步：明确向客户说明伪报木包装属于逃避检疫的严重违规，绝不能把天然木箱报成胶合板箱；',
      '第二步：核实箱体四面是否真无 IPPC 标识，如确实漏盖，如实申报「天然木箱」并提前准备向现场海关申报无标识木包装；',
      '第三步：配合口岸检疫部门在指定监管场地进行熏蒸/热处理除害或拆换合规包装，拿到检疫合格证明后提货。',
    ],
    clientScript: '【发给客户】您好，这批货外箱是天然实木且目前无 IPPC 标识，按海关检疫规定绝对不能报成胶合板箱，否则查验属于伪报包装，会面临处罚甚至整票退运，也会影响贵司海关信用。建议我们如实申报天然木箱，我这边同步帮您联系口岸监管库安排合规除害熏蒸处理，把滞港成本降到最低。',
  },
  {
    id: 'cr-03',
    title: '报关单刚放行，发现把币制「EUR 欧元」错报成了「USD 美元」！',
    tag: '删改单处理',
    urgency: '必考',
    situation: '你刚点完进口申报并已收到放行通知，核对归档时突然惊出一身冷汗：商业发票明明是 EUR 20,000，你录单时粗心选成了 USD 20,000，导致完税价和税款算少了！怎么办？',
    options: [
      { id: 'a', label: '反正已经放行了，装作没看见，先把货提走再说', isBest: false, feedback: '大忌！后期企业付汇核销、银行查单或海关三年内稽查一查一个准，不主动修单会从“工作失误”升级为“漏缴税款违规”！' },
      { id: 'b', label: '立刻向申报地海关提交《进出口货物报关单修改/撤销申请》，主动说明情况补缴差额税款', isBest: true, feedback: '完全正确！海关对企业「主动披露 / 主动申请改单」态度宽容得多，第一时间备齐商业发票、合同、情况说明走正规改单补税流程，能把风险降到最低。' },
      { id: 'c', label: '让国外供应商重做一份 USD 20,000 的假发票来凑数', isBest: false, feedback: '绝对违法！伪造虚假商业单证应对海关核查属于走私/作伪证重罪，千万碰不得！' },
    ],
    standardSteps: [
      '第一步：立刻停止提货（若未提离监管区）并通知客户与主管，坦诚说明币制误录情况；',
      '第二步：在单一窗口提交「报关单修改申请」，附上正本商业发票、贸易合同、付汇记录及加盖公章的《情况说明》；',
      '第三步：海关审批通过后，按更正后的 EUR 完税价格补缴税款差额，完成放行核销。',
    ],
    clientScript: '【发给主管/客户】向您紧急汇报：刚申报的 XXX 号进口单复核时发现币制误录为 USD（发票实际为 EUR）。为避免影响贵司付汇及后续海关稽查风险，我已准备好正本发票、合同及《改单情况说明》，建议立即走单一窗口正规修改申请并补齐税差，我全程跟进加急办理，确保尽快完成放行！',
  },
  {
    id: 'cr-04',
    title: '海关突然下发「布控查验通知」，客户急得连打三个电话！',
    tag: '口岸查验',
    urgency: '高频',
    situation: '一票包含 3 种工业电机的进口货被海关电脑布控「人工开箱查验」，客户以为出大事了，非常焦虑地问是不是我们报错了才被查？你该如何专业回应并推进？',
    options: [
      { id: 'a', label: '跟客户说“肯定是你们单子有问题才被查”，先把锅甩出去', isBest: false, feedback: '既不专业又激化矛盾！海关查验包含大量正常随机布控和行业常规核查，并不等于报错了。' },
      { id: 'b', label: '安抚客户说明查验属正常监管环节，立刻核对实物参数/铭牌，安排查验员带齐单证到场配合开箱', isBest: true, feedback: '老关务典范！先稳住客户情绪，同时在开箱前把最关键的“单货一致”（型号、功率、数量、产地、品牌、木包装）预审一遍，通常 1~2 天即可顺利放行。' },
      { id: 'c', label: '不管它，等海关自己查完通知放行就行', isBest: false, feedback: '必须由收发货人或委托的报关行查验员到场协助掏箱与签字确认，没人跟进货会一直压在码头产生高额滞箱费！' },
    ],
    standardSteps: [
      '第一步：查清查验指令类型（机检过磅还是人工彻底掏箱）及预计查验计划时间；',
      '第二步：向客户确认实物与报关单 5 要素完全一致（品名数量、品牌型号铭牌、Made in 产地标、新旧状态、木箱 IPPC）；',
      '第三步：通知港区查验员带齐发票、箱单、合同、产品说明书/彩页及授权书到场配合，查验无误签字后迅速放行。',
    ],
    clientScript: '【发给客户】您好请放心，这票货触发了海关常规布控查验（进出口业务中属于正常随机/监管核查，不代表申报有错）。我已立刻安排查验员对接港区计划，麻烦您配合发一下产品实物铭牌照片和简要技术说明书，我们提前核对好“单货一致”，预计 1-2 个工作日完成查验放行，有进展我第一时间同步您！',
  },
  {
    id: 'cr-05',
    title: '出口带大容量锂电池的储能设备，工厂说“没办过危包证”',
    tag: '锂电池危品',
    urgency: '高危',
    situation: '一票 200 台磷酸铁锂储能电池组准备海运出口德国，离截单还有 3 天，工厂突然说只做了 UN38.3 报告，从来没向当地海关申请过《危包证》。你该怎么做？',
    options: [
      { id: 'a', label: '有 UN38.3 就够了，按普通电子配件直接报关出口', isBest: false, feedback: '大错特错！超过豁免瓦时的大容量锂电池属于第 9 类危险货物，出口必须具备属地海关签发的《出境危险货物运输包装使用鉴定结果单》（危包证），瞒报危品一旦查获将面临严厉罚款并移交海事处罚！' },
      { id: 'b', label: '暂停原船期订舱，指导工厂立即凭包装性能单、UN38.3、MSDS 向属地海关申办危包证，取证后再合规出口', isBest: true, feedback: '绝对专业！危险品出口绝不能心存侥幸，改配下一班船花几天办齐危包证，远比港口扣柜罚款、拉入船公司黑名单划算百倍。' },
      { id: 'c', label: '把 HS 编码改成逆变器（8504403090）就能避开监管条件 N', isBest: false, feedback: '故意改税号逃避危险品法定检验属于严重违法行为，千万不可尝试！' },
    ],
    standardSteps: [
      '第一步：确认单颗电芯/电池组额定能量（Wh）是否超出普通货物豁免上限（电池组 > 100Wh 必属 9 类危品）；',
      '第二步：通知货代顺延船期，避免产生空舱费与滞港费；',
      '第三步：指导工厂找具备危包资质的纸箱/木箱厂拿《包装性能检验结果单》，携 UN38.3、MSDS、分类鉴别报告向生产地海关申请《危包证》。',
    ],
    clientScript: '【发给工厂/客户】您好，这批储能电池额定能量远超 100Wh，按中国海关和国际海运危规（IMDG）属于第 9 类危险货物，仅凭 UN38.3 无法直接出口，必须办理属地海关签发的《危包证》（监管条件 N）。为避免港口查验扣柜和巨额处罚，建议先顺延一水船期，由工厂凭纸箱性能单、UN38.3 和 MSDS 尽快向当地海关申办危包证，拿证后我们立刻为您合规报关出运！',
  },
  {
    id: 'cr-06',
    title: '客户进口西门子（SIEMENS）原装备件，但拿不出品牌官方授权书',
    tag: '知识产权',
    urgency: '高频',
    situation: '客户通过德国贸易商采购了一批正品西门子 PLC，发票上赫然写着 SIEMENS，但客户是从二级贸易商买的，没有西门子原厂直接授权。报关时该怎么处理？',
    options: [
      { id: 'a', label: '把报关单里的品牌悄悄改成「无品牌」，躲过海关提示', isBest: false, feedback: '绝对不行！货物本体和外包装都有清晰 SIEMENS 标志，申报“无品牌”一经开箱查验直接定性为伪报侵权！' },
      { id: 'b', label: '如实申报「4:境外品牌(其他)|SIEMENS」，并提前备齐完整正规采购链路凭证（合同/发票/付汇水单/贸易商说明）', isBest: true, feedback: '非常老道！海关知识产权保护打击的是假冒侵权货；只要是正规渠道采购的真品，如实申报品牌并备好采购链路证明，即便触发确权也能顺利通过放行。' },
      { id: 'c', label: '跟客户说没有官方授权书绝对不能进口，直接退货', isBest: false, feedback: '过于绝对。平行贸易/正规渠道购买的原装正品只要链路清晰合法、品牌方确认系真品，是可以合法通关的。' },
    ],
    standardSteps: [
      '第一步：在「海关总署知识产权保护备案系统」核实该商标是否处于有效备案状态；',
      '第二步：报关单规格型号栏务必如实申报真实品牌「SIEMENS」，绝不隐瞒；',
      '第三步：提前向客户收集正规采购合同、商业发票、境外供应商资质及银行付汇凭证，若海关发起权利人确权可第一时间提交证明真品来源。',
    ],
    clientScript: '【发给客户】您好，SIEMENS 属于海关知识产权重点备案品牌，报关单必须如实申报品牌不能隐藏。既然贵司是从正规德国贸易商采购的原装正品，麻烦提前提供采购合同、原厂/贸易商正规发票及付汇凭证备查；万一现场触发品牌确权，我们有完整采购链路即可证明为正品顺利放行！',
  },
  {
    id: 'cr-07',
    title: '从韩国进口轴承有 RCEP 原产地证，但快报关了纸质正本还在快递路上',
    tag: '原产地享惠',
    urgency: '必考',
    situation: '一票韩国进口轴承可以凭 RCEP 原产地证省下 1 万多关税，现在船已经到港，但对方寄出的原产地证还在国际快递途中，只有清晰扫描件。能不能先报关享惠？',
    options: [
      { id: 'a', label: '先放弃享惠按高税率交税，省得麻烦', isBest: false, feedback: '白白让客户多掏 1 万多冤枉钱！完全有合规的享惠或担保路径。' },
      { id: 'b', label: '核实中韩 RCEP 原产地电子联网状态；如已电子联网或允许无纸化申报直接录证号享惠，若需验正本可先办税款担保放行后补交', isBest: true, feedback: '太专业了！中韩等多国已实现原产地证书电子数据联网传输，先查联网状态；即便系统未收到电子数据，也可向海关申请「补充申报+税款担保」先提货，收到正本再退还保证金！' },
      { id: 'c', label: '随便编一个原产地证编号先报上去占位', isBest: false, feedback: '编造证号会被海关原产地联网核查直接拦截退单并产生违规记录。' },
    ],
    standardSteps: [
      '第一步：凭扫描件核对 RCEP 证书编号、签发日期、HS 前 6 位、货值数量与商业发票是否完全吻合；',
      '第二步：在单一窗口「原产地证书联网核查」中查询韩国海关电子数据是否已同步；',
      '第三步：已联网则直接填报优惠贸易协定代码和证号享惠；未到正本且未联网时，申请「保证金担保放行」避免产生高额滞港费，正本寄到后再办理转税退保。',
    ],
    clientScript: '【发给客户】您好，您的 RCEP 扫描件信息核对无误！我先帮您查询中韩海关电子联网数据——如果电子数据已传到国内，咱们可以直接无纸化申报立省关税；若现场要求核验正本而快递未到，也可以申请「税款保证金担保」先提货，等正本到了退还保证金，绝不耽误您生产用料！',
  },
  {
    id: 'cr-08',
    title: '客户要从德国进口一台 2020 年产的二手光学检测仪，已经装上飞机了！',
    tag: '旧机电准入',
    urgency: '高危',
    situation: '客户没提前问你，直接从德国买了一台 2020 年产的翻新二手光学检测仪，货已经飞到浦东机场了，现在才把发票发给你让你报关。你第一反应必须核查什么？',
    options: [
      { id: 'a', label: '赶紧按新机器报进去，反正看起来挺新的', isBest: false, feedback: '极度高危！二手设备隐瞒成新机属于严重伪报，海关查验一看铭牌年份和机身使用痕迹立刻扣货立案，可能面临整机退运及高额罚款！' },
      { id: 'b', label: '立刻按 HS 编码核查《禁止/重点旧机电进口目录》及是否必做 CCIC 装运前检验，如属必检却未在国外做中检，须如实告知退运或补救风险', isBest: true, feedback: '一线老手反应！旧机电进口最怕“先发运后问报关行”，必须第一时间查准入目录、机电证（O）与装运前检验（CCIC）要求，绝不能帮客户瞒报。' },
      { id: 'c', label: '把品名改成“设备零件”拆开报关', isBest: false, feedback: '把整机伪报为零件属于化整为零逃避监管，同样是严重违法红线！' },
    ],
    standardSteps: [
      '第一步：确定准确 10 位 HS 编码，核查是否在《禁止进口旧机电产品目录》内（禁止类绝不可进）；',
      '第二步：核查是否需要办理「装运前检验（CCIC）」或「自动进口许可证（O 证）」；',
      '第三步：如属强制 CCIC 却未在国外发货前检验，如实告知客户可能需退运香港/境外补做中检，绝不瞒报新旧状态。',
    ],
    clientScript: '【发给客户】您好，这台 2020 年产的光学检测仪属于「进口旧机电产品」，必须如实申报新旧状态，绝不能按新机申报。我现在立刻根据它的 HS 编码帮您核查是否需要装运前检验（CCIC）及机电证——如果法规豁免中检我们可正常申报；如果属于强制中检范围，货已到港未做中检可能会面临退运境外补检风险，我 15 分钟内核实完立刻给您准确方案！',
  },
  {
    id: 'cr-09',
    title: '免费样品商业发票上写着「NO COMMERCIAL VALUE · USD 0.00」',
    tag: '免费样品审价',
    urgency: '高频',
    situation: '国外供应商寄来 5 套工业传感器样品用于国内测试，快递商业发票上金额栏写着 `USD 0.00 (Free of Charge)`。你录入报关单时单价和总价该填多少？',
    options: [
      { id: 'a', label: '照发票填 0 美元，本来就没花钱买', isBest: false, feedback: '会被系统退单或海关审价！中国海关规定免费赠送的货样也具有客观市场价值，不能按 0 元申报。' },
      { id: 'b', label: '让发件方按合理成本/市场参考价出具「仅用于清关」的商业发票（如 Value for Customs Purpose Only），如实申报完税价格', isBest: true, feedback: '非常标准！免费样品可按监管方式「货样广告品」或「其他进出口免费」申报，但必须申报公允合理的海关估价价值，并按规定核算是否起征税款。' },
      { id: 'c', label: '自己随便填个 1 美元凑数交上去', isBest: false, feedback: '明显低于市场公允价值的“1 美元象征价”极易被海关审价中心质疑估价，导致整票货物被扣查价。' },
    ],
    standardSteps: [
      '第一步：告知客户/国外供应商，中国海关不接受 0 元报关，也忌讳严重偏低的象征价；',
      '第二步：请发件方在发票上注明合理公允单价，并加注 `Value for Customs Purpose Only / Free of Charge`；',
      '第三步：按实际用途核实监管方式（如一般贸易或货样广告品），结合运费如实申报完税价格。',
    ],
    clientScript: '【发给客户】您好，虽然这批传感器是国外免费赠送的测试样品，但中国海关规定进口货物必须申报公允合理的海关价值，不能填 USD 0 报关。麻烦请国外供应商更新一下发票，按该型号正常出厂成本/参考价标明单价和总价，并在底部注明「Value for Customs Purpose Only（仅用于清关参考）」，我们收到后即可正常申报！',
  },
  {
    id: 'cr-10',
    title: '高档护肤面霜（50ml，单价 USD 85）归类时业务员说“按普通护肤品报省 15% 消费税”',
    tag: '高档化妆品',
    urgency: '高危',
    situation: '客户进口一批 50ml 欧洲高端抗衰面霜，CIF 单价 USD 85（折合人民币约 610 元，每毫升超过 12 元）。业务员让你归入“普通护肤品”免交 15% 进口消费税。你应该如何专业纠偏？',
    options: [
      { id: 'a', label: '听业务员的，反正都是面霜，归普通护肤品能帮公司省钱', isBest: false, feedback: '直接踩中偷漏消费税大雷！进口完税价格 ≥ 10 元/毫升（克）的护肤品法定属于「高档化妆品」，必须征收 15% 消费税。' },
      { id: 'b', label: '用数字算给业务员看：610元 ÷ 50ml = 12.2元/ml ≥ 10元/ml 红线，必须归高档化妆品（3304990029）并足额申报 15% 消费税', isBest: true, feedback: '教科书级的关务风控！拿清晰的数字和法规红线说话，既保住企业免遭后续稽查补税加罚款，又能提前帮财务把真实落地成本算准。' },
      { id: 'c', label: '把单瓶规格改写成 100ml，拉低每毫升单价就能避开 10 元红线', isBest: false, feedback: '篡改包装规格属于伪报规格偷逃税款，性质极其恶劣，坚决禁止！' },
    ],
    standardSteps: [
      '第一步：用「单瓶完税价格 ÷ 净含量(ml/g)」核对高档化妆品法定红线（≥ 10 元/ml 或 g；片装面膜 ≥ 15 元/片）；',
      '第二步：超线则归入高档化妆品专属 10 位编码（如 3304990029），准确填写 15% 从价消费税；',
      '第三步：同步核查进口化妆品药监局（NMPA）备案/注册批件及中文标签是否齐全（监管条件 A）。',
    ],
    clientScript: '【发给业务/财务】您好，我帮您核算了一下这批面霜的计税标准：单瓶完税价约 ¥610 ÷ 50ml = ¥12.2/ml，已经超过财政部与海关规定的「≥ ¥10/ml 即为高档化妆品」的法定起征线，必须归入高档护肤品（3304990029）并缴纳 15% 消费税（同时需核验 NMPA 化妆品备案凭证）。提前把这笔税算进报价里，能避免后期海关稽查补税和滞纳金风险！',
  },
  {
    id: 'cr-11',
    title: '【陆运高频】跨境货车临出发临时换车牌，卡口比对公路舱单直接被拦！',
    tag: '陆运舱单',
    urgency: '高频',
    situation: '出口公路整车已经装好货开往口岸，车队突然来电话：“原定那台车抛锚了，刚刚临时换了另一台车拉过去，车牌变了！”但你半小时前已经按旧车牌捆绑好公路电子舱单并申报放行。货车再过 1 小时就到口岸卡口，压车费 1,500 元/天！你该怎么救场？',
    options: [
      { id: 'a', label: '让司机先硬闯卡口试试，说不定海关系统没那么严', isBest: false, feedback: '卡口是自动识别车牌 + 电子舱单放行核销的！车牌与舱单/报关单绑定不一致，抬杆压根不会起，硬排只会把车堵在卡口白白交压车费。' },
      { id: 'b', label: '立刻拿到新车牌与司机证件，同步通知口岸报关行办理「公路舱单变更 + 报关单运输工具改单」，未确认绑妥前让司机先在口岸外围待命区等候', isBest: true, feedback: '一线老陆运操作标准处置！先止损（别让车盲目进监管区排队卡死），立刻双线同步改公路舱单车牌号和报关单运输工具栏，系统回执绿灯后再叫车过卡，最快 1~2 小时即可无损放行。' },
      { id: 'c', label: '让司机在纸质六联单上手写涂改车牌号就能过卡', isBest: false, feedback: '现在陆路口岸卡口核放全部看电子公路舱单和报关单数据，手改纸单完全无效，还可能引起人工核查。' },
    ],
    standardSteps: [
      '第一步：立刻要求车队发来「新车牌号（含跨境双牌）+ 新挂车号 + 司机手机号」文字版，杜绝语音口传错字；',
      '第二步：马上联系口岸报关行/车行同步提交公路电子舱单变更，并对已放行报关单发起「删改单（变更运输工具名称及航次）」；',
      '第三步：让司机先停在口岸外待命区勿盲目驶入卡口通道，确认系统回执「新舱单捆绑放行成功」后再通知进卡过关。',
    ],
    clientScript: '【发给车队/业务】收到临时换车通知！因为报关单和电子公路舱单已经绑定旧车牌，请立刻把「新车牌号、挂车号、司机姓名及电话」发我，同时请司机先停在口岸外待命区不要进卡口。我马上让口岸报关行加急变更公路舱单并改报关单车牌，系统确认放行后第一时间放车过卡，尽量避免产生过夜压车费！',
  },
  {
    id: 'cr-12',
    title: '【陆运高危】陆运拼车装柜，同车另一家客户夹带未申报物品引发整车连坐扣查！',
    tag: '陆运拼车',
    urgency: '高危',
    situation: '你们走陆运零担拼车出口一批正规五金件，结果货车过 H986 机检时图像异常，海关开箱查验发现同车另一家货主夹带了未申报的带电商品，导致整台车被暂扣排查。客户急着追问怎么保住咱们自己的货尽快放行？',
    options: [
      { id: 'a', label: '既然不是咱们的货，直接不管了让货代自己处理', isBest: false, feedback: '消极等待最容易被整车拖延 3~7 天甚至错过客户交期！必须主动递交咱们自己单证齐全的证明，争取海关分票核放或转车。' },
      { id: 'b', label: '立刻整理我司全套正本一致的合同、发票、箱单、装箱照片和磅单交给口岸报关行配合查验，明确界定我司货物独立无误并申请查验无异常后分拨转车放行', isBest: true, feedback: '非常专业！陆运拼车最怕“一票出事、全车躺枪”。立刻拿出清晰的装箱实拍图、件数唛头与完整单证自证清白，配合海关将违规票与合规票切割处理，能最大限度减少交期损失。' },
      { id: 'c', label: '悄悄让司机把咱们这票货的报关单先删掉，假装没装这台车', isBest: false, feedback: '货已经在海关监管区查验台上了，擅自删单会直接变成无单货物涉嫌走私，后果极其严重！' },
    ],
    standardSteps: [
      '第一步：第一时间找仓库/工厂调出我司货物装车前的实拍照片（清晰拍到件数、外箱唛头和货品外观）与完整合同/发票/箱单；',
      '第二步：立即交由口岸报关员向查验关员提交我司独立申报资料，配合清点确认我司货物单货 100% 相符；',
      '第三步：与货代协商在海关确认我司票号放行后，评估是否需要安排换车分拨过关，并同步向客户做透明进度通报。',
    ],
    clientScript: '【发给客户】您好，同步一下口岸最新动态：本票陆运拼车在口岸机检时因同车其他货主货物异常触发人工开箱查验。我司货物申报完全合规，已第一时间把合同、发票、箱单及装车实拍照片提交口岸报关行配合关员核验，争取查验确认我司货物无误后尽快单独放行/换车过境。有查验回执我会第一时间通知您！',
  },
];

/**
 * 根据报关单内容自动推导真实「单一窗口」随附单证核对清单
 */
export function deriveAttachedDocsChecklist(dec: Declaration): AttachedDocCheckItem[] {
  const list: AttachedDocCheckItem[] = [
    {
      code: '00000001',
      name: '商业发票 (Commercial Invoice)',
      required: 'mandatory',
      reason: '海关审价与核对成交金额、币制的必备核心单证',
    },
    {
      code: '00000002',
      name: '装箱单 (Packing List)',
      required: 'mandatory',
      reason: '核对件数、包装种类、毛重与分项净重的必备单证',
    },
    {
      code: '00000003',
      name: dec.transportMode.includes('公路')
        ? '公路舱单 / 载货清单（六联单 / CMR）'
        : dec.transportMode.includes('铁路')
          ? '国际铁路联运运单 (SMGS)'
          : dec.transportMode.includes('航空')
            ? '航空运单 (AWB)'
            : '海运提单 (B/L)',
      required: 'mandatory',
      reason: dec.transportMode.includes('公路')
        ? '核对车牌号、公路电子舱单号、件数与毛重完全捆绑一致，防止卡口拦车压车'
        : dec.transportMode.includes('铁路')
          ? '核对铁路运单号、班列车次、集装箱/车皮号与始发目的站一致'
          : '核对提运单号、船名航次、起运/目的港与舱单一致',
    },
    {
      code: '00000004',
      name: '外贸合同 / 订单 (Contract)',
      required: 'mandatory',
      reason: '佐证成交方式、价格条款及三项价格确认声明',
    },
  ];

  const allText = `${dec.packageType} ${dec.marksAndRemarks} ${dec.items
    .map((i) => `${i.name} ${i.enName || ''} ${i.specModel} ${i.regulatoryConditions || ''}`)
    .join(' ')}`;

  if (dec.direction === 'import' && (dec.incoterm === 'FOB' || dec.incoterm === 'EXW' || dec.incoterm === 'CFR')) {
    list.push({
      code: 'FEE-DOC',
      name: dec.incoterm === 'CFR' ? '货运保险单 / 保费发票' : '国际运费发票 & 保险单',
      required: 'conditional',
      reason: `${dec.incoterm} 进口需佐证额外申报的国际运费或保险费金额`,
    });
  }

  if (/(天然木|实木|原木|IPPC)/i.test(allText)) {
    list.push({
      code: 'IPPC',
      name: '木质包装 IPPC 标识照片 / 熏蒸证明',
      required: 'conditional',
      reason: '涉及天然木箱，口岸检疫查验必核 IPPC 热处理/熏蒸标识',
    });
  }

  if (/(锂电池|蓄电池|危包|UN38\.3|lithium|battery)/i.test(allText)) {
    list.push({
      code: 'DG-PACK',
      name: '《危包证》+ UN38.3 测试报告 + MSDS',
      required: 'conditional',
      reason: '含锂电池/危化属性，属第 9 类危险货物重点监管品',
    });
  }

  if (/(RCEP|原产地|FORM\s*E|CO|协定税率)/i.test(allText) || dec.items.some((i) => i.dutyMode.includes('协定'))) {
    list.push({
      code: 'ORIGIN-CERT',
      name: '优惠贸易协定原产地证书（如 RCEP / FORM E）',
      required: 'conditional',
      reason: '申请协定优惠关税必须随附有效原产地证书并核对联网状态',
    });
  }

  if (
    dec.items.some((i) => (i.regulatoryConditions || '').includes('A')) ||
    /(葡萄酒|红酒|白酒|食品|咖啡|化妆品|面霜|榴莲|生鲜)/i.test(allText)
  ) {
    list.push({
      code: 'CIQ-A',
      name: '入境法检随附证明（如食品注册号 / 中文标签 / 卫生证）',
      required: 'conditional',
      reason: '涉及食品/酒水/美妆或命中监管条件 A（法定商检）',
    });
  }

  if (/(二手|旧机电|翻新|used|refurbished|CCIC)/i.test(allText)) {
    list.push({
      code: 'CCIC',
      name: '旧机电装运前检验证书 (CCIC) & 新旧情况说明',
      required: 'conditional',
      reason: '涉及旧机电设备进口，须备齐准入核查与装运前检验文件',
    });
  }

  if (/(siemens|西门子|apple|bosch|sony|yaskawa|品牌授权)/i.test(allText)) {
    list.push({
      code: 'IP-AUTH',
      name: '知名品牌授权书 / 正规采购链路证明',
      required: 'conditional',
      reason: '涉及知名境外品牌，提前备齐可防海关知识产权查验扣货',
    });
  }

  return list;
}

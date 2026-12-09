export type DeclarationDirection = 'import' | 'export';

export type DeclarationStatus = 'draft' | 'auditing' | 'ready' | 'submitted' | 'cleared';

export type Incoterm = 'CIF' | 'FOB' | 'CFR' | 'EXW' | 'DDP' | 'DAP' | 'FCA';

export type FeeMark = '1' | '2' | '3'; // 1-率 2-单价 3-总价

export type ConsumptionTaxMode = 'none' | 'ad_valorem' | 'specific' | 'compound';

export interface CrossCheckDocValues {
  blNo?: string;
  packages?: number;
  grossWeight?: number;
  netWeight?: number;
  totalAmount?: number;
  currency?: string;
  country?: string;
  packageType?: string;
}

export interface CrossCheckData {
  invoice?: CrossCheckDocValues;
  packingList?: CrossCheckDocValues;
  billOfLading?: CrossCheckDocValues;
}

export interface UploadedAttachment {
  id: string;
  fileName: string;
  storedName: string;
  mimeType: string;
  size: number;
  docType: 'invoice' | 'packing_list' | 'bill_of_lading' | 'contract' | 'other';
  uploadedAt: string;
  url: string;
}

export interface DeclarationItem {
  id: string;
  itemNo: number;
  hsCode: string;
  name: string;
  enName?: string;
  specModel: string; // 规范申报要素拼装串（以 | 分隔）
  specFields?: Record<string, string>; // 结构化要素键值对
  qty: number;
  unit: string;
  legalQty1: number;
  legalUnit1: string;
  legalQty2?: number;
  legalUnit2?: string;
  unitPrice: number;
  totalPrice: number;
  currency: string;
  netWeight: number;
  originCountry: string;
  destinationCountry: string;
  dutyMode: string; // 征免方式，如 照章征税
  regulatoryConditions?: string; // 监管条件，如 A/O
  quarantineCategories?: string; // 检验检疫类别，如 M/N
  mfnDutyRate: number; // 最惠国关税率 %
  vatRate: number; // 增值税率 %
  exportRebateRate?: number; // 出口退税率 %
  consumptionTaxMode?: ConsumptionTaxMode;
  consumptionTaxRate?: number; // 消费税比例税率 %
  consumptionTaxSpecific?: number; // 消费税定额税率（元/单位）
  aiConfidence?: number; // 0-1 AI 识别置信度
}

export interface Declaration {
  id: string;
  internalNo: string; // 内部业务编号
  direction: DeclarationDirection;
  status: DeclarationStatus;
  entryPort: string; // 进/出境关别
  declarePort: string; // 申报地海关
  importExportDate: string; // 进/出口日期
  declareDate: string; // 申报日期
  domesticConsignee: string; // 境内收发货人
  domesticCreditCode: string; // 统一社会信用代码
  overseasConsignor: string; // 境外收发货人
  consumptionUnit: string; // 消费使用/生产销售单位
  transportMode: string; // 运输方式
  vesselName: string; // 运输工具名称及航次号
  blNo: string; // 提运单号
  tradeMode: string; // 监管方式（一般贸易等）
  levyNature: string; // 征免性质
  contractNo: string; // 合同协议号
  tradeCountry: string; // 贸易国（地区）
  originOrDestCountry: string; // 启运国/运抵国
  portOfLoadingOrDest: string; // 经停港/指运港
  incoterm: Incoterm; // 成交方式
  currency: string; // 币制
  exchangeRate: number; // 海关计征汇率（人民币/1外币）
  packages: number; // 件数
  packageType: string; // 包装种类
  grossWeight: number; // 毛重 (KG)
  netWeight: number; // 净重 (KG)
  freight: number; // 运费
  freightCurrency: string;
  freightMark: FeeMark;
  insurance: number; // 保费
  insuranceCurrency: string;
  insuranceMark: FeeMark;
  otherFee: number; // 杂费
  otherFeeCurrency: string;
  otherFeeMark: FeeMark;
  containerNo: string; // 集装箱号
  marksAndRemarks: string; // 标记唛码及备注
  specialRelationshipConfirm: boolean; // 特殊关系确认
  priceImpactConfirm: boolean; // 价格影响确认
  royaltyConfirm: boolean; // 支付特许权使用费确认
  items: DeclarationItem[];
  attachments: UploadedAttachment[];
  crossCheck?: CrossCheckData;
  createdAt: string;
  updatedAt: string;
}

export type AuditSeverity = 'error' | 'warning' | 'info';

export interface AuditIssue {
  id: string;
  code: string;
  severity: AuditSeverity;
  category: '权重校验' | '金额核对' | '成交运保' | '单单一致' | '规范申报' | '查验风险' | '必填完整性';
  title: string;
  message: string;
  suggestion: string;
  fieldPath?: string; // 用于前端点击定位，如 header.grossWeight 或 item.0.hsCode
  itemNo?: number;
  source: 'rule' | 'ai';
}

export interface AuditReport {
  declarationId: string;
  checkedAt: string;
  score: number; // 0-100 合规健康分
  errorCount: number;
  warningCount: number;
  infoCount: number;
  passed: boolean; // errorCount === 0
  issues: AuditIssue[];
}

export interface HsLibraryEntry {
  id: string;
  hsCode: string;
  name: string;
  enName?: string;
  keywords: string;
  mfnDutyRate: number; // %
  generalDutyRate: number; // %
  vatRate: number; // %
  consumptionTaxRate: number; // %
  regulatoryConditions: string;
  quarantineCategories: string;
  legalUnit1: string;
  legalUnit2?: string;
  declarationElements: string[]; // 规范申报要素列表
  defaultSpecModel?: string; // 公司历史真单核准的完整规范申报要素串（下次原样带出）
  lastUnitPrice?: number; // 最近一次历史核准单价（用于审价波动预警）
  lastCurrency?: string; // 最近一次历史核准币制
  exportRebateRate?: number; // 出口退税率 %
  customerTag?: string; // 关联老客户标签
  riskTips?: string;
  usageCount: number;
  updatedAt: string;
}

export interface HsImportItemInput {
  rowNumber?: number;
  hsCode: string;
  name: string;
  enName?: string;
  keywords?: string;
  mfnDutyRate: number;
  generalDutyRate?: number;
  vatRate: number;
  consumptionTaxRate: number;
  regulatoryConditions?: string;
  quarantineCategories?: string;
  legalUnit1: string;
  legalUnit2?: string;
  declarationElements: string[];
  riskTips?: string;
  isDuplicate?: boolean;
  existingName?: string;
}

export interface HsImportRowError {
  rowNumber: number;
  rawHsCode?: string;
  rawName?: string;
  reason: string;
}

export interface HsImportPreviewResult {
  fileName: string;
  totalRows: number;
  validCount: number;
  newCount: number;
  duplicateCount: number;
  errorCount: number;
  errors: HsImportRowError[];
  items: HsImportItemInput[];
}

export interface HsImportCommitResult {
  inserted: number;
  updated: number;
  skipped: number;
  totalProcessed: number;
}

export interface TariffCatalogEntry {
  code8: string; // 8位官方税则子目
  formattedCode: string; // 展示用 XXXX.XXXX
  baseHsCode10: string; // 10位基础参考码（末尾补00，实报需核对10位扩展码）
  chapter: string; // 两位章号（01~97）
  section: string; // 二十一大类名称
  name: string; // 规范中文品名
  hs4Description: string; // 所属4位税目中文说明
  mfnDutyRate: number; // 参考最惠国关税率 (%)
  vatRate: number; // 增值税率 (%)
  consumptionTaxRate: number; // 消费税率 (%)
  exportRebateRate: number | null; // 出口退税率 (%)
  legalUnit1: string; // 法定计量单位
  declarationElements: string[]; // 官方规范申报要素
  basis: string; // 2026税则页码出处
}

export interface TariffSectionStat {
  section: string;
  count: number;
}

export interface TariffSearchResponse {
  total: number;
  catalogTotal: number;
  page: number;
  pageSize: number;
  totalPages: number;
  sections: TariffSectionStat[];
  items: TariffCatalogEntry[];
  matchedHint?: string;
}

export type DeclarationTemplateScope = 'personal' | 'team';

export interface DeclarationTemplate {
  id: string;
  userId: string;
  scope: DeclarationTemplateScope;
  name: string;
  direction: DeclarationDirection;
  customerTag: string;
  note: string;
  itemCount: number;
  domesticConsignee: string;
  overseasConsignor: string;
  incoterm: Incoterm;
  currency: string;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ItemTaxResult {
  itemNo: number;
  hsCode: string;
  name: string;
  goodsValueForeign: number;
  goodsValueCny: number;
  allocatedFreightCny: number;
  allocatedInsuranceCny: number;
  allocatedOtherFeeCny: number;
  dutiableValueCny: number; // 完税价格
  dutyAmount: number; // 关税
  consumptionTaxAmount: number; // 消费税
  vatAmount: number; // 增值税
  totalTax: number; // 单项税费合计
  comprehensiveRate: number; // 综合税率 %
}

export interface TaxCalculationResult {
  direction: DeclarationDirection;
  incoterm: Incoterm;
  currency: string;
  exchangeRate: number;
  allocationMethod: 'value' | 'weight';
  totalGoodsValueForeign: number;
  totalGoodsValueCny: number;
  totalFreightCny: number;
  totalInsuranceCny: number;
  totalOtherFeeCny: number;
  totalDutiableValueCny: number;
  totalDuty: number;
  totalConsumptionTax: number;
  totalVat: number;
  totalTax: number;
  comprehensiveTaxRate: number; // 整票综合税负率 %
  items: ItemTaxResult[];
}

export type AiProviderType = 'gemini' | 'openai_compatible';

export interface AiSettings {
  provider: AiProviderType;
  presetName: string; // 如 Google Gemini / DeepSeek / 豆包 Ark / 通义千问 / 自定义
  baseUrl: string;
  apiKey: string;
  model: string;
  visionProvider?: AiProviderType; // 可选：图片/扫描件视觉辅助接口协议
  visionBaseUrl?: string; // 可选：视觉模型 Base URL
  visionApiKey?: string; // 可选：视觉模型 API Key（留空则复用主 Key）
  visionModel?: string; // 可选：视觉模型名称（如 gemini-2.5-flash / qwen-vl-max）
  enableDemoFallback: boolean;
}

export interface CompanyProfile {
  id: string;
  name: string;
  creditCode: string;
  role: 'domestic' | 'overseas';
  defaultPort?: string;
  remarks?: string;
}

export interface TeamPolicySettings {
  allowSelfRegister: boolean; // 是否允许访客自助注册
  shareAiWithLearners: boolean; // 是否允许普通学员共用管理员托管的 AI 接口
  defaultDailyAiLimit: number; // 普通学员默认每日 AI 调用上限（0 表示不限）
}

export interface AppSettings {
  ai: AiSettings;
  defaultCurrencyRates: Record<string, number>;
  defaultEntryPort: string;
  defaultDeclarePort: string;
  companyProfiles: CompanyProfile[];
  teamPolicy?: TeamPolicySettings;
  // 运行时只读元信息（前端用于展示，不泄露真实 API Key）
  aiConfigured?: boolean;
  visionConfigured?: boolean;
  localOcrAvailable?: boolean;
  aiManagedByAdmin?: boolean;
  myAiUsageToday?: number;
  myAiDailyLimit?: number;
}

// ==========================================
// 用户账号、角色权限与团队管理类型
// ==========================================

export type UserRole = 'admin' | 'learner';
export type UserStatus = 'active' | 'disabled';

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
  department: string;
  role: UserRole;
  status: UserStatus;
  avatarColor: string;
  aiDailyLimit: number; // 0 = 跟随全局默认限额，-1 = 不限
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface UserSessionInfo {
  id: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface AuthBootstrapState {
  hasAdmin: boolean;
  allowSelfRegister: boolean;
  authenticated: boolean;
  user: PublicUser | null;
  aiConfigured: boolean;
}

export interface AdminUserSummary extends PublicUser {
  passedLessons: number;
  totalLessons: number;
  averageScore: number;
  totalSubmissions: number;
  unmasteredMistakes: number;
  declarationsCount: number;
  aiUsageToday: number;
  aiUsageTotal: number;
  effectiveAiDailyLimit: number;
}

export interface AdminOverviewStats {
  totalUsers: number;
  activeUsers: number;
  disabledUsers: number;
  adminCount: number;
  avgPassedLessons: number;
  totalLessons: number;
  totalSubmissions: number;
  aiUsageToday: number;
  aiUsageTotal: number;
  aiConfigured: boolean;
  teamPolicy: TeamPolicySettings;
}

export interface AdminLearnerDetail {
  user: PublicUser;
  rankTitle: string;
  rankLevel: number;
  passedCount: number;
  totalLessons: number;
  averageScore: number;
  totalSubmissions: number;
  unmasteredMistakes: number;
  declarationsCount: number;
  aiUsageToday: number;
  aiUsageTotal: number;
  effectiveAiDailyLimit: number;
  lessons: Array<{
    id: string;
    order: number;
    title: string;
    status: 'not_started' | 'in_progress' | 'passed';
    bestScore: number;
    stars: number;
    attempts: number;
    lastPracticedAt?: string;
  }>;
  abilityDimensions: Array<{
    key: string;
    label: string;
    score: number;
    sampleCount: number;
  }>;
  weakestLabel: string;
  recentSubmissions: Array<{
    id: string;
    lessonTitle: string;
    score: number;
    passed: boolean;
    submittedAt: string;
  }>;
  unmasteredMistakeList: Array<{
    id: string;
    category: string;
    title: string;
    lessonTitle: string;
    wrongCount: number;
    lastWrongAt: string;
  }>;
}

// ==========================================
// 中国海关标准代码与常用业务字典
// ==========================================

export const INCOTERMS: { value: Incoterm; label: string; desc: string }[] = [
  { value: 'CIF', label: 'CIF (成本+保险+运费)', desc: '卖方承担至目的港运保费' },
  { value: 'FOB', label: 'FOB (船上交货)', desc: '买方承担主运费与保费' },
  { value: 'CFR', label: 'CFR (成本加运费)', desc: '卖方付运费、买方付保费' },
  { value: 'EXW', label: 'EXW (工厂交货)', desc: '买方承担全程运保杂费' },
  { value: 'DDP', label: 'DDP (完税后交货)', desc: '卖方承担全程费用及税费' },
  { value: 'DAP', label: 'DAP (目的地交货)', desc: '卖方承担至目的地运费' },
  { value: 'FCA', label: 'FCA (货交承运人)', desc: '买方承担主运保费' },
];

export const TRADE_MODES = [
  '一般贸易',
  '边境小额贸易(0139)',
  '市场采购贸易(1039)',
  '进料对口',
  '来料加工',
  '跨境电商B2B直接出口(9710)',
  '跨境电商出口海外仓(9810)',
  '跨境电商零售出口(9610)',
  '保税区仓储转口',
  '修理物品',
  '货样广告品',
  '退运货物',
  '其他贸易',
];

export const TRANSPORT_MODES = [
  '公路运输',
  '铁路运输',
  '水路运输',
  '航空运输',
  '邮政运输',
  '保税区',
  '其他运输',
];

export const PACKAGE_TYPES = [
  '纸制或纤维板制盒/箱',
  '天然木托盘',
  '胶合板/再生木箱',
  '天然木箱',
  '塑料袋/编织袋',
  '桶装',
  '散装',
  '裸装',
  '其他包装',
];

/**
 * 将 AI 或人工输入的常见外贸中英文包装表述归一化为海关标准 PACKAGE_TYPES 枚举，
 * 避免表单下拉框无法回显、与草单/审单内容不一致。
 */
export function normalizePackageType(raw?: string): string {
  const text = (raw || '').trim();
  if (!text) return '';
  if (PACKAGE_TYPES.includes(text)) return text;
  if (/(胶合板|再生木|复合木|免熏蒸|PLYWOOD)/i.test(text)) return '胶合板/再生木箱';
  if (/(托盘|栈板|卡板|PALLET)/i.test(text)) return '天然木托盘';
  if (/(天然木|实木|原木|木箱|木质|WOODEN|WOOD\s*(?:CASE|BOX|CRATE)|CRATE)/i.test(text)) {
    return '天然木箱';
  }
  if (/(纸箱|纸盒|纸制|纤维板|瓦楞|CARTON|CTN)/i.test(text)) return '纸制或纤维板制盒/箱';
  if (/(塑料袋|编织袋|袋装|BAG|SACK)/i.test(text)) return '塑料袋/编织袋';
  if (/(桶装|铁桶|塑桶|圆桶|DRUM|BARREL)/i.test(text)) return '桶装';
  if (/(散装|BULK)/i.test(text)) return '散装';
  if (/(裸装|NUDE|UNPACKED)/i.test(text)) return '裸装';
  const matched = PACKAGE_TYPES.find((p) => text.includes(p) || p.includes(text));
  return matched || '其他包装';
}

export const DEFAULT_CURRENCY_RATES: Record<string, number> = {
  USD: 7.185,
  EUR: 7.762,
  JPY: 0.0478,
  HKD: 0.923,
  GBP: 9.145,
  AUD: 4.712,
  CNY: 1.0,
};

export const BRAND_TYPES = [
  '0:无品牌',
  '1:境内自主品牌',
  '2:境内收购品牌',
  '3:境外品牌(贴牌生产)',
  '4:境外品牌(其他)',
];

export const EXPORT_BENEFIT_OPTIONS = [
  '0:出口货物在最终目的国(地区)不享受优惠关税',
  '1:出口货物在最终目的国(地区)享受优惠关税',
  '2:不能确定在最终目的国(地区)享受优惠关税',
  '3:不适用于进口报关单',
];

export const REGULATORY_CONDITION_DESC: Record<string, string> = {
  A: '入境货物通关单（法检）',
  B: '出境货物通关单（法检）',
  O: '自动进口许可证（机电）',
  '7': '自动进口许可证',
  '4': '出口许可证',
  '6': '旧机电产品禁止进口',
  '3': '两用物项和技术出口许可证',
  '2': '两用物项和技术进口许可证',
  L: '民用商品入境验证（3C认证）',
  P: '固体废物进口许可证',
};

export const QUARANTINE_CATEGORY_DESC: Record<string, string> = {
  M: '进口商品检验',
  N: '出口商品检验',
  P: '进境动植物、动植物产品检疫',
  Q: '出境动植物、动植物产品检疫',
  R: '进口食品卫生监督检验',
  S: '出口食品卫生监督检验',
  L: '民用商品入境验证',
};

export const AI_PROVIDER_PRESETS: Array<{
  name: string;
  provider: AiProviderType;
  baseUrl: string;
  model: string;
  note: string;
}> = [
  {
    name: 'Google Gemini（推荐多模态）',
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    note: '直接识别 PDF 扫描件与单据图片效果极佳',
  },
  {
    name: 'DeepSeek',
    provider: 'openai_compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    note: '中文审单、归类分析、Excel/文本 PDF 提取性价比极高',
  },
  {
    name: '豆包火山方舟 (Doubao)',
    provider: 'openai_compatible',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-1-5-vision-pro-32k-250115',
    note: '请填写你在火山方舟创建的接入点 ID 或模型名',
  },
  {
    name: '通义千问 (Qwen)',
    provider: 'openai_compatible',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-vl-max',
    note: '阿里云百炼兼容模式，支持视觉读图与文本归类',
  },
  {
    name: '自定义 OpenAI 兼容接口',
    provider: 'openai_compatible',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    note: '支持任意中转站或私有化 OpenAI 兼容模型',
  },
];

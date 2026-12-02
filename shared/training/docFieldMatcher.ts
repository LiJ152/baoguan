import { PACKAGE_TYPES } from '../types/index.js';
import { SimulatedDocType, SimulatedDocument } from '../types/training.js';

export interface DocMatchTarget {
  docIndex: number;
  docId: string;
  section: 'docNo' | 'seller' | 'buyer' | 'highlight' | 'summary' | 'item' | 'footerNote';
  index?: number;
  hintLabel: string;
  extractableValue?: string;
}

interface MatchRule {
  preferredDocTypes: SimulatedDocType[];
  hintLabel: string;
  preferSection?: 'docNo' | 'seller' | 'buyer' | 'footerNote';
  labelPattern?: RegExp;
  allowFooterFallback?: boolean;
}

function getHeaderRule(fieldPath: string, direction: 'import' | 'export'): MatchRule | null {
  switch (fieldPath) {
    case 'header.blNo':
      return {
        preferredDocTypes: ['bill_of_lading', 'packing_list', 'commercial_invoice'],
        hintLabel: '核对提单中的「提运单号 / B/L / AWB」',
        labelPattern: /(提运单|B\/L|AWB|主单号)/i,
        preferSection: 'docNo',
      };
    case 'header.contractNo':
      return {
        preferredDocTypes: ['commercial_invoice', 'packing_list', 'bill_of_lading'],
        hintLabel: '核对发票中的「合同号 / 发票号」',
        labelPattern: /(合同|发票号|CONTRACT|INVOICE\s*NO)/i,
        preferSection: 'docNo',
      };
    case 'header.overseasConsignor':
      return {
        preferredDocTypes: ['commercial_invoice', 'bill_of_lading', 'packing_list'],
        hintLabel: direction === 'import' ? '核对单据中的「卖方/发方 (SELLER)」' : '核对单据中的「买方/收方 (BUYER)」',
        preferSection: direction === 'import' ? 'seller' : 'buyer',
      };
    case 'header.domesticConsignee':
      return {
        preferredDocTypes: ['commercial_invoice', 'bill_of_lading', 'packing_list'],
        hintLabel: direction === 'import' ? '核对单据中的「买方/收方 (BUYER)」' : '核对单据中的「卖方/发方 (SELLER)」',
        preferSection: direction === 'import' ? 'buyer' : 'seller',
      };
    case 'header.originOrDestCountry':
      return {
        preferredDocTypes: ['bill_of_lading', 'commercial_invoice', 'packing_list'],
        hintLabel: direction === 'import' ? '核对单据中的「装货港 / 启运国」' : '核对单据中的「运抵国 / 指运港」',
        labelPattern: /(启运国|装货港|运抵国|指运港|目的港|原产国)/i,
      };
    case 'header.incoterm':
      return {
        preferredDocTypes: ['commercial_invoice', 'bill_of_lading'],
        hintLabel: '核对商业发票中的「价格条款 (Incoterm)」',
        labelPattern: /(价格条款|Incoterm|成交|TOTAL\s*(AMOUNT|CIF|FOB))/i,
      };
    case 'header.currency':
      return {
        preferredDocTypes: ['commercial_invoice', 'bill_of_lading'],
        hintLabel: '核对商业发票中的「结算币制」',
        labelPattern: /(结算币制|币制|INVOICE\s*TOTAL|TOTAL\s*(AMOUNT|CIF|FOB))/i,
      };
    case 'header.packages':
    case 'header.packageType':
      return {
        preferredDocTypes: ['packing_list', 'bill_of_lading', 'commercial_invoice'],
        hintLabel: fieldPath === 'header.packages' ? '核对箱单/提单中的「总件数」' : '核对箱单/提单中的「包装种类」',
        labelPattern: /(总件数|件数|包装|PACKAGES|PACKING)/i,
      };
    case 'header.grossWeight':
      return {
        preferredDocTypes: ['packing_list', 'bill_of_lading', 'commercial_invoice'],
        hintLabel: '核对箱单/提单中的「总毛重 (Gross Weight)」',
        labelPattern: /(总毛重|毛重|GROSS\s*WEIGHT|G\.W\.)/i,
      };
    case 'header.netWeight':
      return {
        preferredDocTypes: ['packing_list', 'bill_of_lading', 'commercial_invoice'],
        hintLabel: '核对箱单/提单中的「总净重 (Net Weight)」',
        labelPattern: /(总净重|净重|NET\s*WEIGHT|N\.W\.)/i,
      };
    case 'header.freight':
      return {
        preferredDocTypes: ['bill_of_lading', 'commercial_invoice'],
        hintLabel: '核对单据中的「国际运费 (FREIGHT)」',
        labelPattern: /(运费|FREIGHT)/i,
        allowFooterFallback: true,
      };
    case 'header.insurance':
      return {
        preferredDocTypes: ['bill_of_lading', 'commercial_invoice'],
        hintLabel: '核对单据中的「货运保险 (INSURANCE)」',
        labelPattern: /(保险|保费|INSURANCE)/i,
        allowFooterFallback: true,
      };
    case 'header.marksAndRemarks':
      return {
        preferredDocTypes: ['bill_of_lading', 'commercial_invoice', 'packing_list'],
        hintLabel: '核对单据中的「包装/IPPC/危包证/原产地证/合规备注」',
        labelPattern: /(危包|IPPC|木箱|包装说明|RCEP|合规证明|唛码|备注)/i,
        allowFooterFallback: true,
      };
    case 'header.specialRelationshipConfirm':
    case 'header.priceImpactConfirm':
    case 'header.royaltyConfirm':
      return {
        preferredDocTypes: ['commercial_invoice', 'bill_of_lading'],
        hintLabel: '核对发票中的「关联关系 / 价格三项确认」声明',
        labelPattern: /(关联关系|特殊关系|特许权|三项确认)/i,
        allowFooterFallback: true,
      };
    default:
      return null;
  }
}

function sortDocIndices(documents: SimulatedDocument[], preferred: SimulatedDocType[]): number[] {
  const indices = documents.map((_, i) => i);
  return indices.sort((a, b) => {
    const rankA = preferred.indexOf(documents[a].docType);
    const rankB = preferred.indexOf(documents[b].docType);
    const scoreA = rankA === -1 ? 99 : rankA;
    const scoreB = rankB === -1 ? 99 : rankB;
    return scoreA - scoreB;
  });
}

/**
 * 将右侧报关单正在聚焦的栏位，精准映射到左侧仿真单据的对应页面与高亮区块
 */
export function matchDocumentTarget(
  documents: SimulatedDocument[],
  fieldPath: string | null | undefined,
  direction: 'import' | 'export' = 'import'
): DocMatchTarget | null {
  if (!fieldPath || documents.length === 0) return null;

  // 1) 商品明细行：item.<idx>.<prop>
  const itemMatch = fieldPath.match(/^item\.(\d+)\.(.+)$/);
  if (itemMatch) {
    const itemIdx = Number(itemMatch[1]);
    const prop = itemMatch[2];

    // 针对 HS/规格/技术参数，优先找 product_spec，再找 commercial_invoice
    if (prop === 'hsCode' || prop === 'specModel') {
      const specDocIdx = documents.findIndex((d) => d.docType === 'product_spec');
      if (specDocIdx !== -1) {
        const specDoc = documents[specDocIdx];
        const kw = prop === 'hsCode' ? /(位码|HS|品名|产品中文名称)/i : /(品牌|型号|功率|电压|用途)/i;
        const hlIdx = specDoc.highlights.findIndex((h) => kw.test(h.label));
        if (hlIdx !== -1) {
          return {
            docIndex: specDocIdx,
            docId: specDoc.id,
            section: 'highlight',
            index: hlIdx,
            hintLabel: prop === 'hsCode' ? '参考产品说明书中的品名与参考税号' : '参考产品说明书中的规格型号参数',
            extractableValue: specDoc.highlights[hlIdx].value,
          };
        }
      }
    }

    // 消费税/监管条件：优先找含“监管/税率”的 highlight
    if (prop === 'consumptionTaxRate' || prop === 'regulatoryConditions') {
      for (let i = 0; i < documents.length; i++) {
        const hlIdx = documents[i].highlights.findIndex((h) => /(监管|税率|消费税)/i.test(h.label));
        if (hlIdx !== -1) {
          return {
            docIndex: i,
            docId: documents[i].id,
            section: 'highlight',
            index: hlIdx,
            hintLabel: '核对单据中的「监管与税率」说明',
            extractableValue: documents[i].highlights[hlIdx].value,
          };
        }
      }
    }

    // 法定第一数量：优先找含“容积/升/数量”的 highlight，其次找商品明细行
    if (prop === 'legalQty1') {
      for (let i = 0; i < documents.length; i++) {
        const hlIdx = documents[i].highlights.findIndex((h) => /(容积|法定|数量)/i.test(h.label));
        if (hlIdx !== -1) {
          return {
            docIndex: i,
            docId: documents[i].id,
            section: 'highlight',
            index: hlIdx,
            hintLabel: '核对单据中的「数量 / 容积」换算关系',
            extractableValue: documents[i].highlights[hlIdx].value,
          };
        }
      }
    }

    // 通用：定位到包含 items 的商业发票/箱单中对应第 itemIdx 项商品
    const ordered = sortDocIndices(documents, ['commercial_invoice', 'packing_list', 'product_spec', 'bill_of_lading']);
    for (const docIdx of ordered) {
      const doc = documents[docIdx];
      if (doc.items && doc.items[itemIdx]) {
        const row = doc.items[itemIdx];
        let extractableValue: string | undefined;
        if (prop === 'totalPrice') extractableValue = row.amount;
        else if (prop === 'unitPrice') extractableValue = row.unitPrice;
        else if (prop === 'qty') extractableValue = row.qty;
        else if (prop === 'netWeight') extractableValue = row.netWeight;
        else if (prop === 'originCountry') extractableValue = row.origin;
        else if (prop === 'name') extractableValue = row.description;

        return {
          docIndex: docIdx,
          docId: doc.id,
          section: 'item',
          index: itemIdx,
          hintLabel: `核对单据中第 ${itemIdx + 1} 项货品明细`,
          extractableValue,
        };
      }
    }
    return null;
  }

  // 2) 表头栏位：header.<key>
  const rule = getHeaderRule(fieldPath, direction);
  if (!rule) return null;

  const ordered = sortDocIndices(documents, rule.preferredDocTypes);

  // 如果是直接对应发方/收方，直接命中首选单据
  if (rule.preferSection === 'seller' || rule.preferSection === 'buyer') {
    const docIdx = ordered[0];
    const doc = documents[docIdx];
    const raw = rule.preferSection === 'seller' ? doc.sellerOrShipper : doc.buyerOrConsignee;
    return {
      docIndex: docIdx,
      docId: doc.id,
      section: rule.preferSection,
      hintLabel: rule.hintLabel,
      extractableValue: raw,
    };
  }

  // 先按 labelPattern 在 highlights 和 summaryLines 中查找
  if (rule.labelPattern) {
    for (const docIdx of ordered) {
      const doc = documents[docIdx];
      const hlIdx = doc.highlights.findIndex((h) => rule.labelPattern!.test(h.label));
      if (hlIdx !== -1) {
        return {
          docIndex: docIdx,
          docId: doc.id,
          section: 'highlight',
          index: hlIdx,
          hintLabel: rule.hintLabel,
          extractableValue: doc.highlights[hlIdx].value,
        };
      }
      const sumIdx = doc.summaryLines.findIndex((s) => rule.labelPattern!.test(s.label));
      if (sumIdx !== -1) {
        return {
          docIndex: docIdx,
          docId: doc.id,
          section: 'summary',
          index: sumIdx,
          hintLabel: rule.hintLabel,
          extractableValue: doc.summaryLines[sumIdx].value,
        };
      }
    }
  }

  // 兜底：单号（如 B/L No. 或 Invoice No.）
  if (rule.preferSection === 'docNo') {
    const docIdx = ordered[0];
    const doc = documents[docIdx];
    return {
      docIndex: docIdx,
      docId: doc.id,
      section: 'docNo',
      hintLabel: rule.hintLabel,
      extractableValue: doc.docNo,
    };
  }

  // 兜底：底部备注（运费预付、IPPC、危包证等）
  if (rule.allowFooterFallback) {
    for (const docIdx of ordered) {
      const doc = documents[docIdx];
      if (doc.footerNote) {
        return {
          docIndex: docIdx,
          docId: doc.id,
          section: 'footerNote',
          hintLabel: rule.hintLabel,
          extractableValue: doc.footerNote,
        };
      }
    }
  }

  return null;
}

function parseFirstNumber(text: string): number | null {
  const cleaned = text.replace(/,/g, '');
  const m = cleaned.match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function parseAllNumbers(text: string): number[] {
  const cleaned = text.replace(/,/g, '');
  const matches = cleaned.match(/\d+(\.\d+)?/g);
  return matches ? matches.map(Number) : [];
}

/**
 * 将单据上复制/提取出来的原始文本清洗成右侧表单可直接写入的规范值
 */
export function sanitizeValueForField(fieldPath: string, rawValue: string): string | number {
  const text = rawValue.trim();

  // 价格条款：CIF SHANGHAI -> CIF
  if (fieldPath === 'header.incoterm') {
    const m = text.toUpperCase().match(/\b(CIF|FOB|CFR|EXW|DDP|DAP)\b/);
    return m ? m[1] : 'CIF';
  }

  // 结算币制：USD (美元) -> USD
  if (fieldPath === 'header.currency') {
    const m = text.toUpperCase().match(/\b(USD|EUR|JPY|HKD|GBP|CNY)\b/);
    return m ? m[1] : 'USD';
  }

  // 启运国 / 运抵国 / 原产国：OSAKA, JAPAN (日本) -> 日本；德国 / 汉堡港 -> 德国
  if (fieldPath === 'header.originOrDestCountry' || fieldPath.endsWith('.originCountry')) {
    const cnParen = text.match(/[（(]([\u4e00-\u9fa5]{2,8})[）)]/);
    if (cnParen) return cnParen[1];
    const cnHead = text.match(/^([\u4e00-\u9fa5]{2,8})/);
    if (cnHead) return cnHead[1];
    const upper = text.toUpperCase();
    if (upper.includes('JAPAN')) return '日本';
    if (upper.includes('GERMANY')) return '德国';
    if (upper.includes('USA') || upper.includes('UNITED STATES')) return '美国';
    if (upper.includes('FRANCE')) return '法国';
    if (upper.includes('KOREA')) return '韩国';
    if (upper.includes('CHINA')) return '中国';
    return text;
  }

  // 境内收发货人：去掉括号里的信用代码
  if (fieldPath === 'header.domesticConsignee') {
    return text.replace(/\s*[（(]信用代码[:：].*[）)]\s*$/, '').trim();
  }

  // 包装种类：匹配海关标准包装下拉项
  if (fieldPath === 'header.packageType') {
    if (/(胶合板|再生木|PLYWOOD)/i.test(text)) return '再生木箱/胶合板箱';
    if (/(天然木|原木|实木|NATURAL WOODEN|WOODEN)/i.test(text)) return '天然木箱';
    if (/(托盘|PALLET)/i.test(text)) return '托盘';
    if (/(纸箱|纸制|CARTON)/i.test(text)) return '纸制或纤维板制盒/箱';
    const matched = PACKAGE_TYPES.find((p) => text.includes(p));
    return matched || '其他包装';
  }

  // 毛重 / 净重（支持合并格式 "2,680 KG / 2,360 KG" 或 "4 CARTONS / 32 KG / 25 KG"）
  if (fieldPath === 'header.grossWeight' || fieldPath === 'header.netWeight') {
    const nums = parseAllNumbers(text);
    if (nums.length >= 3 && /CARTON|CASE|PACKAGE/i.test(text)) {
      return fieldPath === 'header.grossWeight' ? nums[1] : nums[2];
    }
    if (nums.length >= 2 && text.includes('/')) {
      return fieldPath === 'header.grossWeight' ? nums[0] : nums[1];
    }
    return nums[0] ?? 0;
  }

  // 运费 / 保费（支持 "USD 3,200 / USD 185"）
  if (fieldPath === 'header.freight' || fieldPath === 'header.insurance') {
    if (/未投保/.test(text) && fieldPath === 'header.insurance') {
      const pct = text.match(/(\d+(\.\d+)?)%/);
      return pct ? Number(pct[1]) : 0.3;
    }
    const nums = parseAllNumbers(text);
    if (nums.length >= 2 && text.includes('/')) {
      return fieldPath === 'header.freight' ? nums[0] : nums[1];
    }
    return nums[0] ?? 0;
  }

  // 消费税率：关税 14% / 消费税 10% / ... -> 10
  if (fieldPath.endsWith('.consumptionTaxRate')) {
    const m = text.match(/消费税\s*(\d+(\.\d+)?)%/);
    return m ? Number(m[1]) : parseFirstNumber(text) ?? 0;
  }

  // 监管条件：监管条件 A -> A
  if (fieldPath.endsWith('.regulatoryConditions')) {
    const m = text.match(/监管条件\s*([A-Z0-9/]+)/i);
    return m ? m[1].toUpperCase() : text.toUpperCase();
  }

  // 通用数字字段
  if (
    fieldPath === 'header.packages' ||
    fieldPath.endsWith('.qty') ||
    fieldPath.endsWith('.unitPrice') ||
    fieldPath.endsWith('.totalPrice') ||
    fieldPath.endsWith('.netWeight') ||
    fieldPath.endsWith('.legalQty1')
  ) {
    // 若包含 "="（例如 "2,000 瓶 = 1,500 升"），法定第一数量优先取等号后数值
    if (fieldPath.endsWith('.legalQty1') && text.includes('=')) {
      const afterEq = text.split('=').pop() || text;
      return parseFirstNumber(afterEq) ?? 0;
    }
    return parseFirstNumber(text) ?? 0;
  }

  return text;
}

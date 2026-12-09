import {
  AuditIssue,
  AuditReport,
  AuditSeverity,
  Declaration,
  HsLibraryEntry,
  REGULATORY_CONDITION_DESC,
  QUARANTINE_CATEGORY_DESC,
} from '../types/index.js';

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const SENSITIVE_KEYWORD_RULES: Array<{
  code: string;
  pattern: RegExp;
  title: string;
  suggestion: string;
  severity: AuditSeverity;
}> = [
  {
    code: 'RISK_WOOD_PACKING',
    pattern: /(木箱|木托|木质|实木|原木|松木|wooden|pallet|crate)/i,
    title: '涉及木质包装/木制品，请核查 IPPC 标识',
    suggestion: '进出境使用天然木质包装须具备有效 IPPC 熏蒸/热处理标识；如为胶合板/免熏蒸板请准确申报为「再生木/胶合板箱」，避免现场查验扣货。',
    severity: 'warning',
  },
  {
    code: 'RISK_BATTERY_DANGEROUS',
    pattern: /(锂电池|锂离子|蓄电池|充电宝|电芯|储能|lithium|battery|危险品|易燃|腐蚀|压缩气体|气雾剂|液体|粉末)/i,
    title: '命中敏感/危化或带电品名关键词',
    suggestion: '请核实是否属于危险货物（需危包证/UN38.3/MSDS/海事危申报或空运鉴定报告），并在备注栏注明非危或危险类别。',
    severity: 'warning',
  },
  {
    code: 'RISK_MAGNETIC',
    pattern: /(磁铁|强磁|钕铁硼|永磁|电机|扬声器|喇叭|magnet|motor|speaker)/i,
    title: '可能含磁性部件（空运需重点注意）',
    suggestion: '如走航空运输，含电机/磁钢货物通常需要提供磁检报告，请确认货物包装屏蔽及单证齐备。',
    severity: 'info',
  },
  {
    code: 'RISK_USED_EQUIPMENT',
    pattern: /(二手|旧机电|旧设备|翻新|已使用|used|refurbished|second.?hand)/i,
    title: '疑似旧机电/二手货物，查验及准入风险极高',
    suggestion: '旧机电进口须核对《禁止进口旧机电产品目录》，视情况办理装运前检验（CCIC）及机电证，严禁瞒报新旧状态。',
    severity: 'warning',
  },
  {
    code: 'RISK_FAMOUS_BRAND',
    pattern: /(apple|iphone|nike|adidas|sony|siemens|bosch|abb|mitsubishi|panasonic|samsung|huawei|dji|华为|西门子|博世|三菱|松下|索尼|大疆)/i,
    title: '品名或规格含知名品牌词，注意知识产权核查',
    suggestion: '请确认海关知识产权备案情况，提前备齐品牌方正规授权书或采购链路证明，并准确申报「品牌类型」要素。',
    severity: 'warning',
  },
];

export interface AuditEngineOptions {
  /** 公司已核准历史品名库：用于熟手审价风控（对比同品名历史申报单价波动超 ±25%） */
  hsLibrary?: HsLibraryEntry[];
}

/**
 * 中国海关报关单核心审单硬规则引擎（25+ 条高确定性规则，覆盖新手纠错与熟手隐性防雷）
 */
export function runDeclarationAudit(
  declaration: Declaration,
  options?: AuditEngineOptions
): AuditReport {
  const issues: AuditIssue[] = [];
  let seq = 1;

  const push = (
    code: string,
    severity: AuditSeverity,
    category: AuditIssue['category'],
    title: string,
    message: string,
    suggestion: string,
    fieldPath?: string,
    itemNo?: number
  ) => {
    issues.push({
      id: `audit-${seq++}`,
      code,
      severity,
      category,
      title,
      message,
      suggestion,
      fieldPath,
      itemNo,
      source: 'rule',
    });
  };

  // =====================================================
  // 一、表头核心必填项完整性校验
  // =====================================================
  if (!declaration.domesticConsignee?.trim()) {
    push(
      'HDR_DOMESTIC_MISSING',
      'error',
      '必填完整性',
      '缺少境内收发货人名称',
      '表头「境内收发货人」不能为空。',
      '请填写企业在海关备案的规范中文名称及 18 位统一社会信用代码。',
      'header.domesticConsignee'
    );
  }

  if (
    declaration.domesticCreditCode?.trim() &&
    !/^[0-9A-HJ-NPQRTUWXY]{18}$/i.test(declaration.domesticCreditCode.trim())
  ) {
    push(
      'HDR_CREDIT_CODE_INVALID',
      'warning',
      '必填完整性',
      '统一社会信用代码格式异常',
      `当前信用代码「${declaration.domesticCreditCode}」不是标准 18 位编码。`,
      '请核对境内收发货人 18 位统一社会信用代码（不含字母 I/O/Z/S/V）。',
      'header.domesticCreditCode'
    );
  }

  if (!declaration.overseasConsignor?.trim()) {
    push(
      'HDR_OVERSEAS_MISSING',
      'error',
      '必填完整性',
      '缺少境外收发货人名称',
      '表头「境外收发货人」不能为空。',
      '请按提单/商业发票填写境外发货人或收货人英文全称。',
      'header.overseasConsignor'
    );
  }

  if (!declaration.blNo?.trim()) {
    const isRoad = declaration.transportMode === '公路运输';
    const isRail = declaration.transportMode === '铁路运输';
    push(
      'HDR_BLNO_MISSING',
      isRoad ? 'warning' : 'error',
      '必填完整性',
      isRoad ? '未填公路舱单/载货清单号' : '缺少提运单号',
      isRoad
        ? '当前为公路陆运，表头「提运单号」为空；如口岸启用电子公路舱单或中港六联单，未填将无法捆绑核放。'
        : '表头「提运单号」未填写，舱单无法比对。',
      isRoad
        ? '如走中港车/陆路口岸电子舱单，请填写公路舱单号、载货清单号（六联单号）或 CMR 运单号；若口岸确无需填报可核实后留空。'
        : isRail
          ? '请填写铁路运单号（如中欧/中亚班列运单号）。'
          : '请核对海运提单号（B/L）或空运主/分运单号（AWB）并准确填入。',
      'header.blNo'
    );
  }

  if (!declaration.originOrDestCountry?.trim()) {
    push(
      'HDR_COUNTRY_MISSING',
      'error',
      '必填完整性',
      declaration.direction === 'import' ? '缺少启运国（地区）' : '缺少运抵国（地区）',
      `表头「${declaration.direction === 'import' ? '启运国' : '运抵国'}」不能为空。`,
      '请根据提单起运港/目的港填写对应国别（地区）。',
      'header.originOrDestCountry'
    );
  }

  if (!declaration.packageType?.trim()) {
    push(
      'HDR_PACKAGE_TYPE_MISSING',
      'error',
      '必填完整性',
      '缺少包装种类',
      '表头「包装种类」不能为空。',
      '请根据装箱单准确选择纸箱、托盘、木箱、散装等包装种类。',
      'header.packageType'
    );
  }

  if (!declaration.packages || declaration.packages <= 0 || !Number.isInteger(declaration.packages)) {
    push(
      'HDR_PACKAGES_INVALID',
      'error',
      '权重校验',
      '整票件数必须为正整数',
      `当前表头件数为「${declaration.packages}」，不符合海关申报要求。`,
      '请核对箱单/提单件数，散装或裸装按海关规范填 1 并注明包装种类。',
      'header.packages'
    );
  } else if (declaration.packageType === '散装' && declaration.packages !== 1) {
    push(
      'HDR_BULK_PACKAGES_WARN',
      'warning',
      '权重校验',
      '散装货物通常申报件数为 1',
      `包装种类为「散装」，但件数填写了 ${declaration.packages}。`,
      '海关申报规范要求散装货物一般填报件数 1，请结合口岸舱单核实。',
      'header.packages'
    );
  }

  // =====================================================
  // 二、重量逻辑校验（最常见退单重灾区）
  // =====================================================
  if (declaration.grossWeight <= 0) {
    push(
      'WT_GROSS_ZERO',
      'error',
      '权重校验',
      '整票毛重必须大于 0',
      `当前毛重为 ${declaration.grossWeight} KG。`,
      '请依据提单/箱单填写实际总毛重（单位：千克）。',
      'header.grossWeight'
    );
  }

  if (declaration.netWeight <= 0) {
    push(
      'WT_NET_ZERO',
      'error',
      '权重校验',
      '整票净重必须大于 0',
      `当前净重为 ${declaration.netWeight} KG。`,
      '请依据箱单填写商品净重之和（单位：千克）。',
      'header.netWeight'
    );
  }

  if (declaration.grossWeight > 0 && declaration.netWeight > 0) {
    if (declaration.grossWeight < declaration.netWeight) {
      push(
        'WT_GROSS_LT_NET',
        'error',
        '权重校验',
        '毛重小于净重（严重逻辑错误）',
        `表头毛重 (${declaration.grossWeight} KG) 小于净重 (${declaration.netWeight} KG)，必然触发海关退单。`,
        '请立即对照装箱单检查毛重和净重是否填反或漏加包装重量。',
        'header.grossWeight'
      );
    } else if (
      Math.abs(declaration.grossWeight - declaration.netWeight) < 0.0001 &&
      !['散装', '裸装'].includes(declaration.packageType)
    ) {
      push(
        'WT_GROSS_EQ_NET',
        'warning',
        '权重校验',
        '非散装货物毛重与净重完全相等',
        `包装种类为「${declaration.packageType}」，但毛重与净重均为 ${declaration.grossWeight} KG。`,
        '带外包装货物通常毛重应略大于净重，请核实是否漏算纸箱/托盘皮重。',
        'header.grossWeight'
      );
    } else if (declaration.grossWeight > declaration.netWeight * 2.5) {
      push(
        'WT_RATIO_HIGH',
        'warning',
        '权重校验',
        '毛净重比值偏高（超过 2.5 倍）',
        `毛重 ${declaration.grossWeight} KG 为净重 ${declaration.netWeight} KG 的 ${(declaration.grossWeight / declaration.netWeight).toFixed(2)} 倍。`,
        '请确认是否因超重木箱/铁架/托盘所致，或是净重小数点录错。',
        'header.grossWeight'
      );
    }
  }

  // =====================================================
  // 三、成交方式与运保杂费逻辑校验
  // =====================================================
  const hasFreight = declaration.freight > 0;
  const hasInsurance = declaration.insurance > 0;

  if (declaration.direction === 'import') {
    if (declaration.incoterm === 'FOB' || declaration.incoterm === 'EXW' || declaration.incoterm === 'FCA') {
      if (!hasFreight) {
        push(
          'INCOTERM_IMP_FOB_NO_FREIGHT',
          'error',
          '成交运保',
          `进口 ${declaration.incoterm} 成交缺少运费`,
          `进口货物按 ${declaration.incoterm} 成交，完税价格必须包含国际运费，当前运费为 0。`,
          '请根据货运发票/提单运费栏补填运费金额（或运费率）。',
          'header.freight'
        );
      }
      if (!hasInsurance) {
        push(
          'INCOTERM_IMP_FOB_NO_INS',
          'warning',
          '成交运保',
          `进口 ${declaration.incoterm} 成交未填保费`,
          `进口按 ${declaration.incoterm} 成交且未填保费，海关通常会按（货价+运费）× 0.3% 计征保费。`,
          '如有保单请填实际保费；如未投保，建议按费率「0.3%（标记 1）」或核实口岸要求填写。',
          'header.insurance'
        );
      }
    } else if (declaration.incoterm === 'CFR') {
      if (hasFreight) {
        push(
          'INCOTERM_IMP_CFR_HAS_FREIGHT',
          'warning',
          '成交运保',
          '进口 CFR 成交不应重复申报主运费',
          'CFR 价格本身已包含至目的港运费，当前表头又填写了运费，可能导致重复征税。',
          '请核实该运费是否为发票已包含部分；若已包含请清零。',
          'header.freight'
        );
      }
      if (!hasInsurance) {
        push(
          'INCOTERM_IMP_CFR_NO_INS',
          'warning',
          '成交运保',
          '进口 CFR 成交缺少保费',
          'CFR 不含保险费，当前保费为空或 0。',
          '请按实际保单金额或 0.3% 费率补填保费。',
          'header.insurance'
        );
      }
    } else if (declaration.incoterm === 'CIF') {
      if (hasFreight || hasInsurance) {
        push(
          'INCOTERM_IMP_CIF_EXTRA_FEE',
          'warning',
          '成交运保',
          '进口 CIF 成交又填写了运费或保费',
          'CIF 价格已包含运费和保险费，额外填报会导致完税价格虚高、多缴税款。',
          '除非发票明确单列未计入总价的运保费，否则 CIF 下运费、保费应留空（0）。',
          hasFreight ? 'header.freight' : 'header.insurance'
        );
      }
    }
  } else {
    // 出口方向
    if (declaration.incoterm === 'FOB' && (hasFreight || hasInsurance)) {
      push(
        'INCOTERM_EXP_FOB_EXTRA_FEE',
        'warning',
        '成交运保',
        '出口 FOB 成交通常不填运费/保费',
        '出口 FOB 价格不含国际运保费，当前表头填写了运费或保费。',
        '请核对成交方式是否为 CIF/CFR，如确为 FOB 请清空运保费。',
        hasFreight ? 'header.freight' : 'header.insurance'
      );
    } else if (declaration.incoterm === 'CIF' && (!hasFreight || !hasInsurance)) {
      push(
        'INCOTERM_EXP_CIF_NO_DEDUCT',
        'info',
        '成交运保',
        '出口 CIF 成交建议核对运保费填写',
        '出口 CIF 成交通常需如实填报运费和保费，以便海关核算离岸价（FOB）及退税基数。',
        '请核对发票与货代账单，补齐运费和保费金额。',
        !hasFreight ? 'header.freight' : 'header.insurance'
      );
    }
  }

  // =====================================================
  // 四、单单一致性交叉核对（发票 / 箱单 / 提单 · 按字段聚合防重复轰炸）
  // =====================================================
  const cc = declaration.crossCheck;
  if (cc) {
    const docs = [
      { key: 'invoice', label: '商业发票', data: cc.invoice },
      { key: 'packingList', label: '装箱单', data: cc.packingList },
      { key: 'billOfLading', label: '提运单', data: cc.billOfLading },
    ].filter((d) => d.data);

    // 1. 提运单号对比（聚合多单冲突为 1 条）
    if (declaration.blNo) {
      const blDiffs = docs.filter(
        (doc) =>
          doc.data?.blNo &&
          doc.data.blNo.trim().toUpperCase() !== declaration.blNo.trim().toUpperCase()
      );
      if (blDiffs.length > 0) {
        const labels = blDiffs.map((d) => d.label).join('、');
        const details = blDiffs.map((d) => `${d.label}为「${d.data!.blNo}」`).join('，');
        push(
          blDiffs.length === 1 ? `CC_BLNO_${blDiffs[0].key.toUpperCase()}` : 'CC_BLNO_MISMATCH',
          'error',
          '单单一致',
          `提运单号与${labels}不一致`,
          `报关单提运单号为「${declaration.blNo}」，但${details}。`,
          '单单不一致将导致无法核销或舱单比对失败，请以正本提单/舱单为准统一更正。',
          'header.blNo'
        );
      }
    }

    // 2. 件数对比（聚合多单冲突为 1 条）
    const pkgDiffs = docs.filter(
      (doc) =>
        typeof doc.data?.packages === 'number' &&
        doc.data.packages > 0 &&
        declaration.packages !== doc.data.packages
    );
    if (pkgDiffs.length > 0) {
      const labels = pkgDiffs.map((d) => d.label).join('、');
      const uniqueVals = Array.from(new Set(pkgDiffs.map((d) => d.data!.packages)));
      const detail =
        uniqueVals.length === 1 && pkgDiffs.length > 1
          ? `${labels}均记载为 ${uniqueVals[0]} 件`
          : pkgDiffs.map((d) => `${d.label}记载为 ${d.data!.packages} 件`).join('，');
      push(
        pkgDiffs.length === 1 ? `CC_PKG_${pkgDiffs[0].key.toUpperCase()}` : 'CC_PKG_MISMATCH',
        'error',
        '单单一致',
        `件数与${labels}不一致`,
        `报关单件数为 ${declaration.packages} 件，但${detail}。`,
        '请核实是否存在托盘合拼或箱单漏行，确保舱单/提单/箱单件数严格一致。',
        'header.packages'
      );
    }

    // 3. 毛重对比（聚合多单冲突为 1 条，避免箱单+提单重复提示两次）
    const gwDiffs = docs.filter(
      (doc) =>
        typeof doc.data?.grossWeight === 'number' &&
        doc.data.grossWeight > 0 &&
        Math.abs(declaration.grossWeight - doc.data.grossWeight) > 0.1
    );
    if (gwDiffs.length > 0) {
      const labels = gwDiffs.map((d) => d.label).join('、');
      const uniqueVals = Array.from(new Set(gwDiffs.map((d) => d.data!.grossWeight)));
      const detail =
        uniqueVals.length === 1 && gwDiffs.length > 1
          ? `${labels}均记载为 ${uniqueVals[0]} KG（差额 ${round2(Math.abs(declaration.grossWeight - uniqueVals[0]!))} KG）`
          : gwDiffs
              .map(
                (d) =>
                  `${d.label}记载为 ${d.data!.grossWeight} KG（差额 ${round2(Math.abs(declaration.grossWeight - d.data!.grossWeight!))} KG）`
              )
              .join('；');
      push(
        gwDiffs.length === 1 ? `CC_GW_${gwDiffs[0].key.toUpperCase()}` : 'CC_GW_MISMATCH',
        'error',
        '单单一致',
        `毛重与${labels}不一致`,
        `报关单毛重为 ${declaration.grossWeight} KG，而${detail}。`,
        '请核对过磅单与舱单数据，确保提单、箱单、报关单毛重完全一致。',
        'header.grossWeight'
      );
    }

    // 4. 净重对比（聚合多单冲突为 1 条）
    const nwDiffs = docs.filter(
      (doc) =>
        typeof doc.data?.netWeight === 'number' &&
        doc.data.netWeight > 0 &&
        Math.abs(declaration.netWeight - doc.data.netWeight) > 0.1
    );
    if (nwDiffs.length > 0) {
      const labels = nwDiffs.map((d) => d.label).join('、');
      const uniqueVals = Array.from(new Set(nwDiffs.map((d) => d.data!.netWeight)));
      const detail =
        uniqueVals.length === 1 && nwDiffs.length > 1
          ? `${labels}均记载为 ${uniqueVals[0]} KG`
          : nwDiffs.map((d) => `${d.label}记载为 ${d.data!.netWeight} KG`).join('，');
      push(
        nwDiffs.length === 1 ? `CC_NW_${nwDiffs[0].key.toUpperCase()}` : 'CC_NW_MISMATCH',
        'error',
        '单单一致',
        `净重与${labels}不一致`,
        `报关单净重为 ${declaration.netWeight} KG，而${detail}。`,
        '请复核箱单各明细行净重汇总，确保与报关单一致。',
        'header.netWeight'
      );
    }

    // 5. 币制对比（聚合多单冲突为 1 条）
    if (declaration.currency) {
      const currDiffs = docs.filter(
        (doc) =>
          doc.data?.currency &&
          doc.data.currency.trim().toUpperCase() !== declaration.currency.trim().toUpperCase()
      );
      if (currDiffs.length > 0) {
        const labels = currDiffs.map((d) => d.label).join('、');
        const details = currDiffs.map((d) => `${d.label}为「${d.data!.currency}」`).join('，');
        push(
          currDiffs.length === 1 ? `CC_CURR_${currDiffs[0].key.toUpperCase()}` : 'CC_CURR_MISMATCH',
          'error',
          '单单一致',
          `币制与${labels}不一致`,
          `报关单币制为「${declaration.currency}」，但${details}。`,
          '请核对发票结算币种，严禁币制错报导致税款重大误差。',
          'header.currency'
        );
      }
    }

    // 发票总额 vs 报关单商品总价合计
    if (typeof cc.invoice?.totalAmount === 'number' && cc.invoice.totalAmount > 0 && declaration.items.length > 0) {
      const itemsTotal = round2(declaration.items.reduce((sum, it) => sum + (Number(it.totalPrice) || 0), 0));
      const diff = round2(Math.abs(itemsTotal - cc.invoice.totalAmount));
      if (diff > 0.05) {
        push(
          'CC_INVOICE_AMOUNT_DIFF',
          'error',
          '单单一致',
          '报关单商品总价与商业发票总额不一致',
          `商品明细总价合计为 ${itemsTotal} ${declaration.currency}，而商业发票总额为 ${cc.invoice.totalAmount} ${declaration.currency}（差额 ${diff}）。`,
          '请排查是否漏录某行商品、漏算折扣/附加费或单价录错。',
          'items'
        );
      }
    }
  }

  // =====================================================
  // 五、商品明细校验（数量、金额、净重汇总、HS、规范申报、查验词）
  // =====================================================
  if (!declaration.items || declaration.items.length === 0) {
    push(
      'ITEMS_EMPTY',
      'error',
      '必填完整性',
      '尚未添加任何商品明细',
      '报关单至少需要包含 1 项商品明细。',
      '请通过 AI 单据提取或手工点击「新增商品项」录入商品信息。',
      'items'
    );
  } else {
    let sumItemNetWeight = 0;

    declaration.items.forEach((item, idx) => {
      const prefix = `item.${idx}`;
      const label = `第 ${item.itemNo || idx + 1} 项「${item.name || '未命名商品'}」`;
      sumItemNetWeight += Number(item.netWeight) || 0;

      // 1. HS 编码 10 位格式校验
      const cleanHs = (item.hsCode || '').replace(/\s+/g, '');
      if (!cleanHs) {
        push(
          `ITEM_HS_MISSING_${idx}`,
          'error',
          '规范申报',
          `${label}缺少 10 位 HS 编码`,
          '商品编码不能为空。',
          '可使用「HS 归类助手」检索本地归类库或 AI 推荐编码并一键回填。',
          `${prefix}.hsCode`,
          item.itemNo
        );
      } else if (!/^\d{10}$/.test(cleanHs)) {
        push(
          `ITEM_HS_FORMAT_${idx}`,
          'error',
          '规范申报',
          `${label} HS 编码格式不正确`,
          `当前编码「${item.hsCode}」不是 10 位纯数字（中国海关申报必须为 10 位商品编码）。`,
          '请检查是否少填了末尾两位或夹带了小数点/横杠。',
          `${prefix}.hsCode`,
          item.itemNo
        );
      }

      // 2. 数量/单价/总价校验
      if (item.qty <= 0 || item.unitPrice <= 0 || item.totalPrice <= 0) {
        push(
          `ITEM_AMT_ZERO_${idx}`,
          'error',
          '金额核对',
          `${label}数量、单价或总价不能小于等于 0`,
          `当前数量=${item.qty}，单价=${item.unitPrice}，总价=${item.totalPrice}。`,
          '请核对发票价格；免费样品亦须如实向海关申报合理完税价值。',
          `${prefix}.totalPrice`,
          item.itemNo
        );
      } else {
        const expected = round2(item.qty * item.unitPrice);
        const diff = Math.abs(expected - round2(item.totalPrice));
        if (diff > 0.05) {
          push(
            `ITEM_AMT_MISMATCH_${idx}`,
            'error',
            '金额核对',
            `${label}单价 × 数量 ≠ 总价`,
            `计算值 ${item.qty} × ${item.unitPrice} = ${expected}，但申报总价为 ${item.totalPrice}（差额 ${round2(diff)}）。`,
            '请检查发票是否存在折扣未分摊、单位换算错误或小数录入错误。',
            `${prefix}.totalPrice`,
            item.itemNo
          );
        }
      }

      // 3. 法定第一数量与单位
      if (!item.legalQty1 || item.legalQty1 <= 0 || !item.legalUnit1?.trim()) {
        push(
          `ITEM_LEGAL1_MISSING_${idx}`,
          'error',
          '规范申报',
          `${label}缺少法定第一数量或单位`,
          '海关报关单必填法定第一数量及法定第一计量单位。',
          '请根据对应 HS 编码的法定单位（如 千克/台/个）补齐数量。',
          `${prefix}.legalQty1`,
          item.itemNo
        );
      }

      // 4. 规范申报要素完整性与字节长度校验
      const spec = (item.specModel || '').trim();
      if (!spec) {
        push(
          `ITEM_SPEC_MISSING_${idx}`,
          'error',
          '规范申报',
          `${label}未填写规范申报要素`,
          '规格型号栏不能为空，否则必被海关规范申报系统退单。',
          '请点击该行「规范申报要素」按钮，按要素模板逐项填报并自动拼装。',
          `${prefix}.specModel`,
          item.itemNo
        );
      } else {
        if (!spec.includes('|')) {
          push(
            `ITEM_SPEC_SEPARATOR_${idx}`,
            'warning',
            '规范申报',
            `${label}规范申报要素未使用标准「|」分隔`,
            `当前规格型号为「${spec.slice(0, 40)}...」，未检测到标准分隔符「|」。`,
            '单一窗口要求各申报要素之间使用半角竖线「|」分隔，建议使用要素助手自动拼装。',
            `${prefix}.specModel`,
            item.itemNo
          );
        }
        if (/(^|\|)\s*(\||$)/.test(spec)) {
          push(
            `ITEM_SPEC_EMPTY_PART_${idx}`,
            'warning',
            '规范申报',
            `${label}规范申报要素存在空项`,
            '检测到连续竖线「||」或首尾空要素。',
            '不适用项请按海关规范填写「无」或对应枚举值，避免出现空白段。',
            `${prefix}.specModel`,
            item.itemNo
          );
        }
        const byteLen = utf8ByteLength(spec);
        if (byteLen > 255) {
          push(
            `ITEM_SPEC_TOO_LONG_${idx}`,
            'error',
            '规范申报',
            `${label}规范申报要素超出 255 字节上限`,
            `当前规格型号占用 ${byteLen} 字节，超出单一窗口 255 字节限制。`,
            '请精简冗余描述，确保核心要素完整且总字节数控制在 255 以内。',
            `${prefix}.specModel`,
            item.itemNo
          );
        } else if (byteLen > 210) {
          push(
            `ITEM_SPEC_NEAR_LIMIT_${idx}`,
            'info',
            '规范申报',
            `${label}规范申报要素长度接近上限`,
            `当前规格型号占用 ${byteLen} 字节（上限 255 字节）。`,
            '如需补充备注信息建议放入表头「标记唛码及备注」栏。',
            `${prefix}.specModel`,
            item.itemNo
          );
        }
      }

      // 5. 原产国/目的国检查
      if (!item.originCountry?.trim()) {
        push(
          `ITEM_ORIGIN_MISSING_${idx}`,
          'error',
          '必填完整性',
          `${label}缺少原产国（地区）`,
          '每一项商品均须明确申报原产国（地区）。',
          '请依据原产地证或商品铭牌准确填写原产国。',
          `${prefix}.originCountry`,
          item.itemNo
        );
      } else if (
        declaration.direction === 'import' &&
        /^(中国|china|cn)$/i.test(item.originCountry.trim())
      ) {
        push(
          `ITEM_REIMPORT_CN_${idx}`,
          'warning',
          '查验风险',
          `${label}进口商品原产国为「中国」（复进口预警）`,
          '一般贸易进口原产国为中国，易触发审价及退运核查。',
          '请核实是否为国产复进口/退运货物，注意确认是否可适用退运监管方式或需提供原出口报关单。',
          `${prefix}.originCountry`,
          item.itemNo
        );
      }

      // 6. 监管条件与检验检疫提示
      if (item.regulatoryConditions?.trim()) {
        const codes = item.regulatoryConditions.replace(/[^A-Za-z0-9]/g, '').split('');
        const explanations = codes
          .map((c) => (REGULATORY_CONDITION_DESC[c] ? `${c}(${REGULATORY_CONDITION_DESC[c]})` : c))
          .join('、');
        const needCheck =
          (declaration.direction === 'import' && /[AO762L]/.test(item.regulatoryConditions)) ||
          (declaration.direction === 'export' && /[B43]/.test(item.regulatoryConditions));
        if (needCheck) {
          push(
            `ITEM_REG_COND_${idx}`,
            'warning',
            '查验风险',
            `${label}命中海关监管条件「${item.regulatoryConditions}」`,
            `涉及证件要求：${explanations}。`,
            '申报前请确认对应许可证/通关单/3C认证或免办证明已办理完毕并在随附单证栏录入编号。',
            `${prefix}.hsCode`,
            item.itemNo
          );
        }
      }

      if (item.quarantineCategories?.trim()) {
        const qCodes = item.quarantineCategories.replace(/[^A-Za-z]/g, '').split('');
        const qExp = qCodes
          .map((c) => (QUARANTINE_CATEGORY_DESC[c] ? `${c}(${QUARANTINE_CATEGORY_DESC[c]})` : c))
          .join('、');
        const needQ =
          (declaration.direction === 'import' && /[MPRL]/.test(item.quarantineCategories)) ||
          (declaration.direction === 'export' && /[NQS]/.test(item.quarantineCategories));
        if (needQ) {
          push(
            `ITEM_QUARANTINE_${idx}`,
            'info',
            '查验风险',
            `${label}涉及检验检疫类别「${item.quarantineCategories}」`,
            `检疫项目：${qExp}。`,
            '请留意单一窗口「检验检疫货物规格」及随附单据（厂检单/原产地证/卫生证等）是否需补充录入。',
            `${prefix}.hsCode`,
            item.itemNo
          );
        }
      }

      // 7. 敏感关键词扫描
      const combinedText = `${item.name} ${item.enName || ''} ${item.specModel}`;
      for (const rule of SENSITIVE_KEYWORD_RULES) {
        if (rule.pattern.test(combinedText)) {
          push(
            `${rule.code}_${idx}`,
            rule.severity,
            '查验风险',
            `${label}：${rule.title}`,
            `在商品名称或规格型号中匹配到高关注关键词。`,
            rule.suggestion,
            `${prefix}.specModel`,
            item.itemNo
          );
        }
      }

      // 7.5 熟手隐性防雷：公斤单价极端异常检测（常由小数点错位或重量单位填错引起）
      const fx = Number(declaration.exchangeRate) || 7.2;
      if (item.netWeight > 0 && item.totalPrice > 0) {
        const cnyPerKg = (Number(item.totalPrice) * fx) / Number(item.netWeight);
        const isHighTechOrPrecious = /(芯片|晶圆|集成电路|光刻|黄金|白银|铂|钻石|首饰|精密传感器|镜头)/i.test(
          combinedText
        );
        if (cnyPerKg < 0.5) {
          push(
            `ABNORMAL_KG_PRICE_LOW_${idx}`,
            'warning',
            '金额核对',
            `${label}：折算公斤单价过低（约 ¥${cnyPerKg.toFixed(2)}/KG）`,
            `按当前总价与净重折算仅 ¥${cnyPerKg.toFixed(2)}/KG，明显低于常见工业品/消费品区间，极易触发海关审价质疑或录错币制/小数点。`,
            '请重点核对单价是否漏打零、净重是否把克(g)误填成千克(KG)或币制选错。',
            `${prefix}.unitPrice`,
            item.itemNo
          );
        } else if (cnyPerKg > 50000 && !isHighTechOrPrecious) {
          push(
            `ABNORMAL_KG_PRICE_HIGH_${idx}`,
            'warning',
            '金额核对',
            `${label}：折算公斤单价过高（约 ¥${Math.round(cnyPerKg).toLocaleString('zh-CN')}/KG）`,
            `按当前总价与净重折算达 ¥${Math.round(cnyPerKg).toLocaleString('zh-CN')}/KG，疑似净重少填零或总价多打一位。`,
            '请核实该项分项净重(KG)与总价是否多/少录入小数点。',
            `${prefix}.netWeight`,
            item.itemNo
          );
        }
      }

      // 7.6 熟手审价防雷：对比本公司历史归档单价，波动超 ±25% 发出预警
      if (options?.hsLibrary && options.hsLibrary.length > 0 && item.unitPrice > 0) {
        const cleanHs = (item.hsCode || '').replace(/\D/g, '');
        const normName = (item.name || '').trim().toLowerCase();
        const itemCurr = (item.currency || declaration.currency || 'USD').toUpperCase();
        const hist = options.hsLibrary.find(
          (h) =>
            h.lastUnitPrice &&
            h.lastUnitPrice > 0 &&
            (h.lastCurrency || 'USD').toUpperCase() === itemCurr &&
            ((cleanHs.length >= 8 && h.hsCode.startsWith(cleanHs.slice(0, 8)) && h.name.trim().toLowerCase() === normName) ||
              (normName.length >= 2 && h.name.trim().toLowerCase() === normName))
        );
        if (hist && hist.lastUnitPrice) {
          const diffPct = ((Number(item.unitPrice) - hist.lastUnitPrice) / hist.lastUnitPrice) * 100;
          if (Math.abs(diffPct) >= 25) {
            const dirWord = diffPct > 0 ? '偏高' : '偏低';
            push(
              `PRICE_DEVIATION_WARN_${idx}`,
              'warning',
              '金额核对',
              `${label}：申报单价较公司历史记录${dirWord} ${Math.abs(diffPct).toFixed(1)}%`,
              `本次申报单价 ${item.unitPrice} ${itemCurr}，本公司历史归档单价为 ${hist.lastUnitPrice} ${itemCurr}。大幅波动易触发海关价格质疑/磋商。`,
              '如系规格升级、原材料涨跌或客户折扣导致，请提前备好合同、付款水单与价格说明；如系手误请及时修正。',
              `${prefix}.unitPrice`,
              item.itemNo
            );
          }
        }
      }
    });

    // 7.9 熟手硬红灯：单一窗口单票报关单上限 50 项商品校验
    if (declaration.items.length > 50) {
      push(
        'OVER_50_ITEMS',
        'error',
        '规范申报',
        `商品项数超过单一窗口 50 项上限（当前 ${declaration.items.length} 项）`,
        `中国国际贸易单一窗口每票报关单最多允许申报 50 项商品，当前共有 ${declaration.items.length} 项，直接上传会被系统拒收。`,
        '请点击明细上方「合并同类项」缩减项数，或直接点击「超50项一键拆单」拆成两票独立申报。',
        'items'
      );
    }

    // 8. 各商品项净重合计 vs 表头总净重校验
    const roundedSumNet = round2(sumItemNetWeight);
    if (declaration.netWeight > 0 && roundedSumNet > 0) {
      const netDiff = round2(Math.abs(roundedSumNet - declaration.netWeight));
      if (netDiff > 0.1) {
        push(
          'WT_ITEMS_NET_MISMATCH',
          'error',
          '权重校验',
          '商品明细净重合计与表头净重不一致',
          `明细净重之和为 ${roundedSumNet} KG，但表头总净重为 ${declaration.netWeight} KG（差额 ${netDiff} KG）。`,
          '请检查各行商品净重录入是否有误，或点击同步修正表头净重。',
          'header.netWeight'
        );
      }
    }
  }

  // =====================================================
  // 六、表头包装/备注敏感词扫描
  // =====================================================
  const headerText = `${declaration.packageType} ${declaration.marksAndRemarks}`;
  if (/(天然木|木箱|木托|wooden)/i.test(headerText) && !/IPPC|免熏蒸|胶合板/i.test(headerText)) {
    push(
      'HDR_WOOD_NO_IPPC',
      'warning',
      '查验风险',
      '表头涉及木质包装，备注中未见 IPPC 标识说明',
      `当前包装种类为「${declaration.packageType}」，但备注未注明 IPPC 熏蒸标识或非木包装声明。`,
      '请确认木质包装已加施 IPPC 标识，并在备注栏补充「已加施IPPC标识」或核实是否为免熏蒸胶合板。',
      'header.marksAndRemarks'
    );
  }

  // 排序：error -> warning -> info
  const weightMap: Record<AuditSeverity, number> = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => weightMap[a.severity] - weightMap[b.severity]);

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;

  // 健康分计算：基础 100 分，每个红灯扣 18 分，每个黄灯扣 5 分，每个蓝灯扣 1 分，最低 0 分
  const score = Math.max(0, Math.min(100, 100 - errorCount * 18 - warningCount * 5 - infoCount * 1));

  return {
    declarationId: declaration.id,
    checkedAt: new Date().toISOString(),
    score,
    errorCount,
    warningCount,
    infoCount,
    passed: errorCount === 0,
    issues,
  };
}

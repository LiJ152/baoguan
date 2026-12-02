import {
  AiSettings,
  AuditIssue,
  CrossCheckData,
  Declaration,
  DeclarationDirection,
  DeclarationItem,
} from '../../../shared/types/index.js';
import { ParsedFileContent } from '../parser/fileParser.js';

export interface AiHsSuggestion {
  hsCode: string;
  name: string;
  reason: string;
  mfnDutyRate: number;
  vatRate: number;
  regulatoryConditions: string;
  quarantineCategories: string;
  legalUnit1: string;
  declarationElements: string[];
  riskWarning: string;
}

export interface AiExtractionResult {
  mode: 'live_ai' | 'demo_fallback';
  notice?: string;
  headerPatch: Partial<Declaration>;
  items: Partial<DeclarationItem>[];
  crossCheck?: CrossCheckData;
  rawSummary: string;
}

function extractJsonBlock<T>(rawText: string): T {
  const cleaned = rawText.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const firstBrace = candidate.search(/[\[{]/);
  const lastObj = candidate.lastIndexOf('}');
  const lastArr = candidate.lastIndexOf(']');
  const lastPos = Math.max(lastObj, lastArr);
  if (firstBrace === -1 || lastPos === -1) {
    throw new Error('AI 返回内容未包含合法 JSON 结构');
  }
  return JSON.parse(candidate.slice(firstBrace, lastPos + 1)) as T;
}

interface LlmCallPayload {
  systemPrompt: string;
  userText: string;
  inlineFile?: { mimeType: string; base64Data: string };
}

async function callConfiguredLlm(ai: AiSettings, payload: LlmCallPayload): Promise<string> {
  if (!ai.apiKey?.trim()) {
    throw new Error('未配置 AI API Key');
  }

  const baseUrl = (ai.baseUrl || '').replace(/\/+$/, '');

  if (ai.provider === 'gemini') {
    const model = ai.model || 'gemini-2.5-flash';
    const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(ai.apiKey.trim())}`;

    const parts: Array<Record<string, unknown>> = [
      { text: `${payload.systemPrompt}\n\n${payload.userText}` },
    ];
    if (payload.inlineFile) {
      parts.push({
        inline_data: {
          mime_type: payload.inlineFile.mimeType,
          data: payload.inlineFile.base64Data,
        },
      });
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini 接口请求失败 (${res.status}): ${errText.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (!text) throw new Error('Gemini 未返回有效文本内容');
    return text;
  }

  // OpenAI 兼容协议（DeepSeek / 豆包 Ark / 通义千问 / Kimi / OpenAI）
  const url = `${baseUrl}/chat/completions`;
  const userContent: unknown =
    payload.inlineFile && payload.inlineFile.mimeType.startsWith('image/')
      ? [
          { type: 'text', text: payload.userText },
          {
            type: 'image_url',
            image_url: {
              url: `data:${payload.inlineFile.mimeType};base64,${payload.inlineFile.base64Data}`,
            },
          },
        ]
      : payload.userText;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ai.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: ai.model,
      temperature: 0.1,
      messages: [
        { role: 'system', content: payload.systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`模型接口请求失败 (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content || '';
  if (!text) throw new Error('模型未返回有效文本内容');
  return text;
}

export async function testAiConnection(ai: AiSettings): Promise<{ ok: boolean; message: string; latencyMs: number }> {
  const start = Date.now();
  try {
    const text = await callConfiguredLlm(ai, {
      systemPrompt: '你是连接测试助手，请仅返回 JSON：{"status":"ok","reply":"连接成功"}',
      userText: '请确认连通性',
    });
    const latencyMs = Date.now() - start;
    return {
      ok: true,
      message: `连接成功（耗时 ${latencyMs}ms），模型响应正常：${text.slice(0, 80)}`,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '连接测试失败',
      latencyMs: Date.now() - start,
    };
  }
}

export async function extractDocumentWithAi(
  ai: AiSettings,
  parsed: ParsedFileContent,
  direction: DeclarationDirection,
  docType: string
): Promise<AiExtractionResult> {
  // 无 API Key 时使用本地演示提取或提示配置
  if (!ai.apiKey?.trim()) {
    if (!ai.enableDemoFallback) {
      throw new Error('尚未配置 AI API Key，请先在「系统设置」中填写大模型 API Key。');
    }

    // 如果用户上传的是文本/Excel/可读 PDF，做一次轻量正则辅助提取 + 演示结构展示
    const text = parsed.extractedText || '';
    const blMatch = text.match(/(?:B\/L|BL|AWB|提单号|提运单号)[\s:：#]*([A-Z0-9-]{6,22})/i);
    const contractMatch = text.match(/(?:CONTRACT|INV|INVOICE|发票号|合同号)[\s:：#]*([A-Z0-9-]{4,24})/i);
    const gwMatch = text.match(/(?:GROSS\s*WEIGHT|G\.W\.|毛重)[\s:：]*([\d.,]+)/i);
    const nwMatch = text.match(/(?:NET\s*WEIGHT|N\.W\.|净重)[\s:：]*([\d.,]+)/i);
    const pkgMatch = text.match(/(?:PACKAGES|CTNS|CARTONS|件数)[\s:：]*(\d+)/i);

    const parsedGw = gwMatch ? Number(gwMatch[1].replace(/,/g, '')) : 420;
    const parsedNw = nwMatch ? Number(nwMatch[1].replace(/,/g, '')) : 365;
    const parsedPkg = pkgMatch ? Number(pkgMatch[1]) : 8;

    const ccKey =
      docType === 'packing_list'
        ? 'packingList'
        : docType === 'bill_of_lading'
          ? 'billOfLading'
          : 'invoice';

    return {
      mode: 'demo_fallback',
      notice:
        '当前未填写在线 AI API Key，已使用「演示提取模式」根据文件生成示例结构化数据。前往「系统设置」填入 Gemini / DeepSeek / 豆包 Key 后即可对真实扫描件和复杂单据精准识别。',
      headerPatch: {
        blNo: blMatch?.[1] || 'DEMO-BL-20261201',
        contractNo: contractMatch?.[1] || `INV-${new Date().getFullYear()}1201`,
        incoterm: direction === 'import' ? 'FOB' : 'CIF',
        currency: 'USD',
        packages: parsedPkg,
        packageType: '纸制或纤维板制盒/箱',
        grossWeight: parsedGw,
        netWeight: parsedNw,
      },
      items: [
        {
          hsCode: '8501520000',
          name: '工业交流伺服电机（演示识别）',
          enName: 'Industrial AC Servo Motor',
          specModel:
            direction === 'import'
              ? '4:境外品牌(其他)|3:不适用于进口报关单|交流多相伺服电动机|1.5kW|380V|工业自动化设备用|DEMO-BRAND|SM-1500'
              : '1:境内自主品牌|0:出口货物在最终目的国(地区)不享受优惠关税|交流多相伺服电动机|1.5kW|380V|工业自动化设备用|DEMO-BRAND|SM-1500',
          qty: 10,
          unit: '台',
          legalQty1: 10,
          legalUnit1: '台',
          unitPrice: 450,
          totalPrice: 4500,
          currency: 'USD',
          netWeight: parsedNw,
          originCountry: direction === 'import' ? '德国' : '中国',
          destinationCountry: direction === 'import' ? '中国' : '德国',
          mfnDutyRate: 8,
          vatRate: 13,
          aiConfidence: 0.78,
        },
      ],
      crossCheck: {
        [ccKey]: {
          blNo: blMatch?.[1] || 'DEMO-BL-20261201',
          packages: parsedPkg,
          grossWeight: parsedGw,
          netWeight: parsedNw,
          totalAmount: 4500,
          currency: 'USD',
        },
      },
      rawSummary: `已演示解析文件「${parsed.fileName}」（${parsed.kind}）`,
    };
  }

  // 真实在线 AI 解析
  if (parsed.kind === 'pdf' && parsed.isScannedPdf && ai.provider !== 'gemini') {
    throw new Error(
      '检测到该 PDF 为纯图片扫描件且无内嵌文字层。当前选择的 OpenAI 兼容文本接口无法直读 PDF 扫描件，建议将其转为 PNG/JPG 图片上传，或切换为 Google Gemini 多模态模型直读 PDF。'
    );
  }

  const systemPrompt = `你是一名拥有 15 年经验的中国资深报关员与单证审核专家。
请从用户上传的外贸单据（商业发票 / 装箱单 / 提运单 / 合同）中，精准提取用于填报《中华人民共和国海关${direction === 'import' ? '进口' : '出口'}货物报关单》的结构化数据。
要求：
1. 严格仅返回一个合法 JSON 对象，禁止输出任何多余解释文字。
2. 看不清或单据中未出现的字段请留空字符串 "" 或省略，严禁编造提单号、重量或金额。
3. 币制统一转为 3 位标准代码（如 USD、EUR、JPY、CNY、HKD）。
4. 成交方式统一转为 CIF / FOB / CFR / EXW / DDP / DAP / FCA。
5. 若能推断 10 位中国海关 HS 编码请给出，并按「|」分隔拼装初步规范申报要素；对每个商品项给出 0~1 的 aiConfidence 置信度。

返回 JSON 结构：
{
  "summary": "一句话总结单据类型与提取情况",
  "header": {
    "domesticConsignee": "",
    "overseasConsignor": "",
    "blNo": "",
    "contractNo": "",
    "vesselName": "",
    "transportMode": "水路运输|航空运输|公路运输|铁路运输",
    "tradeCountry": "",
    "originOrDestCountry": "",
    "portOfLoadingOrDest": "",
    "incoterm": "CIF|FOB|CFR|EXW|DDP|DAP|FCA",
    "currency": "USD",
    "packages": 0,
    "packageType": "",
    "grossWeight": 0,
    "netWeight": 0,
    "freight": 0,
    "insurance": 0,
    "containerNo": "",
    "marksAndRemarks": ""
  },
  "items": [
    {
      "hsCode": "",
      "name": "中文品名",
      "enName": "英文品名",
      "specModel": "规范申报要素|分隔",
      "qty": 0,
      "unit": "台|个|件|千克|套",
      "legalQty1": 0,
      "legalUnit1": "千克",
      "unitPrice": 0,
      "totalPrice": 0,
      "currency": "USD",
      "netWeight": 0,
      "originCountry": "",
      "destinationCountry": "",
      "aiConfidence": 0.9
    }
  ],
  "docSnapshot": {
    "blNo": "",
    "packages": 0,
    "grossWeight": 0,
    "netWeight": 0,
    "totalAmount": 0,
    "currency": ""
  }
}`;

  const userText =
    parsed.kind === 'image' || (parsed.kind === 'pdf' && ai.provider === 'gemini')
      ? `单据文件名：${parsed.fileName}，标注单据类型：${docType}，业务方向：${direction === 'import' ? '进口' : '出口'}。请结合附件图像/PDF 内容提取全部报关要素。${parsed.extractedText ? `\n附带文本层参考：\n${parsed.extractedText.slice(0, 6000)}` : ''}`
      : `单据文件名：${parsed.fileName}，标注单据类型：${docType}，业务方向：${direction === 'import' ? '进口' : '出口'}。\n\n单据文本内容如下：\n${parsed.extractedText}`;

  const inlineFile =
    parsed.base64Data &&
    (parsed.kind === 'image' || (parsed.kind === 'pdf' && ai.provider === 'gemini'))
      ? { mimeType: parsed.mimeType, base64Data: parsed.base64Data }
      : undefined;

  const rawText = await callConfiguredLlm(ai, { systemPrompt, userText, inlineFile });
  const parsedJson = extractJsonBlock<{
    summary?: string;
    header?: Partial<Declaration>;
    items?: Partial<DeclarationItem>[];
    docSnapshot?: CrossCheckData['invoice'];
  }>(rawText);

  const ccKey =
    docType === 'packing_list'
      ? 'packingList'
      : docType === 'bill_of_lading'
        ? 'billOfLading'
        : 'invoice';

  return {
    mode: 'live_ai',
    headerPatch: parsedJson.header || {},
    items: parsedJson.items || [],
    crossCheck: parsedJson.docSnapshot ? { [ccKey]: parsedJson.docSnapshot } : undefined,
    rawSummary: parsedJson.summary || `已完成「${parsed.fileName}」智能解析`,
  };
}

export async function suggestHsWithAi(
  ai: AiSettings,
  query: string,
  direction: DeclarationDirection
): Promise<{ mode: 'live_ai' | 'demo_fallback'; notice?: string; suggestions: AiHsSuggestion[] }> {
  if (!ai.apiKey?.trim()) {
    return {
      mode: 'demo_fallback',
      notice:
        '未配置在线 AI API Key，目前仅展示本地归类库检索结果。前往「系统设置」填写 API Key 后可启用全品目 AI 智能归类推理。',
      suggestions: [],
    };
  }

  const systemPrompt = `你是一名精通《中华人民共和国进出口税则》与海关商品归类总规则的资深归类师。
根据用户输入的商品描述（中文/英文品名、材质、用途、功率、工作原理等），给出最可能的 3 个 10 位中国海关 HS 编码候选建议，并严格返回合法 JSON：
{
  "suggestions": [
    {
      "hsCode": "10位纯数字编码",
      "name": "规范中文品名",
      "reason": "简明归类依据（提及品目/功能/材质区分点）",
      "mfnDutyRate": 8,
      "vatRate": 13,
      "regulatoryConditions": "如 A 或 O 或空字符串",
      "quarantineCategories": "如 M 或 N 或空字符串",
      "legalUnit1": "台",
      "declarationElements": ["品牌类型", "出口享惠情况", "用途", "材质", "品牌(中文或外文名称)", "型号"],
      "riskWarning": "重点归类争议点或查验/证件提醒"
    }
  ]
}`;

  const rawText = await callConfiguredLlm(ai, {
    systemPrompt,
    userText: `业务方向：${direction === 'import' ? '进口' : '出口'}\n待归类商品信息：${query}`,
  });

  const parsed = extractJsonBlock<{ suggestions?: AiHsSuggestion[] }>(rawText);
  return {
    mode: 'live_ai',
    suggestions: (parsed.suggestions || []).slice(0, 4),
  };
}

export async function deepAuditWithAi(
  ai: AiSettings,
  declaration: Declaration
): Promise<{ mode: 'live_ai' | 'demo_fallback'; notice?: string; issues: AuditIssue[] }> {
  if (!ai.apiKey?.trim()) {
    return {
      mode: 'demo_fallback',
      notice: '未配置在线 AI API Key，已完成 22 条本地硬规则审单；配置 API Key 后可开启 AI 深度语义复核（查品名与税号冲突、隐性归类与审价风险）。',
      issues: [],
    };
  }

  const systemPrompt = `你是一名严苛的中国海关一线高级审单专家。硬规则（毛净重、加总计算等）已由程序自动检查，请你重点从【语义逻辑、商品归类合理性、规范申报清晰度、价格合理性、敏感监管/查验隐患】角度复核整票报关单。
严格返回合法 JSON（如果没有额外隐患返回空数组）：
{
  "issues": [
    {
      "severity": "error|warning|info",
      "category": "规范申报|查验风险|成交运保|金额核对",
      "title": "简短标题（15字以内）",
      "message": "具体问题说明",
      "suggestion": "明确可执行的修改或单证准备建议",
      "itemNo": 1
    }
  ]
}`;

  const slimDec = {
    direction: declaration.direction,
    tradeMode: declaration.tradeMode,
    incoterm: declaration.incoterm,
    currency: declaration.currency,
    packages: declaration.packages,
    packageType: declaration.packageType,
    grossWeight: declaration.grossWeight,
    netWeight: declaration.netWeight,
    freight: declaration.freight,
    insurance: declaration.insurance,
    marksAndRemarks: declaration.marksAndRemarks,
    items: declaration.items.map((it) => ({
      itemNo: it.itemNo,
      hsCode: it.hsCode,
      name: it.name,
      enName: it.enName,
      specModel: it.specModel,
      qty: it.qty,
      unit: it.unit,
      unitPrice: it.unitPrice,
      totalPrice: it.totalPrice,
      originCountry: it.originCountry,
      regulatoryConditions: it.regulatoryConditions,
    })),
  };

  const rawText = await callConfiguredLlm(ai, {
    systemPrompt,
    userText: `请复核以下报关单数据：\n${JSON.stringify(slimDec, null, 2)}`,
  });

  const parsed = extractJsonBlock<{
    issues?: Array<{
      severity?: 'error' | 'warning' | 'info';
      category?: AuditIssue['category'];
      title?: string;
      message?: string;
      suggestion?: string;
      itemNo?: number;
    }>;
  }>(rawText);

  const issues: AuditIssue[] = (parsed.issues || []).map((item, idx) => ({
    id: `ai-audit-${idx + 1}`,
    code: `AI_SEMANTIC_${idx + 1}`,
    severity: item.severity || 'warning',
    category: item.category || '查验风险',
    title: `[AI复核] ${item.title || '语义合规提醒'}`,
    message: item.message || '',
    suggestion: item.suggestion || '请人工复核确认。',
    itemNo: item.itemNo,
    fieldPath: item.itemNo ? `item.${Math.max(0, item.itemNo - 1)}.specModel` : undefined,
    source: 'ai',
  }));

  return { mode: 'live_ai', issues };
}

// ==========================================
// 新手实训：AI 报关老师傅答疑与交卷复盘点评
// ==========================================

const LOCAL_MENTOR_FAQ: Array<{ keywords: RegExp; answer: string }> = [
  {
    keywords: /(fob|cif|cfr|exw|保费|运费|成交方式|0\.3)/i,
    answer:
      '【老报关口诀 — 成交方式与运保费】\n1. 进口 FOB / EXW：货价不含国际运保费，报关单必须补填「运费」和「保费」。如果客户没买保险，保费标记选「率%」填 0.3（海关按 (货价+运费)×0.3% 计征）。\n2. 进口 CFR：货价已含运费但不含保费，所以运费留 0，只需补填保费。\n3. 进口 CIF：货价已含运费和保费，表头运保费通常留 0，千万别重复填导致多交税！\n4. 出口 CIF：建议如实填写运保费，方便海关扣减核算离岸价（FOB）与退税基数。',
  },
  {
    keywords: /(规范申报|要素|竖线|255|字节|品牌类型|享惠)/i,
    answer:
      '【老报关口诀 — 规范申报要素避坑】\n1. 各要素之间必须用半角竖线「|」隔开，顺序严格照《规范申报目录》来（点击商品行右上角「要素结构化拼装」最稳）。\n2. 进口单的「出口享惠情况」统一选「3:不适用于进口报关单」；品牌类型一定要按实际商标归属选，有知名品牌千万别填“0:无品牌”。\n3. 不能出现连续空竖线「||」，不适用项填“无”；总长度必须控制在 255 字节以内，超了会被单一窗口直接截断退单。',
  },
  {
    keywords: /(木箱|木托|ippc|熏蒸|胶合板)/i,
    answer:
      '【老报关口诀 — 木质包装避坑】\n1. 只要是天然实木箱/实木托盘，进出境必须加施有效的 IPPC 熏蒸/热处理标识，并在报关单备注栏注明「已加施IPPC标识」。\n2. 如果是免熏蒸胶合板/再生木箱，包装种类请直接选「胶合板/再生木箱」，千万别误选成「天然木箱」给自己招查验！',
  },
  {
    keywords: /(锂电池|电池|危包|un38|危险品)/i,
    answer:
      '【老报关口诀 — 锂电池/带电货物出口】\n锂离子电池（8507600090）属于 9 类危险货物，出口必须提前确认：\n1. UN38.3 测试报告与 MSDS；\n2. 危包证（出境危险货物运输包装使用鉴定结果单，检验检疫类别 N）；\n3. 报关单备注栏写明危包证号和 UN38.3 情况，严禁夹带或瞒报！',
  },
  {
    keywords: /(红酒|葡萄酒|消费税|法检|法定|升)/i,
    answer:
      '【老报关口诀 — 进口红酒与消费税】\n1. 红酒（2204210000）既有 14% 关税，又有 10% 从价消费税，还有 13% 增值税。消费税组成计税价格 = (完税价 + 关税) ÷ (1 - 10%)。\n2. 成交单位常按“瓶”，但法定第一单位是“升”！记得换算：2000 瓶 × 0.75L = 1500 升。\n3. 监管条件为 A（入境食品法检），须核对境外生产企业在华注册编号、原产地证与卫生证。',
  },
  {
    keywords: /(毛重|净重|件数|提单|三单|退单)/i,
    answer:
      '【老报关口诀 — 单单一致防退单】\n发单一窗口前必核「四件套」：\n1. 提运单号一字不差（错一位舱单就比对失败）；\n2. 提单件数 = 箱单件数 = 报关单件数；\n3. 提单毛重 = 箱单毛重 = 报关单毛重，且永远满足「毛重 ≥ 净重」；\n4. 各商品行「单价 × 数量 = 总价」，所有行总价之和 = 商业发票总额，所有行净重之和 = 表头净重。',
  },
];

export async function askCustomsMentor(
  ai: AiSettings,
  question: string,
  context?: { lessonTitle?: string; briefing?: string; currentSummary?: string }
): Promise<{ mode: 'live_ai' | 'local_mentor'; answer: string }> {
  if (!ai.apiKey?.trim()) {
    const matched = LOCAL_MENTOR_FAQ.find((item) => item.keywords.test(question));
    if (matched) {
      return {
        mode: 'local_mentor',
        answer: `${matched.answer}\n\n（当前为离线老师傅常识库回答；在「AI 设置」填入 API Key 后可解锁结合当前单据的无限深度问答）`,
      };
    }
    return {
      mode: 'local_mentor',
      answer:
        '【离线老师傅小贴士】\n你可以直接问我高频报关实战问题，例如：\n• 「FOB 和 CIF 进口运费保费怎么填？」\n• 「规范申报要素怎么拼才不退单？」\n• 「天然木箱 IPPC 需要注意什么？」\n• 「锂电池出口要准备哪些证件？」\n• 「红酒消费税和法定数量怎么算？」\n• 「三单核对主要看哪几个数？」\n\n如果希望我直接结合你当前正在填的表单逐行答疑，去顶部「AI 设置」填入 Gemini / DeepSeek / 豆包 API Key 即可开启完全体！',
    };
  }

  const systemPrompt = `你是一名有 15 年一线经验、非常耐心且擅长带新人的中国资深报关老师傅。
请用通俗易懂的大白话回答报关新手的问题，给出具体可落地的填报做法，并简短说明如果填错在海关现场会有什么后果（退单/删改单/布控查验/补税）。回答控制在 250 字以内，条理清晰。`;

  const userText = `${context?.lessonTitle ? `当前练习关卡：${context.lessonTitle}\n` : ''}${context?.briefing ? `关卡任务：${context.briefing}\n` : ''}${context?.currentSummary ? `学员当前表单摘要：${context.currentSummary}\n` : ''}\n新手提问：${question}`;

  const rawText = await callConfiguredLlm(ai, { systemPrompt, userText });
  return { mode: 'live_ai', answer: rawText.trim() };
}

export async function reviewSubmissionWithAi(
  ai: AiSettings,
  lessonTitle: string,
  score: number,
  failedTitles: string[],
  auditErrorTitles: string[]
): Promise<{ mode: 'live_ai' | 'local_mentor'; comment: string }> {
  if (!ai.apiKey?.trim()) {
    if (failedTitles.length === 0 && auditErrorTitles.length === 0) {
      return {
        mode: 'local_mentor',
        comment: `【老师傅评语】漂亮！「${lessonTitle}」拿了 ${score} 分，整单干干净净没有阻断红灯。记住这种“先核提单件毛重、再对发票金额、最后扫规范申报和备注”的节奏，去下一关继续练手感吧！`,
      };
    }
    const items = [...failedTitles, ...auditErrorTitles].slice(0, 4).join('；');
    return {
      mode: 'local_mentor',
      comment: `【老师傅复盘】这次「${lessonTitle}」得了 ${score} 分，主要卡在：${items}。别急，新手刚开始最容易漏掉这些细节——点一下红叉项直接跳到对应格子改完再交一次，改一遍就能把坑记牢！这些错题我也已经自动帮你收进「个人错题本」了。`,
    };
  }

  const systemPrompt = `你是温和务实的中国资深报关老师傅。根据新手本次实训交卷成绩和出错点，用 120~180 字大白话写一段“老带新”复盘评语：先肯定做得好的地方，再点出最致命的 1~2 个现场风险，最后给一句鼓励和下一步行动建议。不要输出 JSON，直接输出中文段落。`;
  const userText = `关卡：${lessonTitle}\n得分：${score} 分\n未通过考点：${failedTitles.join('；') || '无'}\n未消除红灯规则：${auditErrorTitles.join('；') || '无'}`;
  const rawText = await callConfiguredLlm(ai, { systemPrompt, userText });
  return { mode: 'live_ai', comment: rawText.trim() };
}

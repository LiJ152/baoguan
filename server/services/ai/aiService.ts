import {
  AiSettings,
  AuditIssue,
  CrossCheckData,
  Declaration,
  DeclarationDirection,
  DeclarationItem,
  Incoterm,
  normalizePackageType,
} from '../../../shared/types/index.js';
import { TrainingLesson } from '../../../shared/types/training.js';
import { runDeclarationAudit } from '../../../shared/rules/auditEngine.js';
import { ParsedFileContent } from '../parser/fileParser.js';
import { lookupTariffByHsCode, searchTariffCatalog } from '../../db/tariffCatalog.js';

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
  ocrUsed?: boolean;
  missingToConfirm?: string[];
}

export interface BundleDocInput {
  fileName: string;
  docType: 'invoice' | 'packing_list' | 'bill_of_lading' | 'contract' | 'other';
  parsed: ParsedFileContent;
}

export function hasConfiguredVisionModel(ai: AiSettings): boolean {
  if (!ai.apiKey?.trim() && !ai.visionApiKey?.trim()) return false;
  if (ai.provider === 'gemini' && ai.apiKey?.trim()) return true;
  if (ai.visionModel?.trim() && (ai.visionApiKey?.trim() || ai.apiKey?.trim())) return true;
  const lower = (ai.model || '').toLowerCase();
  const urlLower = (ai.baseUrl || '').toLowerCase();
  if (urlLower.includes('api.deepseek.com') || /deepseek-chat|deepseek-reasoner|deepseek-r1|deepseek-v3/i.test(lower)) {
    return false;
  }
  return /(vl|vision|gpt-4o|gpt-4\.1|claude-3|claude-4|gemini|glm-4v|doubao.*vision)/i.test(lower);
}

function postProcessExtractedHeader(
  rawHeader: Partial<Declaration> | undefined,
  items: Partial<DeclarationItem>[],
  direction: DeclarationDirection,
  rawText: string
): Partial<Declaration> {
  const headerPatch: Partial<Declaration> = { ...(rawHeader || {}) };
  if (headerPatch.packageType) {
    headerPatch.packageType = normalizePackageType(headerPatch.packageType);
  }
  // 出口方向双保险纠偏：防止模型把「运抵国」错填成中国，或把「指运港」错填成中国装运港
  if (direction === 'export') {
    const podMatch = rawText.match(
      /(?:Port\s+of\s+(?:Discharge|Destination)|Destination\s+Port|POD|目的港|指运港)[\s:：]+([^\r\n]+)/i
    );
    const extractedPod = podMatch?.[1]?.trim() || '';
    const isChinaCountry = (val?: string) => /^(中国|中国大陆|china|prc)$/i.test((val || '').trim());
    const looksLikeChinaPort = (val?: string) =>
      /\bCHINA\b|中国|SHENZHEN|SHANGHAI|NINGBO|QINGDAO|TIANJIN|XIAMEN|GUANGZHOU|YANTIAN|SHEKOU|深圳|上海|宁波|青岛|天津|厦门|广州|盐田/i.test(
        val || ''
      );

    if (
      extractedPod &&
      (!headerPatch.portOfLoadingOrDest?.trim() || looksLikeChinaPort(headerPatch.portOfLoadingOrDest))
    ) {
      headerPatch.portOfLoadingOrDest = extractedPod;
    }

    const firstItemDest = items[0]?.destinationCountry?.trim() || '';
    if (isChinaCountry(headerPatch.originOrDestCountry) || !headerPatch.originOrDestCountry?.trim()) {
      if (headerPatch.tradeCountry && !isChinaCountry(headerPatch.tradeCountry)) {
        headerPatch.originOrDestCountry = headerPatch.tradeCountry;
      } else if (firstItemDest && !isChinaCountry(firstItemDest)) {
        headerPatch.originOrDestCountry = firstItemDest;
      } else if (extractedPod) {
        const countryMap: Array<[RegExp, string]> = [
          [/SWEDEN/i, '瑞典'],
          [/GERMANY/i, '德国'],
          [/USA|UNITED STATES|LOS ANGELES|NEW YORK|LONG BEACH/i, '美国'],
          [/JAPAN|TOKYO|OSAKA|YOKOHAMA/i, '日本'],
          [/UK|UNITED KINGDOM|LONDON|FELIXSTOWE/i, '英国'],
          [/FRANCE|LE HAVRE|MARSEILLE/i, '法国'],
          [/NETHERLANDS|ROTTERDAM/i, '荷兰'],
          [/ITALY|GENOA/i, '意大利'],
          [/AUSTRALIA|SYDNEY|MELBOURNE/i, '澳大利亚'],
          [/SINGAPORE/i, '新加坡'],
          [/KOREA|BUSAN|INCHEON/i, '韩国'],
          [/VIETNAM|HO CHI MINH|HAIPHONG/i, '越南'],
          [/THAILAND|BANGKOK|LAEM CHABANG/i, '泰国'],
          [/MALAYSIA|PORT KLANG/i, '马来西亚'],
          [/MEXICO/i, '墨西哥'],
          [/CANADA|VANCOUVER/i, '加拿大'],
        ];
        const hit = countryMap.find(([re]) =>
          re.test(`${extractedPod} ${headerPatch.overseasConsignor || ''}`)
        );
        headerPatch.originOrDestCountry = hit ? hit[1] : '';
      } else {
        headerPatch.originOrDestCountry = '';
      }
    }
    if (
      isChinaCountry(headerPatch.tradeCountry) &&
      headerPatch.originOrDestCountry &&
      !isChinaCountry(headerPatch.originOrDestCountry)
    ) {
      headerPatch.tradeCountry = headerPatch.originOrDestCountry;
    }
  }
  // 双保险：若原单据文本中出现 18 位统一社会信用代码但模型漏提，自动正则补齐
  if (!headerPatch.domesticCreditCode?.trim() && rawText) {
    const creditMatch = rawText.match(/\b(9[123]\d{6}[0-9A-HJ-NPQRTUWXY]{10})\b/i);
    if (creditMatch) {
      headerPatch.domesticCreditCode = creditMatch[1].toUpperCase();
    }
  }
  // 陆运/铁路关键词识别纠偏：避免陆路口岸单据被 AI 惯性标成水路运输
  if (rawText) {
    const landHintRe =
      /公路运输|公路口岸|陆运|中港车|跨境卡车|跨境货车|六联单|载货清单|\bCMR\b|\bTIR\b|BY\s*(?:TRUCK|ROAD)|TRUCKING|ROAD\s*FREIGHT|皇岗|文锦渡|莲塘|深圳湾|友谊关|凭祥|东兴|霍尔果斯|阿拉山口|巴克图|喀什|吐尔尕特|伊尔克什坦|满洲里|二连浩特|磨憨|瑞丽|粤Z|桂[A-Z]\d|新[A-Z]\d/i;
    const railHintRe = /铁路运输|中欧班列|国际铁路联运|\bSMGS\b|BY\s*RAIL|RAILWAY/i;
    const seaHintRe = /BILL\s+OF\s+LADING|OCEAN\s+FREIGHT|VESSEL\s*\/?\s*VOY|CONTAINER\s+NO|海运提单|船名航次|集装箱号/i;
    const airHintRe = /AIR\s*WAYBILL|\bMAWB\b|\bHAWB\b|航空运单|航班号/i;

    if (landHintRe.test(rawText) && (!headerPatch.transportMode || headerPatch.transportMode === '水路运输')) {
      headerPatch.transportMode = '公路运输';
    } else if (
      railHintRe.test(rawText) &&
      !seaHintRe.test(rawText) &&
      !airHintRe.test(rawText) &&
      (!headerPatch.transportMode || headerPatch.transportMode === '水路运输')
    ) {
      headerPatch.transportMode = '铁路运输';
    }
  }
  return headerPatch;
}

/**
 * 2026 全量税则库兜底自动归类与退税率补全引擎：
 * - 已有 8/10 位 HS 编码：反查官方税则补齐 10 位参考码、法定第一单位、税率及出口退税率；
 * - 未返回 HS 编码或不足 8 位：按中文/英文品名及核心关键词智能检索 8,972 条全量税则库，自动回填参考编码与出口退税率。
 */
export function enrichExtractedItemsWithCatalog(
  items: Partial<DeclarationItem>[]
): Partial<DeclarationItem>[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  return items.map((raw) => {
    const item: Partial<DeclarationItem> = { ...raw };
    const digits = String(item.hsCode || '').replace(/\D/g, '');

    if (digits.length >= 8) {
      const hit = lookupTariffByHsCode(digits);
      if (hit) {
        if (digits.length === 8) item.hsCode = hit.baseHsCode10;
        if (!item.legalUnit1) item.legalUnit1 = hit.legalUnit1;
        if (item.mfnDutyRate === undefined || item.mfnDutyRate === 0) item.mfnDutyRate = hit.mfnDutyRate;
        if (item.vatRate === undefined || item.vatRate === 0) item.vatRate = hit.vatRate;
        if (item.consumptionTaxRate === undefined && hit.consumptionTaxRate > 0) {
          item.consumptionTaxRate = hit.consumptionTaxRate;
        }
        if (item.exportRebateRate === undefined && hit.exportRebateRate !== null) {
          item.exportRebateRate = hit.exportRebateRate;
        }
      }
      return item;
    }

    // 未命中 8 位编码时，构建由精到粗的候选品名检索词
    const cnName = String(item.name || '').trim();
    const enName = String(item.enName || '').trim();
    const candidates: string[] = [];
    if (cnName) {
      candidates.push(cnName);
      // 去掉括号与规格型号后缀
      const stripped = cnName
        .replace(/（[^）]*）|\([^)]*\)|【[^】]*】|\[[^\]]*\]/g, ' ')
        .replace(/[A-Za-z0-9\-_/.]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (stripped && stripped !== cnName) candidates.push(stripped);
      // 拆分后段核心名词（中文品名常把核心物名放在最后 2~4 字，例如「不锈钢精密法兰盘」→「法兰盘」「法兰」）
      const tokens = stripped.split(/[\s、,，/]+/).filter((t) => t.length >= 2);
      for (const tk of tokens) {
        if (!candidates.includes(tk)) candidates.push(tk);
        if (tk.length >= 4) {
          const tail3 = tk.slice(-3);
          const tail2 = tk.slice(-2);
          if (!candidates.includes(tail3)) candidates.push(tail3);
          if (!candidates.includes(tail2)) candidates.push(tail2);
        }
      }
    }
    if (enName) {
      candidates.push(enName);
    }

    for (const q of candidates) {
      if (!q || q.length < 2) continue;
      const res = searchTariffCatalog({ q, pageSize: 1 });
      const top = res.items[0];
      if (top) {
        item.hsCode = top.baseHsCode10;
        item.legalUnit1 = item.legalUnit1 || top.legalUnit1;
        item.mfnDutyRate = top.mfnDutyRate;
        item.vatRate = top.vatRate;
        if (top.consumptionTaxRate > 0) item.consumptionTaxRate = top.consumptionTaxRate;
        if (top.exportRebateRate !== null) item.exportRebateRate = top.exportRebateRate;
        item.aiConfidence = Math.min(Number(item.aiConfidence || 0.72), 0.75);
        break;
      }
    }
    return item;
  });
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

  // 真实在线 AI 解析：优先检查是否已由免费本地 OCR 提取出文字；若未提取且需要看图，再检查视觉模型
  const needsVision =
    (parsed.kind === 'image' || (parsed.kind === 'pdf' && Boolean(parsed.isScannedPdf))) &&
    !(parsed.ocrUsed && parsed.extractedText.trim().length >= 10);
  let activeAi: AiSettings = ai;
  if (needsVision) {
    const hasDedicatedVision = Boolean(
      ai.visionModel?.trim() && (ai.visionApiKey?.trim() || ai.apiKey?.trim())
    );
    if (hasDedicatedVision) {
      activeAi = {
        ...ai,
        provider: ai.visionProvider || ai.provider,
        baseUrl: ai.visionBaseUrl?.trim() || ai.baseUrl,
        apiKey: ai.visionApiKey?.trim() || ai.apiKey,
        model: ai.visionModel!.trim(),
      };
    }

    const activeModelLower = (activeAi.model || '').toLowerCase();
    const isLikelyTextOnly =
      activeAi.provider !== 'gemini' &&
      (/deepseek-chat|deepseek-reasoner|deepseek-r1|deepseek-v3|qwen-plus|qwen-turbo|qwen-max(?!.*vl)/i.test(
        activeModelLower
      ) ||
        (activeAi.baseUrl || '').toLowerCase().includes('api.deepseek.com'));

    if (parsed.kind === 'pdf' && parsed.isScannedPdf && activeAi.provider !== 'gemini') {
      throw new Error(
        `这份 PDF 是纯图片扫描件（${parsed.ocrError ? `本地 OCR 识别失败：${parsed.ocrError}` : '未能提取出足够文字'}）。你可以：① 换一份更清晰的扫描件或截图重试；② 改用左侧「粘文字」粘贴单据文本；③ 或由管理员在设置中补充视觉大模型。`
      );
    }
    if (parsed.kind === 'image' && isLikelyTextOnly) {
      throw new Error(
        `图片未能通过本地 OCR 提取出清晰文字（${parsed.ocrError || '图片模糊或无文字'}），且当前主模型（${activeAi.model || 'DeepSeek'}）为纯文本大模型。建议换清晰原图重试，或使用左侧「粘贴文字」模式。`
      );
    }
  }

  const isExport = direction === 'export';
  const directionRules = isExport
    ? `【出口报关单字段方向铁律（务必严格区分，严禁填反）】：
- domesticConsignee：境内发货人（即中国出口卖方 Shipper/Seller）；
- overseasConsignor：境外收货人（即国外买方 Consignee/Buyer）；
- tradeCountry：贸易国（境外买方所在国家，如瑞典/美国/德国，绝不能填中国）；
- originOrDestCountry：运抵国（地区）（货物最终运抵的境外目的国，如瑞典/美国/德国，绝不能填中国）；
- portOfLoadingOrDest：指运港（即单据中的 Port of Discharge / Port of Destination 境外目的港，如 GOTHENBURG, SWEDEN，绝不能填中国装运港）；
- items[].originCountry：原产国（中国）；items[].destinationCountry：最终目的国（境外运抵国，如瑞典）；
- items[].specModel：前两项必须尽量遵循海关规范格式「品牌类型|出口享惠情况|其余要素」（例如：1:境内自主品牌|0:出口货物在最终目的国(地区)不享受优惠关税|用途|型号|参数）。`
    : `【进口报关单字段方向铁律（务必严格区分）】：
- domesticConsignee：境内收货人（即中国进口买方 Consignee/Buyer）；
- overseasConsignor：境外发货人（即国外卖方 Shipper/Seller）；
- tradeCountry：贸易国（境外卖方所在国家，如德国/日本/美国）；
- originOrDestCountry：启运国（货物境外发运起运国家，如德国/日本/美国）；
- portOfLoadingOrDest：经停港/装货港（即单据中的 Port of Loading 境外装运港，如 HAMBURG, GERMANY）；
- items[].originCountry：原产国（境外生产国，如德国）；items[].destinationCountry：境内目的地/中国；
- items[].specModel：前两项必须尽量遵循海关规范格式「品牌类型|3:不适用于进口报关单|其余要素」（例如：4:境外品牌(其他)|3:不适用于进口报关单|用途|型号|参数）。`;

  const systemPrompt = `你是一名拥有 15 年经验的中国资深报关员与单证审核专家。
请从用户上传的外贸单据（商业发票 / 装箱单 / 提运单 / 合同）中，精准提取用于填报《中华人民共和国海关${isExport ? '出口' : '进口'}货物报关单》的结构化数据。
要求：
1. 严格仅返回一个合法 JSON 对象，禁止输出任何多余解释文字。
2. 看不清或单据中未出现的字段请留空字符串 "" 或省略，严禁编造提单号、重量或金额。
3. 币制统一转为 3 位标准代码（如 USD、EUR、JPY、CNY、HKD）。
4. 成交方式统一转为 CIF / FOB / CFR / EXW / DDP / DAP / FCA。
5. 【重要】请务必根据每项商品的中文/英文品名、用途、材质尽力推断最匹配的 10 位中国海关 HS 编码（绝不要轻易留空），并按「|」分隔拼装初步规范申报要素；对每个商品项给出 0~1 的 aiConfidence 置信度。
6. 若单据出现车牌号、六联单、载货清单、CMR、TIR、陆运、公路或皇岗/莲塘/友谊关/霍尔果斯/满洲里/磨憨等陆路口岸字样，transportMode 必须填 "公路运输"；出现中欧班列/铁路运单填 "铁路运输"；无法判断运输方式时留空 ""（不要瞎猜海运）。
${directionRules}

返回 JSON 结构：
{
  "summary": "一句话总结单据类型与提取情况",
  "header": {
    "domesticConsignee": "${isExport ? '境内发货人(中国卖方)' : '境内收货人(中国买方)'}",
    "domesticCreditCode": "18位统一社会信用代码(如单据中出现)",
    "overseasConsignor": "${isExport ? '境外收货人(国外买方)' : '境外发货人(国外卖方)'}",
    "blNo": "",
    "contractNo": "",
    "vesselName": "",
    "transportMode": "水路运输|航空运输|公路运输|铁路运输",
    "tradeCountry": "境外贸易国中文名",
    "originOrDestCountry": "${isExport ? '境外运抵国中文名(绝非中国)' : '境外启运国中文名'}",
    "portOfLoadingOrDest": "${isExport ? '境外指运港(Port of Discharge)' : '境外装货港(Port of Loading)'}",
    "incoterm": "CIF|FOB|CFR|EXW|DDP|DAP|FCA",
    "currency": "USD",
    "packages": 0,
    "packageType": "纸制或纤维板制盒/箱|天然木箱|胶合板/再生木箱|天然木托盘|塑料袋/编织袋|桶装|散装|裸装|其他包装",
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

  const useInlineVision =
    Boolean(parsed.base64Data) &&
    !parsed.ocrUsed &&
    (parsed.kind === 'image' || (parsed.kind === 'pdf' && activeAi.provider === 'gemini'));

  const userText = useInlineVision
    ? `单据文件名：${parsed.fileName}，标注单据类型：${docType}，业务方向：${direction === 'import' ? '进口' : '出口'}。请结合附件图像/PDF 内容提取全部报关要素。${parsed.extractedText ? `\n附带文本层参考：\n${parsed.extractedText.slice(0, 6000)}` : ''}`
    : `单据文件名：${parsed.fileName}，标注单据类型：${docType}，业务方向：${direction === 'import' ? '进口' : '出口'}${parsed.ocrUsed ? `（已通过本地 OCR 识图提取，共 ${parsed.ocrPages || 1} 页，竖线「|」表示同行的左右列分隔）` : ''}。\n\n单据文本内容如下：\n${parsed.extractedText}`;

  const inlineFile = useInlineVision
    ? { mimeType: parsed.mimeType, base64Data: parsed.base64Data! }
    : undefined;

  const rawText = await callConfiguredLlm(activeAi, { systemPrompt, userText, inlineFile });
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

  const items = enrichExtractedItemsWithCatalog(parsedJson.items || []);
  const headerPatch = postProcessExtractedHeader(
    parsedJson.header,
    items,
    direction,
    parsed.extractedText || ''
  );

  const ocrTag = parsed.ocrUsed ? '（免费本地 OCR 识图 + DeepSeek 提取）' : '';
  return {
    mode: 'live_ai',
    headerPatch,
    items,
    crossCheck: parsedJson.docSnapshot ? { [ccKey]: parsedJson.docSnapshot } : undefined,
    rawSummary: `${parsedJson.summary || `已完成「${parsed.fileName}」智能解析`}${ocrTag}`,
    ocrUsed: Boolean(parsed.ocrUsed),
  };
}

/**
 * 三单合一（商业发票 + 装箱单 + 提运单 + 合同）一次性打包合并识单：
 * 1 次 AI 调用同时综合多份单据，避免单文件逐个回填时互相覆盖字段，并自动产出三单交叉核对快照。
 */
export async function extractBundleWithAi(
  ai: AiSettings,
  docs: BundleDocInput[],
  direction: DeclarationDirection
): Promise<AiExtractionResult> {
  if (docs.length === 0) {
    throw new Error('请至少上传 1 份单据文件');
  }
  if (docs.length === 1) {
    return extractDocumentWithAi(ai, docs[0].parsed, direction, docs[0].docType);
  }

  const combinedText = docs
    .map((d, i) => {
      const roleLabel =
        d.docType === 'invoice'
          ? '商业发票 (Invoice)'
          : d.docType === 'packing_list'
            ? '装箱单 (Packing List)'
            : d.docType === 'bill_of_lading'
              ? '提运单 (B/L / AWB)'
              : d.docType === 'contract'
                ? '外贸合同 (Contract)'
                : '随附单据';
      const ocrMark = d.parsed.ocrUsed ? ` [本地OCR识图 ${d.parsed.ocrPages || 1}页]` : '';
      return `====== 单据 ${i + 1}：${roleLabel} | 文件名：${d.fileName}${ocrMark} ======\n${(d.parsed.extractedText || '').slice(0, 9000)}`;
    })
    .join('\n\n');

  const anyOcrUsed = docs.some((d) => d.parsed.ocrUsed);

  if (!ai.apiKey?.trim()) {
    return extractDocumentWithAi(
      ai,
      {
        fileName: docs.map((d) => d.fileName).join(' + '),
        mimeType: 'text/plain',
        kind: 'text',
        extractedText: combinedText.slice(0, 24000),
        ocrUsed: anyOcrUsed,
      },
      direction,
      'invoice'
    );
  }

  const isExport = direction === 'export';
  const directionRules = isExport
    ? `【出口报关单方向铁律】：
- domesticConsignee = 境内发货人（中国卖方 Shipper）；overseasConsignor = 境外收货人（国外买方 Consignee）；
- tradeCountry / originOrDestCountry = 境外运抵国中文名（绝非中国）；
- portOfLoadingOrDest = 境外指运港（Port of Discharge，绝非中国装运港）；
- items[].originCountry = 中国；items[].destinationCountry = 境外运抵国。`
    : `【进口报关单方向铁律】：
- domesticConsignee = 境内收货人（中国买方 Consignee）；overseasConsignor = 境外发货人（国外卖方 Shipper）；
- tradeCountry / originOrDestCountry = 境外启运国/贸易国中文名；
- portOfLoadingOrDest = 境外装货港（Port of Loading）；
- items[].originCountry = 境外原产国；items[].destinationCountry = 中国。`;

  const systemPrompt = `你是一名拥有 15 年经验的中国资深报关员与审单主管。
用户一次性上传了一整套《中华人民共和国海关${isExport ? '出口' : '进口'}货物报关单》配套原始单据（可能同时包含商业发票、装箱单、提运单、合同）。
请执行【三单合一合并提取】与【三单交叉核对快照提取】，严格仅返回一个合法 JSON 对象：
1. 字段优先级与互补合并：
   - 金额、单价、总价、币制、成交方式、品名规格 → 以【商业发票】为准；
   - 件数、包装种类、总毛重、总净重、分项商品净重 → 以【装箱单】为准；
   - 提运单号、船名航次、集装箱号、装货港、目的港 → 以【提运单】为准；
   - 境内外企业名称、18位统一社会信用代码、合同号 → 综合全部单据补齐最完整版本。
2. 严禁编造任何单据中未出现的数据；看不清或单据缺失的栏位留空 "" 或 0，并把需要人工补充确认的关键栏位名称列入 "missingToConfirm" 数组。
3. 请分别提取每类单据各自写明的数字填入 "crossCheck"（invoice / packingList / billOfLading），如果发票与箱单/提单的件数、重量或金额打架，务必如实分别填入以便系统标红预警！
4. 【重要】请务必根据每项商品的中文/英文品名与用途尽力推断最匹配的 10 位中国海关 HS 编码（绝不要轻易留空）；items[].specModel 尽量按海关规范格式「品牌类型|出口享惠情况|其余要素」用半角「|」拼装。
5. 若单据出现车牌号、六联单、载货清单、CMR、TIR、陆运、公路或陆路口岸名（如皇岗/莲塘/友谊关/霍尔果斯/满洲里/磨憨等），transportMode 必须填 "公路运输"；无法判断运输方式时留空 ""（绝不要默认写水路运输）。
${directionRules}

返回 JSON 结构：
{
  "summary": "一句话总结本次合并识别了几份单据、关键结果与发现的差异",
  "missingToConfirm": ["原始单据未写明、需人工确认的栏位名列表"],
  "header": {
    "domesticConsignee": "",
    "domesticCreditCode": "",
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
    "packageType": "纸制或纤维板制盒/箱|天然木箱|胶合板/再生木箱|天然木托盘|塑料袋/编织袋|桶装|散装|裸装|其他包装",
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
      "specModel": "品牌类型|出口享惠情况|其余要素",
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
  "crossCheck": {
    "invoice": { "blNo": "", "packages": 0, "grossWeight": 0, "netWeight": 0, "totalAmount": 0, "currency": "" },
    "packingList": { "blNo": "", "packages": 0, "grossWeight": 0, "netWeight": 0, "totalAmount": 0, "currency": "" },
    "billOfLading": { "blNo": "", "packages": 0, "grossWeight": 0, "netWeight": 0, "totalAmount": 0, "currency": "" }
  }
}`;

  const rawText = await callConfiguredLlm(ai, {
    systemPrompt,
    userText: `共上传 ${docs.length} 份配套单据，业务方向：${isExport ? '出口' : '进口'}。请合并提取完整报关单数据与三单核对快照：\n\n${combinedText.slice(0, 26000)}`,
  });

  const parsedJson = extractJsonBlock<{
    summary?: string;
    missingToConfirm?: string[];
    header?: Partial<Declaration>;
    items?: Partial<DeclarationItem>[];
    crossCheck?: CrossCheckData;
  }>(rawText);

  const items = enrichExtractedItemsWithCatalog(parsedJson.items || []);
  const headerPatch = postProcessExtractedHeader(
    parsedJson.header,
    items,
    direction,
    combinedText
  );

  // 清洗 crossCheck 中全为空对象的快照
  const cleanCrossCheck: CrossCheckData = {};
  for (const key of ['invoice', 'packingList', 'billOfLading'] as const) {
    const snap = parsedJson.crossCheck?.[key];
    if (snap && (snap.blNo || snap.packages || snap.grossWeight || snap.netWeight || snap.totalAmount)) {
      cleanCrossCheck[key] = snap;
    }
  }

  const ocrTag = anyOcrUsed ? '（含本地 OCR 识图 + DeepSeek 三单合一提取）' : '（DeepSeek 三单合一提取）';
  return {
    mode: 'live_ai',
    headerPatch,
    items,
    crossCheck: Object.keys(cleanCrossCheck).length > 0 ? cleanCrossCheck : undefined,
    rawSummary: `${parsedJson.summary || `已完成 ${docs.length} 份配套单据合并解析`}${ocrTag}`,
    ocrUsed: anyOcrUsed,
    missingToConfirm: Array.isArray(parsedJson.missingToConfirm)
      ? parsedJson.missingToConfirm.map((s) => String(s).trim()).filter(Boolean)
      : undefined,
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

export function filterAndDedupAiIssues(
  rawIssues: Array<{
    severity?: 'error' | 'warning' | 'info';
    category?: AuditIssue['category'];
    title?: string;
    message?: string;
    suggestion?: string;
    itemNo?: number;
    fieldPath?: string;
  }>,
  ruleIssues: AuditIssue[],
  declaration: Declaration
): AuditIssue[] {
  const ruleCodes = new Set(ruleIssues.map((r) => r.code));
  const hasRuleCodePrefix = (prefix: string) =>
    Array.from(ruleCodes).some((c) => c.startsWith(prefix));

  const seenKeys = new Set<string>();
  const cleaned: AuditIssue[] = [];

  for (const item of rawIssues) {
    const title = (item.title || '语义合规提醒').replace(/^\[AI复核\]\s*/i, '').trim();
    const message = (item.message || '').trim();
    const suggestion = (item.suggestion || '请人工复核确认。').trim();
    const combined = `${title} ${message} ${suggestion}`;

    // 1. 严防大模型业务幻觉：进口单规格型号填「3:不适用于进口报关单」是海关单一窗口官方标准填法，绝非错误
    if (
      declaration.direction === 'import' &&
      /不适用于进口报关单|3:不适用/.test(combined) &&
      /(矛盾|冲突|删除|错误|不规范|不符合)/.test(combined)
    ) {
      continue;
    }

    // 2. 与本地硬规则严格去重：本地已经提示过的同主题问题不再重复轰炸
    if (
      (hasRuleCodePrefix('INCOTERM_IMP_') && /(保费|保险费|运费)/.test(combined) && /(FOB|CFR|EXW|FCA|CIF)/i.test(combined)) ||
      (hasRuleCodePrefix('HDR_WOOD_NO_IPPC') && /(木箱|木质包装|IPPC|熏蒸)/i.test(combined)) ||
      (hasRuleCodePrefix('CC_GW_') && /毛重/.test(combined) && /(不一致|箱单|提单|提运单)/.test(combined)) ||
      (hasRuleCodePrefix('CC_NW_') && /净重/.test(combined) && /(不一致|箱单|提单|提运单)/.test(combined)) ||
      (hasRuleCodePrefix('CC_PKG_') && /件数/.test(combined) && /(不一致|箱单|提单|提运单)/.test(combined)) ||
      (hasRuleCodePrefix('CC_INVOICE_AMOUNT') && /(总价|发票总额)/.test(combined) && /不一致/.test(combined)) ||
      (hasRuleCodePrefix('ITEM_AMT_MISMATCH_') && /(单价|数量|总价)/.test(combined) && /(不等|不一致|计算)/.test(combined)) ||
      (hasRuleCodePrefix('RISK_FAMOUS_BRAND') && /(知识产权|品牌授权|知名品牌)/.test(combined)) ||
      (hasRuleCodePrefix('RISK_MAGNETIC') && /(磁性|磁检)/.test(combined))
    ) {
      continue;
    }

    // 3. AI 内部同类/同标题去重
    const normKey = `${title.replace(/\s+/g, '')}|${item.itemNo || 0}`;
    const broadTitleKey = title.replace(/第\s*\d+\s*项|商品\s*\d+/g, '').replace(/\s+/g, '');
    if (seenKeys.has(normKey) || (broadTitleKey.length >= 6 && seenKeys.has(`T:${broadTitleKey}`))) {
      continue;
    }
    seenKeys.add(normKey);
    if (broadTitleKey.length >= 6) seenKeys.add(`T:${broadTitleKey}`);

    // 4. 智能推导精准定位 fieldPath（支持备注、保费、商品编码、规格型号）
    let resolvedFieldPath = item.fieldPath?.trim();
    if (!resolvedFieldPath) {
      if (/(备注|唛头|加急|放行)/.test(combined)) {
        resolvedFieldPath = 'header.marksAndRemarks';
      } else if (/(保费|保险费)/.test(combined)) {
        resolvedFieldPath = 'header.insurance';
      } else if (/运费/.test(combined)) {
        resolvedFieldPath = 'header.freight';
      } else if (item.itemNo && item.itemNo >= 1) {
        const idx = Math.min(declaration.items.length - 1, Math.max(0, item.itemNo - 1));
        resolvedFieldPath = /(税号|归类|HS|编码)/i.test(title)
          ? `item.${idx}.hsCode`
          : `item.${idx}.specModel`;
      }
    }

    cleaned.push({
      id: `ai-audit-${cleaned.length + 1}`,
      code: `AI_SEMANTIC_${cleaned.length + 1}`,
      severity: item.severity || 'warning',
      category: item.category || '查验风险',
      title,
      message,
      suggestion,
      itemNo: item.itemNo,
      fieldPath: resolvedFieldPath,
      source: 'ai',
    });
  }

  return cleaned;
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

  const ruleReport = runDeclarationAudit(declaration);
  const alreadyFoundSummary = ruleReport.issues.map((i) => `- [${i.category}] ${i.title}`).join('\n');

  const systemPrompt = `你是一名严苛的中国海关一线高级审单专家。本地硬规则引擎已经完成了基础校验，请你仅从【品名与 HS 归类语义冲突、具体商品缺失关键技术参数、价格异常偏离、表头备注非规范表述、隐性监管/查验隐患】角度做增量深度复核。

必须严格遵守以下 4 条审单铁律：
1. 【严禁重复】：下方「本地已查出的问题」已经提示给用户，绝对不要再重复报同类问题（包括毛净重、件数、总价算术、FOB 缺保费/运费、木箱缺 IPPC、已知品牌知识产权、磁性货物等）。
2. 【严守中国海关现行标准，禁止误判】：
   - 进口报关单规格型号中填写「3:不适用于进口报关单」或「3:不适用」（对应固定第 2 要素“出口享惠情况”）是**中国海关单一窗口强制标准合法填法**，绝对正确，严禁将其判错！
   - 规格型号中填写「4:境外品牌(其他)」「1:境内自主品牌」等代码+文字格式是海关规范填法，不得判错。
3. 【精炼合并】：如果多个商品存在同一个共性问题，请合并为 1 条综合提示，禁止对每个商品重复输出相似条目；增量问题总数控制在 0~5 条高价值提醒。
4. 【精准定位】：可在 fieldPath 中返回精确字段路径：header.marksAndRemarks / header.freight / header.insurance / item.0.hsCode / item.0.specModel（item 下标从 0 开始）。

严格返回合法 JSON（如果没有额外增量隐患请返回 {"issues": []}）：
{
  "issues": [
    {
      "severity": "error|warning|info",
      "category": "规范申报|查验风险|成交运保|金额核对",
      "title": "简短标题（15字以内，不要加[AI复核]前缀）",
      "message": "具体问题说明",
      "suggestion": "明确可执行的修改或单证准备建议",
      "itemNo": 1,
      "fieldPath": "item.0.specModel"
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
    userText: `【本地硬规则已查出的问题（请勿重复报）】：\n${alreadyFoundSummary || '无'}\n\n【待复核报关单数据】：\n${JSON.stringify(slimDec, null, 2)}`,
  });

  const parsed = extractJsonBlock<{
    issues?: Array<{
      severity?: 'error' | 'warning' | 'info';
      category?: AuditIssue['category'];
      title?: string;
      message?: string;
      suggestion?: string;
      itemNo?: number;
      fieldPath?: string;
    }>;
  }>(rawText);

  const issues = filterAndDedupAiIssues(parsed.issues || [], ruleReport.issues, declaration);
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
请用通俗易懂的大白话回答报关新手的问题，严格按以下结构给可落地的实操指导（控制在 350 字以内）：
1. 先一眼说清：这是【要改报关单】还是【现场备证核实（不用改表）】；
2. 手把手给出改哪一栏、填什么值，或者需要找谁（货代/工厂/客户）核实什么；
3. 如果需要找客户或货代确认/改单，附一句可直接复制发微信的简短得体话术；
4. 牢记中国海关现行规范（例如进口报关单规格型号填写“3:不适用于进口报关单”是官方标准合法值）。`;

  const userText = `${context?.lessonTitle ? `当前场景：${context.lessonTitle}\n` : ''}${context?.briefing ? `任务说明：${context.briefing}\n` : ''}${context?.currentSummary ? `当前报关单关键数据：\n${context.currentSummary}\n` : ''}\n新手提问：${question}`;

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

interface CustomLessonSeed {
  title: string;
  briefing: string;
  domesticCompany: string;
  overseasCompany: string;
  partnerCountry: string;
  portName: string;
  transportMode: '水路运输' | '航空运输';
  incoterm: Incoterm;
  currency: 'USD' | 'EUR' | 'JPY';
  blNo: string;
  invoiceNo: string;
  packages: number;
  packageType: string;
  grossWeight: number;
  netWeight: number;
  freight: number;
  insurance: number;
  insuranceMark: '1' | '3';
  hsCode: string;
  itemName: string;
  itemEnName: string;
  specModel: string;
  qty: number;
  unit: string;
  unitPrice: number;
  mfnDutyRate: number;
  vatRate: number;
  consumptionTaxRate?: number;
  regulatoryConditions?: string;
  remarkKeyword?: string;
  remarkFull?: string;
  hints: string[];
}

function assembleLessonFromSeed(
  seed: CustomLessonSeed,
  direction: DeclarationDirection,
  difficulty: 1 | 2 | 3,
  mode: 'live_ai' | 'local_fallback'
): TrainingLesson {
  const id = `ai-lesson-${Date.now()}`;
  const today = new Date().toISOString().slice(0, 10);
  const totalPrice = Number((seed.qty * seed.unitPrice).toFixed(2));
  const rateMap: Record<string, number> = { USD: 7.185, EUR: 7.762, JPY: 0.0475 };
  const exchangeRate = rateMap[seed.currency] || 7.185;
  const cleanHs = /^\d{10}$/.test(String(seed.hsCode).replace(/\s+/g, ''))
    ? String(seed.hsCode).replace(/\s+/g, '')
    : '8501520000';

  const isImport = direction === 'import';
  const seller = isImport ? seed.overseasCompany : seed.domesticCompany;
  const buyer = isImport ? seed.domesticCompany : seed.overseasCompany;

  const expectedFreight = isImport && (seed.incoterm === 'CIF' || seed.incoterm === 'CFR') ? 0 : seed.freight;
  const initialFreight = isImport && seed.incoterm === 'FOB' ? 0 : isImport && seed.incoterm === 'CIF' ? 680 : 0;

  const initialDeclaration: Declaration = {
    id: `${id}-dec`,
    internalNo: `AI-${String(Math.floor(1000 + Math.random() * 9000))}`,
    direction,
    status: 'draft',
    entryPort: seed.transportMode === '航空运输' ? '2233 浦东机场海关' : '2200 上海海关',
    declarePort: seed.transportMode === '航空运输' ? '2233 浦东机场海关' : '2225 外港海关',
    importExportDate: today,
    declareDate: today,
    domesticConsignee: seed.domesticCompany,
    domesticCreditCode: '91310115MA1K99812X',
    overseasConsignor: difficulty >= 2 ? seed.overseasCompany : '',
    consumptionUnit: seed.domesticCompany,
    transportMode: seed.transportMode,
    vesselName: seed.transportMode === '航空运输' ? 'CA1082 / 202612' : 'COSCO FAITH / 088E',
    blNo: '', // 必考：待补提运单号
    tradeMode: '一般贸易',
    levyNature: '一般征税',
    contractNo: seed.invoiceNo,
    tradeCountry: seed.partnerCountry,
    originOrDestCountry: seed.partnerCountry,
    portOfLoadingOrDest: seed.portName,
    incoterm: seed.incoterm,
    currency: seed.currency,
    exchangeRate,
    packages: seed.packages,
    packageType: seed.packageType,
    grossWeight: 0, // 必考：待填毛重
    netWeight: Number((seed.netWeight * 0.8).toFixed(2)), // 埋坑：净重与明细不一致
    freight: initialFreight,
    freightCurrency: seed.currency,
    freightMark: '3',
    insurance: seed.insuranceMark === '1' ? 0.3 : seed.insurance,
    insuranceCurrency: seed.currency,
    insuranceMark: seed.insuranceMark,
    otherFee: 0,
    otherFeeCurrency: seed.currency,
    otherFeeMark: '3',
    containerNo: seed.transportMode === '航空运输' ? '' : 'CSNU8810294 (20GP)',
    marksAndRemarks: seed.remarkKeyword ? 'N/M' : 'N/M',
    specialRelationshipConfirm: false,
    priceImpactConfirm: false,
    royaltyConfirm: false,
    items: [
      {
        id: `${id}-item-1`,
        itemNo: 1,
        hsCode: difficulty >= 2 ? cleanHs.slice(0, 8) : '', // 埋坑或留空
        name: seed.itemName,
        enName: seed.itemEnName,
        specModel: seed.specModel,
        qty: seed.qty,
        unit: seed.unit,
        legalQty1: seed.qty,
        legalUnit1: seed.unit,
        unitPrice: seed.unitPrice,
        totalPrice,
        currency: seed.currency,
        netWeight: seed.netWeight,
        originCountry: isImport ? seed.partnerCountry : '中国',
        destinationCountry: isImport ? '中国' : seed.partnerCountry,
        dutyMode: '照章征税',
        mfnDutyRate: seed.mfnDutyRate,
        vatRate: seed.vatRate || 13,
        consumptionTaxRate: seed.consumptionTaxRate || 0,
        consumptionTaxMode: (seed.consumptionTaxRate || 0) > 0 ? 'ad_valorem' : 'none',
        regulatoryConditions: seed.regulatoryConditions || '',
      },
    ],
    attachments: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const checkpoints: TrainingLesson['checkpoints'] = [
    {
      id: `${id}-cp-bl`,
      title: `准确补齐提运单号（${seed.blNo}）`,
      category: '单证一致',
      weight: 20,
      fieldPath: 'header.blNo',
      ruleType: 'exact_text',
      expectedValue: seed.blNo,
      explanation: `提运单号必须与右侧运单完全一致：${seed.blNo}。`,
      consequence: '提运单号缺失或错位将导致舱单比对失败直接退单。',
    },
    {
      id: `${id}-cp-gw`,
      title: `对照单据填准总毛重（${seed.grossWeight} KG）`,
      category: '权重校验',
      weight: 20,
      fieldPath: 'header.grossWeight',
      ruleType: 'number_close',
      expectedValue: seed.grossWeight,
      tolerance: 0.5,
      explanation: `运单标明总毛重为 ${seed.grossWeight} KG，且须大于等于总净重 ${seed.netWeight} KG。`,
      consequence: '毛重缺失或小于净重会触发严重逻辑红灯退单。',
    },
    {
      id: `${id}-cp-nw`,
      title: `同步表头总净重与明细净重一致（${seed.netWeight} KG）`,
      category: '权重校验',
      weight: 20,
      fieldPath: 'header.netWeight',
      ruleType: 'number_close',
      expectedValue: seed.netWeight,
      tolerance: 0.5,
      explanation: `表头净重必须等于商品明细净重之和（${seed.netWeight} KG）。`,
      consequence: '表头净重与表体净重之和不平直接退单。',
    },
    {
      id: `${id}-cp-freight`,
      title:
        expectedFreight === 0
          ? `${seed.incoterm} 进口货价已含运费，运费栏应清零为 0`
          : `补填 ${seed.incoterm} 国际运费（${expectedFreight} ${seed.currency}）`,
      category: '成交运保',
      weight: 20,
      fieldPath: 'header.freight',
      ruleType: 'number_close',
      expectedValue: expectedFreight,
      tolerance: 1,
      explanation:
        expectedFreight === 0
          ? `${seed.incoterm} 成交价已含国际运费，进口报关不可重复填报运费。`
          : `${seed.incoterm} 条款需如实申报国际运费 ${expectedFreight} ${seed.currency}。`,
      consequence: '运保费多填会导致多缴税，漏填构成少报完税价格风险。',
    },
    {
      id: `${id}-cp-hs`,
      title: `补全准确 10 位 HS 编码（${cleanHs}）`,
      category: '规范申报',
      weight: 20,
      fieldPath: 'item.0.hsCode',
      ruleType: 'hs_exact',
      expectedValue: cleanHs,
      explanation: `${seed.itemName} 完整 10 位中国海关编码为 ${cleanHs}。`,
      consequence: '编码位数不足或归类错误会导致退单、错税或改单。',
    },
  ];

  return {
    id,
    order: 98,
    title: `${mode === 'live_ai' ? '✨ AI 定制' : '📦 行业定制'}：${seed.title}`,
    subtitle: `${isImport ? '进口' : '出口'} · ${seed.incoterm} · ${seed.itemName}（DeepSeek 动态定制实战单）`,
    difficulty,
    estimatedMinutes: 5,
    mode: difficulty === 3 ? 'exam' : 'guided',
    tags: ['AI定制单', isImport ? '进口实战' : '出口实战', seed.incoterm],
    briefing: seed.briefing,
    objectives: [
      '对照定制英文商业发票与运单，补齐提运单号、毛净重与运保费',
      `准确填报「${seed.itemName}」10 位 HS 编码并核查随附单证清单`,
    ],
    hints: seed.hints.length > 0 ? seed.hints : [`提运单号为 ${seed.blNo}，毛重 ${seed.grossWeight} KG，净重 ${seed.netWeight} KG，HS 编码 ${cleanHs}`],
    documents: [
      {
        id: `${id}-inv`,
        docType: 'commercial_invoice',
        title: '商业发票 (COMMERCIAL INVOICE)',
        docNo: seed.invoiceNo,
        date: today,
        sellerOrShipper: seller,
        buyerOrConsignee: buyer,
        highlights: [
          { label: '合同/发票号', value: seed.invoiceNo, emphasis: true },
          { label: '价格条款 (Incoterm)', value: `${seed.incoterm} ${seed.portName.toUpperCase()}`, emphasis: true },
          { label: '结算币制', value: seed.currency, emphasis: true },
          { label: '参考 10 位 HS 编码', value: `${cleanHs}（${seed.itemName}）`, emphasis: true },
        ],
        items: [
          {
            lineNo: 1,
            description: `${seed.itemEnName} (${seed.itemName})`,
            qty: `${seed.qty} ${seed.unit}`,
            unitPrice: `${seed.currency} ${seed.unitPrice.toFixed(2)}`,
            amount: `${seed.currency} ${totalPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
            netWeight: `${seed.netWeight} KG`,
            origin: isImport ? seed.partnerCountry : 'CHINA (中国)',
          },
        ],
        summaryLines: [
          { label: `TOTAL ${seed.incoterm} AMOUNT`, value: `${seed.currency} ${totalPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, emphasis: true },
          { label: 'TOTAL PACKAGES', value: `${seed.packages} (${seed.packageType})` },
        ],
        footerNote: seed.remarkFull || undefined,
      },
      {
        id: `${id}-bl`,
        docType: 'bill_of_lading',
        title: seed.transportMode === '航空运输' ? '航空运单 (AIR WAYBILL)' : '海运提单 (BILL OF LADING)',
        docNo: seed.blNo,
        date: today,
        sellerOrShipper: seller,
        buyerOrConsignee: buyer,
        highlights: [
          {
            label: seed.transportMode === '航空运输' ? '空运主单号 (AWB No.)' : '提运单号 (B/L No.)',
            value: seed.blNo,
            emphasis: true,
          },
          { label: isImport ? '装货港 / 启运国' : '指运港 / 运抵国', value: `${seed.portName} (${seed.partnerCountry})`, emphasis: true },
          { label: '件数 / 包装', value: `${seed.packages} (${seed.packageType})`, emphasis: true },
          {
            label: '国际运费 (FREIGHT)',
            value:
              expectedFreight === 0
                ? 'FREIGHT PREPAID（运费已含，进口填 0）'
                : `${seed.currency} ${expectedFreight}（需如实申报）`,
            emphasis: true,
          },
        ],
        summaryLines: [
          { label: 'GROSS WEIGHT (总毛重)', value: `${seed.grossWeight} KG`, emphasis: true },
          { label: 'NET WEIGHT (总净重)', value: `${seed.netWeight} KG`, emphasis: true },
        ],
      },
    ],
    initialDeclaration,
    checkpoints,
    passScore: 80,
    isRandomDrill: true,
  };
}

export async function generateCustomLessonWithAi(
  ai: AiSettings,
  params: { industryPrompt: string; direction: DeclarationDirection; difficulty: 1 | 2 | 3 }
): Promise<{ mode: 'live_ai' | 'local_fallback'; lesson: TrainingLesson }> {
  const promptText = params.industryPrompt.trim() || '汽车精密零部件';

  const fallbackSeed: CustomLessonSeed = {
    title: `${promptText.slice(0, 16)}专项实操单`,
    briefing: `这是根据你的行业需求「${promptText}」生成的专属${params.direction === 'import' ? '进口' : '出口'}仿真实操单。请对照左侧单据补齐提运单号、毛净重、运保费与 10 位 HS 编码，并核对底部随附单证清单！`,
    domesticCompany: '深圳智联国际供应链有限公司',
    overseasCompany: 'GLOBAL PRECISION TRADING GMBH',
    partnerCountry: params.direction === 'import' ? '德国' : '美国',
    portName: params.direction === 'import' ? 'HAMBURG' : 'LOS ANGELES',
    transportMode: /空运|生鲜|榴莲|芯片|美妆/.test(promptText) ? '航空运输' : '水路运输',
    incoterm: params.direction === 'import' ? 'FOB' : 'CIF',
    currency: 'USD',
    blNo: /空运|生鲜|榴莲|芯片|美妆/.test(promptText) ? '999-66201948' : 'MSCU8841029350',
    invoiceNo: `INV-AI-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`,
    packages: 24,
    packageType: '纸制或纤维板制盒/箱',
    grossWeight: 540,
    netWeight: 480,
    freight: 1350,
    insurance: 0.3,
    insuranceMark: '1',
    hsCode: /美妆|面霜|化妆/.test(promptText)
      ? '3304990029'
      : /耳机|音箱|蓝牙/.test(promptText)
        ? '8518300000'
        : /服装|棉|T恤/.test(promptText)
          ? '6109100021'
          : '8708999990',
    itemName: promptText.slice(0, 14),
    itemEnName: 'Industrial Commercial Goods (Customized Training Item)',
    specModel: `4:境外品牌(其他)|${params.direction === 'import' ? '3:不适用于进口报关单' : '0:出口货物在最终目的国不享受优惠关税'}|工业/商业用途|标准规格|CUSTOM|MOD-2026`,
    qty: 400,
    unit: '件',
    unitPrice: 45,
    mfnDutyRate: 6,
    vatRate: 13,
    consumptionTaxRate: /美妆|面霜|化妆/.test(promptText) ? 15 : 0,
    regulatoryConditions: /美妆|面霜|化妆|生鲜|榴莲/.test(promptText) ? 'A' : '',
    hints: [
      '点右侧任意输入框，左侧单据会自动翻页高亮对应来源，练习模式可直接点「填入右侧」',
      '记得核对表头净重必须等于商品净重 480 KG，且 FOB 进口必须补齐运费',
    ],
  };

  if (!ai.apiKey?.trim()) {
    return {
      mode: 'local_fallback',
      lesson: assembleLessonFromSeed(fallbackSeed, params.direction, params.difficulty, 'local_fallback'),
    };
  }

  try {
    const systemPrompt = `你是中国海关报关实训出题专家。请根据用户给定的行业/产品场景，设计一票高度逼真的${params.direction === 'import' ? '进口' : '出口'}报关单实训数据，并仅输出严格 JSON（不要任何解释文字），字段如下：
{
  "title": "简短关卡标题(12字内)",
  "briefing": "60~100字真实业务背景说明",
  "domesticCompany": "中国企业全称",
  "overseasCompany": "海外英文公司全称",
  "partnerCountry": "启运国或运抵国中文名(如日本/德国/美国/泰国/韩国)",
  "portName": "国外港口英文名(如HAMBURG)",
  "transportMode": "水路运输 或 航空运输",
  "incoterm": "FOB 或 CIF 或 CFR",
  "currency": "USD 或 EUR",
  "blNo": "真实格式的提单号或11位空运单号",
  "invoiceNo": "发票号",
  "packages": 整数件数,
  "packageType": "纸制或纤维板制盒/箱 或 再生木箱/胶合板箱 或 天然木箱",
  "grossWeight": 大于净重的毛重数字,
  "netWeight": 净重数字,
  "freight": 合理国际运费数字(如850或1800),
  "insurance": 0.3,
  "insuranceMark": "1",
  "hsCode": "准确的中国海关10位纯数字HS编码",
  "itemName": "规范中文品名",
  "itemEnName": "英文商业品名",
  "specModel": "用半角竖线|分隔的至少5段规范申报要素(不超过200字节)",
  "qty": 数量数字,
  "unit": "件/台/套/千克/瓶之一",
  "unitPrice": 合理单价数字,
  "mfnDutyRate": 合理关税率数字(0~20),
  "vatRate": 13,
  "consumptionTaxRate": 0,
  "regulatoryConditions": "如A或空字符串",
  "remarkFull": "可选合规备注如IPPC或原产地证或品牌说明",
  "hints": ["提示1", "提示2"]
}`;

    const raw = await callConfiguredLlm(ai, {
      systemPrompt,
      userText: `请围绕以下真实业务需求出一票报关实操训练单：${promptText}（方向：${params.direction === 'import' ? '进口' : '出口'}，难度：${params.difficulty}级）`,
    });

    const parsed = extractJsonBlock<Partial<CustomLessonSeed>>(raw);
    const merged: CustomLessonSeed = {
      ...fallbackSeed,
      ...parsed,
      packages: Math.max(1, Number(parsed.packages) || fallbackSeed.packages),
      netWeight: Math.max(1, Number(parsed.netWeight) || fallbackSeed.netWeight),
      grossWeight: Math.max(
        (Number(parsed.netWeight) || fallbackSeed.netWeight) + 10,
        Number(parsed.grossWeight) || fallbackSeed.grossWeight
      ),
      qty: Math.max(1, Number(parsed.qty) || fallbackSeed.qty),
      unitPrice: Math.max(0.1, Number(parsed.unitPrice) || fallbackSeed.unitPrice),
      freight: Math.max(0, Number(parsed.freight) || fallbackSeed.freight),
      incoterm: (['FOB', 'CIF', 'CFR'].includes(String(parsed.incoterm))
        ? parsed.incoterm
        : fallbackSeed.incoterm) as Incoterm,
      currency: (['USD', 'EUR', 'JPY'].includes(String(parsed.currency))
        ? parsed.currency
        : 'USD') as 'USD' | 'EUR' | 'JPY',
      transportMode: parsed.transportMode === '航空运输' ? '航空运输' : '水路运输',
      hints: Array.isArray(parsed.hints) && parsed.hints.length > 0 ? parsed.hints : fallbackSeed.hints,
    };

    return {
      mode: 'live_ai',
      lesson: assembleLessonFromSeed(merged, params.direction, params.difficulty, 'live_ai'),
    };
  } catch {
    return {
      mode: 'local_fallback',
      lesson: assembleLessonFromSeed(fallbackSeed, params.direction, params.difficulty, 'local_fallback'),
    };
  }
}

export async function suggestSpecModelWithAi(
  ai: AiSettings,
  payload: {
    direction: DeclarationDirection;
    itemName: string;
    enName?: string;
    hsCode?: string;
    currentSpec?: string;
    templateElements?: string[];
  }
): Promise<{ mode: 'live_ai' | 'local_fallback'; specModel: string; explanation: string }> {
  const pref =
    payload.direction === 'import'
      ? '3:不适用于进口报关单'
      : '0:出口货物在最终目的国不享受优惠关税';
  const fallbackSpec = `4:境外品牌(其他)|${pref}|工业/商业用途|${payload.itemName || '标准成品'}|详见铭牌型号`;

  if (!ai.apiKey?.trim()) {
    return {
      mode: 'local_fallback',
      specModel: payload.currentSpec?.includes('|') ? payload.currentSpec : fallbackSpec,
      explanation: '当前未配置 AI API Key，已按中国海关标准要素顺序给出参考框架（品牌类型|享惠情况|用途|材质/原理|品牌|型号）。在设置中配置 DeepSeek 后可按具体商品自动精准拟稿。',
    };
  }

  try {
    const systemPrompt = `你是中国海关规范申报专家。请根据商品信息，输出严格 JSON：
{"specModel": "用半角竖线|分隔的规范申报要素串(UTF-8严格<=220字节，不含空项||)", "explanation": "60~100字大白话解释每一段为什么这么填"}`;
    const userText = `方向：${payload.direction === 'import' ? '进口' : '出口'}\n品名：${payload.itemName}\n英文品名：${payload.enName || '无'}\nHS编码：${payload.hsCode || '未知'}\n参考要素项：${(payload.templateElements || []).join(' / ') || '按海关常规要素'}\n当前已填：${payload.currentSpec || '空'}`;
    const raw = await callConfiguredLlm(ai, { systemPrompt, userText });
    const parsed = extractJsonBlock<{ specModel?: string; explanation?: string }>(raw);
    return {
      mode: 'live_ai',
      specModel: (parsed.specModel || fallbackSpec).trim(),
      explanation: (parsed.explanation || '已按中国海关规范申报目录顺序自动拼装，建议结合实物铭牌核对品牌与型号。').trim(),
    };
  } catch {
    return {
      mode: 'local_fallback',
      specModel: payload.currentSpec?.includes('|') ? payload.currentSpec : fallbackSpec,
      explanation: 'AI 接口响应超时，已先提供海关规范申报通用模板供你修改。',
    };
  }
}

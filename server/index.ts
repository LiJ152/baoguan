import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  AppSettings,
  Declaration,
  DeclarationDirection,
  DeclarationTemplateScope,
  HsImportItemInput,
  UploadedAttachment,
} from '../shared/types/index.js';
import { runDeclarationAudit } from '../shared/rules/auditEngine.js';
import { calculateDeclarationTaxes } from '../shared/tax/taxCalculator.js';
import {
  archiveDeclarationToHsLibrary,
  batchImportHsEntries,
  canUserAccessUpload,
  createDeclarationFromTemplate,
  createDeclarationTemplate,
  deleteDeclaration,
  deleteDeclarationTemplate,
  deleteHsEntry,
  duplicateDeclaration,
  getDeclarationById,
  getSettings,
  incrementHsUsage,
  listDeclarations,
  listDeclarationTemplates,
  recordUploadOwner,
  saveDeclaration,
  saveSettings,
  searchHsLibrary,
  UPLOADS_DIR,
  upsertHsEntry,
} from './db/database.js';
import { lookupTariffByHsCode, searchTariffCatalog } from './db/tariffCatalog.js';
import {
  detectDocTypeFromContent,
  enrichParsedFileWithLocalOcr,
  parseUploadedFile,
} from './services/parser/fileParser.js';
import {
  exportHsLibraryExcel,
  generateHsImportTemplateExcel,
  parseHsImportFile,
} from './services/hs/hsExcelService.js';
import {
  BundleDocInput,
  deepAuditWithAi,
  extractBundleWithAi,
  extractDocumentWithAi,
  hasConfiguredVisionModel,
  suggestHsWithAi,
  testAiConnection,
} from './services/ai/aiService.js';
import {
  exportDeclarationExcel,
  exportFactoryInvoiceNoticeExcel,
  exportMonthlyLedgerExcel,
} from './services/exporter/excelExporter.js';
import { exportSingleWindowXml } from './services/exporter/singleWindowXmlExporter.js';
import { trainingRouter } from './routes/training.js';
import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { getSettingsForUser, recordAiUsage } from './db/userStore.js';
import {
  attachAuthContext,
  enforceAiQuota,
  requireAdmin,
  requireAuth,
} from './middleware/auth.js';

const app = express();
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';

// 反向代理场景（Nginx）信任一跳代理头，确保限流准确识别真实访客 IP
app.set('trust proxy', 1);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '15mb' }));
app.use(attachAuthContext);
app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/training', trainingRouter);

// 受保护的单据附件读取接口：必须登录且校验归属权限（防未登录下载商业发票/提单）
app.get('/uploads/:filename', requireAuth, (req, res) => {
  const rawName = String(req.params.filename || '');
  const safeName = path.basename(rawName);
  if (!safeName || safeName !== rawName) {
    return res.status(400).json({ error: '非法文件名' });
  }
  const allowed = canUserAccessUpload(
    safeName,
    req.authUser!.id,
    req.authUser!.role === 'admin'
  );
  if (!allowed) {
    return res.status(403).json({ error: '无权访问该单据附件' });
  }
  const fullPath = path.join(UPLOADS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: '附件不存在或已被清理' });
  }
  return res.sendFile(fullPath);
});

// 解决中文文件名编码问题
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '';
    cb(null, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`);
  },
});
const upload = multer({ storage, limits: { fileSize: 25 * 1024 * 1024 } });

function decodeOriginalName(raw: string): string {
  try {
    return Buffer.from(raw, 'latin1').toString('utf8');
  } catch {
    return raw;
  }
}

// ==========================================
// 健康检查
// ==========================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'customs-assistant', time: new Date().toISOString() });
});

// ==========================================
// 报关单台账与详情 CRUD（按当前登录用户严格隔离）
// ==========================================
app.get('/api/declarations', requireAuth, (req, res) => {
  const { direction, status, q } = req.query as Record<string, string | undefined>;
  const list = listDeclarations({ direction, status, q }, req.authUser!.id).map((d) => ({
    ...d,
    auditSummary: (() => {
      const report = runDeclarationAudit(d);
      return {
        score: report.score,
        errorCount: report.errorCount,
        warningCount: report.warningCount,
        passed: report.passed,
      };
    })(),
  }));
  res.json(list);
});

app.get('/api/declarations/:id', requireAuth, (req, res) => {
  const dec = getDeclarationById(String(req.params.id), req.authUser!.id);
  if (!dec) return res.status(404).json({ error: '报关单不存在' });
  res.json(dec);
});

app.post('/api/declarations', requireAuth, (req, res) => {
  try {
    const body = req.body as Partial<Declaration>;
    const settings = getSettings();
    const direction: DeclarationDirection = body.direction === 'export' ? 'export' : 'import';
    const prefix = direction === 'import' ? 'IMP' : 'EXP';
    const today = new Date().toISOString().slice(0, 10);

    const fresh: Declaration = {
      id: body.id || `dec-${crypto.randomUUID().slice(0, 8)}`,
      internalNo: body.internalNo || `${prefix}-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`,
      direction,
      status: body.status || 'draft',
      entryPort: body.entryPort ?? settings.defaultEntryPort,
      declarePort: body.declarePort ?? settings.defaultDeclarePort,
      importExportDate: body.importExportDate || today,
      declareDate: body.declareDate || today,
      domesticConsignee: body.domesticConsignee || '',
      domesticCreditCode: body.domesticCreditCode || '',
      overseasConsignor: body.overseasConsignor || '',
      consumptionUnit: body.consumptionUnit || '',
      transportMode: body.transportMode || '公路运输',
      vesselName: body.vesselName || '',
      blNo: body.blNo || '',
      tradeMode: body.tradeMode || '一般贸易',
      levyNature: body.levyNature || '一般征税',
      contractNo: body.contractNo || '',
      tradeCountry: body.tradeCountry || '',
      originOrDestCountry: body.originOrDestCountry || '',
      portOfLoadingOrDest: body.portOfLoadingOrDest || '',
      incoterm: body.incoterm || (direction === 'import' ? 'CIF' : 'FOB'),
      currency: body.currency || 'USD',
      exchangeRate: body.exchangeRate || settings.defaultCurrencyRates.USD || 7.185,
      packages: body.packages ?? 1,
      packageType: body.packageType || '纸制或纤维板制盒/箱',
      grossWeight: body.grossWeight ?? 0,
      netWeight: body.netWeight ?? 0,
      freight: body.freight ?? 0,
      freightCurrency: body.freightCurrency || body.currency || 'USD',
      freightMark: body.freightMark || '3',
      insurance: body.insurance ?? 0,
      insuranceCurrency: body.insuranceCurrency || body.currency || 'USD',
      insuranceMark: body.insuranceMark || '1',
      otherFee: body.otherFee ?? 0,
      otherFeeCurrency: body.otherFeeCurrency || body.currency || 'USD',
      otherFeeMark: body.otherFeeMark || '3',
      containerNo: body.containerNo || '',
      marksAndRemarks: body.marksAndRemarks || '',
      specialRelationshipConfirm: Boolean(body.specialRelationshipConfirm),
      priceImpactConfirm: Boolean(body.priceImpactConfirm),
      royaltyConfirm: Boolean(body.royaltyConfirm),
      items: body.items || [],
      attachments: body.attachments || [],
      crossCheck: body.crossCheck,
      createdAt: body.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const saved = saveDeclaration(fresh, req.authUser!.id);
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '创建报关单失败' });
  }
});

app.put('/api/declarations/:id', requireAuth, (req, res) => {
  try {
    const body = req.body as Declaration;
    const saved = saveDeclaration({ ...body, id: String(req.params.id) }, req.authUser!.id);
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '保存报关单失败' });
  }
});

app.delete('/api/declarations/:id', requireAuth, (req, res) => {
  const ok = deleteDeclaration(String(req.params.id), req.authUser!.id);
  if (!ok) return res.status(404).json({ error: '报关单不存在' });
  res.json({ ok: true });
});

app.post('/api/declarations/:id/duplicate', requireAuth, (req, res) => {
  const copy = duplicateDeclaration(String(req.params.id), req.authUser!.id);
  if (!copy) return res.status(404).json({ error: '原报关单不存在' });
  res.status(201).json(copy);
});

app.post('/api/declarations/:id/archive-to-library', requireAuth, (req, res) => {
  try {
    const id = String(req.params.id);
    const stored = getDeclarationById(id, req.authUser!.id);
    if (!stored) return res.status(404).json({ error: '报关单不存在或无权操作' });
    const bodyDec = req.body && Array.isArray(req.body.items) ? (req.body as Declaration) : stored;
    const summary = archiveDeclarationToHsLibrary(bodyDec);
    const hsLibrary = searchHsLibrary();
    res.json({ ok: true, ...summary, hsLibrary });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '归档收录品名库失败' });
  }
});

// ==========================================
// 审单与税费计算
// ==========================================
app.post('/api/audit/rules', requireAuth, (req, res) => {
  const dec = req.body as Declaration;
  const report = runDeclarationAudit(dec, { hsLibrary: searchHsLibrary() });
  res.json(report);
});

app.post('/api/audit/ai', requireAuth, async (req, res) => {
  if (!enforceAiQuota(req, res)) return;
  try {
    const dec = req.body as Declaration;
    const settings = getSettings();
    const result = await deepAuditWithAi(settings.ai, dec);
    recordAiUsage(req.authUser!.id, 'audit_ai', result.mode);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI 深度复核失败' });
  }
});

app.post('/api/tax/calculate', requireAuth, (req, res) => {
  const { declaration, allocationMethod, autoEstimateInsurance } = req.body as {
    declaration: Declaration;
    allocationMethod?: 'value' | 'weight';
    autoEstimateInsurance?: boolean;
  };
  const settings = getSettings();
  const result = calculateDeclarationTaxes(declaration, {
    allocationMethod,
    autoEstimateInsurance,
    customRates: settings.defaultCurrencyRates,
  });
  res.json(result);
});

// ==========================================
// 单据上传与 AI 智能提取
// ==========================================
app.post('/api/documents/extract', requireAuth, upload.single('file'), async (req, res) => {
  if (!enforceAiQuota(req, res)) return;
  try {
    if (!req.file) {
      return res.status(400).json({ error: '请先选择要上传的单据文件（PDF / 图片 / Excel）' });
    }
    const direction: DeclarationDirection = req.body.direction === 'export' ? 'export' : 'import';
    const docType = (req.body.docType as UploadedAttachment['docType']) || 'invoice';
    const originalName = decodeOriginalName(req.file.originalname);

    const attachment: UploadedAttachment = {
      id: `att-${crypto.randomUUID().slice(0, 8)}`,
      fileName: originalName,
      storedName: req.file.filename,
      mimeType: req.file.mimetype,
      size: req.file.size,
      docType,
      uploadedAt: new Date().toISOString(),
      url: `/uploads/${req.file.filename}`,
    };

    recordUploadOwner(req.file.filename, req.authUser!.id);

    const settings = getSettings();
    const hasVision = hasConfiguredVisionModel(settings.ai);
    const rawParsed = await parseUploadedFile(req.file.path, originalName, req.file.mimetype);
    const parsed = await enrichParsedFileWithLocalOcr(rawParsed, req.file.path, hasVision);
    const extraction = await extractDocumentWithAi(settings.ai, parsed, direction, docType);
    recordAiUsage(req.authUser!.id, 'document_extract', extraction.mode);

    res.json({
      attachment,
      attachments: [attachment],
      fileSummaries: [
        {
          fileName: originalName,
          docType,
          kind: parsed.kind,
          ocrUsed: Boolean(parsed.ocrUsed),
          ocrPages: parsed.ocrPages || 0,
          textLength: parsed.extractedText.length,
        },
      ],
      parsedPreview: parsed.extractedText.slice(0, 3000),
      extraction,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '单据解析失败' });
  }
});

// 三单合一（商业发票 + 装箱单 + 提运单 + 合同）一次性打包上传合并识单
app.post('/api/documents/extract-bundle', requireAuth, upload.array('files', 6), async (req, res) => {
  if (!enforceAiQuota(req, res)) return;
  try {
    const files = (req.files as Express.Multer.File[] | undefined) || [];
    if (files.length === 0) {
      return res.status(400).json({ error: '请至少选择 1 份单据文件（支持发票、箱单、提单多选一起上传）' });
    }
    const direction: DeclarationDirection = req.body.direction === 'export' ? 'export' : 'import';
    let explicitDocTypes: string[] = [];
    if (typeof req.body.docTypes === 'string' && req.body.docTypes.trim()) {
      try {
        const parsedTypes = JSON.parse(req.body.docTypes);
        if (Array.isArray(parsedTypes)) explicitDocTypes = parsedTypes.map(String);
      } catch {
        explicitDocTypes = req.body.docTypes.split(',').map((s: string) => s.trim());
      }
    }

    const settings = getSettings();
    const hasVision = hasConfiguredVisionModel(settings.ai);
    const attachments: UploadedAttachment[] = [];
    const bundleDocs: BundleDocInput[] = [];
    const fileSummaries: Array<{
      fileName: string;
      docType: UploadedAttachment['docType'];
      kind: string;
      ocrUsed: boolean;
      ocrPages: number;
      textLength: number;
    }> = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const originalName = decodeOriginalName(f.originalname);
      recordUploadOwner(f.filename, req.authUser!.id);

      const rawParsed = await parseUploadedFile(f.path, originalName, f.mimetype);
      const parsed = await enrichParsedFileWithLocalOcr(rawParsed, f.path, hasVision);

      const explicit = explicitDocTypes[i] as UploadedAttachment['docType'] | undefined;
      const validExplicit =
        explicit && ['invoice', 'packing_list', 'bill_of_lading', 'contract', 'other'].includes(explicit)
          ? explicit
          : undefined;
      const resolvedDocType =
        validExplicit || detectDocTypeFromContent(originalName, parsed.extractedText, i === 0 ? 'invoice' : 'other');

      const attachment: UploadedAttachment = {
        id: `att-${crypto.randomUUID().slice(0, 8)}`,
        fileName: originalName,
        storedName: f.filename,
        mimeType: f.mimetype,
        size: f.size,
        docType: resolvedDocType,
        uploadedAt: new Date().toISOString(),
        url: `/uploads/${f.filename}`,
      };
      attachments.push(attachment);
      bundleDocs.push({
        fileName: originalName,
        docType: resolvedDocType,
        parsed,
      });
      fileSummaries.push({
        fileName: originalName,
        docType: resolvedDocType,
        kind: parsed.kind,
        ocrUsed: Boolean(parsed.ocrUsed),
        ocrPages: parsed.ocrPages || 0,
        textLength: parsed.extractedText.length,
      });
    }

    // 检查是否至少有一份文件成功提取出内容（或具备视觉模型直读单图）
    const readableCount = bundleDocs.filter(
      (d) => d.parsed.extractedText.trim().length >= 10 || (hasVision && d.parsed.base64Data)
    ).length;
    if (readableCount === 0) {
      const firstErr = bundleDocs.find((d) => d.parsed.ocrError)?.parsed.ocrError;
      return res.status(400).json({
        error: `上传的 ${files.length} 份文件均未识别出有效单据文字${firstErr ? `（${firstErr}）` : ''}，请确认图片清晰度或改用文字版 PDF / Excel。`,
      });
    }

    const extraction = await extractBundleWithAi(settings.ai, bundleDocs, direction);
    recordAiUsage(req.authUser!.id, 'document_extract_bundle', extraction.mode);

    res.json({
      attachment: attachments[0],
      attachments,
      fileSummaries,
      parsedPreview: bundleDocs
        .map((d) => `[${d.fileName}]\n${d.parsed.extractedText.slice(0, 900)}`)
        .join('\n\n')
        .slice(0, 4000),
      extraction,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '三单合一解析失败' });
  }
});

// 粘贴单据纯文本直接 AI 提取（无需先存成文件，DeepSeek 原生友好）
app.post('/api/documents/extract-text', requireAuth, async (req, res) => {
  if (!enforceAiQuota(req, res)) return;
  try {
    const rawText = String(req.body?.text || '').trim();
    if (rawText.length < 15) {
      return res.status(400).json({ error: '请粘贴完整的商业发票、装箱单或提单文字内容（至少 15 字）' });
    }
    const direction: DeclarationDirection = req.body?.direction === 'export' ? 'export' : 'import';
    const docType = (req.body?.docType as UploadedAttachment['docType']) || 'invoice';
    const settings = getSettings();
    const extraction = await extractDocumentWithAi(
      settings.ai,
      {
        fileName: `粘贴文本_${docType}.txt`,
        mimeType: 'text/plain',
        kind: 'text',
        extractedText: rawText.slice(0, 24000),
      },
      direction,
      docType
    );
    recordAiUsage(req.authUser!.id, 'document_extract_text', extraction.mode);
    res.json({
      parsedPreview: rawText.slice(0, 3000),
      extraction,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '文本单据解析失败' });
  }
});

// ==========================================
// 成套口岸单证包 Excel & 单一窗口标准 XML 导出
// ==========================================
app.post('/api/declarations/export/excel', requireAuth, async (req, res) => {
  try {
    const dec = req.body as Declaration;
    const buffer = await exportDeclarationExcel(dec);
    const fileName = encodeURIComponent(`成套口岸单证包_${dec.internalNo || 'export'}.xlsx`);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '导出成套口岸单证包失败' });
  }
});

app.post('/api/declarations/export/xml', requireAuth, (req, res) => {
  try {
    const dec = req.body as Declaration;
    const xml = exportSingleWindowXml(dec);
    const fileName = encodeURIComponent(`单一窗口导入报文_${dec.internalNo || 'export'}.xml`);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(Buffer.from(xml, 'utf-8'));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '导出单一窗口 XML 失败' });
  }
});

app.post('/api/declarations/export/invoice-notice', requireAuth, async (req, res) => {
  try {
    const dec = req.body as Declaration;
    const buffer = await exportFactoryInvoiceNoticeExcel(dec);
    const fileName = encodeURIComponent(`工厂开票通知单_${dec.internalNo || 'export'}.xlsx`);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '导出工厂开票通知单失败' });
  }
});

app.get('/api/declarations/export/monthly-ledger', requireAuth, async (req, res) => {
  try {
    const month = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const direction = typeof req.query.direction === 'string' ? req.query.direction.trim() : 'all';
    const all = listDeclarations(
      { direction: direction && direction !== 'all' ? direction : undefined },
      req.authUser!.id
    );
    const filtered =
      month && month !== 'all'
        ? all.filter((d) => {
            const dt = (d.declareDate || d.createdAt || '').slice(0, 7);
            return dt === month;
          })
        : all;
    const label = month && month !== 'all' ? month : '全部台账';
    const buffer = await exportMonthlyLedgerExcel(filtered, label);
    const fileName = encodeURIComponent(`月度报关对账汇总_${label}.xlsx`);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '导出月度对账表失败' });
  }
});

// ==========================================
// HS 编码团队共享归类库 + AI 智能推荐
// ==========================================
app.get('/api/hs', requireAuth, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  res.json(searchHsLibrary(q));
});

app.get('/api/hs/tariff', requireAuth, (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const section = typeof req.query.section === 'string' ? req.query.section : '';
    const chapter = typeof req.query.chapter === 'string' ? req.query.chapter : '';
    const page = Number(req.query.page) || 1;
    const pageSize = Number(req.query.pageSize) || 24;
    res.json(searchTariffCatalog({ q, section, chapter, page, pageSize }));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '检索 2026 全量税则库失败' });
  }
});

app.get('/api/hs/tariff/:code', requireAuth, (req, res) => {
  const entry = lookupTariffByHsCode(String(req.params.code || ''));
  if (!entry) return res.status(404).json({ error: '2026 全量税则库未匹配到该编码' });
  res.json(entry);
});

app.get('/api/hs/template', requireAuth, async (_req, res) => {
  try {
    const buf = await generateHsImportTemplateExcel();
    const fileName = encodeURIComponent('通关学院_HS归类库标准导入模板.xlsx');
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '生成 HS 模板失败' });
  }
});

app.get('/api/hs/export', requireAuth, async (_req, res) => {
  try {
    const all = searchHsLibrary('');
    const buf = await exportHsLibraryExcel(all);
    const dateStr = new Date().toISOString().slice(0, 10);
    const fileName = encodeURIComponent(`通关学院_常用HS归类库_${dateStr}.xlsx`);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '导出 HS 归类库失败' });
  }
});

app.post('/api/hs/import/preview', requireAuth, upload.single('file'), async (req, res) => {
  const tempPath = req.file?.path;
  try {
    if (!req.file) {
      return res.status(400).json({ error: '请先选择要导入的 Excel (.xlsx) 或 CSV 文件' });
    }
    const originalName = decodeOriginalName(req.file.originalname);
    const existing = searchHsLibrary('');
    const preview = await parseHsImportFile(req.file.path, originalName, existing);
    res.json(preview);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '解析 HS 导入文件失败' });
  } finally {
    if (tempPath) {
      fs.promises.unlink(tempPath).catch(() => {});
    }
  }
});

app.post('/api/hs/import/commit', requireAuth, (req, res) => {
  try {
    const items = req.body?.items as HsImportItemInput[];
    const requestedStrategy = req.body?.duplicateStrategy === 'overwrite' ? 'overwrite' : 'skip';
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: '没有可导入的有效 HS 记录' });
    }
    if (items.length > 15000) {
      return res.status(400).json({ error: '单次最多导入 15,000 条记录，请分批导入' });
    }
    const isAdmin = req.authUser!.role === 'admin';
    if (requestedStrategy === 'overwrite' && !isAdmin) {
      return res.status(403).json({
        error: '为保护公司已有归类库不被误覆盖，普通学员仅支持「仅导入新增，跳过已有编码」',
      });
    }
    const summary = batchImportHsEntries(items, requestedStrategy);
    res.json(summary);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '批量导入 HS 失败' });
  }
});

// ==========================================
// 常用客户 / 业务单据模板（老客户 30 秒复单）
// ==========================================
app.get('/api/templates', requireAuth, (req, res) => {
  res.json(listDeclarationTemplates(req.authUser!.id));
});

app.post('/api/templates', requireAuth, (req, res) => {
  try {
    const { declarationId, declaration, name, note, customerTag, scope } = req.body as {
      declarationId?: string;
      declaration?: Declaration;
      name: string;
      note?: string;
      customerTag?: string;
      scope?: DeclarationTemplateScope;
    };
    const isAdmin = req.authUser!.role === 'admin';
    const resolvedScope: DeclarationTemplateScope = scope === 'team' ? 'team' : 'personal';
    if (resolvedScope === 'team' && !isAdmin) {
      return res.status(403).json({ error: '仅管理员可创建团队共享模板' });
    }

    let source: Declaration | null = declaration || null;
    if (!source && declarationId) {
      source = getDeclarationById(String(declarationId), req.authUser!.id);
    }
    if (!source) {
      return res.status(404).json({ error: '未找到用于生成模板的源报关单' });
    }

    const created = createDeclarationTemplate({
      userId: req.authUser!.id,
      scope: resolvedScope,
      name,
      note,
      customerTag,
      sourceDeclaration: source,
    });
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '保存常用模板失败' });
  }
});

app.post('/api/templates/:id/create-declaration', requireAuth, (req, res) => {
  try {
    const result = createDeclarationFromTemplate(String(req.params.id), req.authUser!.id);
    if (!result) {
      return res.status(404).json({ error: '模板不存在或无权使用' });
    }
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '套用模板建单失败' });
  }
});

app.delete('/api/templates/:id', requireAuth, (req, res) => {
  try {
    const ok = deleteDeclarationTemplate(
      String(req.params.id),
      req.authUser!.id,
      req.authUser!.role === 'admin'
    );
    if (!ok) return res.status(404).json({ error: '模板不存在' });
    res.json({ ok: true });
  } catch (err) {
    res.status(403).json({ error: err instanceof Error ? err.message : '删除模板失败' });
  }
});

app.post('/api/hs', requireAuth, (req, res) => {
  try {
    const saved = upsertHsEntry(req.body);
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '保存 HS 词条失败' });
  }
});

app.post('/api/hs/:id/use', requireAuth, (req, res) => {
  incrementHsUsage(String(req.params.id));
  res.json({ ok: true });
});

app.delete('/api/hs/:id', requireAuth, requireAdmin, (req, res) => {
  const ok = deleteHsEntry(String(req.params.id));
  if (!ok) return res.status(404).json({ error: '词条不存在' });
  res.json({ ok: true });
});

app.post('/api/hs/suggest', requireAuth, async (req, res) => {
  if (!enforceAiQuota(req, res)) return;
  try {
    const { query, direction } = req.body as { query: string; direction?: DeclarationDirection };
    if (!query?.trim()) return res.status(400).json({ error: '请输入商品描述或品名' });
    const settings = getSettings();
    const result = await suggestHsWithAi(settings.ai, query, direction || 'import');
    recordAiUsage(req.authUser!.id, 'hs_suggest', result.mode);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI 归类推荐失败' });
  }
});

// ==========================================
// 系统设置 & AI 连通测试（普通学员只读脱敏版，仅管理员可修改）
// ==========================================
app.get('/api/settings', requireAuth, (req, res) => {
  res.json(getSettingsForUser(req.authUser!));
});

app.put('/api/settings', requireAuth, requireAdmin, (req, res) => {
  saveSettings(req.body as AppSettings);
  res.json(getSettingsForUser(req.authUser!));
});

app.post('/api/settings/test-ai', requireAuth, requireAdmin, async (req, res) => {
  const ai = req.body?.ai || getSettings().ai;
  const result = await testAiConnection(ai);
  res.json(result);
});

// 生产构建时托管前端静态文件
const distWebDir = path.resolve(process.cwd(), 'dist/web');
if (fs.existsSync(distWebDir)) {
  app.use(express.static(distWebDir));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/uploads')) {
      return res.sendFile(path.join(distWebDir, 'index.html'));
    }
    next();
  });
}

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, HOST, () => {
    console.log(`[通关助手] 服务已启动: http://${HOST}:${PORT}`);
  });
}

export { app };

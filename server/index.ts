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
  UploadedAttachment,
} from '../shared/types/index.js';
import { runDeclarationAudit } from '../shared/rules/auditEngine.js';
import { calculateDeclarationTaxes } from '../shared/tax/taxCalculator.js';
import {
  deleteDeclaration,
  deleteHsEntry,
  duplicateDeclaration,
  getDeclarationById,
  getSettings,
  incrementHsUsage,
  listDeclarations,
  saveDeclaration,
  saveSettings,
  searchHsLibrary,
  UPLOADS_DIR,
  upsertHsEntry,
} from './db/database.js';
import { parseUploadedFile } from './services/parser/fileParser.js';
import {
  deepAuditWithAi,
  extractDocumentWithAi,
  suggestHsWithAi,
  testAiConnection,
} from './services/ai/aiService.js';
import { exportDeclarationExcel } from './services/exporter/excelExporter.js';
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

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '15mb' }));
app.use(attachAuthContext);
app.use('/uploads', express.static(UPLOADS_DIR));
app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/training', trainingRouter);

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
      transportMode: body.transportMode || '水路运输',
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

// ==========================================
// 审单与税费计算
// ==========================================
app.post('/api/audit/rules', requireAuth, (req, res) => {
  const dec = req.body as Declaration;
  const report = runDeclarationAudit(dec);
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

    const parsed = await parseUploadedFile(req.file.path, originalName, req.file.mimetype);
    const settings = getSettings();
    const extraction = await extractDocumentWithAi(settings.ai, parsed, direction, docType);
    recordAiUsage(req.authUser!.id, 'document_extract', extraction.mode);

    res.json({
      attachment,
      parsedPreview: parsed.extractedText.slice(0, 3000),
      extraction,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '单据解析失败' });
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
// 单一窗口 Excel 导出
// ==========================================
app.post('/api/declarations/export/excel', requireAuth, async (req, res) => {
  try {
    const dec = req.body as Declaration;
    const buffer = await exportDeclarationExcel(dec);
    const fileName = encodeURIComponent(`报关单_${dec.internalNo || 'export'}_单一窗口模板.xlsx`);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '导出 Excel 失败' });
  }
});

// ==========================================
// HS 编码团队共享归类库 + AI 智能推荐
// ==========================================
app.get('/api/hs', requireAuth, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  res.json(searchHsLibrary(q));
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
  app.listen(PORT, '127.0.0.1', () => {
    console.log(`[通关助手] 本地后端服务已启动: http://127.0.0.1:${PORT}`);
  });
}

export { app };

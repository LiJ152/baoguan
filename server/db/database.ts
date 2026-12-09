import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  AppSettings,
  Declaration,
  DeclarationTemplate,
  DeclarationTemplateScope,
  HsImportCommitResult,
  HsImportItemInput,
  HsLibraryEntry,
} from '../../shared/types/index.js';
import {
  AbilityDimensionKey,
  AbilityDimensionScore,
  AbilityRadar,
  GradingReport,
  HsQuizAnswerSubmission,
  HsQuizGradeItem,
  HsQuizReport,
  LessonProgress,
  MistakeRecord,
  RecentSubmissionSummary,
  TrainingOverview,
} from '../../shared/types/training.js';
import { TRAINING_LESSONS } from '../../shared/training/lessons.js';
import { getHsQuizQuestionById } from '../../shared/training/hsQuizBank.js';
import {
  INITIAL_DECLARATIONS,
  INITIAL_HS_LIBRARY,
  INITIAL_SETTINGS,
} from './seedData.js';

export const DEFAULT_ADMIN_USER_ID = 'user-admin';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'customs.db');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA busy_timeout = 5000;');
try {
  db.exec('PRAGMA journal_mode = WAL;');
} catch {
  // 忽略并发初始化时的临时锁竞争，busy_timeout 会兜底后续读写
}

function tableHasColumn(tableName: string, columnName: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === columnName);
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      email TEXT DEFAULT '',
      department TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'learner',
      status TEXT NOT NULL DEFAULT 'active',
      password_hash TEXT NOT NULL,
      avatar_color TEXT NOT NULL DEFAULT '#2563eb',
      ai_daily_limit INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      user_agent TEXT DEFAULT '',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      action TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'live_ai',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS declarations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'user-admin',
      internal_no TEXT NOT NULL,
      direction TEXT NOT NULL,
      status TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hs_library (
      id TEXT PRIMARY KEY,
      hs_code TEXT NOT NULL,
      name TEXT NOT NULL,
      en_name TEXT DEFAULT '',
      keywords TEXT DEFAULT '',
      mfn_duty_rate REAL DEFAULT 0,
      general_duty_rate REAL DEFAULT 0,
      vat_rate REAL DEFAULT 13,
      consumption_tax_rate REAL DEFAULT 0,
      regulatory_conditions TEXT DEFAULT '',
      quarantine_categories TEXT DEFAULT '',
      legal_unit1 TEXT DEFAULT '千克',
      legal_unit2 TEXT DEFAULT '',
      declaration_elements TEXT DEFAULT '[]',
      risk_tips TEXT DEFAULT '',
      usage_count INTEGER DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS training_progress (
      user_id TEXT NOT NULL DEFAULT 'user-admin',
      lesson_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'not_started',
      best_score INTEGER DEFAULT 0,
      stars INTEGER DEFAULT 0,
      attempts INTEGER DEFAULT 0,
      draft_payload TEXT,
      last_practiced_at TEXT,
      PRIMARY KEY (user_id, lesson_id)
    );

    CREATE TABLE IF NOT EXISTS training_submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'user-admin',
      lesson_id TEXT NOT NULL,
      is_random_drill INTEGER DEFAULT 0,
      score INTEGER NOT NULL,
      stars INTEGER NOT NULL,
      passed INTEGER NOT NULL,
      report_json TEXT NOT NULL,
      submitted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mistake_book (
      user_id TEXT NOT NULL DEFAULT 'user-admin',
      id TEXT NOT NULL,
      rule_code TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      lesson_title TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      suggestion TEXT NOT NULL,
      wrong_count INTEGER DEFAULT 1,
      mastered INTEGER DEFAULT 0,
      last_wrong_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id)
    );

    CREATE TABLE IF NOT EXISTS hs_quiz_attempts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'user-admin',
      question_id TEXT NOT NULL,
      topic TEXT NOT NULL,
      selected_hs TEXT NOT NULL,
      correct_hs TEXT NOT NULL,
      is_correct INTEGER NOT NULL,
      answered_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS declaration_templates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'user-admin',
      scope TEXT NOT NULL DEFAULT 'personal',
      name TEXT NOT NULL,
      direction TEXT NOT NULL,
      customer_tag TEXT DEFAULT '',
      note TEXT DEFAULT '',
      template_payload TEXT NOT NULL,
      usage_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS upload_owners (
      stored_name TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // 平滑迁移老单用户库到多用户隔离结构（历史数据零丢失，全部自动归属首个管理员账号）
  if (!tableHasColumn('declarations', 'user_id')) {
    db.exec(`ALTER TABLE declarations ADD COLUMN user_id TEXT NOT NULL DEFAULT 'user-admin'`);
  }
  if (!tableHasColumn('training_submissions', 'user_id')) {
    db.exec(`ALTER TABLE training_submissions ADD COLUMN user_id TEXT NOT NULL DEFAULT 'user-admin'`);
  }
  if (!tableHasColumn('hs_quiz_attempts', 'user_id')) {
    db.exec(`ALTER TABLE hs_quiz_attempts ADD COLUMN user_id TEXT NOT NULL DEFAULT 'user-admin'`);
  }
  if (!tableHasColumn('training_progress', 'user_id')) {
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE training_progress_v2 (
        user_id TEXT NOT NULL DEFAULT 'user-admin',
        lesson_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'not_started',
        best_score INTEGER DEFAULT 0,
        stars INTEGER DEFAULT 0,
        attempts INTEGER DEFAULT 0,
        draft_payload TEXT,
        last_practiced_at TEXT,
        PRIMARY KEY (user_id, lesson_id)
      );
      INSERT INTO training_progress_v2 (user_id, lesson_id, status, best_score, stars, attempts, draft_payload, last_practiced_at)
      SELECT 'user-admin', lesson_id, status, best_score, stars, attempts, draft_payload, last_practiced_at
      FROM training_progress;
      DROP TABLE training_progress;
      ALTER TABLE training_progress_v2 RENAME TO training_progress;
      COMMIT;
    `);
  }
  if (!tableHasColumn('mistake_book', 'user_id')) {
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE mistake_book_v2 (
        user_id TEXT NOT NULL DEFAULT 'user-admin',
        id TEXT NOT NULL,
        rule_code TEXT NOT NULL,
        lesson_id TEXT NOT NULL,
        lesson_title TEXT NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        detail TEXT NOT NULL,
        suggestion TEXT NOT NULL,
        wrong_count INTEGER DEFAULT 1,
        mastered INTEGER DEFAULT 0,
        last_wrong_at TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      INSERT INTO mistake_book_v2 (user_id, id, rule_code, lesson_id, lesson_title, category, title, detail, suggestion, wrong_count, mastered, last_wrong_at)
      SELECT 'user-admin', id, rule_code, lesson_id, lesson_title, category, title, detail, suggestion, wrong_count, mastered, last_wrong_at
      FROM mistake_book;
      DROP TABLE mistake_book;
      ALTER TABLE mistake_book_v2 RENAME TO mistake_book;
      COMMIT;
    `);
  }

  // 幂等扩充 hs_library 熟手历史沉淀字段（不丢老数据）
  if (!tableHasColumn('hs_library', 'default_spec_model')) {
    db.exec("ALTER TABLE hs_library ADD COLUMN default_spec_model TEXT DEFAULT ''");
  }
  if (!tableHasColumn('hs_library', 'last_unit_price')) {
    db.exec('ALTER TABLE hs_library ADD COLUMN last_unit_price REAL DEFAULT 0');
  }
  if (!tableHasColumn('hs_library', 'last_currency')) {
    db.exec("ALTER TABLE hs_library ADD COLUMN last_currency TEXT DEFAULT 'USD'");
  }
  if (!tableHasColumn('hs_library', 'export_rebate_rate')) {
    db.exec('ALTER TABLE hs_library ADD COLUMN export_rebate_rate REAL');
  }
  if (!tableHasColumn('hs_library', 'customer_tag')) {
    db.exec("ALTER TABLE hs_library ADD COLUMN customer_tag TEXT DEFAULT ''");
  }

  // 创建核心查询索引
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON user_sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_user_time ON ai_usage_logs(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_declarations_user ON declarations(user_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_submissions_user ON training_submissions(user_id, submitted_at);
    CREATE INDEX IF NOT EXISTS idx_mistakes_user ON mistake_book(user_id, mastered, last_wrong_at);
    CREATE INDEX IF NOT EXISTS idx_hs_quiz_user ON hs_quiz_attempts(user_id, answered_at);
    CREATE INDEX IF NOT EXISTS idx_templates_user_scope ON declaration_templates(scope, user_id, usage_count);
  `);

  // 首次启动写入默认配置与演示种子数据
  const settingsRow = db.prepare('SELECT key FROM app_settings WHERE key = ?').get('main');
  if (!settingsRow) {
    saveSettings(INITIAL_SETTINGS);
  }

  // 幂等补种主流行业常用 HS 编码库：仅补齐库中尚不存在的编码，绝不覆盖用户已有修改或使用次数
  const existingHsRows = db.prepare('SELECT hs_code FROM hs_library').all() as Array<{
    hs_code: string;
  }>;
  const existingHsSet = new Set(existingHsRows.map((r) => String(r.hs_code)));
  const missingHs = INITIAL_HS_LIBRARY.filter((e) => !existingHsSet.has(e.hsCode));
  if (missingHs.length > 0) {
    db.exec('BEGIN TRANSACTION');
    try {
      for (const entry of missingHs) {
        upsertHsEntry(entry);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  const decCountRow = db.prepare('SELECT COUNT(*) as cnt FROM declarations').get() as { cnt: number };
  if (decCountRow.cnt === 0) {
    for (const dec of INITIAL_DECLARATIONS) {
      saveDeclaration(dec, DEFAULT_ADMIN_USER_ID);
    }
  }
}

export function listDeclarations(
  filter?: {
    direction?: string;
    status?: string;
    q?: string;
  },
  userId: string = DEFAULT_ADMIN_USER_ID
): Declaration[] {
  const rows = db
    .prepare('SELECT payload FROM declarations WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as Array<{ payload: string }>;
  let list = rows.map((r) => JSON.parse(r.payload) as Declaration);

  if (filter?.direction && filter.direction !== 'all') {
    list = list.filter((d) => d.direction === filter.direction);
  }
  if (filter?.status && filter.status !== 'all') {
    list = list.filter((d) => d.status === filter.status);
  }
  if (filter?.q?.trim()) {
    const kw = filter.q.trim().toLowerCase();
    list = list.filter(
      (d) =>
        d.internalNo.toLowerCase().includes(kw) ||
        d.blNo.toLowerCase().includes(kw) ||
        d.domesticConsignee.toLowerCase().includes(kw) ||
        d.overseasConsignor.toLowerCase().includes(kw) ||
        d.contractNo.toLowerCase().includes(kw) ||
        d.items.some(
          (it) =>
            it.name.toLowerCase().includes(kw) ||
            it.hsCode.toLowerCase().includes(kw)
        )
    );
  }
  return list;
}

export function getDeclarationById(
  id: string,
  userId: string = DEFAULT_ADMIN_USER_ID
): Declaration | null {
  const row = db
    .prepare('SELECT payload FROM declarations WHERE id = ? AND user_id = ?')
    .get(id, userId) as { payload: string } | undefined;
  return row ? (JSON.parse(row.payload) as Declaration) : null;
}

export function saveDeclaration(
  dec: Declaration,
  userId: string = DEFAULT_ADMIN_USER_ID
): Declaration {
  const now = new Date().toISOString();
  const normalized: Declaration = {
    ...dec,
    id: dec.id || `dec-${crypto.randomUUID().slice(0, 8)}`,
    createdAt: dec.createdAt || now,
    updatedAt: now,
    items: (dec.items || []).map((it, idx) => ({
      ...it,
      id: it.id || `item-${crypto.randomUUID().slice(0, 8)}`,
      itemNo: idx + 1,
    })),
    attachments: dec.attachments || [],
  };

  // 防止跨用户覆盖他人报关单
  const existingOwner = db
    .prepare('SELECT user_id FROM declarations WHERE id = ?')
    .get(normalized.id) as { user_id: string } | undefined;
  if (existingOwner && existingOwner.user_id !== userId) {
    throw new Error('无权修改其他用户的报关单');
  }

  db.prepare(
    `INSERT INTO declarations (id, user_id, internal_no, direction, status, payload, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       internal_no = excluded.internal_no,
       direction = excluded.direction,
       status = excluded.status,
       payload = excluded.payload,
       updated_at = excluded.updated_at`
  ).run(
    normalized.id,
    userId,
    normalized.internalNo,
    normalized.direction,
    normalized.status,
    JSON.stringify(normalized),
    normalized.createdAt,
    normalized.updatedAt
  );

  return normalized;
}

export function recordUploadOwner(storedName: string, userId: string): void {
  const safeName = path.basename(String(storedName || ''));
  if (!safeName) return;
  db.prepare(
    `INSERT INTO upload_owners (stored_name, user_id, created_at)
     VALUES (?, ?, ?)
     ON CONFLICT(stored_name) DO UPDATE SET user_id = excluded.user_id`
  ).run(safeName, userId, new Date().toISOString());
}

/**
 * 校验当前登录用户是否有权读取指定上传单据附件：
 * - 管理员放行
 * - 普通用户须为该附件上传者本人，或附件归属其名下报关单
 */
export function canUserAccessUpload(
  storedName: string,
  userId: string,
  isAdmin: boolean
): boolean {
  const safeName = path.basename(String(storedName || ''));
  if (!safeName || safeName !== storedName) return false;
  if (isAdmin) return true;

  const ownerRow = db
    .prepare('SELECT user_id FROM upload_owners WHERE stored_name = ?')
    .get(safeName) as { user_id: string } | undefined;
  if (ownerRow) {
    return ownerRow.user_id === userId;
  }

  // 兼容升级前的老附件：回查用户自己名下的报关单 JSON 中是否引用了该附件
  const decRows = db
    .prepare('SELECT payload FROM declarations WHERE user_id = ?')
    .all(userId) as Array<{ payload: string }>;
  return decRows.some((r) => r.payload.includes(safeName));
}

function cleanupOrphanUploads(storedNames: string[]): void {
  if (storedNames.length === 0) return;
  const remainingPayloads = db
    .prepare('SELECT payload FROM declarations')
    .all() as Array<{ payload: string }>;

  for (const rawName of storedNames) {
    const safeName = path.basename(String(rawName || ''));
    if (!safeName) continue;
    const stillReferenced = remainingPayloads.some((r) => r.payload.includes(safeName));
    if (stillReferenced) continue;
    db.prepare('DELETE FROM upload_owners WHERE stored_name = ?').run(safeName);
    const fullPath = path.join(UPLOADS_DIR, safeName);
    try {
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    } catch {
      // 忽略文件系统占用错误，不影响删单主流程
    }
  }
}

export function deleteDeclaration(
  id: string,
  userId: string = DEFAULT_ADMIN_USER_ID
): boolean {
  const existing = getDeclarationById(id, userId);
  const result = db
    .prepare('DELETE FROM declarations WHERE id = ? AND user_id = ?')
    .run(id, userId);
  const deleted = Number(result.changes) > 0;
  if (deleted && existing?.attachments?.length) {
    const names = existing.attachments
      .map((a) => a.storedName)
      .filter((n): n is string => Boolean(n));
    cleanupOrphanUploads(names);
  }
  return deleted;
}

export function duplicateDeclaration(
  id: string,
  userId: string = DEFAULT_ADMIN_USER_ID
): Declaration | null {
  const orig = getDeclarationById(id, userId);
  if (!orig) return null;
  const now = new Date().toISOString();
  const prefix = orig.direction === 'import' ? 'IMP' : 'EXP';
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  const copy: Declaration = {
    ...orig,
    id: `dec-${crypto.randomUUID().slice(0, 8)}`,
    internalNo: `${prefix}-${new Date().getFullYear()}-${suffix}`,
    status: 'draft',
    blNo: '',
    declareDate: now.slice(0, 10),
    attachments: [],
    crossCheck: undefined,
    createdAt: now,
    updatedAt: now,
    items: orig.items.map((it, idx) => ({
      ...it,
      id: `item-${crypto.randomUUID().slice(0, 8)}`,
      itemNo: idx + 1,
    })),
  };
  return saveDeclaration(copy, userId);
}

// ==========================================
// HS 本地归类库管理
// ==========================================

function mapHsRow(r: Record<string, unknown>): HsLibraryEntry {
  return {
    id: String(r.id),
    hsCode: String(r.hs_code),
    name: String(r.name),
    enName: String(r.en_name || ''),
    keywords: String(r.keywords || ''),
    mfnDutyRate: Number(r.mfn_duty_rate || 0),
    generalDutyRate: Number(r.general_duty_rate || 0),
    vatRate: Number(r.vat_rate ?? 13),
    consumptionTaxRate: Number(r.consumption_tax_rate || 0),
    regulatoryConditions: String(r.regulatory_conditions || ''),
    quarantineCategories: String(r.quarantine_categories || ''),
    legalUnit1: String(r.legal_unit1 || '千克'),
    legalUnit2: String(r.legal_unit2 || ''),
    declarationElements: JSON.parse(String(r.declaration_elements || '[]')),
    defaultSpecModel: String(r.default_spec_model || ''),
    lastUnitPrice: Number(r.last_unit_price || 0) || undefined,
    lastCurrency: String(r.last_currency || '') || undefined,
    exportRebateRate:
      r.export_rebate_rate !== null && r.export_rebate_rate !== undefined
        ? Number(r.export_rebate_rate)
        : undefined,
    customerTag: String(r.customer_tag || ''),
    riskTips: String(r.risk_tips || ''),
    usageCount: Number(r.usage_count || 0),
    updatedAt: String(r.updated_at || ''),
  };
}

export function searchHsLibrary(q?: string): HsLibraryEntry[] {
  const rows = db
    .prepare('SELECT * FROM hs_library ORDER BY usage_count DESC, updated_at DESC')
    .all() as Record<string, unknown>[];
  const all = rows.map(mapHsRow);
  if (!q?.trim()) return all;
  const tokens = q.trim().toLowerCase().split(/\s+/);
  return all.filter((entry) => {
    const haystack = `${entry.hsCode} ${entry.name} ${entry.enName || ''} ${entry.keywords} ${entry.customerTag || ''}`.toLowerCase();
    return tokens.every((t) => haystack.includes(t));
  });
}

export function upsertHsEntry(entry: Partial<HsLibraryEntry> & { hsCode: string; name: string }): HsLibraryEntry {
  const now = new Date().toISOString();
  const id = entry.id || `hs-${crypto.randomUUID().slice(0, 8)}`;
  const normalized: HsLibraryEntry = {
    id,
    hsCode: entry.hsCode.replace(/\s+/g, ''),
    name: entry.name.trim(),
    enName: entry.enName?.trim() || '',
    keywords: entry.keywords?.trim() || '',
    mfnDutyRate: Number(entry.mfnDutyRate ?? 0),
    generalDutyRate: Number(entry.generalDutyRate ?? 0),
    vatRate: Number(entry.vatRate ?? 13),
    consumptionTaxRate: Number(entry.consumptionTaxRate ?? 0),
    regulatoryConditions: entry.regulatoryConditions?.trim() || '',
    quarantineCategories: entry.quarantineCategories?.trim() || '',
    legalUnit1: entry.legalUnit1?.trim() || '千克',
    legalUnit2: entry.legalUnit2?.trim() || '',
    declarationElements: Array.isArray(entry.declarationElements)
      ? entry.declarationElements
      : ['品牌类型', '出口享惠情况', '用途', '材质', '品牌(中文或外文名称)', '型号'],
    defaultSpecModel: entry.defaultSpecModel?.trim() || '',
    lastUnitPrice:
      typeof entry.lastUnitPrice === 'number' && entry.lastUnitPrice > 0
        ? entry.lastUnitPrice
        : undefined,
    lastCurrency: entry.lastCurrency?.trim().toUpperCase() || '',
    exportRebateRate:
      typeof entry.exportRebateRate === 'number' ? entry.exportRebateRate : undefined,
    customerTag: entry.customerTag?.trim() || '',
    riskTips: entry.riskTips?.trim() || '',
    usageCount: Number(entry.usageCount ?? 0),
    updatedAt: now,
  };

  db.prepare(
    `INSERT INTO hs_library (
      id, hs_code, name, en_name, keywords, mfn_duty_rate, general_duty_rate,
      vat_rate, consumption_tax_rate, regulatory_conditions, quarantine_categories,
      legal_unit1, legal_unit2, declaration_elements, default_spec_model,
      last_unit_price, last_currency, export_rebate_rate, customer_tag,
      risk_tips, usage_count, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      hs_code = excluded.hs_code,
      name = excluded.name,
      en_name = excluded.en_name,
      keywords = excluded.keywords,
      mfn_duty_rate = excluded.mfn_duty_rate,
      general_duty_rate = excluded.general_duty_rate,
      vat_rate = excluded.vat_rate,
      consumption_tax_rate = excluded.consumption_tax_rate,
      regulatory_conditions = excluded.regulatory_conditions,
      quarantine_categories = excluded.quarantine_categories,
      legal_unit1 = excluded.legal_unit1,
      legal_unit2 = excluded.legal_unit2,
      declaration_elements = excluded.declaration_elements,
      default_spec_model = excluded.default_spec_model,
      last_unit_price = excluded.last_unit_price,
      last_currency = excluded.last_currency,
      export_rebate_rate = excluded.export_rebate_rate,
      customer_tag = excluded.customer_tag,
      risk_tips = excluded.risk_tips,
      usage_count = excluded.usage_count,
      updated_at = excluded.updated_at`
  ).run(
    normalized.id,
    normalized.hsCode,
    normalized.name,
    normalized.enName ?? '',
    normalized.keywords,
    normalized.mfnDutyRate,
    normalized.generalDutyRate,
    normalized.vatRate,
    normalized.consumptionTaxRate,
    normalized.regulatoryConditions,
    normalized.quarantineCategories,
    normalized.legalUnit1,
    normalized.legalUnit2 ?? '',
    JSON.stringify(normalized.declarationElements),
    normalized.defaultSpecModel ?? '',
    normalized.lastUnitPrice ?? 0,
    normalized.lastCurrency ?? '',
    normalized.exportRebateRate ?? null,
    normalized.customerTag ?? '',
    normalized.riskTips ?? '',
    normalized.usageCount,
    normalized.updatedAt
  );

  return normalized;
}

/**
 * 熟手核心沉淀引擎：将已审好/核准的真实报关单商品批量归档进公司共享品名库。
 * 下次再传同类货品时，优先 100% 复用公司历史核准的 10 位 HS 编码、规范申报要素与历史单价基线。
 */
export function archiveDeclarationToHsLibrary(declaration: Declaration): {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
} {
  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const customerTag = (declaration.overseasConsignor || '').trim().slice(0, 40);

  db.exec('BEGIN TRANSACTION');
  try {
    for (const item of declaration.items || []) {
      const cleanHs = String(item.hsCode || '').replace(/\D/g, '');
      const cleanName = String(item.name || '').trim();
      if (cleanHs.length < 8 || !cleanName) {
        skippedCount += 1;
        continue;
      }

      const existingRow = db
        .prepare(
          'SELECT * FROM hs_library WHERE hs_code = ? AND lower(trim(name)) = lower(trim(?)) LIMIT 1'
        )
        .get(cleanHs, cleanName) as Record<string, unknown> | undefined;

      const existing = existingRow ? mapHsRow(existingRow) : undefined;
      const mergedKeywords = Array.from(
        new Set(
          [
            ...(existing?.keywords || '').split(/[\s,，]+/),
            cleanName,
            item.enName || '',
            customerTag,
          ]
            .map((s) => s.trim())
            .filter(Boolean)
        )
      ).join(' ');

      upsertHsEntry({
        id: existing?.id,
        hsCode: cleanHs,
        name: cleanName,
        enName: item.enName?.trim() || existing?.enName || '',
        keywords: mergedKeywords,
        mfnDutyRate: item.mfnDutyRate ?? existing?.mfnDutyRate ?? 0,
        generalDutyRate: existing?.generalDutyRate ?? 0,
        vatRate: item.vatRate ?? existing?.vatRate ?? 13,
        consumptionTaxRate: item.consumptionTaxRate ?? existing?.consumptionTaxRate ?? 0,
        regulatoryConditions: item.regulatoryConditions || existing?.regulatoryConditions || '',
        quarantineCategories: item.quarantineCategories || existing?.quarantineCategories || '',
        legalUnit1: item.legalUnit1 || existing?.legalUnit1 || '千克',
        legalUnit2: item.legalUnit2 || existing?.legalUnit2 || '',
        declarationElements: existing?.declarationElements,
        defaultSpecModel: item.specModel?.trim() || existing?.defaultSpecModel || '',
        lastUnitPrice: Number(item.unitPrice) > 0 ? Number(item.unitPrice) : existing?.lastUnitPrice,
        lastCurrency: (item.currency || declaration.currency || existing?.lastCurrency || 'USD').toUpperCase(),
        exportRebateRate:
          typeof item.exportRebateRate === 'number'
            ? item.exportRebateRate
            : existing?.exportRebateRate,
        customerTag: customerTag || existing?.customerTag || '',
        riskTips: existing?.riskTips || '',
        usageCount: (existing?.usageCount || 0) + 1,
      });

      if (existing) updatedCount += 1;
      else createdCount += 1;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { createdCount, updatedCount, skippedCount };
}

export function incrementHsUsage(id: string): void {
  db.prepare('UPDATE hs_library SET usage_count = usage_count + 1 WHERE id = ?').run(id);
}

export function deleteHsEntry(id: string): boolean {
  const res = db.prepare('DELETE FROM hs_library WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

/**
 * 批量导入常用 HS 编码（事务原子写入，支持按 10 位 HS 编码跳过或覆盖更新）
 */
export function batchImportHsEntries(
  items: HsImportItemInput[],
  duplicateStrategy: 'skip' | 'overwrite' = 'skip'
): HsImportCommitResult {
  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  db.exec('BEGIN TRANSACTION');
  try {
    for (const item of items) {
      const cleanCode = String(item.hsCode || '').replace(/\D/g, '');
      const cleanName = String(item.name || '').trim();
      if (!/^\d{10}$/.test(cleanCode) || !cleanName) {
        skipped += 1;
        continue;
      }

      const existing = db
        .prepare('SELECT id, usage_count FROM hs_library WHERE hs_code = ? ORDER BY updated_at DESC LIMIT 1')
        .get(cleanCode) as { id: string; usage_count: number } | undefined;

      if (existing) {
        if (duplicateStrategy === 'overwrite') {
          upsertHsEntry({
            ...item,
            id: existing.id,
            hsCode: cleanCode,
            name: cleanName,
            usageCount: Number(existing.usage_count || 0),
          });
          updated += 1;
        } else {
          skipped += 1;
        }
      } else {
        upsertHsEntry({
          ...item,
          hsCode: cleanCode,
          name: cleanName,
          usageCount: 0,
        });
        inserted += 1;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    inserted,
    updated,
    skipped,
    totalProcessed: inserted + updated + skipped,
  };
}

// ==========================================
// 常用客户 / 业务单据模板（老客户 30 秒复单）
// ==========================================

/**
 * 将真实报关单清洗为干净的复用模板：
 * 保留稳定的企业/口岸/国别/商品骨架，自动清空提单号、船名航次、合同号、集装箱号、日期、件重、运保费与历史附件
 */
export function sanitizeDeclarationForTemplate(dec: Declaration): Declaration {
  return {
    ...dec,
    id: '',
    internalNo: '',
    status: 'draft',
    importExportDate: '',
    declareDate: '',
    vesselName: '',
    blNo: '',
    contractNo: '',
    containerNo: '',
    packages: 0,
    grossWeight: 0,
    netWeight: 0,
    freight: 0,
    insurance: 0,
    otherFee: 0,
    attachments: [],
    crossCheck: undefined,
    items: (dec.items || []).map((it, idx) => ({
      ...it,
      id: `tpl-item-${idx + 1}`,
      itemNo: idx + 1,
      qty: 1,
      legalQty1: 1,
      legalQty2: it.legalUnit2 ? 0 : undefined,
      totalPrice: Number(it.unitPrice || 0),
      netWeight: 0,
      aiConfidence: undefined,
    })),
    createdAt: '',
    updatedAt: '',
  };
}

function mapTemplateRow(r: Record<string, unknown>): DeclarationTemplate {
  let payload: Partial<Declaration> = {};
  try {
    payload = JSON.parse(String(r.template_payload || '{}')) as Partial<Declaration>;
  } catch {
    payload = {};
  }
  return {
    id: String(r.id),
    userId: String(r.user_id),
    scope: (String(r.scope) === 'team' ? 'team' : 'personal') as DeclarationTemplateScope,
    name: String(r.name),
    direction: (String(r.direction) === 'export' ? 'export' : 'import') as Declaration['direction'],
    customerTag: String(r.customer_tag || ''),
    note: String(r.note || ''),
    itemCount: Array.isArray(payload.items) ? payload.items.length : 0,
    domesticConsignee: String(payload.domesticConsignee || ''),
    overseasConsignor: String(payload.overseasConsignor || ''),
    incoterm: (payload.incoterm || 'CIF') as Declaration['incoterm'],
    currency: String(payload.currency || 'USD'),
    usageCount: Number(r.usage_count || 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function listDeclarationTemplates(
  userId: string = DEFAULT_ADMIN_USER_ID
): DeclarationTemplate[] {
  const rows = db
    .prepare(
      `SELECT * FROM declaration_templates
       WHERE scope = 'team' OR user_id = ?
       ORDER BY CASE scope WHEN 'team' THEN 0 ELSE 1 END, usage_count DESC, updated_at DESC`
    )
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapTemplateRow);
}

export function createDeclarationTemplate(input: {
  userId: string;
  scope: DeclarationTemplateScope;
  name: string;
  note?: string;
  customerTag?: string;
  sourceDeclaration: Declaration;
}): DeclarationTemplate {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('请填写模板名称');

  const cleaned = sanitizeDeclarationForTemplate(input.sourceDeclaration);
  const id = `tpl-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const customerTag =
    String(input.customerTag || '').trim() ||
    cleaned.overseasConsignor ||
    cleaned.domesticConsignee ||
    '';

  db.prepare(
    `INSERT INTO declaration_templates (
      id, user_id, scope, name, direction, customer_tag, note,
      template_payload, usage_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    id,
    input.userId,
    input.scope === 'team' ? 'team' : 'personal',
    name.slice(0, 60),
    cleaned.direction,
    customerTag.slice(0, 60),
    String(input.note || '').trim().slice(0, 160),
    JSON.stringify(cleaned),
    now,
    now
  );

  const row = db.prepare('SELECT * FROM declaration_templates WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  return mapTemplateRow(row);
}

export function createDeclarationFromTemplate(
  templateId: string,
  userId: string = DEFAULT_ADMIN_USER_ID
): { declaration: Declaration; templateName: string } | null {
  const row = db
    .prepare(
      `SELECT * FROM declaration_templates WHERE id = ? AND (scope = 'team' OR user_id = ?)`
    )
    .get(templateId, userId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const tpl = JSON.parse(String(row.template_payload)) as Declaration;
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const prefix = tpl.direction === 'export' ? 'EXP' : 'IMP';
  const suffix = String(Math.floor(1000 + Math.random() * 9000));

  const fresh: Declaration = {
    ...tpl,
    id: `dec-${crypto.randomUUID().slice(0, 8)}`,
    internalNo: `${prefix}-${new Date().getFullYear()}-${suffix}`,
    status: 'draft',
    importExportDate: today,
    declareDate: today,
    blNo: '',
    vesselName: '',
    contractNo: '',
    containerNo: '',
    attachments: [],
    crossCheck: undefined,
    createdAt: now,
    updatedAt: now,
    items: (tpl.items || []).map((it, idx) => ({
      ...it,
      id: `item-${crypto.randomUUID().slice(0, 8)}`,
      itemNo: idx + 1,
    })),
  };

  const saved = saveDeclaration(fresh, userId);
  db.prepare(
    'UPDATE declaration_templates SET usage_count = usage_count + 1, updated_at = ? WHERE id = ?'
  ).run(now, templateId);

  return { declaration: saved, templateName: String(row.name) };
}

export function deleteDeclarationTemplate(
  templateId: string,
  userId: string,
  isAdmin: boolean
): boolean {
  const row = db
    .prepare('SELECT id, user_id, scope FROM declaration_templates WHERE id = ?')
    .get(templateId) as { id: string; user_id: string; scope: string } | undefined;
  if (!row) return false;
  if (row.scope === 'team' && !isAdmin) {
    throw new Error('仅管理员可删除团队共享模板');
  }
  if (row.scope !== 'team' && row.user_id !== userId) {
    throw new Error('无权删除其他用户的个人模板');
  }
  const res = db.prepare('DELETE FROM declaration_templates WHERE id = ?').run(templateId);
  return Number(res.changes) > 0;
}

// ==========================================
// 系统设置管理
// ==========================================

export function getSettings(): AppSettings {
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('main') as { value: string } | undefined;
  const defaultTeamPolicy = INITIAL_SETTINGS.teamPolicy || {
    allowSelfRegister: true,
    shareAiWithLearners: true,
    defaultDailyAiLimit: 30,
  };
  if (!row) {
    return {
      ...INITIAL_SETTINGS,
      teamPolicy: { ...defaultTeamPolicy },
      aiConfigured: Boolean(INITIAL_SETTINGS.ai.apiKey?.trim()),
    };
  }
  const parsed = JSON.parse(row.value) as Partial<AppSettings>;
  const mergedAi = { ...INITIAL_SETTINGS.ai, ...(parsed.ai || {}) };
  return {
    ...INITIAL_SETTINGS,
    ...parsed,
    ai: mergedAi,
    defaultCurrencyRates: {
      ...INITIAL_SETTINGS.defaultCurrencyRates,
      ...(parsed.defaultCurrencyRates || {}),
    },
    companyProfiles: parsed.companyProfiles || INITIAL_SETTINGS.companyProfiles,
    teamPolicy: {
      ...defaultTeamPolicy,
      ...(parsed.teamPolicy || {}),
    },
    aiConfigured: Boolean(mergedAi.apiKey?.trim()),
  };
}

export function saveSettings(settings: AppSettings): AppSettings {
  const now = new Date().toISOString();
  const cleaned: AppSettings = {
    ai: settings.ai,
    defaultCurrencyRates: settings.defaultCurrencyRates,
    defaultEntryPort: settings.defaultEntryPort,
    defaultDeclarePort: settings.defaultDeclarePort,
    companyProfiles: settings.companyProfiles || [],
    teamPolicy: settings.teamPolicy || {
      allowSelfRegister: true,
      shareAiWithLearners: true,
      defaultDailyAiLimit: 30,
    },
  };
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('main', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(JSON.stringify(cleaned), now);
  return getSettings();
}

// ==========================================
// 新手实训进度、交卷成绩与个人错题本（按 user_id 严格隔离）
// ==========================================

export function getLessonProgress(
  lessonId: string,
  userId: string = DEFAULT_ADMIN_USER_ID
): {
  progress: LessonProgress;
  draft: Declaration | null;
} {
  const row = db
    .prepare('SELECT * FROM training_progress WHERE user_id = ? AND lesson_id = ?')
    .get(userId, lessonId) as Record<string, unknown> | undefined;

  if (!row) {
    return {
      progress: {
        lessonId,
        status: 'not_started',
        bestScore: 0,
        stars: 0,
        attempts: 0,
      },
      draft: null,
    };
  }

  return {
    progress: {
      lessonId: String(row.lesson_id),
      status: String(row.status) as LessonProgress['status'],
      bestScore: Number(row.best_score || 0),
      stars: Number(row.stars || 0),
      attempts: Number(row.attempts || 0),
      lastPracticedAt: row.last_practiced_at ? String(row.last_practiced_at) : undefined,
    },
    draft: row.draft_payload ? (JSON.parse(String(row.draft_payload)) as Declaration) : null,
  };
}

export function saveLessonDraft(
  lessonId: string,
  declaration: Declaration,
  userId: string = DEFAULT_ADMIN_USER_ID
): void {
  const now = new Date().toISOString();
  const existing = getLessonProgress(lessonId, userId).progress;
  const nextStatus = existing.status === 'passed' ? 'passed' : 'in_progress';
  db.prepare(
    `INSERT INTO training_progress (user_id, lesson_id, status, best_score, stars, attempts, draft_payload, last_practiced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, lesson_id) DO UPDATE SET
       status = excluded.status,
       draft_payload = excluded.draft_payload,
       last_practiced_at = excluded.last_practiced_at`
  ).run(
    userId,
    lessonId,
    nextStatus,
    existing.bestScore,
    existing.stars,
    existing.attempts,
    JSON.stringify(declaration),
    now
  );
}

export function resetLessonDraft(
  lessonId: string,
  userId: string = DEFAULT_ADMIN_USER_ID
): void {
  db.prepare(
    'UPDATE training_progress SET draft_payload = NULL WHERE user_id = ? AND lesson_id = ?'
  ).run(userId, lessonId);
}

export function recordTrainingSubmission(
  lessonId: string,
  lessonTitle: string,
  declaration: Declaration,
  report: GradingReport,
  isRandomDrill = false,
  userId: string = DEFAULT_ADMIN_USER_ID
): void {
  const now = new Date().toISOString();
  const subId = `sub-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(
    `INSERT INTO training_submissions (id, user_id, lesson_id, is_random_drill, score, stars, passed, report_json, submitted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    subId,
    userId,
    lessonId,
    isRandomDrill ? 1 : 0,
    report.score,
    report.stars,
    report.passed ? 1 : 0,
    JSON.stringify(report),
    now
  );

  // 更新固定关卡进度
  if (!isRandomDrill) {
    const existing = getLessonProgress(lessonId, userId).progress;
    const nextStatus: LessonProgress['status'] =
      existing.status === 'passed' || report.passed ? 'passed' : 'in_progress';
    const nextBest = Math.max(existing.bestScore, report.score);
    const nextStars = Math.max(existing.stars, report.stars);
    db.prepare(
      `INSERT INTO training_progress (user_id, lesson_id, status, best_score, stars, attempts, draft_payload, last_practiced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, lesson_id) DO UPDATE SET
         status = excluded.status,
         best_score = excluded.best_score,
         stars = excluded.stars,
         attempts = excluded.attempts,
         draft_payload = excluded.draft_payload,
         last_practiced_at = excluded.last_practiced_at`
    ).run(
      userId,
      lessonId,
      nextStatus,
      nextBest,
      nextStars,
      existing.attempts + 1,
      JSON.stringify(declaration),
      now
    );
  }

  // 把做错的考点自动记入个人错题本
  for (const cp of report.checkpointResults) {
    if (!cp.passed) {
      const mId = `m-${lessonId}-${cp.id}`;
      const detail = `你的填报：${cp.actualDisplay}；正确参考：${cp.expectedDisplay}。${cp.explanation}`;
      db.prepare(
        `INSERT INTO mistake_book (user_id, id, rule_code, lesson_id, lesson_title, category, title, detail, suggestion, wrong_count, mastered, last_wrong_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)
         ON CONFLICT(user_id, id) DO UPDATE SET
           detail = excluded.detail,
           wrong_count = mistake_book.wrong_count + 1,
           mastered = 0,
           last_wrong_at = excluded.last_wrong_at`
      ).run(
        userId,
        mId,
        cp.id,
        isRandomDrill ? 'random-drill' : lessonId,
        lessonTitle,
        cp.category,
        cp.title,
        detail,
        `现场后果：${cp.consequence}`,
        now
      );
    }
  }
}

export function listMistakes(userId: string = DEFAULT_ADMIN_USER_ID): MistakeRecord[] {
  const rows = db
    .prepare('SELECT * FROM mistake_book WHERE user_id = ? ORDER BY mastered ASC, last_wrong_at DESC')
    .all(userId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    ruleCode: String(r.rule_code),
    lessonId: String(r.lesson_id),
    lessonTitle: String(r.lesson_title),
    category: String(r.category),
    title: String(r.title),
    detail: String(r.detail),
    suggestion: String(r.suggestion),
    wrongCount: Number(r.wrong_count || 1),
    mastered: Boolean(r.mastered),
    lastWrongAt: String(r.last_wrong_at),
  }));
}

export function toggleMistakeMastered(
  id: string,
  userId: string = DEFAULT_ADMIN_USER_ID
): MistakeRecord | null {
  const row = db
    .prepare('SELECT * FROM mistake_book WHERE user_id = ? AND id = ?')
    .get(userId, id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const nextVal = row.mastered ? 0 : 1;
  db.prepare('UPDATE mistake_book SET mastered = ? WHERE user_id = ? AND id = ?').run(
    nextVal,
    userId,
    id
  );
  return listMistakes(userId).find((m) => m.id === id) || null;
}

export function listWrongHsQuizQuestionIds(userId: string = DEFAULT_ADMIN_USER_ID): string[] {
  const rows = db
    .prepare(
      `SELECT question_id FROM hs_quiz_attempts
       WHERE user_id = ? AND is_correct = 0
       GROUP BY question_id
       ORDER BY MAX(answered_at) DESC
       LIMIT 10`
    )
    .all(userId) as Array<{ question_id: string }>;
  return rows.map((r) => String(r.question_id));
}

export function recordHsQuizSubmission(
  answers: HsQuizAnswerSubmission[],
  userId: string = DEFAULT_ADMIN_USER_ID
): HsQuizReport {
  const now = new Date().toISOString();
  const items: HsQuizGradeItem[] = [];
  let correctCount = 0;
  let recordedMistakeCount = 0;

  for (const ans of answers) {
    const q = getHsQuizQuestionById(ans.questionId);
    if (!q) continue;
    const selected = String(ans.selectedHsCode || '').replace(/\s+/g, '');
    const isCorrect = selected === q.correctHsCode;
    if (isCorrect) correctCount += 1;

    const correctOpt = q.options.find((o) => o.hsCode === q.correctHsCode);

    db.prepare(
      `INSERT INTO hs_quiz_attempts (id, user_id, question_id, topic, selected_hs, correct_hs, is_correct, answered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `hsq-${crypto.randomUUID().slice(0, 8)}`,
      userId,
      q.id,
      q.topic,
      selected,
      q.correctHsCode,
      isCorrect ? 1 : 0,
      now
    );

    if (!isCorrect) {
      recordedMistakeCount += 1;
      const mId = `m-hsquiz-${q.id}`;
      const detail = `你的选择：${selected || '（未选）'}；正确编码：${q.correctHsCode}（${correctOpt?.name || q.cnSummary}）。${q.ruleExplain}`;
      db.prepare(
        `INSERT INTO mistake_book (user_id, id, rule_code, lesson_id, lesson_title, category, title, detail, suggestion, wrong_count, mastered, last_wrong_at)
         VALUES (?, ?, ?, 'hs-quiz', 'HS 商品归类快训', '规范申报', ?, ?, ?, 1, 0, ?)
         ON CONFLICT(user_id, id) DO UPDATE SET
           detail = excluded.detail,
           wrong_count = mistake_book.wrong_count + 1,
           mastered = 0,
           last_wrong_at = excluded.last_wrong_at`
      ).run(userId, mId, q.id, `HS归类：${q.cnSummary}`, detail, `${q.trapNote} ${q.regulatoryTip}`, now);
    }

    items.push({
      questionId: q.id,
      cnSummary: q.cnSummary,
      selectedHsCode: selected,
      correctHsCode: q.correctHsCode,
      correctName: correctOpt?.name || q.cnSummary,
      isCorrect,
      ruleExplain: q.ruleExplain,
      trapNote: q.trapNote,
      regulatoryTip: q.regulatoryTip,
    });
  }

  const total = items.length;
  const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
  const stars: 0 | 1 | 2 | 3 = accuracy >= 100 ? 3 : accuracy >= 80 ? 2 : accuracy >= 60 ? 1 : 0;

  return {
    total,
    correctCount,
    accuracy,
    stars,
    recordedMistakeCount,
    items,
  };
}

function mapCategoryToDimension(category: string): AbilityDimensionKey {
  if (/表头|看单|收发|提单|基础/.test(category)) return 'doc_reading';
  if (/单证|权重|金额|数量|核对/.test(category)) return 'cross_check';
  if (/运保|成交|税费|消费税|汇率/.test(category)) return 'incoterm_tax';
  if (/归类|规范|HS|要素/.test(category)) return 'hs_spec';
  return 'risk_compliance';
}

function computeAbilityRadar(userId: string = DEFAULT_ADMIN_USER_ID): AbilityRadar {
  const buckets: Record<AbilityDimensionKey, { earned: number; max: number; count: number }> = {
    doc_reading: { earned: 0, max: 0, count: 0 },
    cross_check: { earned: 0, max: 0, count: 0 },
    incoterm_tax: { earned: 0, max: 0, count: 0 },
    hs_spec: { earned: 0, max: 0, count: 0 },
    risk_compliance: { earned: 0, max: 0, count: 0 },
  };

  const subRows = db
    .prepare(
      'SELECT report_json FROM training_submissions WHERE user_id = ? ORDER BY submitted_at DESC LIMIT 40'
    )
    .all(userId) as Array<{ report_json: string }>;

  for (const row of subRows) {
    try {
      const report = JSON.parse(String(row.report_json)) as GradingReport;
      for (const cp of report.checkpointResults || []) {
        const dim = mapCategoryToDimension(cp.category || '');
        buckets[dim].earned += Number(cp.earnedScore || 0);
        buckets[dim].max += Number(cp.maxScore || 0);
        buckets[dim].count += 1;
      }
      // 审单红灯率计入风控合规维度
      const errCnt = (report.auditReport?.issues || []).filter((i) => i.severity === 'error').length;
      buckets.risk_compliance.earned += Math.max(0, 20 - errCnt * 6);
      buckets.risk_compliance.max += 20;
      buckets.risk_compliance.count += 1;
    } catch {
      // 忽略损坏 JSON
    }
  }

  // 把 HS 归类快训成绩并入「HS 归类与规范申报」维度
  const quizRow = db
    .prepare(
      'SELECT COUNT(*) as total, COALESCE(SUM(is_correct), 0) as correct FROM hs_quiz_attempts WHERE user_id = ?'
    )
    .get(userId) as { total: number; correct: number };
  const hsQuizAnswered = Number(quizRow.total || 0);
  const hsQuizCorrect = Number(quizRow.correct || 0);
  const hsQuizAccuracy = hsQuizAnswered > 0 ? Math.round((hsQuizCorrect / hsQuizAnswered) * 100) : 0;

  if (hsQuizAnswered > 0) {
    buckets.hs_spec.earned += hsQuizCorrect * 15;
    buckets.hs_spec.max += hsQuizAnswered * 15;
    buckets.hs_spec.count += hsQuizAnswered;
  }

  const meta: Array<{
    key: AbilityDimensionKey;
    label: string;
    shortLabel: string;
    tip: string;
    actionType: 'hs_quiz' | 'random_drill';
    focusCategory: string;
  }> = [
    {
      key: 'doc_reading',
      label: '看单录单',
      shortLabel: '看单',
      tip: '从英文商业发票/提单快速准确提取单号、收发方与国别',
      actionType: 'random_drill',
      focusCategory: '单证一致',
    },
    {
      key: 'cross_check',
      label: '单单核对',
      shortLabel: '核对',
      tip: '核查毛净重逻辑、单价×数量=总价及三单一致性',
      actionType: 'random_drill',
      focusCategory: '权重校验',
    },
    {
      key: 'incoterm_tax',
      label: '运保与税费',
      shortLabel: '运保税',
      tip: '熟练运用 FOB/CIF/CFR 运保费申报与消费税/关税规则',
      actionType: 'random_drill',
      focusCategory: '成交运保',
    },
    {
      key: 'hs_spec',
      label: 'HS 归类与申报',
      shortLabel: 'HS归类',
      tip: '10 位 HS 编码归类判断与规范申报要素拼装',
      actionType: 'hs_quiz',
      focusCategory: '规范申报',
    },
    {
      key: 'risk_compliance',
      label: '风控与合规',
      shortLabel: '风控',
      tip: '识别 IPPC 木箱、锂电池危包、品牌授权、旧机电与三项确认',
      actionType: 'random_drill',
      focusCategory: '查验风险',
    },
  ];

  const dimensions: AbilityDimensionScore[] = meta.map((m) => {
    const b = buckets[m.key];
    // 未练习过给基础起跑分 20（让雷达图有清晰轮廓且明确提示待点亮）
    const score = b.max > 0 ? Math.round((b.earned / b.max) * 100) : 20;
    return {
      key: m.key,
      label: m.label,
      shortLabel: m.shortLabel,
      score,
      sampleCount: b.count,
      tip: m.tip,
    };
  });

  // 找最弱项（优先找已有样本中分数最低的；全都没样本时默认推荐 HS 归类或看单）
  const sorted = [...dimensions].sort((a, b) => a.score - b.score || a.sampleCount - b.sampleCount);
  const weakest = sorted[0];
  const weakestMeta = meta.find((m) => m.key === weakest.key) || meta[3];

  const mistakeStats = db
    .prepare(
      'SELECT COUNT(*) as total, COALESCE(SUM(mastered), 0) as mastered FROM mistake_book WHERE user_id = ?'
    )
    .get(userId) as { total: number; mastered: number };
  const totalMistakes = Number(mistakeStats.total || 0);
  const masteredMistakes = Number(mistakeStats.mastered || 0);
  const mistakeMasteryRate =
    totalMistakes > 0 ? Math.round((masteredMistakes / totalMistakes) * 100) : 100;

  return {
    dimensions,
    weakestKey: weakest.key,
    weakestLabel: weakest.label,
    weakestActionType: weakestMeta.actionType,
    weakestFocusCategory: weakestMeta.focusCategory,
    mistakeMasteryRate,
    totalMistakes,
    masteredMistakes,
    hsQuizAnswered,
    hsQuizAccuracy,
  };
}

function listRecentSubmissions(
  limit = 5,
  userId: string = DEFAULT_ADMIN_USER_ID
): RecentSubmissionSummary[] {
  const rows = db
    .prepare(
      `SELECT id, lesson_id, is_random_drill, score, stars, passed, report_json, submitted_at
       FROM training_submissions
       WHERE user_id = ?
       ORDER BY submitted_at DESC
       LIMIT ?`
    )
    .all(userId, limit) as Array<Record<string, unknown>>;

  return rows.map((r) => {
    let lessonTitle = String(r.lesson_id);
    let elapsedSeconds: number | undefined;
    let receiptStatus: RecentSubmissionSummary['receiptStatus'];
    try {
      const rep = JSON.parse(String(r.report_json)) as GradingReport;
      lessonTitle = rep.lessonTitle || lessonTitle;
      elapsedSeconds = rep.elapsedSeconds;
      receiptStatus = rep.receipt?.status;
    } catch {
      // ignore
    }
    return {
      id: String(r.id),
      lessonId: String(r.lesson_id),
      lessonTitle,
      isRandomDrill: Boolean(r.is_random_drill),
      score: Number(r.score || 0),
      stars: Number(r.stars || 0),
      passed: Boolean(r.passed),
      elapsedSeconds,
      receiptStatus,
      submittedAt: String(r.submitted_at),
    };
  });
}

function computeStudyStreak(
  userId: string = DEFAULT_ADMIN_USER_ID
): { studyStreakDays: number; activeStudyDays: number } {
  const dateSet = new Set<string>();
  const subDates = db
    .prepare('SELECT substr(submitted_at, 1, 10) as d FROM training_submissions WHERE user_id = ?')
    .all(userId) as Array<{ d: string }>;
  const quizDates = db
    .prepare('SELECT substr(answered_at, 1, 10) as d FROM hs_quiz_attempts WHERE user_id = ?')
    .all(userId) as Array<{ d: string }>;

  for (const r of subDates) if (r.d) dateSet.add(String(r.d));
  for (const r of quizDates) if (r.d) dateSet.add(String(r.d));

  const activeStudyDays = dateSet.size;
  if (activeStudyDays === 0) return { studyStreakDays: 0, activeStudyDays: 0 };

  let streak = 0;
  const cursor = new Date();
  const fmt = (dt: Date) => dt.toISOString().slice(0, 10);
  if (!dateSet.has(fmt(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (dateSet.has(fmt(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { studyStreakDays: streak, activeStudyDays };
}

export interface LearningArchiveExport {
  version: 1;
  exportedAt: string;
  notice: string;
  trainingProgress: Record<string, unknown>[];
  trainingSubmissions: Record<string, unknown>[];
  mistakeBook: Record<string, unknown>[];
  hsQuizAttempts: Record<string, unknown>[];
  hsLibrary: HsLibraryEntry[];
  companyProfiles: AppSettings['companyProfiles'];
}

/**
 * 导出当前用户的跨电脑脱敏学习存档（严格剔除 AI API Key，保护密钥安全）
 */
export function exportLearningArchive(
  userId: string = DEFAULT_ADMIN_USER_ID
): LearningArchiveExport {
  const settings = getSettings();
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    notice: '通关学院个人脱敏学习存档（不含任何 AI API Key 与密码，可安全在设备间迁移）',
    trainingProgress: db
      .prepare(
        'SELECT lesson_id, status, best_score, stars, attempts, draft_payload, last_practiced_at FROM training_progress WHERE user_id = ?'
      )
      .all(userId) as Record<string, unknown>[],
    trainingSubmissions: db
      .prepare(
        'SELECT id, lesson_id, is_random_drill, score, stars, passed, report_json, submitted_at FROM training_submissions WHERE user_id = ? ORDER BY submitted_at DESC LIMIT 200'
      )
      .all(userId) as Record<string, unknown>[],
    mistakeBook: db
      .prepare(
        'SELECT id, rule_code, lesson_id, lesson_title, category, title, detail, suggestion, wrong_count, mastered, last_wrong_at FROM mistake_book WHERE user_id = ?'
      )
      .all(userId) as Record<string, unknown>[],
    hsQuizAttempts: db
      .prepare(
        'SELECT id, question_id, topic, selected_hs, correct_hs, is_correct, answered_at FROM hs_quiz_attempts WHERE user_id = ? ORDER BY answered_at DESC LIMIT 300'
      )
      .all(userId) as Record<string, unknown>[],
    hsLibrary: searchHsLibrary(''),
    companyProfiles: settings.companyProfiles || [],
  };
}

/**
 * 安全合并导入学习存档到当前用户账号下（保留当前电脑已配置的 AI API Key）
 */
export function importLearningArchive(
  archive: Partial<LearningArchiveExport>,
  userId: string = DEFAULT_ADMIN_USER_ID
): {
  progressCount: number;
  submissionCount: number;
  mistakeCount: number;
  hsCount: number;
} {
  let progressCount = 0;
  let submissionCount = 0;
  let mistakeCount = 0;
  let hsCount = 0;

  if (Array.isArray(archive.trainingProgress)) {
    const stmt = db.prepare(
      `INSERT INTO training_progress (user_id, lesson_id, status, best_score, stars, attempts, draft_payload, last_practiced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, lesson_id) DO UPDATE SET
         status = CASE WHEN training_progress.status = 'passed' OR excluded.status = 'passed' THEN 'passed' ELSE excluded.status END,
         best_score = MAX(training_progress.best_score, excluded.best_score),
         stars = MAX(training_progress.stars, excluded.stars),
         attempts = MAX(training_progress.attempts, excluded.attempts),
         last_practiced_at = COALESCE(excluded.last_practiced_at, training_progress.last_practiced_at)`
    );
    for (const r of archive.trainingProgress) {
      if (!r.lesson_id) continue;
      stmt.run(
        userId,
        String(r.lesson_id),
        String(r.status || 'in_progress'),
        Number(r.best_score || 0),
        Number(r.stars || 0),
        Number(r.attempts || 0),
        r.draft_payload ? String(r.draft_payload) : null,
        r.last_practiced_at ? String(r.last_practiced_at) : null
      );
      progressCount += 1;
    }
  }

  if (Array.isArray(archive.trainingSubmissions)) {
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO training_submissions (id, user_id, lesson_id, is_random_drill, score, stars, passed, report_json, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of archive.trainingSubmissions) {
      if (!r.id || !r.lesson_id) continue;
      const scopedId = `${userId.slice(0, 8)}-${String(r.id)}`;
      stmt.run(
        scopedId,
        userId,
        String(r.lesson_id),
        Number(r.is_random_drill || 0),
        Number(r.score || 0),
        Number(r.stars || 0),
        Number(r.passed || 0),
        String(r.report_json || '{}'),
        String(r.submitted_at || new Date().toISOString())
      );
      submissionCount += 1;
    }
  }

  if (Array.isArray(archive.mistakeBook)) {
    const stmt = db.prepare(
      `INSERT INTO mistake_book (user_id, id, rule_code, lesson_id, lesson_title, category, title, detail, suggestion, wrong_count, mastered, last_wrong_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET
         wrong_count = MAX(mistake_book.wrong_count, excluded.wrong_count),
         mastered = excluded.mastered,
         last_wrong_at = excluded.last_wrong_at`
    );
    for (const r of archive.mistakeBook) {
      if (!r.id || !r.title) continue;
      stmt.run(
        userId,
        String(r.id),
        String(r.rule_code || ''),
        String(r.lesson_id || ''),
        String(r.lesson_title || ''),
        String(r.category || ''),
        String(r.title || ''),
        String(r.detail || ''),
        String(r.suggestion || ''),
        Number(r.wrong_count || 1),
        Number(r.mastered || 0),
        String(r.last_wrong_at || new Date().toISOString())
      );
      mistakeCount += 1;
    }
  }

  if (Array.isArray(archive.hsQuizAttempts)) {
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO hs_quiz_attempts (id, user_id, question_id, topic, selected_hs, correct_hs, is_correct, answered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of archive.hsQuizAttempts) {
      if (!r.id || !r.question_id) continue;
      const scopedId = `${userId.slice(0, 8)}-${String(r.id)}`;
      stmt.run(
        scopedId,
        userId,
        String(r.question_id),
        String(r.topic || 'all'),
        String(r.selected_hs || ''),
        String(r.correct_hs || ''),
        Number(r.is_correct || 0),
        String(r.answered_at || new Date().toISOString())
      );
    }
  }

  if (Array.isArray(archive.hsLibrary)) {
    for (const entry of archive.hsLibrary) {
      if (entry?.hsCode && entry?.name) {
        upsertHsEntry(entry);
        hsCount += 1;
      }
    }
  }

  if (Array.isArray(archive.companyProfiles) && archive.companyProfiles.length > 0 && userId === DEFAULT_ADMIN_USER_ID) {
    const current = getSettings();
    const existingIds = new Set(current.companyProfiles.map((c) => c.id));
    const merged = [
      ...current.companyProfiles,
      ...archive.companyProfiles.filter((c) => c && c.id && !existingIds.has(c.id)),
    ];
    saveSettings({ ...current, companyProfiles: merged });
  }

  return { progressCount, submissionCount, mistakeCount, hsCount };
}

export function getTrainingOverview(userId: string = DEFAULT_ADMIN_USER_ID): TrainingOverview {
  const lessons = TRAINING_LESSONS.map((lesson) => ({
    id: lesson.id,
    order: lesson.order,
    title: lesson.title,
    subtitle: lesson.subtitle,
    difficulty: lesson.difficulty,
    estimatedMinutes: lesson.estimatedMinutes,
    mode: lesson.mode,
    tags: lesson.tags,
    passScore: lesson.passScore,
    progress: getLessonProgress(lesson.id, userId).progress,
  }));

  const passedCount = lessons.filter((l) => l.progress.status === 'passed').length;
  const totalLessons = lessons.length;
  const subStats = db
    .prepare(
      'SELECT COUNT(*) as cnt, COALESCE(AVG(score), 0) as avg_score FROM training_submissions WHERE user_id = ?'
    )
    .get(userId) as { cnt: number; avg_score: number };
  const unmasteredRow = db
    .prepare('SELECT COUNT(*) as cnt FROM mistake_book WHERE user_id = ? AND mastered = 0')
    .get(userId) as { cnt: number };

  let rankTitle = '报关小白';
  let rankLevel = 1;
  let nextRankTip = '完成前 2 关即可晋升「制单学徒」';
  if (passedCount >= totalLessons) {
    rankTitle = '出师通关达人';
    rankLevel = 5;
    nextRankTip = '全部 8 大阶梯实战关卡已通关！可领取电子结业证书';
  } else if (passedCount >= 6) {
    rankTitle = '高级关务专员';
    rankLevel = 4;
    nextRankTip = `还差 ${totalLessons - passedCount} 关即可全部出师，解锁电子结业证书`;
  } else if (passedCount >= 4) {
    rankTitle = '审单能手';
    rankLevel = 3;
    nextRankTip = `再通关 ${6 - passedCount} 关即可晋升「高级关务专员」`;
  } else if (passedCount >= 2) {
    rankTitle = '制单学徒';
    rankLevel = 2;
    nextRankTip = `再通关 ${4 - passedCount} 关即可晋升「审单能手」`;
  }

  const { studyStreakDays, activeStudyDays } = computeStudyStreak(userId);

  return {
    rankTitle,
    rankLevel,
    nextRankTip,
    passedCount,
    totalLessons,
    averageScore: Math.round(Number(subStats.avg_score || 0)),
    totalSubmissions: Number(subStats.cnt || 0),
    unmasteredMistakes: Number(unmasteredRow.cnt || 0),
    studyStreakDays,
    activeStudyDays,
    abilityRadar: computeAbilityRadar(userId),
    recentSubmissions: listRecentSubmissions(5, userId),
    lessons,
  };
}

initSchema();

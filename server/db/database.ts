import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  AppSettings,
  Declaration,
  HsLibraryEntry,
} from '../../shared/types/index.js';
import {
  GradingReport,
  LessonProgress,
  MistakeRecord,
  TrainingOverview,
} from '../../shared/types/training.js';
import { TRAINING_LESSONS } from '../../shared/training/lessons.js';
import {
  INITIAL_DECLARATIONS,
  INITIAL_HS_LIBRARY,
  INITIAL_SETTINGS,
} from './seedData.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'customs.db');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS declarations (
      id TEXT PRIMARY KEY,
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
      lesson_id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'not_started',
      best_score INTEGER DEFAULT 0,
      stars INTEGER DEFAULT 0,
      attempts INTEGER DEFAULT 0,
      draft_payload TEXT,
      last_practiced_at TEXT
    );

    CREATE TABLE IF NOT EXISTS training_submissions (
      id TEXT PRIMARY KEY,
      lesson_id TEXT NOT NULL,
      is_random_drill INTEGER DEFAULT 0,
      score INTEGER NOT NULL,
      stars INTEGER NOT NULL,
      passed INTEGER NOT NULL,
      report_json TEXT NOT NULL,
      submitted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mistake_book (
      id TEXT PRIMARY KEY,
      rule_code TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      lesson_title TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      suggestion TEXT NOT NULL,
      wrong_count INTEGER DEFAULT 1,
      mastered INTEGER DEFAULT 0,
      last_wrong_at TEXT NOT NULL
    );
  `);

  // 首次启动写入默认配置与演示种子数据
  const settingsRow = db.prepare('SELECT key FROM app_settings WHERE key = ?').get('main');
  if (!settingsRow) {
    saveSettings(INITIAL_SETTINGS);
  }

  const hsCountRow = db.prepare('SELECT COUNT(*) as cnt FROM hs_library').get() as { cnt: number };
  if (hsCountRow.cnt === 0) {
    for (const entry of INITIAL_HS_LIBRARY) {
      upsertHsEntry(entry);
    }
  }

  const decCountRow = db.prepare('SELECT COUNT(*) as cnt FROM declarations').get() as { cnt: number };
  if (decCountRow.cnt === 0) {
    for (const dec of INITIAL_DECLARATIONS) {
      saveDeclaration(dec);
    }
  }
}

export function listDeclarations(filter?: {
  direction?: string;
  status?: string;
  q?: string;
}): Declaration[] {
  const rows = db
    .prepare('SELECT payload FROM declarations ORDER BY updated_at DESC')
    .all() as Array<{ payload: string }>;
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

export function getDeclarationById(id: string): Declaration | null {
  const row = db
    .prepare('SELECT payload FROM declarations WHERE id = ?')
    .get(id) as { payload: string } | undefined;
  return row ? (JSON.parse(row.payload) as Declaration) : null;
}

export function saveDeclaration(dec: Declaration): Declaration {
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

  db.prepare(
    `INSERT INTO declarations (id, internal_no, direction, status, payload, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       internal_no = excluded.internal_no,
       direction = excluded.direction,
       status = excluded.status,
       payload = excluded.payload,
       updated_at = excluded.updated_at`
  ).run(
    normalized.id,
    normalized.internalNo,
    normalized.direction,
    normalized.status,
    JSON.stringify(normalized),
    normalized.createdAt,
    normalized.updatedAt
  );

  return normalized;
}

export function deleteDeclaration(id: string): boolean {
  const result = db.prepare('DELETE FROM declarations WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

export function duplicateDeclaration(id: string): Declaration | null {
  const orig = getDeclarationById(id);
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
  return saveDeclaration(copy);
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
    const haystack = `${entry.hsCode} ${entry.name} ${entry.enName || ''} ${entry.keywords}`.toLowerCase();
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
    riskTips: entry.riskTips?.trim() || '',
    usageCount: Number(entry.usageCount ?? 0),
    updatedAt: now,
  };

  db.prepare(
    `INSERT INTO hs_library (
      id, hs_code, name, en_name, keywords, mfn_duty_rate, general_duty_rate,
      vat_rate, consumption_tax_rate, regulatory_conditions, quarantine_categories,
      legal_unit1, legal_unit2, declaration_elements, risk_tips, usage_count, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    normalized.riskTips ?? '',
    normalized.usageCount,
    normalized.updatedAt
  );

  return normalized;
}

export function incrementHsUsage(id: string): void {
  db.prepare('UPDATE hs_library SET usage_count = usage_count + 1 WHERE id = ?').run(id);
}

export function deleteHsEntry(id: string): boolean {
  const res = db.prepare('DELETE FROM hs_library WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

// ==========================================
// 系统设置管理
// ==========================================

export function getSettings(): AppSettings {
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('main') as { value: string } | undefined;
  if (!row) return INITIAL_SETTINGS;
  const parsed = JSON.parse(row.value) as Partial<AppSettings>;
  return {
    ...INITIAL_SETTINGS,
    ...parsed,
    ai: { ...INITIAL_SETTINGS.ai, ...(parsed.ai || {}) },
    defaultCurrencyRates: {
      ...INITIAL_SETTINGS.defaultCurrencyRates,
      ...(parsed.defaultCurrencyRates || {}),
    },
    companyProfiles: parsed.companyProfiles || INITIAL_SETTINGS.companyProfiles,
  };
}

export function saveSettings(settings: AppSettings): AppSettings {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('main', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(JSON.stringify(settings), now);
  return settings;
}

// ==========================================
// 新手实训进度、交卷成绩与个人错题本
// ==========================================

export function getLessonProgress(lessonId: string): {
  progress: LessonProgress;
  draft: Declaration | null;
} {
  const row = db
    .prepare('SELECT * FROM training_progress WHERE lesson_id = ?')
    .get(lessonId) as Record<string, unknown> | undefined;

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

export function saveLessonDraft(lessonId: string, declaration: Declaration): void {
  const now = new Date().toISOString();
  const existing = getLessonProgress(lessonId).progress;
  const nextStatus = existing.status === 'passed' ? 'passed' : 'in_progress';
  db.prepare(
    `INSERT INTO training_progress (lesson_id, status, best_score, stars, attempts, draft_payload, last_practiced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(lesson_id) DO UPDATE SET
       status = excluded.status,
       draft_payload = excluded.draft_payload,
       last_practiced_at = excluded.last_practiced_at`
  ).run(
    lessonId,
    nextStatus,
    existing.bestScore,
    existing.stars,
    existing.attempts,
    JSON.stringify(declaration),
    now
  );
}

export function resetLessonDraft(lessonId: string): void {
  db.prepare('UPDATE training_progress SET draft_payload = NULL WHERE lesson_id = ?').run(lessonId);
}

export function recordTrainingSubmission(
  lessonId: string,
  lessonTitle: string,
  declaration: Declaration,
  report: GradingReport,
  isRandomDrill = false
): void {
  const now = new Date().toISOString();
  const subId = `sub-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(
    `INSERT INTO training_submissions (id, lesson_id, is_random_drill, score, stars, passed, report_json, submitted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    subId,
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
    const existing = getLessonProgress(lessonId).progress;
    const nextStatus: LessonProgress['status'] =
      existing.status === 'passed' || report.passed ? 'passed' : 'in_progress';
    const nextBest = Math.max(existing.bestScore, report.score);
    const nextStars = Math.max(existing.stars, report.stars);
    db.prepare(
      `INSERT INTO training_progress (lesson_id, status, best_score, stars, attempts, draft_payload, last_practiced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(lesson_id) DO UPDATE SET
         status = excluded.status,
         best_score = excluded.best_score,
         stars = excluded.stars,
         attempts = excluded.attempts,
         draft_payload = excluded.draft_payload,
         last_practiced_at = excluded.last_practiced_at`
    ).run(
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
        `INSERT INTO mistake_book (id, rule_code, lesson_id, lesson_title, category, title, detail, suggestion, wrong_count, mastered, last_wrong_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)
         ON CONFLICT(id) DO UPDATE SET
           detail = excluded.detail,
           wrong_count = mistake_book.wrong_count + 1,
           mastered = 0,
           last_wrong_at = excluded.last_wrong_at`
      ).run(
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

export function listMistakes(): MistakeRecord[] {
  const rows = db
    .prepare('SELECT * FROM mistake_book ORDER BY mastered ASC, last_wrong_at DESC')
    .all() as Record<string, unknown>[];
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

export function toggleMistakeMastered(id: string): MistakeRecord | null {
  const row = db.prepare('SELECT * FROM mistake_book WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const nextVal = row.mastered ? 0 : 1;
  db.prepare('UPDATE mistake_book SET mastered = ? WHERE id = ?').run(nextVal, id);
  return listMistakes().find((m) => m.id === id) || null;
}

export function getTrainingOverview(): TrainingOverview {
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
    progress: getLessonProgress(lesson.id).progress,
  }));

  const passedCount = lessons.filter((l) => l.progress.status === 'passed').length;
  const subStats = db
    .prepare('SELECT COUNT(*) as cnt, COALESCE(AVG(score), 0) as avg_score FROM training_submissions')
    .get() as { cnt: number; avg_score: number };
  const unmasteredRow = db
    .prepare('SELECT COUNT(*) as cnt FROM mistake_book WHERE mastered = 0')
    .get() as { cnt: number };

  let rankTitle = '报关小白';
  let rankLevel = 1;
  let nextRankTip = '完成第 1、2 关即可晋升「制单学徒」';
  if (passedCount >= 6) {
    rankTitle = '出师通关达人';
    rankLevel = 4;
    nextRankTip = '全部阶梯关卡已通关！可去自由制单练习或继续刷随机找茬巩固手感';
  } else if (passedCount >= 4) {
    rankTitle = '审单能手';
    rankLevel = 3;
    nextRankTip = `还差 ${6 - passedCount} 关即可完成出师大考，晋升「出师通关达人」`;
  } else if (passedCount >= 2) {
    rankTitle = '制单学徒';
    rankLevel = 2;
    nextRankTip = `再通关 ${4 - passedCount} 关即可晋升「审单能手」`;
  }

  return {
    rankTitle,
    rankLevel,
    nextRankTip,
    passedCount,
    totalLessons: lessons.length,
    averageScore: Math.round(Number(subStats.avg_score || 0)),
    totalSubmissions: Number(subStats.cnt || 0),
    unmasteredMistakes: Number(unmasteredRow.cnt || 0),
    lessons,
  };
}

initSchema();

import { Declaration } from '../types/index.js';
import {
  CheckpointResult,
  GradingReport,
  LessonCheckpoint,
  TrainingLesson,
} from '../types/training.js';
import { runDeclarationAudit } from '../rules/auditEngine.js';

function getFieldValue(dec: Declaration, fieldPath: string): unknown {
  if (fieldPath.startsWith('header.')) {
    const key = fieldPath.slice('header.'.length) as keyof Declaration;
    return dec[key];
  }
  const itemMatch = fieldPath.match(/^item\.(\d+)\.(.+)$/);
  if (itemMatch) {
    const idx = Number(itemMatch[1]);
    const prop = itemMatch[2] as keyof Declaration['items'][number];
    return dec.items?.[idx]?.[prop];
  }
  return undefined;
}

function evaluateCheckpoint(
  cp: LessonCheckpoint,
  dec: Declaration,
  auditErrorCodes: Set<string>
): CheckpointResult {
  const actual = getFieldValue(dec, cp.fieldPath);
  let passed = false;
  let actualDisplay = actual === undefined || actual === null || actual === '' ? '（未填）' : String(actual);
  let expectedDisplay =
    cp.expectedValue !== undefined
      ? String(cp.expectedValue)
      : cp.expectedAny?.join(' / ') || '符合海关规范';

  switch (cp.ruleType) {
    case 'exact_text': {
      const a = String(actual ?? '').trim().toUpperCase();
      const e = String(cp.expectedValue ?? '').trim().toUpperCase();
      passed = a === e && e.length > 0;
      break;
    }
    case 'hs_exact': {
      const a = String(actual ?? '').replace(/\s+/g, '');
      const e = String(cp.expectedValue ?? '').replace(/\s+/g, '');
      passed = a === e && /^\d{10}$/.test(a);
      break;
    }
    case 'contains_any': {
      const a = String(actual ?? '').toUpperCase();
      passed = (cp.expectedAny || []).some((kw) => a.includes(kw.toUpperCase()));
      break;
    }
    case 'number_close': {
      const aNum = Number(actual);
      const eNum = Number(cp.expectedValue);
      const tol = cp.tolerance ?? 0.05;
      passed = Number.isFinite(aNum) && Math.abs(aNum - eNum) <= tol;
      break;
    }
    case 'spec_valid': {
      const spec = String(actual ?? '').trim();
      const byteLen = new TextEncoder().encode(spec).length;
      const parts = spec.split('|').filter((p) => p.trim().length > 0);
      passed =
        spec.includes('|') &&
        parts.length >= 4 &&
        !/(^|\|)\s*(\||$)/.test(spec) &&
        byteLen <= 255;
      expectedDisplay = '含「|」分隔的至少 4 项完整规范要素，无空项且 ≤ 255 字节';
      break;
    }
    case 'no_audit_error_code': {
      const prefix = cp.forbiddenErrorCodePrefix || '';
      passed = ![...auditErrorCodes].some((code) => code.startsWith(prefix));
      actualDisplay = passed ? '已修复' : '仍存在红灯报错';
      expectedDisplay = '消除对应海关审单红灯';
      break;
    }
    case 'boolean_exact': {
      const aBool = Boolean(actual);
      const eBool = Boolean(cp.expectedValue);
      passed = aBool === eBool;
      actualDisplay = aBool ? '是' : '否';
      expectedDisplay = eBool ? '是' : '否';
      break;
    }
  }

  return {
    id: cp.id,
    title: cp.title,
    category: cp.category,
    fieldPath: cp.fieldPath,
    passed,
    earnedScore: passed ? cp.weight : 0,
    maxScore: cp.weight,
    actualDisplay,
    expectedDisplay,
    explanation: cp.explanation,
    consequence: cp.consequence,
  };
}

/**
 * 双轨制自动阅卷引擎：关卡专项考点校验 + 22 条海关硬规则体检
 */
export function gradeLessonSubmission(
  lesson: TrainingLesson,
  userDeclaration: Declaration
): GradingReport {
  const auditReport = runDeclarationAudit(userDeclaration);
  const auditErrorCodes = new Set(
    auditReport.issues.filter((i) => i.severity === 'error').map((i) => i.code)
  );

  const checkpointResults = lesson.checkpoints.map((cp) =>
    evaluateCheckpoint(cp, userDeclaration, auditErrorCodes)
  );

  const checkpointMaxScore = checkpointResults.reduce((s, r) => s + r.maxScore, 0) || 100;
  const checkpointScore = checkpointResults.reduce((s, r) => s + r.earnedScore, 0);

  // 基础分按考点得分折算为 100 分制
  const baseNormalized = Math.round((checkpointScore / checkpointMaxScore) * 100);

  // 额外硬规则红灯扣分（避免用户改对了考点却把其他正常栏位改崩）
  // 如果全部考点已满分且无红灯，直接 100 分；否则每个额外未消除红灯扣 6 分（最多扣 30 分）
  const failedCheckpointCount = checkpointResults.filter((r) => !r.passed).length;
  const extraErrors = Math.max(0, auditReport.errorCount - failedCheckpointCount);
  const auditPenalty = Math.min(30, extraErrors * 6);

  const score = Math.max(0, Math.min(100, baseNormalized - auditPenalty));
  const passed = score >= lesson.passScore && auditReport.errorCount === 0;

  let stars: 0 | 1 | 2 | 3 = 0;
  if (passed) {
    if (score >= 95) stars = 3;
    else if (score >= 85) stars = 2;
    else stars = 1;
  }

  const passedCpCount = checkpointResults.filter((r) => r.passed).length;
  let summaryText = '';
  if (passed && stars === 3) {
    summaryText = `太稳了！全部 ${passedCpCount}/${checkpointResults.length} 项核心考点过关且 0 阻断红灯，已达到一线熟手申报标准！`;
  } else if (passed) {
    summaryText = `恭喜通关！完成 ${passedCpCount}/${checkpointResults.length} 项考点，建议复盘扣分细节后再冲三星。`;
  } else if (auditReport.errorCount > 0 && failedCheckpointCount === 0) {
    summaryText = `核心考点已完成，但整单仍有 ${auditReport.errorCount} 项海关硬规则红灯未清除，修正后即可通关。`;
  } else {
    summaryText = `还有 ${failedCheckpointCount} 项核心考点未达标（另含 ${auditReport.errorCount} 项红灯），点击下方红叉项可直接跳到出错格子修正后重交！`;
  }

  return {
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    gradedAt: new Date().toISOString(),
    score,
    stars,
    passed,
    passScore: lesson.passScore,
    checkpointScore,
    checkpointMaxScore,
    auditPenalty,
    checkpointResults,
    auditReport,
    summaryText,
  };
}

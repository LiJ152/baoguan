import { describe, expect, it } from 'vitest';
import {
  CRISIS_SCENARIOS,
  CUSTOMS_FLOW_STEPS,
  TRADE_DOC_GLOSSARY,
  deriveAttachedDocsChecklist,
} from '../shared/training/learningLibrary.js';
import { getLessonById } from '../shared/training/lessons.js';
import { pickHsQuizQuestions } from '../shared/training/hsQuizBank.js';
import { exportLearningArchive } from '../server/db/database.js';

describe('4 大缺失拼图功能核心单测', () => {
  it('通关全景课包含完整进口 7 步与出口 7 步', () => {
    expect(CUSTOMS_FLOW_STEPS.import.length).toBe(7);
    expect(CUSTOMS_FLOW_STEPS.export.length).toBe(7);
    for (const s of [...CUSTOMS_FLOW_STEPS.import, ...CUSTOMS_FLOW_STEPS.export]) {
      expect(s.plainSummary.length).toBeGreaterThan(15);
      expect(s.keyDocs.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('外贸单证英文词典至少含 60 条高频词（含陆运六联单/CMR/H986）且结构完整', () => {
    expect(TRADE_DOC_GLOSSARY.length).toBeGreaterThanOrEqual(60);
    expect(TRADE_DOC_GLOSSARY.some((g) => g.abbr?.includes('IPPC'))).toBe(true);
    expect(TRADE_DOC_GLOSSARY.some((g) => g.abbr?.includes('RCEP'))).toBe(true);
    expect(TRADE_DOC_GLOSSARY.some((g) => g.abbr?.includes('CMR'))).toBe(true);
    expect(TRADE_DOC_GLOSSARY.some((g) => g.abbr?.includes('H986'))).toBe(true);
  });

  it('口岸突发应急演练包含 12 个场景（含陆运高频/高危）且每题均有唯一最佳选项和沟通话术', () => {
    expect(CRISIS_SCENARIOS.length).toBe(12);
    for (const sc of CRISIS_SCENARIOS) {
      const bestCount = sc.options.filter((o) => o.isBest).length;
      expect(bestCount).toBe(1);
      expect(sc.standardSteps.length).toBeGreaterThanOrEqual(3);
      expect(sc.clientScript.length).toBeGreaterThan(20);
    }
  });

  it('随附单证推导引擎可根据木箱/锂电池/RCEP/旧机电准确推导条件必传单证', () => {
    const l5 = getLessonById('lesson-5')!; // 红酒 + 天然木箱 IPPC + 监管 A
    const docs5 = deriveAttachedDocsChecklist(l5.initialDeclaration);
    expect(docs5.some((d) => d.code === 'IPPC')).toBe(true);
    expect(docs5.some((d) => d.code === 'CIQ-A')).toBe(true);

    const l6 = getLessonById('lesson-6')!; // 锂电池出口
    const docs6 = deriveAttachedDocsChecklist(l6.initialDeclaration);
    expect(docs6.some((d) => d.code === 'DG-PACK')).toBe(true);

    const l7 = getLessonById('lesson-7')!; // RCEP + CFR
    const docs7 = deriveAttachedDocsChecklist(l7.initialDeclaration);
    expect(docs7.some((d) => d.code === 'ORIGIN-CERT')).toBe(true);
    expect(docs7.some((d) => d.code === 'FEE-DOC')).toBe(true);

    const l8 = getLessonById('lesson-8')!; // 西门子品牌 + 旧机电
    const docs8 = deriveAttachedDocsChecklist(l8.initialDeclaration);
    expect(docs8.some((d) => d.code === 'CCIC')).toBe(true);
    expect(docs8.some((d) => d.code === 'IP-AUTH')).toBe(true);
  });

  it('学习存档导出严格脱敏，绝不包含任何 AI API Key', () => {
    const archive = exportLearningArchive();
    const raw = JSON.stringify(archive);
    expect(archive.version).toBe(1);
    expect(raw).not.toContain('apiKey');
    expect(raw).not.toContain('sk-');
  });

  it('HS 归类快训营抽题应随机打乱 A/B/C/D 选项，不固定全在 A 项', () => {
    const qs = pickHsQuizQuestions('all', 16);
    expect(qs.length).toBe(16);
    const correctPositions = qs.map((q) =>
      q.options.findIndex((opt) => opt.hsCode === q.correctHsCode)
    );
    expect(correctPositions.every((idx) => idx >= 0 && idx < 4)).toBe(true);
    // 16 道题独立洗牌后，正确答案索引集合应至少覆盖 2 个以上不同位置（绝不全是 0）
    expect(new Set(correctPositions).size).toBeGreaterThanOrEqual(2);
  });
});

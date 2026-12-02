import { describe, it, expect } from 'vitest';
import { TRAINING_LESSONS, getLessonById } from '../shared/training/lessons.js';
import { gradeLessonSubmission } from '../shared/training/gradingEngine.js';
import { generateRandomDrill } from '../shared/training/faultInjector.js';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('新手实训 6 大阶梯关卡与自动阅卷引擎', () => {
  it('应包含 6 个完整阶梯关卡，每关均具备仿真单据与考核点', () => {
    expect(TRAINING_LESSONS.length).toBe(6);
    for (const lesson of TRAINING_LESSONS) {
      expect(lesson.documents.length).toBeGreaterThanOrEqual(1);
      expect(lesson.checkpoints.length).toBeGreaterThanOrEqual(3);
      expect(lesson.objectives.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('第 2 关「三单找茬」：直接交卷必判不通过，修正全部 4 处错误后应获 100 分三星通关', () => {
    const lesson = getLessonById('lesson-2')!;
    const rawReport = gradeLessonSubmission(lesson, clone(lesson.initialDeclaration));
    expect(rawReport.passed).toBe(false);
    expect(rawReport.score).toBe(0);
    expect(rawReport.checkpointResults.every((c) => !c.passed)).toBe(true);

    const fixed = clone(lesson.initialDeclaration);
    fixed.blNo = 'COSU6391827450';
    fixed.packages = 12;
    fixed.grossWeight = 690;
    fixed.items[1].totalPrice = 6300;

    const passReport = gradeLessonSubmission(lesson, fixed);
    expect(passReport.passed).toBe(true);
    expect(passReport.score).toBe(100);
    expect(passReport.stars).toBe(3);
  });

  it('第 3 关「成交方式与运保费」：改 FOB 并补齐 850 运费与 0.3% 保费后应 100 分通关', () => {
    const lesson = getLessonById('lesson-3')!;
    const fixed = clone(lesson.initialDeclaration);
    fixed.incoterm = 'FOB';
    fixed.freight = 850;
    fixed.insurance = 0.3;

    const report = gradeLessonSubmission(lesson, fixed);
    expect(report.passed).toBe(true);
    expect(report.score).toBe(100);
    expect(report.stars).toBe(3);
  });

  it('随机错单找茬生成器应准确注入指定数量错误并被阅卷引擎 100% 检出', () => {
    const drill = generateRandomDrill(3);
    expect(drill.isRandomDrill).toBe(true);
    expect(drill.checkpoints.length).toBe(3);

    const report = gradeLessonSubmission(drill, clone(drill.initialDeclaration));
    expect(report.passed).toBe(false);
    const failedCount = report.checkpointResults.filter((c) => !c.passed).length;
    expect(failedCount).toBe(3);
  });
});

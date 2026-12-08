import { describe, it, expect } from 'vitest';
import {
  CUSTOMS_WORKFLOW_SCENARIOS,
  buildShuffledWorkflowQuiz,
} from '../shared/training/customsWorkflow.js';

describe('报关全流程实战沙盘 (customsWorkflow)', () => {
  it('覆盖陆运、海运、空运共 6 套进/出口场景，且陆运排在最前面', () => {
    expect(CUSTOMS_WORKFLOW_SCENARIOS.length).toBe(6);
    const ids = CUSTOMS_WORKFLOW_SCENARIOS.map((s) => s.id);
    expect(ids).toEqual([
      'land_import',
      'land_export',
      'sea_import',
      'air_import',
      'sea_export',
      'air_export',
    ]);

    for (const sc of CUSTOMS_WORKFLOW_SCENARIOS) {
      expect(sc.steps.length).toBe(7);
      sc.steps.forEach((step, idx) => {
        expect(step.stepNo).toBe(idx + 1);
        expect(step.title.trim().length).toBeGreaterThan(2);
        expect(step.timingBadge.trim().length).toBeGreaterThan(1);
        expect(step.checklist.length).toBeGreaterThanOrEqual(3);
        expect(step.requiredDocs.length).toBeGreaterThanOrEqual(1);
        expect(step.pitfall.trim().length).toBeGreaterThan(5);
        expect(step.commScript.trim().length).toBeGreaterThan(10);
      });
    }
  });

  it('全流程顺序通关小测洗牌函数保留全部 7 步且不保持原顺位', () => {
    for (const sc of CUSTOMS_WORKFLOW_SCENARIOS) {
      const shuffled = buildShuffledWorkflowQuiz(sc.id);
      expect(shuffled.length).toBe(7);
      const stepNos = shuffled.map((s) => s.stepNo).sort((a, b) => a - b);
      expect(stepNos).toEqual([1, 2, 3, 4, 5, 6, 7]);
      const isIdentity = shuffled.every((s, idx) => s.stepNo === idx + 1);
      expect(isIdentity).toBe(false);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { TRAINING_LESSONS, getLessonById } from '../shared/training/lessons.js';
import { gradeLessonSubmission } from '../shared/training/gradingEngine.js';
import { buildCustomsReceipt } from '../shared/training/customsReceipt.js';
import { HS_QUIZ_BANK, pickHsQuizQuestions } from '../shared/training/hsQuizBank.js';
import { generateRandomDrill } from '../shared/training/faultInjector.js';

describe('标杆级深度优化核心引擎测试', () => {
  it('已完整扩充至 8 大阶梯实战关卡且第 7、8 关标准作答可满分通关', () => {
    expect(TRAINING_LESSONS.length).toBe(8);

    // 第 7 关：CFR + RCEP + 价格三项确认
    const l7 = getLessonById('lesson-7')!;
    const dec7 = structuredClone(l7.initialDeclaration);
    dec7.freight = 0;
    dec7.insurance = 120;
    dec7.specialRelationshipConfirm = true;
    dec7.priceImpactConfirm = false;
    dec7.royaltyConfirm = false;
    dec7.marksAndRemarks = 'RCEP原产地证号 KR-RCEP-2026-09182';
    dec7.items[0].hsCode = '8482103000';

    const rep7 = gradeLessonSubmission(l7, dec7);
    expect(rep7.passed).toBe(true);
    expect(rep7.score).toBe(100);

    const receipt7 = buildCustomsReceipt(dec7, rep7, 145);
    expect(receipt7.status).toBe('released');
    expect(receipt7.taxBill).toBeDefined();
    expect(receipt7.taxBill!.totalTax).toBeGreaterThan(0);

    // 第 8 关：空运多品名 + 品牌授权 + 旧机电
    const l8 = getLessonById('lesson-8')!;
    const dec8 = structuredClone(l8.initialDeclaration);
    dec8.blNo = '020-77419208';
    dec8.netWeight = 230;
    dec8.freight = 1680;
    dec8.items[0].hsCode = '8537101100';
    dec8.items[1].hsCode = '9031499090';
    dec8.marksAndRemarks = '已备西门子品牌授权书及旧机电中检证 CCIC-DE-2026-5521';

    const rep8 = gradeLessonSubmission(l8, dec8);
    expect(rep8.passed).toBe(true);
    expect(rep8.score).toBe(100);

    // 含旧机电与西门子关键词，海关电子回执应触发「布控查验提示」而非盲目放行
    const receipt8 = buildCustomsReceipt(dec8, rep8, 220);
    expect(receipt8.status).toBe('inspection');
    expect(receipt8.taxBill).toBeDefined();
  });

  it('存在红灯错误或未及格时海关回执应返回退单通知书', () => {
    const l7 = getLessonById('lesson-7')!;
    const badDec = structuredClone(l7.initialDeclaration);
    const badRep = gradeLessonSubmission(l7, badDec);
    expect(badRep.passed).toBe(false);

    const receipt = buildCustomsReceipt(badDec, badRep, 80);
    expect(receipt.status).toBe('rejected');
    expect(receipt.stampText).toBe('退单整改');
    expect(receipt.efficiencyLabel).toContain('未通关');
    expect(receipt.actionItems.length).toBeGreaterThan(0);
  });

  it('HS 归类快训题库 16 道题全部格式合规且抽题优先级有效', () => {
    expect(HS_QUIZ_BANK.length).toBe(16);
    for (const q of HS_QUIZ_BANK) {
      expect(q.options.length).toBe(4);
      expect(/^\d{10}$/.test(q.correctHsCode)).toBe(true);
      expect(q.options.some((o) => o.hsCode === q.correctHsCode)).toBe(true);
      expect(q.ruleExplain.length).toBeGreaterThan(10);
    }

    const picked = pickHsQuizQuestions('all', 5, ['hsq-06', 'hsq-09']);
    expect(picked.length).toBe(5);
    const ids = picked.map((p) => p.id);
    expect(ids).toContain('hsq-06');
    expect(ids).toContain('hsq-09');
  });

  it('错单找茬支持按薄弱维度定向注入坑点', () => {
    const drill = generateRandomDrill(3, '成交运保');
    expect(drill.title).toContain('成交运保');
    expect(drill.checkpoints.some((c) => c.category === '成交运保')).toBe(true);
  });
});

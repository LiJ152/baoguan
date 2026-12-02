import { describe, expect, it } from 'vitest';
import { TRAINING_LESSONS } from '../shared/training/lessons.js';
import { matchDocumentTarget, sanitizeValueForField } from '../shared/training/docFieldMatcher.js';

describe('docFieldMatcher 单据联动映射与清洗', () => {
  it('第 1 关表头核心栏位能精准定位到对应单据和字段', () => {
    const l1 = TRAINING_LESSONS[0];

    const blTarget = matchDocumentTarget(l1.documents, 'header.blNo', 'import');
    expect(blTarget?.docId).toBe('l1-bl');
    expect(blTarget?.extractableValue).toBe('OOLU2719048820');

    const sellerTarget = matchDocumentTarget(l1.documents, 'header.overseasConsignor', 'import');
    expect(sellerTarget?.docId).toBe('l1-inv');
    expect(sellerTarget?.section).toBe('seller');
    expect(sellerTarget?.extractableValue).toBe('OSAKA PRECISION PLASTICS CO., LTD.');

    const gwTarget = matchDocumentTarget(l1.documents, 'header.grossWeight', 'import');
    expect(gwTarget?.docId).toBe('l1-bl');
    expect(gwTarget?.section).toBe('summary');
    expect(sanitizeValueForField('header.grossWeight', gwTarget!.extractableValue!)).toBe(412);

    const countryTarget = matchDocumentTarget(l1.documents, 'header.originOrDestCountry', 'import');
    expect(countryTarget?.docId).toBe('l1-bl');
    expect(sanitizeValueForField('header.originOrDestCountry', countryTarget!.extractableValue!)).toBe('日本');
  });

  it('第 3/5/6 关合并字段与特殊格式能够正确清洗', () => {
    expect(sanitizeValueForField('header.incoterm', 'CIF SHANGHAI')).toBe('CIF');
    expect(sanitizeValueForField('header.currency', 'EUR (欧元)')).toBe('EUR');
    expect(sanitizeValueForField('header.packages', '18 CARTONS (纸制或纤维板制盒/箱)')).toBe(18);
    expect(sanitizeValueForField('header.packageType', '12 PLYWOOD CASES (胶合板箱)')).toBe('再生木箱/胶合板箱');
    expect(sanitizeValueForField('header.grossWeight', '2,680 KG / 2,360 KG')).toBe(2680);
    expect(sanitizeValueForField('header.netWeight', '2,680 KG / 2,360 KG')).toBe(2360);
    expect(sanitizeValueForField('header.freight', 'USD 3,200 / USD 185')).toBe(3200);
    expect(sanitizeValueForField('header.insurance', 'USD 3,200 / USD 185')).toBe(185);
    expect(sanitizeValueForField('header.insurance', '未投保（按海关 0.3% 费率申报）')).toBe(0.3);
    expect(sanitizeValueForField('item.0.legalQty1', '2,000 瓶 = 1,500 升 (L)')).toBe(1500);
    expect(sanitizeValueForField('item.0.consumptionTaxRate', '关税 14% / 消费税 10% / 增值税 13% / 监管条件 A')).toBe(10);
    expect(sanitizeValueForField('item.0.regulatoryConditions', '关税 14% / 消费税 10% / 增值税 13% / 监管条件 A')).toBe('A');
  });

  it('出口单据境外收发货人自动匹配买方/收方', () => {
    const l6 = TRAINING_LESSONS[5];
    const buyerTarget = matchDocumentTarget(l6.documents, 'header.overseasConsignor', 'export');
    expect(buyerTarget?.section).toBe('buyer');
    expect(buyerTarget?.extractableValue).toContain('EUROGREEN');
  });
});

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  batchImportHsEntries,
  createDeclarationFromTemplate,
  createDeclarationTemplate,
  db,
  deleteDeclaration,
  deleteDeclarationTemplate,
  listDeclarationTemplates,
  sanitizeDeclarationForTemplate,
  searchHsLibrary,
} from '../server/db/database.js';
import {
  exportHsLibraryExcel,
  generateHsImportTemplateExcel,
  parseHsImportFile,
} from '../server/services/hs/hsExcelService.js';
import { createUser } from '../server/db/userStore.js';
import { INITIAL_DECLARATIONS, INITIAL_HS_LIBRARY } from '../server/db/seedData.js';
import {
  getTariffCatalogTotal,
  lookupTariffByHsCode,
  searchTariffCatalog,
} from '../server/db/tariffCatalog.js';
import { detectDocTypeFromContent } from '../server/services/parser/fileParser.js';

describe('HS 编码批量导入导出 & 常用客户模板复单专项单测', () => {
  const suffix = Date.now().toString(36).slice(-5);
  const tempFiles: string[] = [];
  const createdUserIds: string[] = [];
  const createdTemplateIds: string[] = [];
  const createdDecIds: string[] = [];
  const testHsCodeNew = '8479899991';
  const testHsCodeDup = '8501520000';
  const origDupRow = db
    .prepare('SELECT * FROM hs_library WHERE hs_code = ?')
    .get(testHsCodeDup) as Record<string, unknown> | undefined;

  afterAll(async () => {
    for (const f of tempFiles) {
      await fs.unlink(f).catch(() => {});
    }
    for (const id of createdDecIds) {
      db.prepare('DELETE FROM declarations WHERE id = ?').run(id);
    }
    for (const id of createdTemplateIds) {
      db.prepare('DELETE FROM declaration_templates WHERE id = ?').run(id);
    }
    for (const uid of createdUserIds) {
      db.prepare('DELETE FROM declaration_templates WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM declarations WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM users WHERE id = ?').run(uid);
    }
    db.prepare('DELETE FROM hs_library WHERE hs_code = ?').run(testHsCodeNew);
    if (origDupRow) {
      db.prepare(
        'UPDATE hs_library SET name = ?, mfn_duty_rate = ?, vat_rate = ?, declaration_elements = ?, risk_tips = ? WHERE id = ?'
      ).run(
        String(origDupRow.name),
        Number(origDupRow.mfn_duty_rate),
        Number(origDupRow.vat_rate),
        String(origDupRow.declaration_elements || '[]'),
        String(origDupRow.risk_tips || ''),
        String(origDupRow.id)
      );
    }
  });

  it('生成标准 HS 导入模板与导出完整 HS 库均为合法 XLSX 且可直接回读解析', async () => {
    const tplBuf = await generateHsImportTemplateExcel();
    expect(tplBuf.length).toBeGreaterThan(2000);
    expect(tplBuf.subarray(0, 2).toString('utf8')).toBe('PK');

    const tmpTpl = path.join(os.tmpdir(), `hs-tpl-${suffix}.xlsx`);
    await fs.writeFile(tmpTpl, tplBuf);
    tempFiles.push(tmpTpl);

    // 模板自带 2 行示例并自动跳过第 2 行填写说明
    const preview = await parseHsImportFile(tmpTpl, 'template.xlsx', searchHsLibrary(''));
    expect(preview.totalRows).toBe(2);
    expect(preview.validCount).toBe(2);
    expect(preview.errorCount).toBe(0);

    const exportBuf = await exportHsLibraryExcel(searchHsLibrary(''));
    expect(exportBuf.length).toBeGreaterThan(2000);
    expect(exportBuf.subarray(0, 2).toString('utf8')).toBe('PK');
  });

  it('HS CSV/Excel 解析支持中文别名表头、点号/百分比脏格式清洗、错误行精准定位与事务批量导入', async () => {
    const csvContent = [
      '税号,商品名称,关税率,增值税,第一单位,监管,申报要素',
      `${testHsCodeNew.slice(0, 4)}.${testHsCodeNew.slice(4, 8)}.${testHsCodeNew.slice(8)},全自动精密贴片机,6%,0.13,台,O,品牌类型|出口享惠情况|用途|型号`,
      '8501.5200.00,伺服电机测试更新名,9%,13%,台,,品牌类型|用途',
      '12345,错误编码商品,5,13,个,,用途',
      '8479899992,,5,13,个,,用途',
    ].join('\n');

    const tmpCsv = path.join(os.tmpdir(), `hs-dirty-${suffix}.csv`);
    await fs.writeFile(tmpCsv, `\uFEFF${csvContent}`, 'utf8');
    tempFiles.push(tmpCsv);

    const preview = await parseHsImportFile(tmpCsv, 'company_hs.csv', searchHsLibrary(''));
    expect(preview.totalRows).toBe(4);
    expect(preview.validCount).toBe(2);
    expect(preview.newCount).toBe(1);
    expect(preview.duplicateCount).toBe(1);
    expect(preview.errorCount).toBe(2);
    expect(preview.errors[0].rowNumber).toBe(4);
    expect(preview.errors[0].reason).toContain('10 位');
    expect(preview.errors[1].rowNumber).toBe(5);
    expect(preview.errors[1].reason).toContain('中文品名');

    const newItem = preview.items.find((i) => i.hsCode === testHsCodeNew)!;
    expect(newItem.mfnDutyRate).toBe(6);
    expect(newItem.vatRate).toBe(13);
    expect(newItem.regulatoryConditions).toBe('O');
    expect(newItem.declarationElements.length).toBe(4);

    // 1. skip 策略：仅新增 1 条、跳过重复 1 条
    const skipRes = batchImportHsEntries(preview.items, 'skip');
    expect(skipRes.inserted).toBe(1);
    expect(skipRes.updated).toBe(0);
    expect(skipRes.skipped).toBe(1);

    // 2. overwrite 策略：更新 2 条已存在记录
    const owRes = batchImportHsEntries(preview.items, 'overwrite');
    expect(owRes.updated).toBe(2);
    expect(owRes.inserted).toBe(0);
    const updatedDup = searchHsLibrary(testHsCodeDup).find((h) => h.hsCode === testHsCodeDup);
    expect(updatedDup?.name).toBe('伺服电机测试更新名');
    expect(updatedDup?.mfnDutyRate).toBe(9);
  });

  it('存为模板自动清空批次脏数据，且严格遵守个人隔离与团队共享权限', () => {
    const admin = createUser({
      username: `tpl_adm_${suffix}`,
      password: 'Password123',
      displayName: '模板主管',
      role: 'admin',
    });
    const learnerA = createUser({
      username: `tpl_a_${suffix}`,
      password: 'Password123',
      displayName: '模板学员A',
      role: 'learner',
    });
    const learnerB = createUser({
      username: `tpl_b_${suffix}`,
      password: 'Password123',
      displayName: '模板学员B',
      role: 'learner',
    });
    createdUserIds.push(admin.id, learnerA.id, learnerB.id);

    const sampleDec = INITIAL_DECLARATIONS[0];
    const cleaned = sanitizeDeclarationForTemplate(sampleDec);
    // 批次敏感字段必须清空归零
    expect(cleaned.blNo).toBe('');
    expect(cleaned.vesselName).toBe('');
    expect(cleaned.contractNo).toBe('');
    expect(cleaned.containerNo).toBe('');
    expect(cleaned.packages).toBe(0);
    expect(cleaned.grossWeight).toBe(0);
    expect(cleaned.netWeight).toBe(0);
    expect(cleaned.attachments).toEqual([]);
    expect(cleaned.crossCheck).toBeUndefined();
    // 稳定骨架必须完整保留
    expect(cleaned.domesticConsignee).toBe(sampleDec.domesticConsignee);
    expect(cleaned.overseasConsignor).toBe(sampleDec.overseasConsignor);
    expect(cleaned.items.length).toBe(sampleDec.items.length);
    expect(cleaned.items[0].hsCode).toBe(sampleDec.items[0].hsCode);

    // 学员 A 创建个人模板
    const personalTpl = createDeclarationTemplate({
      userId: learnerA.id,
      scope: 'personal',
      name: '学员A专属模板',
      sourceDeclaration: sampleDec,
    });
    createdTemplateIds.push(personalTpl.id);

    // 管理员创建团队共享模板
    const teamTpl = createDeclarationTemplate({
      userId: admin.id,
      scope: 'team',
      name: '西门子标准进口团队模板',
      note: '海运常规进口',
      sourceDeclaration: sampleDec,
    });
    createdTemplateIds.push(teamTpl.id);

    // 隔离性检查：学员 B 看不到学员 A 的个人模板，但能看到团队模板
    const listForB = listDeclarationTemplates(learnerB.id);
    expect(listForB.some((t) => t.id === personalTpl.id)).toBe(false);
    expect(listForB.some((t) => t.id === teamTpl.id)).toBe(true);
    expect(createDeclarationFromTemplate(personalTpl.id, learnerB.id)).toBeNull();

    // 学员 B 套用团队模板 30 秒建单，生成归属自己的干净草稿
    const created = createDeclarationFromTemplate(teamTpl.id, learnerB.id);
    expect(created).not.toBeNull();
    createdDecIds.push(created!.declaration.id);
    expect(created!.declaration.blNo).toBe('');
    expect(created!.declaration.domesticConsignee).toBe(sampleDec.domesticConsignee);
    expect(created!.declaration.items.length).toBe(sampleDec.items.length);

    // 模板复用次数 +1
    const refreshedTeam = listDeclarationTemplates(admin.id).find((t) => t.id === teamTpl.id);
    expect(refreshedTeam?.usageCount).toBe(1);

    // 权限检查：学员 B 删不了团队模板，也删不了学员 A 的个人模板
    expect(() => deleteDeclarationTemplate(teamTpl.id, learnerB.id, false)).toThrow(/仅管理员/);
    expect(() => deleteDeclarationTemplate(personalTpl.id, learnerB.id, false)).toThrow(/无权删除/);

    // 管理员可以删除团队模板；清理建出的草稿
    expect(deleteDeclarationTemplate(teamTpl.id, admin.id, true)).toBe(true);
    expect(deleteDeclaration(created!.declaration.id, learnerB.id)).toBe(true);
  });

  it('内置主流行业高频 HS 归类库不少于 100 条，编码无重复且要素完整', () => {
    expect(INITIAL_HS_LIBRARY.length).toBeGreaterThanOrEqual(100);
    const seen = new Set<string>();
    for (const entry of INITIAL_HS_LIBRARY) {
      expect(/^\d{10}$/.test(entry.hsCode)).toBe(true);
      expect(entry.name.trim().length).toBeGreaterThan(0);
      expect(entry.legalUnit1.trim().length).toBeGreaterThan(0);
      expect(entry.declarationElements.length).toBeGreaterThanOrEqual(3);
      seen.add(entry.hsCode);
    }
    expect(seen.size).toBe(INITIAL_HS_LIBRARY.length);
    expect(searchHsLibrary('').length).toBeGreaterThanOrEqual(INITIAL_HS_LIBRARY.length);
  });

  it('2026 全量中国海关税则参考库加载完整（8900+ 条）并支持毫秒级编码/中文分页检索', () => {
    const total = getTariffCatalogTotal();
    expect(total).toBeGreaterThanOrEqual(8900);

    // 1. 按 10 位编码反查前 8 位官方税则
    const battery = lookupTariffByHsCode('8507600090');
    expect(battery).not.toBeNull();
    expect(battery!.code8).toBe('85076000');
    expect(battery!.name).toContain('锂离子蓄电池');
    expect(battery!.vatRate).toBe(13);
    expect(battery!.legalUnit1.length).toBeGreaterThan(0);

    // 2. 农产品 9% 增值税率区分
    const horse = lookupTariffByHsCode('01012100');
    expect(horse).not.toBeNull();
    expect(horse!.vatRate).toBe(9);

    // 3. 中文关键词分页检索 & 21 大类统计
    const res = searchTariffCatalog({ q: '葡萄酒', page: 1, pageSize: 10 });
    expect(res.catalogTotal).toBe(total);
    expect(res.sections.length).toBeGreaterThanOrEqual(20);
    expect(res.total).toBeGreaterThan(0);
    expect(res.items.length).toBeLessThanOrEqual(10);

    // 4. 大类过滤与翻页边界
    const sec0 = res.sections[0].section;
    const secRes = searchTariffCatalog({ section: sec0, page: 2, pageSize: 24 });
    expect(secRes.items.every((it) => it.section === sec0)).toBe(true);
    expect(secRes.page).toBeLessThanOrEqual(secRes.totalPages);

    // 5. 外贸俗称同义词自动关联官方税则
    const wineRes = searchTariffCatalog({ q: '红酒', page: 1, pageSize: 10 });
    expect(wineRes.total).toBeGreaterThan(0);
    expect(wineRes.items.some((it) => it.code8.startsWith('2204'))).toBe(true);
    expect(wineRes.matchedHint).toContain('红酒');

    const droneRes = searchTariffCatalog({ q: '无人机', page: 1, pageSize: 10 });
    expect(droneRes.total).toBeGreaterThan(0);
    expect(droneRes.items.some((it) => it.code8.startsWith('8806'))).toBe(true);

    const powerbankRes = searchTariffCatalog({ q: '充电宝', page: 1, pageSize: 10 });
    expect(powerbankRes.items.some((it) => it.code8.startsWith('850760'))).toBe(true);

    // 6. 全角字符清洗与截断/重名子目区分验证
    const bScan = lookupTariffByHsCode('90181210');
    expect(bScan?.name).toBe('B型超声波诊断仪');
    const excavator = lookupTariffByHsCode('84295211');
    expect(excavator?.name).toBe('农用轮胎式挖掘机');
    const uavPhoto = lookupTariffByHsCode('88062110');
    const uavOther = lookupTariffByHsCode('88062190');
    expect(uavPhoto?.name).toContain('航拍无人机');
    expect(uavOther?.name).toContain('其他');
    expect(uavPhoto?.name).not.toBe(uavOther?.name);
  });

  it('三单合一自动角色识别能准确分辨商业发票、装箱单、提运单与合同', () => {
    expect(detectDocTypeFromContent('INV_2026.png', 'COMMERCIAL INVOICE Total Amount USD 8500')).toBe('invoice');
    expect(detectDocTypeFromContent('PL_01.pdf', 'PACKING LIST Gross Weight 680 KGS Net Weight 600 KGS')).toBe('packing_list');
    expect(detectDocTypeFromContent('scan_03.jpg', 'BILL OF LADING Vessel COSCO ARIES B/L No HLCU12345')).toBe('bill_of_lading');
    expect(detectDocTypeFromContent('doc.pdf', 'SALES CONTRACT 购销合同 SC-2026-01')).toBe('contract');
  });
});

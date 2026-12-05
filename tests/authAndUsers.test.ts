import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  canUserAccessUpload,
  db,
  deleteDeclaration,
  getDeclarationById,
  getLessonProgress,
  getSettings,
  getTrainingOverview,
  listDeclarations,
  listMistakes,
  recordTrainingSubmission,
  recordUploadOwner,
  saveDeclaration,
  saveLessonDraft,
  saveSettings,
  UPLOADS_DIR,
} from '../server/db/database.js';
import { createRateLimiter } from '../server/middleware/auth.js';
import {
  adminDeleteUser,
  adminGetUserDetail,
  adminResetUserPassword,
  adminUpdateUser,
  authenticateUser,
  changeUserPassword,
  checkUserAiAccess,
  createUser,
  createUserSession,
  getSessionByToken,
  getSettingsForUser,
  hashPassword,
  recordAiUsage,
  revokeSessionByToken,
  verifyPassword,
} from '../server/db/userStore.js';
import { extractDocumentWithAi } from '../server/services/ai/aiService.js';
import { exportTeamTrainingExcel } from '../server/services/exporter/teamReportExporter.js';
import { getLessonById } from '../shared/training/lessons.js';
import { gradeLessonSubmission } from '../shared/training/gradingEngine.js';

describe('用户系统、多用户隔离与密钥安全单测', () => {
  const createdUserIds: string[] = [];
  const originalSettings = getSettings();
  const suffix = Date.now().toString(36).slice(-5);

  afterAll(() => {
    // 清理测试账号及关联数据，确保不污染本机业务数据库
    for (const uid of createdUserIds) {
      db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM ai_usage_logs WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM declarations WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM training_progress WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM training_submissions WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM mistake_book WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM hs_quiz_attempts WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM users WHERE id = ?').run(uid);
    }
    saveSettings(originalSettings);
  });

  it('密码使用 scrypt 加盐哈希存储并支持严格校验', () => {
    const h1 = hashPassword('MyPass123!');
    const h2 = hashPassword('MyPass123!');
    expect(h1).not.toBe(h2); // 随机盐确保相同密码哈希不同
    expect(h1.startsWith('scrypt$')).toBe(true);
    expect(verifyPassword('MyPass123!', h1)).toBe(true);
    expect(verifyPassword('WrongPass', h1)).toBe(false);
  });

  it('支持创建管理员与多名普通学员，并拒绝重复账号与弱密码', () => {
    const admin = createUser({
      username: `ut_adm_${suffix}`,
      password: 'Password123',
      displayName: '测试管理员',
      role: 'admin',
    });
    createdUserIds.push(admin.id);

    const userA = createUser({
      username: `ut_a_${suffix}`,
      password: 'Password123',
      displayName: '学员甲',
      department: '单证一组',
      role: 'learner',
    });
    createdUserIds.push(userA.id);

    const userB = createUser({
      username: `ut_b_${suffix}`,
      password: 'Password123',
      displayName: '学员乙',
      department: '单证二组',
      role: 'learner',
    });
    createdUserIds.push(userB.id);

    expect(admin.role).toBe('admin');
    expect(userA.role).toBe('learner');

    // 大小写不敏感重复拦截
    expect(() =>
      createUser({ username: `UT_A_${suffix}`, password: 'Password123' })
    ).toThrow(/已被占用/);

    // 弱密码拦截
    expect(() =>
      createUser({ username: `ut_short_${suffix}`, password: '123' })
    ).toThrow(/6~64/);

    // 登录校验
    const authed = authenticateUser(`ut_a_${suffix}`, 'Password123');
    expect(authed.id).toBe(userA.id);
    expect(() => authenticateUser(`ut_a_${suffix}`, 'BadPass999')).toThrow(/不正确/);
  });

  it('不同用户的关卡进度、错题本和报关单草稿严格隔离，禁止跨用户越权', () => {
    const userA = authenticateUser(`ut_a_${suffix}`, 'Password123');
    const userB = authenticateUser(`ut_b_${suffix}`, 'Password123');

    const lesson1 = getLessonById('lesson-1')!;
    // 学员 A 练第 1 关并故意提交错误产生错题
    saveLessonDraft('lesson-1', lesson1.initialDeclaration, userA.id);
    const badReport = gradeLessonSubmission(lesson1, lesson1.initialDeclaration);
    recordTrainingSubmission('lesson-1', lesson1.title, lesson1.initialDeclaration, badReport, false, userA.id);

    // 学员 A 应该有进度和错题；学员 B 必须为 0，完全不串号
    expect(getLessonProgress('lesson-1', userA.id).progress.attempts).toBeGreaterThanOrEqual(1);
    expect(listMistakes(userA.id).length).toBeGreaterThan(0);
    expect(getLessonProgress('lesson-1', userB.id).progress.attempts).toBe(0);
    expect(listMistakes(userB.id).length).toBe(0);
    expect(getTrainingOverview(userB.id).totalSubmissions).toBe(0);

    // 学员 A 保存一份真单草稿
    const decA = saveDeclaration(
      {
        ...lesson1.initialDeclaration,
        id: `dec-iso-${suffix}`,
        internalNo: `ISO-${suffix}`,
      },
      userA.id
    );
    expect(listDeclarations({}, userA.id).some((d) => d.id === decA.id)).toBe(true);
    expect(listDeclarations({}, userB.id).some((d) => d.id === decA.id)).toBe(false);
    expect(getDeclarationById(decA.id, userB.id)).toBeNull();
    expect(deleteDeclaration(decA.id, userB.id)).toBe(false);
    // 禁止学员 B 通过相同 id 覆盖学员 A 的报关单
    expect(() => saveDeclaration(decA, userB.id)).toThrow(/无权修改/);
  });

  it('普通学员读取设置严格脱敏（绝不泄露真实 AI API Key），并受日限额约束', () => {
    const admin = authenticateUser(`ut_adm_${suffix}`, 'Password123');
    const userA = authenticateUser(`ut_a_${suffix}`, 'Password123');

    // 模拟管理员配了一个密钥和日限额 2 次
    saveSettings({
      ...originalSettings,
      ai: { ...originalSettings.ai, apiKey: 'sk-secret-admin-key-test-12345' },
      teamPolicy: {
        allowSelfRegister: true,
        shareAiWithLearners: true,
        defaultDailyAiLimit: 2,
      },
    });

    const adminView = getSettingsForUser(admin);
    const learnerView = getSettingsForUser(userA);
    expect(adminView.ai.apiKey).toBe('sk-secret-admin-key-test-12345');
    expect(learnerView.ai.apiKey).toBe(''); // 绝对脱敏
    expect(learnerView.aiConfigured).toBe(true);
    expect(learnerView.aiManagedByAdmin).toBe(true);
    expect(learnerView.myAiDailyLimit).toBe(2);

    // 测试 AI 日调用额度拦截
    expect(checkUserAiAccess(userA).allowed).toBe(true);
    recordAiUsage(userA.id, 'mentor_chat', 'live_ai');
    recordAiUsage(userA.id, 'audit_ai', 'live_ai');
    const blocked = checkUserAiAccess(userA);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toContain('已用完');
    // 管理员不受限额阻塞
    expect(checkUserAiAccess(admin).allowed).toBe(true);
  });

  it('会话令牌支持校验、改密踢出其他设备、管理员停用强制下线与删除账号', () => {
    const admin = authenticateUser(`ut_adm_${suffix}`, 'Password123');
    const userB = authenticateUser(`ut_b_${suffix}`, 'Password123');

    const s1 = createUserSession(userB.id, { userAgent: 'Device-1' });
    const s2 = createUserSession(userB.id, { userAgent: 'Device-2' });
    expect(getSessionByToken(s1.token)?.user.id).toBe(userB.id);
    expect(getSessionByToken(s2.token)?.user.id).toBe(userB.id);

    // 改密后保留 s1，自动踢掉 s2
    changeUserPassword(userB.id, 'Password123', 'NewPass456', s1.sessionId);
    expect(getSessionByToken(s1.token)?.user.id).toBe(userB.id);
    expect(getSessionByToken(s2.token)).toBeNull();

    // 管理员重置密码后踢掉全部会话
    adminResetUserPassword(userB.id, 'ResetPass789');
    expect(getSessionByToken(s1.token)).toBeNull();
    const s3 = createUserSession(userB.id, { userAgent: 'Device-3' });
    expect(getSessionByToken(s3.token)?.user.id).toBe(userB.id);

    // 管理员停用账号后立即失效且禁止登录
    adminUpdateUser(admin.id, userB.id, { status: 'disabled' });
    expect(getSessionByToken(s3.token)).toBeNull();
    expect(() => authenticateUser(`ut_b_${suffix}`, 'ResetPass789')).toThrow(/停用/);

    // 主动吊销会话 + 管理员安全删除
    const admSess = createUserSession(admin.id);
    revokeSessionByToken(admSess.token);
    expect(getSessionByToken(admSess.token)).toBeNull();

    adminDeleteUser(admin.id, userB.id);
    expect(() => authenticateUser(`ut_b_${suffix}`, 'ResetPass789')).toThrow(/不正确/);
  });

  it('视觉辅助模型密钥同样对普通学员脱敏，且纯文本 DeepSeek 遇图片返回中文指引', async () => {
    const admin = authenticateUser(`ut_adm_${suffix}`, 'Password123');
    const userA = authenticateUser(`ut_a_${suffix}`, 'Password123');

    saveSettings({
      ...originalSettings,
      ai: {
        ...originalSettings.ai,
        provider: 'openai_compatible',
        baseUrl: 'https://api.deepseek.com/v1',
        model: 'deepseek-chat',
        apiKey: 'sk-deepseek-main-test',
        visionProvider: 'openai_compatible',
        visionBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        visionModel: 'qwen-vl-max',
        visionApiKey: 'sk-vision-secret-test',
      },
      teamPolicy: {
        allowSelfRegister: true,
        shareAiWithLearners: true,
        defaultDailyAiLimit: 30,
      },
    });

    const learnerView = getSettingsForUser(userA);
    expect(learnerView.ai.apiKey).toBe('');
    expect(learnerView.ai.visionApiKey).toBe('');
    expect(learnerView.visionConfigured).toBe(true);

    // 未配视觉模型时，纯文本 DeepSeek 收到图片应直接给出清晰中文指引
    await expect(
      extractDocumentWithAi(
        {
          provider: 'openai_compatible',
          presetName: 'DeepSeek',
          baseUrl: 'https://api.deepseek.com/v1',
          apiKey: 'sk-deepseek-main-test',
          model: 'deepseek-chat',
          enableDemoFallback: false,
        },
        {
          fileName: 'invoice_photo.jpg',
          mimeType: 'image/jpeg',
          kind: 'image',
          extractedText: '',
          base64Data: 'ZmFrZQ==',
        },
        'import',
        'invoice'
      )
    ).rejects.toThrow(/纯文本大模型|粘贴文字/);

    // 管理员查看学员明细与导出团队成绩 Excel
    const detail = adminGetUserDetail(userA.id);
    expect(detail).not.toBeNull();
    expect(detail!.lessons.length).toBe(8);
    expect(detail!.abilityDimensions.length).toBe(5);
    expect(detail!.unmasteredMistakes).toBeGreaterThan(0);

    const excelBuf = await exportTeamTrainingExcel();
    expect(excelBuf.length).toBeGreaterThan(2000);
    // XLSX 本质为 ZIP 包，前两字节必为 PK
    expect(excelBuf.subarray(0, 2).toString('utf8')).toBe('PK');
    expect(admin.role).toBe('admin');
  });

  it('单据附件严格按归属鉴权、删单自动清理孤立文件，且限流器准确拦截高频撞库', () => {
    const admin = authenticateUser(`ut_adm_${suffix}`, 'Password123');
    const userA = authenticateUser(`ut_a_${suffix}`, 'Password123');
    const otherUser = createUser({
      username: `ut_c_${suffix}`,
      password: 'Password123',
      displayName: '旁观学员',
      role: 'learner',
    });
    createdUserIds.push(otherUser.id);

    const fakeStored = `ut-upload-${suffix}.txt`;
    const fakeFullPath = path.join(UPLOADS_DIR, fakeStored);
    fs.writeFileSync(fakeFullPath, 'invoice test content', 'utf8');
    recordUploadOwner(fakeStored, userA.id);

    // 本人可读、管理员可读、他人不可读、路径穿越被拒
    expect(canUserAccessUpload(fakeStored, userA.id, false)).toBe(true);
    expect(canUserAccessUpload(fakeStored, admin.id, true)).toBe(true);
    expect(canUserAccessUpload(fakeStored, otherUser.id, false)).toBe(false);
    expect(canUserAccessUpload(`../${fakeStored}`, userA.id, false)).toBe(false);

    // 绑定到学员 A 的报关单后删除该单，物理附件应被自动清理
    const lesson1 = getLessonById('lesson-1')!;
    const decWithAtt = saveDeclaration(
      {
        ...lesson1.initialDeclaration,
        id: `dec-att-${suffix}`,
        internalNo: `ATT-${suffix}`,
        attachments: [
          {
            id: `att-${suffix}`,
            fileName: 'invoice.txt',
            storedName: fakeStored,
            mimeType: 'text/plain',
            size: 20,
            docType: 'invoice',
            uploadedAt: new Date().toISOString(),
            url: `/uploads/${fakeStored}`,
          },
        ],
      },
      userA.id
    );
    expect(fs.existsSync(fakeFullPath)).toBe(true);
    expect(deleteDeclaration(decWithAtt.id, userA.id)).toBe(true);
    expect(fs.existsSync(fakeFullPath)).toBe(false);

    // 限流器验证：窗口内超过上限即拦截，过窗口自动恢复
    const limiter = createRateLimiter({ windowMs: 1000, max: 3, message: '请求太频繁' });
    const t0 = 1_000_000;
    expect(limiter.check('1.2.3.4', t0).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', t0 + 10).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', t0 + 20).allowed).toBe(true);
    const blocked = limiter.check('1.2.3.4', t0 + 30);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
    // 窗口过后恢复放行
    expect(limiter.check('1.2.3.4', t0 + 1200).allowed).toBe(true);
  });
});

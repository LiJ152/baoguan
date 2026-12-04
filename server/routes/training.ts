import { Router } from 'express';
import { Declaration, DeclarationDirection } from '../../shared/types/index.js';
import {
  HsQuizAnswerSubmission,
  HsQuizTopic,
  TrainingLesson,
} from '../../shared/types/training.js';
import { getLessonById } from '../../shared/training/lessons.js';
import { gradeLessonSubmission } from '../../shared/training/gradingEngine.js';
import { generateRandomDrill } from '../../shared/training/faultInjector.js';
import { buildCustomsReceipt } from '../../shared/training/customsReceipt.js';
import { pickHsQuizQuestions } from '../../shared/training/hsQuizBank.js';
import {
  exportLearningArchive,
  getLessonProgress,
  getSettings,
  getTrainingOverview,
  importLearningArchive,
  listMistakes,
  listWrongHsQuizQuestionIds,
  recordHsQuizSubmission,
  recordTrainingSubmission,
  resetLessonDraft,
  saveLessonDraft,
  toggleMistakeMastered,
} from '../db/database.js';
import {
  askCustomsMentor,
  generateCustomLessonWithAi,
  reviewSubmissionWithAi,
  suggestSpecModelWithAi,
} from '../services/ai/aiService.js';
import { recordAiUsage } from '../db/userStore.js';
import { enforceAiQuota, requireAuth } from '../middleware/auth.js';

export const trainingRouter = Router();

// 所有实训接口要求已登录，并严格按当前用户隔离数据
trainingRouter.use(requireAuth);

// 内存缓存最近生成的随机错单找茬/AI 定制关卡（绑定归属用户防串号）
const activeRandomDrills = new Map<string, { ownerId: string; lesson: TrainingLesson }>();

// 1. 学习概览与 8 大关卡进度
trainingRouter.get('/overview', (req, res) => {
  res.json(getTrainingOverview(req.authUser!.id));
});

// 2. 获取指定关卡详情（附带上次保存的答题草稿）
trainingRouter.get('/lessons/:id', (req, res) => {
  const lesson = getLessonById(req.params.id);
  if (!lesson) return res.status(404).json({ error: '关卡不存在' });
  const { progress, draft } = getLessonProgress(lesson.id, req.authUser!.id);
  res.json({
    lesson,
    progress,
    declaration: draft || lesson.initialDeclaration,
  });
});

// 3. 保存关卡草稿
trainingRouter.post('/lessons/:id/save', (req, res) => {
  const lesson = getLessonById(req.params.id);
  if (!lesson) return res.status(404).json({ error: '关卡不存在' });
  const dec = req.body?.declaration as Declaration;
  if (!dec) return res.status(400).json({ error: '缺少报关单草稿数据' });
  saveLessonDraft(lesson.id, dec, req.authUser!.id);
  res.json({ ok: true });
});

// 4. 重置本关重新挑战
trainingRouter.post('/lessons/:id/reset', (req, res) => {
  const lesson = getLessonById(req.params.id);
  if (!lesson) return res.status(404).json({ error: '关卡不存在' });
  resetLessonDraft(lesson.id, req.authUser!.id);
  res.json({ ok: true, declaration: lesson.initialDeclaration });
});

// 5. 固定关卡交卷自动阅卷（附带海关电子回执仿真与模拟税单）
trainingRouter.post('/lessons/:id/submit', (req, res) => {
  const lesson = getLessonById(req.params.id);
  if (!lesson) return res.status(404).json({ error: '关卡不存在' });
  const dec = req.body?.declaration as Declaration;
  const elapsedSeconds =
    typeof req.body?.elapsedSeconds === 'number' && req.body.elapsedSeconds > 0
      ? Math.round(req.body.elapsedSeconds)
      : undefined;
  if (!dec) return res.status(400).json({ error: '缺少提交的报关单数据' });

  const userId = req.authUser!.id;
  const report = gradeLessonSubmission(lesson, dec);
  report.elapsedSeconds = elapsedSeconds;
  report.receipt = buildCustomsReceipt(dec, report, elapsedSeconds);
  recordTrainingSubmission(lesson.id, lesson.title, dec, report, false, userId);
  res.json({ report, overview: getTrainingOverview(userId) });
});

// 6. 生成随机/薄弱项定向错单找茬特训
trainingRouter.post('/random-drill', (req, res) => {
  const faultCount = Number(req.body?.faultCount) || 3;
  const focusCategory =
    typeof req.body?.focusCategory === 'string' ? req.body.focusCategory.trim() : undefined;
  const drill = generateRandomDrill(Math.max(2, Math.min(5, faultCount)), focusCategory);
  activeRandomDrills.set(drill.id, { ownerId: req.authUser!.id, lesson: drill });
  // 控制缓存规模
  if (activeRandomDrills.size > 60) {
    const firstKey = activeRandomDrills.keys().next().value;
    if (firstKey) activeRandomDrills.delete(firstKey);
  }
  res.json({ lesson: drill, declaration: drill.initialDeclaration });
});

// 7. 随机错单找茬交卷批改
trainingRouter.post('/random-drill/:id/submit', (req, res) => {
  const entry = activeRandomDrills.get(req.params.id);
  if (!entry || entry.ownerId !== req.authUser!.id) {
    return res.status(404).json({ error: '该随机找茬局已过期，请点击「换一题」重新开始' });
  }
  const drill = entry.lesson;
  const dec = req.body?.declaration as Declaration;
  const elapsedSeconds =
    typeof req.body?.elapsedSeconds === 'number' && req.body.elapsedSeconds > 0
      ? Math.round(req.body.elapsedSeconds)
      : undefined;
  if (!dec) return res.status(400).json({ error: '缺少提交的报关单数据' });

  const userId = req.authUser!.id;
  const report = gradeLessonSubmission(drill, dec);
  report.elapsedSeconds = elapsedSeconds;
  report.receipt = buildCustomsReceipt(dec, report, elapsedSeconds);
  recordTrainingSubmission(drill.id, drill.title, dec, report, true, userId);
  res.json({ report, overview: getTrainingOverview(userId) });
});

// 7.5 HS 商品归类快训（抽题 & 交卷批改自动入错题本）
trainingRouter.get('/hs-quiz', (req, res) => {
  const topicRaw = typeof req.query.topic === 'string' ? req.query.topic : 'all';
  const validTopics: HsQuizTopic[] = ['all', 'machinery', 'food_tax', 'battery_risk', 'materials'];
  const topic: HsQuizTopic = validTopics.includes(topicRaw as HsQuizTopic)
    ? (topicRaw as HsQuizTopic)
    : 'all';
  const count = Math.max(3, Math.min(10, Number(req.query.count) || 5));
  const wrongIds = listWrongHsQuizQuestionIds(req.authUser!.id);
  const questions = pickHsQuizQuestions(topic, count, wrongIds);
  res.json({ topic, questions });
});

trainingRouter.post('/hs-quiz/submit', (req, res) => {
  const answers = req.body?.answers as HsQuizAnswerSubmission[];
  if (!Array.isArray(answers) || answers.length === 0) {
    return res.status(400).json({ error: '请至少完成一道归类题后再交卷' });
  }
  const userId = req.authUser!.id;
  const report = recordHsQuizSubmission(answers, userId);
  res.json({ report, overview: getTrainingOverview(userId) });
});

// 8. 个人错题本
trainingRouter.get('/mistakes', (req, res) => {
  res.json(listMistakes(req.authUser!.id));
});

trainingRouter.post('/mistakes/:id/toggle-master', (req, res) => {
  const updated = toggleMistakeMastered(req.params.id, req.authUser!.id);
  if (!updated) return res.status(404).json({ error: '错题记录不存在' });
  res.json(updated);
});

// 9. AI 报关老师傅答疑 & 交卷点评
trainingRouter.post('/mentor/chat', async (req, res) => {
  if (!enforceAiQuota(req, res)) return;
  try {
    const { question, context } = req.body as {
      question: string;
      context?: { lessonTitle?: string; briefing?: string; currentSummary?: string };
    };
    if (!question?.trim()) return res.status(400).json({ error: '请输入你想请教的问题' });
    const settings = getSettings();
    const result = await askCustomsMentor(settings.ai, question, context);
    recordAiUsage(req.authUser!.id, 'mentor_chat', result.mode);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '老师傅答疑失败' });
  }
});

trainingRouter.post('/mentor/review', async (req, res) => {
  if (!enforceAiQuota(req, res)) return;
  try {
    const { lessonTitle, score, failedTitles, auditErrorTitles } = req.body as {
      lessonTitle: string;
      score: number;
      failedTitles: string[];
      auditErrorTitles: string[];
    };
    const settings = getSettings();
    const result = await reviewSubmissionWithAi(
      settings.ai,
      lessonTitle,
      score,
      failedTitles || [],
      auditErrorTitles || []
    );
    recordAiUsage(req.authUser!.id, 'mentor_review', result.mode);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '生成复盘点评失败' });
  }
});

// 10. DeepSeek 无限行业定制实战出题官
trainingRouter.post('/ai-lesson', async (req, res) => {
  if (!enforceAiQuota(req, res)) return;
  try {
    const industryPrompt = String(req.body?.industryPrompt || '').trim();
    const direction: DeclarationDirection = req.body?.direction === 'export' ? 'export' : 'import';
    const rawDiff = Number(req.body?.difficulty) || 2;
    const difficulty: 1 | 2 | 3 = rawDiff === 1 ? 1 : rawDiff === 3 ? 3 : 2;
    const settings = getSettings();
    const { mode, lesson } = await generateCustomLessonWithAi(settings.ai, {
      industryPrompt: industryPrompt || '汽车精密零部件',
      direction,
      difficulty,
    });
    recordAiUsage(req.authUser!.id, 'ai_lesson', mode);
    activeRandomDrills.set(lesson.id, { ownerId: req.authUser!.id, lesson });
    if (activeRandomDrills.size > 60) {
      const firstKey = activeRandomDrills.keys().next().value;
      if (firstKey) activeRandomDrills.delete(firstKey);
    }
    res.json({ mode, lesson, declaration: lesson.initialDeclaration });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI 生成实战单失败' });
  }
});

// 11. DeepSeek 规范申报要素智能拟稿助手
trainingRouter.post('/ai-spec-helper', async (req, res) => {
  if (!enforceAiQuota(req, res)) return;
  try {
    const settings = getSettings();
    const result = await suggestSpecModelWithAi(settings.ai, {
      direction: req.body?.direction === 'export' ? 'export' : 'import',
      itemName: String(req.body?.itemName || ''),
      enName: req.body?.enName ? String(req.body.enName) : undefined,
      hsCode: req.body?.hsCode ? String(req.body.hsCode) : undefined,
      currentSpec: req.body?.currentSpec ? String(req.body.currentSpec) : undefined,
      templateElements: Array.isArray(req.body?.templateElements) ? req.body.templateElements : undefined,
    });
    recordAiUsage(req.authUser!.id, 'ai_spec_helper', result.mode);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI 拟定申报要素失败' });
  }
});

// 12. 跨电脑脱敏学习存档导出 & 导入（仅限当前用户，绝不含 API Key）
trainingRouter.get('/archive/export', (req, res) => {
  const archive = exportLearningArchive(req.authUser!.id);
  const dateStr = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(`通关学院_${req.authUser!.username}_学习存档_${dateStr}.json`)}`
  );
  res.send(JSON.stringify(archive, null, 2));
});

trainingRouter.post('/archive/import', (req, res) => {
  try {
    const archive = req.body;
    if (!archive || typeof archive !== 'object') {
      return res.status(400).json({ error: '无效的存档文件格式' });
    }
    const userId = req.authUser!.id;
    const summary = importLearningArchive(archive, userId);
    res.json({ ok: true, summary, overview: getTrainingOverview(userId) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '导入学习存档失败' });
  }
});

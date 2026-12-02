import { Router } from 'express';
import { Declaration } from '../../shared/types/index.js';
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
  getLessonProgress,
  getSettings,
  getTrainingOverview,
  listMistakes,
  listWrongHsQuizQuestionIds,
  recordHsQuizSubmission,
  recordTrainingSubmission,
  resetLessonDraft,
  saveLessonDraft,
  toggleMistakeMastered,
} from '../db/database.js';
import { askCustomsMentor, reviewSubmissionWithAi } from '../services/ai/aiService.js';

export const trainingRouter = Router();

// 内存缓存最近生成的随机错单找茬关卡（用于交卷自动阅卷）
const activeRandomDrills = new Map<string, TrainingLesson>();

// 1. 学习概览与 6 大关卡进度
trainingRouter.get('/overview', (_req, res) => {
  res.json(getTrainingOverview());
});

// 2. 获取指定关卡详情（附带上次保存的答题草稿）
trainingRouter.get('/lessons/:id', (req, res) => {
  const lesson = getLessonById(req.params.id);
  if (!lesson) return res.status(404).json({ error: '关卡不存在' });
  const { progress, draft } = getLessonProgress(lesson.id);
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
  saveLessonDraft(lesson.id, dec);
  res.json({ ok: true });
});

// 4. 重置本关重新挑战
trainingRouter.post('/lessons/:id/reset', (req, res) => {
  const lesson = getLessonById(req.params.id);
  if (!lesson) return res.status(404).json({ error: '关卡不存在' });
  resetLessonDraft(lesson.id);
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

  const report = gradeLessonSubmission(lesson, dec);
  report.elapsedSeconds = elapsedSeconds;
  report.receipt = buildCustomsReceipt(dec, report, elapsedSeconds);
  recordTrainingSubmission(lesson.id, lesson.title, dec, report, false);
  res.json({ report, overview: getTrainingOverview() });
});

// 6. 生成随机/薄弱项定向错单找茬特训
trainingRouter.post('/random-drill', (req, res) => {
  const faultCount = Number(req.body?.faultCount) || 3;
  const focusCategory =
    typeof req.body?.focusCategory === 'string' ? req.body.focusCategory.trim() : undefined;
  const drill = generateRandomDrill(Math.max(2, Math.min(5, faultCount)), focusCategory);
  activeRandomDrills.set(drill.id, drill);
  // 控制缓存规模
  if (activeRandomDrills.size > 30) {
    const firstKey = activeRandomDrills.keys().next().value;
    if (firstKey) activeRandomDrills.delete(firstKey);
  }
  res.json({ lesson: drill, declaration: drill.initialDeclaration });
});

// 7. 随机错单找茬交卷批改
trainingRouter.post('/random-drill/:id/submit', (req, res) => {
  const drill = activeRandomDrills.get(req.params.id);
  if (!drill) return res.status(404).json({ error: '该随机找茬局已过期，请点击「换一题」重新开始' });
  const dec = req.body?.declaration as Declaration;
  const elapsedSeconds =
    typeof req.body?.elapsedSeconds === 'number' && req.body.elapsedSeconds > 0
      ? Math.round(req.body.elapsedSeconds)
      : undefined;
  if (!dec) return res.status(400).json({ error: '缺少提交的报关单数据' });

  const report = gradeLessonSubmission(drill, dec);
  report.elapsedSeconds = elapsedSeconds;
  report.receipt = buildCustomsReceipt(dec, report, elapsedSeconds);
  recordTrainingSubmission(drill.id, drill.title, dec, report, true);
  res.json({ report, overview: getTrainingOverview() });
});

// 7.5 HS 商品归类快训（抽题 & 交卷批改自动入错题本）
trainingRouter.get('/hs-quiz', (req, res) => {
  const topicRaw = typeof req.query.topic === 'string' ? req.query.topic : 'all';
  const validTopics: HsQuizTopic[] = ['all', 'machinery', 'food_tax', 'battery_risk', 'materials'];
  const topic: HsQuizTopic = validTopics.includes(topicRaw as HsQuizTopic)
    ? (topicRaw as HsQuizTopic)
    : 'all';
  const count = Math.max(3, Math.min(10, Number(req.query.count) || 5));
  const wrongIds = listWrongHsQuizQuestionIds();
  const questions = pickHsQuizQuestions(topic, count, wrongIds);
  res.json({ topic, questions });
});

trainingRouter.post('/hs-quiz/submit', (req, res) => {
  const answers = req.body?.answers as HsQuizAnswerSubmission[];
  if (!Array.isArray(answers) || answers.length === 0) {
    return res.status(400).json({ error: '请至少完成一道归类题后再交卷' });
  }
  const report = recordHsQuizSubmission(answers);
  res.json({ report, overview: getTrainingOverview() });
});

// 8. 个人错题本
trainingRouter.get('/mistakes', (_req, res) => {
  res.json(listMistakes());
});

trainingRouter.post('/mistakes/:id/toggle-master', (req, res) => {
  const updated = toggleMistakeMastered(req.params.id);
  if (!updated) return res.status(404).json({ error: '错题记录不存在' });
  res.json(updated);
});

// 9. AI 报关老师傅答疑 & 交卷点评
trainingRouter.post('/mentor/chat', async (req, res) => {
  try {
    const { question, context } = req.body as {
      question: string;
      context?: { lessonTitle?: string; briefing?: string; currentSummary?: string };
    };
    if (!question?.trim()) return res.status(400).json({ error: '请输入你想请教的问题' });
    const settings = getSettings();
    const result = await askCustomsMentor(settings.ai, question, context);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '老师傅答疑失败' });
  }
});

trainingRouter.post('/mentor/review', async (req, res) => {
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
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '生成复盘点评失败' });
  }
});

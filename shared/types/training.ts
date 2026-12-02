import { AuditReport, Declaration } from './index.js';

export type SimulatedDocType =
  | 'commercial_invoice'
  | 'packing_list'
  | 'bill_of_lading'
  | 'product_spec';

export interface SimulatedDocItemRow {
  lineNo: number;
  description: string;
  model?: string;
  qty: string;
  unitPrice?: string;
  amount?: string;
  netWeight?: string;
  grossWeight?: string;
  origin?: string;
  extra?: string;
}

export interface SimulatedDocument {
  id: string;
  docType: SimulatedDocType;
  title: string;
  docNo: string;
  date: string;
  sellerOrShipper: string;
  buyerOrConsignee: string;
  highlights: Array<{ label: string; value: string; emphasis?: boolean }>;
  items?: SimulatedDocItemRow[];
  summaryLines: Array<{ label: string; value: string; emphasis?: boolean }>;
  footerNote?: string;
}

export type CheckpointRuleType =
  | 'exact_text'
  | 'contains_any'
  | 'number_close'
  | 'hs_exact'
  | 'no_audit_error_code'
  | 'spec_valid';

export interface LessonCheckpoint {
  id: string;
  title: string;
  category: string;
  weight: number; // 考点分值
  fieldPath: string; // 如 header.blNo / item.0.hsCode
  ruleType: CheckpointRuleType;
  expectedValue?: string | number;
  expectedAny?: string[]; // contains_any 使用
  tolerance?: number; // number_close 容差
  forbiddenErrorCodePrefix?: string; // no_audit_error_code 使用
  explanation: string; // 为什么这么填
  consequence: string; // 真实现场填错后果
}

export type LessonMode = 'guided' | 'fix_errors' | 'exam';

export interface TrainingLesson {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  difficulty: 1 | 2 | 3;
  estimatedMinutes: number;
  mode: LessonMode;
  tags: string[];
  briefing: string; // 关卡背景任务简报
  objectives: string[]; // 本关学习目标
  hints: string[]; // 可按需查看的新手提示
  documents: SimulatedDocument[]; // 仿真外贸单据原件
  initialDeclaration: Declaration; // 进入关卡时的初始表单（空白或带坑）
  checkpoints: LessonCheckpoint[]; // 自动阅卷考核点
  passScore: number; // 及格通关分（默认 75，大考 85）
  isRandomDrill?: boolean;
}

export interface CheckpointResult {
  id: string;
  title: string;
  category: string;
  fieldPath: string;
  passed: boolean;
  earnedScore: number;
  maxScore: number;
  actualDisplay: string;
  expectedDisplay: string;
  explanation: string;
  consequence: string;
}

export interface GradingReport {
  lessonId: string;
  lessonTitle: string;
  gradedAt: string;
  score: number; // 0-100
  stars: 0 | 1 | 2 | 3;
  passed: boolean;
  passScore: number;
  checkpointScore: number;
  checkpointMaxScore: number;
  auditPenalty: number;
  checkpointResults: CheckpointResult[];
  auditReport: AuditReport;
  summaryText: string;
}

export interface LessonProgress {
  lessonId: string;
  status: 'not_started' | 'in_progress' | 'passed';
  bestScore: number;
  stars: number;
  attempts: number;
  lastPracticedAt?: string;
}

export interface MistakeRecord {
  id: string;
  ruleCode: string;
  lessonId: string;
  lessonTitle: string;
  category: string;
  title: string;
  detail: string;
  suggestion: string;
  wrongCount: number;
  mastered: boolean;
  lastWrongAt: string;
}

export interface FieldGuide {
  fieldKey: string;
  title: string;
  plainExplain: string;
  whereToFind: string;
  pitfall: string;
}

export interface TrainingOverview {
  rankTitle: string;
  rankLevel: number;
  nextRankTip: string;
  passedCount: number;
  totalLessons: number;
  averageScore: number;
  totalSubmissions: number;
  unmasteredMistakes: number;
  lessons: Array<{
    id: string;
    order: number;
    title: string;
    subtitle: string;
    difficulty: 1 | 2 | 3;
    estimatedMinutes: number;
    mode: LessonMode;
    tags: string[];
    passScore: number;
    progress: LessonProgress;
  }>;
}

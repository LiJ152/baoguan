import {
  AdminLearnerDetail,
  AdminOverviewStats,
  AdminUserSummary,
  AppSettings,
  AuditIssue,
  AuditReport,
  AuthBootstrapState,
  Declaration,
  DeclarationDirection,
  DeclarationTemplate,
  DeclarationTemplateScope,
  HsImportCommitResult,
  HsImportItemInput,
  HsImportPreviewResult,
  HsLibraryEntry,
  PublicUser,
  TariffCatalogEntry,
  TariffSearchResponse,
  TaxCalculationResult,
  TeamPolicySettings,
  UploadedAttachment,
  UserRole,
  UserSessionInfo,
  UserStatus,
} from '@shared/types/index.js';
import {
  GradingReport,
  HsQuizAnswerSubmission,
  HsQuizQuestion,
  HsQuizReport,
  HsQuizTopic,
  LessonProgress,
  MistakeRecord,
  TrainingLesson,
  TrainingOverview,
} from '@shared/types/training.js';

export interface DeclarationWithSummary extends Declaration {
  auditSummary?: {
    score: number;
    errorCount: number;
    warningCount: number;
    passed: boolean;
  };
}

export interface AiHsSuggestion {
  hsCode: string;
  name: string;
  reason: string;
  mfnDutyRate: number;
  vatRate: number;
  regulatoryConditions: string;
  quarantineCategories: string;
  legalUnit1: string;
  declarationElements: string[];
  riskWarning: string;
}

export interface ExtractFileSummary {
  fileName: string;
  docType: UploadedAttachment['docType'];
  kind: string;
  ocrUsed: boolean;
  ocrPages: number;
  textLength: number;
}

export interface ExtractResponse {
  attachment?: UploadedAttachment;
  attachments?: UploadedAttachment[];
  fileSummaries?: ExtractFileSummary[];
  parsedPreview: string;
  extraction: {
    mode: 'live_ai' | 'demo_fallback';
    notice?: string;
    headerPatch: Partial<Declaration>;
    items: Partial<Declaration['items'][number]>[];
    crossCheck?: Declaration['crossCheck'];
    rawSummary: string;
    ocrUsed?: boolean;
    missingToConfirm?: string[];
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 30000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      credentials: 'same-origin',
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('网络响应超时，请稍后重试');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase();
  const isAiSlow = url.includes('/extract') || url.includes('/audit/ai') || url.includes('/ai-lesson') || url.includes('/mentor/');
  const timeoutMs = isAiSlow ? 90000 : 30000;
  const maxAttempts = method === 'GET' ? 2 : 1;

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchWithTimeout(url, init, timeoutMs);
      if (!res.ok) {
        if (attempt < maxAttempts && (res.status === 502 || res.status === 503 || res.status === 504)) {
          await new Promise((r) => window.setTimeout(r, 600));
          continue;
        }
        let msg = `请求失败 (${res.status})`;
        let code = '';
        try {
          const data = (await res.json()) as { error?: string; code?: string };
          if (data.error) msg = data.error;
          if (data.code) code = data.code;
        } catch {
          // ignore
        }
        if (res.status === 401 && code === 'UNAUTHORIZED' && !url.startsWith('/api/auth/')) {
          window.dispatchEvent(new CustomEvent('tg-auth-expired', { detail: msg }));
        }
        throw new Error(msg);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => window.setTimeout(r, 600));
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('请求失败');
}

export const api = {
  // ==========================================
  // 用户认证、个人中心与管理员接口
  // ==========================================
  getAuthBootstrap() {
    return request<AuthBootstrapState>('/api/auth/bootstrap');
  },

  setupInitialAdmin(payload: {
    username: string;
    password: string;
    displayName: string;
    department?: string;
    email?: string;
  }) {
    return request<{ user: PublicUser; token: string; message: string }>('/api/auth/setup-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  register(payload: {
    username: string;
    password: string;
    displayName: string;
    department?: string;
    email?: string;
  }) {
    return request<{ user: PublicUser; token: string }>('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  login(payload: { username: string; password: string; rememberMe?: boolean }) {
    return request<{ user: PublicUser; token: string }>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  logout() {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  getMe() {
    return request<{
      user: PublicUser;
      sessions: UserSessionInfo[];
      aiUsageToday: number;
      aiDailyLimit: number;
      aiConfigured: boolean;
      shareAiWithLearners: boolean;
    }>('/api/auth/me');
  },

  updateProfile(payload: { displayName: string; department: string; email: string }) {
    return request<{ user: PublicUser }>('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  changePassword(payload: { oldPassword: string; newPassword: string }) {
    return request<{ ok: boolean; message: string }>('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  revokeSession(sessionId: string) {
    return request<{ ok: boolean }>(`/api/auth/sessions/${sessionId}`, { method: 'DELETE' });
  },

  adminGetOverview() {
    return request<AdminOverviewStats>('/api/admin/overview');
  },

  adminListUsers(q?: string) {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    return request<AdminUserSummary[]>(`/api/admin/users?${sp.toString()}`);
  },

  adminGetUserDetail(id: string) {
    return request<AdminLearnerDetail>(`/api/admin/users/${id}/detail`);
  },

  async adminDownloadTeamExcel() {
    const res = await fetch('/api/admin/export/excel', { credentials: 'same-origin' });
    if (!res.ok) throw new Error('导出团队实训成绩表失败');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `通关学院_团队实训成绩表_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  adminCreateUser(payload: {
    username: string;
    password: string;
    displayName: string;
    department?: string;
    email?: string;
    role: UserRole;
    aiDailyLimit?: number;
  }) {
    return request<PublicUser>('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  adminUpdateUser(
    id: string,
    payload: {
      displayName?: string;
      department?: string;
      email?: string;
      role?: UserRole;
      status?: UserStatus;
      aiDailyLimit?: number;
    }
  ) {
    return request<PublicUser>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  adminResetPassword(id: string, newPassword: string) {
    return request<{ ok: boolean; message: string }>(`/api/admin/users/${id}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword }),
    });
  },

  adminDeleteUser(id: string) {
    return request<{ ok: boolean }>(`/api/admin/users/${id}`, { method: 'DELETE' });
  },

  adminUpdatePolicy(policy: Partial<TeamPolicySettings>) {
    return request<{ ok: boolean; teamPolicy: TeamPolicySettings }>('/api/admin/policy', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(policy),
    });
  },
  listDeclarations(params?: { direction?: string; status?: string; q?: string }) {
    const sp = new URLSearchParams();
    if (params?.direction) sp.set('direction', params.direction);
    if (params?.status) sp.set('status', params.status);
    if (params?.q) sp.set('q', params.q);
    return request<DeclarationWithSummary[]>(`/api/declarations?${sp.toString()}`);
  },

  getDeclaration(id: string) {
    return request<Declaration>(`/api/declarations/${id}`);
  },

  createDeclaration(data: Partial<Declaration>) {
    return request<Declaration>('/api/declarations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  },

  updateDeclaration(id: string, data: Declaration) {
    return request<Declaration>(`/api/declarations/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  },

  deleteDeclaration(id: string) {
    return request<{ ok: boolean }>(`/api/declarations/${id}`, { method: 'DELETE' });
  },

  duplicateDeclaration(id: string) {
    return request<Declaration>(`/api/declarations/${id}/duplicate`, { method: 'POST' });
  },

  archiveDeclarationToLibrary(id: string, declaration: Declaration) {
    return request<{
      ok: boolean;
      createdCount: number;
      updatedCount: number;
      skippedCount: number;
      hsLibrary: HsLibraryEntry[];
    }>(`/api/declarations/${id}/archive-to-library`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(declaration),
    });
  },

  auditRules(declaration: Declaration) {
    return request<AuditReport>('/api/audit/rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(declaration),
    });
  },

  auditAi(declaration: Declaration) {
    return request<{ mode: 'live_ai' | 'demo_fallback'; notice?: string; issues: AuditIssue[] }>('/api/audit/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(declaration),
    });
  },

  calculateTax(declaration: Declaration, allocationMethod: 'value' | 'weight', autoEstimateInsurance: boolean) {
    return request<TaxCalculationResult>('/api/tax/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ declaration, allocationMethod, autoEstimateInsurance }),
    });
  },

  async extractDocument(file: File, direction: DeclarationDirection, docType: string): Promise<ExtractResponse> {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('direction', direction);
    fd.append('docType', docType);
    return request<ExtractResponse>('/api/documents/extract', {
      method: 'POST',
      body: fd,
    });
  },

  async extractDocumentBundle(
    files: File[],
    direction: DeclarationDirection,
    docTypes?: string[]
  ): Promise<ExtractResponse> {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    fd.append('direction', direction);
    if (docTypes && docTypes.length > 0) {
      fd.append('docTypes', JSON.stringify(docTypes));
    }
    return request<ExtractResponse>('/api/documents/extract-bundle', {
      method: 'POST',
      body: fd,
    });
  },

  extractDocumentText(text: string, direction: DeclarationDirection, docType: string) {
    return request<ExtractResponse>('/api/documents/extract-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, direction, docType }),
    });
  },

  async downloadExcel(declaration: Declaration) {
    const res = await fetchWithTimeout('/api/declarations/export/excel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(declaration),
    });
    if (!res.ok) throw new Error('导出成套口岸单证包失败');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `成套口岸单证包_${declaration.internalNo || 'export'}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async downloadXml(declaration: Declaration) {
    const res = await fetchWithTimeout('/api/declarations/export/xml', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(declaration),
    });
    if (!res.ok) throw new Error('导出单一窗口 XML 失败');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `单一窗口导入报文_${declaration.internalNo || 'export'}.xml`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async downloadInvoiceNotice(declaration: Declaration) {
    const res = await fetchWithTimeout('/api/declarations/export/invoice-notice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(declaration),
    });
    if (!res.ok) throw new Error('导出工厂开票通知单失败');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `工厂开票通知单_${declaration.internalNo || 'export'}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async downloadMonthlyLedger(month = 'all', direction = 'all') {
    const sp = new URLSearchParams();
    if (month && month !== 'all') sp.set('month', month);
    if (direction && direction !== 'all') sp.set('direction', direction);
    const urlPath = `/api/declarations/export/monthly-ledger?${sp.toString()}`;
    let res = await fetchWithTimeout(urlPath, {}, 30000);
    if (!res.ok && (res.status === 502 || res.status === 503 || res.status === 504)) {
      await new Promise((r) => window.setTimeout(r, 600));
      res = await fetchWithTimeout(urlPath, {}, 30000);
    }
    if (!res.ok) throw new Error('导出月度对账汇总表失败');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `月度报关对账汇总_${month === 'all' ? '全部' : month}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  searchHs(q?: string) {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    return request<HsLibraryEntry[]>(`/api/hs?${sp.toString()}`);
  },

  searchTariffCatalog(params: {
    q?: string;
    section?: string;
    chapter?: string;
    page?: number;
    pageSize?: number;
  }) {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.section && params.section !== 'all') sp.set('section', params.section);
    if (params.chapter) sp.set('chapter', params.chapter);
    if (params.page) sp.set('page', String(params.page));
    if (params.pageSize) sp.set('pageSize', String(params.pageSize));
    return request<TariffSearchResponse>(`/api/hs/tariff?${sp.toString()}`);
  },

  lookupTariffByCode(code: string) {
    return request<TariffCatalogEntry>(`/api/hs/tariff/${encodeURIComponent(code)}`);
  },

  async downloadHsTemplate() {
    const res = await fetch('/api/hs/template', { credentials: 'same-origin' });
    if (!res.ok) throw new Error('下载 HS 导入模板失败');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '通关学院_HS归类库标准导入模板.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async downloadHsExport() {
    const res = await fetch('/api/hs/export', { credentials: 'same-origin' });
    if (!res.ok) throw new Error('导出 HS 归类库失败');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `通关学院_常用HS归类库_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  previewHsImport(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    return request<HsImportPreviewResult>('/api/hs/import/preview', {
      method: 'POST',
      body: fd,
    });
  },

  commitHsImport(items: HsImportItemInput[], duplicateStrategy: 'skip' | 'overwrite') {
    return request<HsImportCommitResult>('/api/hs/import/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, duplicateStrategy }),
    });
  },

  listTemplates() {
    return request<DeclarationTemplate[]>('/api/templates');
  },

  createTemplate(payload: {
    declarationId?: string;
    declaration?: Declaration;
    name: string;
    note?: string;
    customerTag?: string;
    scope: DeclarationTemplateScope;
  }) {
    return request<DeclarationTemplate>('/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  createDeclarationFromTemplate(templateId: string) {
    return request<{ declaration: Declaration; templateName: string }>(
      `/api/templates/${templateId}/create-declaration`,
      { method: 'POST' }
    );
  },

  deleteTemplate(templateId: string) {
    return request<{ ok: boolean }>(`/api/templates/${templateId}`, { method: 'DELETE' });
  },

  saveHs(entry: Partial<HsLibraryEntry>) {
    return request<HsLibraryEntry>('/api/hs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
  },

  markHsUsed(id: string) {
    return request<{ ok: boolean }>(`/api/hs/${id}/use`, { method: 'POST' });
  },

  deleteHs(id: string) {
    return request<{ ok: boolean }>(`/api/hs/${id}`, { method: 'DELETE' });
  },

  suggestHs(query: string, direction: DeclarationDirection) {
    return request<{ mode: 'live_ai' | 'demo_fallback'; notice?: string; suggestions: AiHsSuggestion[] }>(
      '/api/hs/suggest',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, direction }),
      }
    );
  },

  getSettings() {
    return request<AppSettings>('/api/settings');
  },

  saveSettings(settings: AppSettings) {
    return request<AppSettings>('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
  },

  testAi(ai: AppSettings['ai']) {
    return request<{ ok: boolean; message: string; latencyMs: number }>('/api/settings/test-ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ai }),
    });
  },

  // ==========================================
  // 新手实训平台接口
  // ==========================================
  getTrainingOverview() {
    return request<TrainingOverview>('/api/training/overview');
  },

  getTrainingLesson(id: string) {
    return request<{ lesson: TrainingLesson; progress: LessonProgress; declaration: Declaration }>(
      `/api/training/lessons/${id}`
    );
  },

  saveLessonDraft(id: string, declaration: Declaration) {
    return request<{ ok: boolean }>(`/api/training/lessons/${id}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ declaration }),
    });
  },

  resetLesson(id: string) {
    return request<{ ok: boolean; declaration: Declaration }>(`/api/training/lessons/${id}/reset`, {
      method: 'POST',
    });
  },

  submitLesson(id: string, declaration: Declaration, elapsedSeconds?: number) {
    return request<{ report: GradingReport; overview: TrainingOverview }>(
      `/api/training/lessons/${id}/submit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ declaration, elapsedSeconds }),
      }
    );
  },

  createRandomDrill(faultCount = 3, focusCategory?: string) {
    return request<{ lesson: TrainingLesson; declaration: Declaration }>('/api/training/random-drill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ faultCount, focusCategory }),
    });
  },

  submitRandomDrill(id: string, declaration: Declaration, elapsedSeconds?: number) {
    return request<{ report: GradingReport; overview: TrainingOverview }>(
      `/api/training/random-drill/${id}/submit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ declaration, elapsedSeconds }),
      }
    );
  },

  getHsQuiz(topic: HsQuizTopic = 'all', count = 5) {
    const sp = new URLSearchParams({ topic, count: String(count) });
    return request<{ topic: HsQuizTopic; questions: HsQuizQuestion[] }>(`/api/training/hs-quiz?${sp.toString()}`);
  },

  submitHsQuiz(answers: HsQuizAnswerSubmission[]) {
    return request<{ report: HsQuizReport; overview: TrainingOverview }>('/api/training/hs-quiz/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers }),
    });
  },

  listMistakes() {
    return request<MistakeRecord[]>('/api/training/mistakes');
  },

  toggleMistakeMastered(id: string) {
    return request<MistakeRecord>(`/api/training/mistakes/${id}/toggle-master`, {
      method: 'POST',
    });
  },

  askMentor(question: string, context?: { lessonTitle?: string; briefing?: string; currentSummary?: string }) {
    return request<{ mode: 'live_ai' | 'local_mentor'; answer: string }>('/api/training/mentor/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, context }),
    });
  },

  reviewSubmission(payload: {
    lessonTitle: string;
    score: number;
    failedTitles: string[];
    auditErrorTitles: string[];
  }) {
    return request<{ mode: 'live_ai' | 'local_mentor'; comment: string }>('/api/training/mentor/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  generateAiLesson(payload: {
    industryPrompt: string;
    direction: DeclarationDirection;
    difficulty: 1 | 2 | 3;
  }) {
    return request<{ mode: 'live_ai' | 'local_fallback'; lesson: TrainingLesson; declaration: Declaration }>(
      '/api/training/ai-lesson',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  },

  suggestSpecModel(payload: {
    direction: DeclarationDirection;
    itemName: string;
    enName?: string;
    hsCode?: string;
    currentSpec?: string;
    templateElements?: string[];
  }) {
    return request<{ mode: 'live_ai' | 'local_fallback'; specModel: string; explanation: string }>(
      '/api/training/ai-spec-helper',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  },

  async downloadLearningArchive() {
    const res = await fetch('/api/training/archive/export', { credentials: 'same-origin' });
    if (!res.ok) throw new Error('导出学习存档失败');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `通关学院_学习存档_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  importLearningArchive(archive: unknown) {
    return request<{
      ok: boolean;
      summary: { progressCount: number; submissionCount: number; mistakeCount: number; hsCount: number };
      overview: TrainingOverview;
    }>('/api/training/archive/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(archive),
    });
  },
};

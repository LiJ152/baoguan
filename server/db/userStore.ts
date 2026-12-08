import crypto from 'node:crypto';
import {
  AdminLearnerDetail,
  AdminOverviewStats,
  AdminUserSummary,
  AppSettings,
  PublicUser,
  TeamPolicySettings,
  UserRole,
  UserSessionInfo,
  UserStatus,
} from '../../shared/types/index.js';
import { TRAINING_LESSONS } from '../../shared/training/lessons.js';
import {
  db,
  DEFAULT_ADMIN_USER_ID,
  getSettings,
  getTrainingOverview,
  listMistakes,
} from './database.js';
import { isLocalOcrAvailable } from '../services/parser/localOcr.js';

const AVATAR_COLORS = [
  '#1d4ed8',
  '#0f766e',
  '#4338ca',
  '#b45309',
  '#0369a1',
  '#7c3aed',
  '#047857',
  '#be123c',
];

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function normalizeUsername(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function validateUsername(raw: string): string {
  const username = normalizeUsername(raw);
  if (!/^[a-z0-9][a-z0-9_-]{2,23}$/.test(username)) {
    throw new Error('账号需为 3~24 位字母或数字开头，仅支持字母、数字、下划线或短横线');
  }
  return username;
}

export function validatePassword(raw: string): string {
  const password = String(raw || '');
  if (password.length < 6 || password.length > 64) {
    throw new Error('密码长度需在 6~64 位之间');
  }
  return password;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexKey] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hexKey, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function mapUserRow(r: Record<string, unknown>): PublicUser {
  return {
    id: String(r.id),
    username: String(r.username),
    displayName: String(r.display_name),
    email: String(r.email || ''),
    department: String(r.department || ''),
    role: (String(r.role) === 'admin' ? 'admin' : 'learner') as UserRole,
    status: (String(r.status) === 'disabled' ? 'disabled' : 'active') as UserStatus,
    avatarColor: String(r.avatar_color || '#1d4ed8'),
    aiDailyLimit: Number(r.ai_daily_limit ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    lastLoginAt: r.last_login_at ? String(r.last_login_at) : undefined,
  };
}

export function countUsers(): number {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  return Number(row?.cnt || 0);
}

export function hasAdminUser(): boolean {
  const row = db
    .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND status = 'active'")
    .get() as { cnt: number };
  return Number(row?.cnt || 0) > 0;
}

export function getPublicUserById(userId: string): PublicUser | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapUserRow(row) : null;
}

export function getPublicUserByUsername(rawUsername: string): PublicUser | null {
  const username = normalizeUsername(rawUsername);
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as
    | Record<string, unknown>
    | undefined;
  return row ? mapUserRow(row) : null;
}

/**
 * 首次初始化创建创始人管理员（使用 DEFAULT_ADMIN_USER_ID 自动接管所有历史数据）
 */
export function setupInitialAdmin(input: {
  username: string;
  password: string;
  displayName?: string;
  department?: string;
  email?: string;
}): PublicUser {
  if (countUsers() > 0) {
    throw new Error('系统已完成初始化，请直接登录');
  }
  const username = validateUsername(input.username);
  const password = validatePassword(input.password);
  const displayName = String(input.displayName || '').trim() || '系统管理员';
  const department = String(input.department || '').trim() || '关务管理部';
  const email = String(input.email || '').trim();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);
  const avatarColor = pickAvatarColor(username);

  db.prepare(
    `INSERT INTO users (
      id, username, display_name, email, department, role, status,
      password_hash, avatar_color, ai_daily_limit, created_at, updated_at, last_login_at
    ) VALUES (?, ?, ?, ?, ?, 'admin', 'active', ?, ?, -1, ?, ?, ?)`
  ).run(
    DEFAULT_ADMIN_USER_ID,
    username,
    displayName,
    email,
    department,
    passwordHash,
    avatarColor,
    now,
    now,
    now
  );

  return getPublicUserById(DEFAULT_ADMIN_USER_ID)!;
}

export function createUser(input: {
  username: string;
  password: string;
  displayName?: string;
  department?: string;
  email?: string;
  role?: UserRole;
  aiDailyLimit?: number;
}): PublicUser {
  const username = validateUsername(input.username);
  const password = validatePassword(input.password);
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    throw new Error(`账号「${username}」已被占用，请换一个账号名`);
  }

  const id = `user-${crypto.randomUUID().slice(0, 10)}`;
  const displayName = String(input.displayName || '').trim() || username;
  const department = String(input.department || '').trim();
  const email = String(input.email || '').trim();
  const role: UserRole = input.role === 'admin' ? 'admin' : 'learner';
  const aiDailyLimit =
    typeof input.aiDailyLimit === 'number' && Number.isFinite(input.aiDailyLimit)
      ? Math.round(input.aiDailyLimit)
      : role === 'admin'
        ? -1
        : 0;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);
  const avatarColor = pickAvatarColor(username);

  db.prepare(
    `INSERT INTO users (
      id, username, display_name, email, department, role, status,
      password_hash, avatar_color, ai_daily_limit, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`
  ).run(
    id,
    username,
    displayName,
    email,
    department,
    role,
    passwordHash,
    avatarColor,
    aiDailyLimit,
    now,
    now
  );

  return getPublicUserById(id)!;
}

export function authenticateUser(rawUsername: string, rawPassword: string): PublicUser {
  const username = normalizeUsername(rawUsername);
  const password = String(rawPassword || '');
  if (!username || !password) {
    throw new Error('请输入账号和密码');
  }
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as
    | Record<string, unknown>
    | undefined;
  if (!row || !verifyPassword(password, String(row.password_hash || ''))) {
    throw new Error('账号或密码不正确');
  }
  if (String(row.status) === 'disabled') {
    throw new Error('该账号已被管理员停用，请联系管理员');
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').run(
    now,
    now,
    String(row.id)
  );
  return getPublicUserById(String(row.id))!;
}

export function createUserSession(
  userId: string,
  options?: { userAgent?: string; rememberMe?: boolean }
): { token: string; sessionId: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const sessionId = `sess-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date();
  const ttlDays = options?.rememberMe ? 30 : 7;
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();
  const ua = String(options?.userAgent || '').slice(0, 220);

  // 清理已过期会话
  db.prepare('DELETE FROM user_sessions WHERE expires_at <= ?').run(nowIso);

  db.prepare(
    `INSERT INTO user_sessions (id, user_id, token_hash, user_agent, expires_at, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(sessionId, userId, tokenHash, ua, expiresAt, nowIso, nowIso);

  return { token: rawToken, sessionId, expiresAt };
}

export function getSessionByToken(
  rawToken: string
): { user: PublicUser; sessionId: string } | null {
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = hashSessionToken(rawToken);
  const nowIso = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT s.id as session_id, s.expires_at, u.*
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as Record<string, unknown> | undefined;

  if (!row) return null;
  if (String(row.expires_at) <= nowIso) {
    db.prepare('DELETE FROM user_sessions WHERE id = ?').run(String(row.session_id));
    return null;
  }
  if (String(row.status) !== 'active') {
    return null;
  }

  db.prepare('UPDATE user_sessions SET last_seen_at = ? WHERE id = ?').run(
    nowIso,
    String(row.session_id)
  );
  return {
    user: mapUserRow(row),
    sessionId: String(row.session_id),
  };
}

export function revokeSessionByToken(rawToken: string): void {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(tokenHash);
}

export function revokeAllUserSessions(userId: string, exceptSessionId?: string): number {
  if (exceptSessionId) {
    const res = db
      .prepare('DELETE FROM user_sessions WHERE user_id = ? AND id != ?')
      .run(userId, exceptSessionId);
    return Number(res.changes || 0);
  }
  const res = db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(userId);
  return Number(res.changes || 0);
}

export function listUserSessions(
  userId: string,
  currentSessionId?: string
): UserSessionInfo[] {
  const nowIso = new Date().toISOString();
  const rows = db
    .prepare(
      `SELECT id, user_agent, created_at, last_seen_at, expires_at
       FROM user_sessions
       WHERE user_id = ? AND expires_at > ?
       ORDER BY last_seen_at DESC`
    )
    .all(userId, nowIso) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    userAgent: String(r.user_agent || '未知浏览器'),
    createdAt: String(r.created_at),
    lastSeenAt: String(r.last_seen_at),
    expiresAt: String(r.expires_at),
    isCurrent: String(r.id) === currentSessionId,
  }));
}

export function revokeSessionById(userId: string, sessionId: string): boolean {
  const res = db
    .prepare('DELETE FROM user_sessions WHERE id = ? AND user_id = ?')
    .run(sessionId, userId);
  return Number(res.changes || 0) > 0;
}

export function updateUserProfile(
  userId: string,
  patch: { displayName?: string; department?: string; email?: string }
): PublicUser {
  const current = getPublicUserById(userId);
  if (!current) throw new Error('用户不存在');
  const displayName =
    patch.displayName !== undefined ? String(patch.displayName).trim() : current.displayName;
  if (!displayName) {
    throw new Error('显示名称不能为空');
  }
  const department =
    patch.department !== undefined ? String(patch.department).trim() : current.department;
  const email = patch.email !== undefined ? String(patch.email).trim() : current.email;
  const now = new Date().toISOString();

  db.prepare(
    'UPDATE users SET display_name = ?, department = ?, email = ?, updated_at = ? WHERE id = ?'
  ).run(displayName.slice(0, 32), department.slice(0, 40), email.slice(0, 80), now, userId);

  return getPublicUserById(userId)!;
}

export function changeUserPassword(
  userId: string,
  oldPassword: string,
  newPassword: string,
  currentSessionId?: string
): void {
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as
    | { password_hash: string }
    | undefined;
  if (!row) throw new Error('用户不存在');
  if (!verifyPassword(oldPassword, row.password_hash)) {
    throw new Error('当前密码不正确');
  }
  const validated = validatePassword(newPassword);
  if (validated === oldPassword) {
    throw new Error('新密码不能与旧密码相同');
  }
  const nextHash = hashPassword(validated);
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    nextHash,
    now,
    userId
  );
  // 改密后自动踢掉其他设备的登录态
  revokeAllUserSessions(userId, currentSessionId);
}

// ==========================================
// AI 配额计数、脱敏配置与访问控制
// ==========================================

function getTodayDatePrefix(): string {
  // 按本地日期统计今日调用次数
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getUserDailyAiUsage(userId: string): number {
  const todayPrefix = `${getTodayDatePrefix()}%`;
  const row = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM ai_usage_logs WHERE user_id = ? AND created_at LIKE ?`
    )
    .get(userId, todayPrefix) as { cnt: number };
  return Number(row?.cnt || 0);
}

export function recordAiUsage(userId: string, action: string, mode = 'live_ai'): void {
  const d = new Date();
  const localTs = `${getTodayDatePrefix()}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  db.prepare(
    'INSERT INTO ai_usage_logs (id, user_id, action, mode, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(`aiu-${crypto.randomUUID().slice(0, 10)}`, userId, action, mode, localTs);
}

export function getEffectiveAiDailyLimit(user: PublicUser, policy: TeamPolicySettings): number {
  if (user.role === 'admin') return -1; // 管理员不限
  if (user.aiDailyLimit < 0) return -1;
  if (user.aiDailyLimit > 0) return user.aiDailyLimit;
  return policy.defaultDailyAiLimit <= 0 ? -1 : policy.defaultDailyAiLimit;
}

export function checkUserAiAccess(user: PublicUser): {
  allowed: boolean;
  reason?: string;
  usedToday: number;
  dailyLimit: number;
  aiConfigured: boolean;
} {
  const settings = getSettings();
  const policy: TeamPolicySettings = settings.teamPolicy || {
    allowSelfRegister: true,
    shareAiWithLearners: true,
    defaultDailyAiLimit: 30,
  };
  const aiConfigured = Boolean(settings.ai.apiKey?.trim());
  const usedToday = getUserDailyAiUsage(user.id);
  const dailyLimit = getEffectiveAiDailyLimit(user, policy);

  if (user.role === 'admin') {
    return { allowed: true, usedToday, dailyLimit: -1, aiConfigured };
  }

  if (!policy.shareAiWithLearners) {
    return {
      allowed: false,
      reason: '管理员当前未开启「全员共享 AI 接口」，请联系管理员开启后再试',
      usedToday,
      dailyLimit: 0,
      aiConfigured,
    };
  }

  if (dailyLimit > 0 && usedToday >= dailyLimit) {
    return {
      allowed: false,
      reason: `你今日的 AI 调用额度已用完（${usedToday}/${dailyLimit} 次），明日自动重置或联系管理员调高额度`,
      usedToday,
      dailyLimit,
      aiConfigured,
    };
  }

  return { allowed: true, usedToday, dailyLimit, aiConfigured };
}

function isVisionReady(ai: AppSettings['ai']): boolean {
  const hasMainKey = Boolean(ai.apiKey?.trim());
  const hasDedicatedVision = Boolean(
    ai.visionModel?.trim() && (ai.visionApiKey?.trim() || ai.apiKey?.trim())
  );
  if (hasDedicatedVision) return true;
  if (!hasMainKey) return false;
  if (ai.provider === 'gemini') return true;
  const m = (ai.model || '').toLowerCase();
  return /vl|vision|gpt-4o|gpt-4\.1|claude-3|doubao-.*vision|qwen.*vl/i.test(m);
}

/**
 * 按当前用户角色返回系统设置：
 * - 管理员：拿到完整配置（含 API Key 以便管理维护）
 * - 普通学员：严格剔除真实 apiKey 与 visionApiKey，仅返回只读状态与今日 AI 额度
 */
export function getSettingsForUser(user: PublicUser): AppSettings {
  const full = getSettings();
  const policy: TeamPolicySettings = full.teamPolicy || {
    allowSelfRegister: true,
    shareAiWithLearners: true,
    defaultDailyAiLimit: 30,
  };
  const aiConfigured = Boolean(full.ai.apiKey?.trim());
  const visionConfigured = isVisionReady(full.ai);
  const localOcrAvailable = isLocalOcrAvailable();
  const usedToday = getUserDailyAiUsage(user.id);
  const dailyLimit = getEffectiveAiDailyLimit(user, policy);

  if (user.role === 'admin') {
    return {
      ...full,
      aiConfigured,
      visionConfigured,
      localOcrAvailable,
      aiManagedByAdmin: false,
      myAiUsageToday: usedToday,
      myAiDailyLimit: -1,
    };
  }

  return {
    ...full,
    ai: {
      ...full.ai,
      apiKey: '', // 绝不向普通学员泄露真实密钥原文
      visionApiKey: '', // 绝不泄露视觉辅助模型密钥
    },
    aiConfigured: aiConfigured && policy.shareAiWithLearners,
    visionConfigured: visionConfigured && policy.shareAiWithLearners,
    localOcrAvailable,
    aiManagedByAdmin: true,
    myAiUsageToday: usedToday,
    myAiDailyLimit: policy.shareAiWithLearners ? dailyLimit : 0,
  };
}

// ==========================================
// 管理员控制台：全员进度统计 & 账号管理
// ==========================================

export function adminListUsersWithStats(q?: string): AdminUserSummary[] {
  const settings = getSettings();
  const policy: TeamPolicySettings = settings.teamPolicy || {
    allowSelfRegister: true,
    shareAiWithLearners: true,
    defaultDailyAiLimit: 30,
  };
  const totalLessons = TRAINING_LESSONS.length;
  const todayPrefix = `${getTodayDatePrefix()}%`;

  const rows = db
    .prepare('SELECT * FROM users ORDER BY CASE role WHEN \'admin\' THEN 0 ELSE 1 END, created_at ASC')
    .all() as Array<Record<string, unknown>>;

  let list: AdminUserSummary[] = rows.map((r) => {
    const u = mapUserRow(r);
    const passedRow = db
      .prepare(
        "SELECT COUNT(*) as cnt FROM training_progress WHERE user_id = ? AND status = 'passed'"
      )
      .get(u.id) as { cnt: number };
    const subRow = db
      .prepare(
        'SELECT COUNT(*) as cnt, COALESCE(AVG(score), 0) as avg_score FROM training_submissions WHERE user_id = ?'
      )
      .get(u.id) as { cnt: number; avg_score: number };
    const mistakeRow = db
      .prepare('SELECT COUNT(*) as cnt FROM mistake_book WHERE user_id = ? AND mastered = 0')
      .get(u.id) as { cnt: number };
    const decRow = db
      .prepare('SELECT COUNT(*) as cnt FROM declarations WHERE user_id = ?')
      .get(u.id) as { cnt: number };
    const aiTodayRow = db
      .prepare('SELECT COUNT(*) as cnt FROM ai_usage_logs WHERE user_id = ? AND created_at LIKE ?')
      .get(u.id, todayPrefix) as { cnt: number };
    const aiTotalRow = db
      .prepare('SELECT COUNT(*) as cnt FROM ai_usage_logs WHERE user_id = ?')
      .get(u.id) as { cnt: number };

    return {
      ...u,
      passedLessons: Number(passedRow?.cnt || 0),
      totalLessons,
      averageScore: Math.round(Number(subRow?.avg_score || 0)),
      totalSubmissions: Number(subRow?.cnt || 0),
      unmasteredMistakes: Number(mistakeRow?.cnt || 0),
      declarationsCount: Number(decRow?.cnt || 0),
      aiUsageToday: Number(aiTodayRow?.cnt || 0),
      aiUsageTotal: Number(aiTotalRow?.cnt || 0),
      effectiveAiDailyLimit: getEffectiveAiDailyLimit(u, policy),
    };
  });

  if (q?.trim()) {
    const kw = q.trim().toLowerCase();
    list = list.filter(
      (u) =>
        u.username.toLowerCase().includes(kw) ||
        u.displayName.toLowerCase().includes(kw) ||
        u.department.toLowerCase().includes(kw) ||
        u.email.toLowerCase().includes(kw)
    );
  }
  return list;
}

export function adminGetOverviewStats(): AdminOverviewStats {
  const settings = getSettings();
  const policy: TeamPolicySettings = settings.teamPolicy || {
    allowSelfRegister: true,
    shareAiWithLearners: true,
    defaultDailyAiLimit: 30,
  };
  const users = adminListUsersWithStats();
  const activeUsers = users.filter((u) => u.status === 'active').length;
  const disabledUsers = users.length - activeUsers;
  const adminCount = users.filter((u) => u.role === 'admin' && u.status === 'active').length;
  const avgPassedLessons =
    users.length > 0
      ? Math.round((users.reduce((sum, u) => sum + u.passedLessons, 0) / users.length) * 10) / 10
      : 0;
  const totalSubmissions = users.reduce((sum, u) => sum + u.totalSubmissions, 0);
  const aiUsageToday = users.reduce((sum, u) => sum + u.aiUsageToday, 0);
  const aiUsageTotal = users.reduce((sum, u) => sum + u.aiUsageTotal, 0);

  return {
    totalUsers: users.length,
    activeUsers,
    disabledUsers,
    adminCount,
    avgPassedLessons,
    totalLessons: TRAINING_LESSONS.length,
    totalSubmissions,
    aiUsageToday,
    aiUsageTotal,
    aiConfigured: Boolean(settings.ai.apiKey?.trim()),
    teamPolicy: policy,
  };
}

export function adminGetUserDetail(targetUserId: string): AdminLearnerDetail | null {
  const user = getPublicUserById(targetUserId);
  if (!user) return null;

  const settings = getSettings();
  const policy: TeamPolicySettings = settings.teamPolicy || {
    allowSelfRegister: true,
    shareAiWithLearners: true,
    defaultDailyAiLimit: 30,
  };
  const overview = getTrainingOverview(user.id);
  const mistakes = listMistakes(user.id).filter((m) => !m.mastered);
  const todayPrefix = `${getTodayDatePrefix()}%`;
  const decRow = db
    .prepare('SELECT COUNT(*) as cnt FROM declarations WHERE user_id = ?')
    .get(user.id) as { cnt: number };
  const aiTodayRow = db
    .prepare('SELECT COUNT(*) as cnt FROM ai_usage_logs WHERE user_id = ? AND created_at LIKE ?')
    .get(user.id, todayPrefix) as { cnt: number };
  const aiTotalRow = db
    .prepare('SELECT COUNT(*) as cnt FROM ai_usage_logs WHERE user_id = ?')
    .get(user.id) as { cnt: number };

  return {
    user,
    rankTitle: overview.rankTitle,
    rankLevel: overview.rankLevel,
    passedCount: overview.passedCount,
    totalLessons: overview.totalLessons,
    averageScore: overview.averageScore,
    totalSubmissions: overview.totalSubmissions,
    unmasteredMistakes: overview.unmasteredMistakes,
    declarationsCount: Number(decRow?.cnt || 0),
    aiUsageToday: Number(aiTodayRow?.cnt || 0),
    aiUsageTotal: Number(aiTotalRow?.cnt || 0),
    effectiveAiDailyLimit: getEffectiveAiDailyLimit(user, policy),
    lessons: overview.lessons.map((l) => ({
      id: l.id,
      order: l.order,
      title: l.title,
      status: l.progress.status,
      bestScore: l.progress.bestScore,
      stars: l.progress.stars,
      attempts: l.progress.attempts,
      lastPracticedAt: l.progress.lastPracticedAt,
    })),
    abilityDimensions: (overview.abilityRadar?.dimensions || []).map((d) => ({
      key: d.key,
      label: d.label,
      score: d.score,
      sampleCount: d.sampleCount,
    })),
    weakestLabel: overview.abilityRadar?.weakestLabel || '待积累样本',
    recentSubmissions: (overview.recentSubmissions || []).map((s) => ({
      id: s.id,
      lessonTitle: s.lessonTitle,
      score: s.score,
      passed: s.passed,
      submittedAt: s.submittedAt,
    })),
    unmasteredMistakeList: mistakes.slice(0, 12).map((m) => ({
      id: m.id,
      category: m.category,
      title: m.title,
      lessonTitle: m.lessonTitle,
      wrongCount: m.wrongCount,
      lastWrongAt: m.lastWrongAt,
    })),
  };
}

function countActiveAdmins(): number {
  const row = db
    .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND status = 'active'")
    .get() as { cnt: number };
  return Number(row?.cnt || 0);
}

export function adminUpdateUser(
  actorId: string,
  targetUserId: string,
  patch: {
    displayName?: string;
    department?: string;
    email?: string;
    role?: UserRole;
    status?: UserStatus;
    aiDailyLimit?: number;
  }
): PublicUser {
  const target = getPublicUserById(targetUserId);
  if (!target) throw new Error('目标用户不存在');

  const nextRole: UserRole = patch.role ?? target.role;
  const nextStatus: UserStatus = patch.status ?? target.status;

  if (actorId === targetUserId && nextStatus === 'disabled') {
    throw new Error('不能停用当前正在使用的管理员账号');
  }
  if (actorId === targetUserId && nextRole !== 'admin') {
    throw new Error('不能取消自己的管理员权限');
  }
  if (
    target.role === 'admin' &&
    target.status === 'active' &&
    (nextRole !== 'admin' || nextStatus !== 'active') &&
    countActiveAdmins() <= 1
  ) {
    throw new Error('系统至少需要保留 1 位活跃管理员');
  }

  const displayName =
    patch.displayName !== undefined ? String(patch.displayName).trim() || target.displayName : target.displayName;
  const department =
    patch.department !== undefined ? String(patch.department).trim() : target.department;
  const email = patch.email !== undefined ? String(patch.email).trim() : target.email;
  const aiDailyLimit =
    typeof patch.aiDailyLimit === 'number' && Number.isFinite(patch.aiDailyLimit)
      ? Math.round(patch.aiDailyLimit)
      : target.aiDailyLimit;
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE users
     SET display_name = ?, department = ?, email = ?, role = ?, status = ?, ai_daily_limit = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    displayName.slice(0, 32),
    department.slice(0, 40),
    email.slice(0, 80),
    nextRole,
    nextStatus,
    aiDailyLimit,
    now,
    targetUserId
  );

  // 停用账号后立即吊销其全部会话，强制踢下线
  if (nextStatus === 'disabled') {
    revokeAllUserSessions(targetUserId);
  }

  return getPublicUserById(targetUserId)!;
}

export function adminResetUserPassword(targetUserId: string, newPassword: string): void {
  const target = getPublicUserById(targetUserId);
  if (!target) throw new Error('目标用户不存在');
  const validated = validatePassword(newPassword);
  const nextHash = hashPassword(validated);
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    nextHash,
    now,
    targetUserId
  );
  // 重置密码后吊销其全部会话，要求用新密码重新登录
  revokeAllUserSessions(targetUserId);
}

export function adminDeleteUser(actorId: string, targetUserId: string): void {
  const target = getPublicUserById(targetUserId);
  if (!target) throw new Error('目标用户不存在');
  if (actorId === targetUserId) {
    throw new Error('不能删除当前登录的管理员账号');
  }
  if (target.role === 'admin' && target.status === 'active' && countActiveAdmins() <= 1) {
    throw new Error('系统至少需要保留 1 位活跃管理员');
  }
  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(targetUserId);
    db.prepare('DELETE FROM ai_usage_logs WHERE user_id = ?').run(targetUserId);
    db.prepare('DELETE FROM declarations WHERE user_id = ?').run(targetUserId);
    db.prepare('DELETE FROM upload_owners WHERE user_id = ?').run(targetUserId);
    db.prepare("DELETE FROM declaration_templates WHERE user_id = ? AND scope = 'personal'").run(
      targetUserId
    );
    db.prepare('DELETE FROM training_progress WHERE user_id = ?').run(targetUserId);
    db.prepare('DELETE FROM training_submissions WHERE user_id = ?').run(targetUserId);
    db.prepare('DELETE FROM mistake_book WHERE user_id = ?').run(targetUserId);
    db.prepare('DELETE FROM hs_quiz_attempts WHERE user_id = ?').run(targetUserId);
    db.prepare('DELETE FROM users WHERE id = ?').run(targetUserId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

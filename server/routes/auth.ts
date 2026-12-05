import { Router } from 'express';
import { AuthBootstrapState } from '../../shared/types/index.js';
import { getSettings } from '../db/database.js';
import {
  authenticateUser,
  changeUserPassword,
  countUsers,
  createUser,
  createUserSession,
  getUserDailyAiUsage,
  getEffectiveAiDailyLimit,
  hasAdminUser,
  listUserSessions,
  revokeSessionById,
  revokeSessionByToken,
  setupInitialAdmin,
  updateUserProfile,
} from '../db/userStore.js';
import {
  clearSessionCookie,
  createRateLimiter,
  requireAuth,
  setSessionCookie,
} from '../middleware/auth.js';

export const authRouter = Router();

// 登录防暴力撞库：单 IP 每 15 分钟最多 20 次尝试
const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: '登录尝试过于频繁，请 15 分钟后再试',
});

// 自助注册防脚本刷号：单 IP 每小时最多注册 8 个账号
const registerLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 8,
  message: '当前 IP 注册过于频繁，请稍后再试或联系管理员开通账号',
});

// 1. 首屏引导状态（公开接口：判断是否需要初始化管理员、是否已登录、是否开放注册）
authRouter.get('/bootstrap', (req, res) => {
  const settings = getSettings();
  const policy = settings.teamPolicy || {
    allowSelfRegister: true,
    shareAiWithLearners: true,
    defaultDailyAiLimit: 30,
  };
  const state: AuthBootstrapState = {
    hasAdmin: hasAdminUser() || countUsers() > 0,
    allowSelfRegister: Boolean(policy.allowSelfRegister),
    authenticated: Boolean(req.authUser),
    user: req.authUser || null,
    aiConfigured: Boolean(settings.ai.apiKey?.trim()),
  };
  res.json(state);
});

// 2. 首次初始化创建创始人管理员（自动接管原有单机数据）
authRouter.post('/setup-admin', (req, res) => {
  try {
    const { username, password, displayName, department, email } = req.body as Record<string, string>;
    const admin = setupInitialAdmin({
      username,
      password,
      displayName,
      department,
      email,
    });
    const session = createUserSession(admin.id, {
      userAgent: req.headers['user-agent'],
      rememberMe: true,
    });
    setSessionCookie(res, session.token, true);
    res.status(201).json({
      user: admin,
      token: session.token,
      message: '管理员主账号已创建，原有学习进度、报关单与 AI 配置已自动绑定至本账号',
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '初始化管理员失败' });
  }
});

// 3. 访客自助注册（默认开放，管理员可在后台随时关闭；带防刷限流）
authRouter.post('/register', registerLimiter.middleware, (req, res) => {
  try {
    if (countUsers() === 0) {
      return res.status(400).json({ error: '系统尚未初始化，请先创建管理员主账号' });
    }
    const settings = getSettings();
    const allowSelfRegister = settings.teamPolicy?.allowSelfRegister ?? true;
    if (!allowSelfRegister) {
      return res.status(403).json({ error: '管理员当前已关闭自助注册，请联系管理员开通账号' });
    }
    const { username, password, displayName, department, email } = req.body as Record<string, string>;
    const user = createUser({
      username,
      password,
      displayName,
      department,
      email,
      role: 'learner',
    });
    const session = createUserSession(user.id, {
      userAgent: req.headers['user-agent'],
      rememberMe: true,
    });
    setSessionCookie(res, session.token, true);
    res.status(201).json({ user, token: session.token });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '注册失败' });
  }
});

// 4. 账号密码登录（带防暴力撞库限流）
authRouter.post('/login', loginLimiter.middleware, (req, res) => {
  try {
    const { username, password, rememberMe } = req.body as {
      username: string;
      password: string;
      rememberMe?: boolean;
    };
    const user = authenticateUser(username, password);
    const session = createUserSession(user.id, {
      userAgent: req.headers['user-agent'],
      rememberMe: Boolean(rememberMe),
    });
    setSessionCookie(res, session.token, Boolean(rememberMe));
    res.json({ user, token: session.token });
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : '登录失败' });
  }
});

// 5. 退出登录
authRouter.post('/logout', (req, res) => {
  if (req.authToken) {
    revokeSessionByToken(req.authToken);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

// 6. 获取当前登录用户详情与活跃设备会话
authRouter.get('/me', requireAuth, (req, res) => {
  const user = req.authUser!;
  const settings = getSettings();
  const policy = settings.teamPolicy || {
    allowSelfRegister: true,
    shareAiWithLearners: true,
    defaultDailyAiLimit: 30,
  };
  const aiUsageToday = getUserDailyAiUsage(user.id);
  const aiDailyLimit =
    user.role === 'admin'
      ? -1
      : policy.shareAiWithLearners
        ? getEffectiveAiDailyLimit(user, policy)
        : 0;
  res.json({
    user,
    sessions: listUserSessions(user.id, req.authSessionId),
    aiUsageToday,
    aiDailyLimit,
    aiConfigured: Boolean(settings.ai.apiKey?.trim()),
    shareAiWithLearners: Boolean(policy.shareAiWithLearners),
  });
});

// 7. 更新个人资料
authRouter.put('/profile', requireAuth, (req, res) => {
  try {
    const { displayName, department, email } = req.body as {
      displayName?: string;
      department?: string;
      email?: string;
    };
    const updated = updateUserProfile(req.authUser!.id, { displayName, department, email });
    res.json({ user: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '更新资料失败' });
  }
});

// 8. 修改个人密码（自动踢掉其他设备）
authRouter.post('/change-password', requireAuth, (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body as {
      oldPassword: string;
      newPassword: string;
    };
    changeUserPassword(req.authUser!.id, oldPassword, newPassword, req.authSessionId);
    res.json({ ok: true, message: '密码修改成功，其他设备的登录态已自动退出' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '修改密码失败' });
  }
});

// 9. 踢掉指定活跃会话
authRouter.delete('/sessions/:sessionId', requireAuth, (req, res) => {
  const ok = revokeSessionById(req.authUser!.id, String(req.params.sessionId));
  if (!ok) return res.status(404).json({ error: '会话不存在或已过期' });
  res.json({ ok: true });
});

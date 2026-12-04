import { Router } from 'express';
import { TeamPolicySettings, UserRole, UserStatus } from '../../shared/types/index.js';
import { getSettings, saveSettings } from '../db/database.js';
import {
  adminDeleteUser,
  adminGetOverviewStats,
  adminListUsersWithStats,
  adminResetUserPassword,
  adminUpdateUser,
  createUser,
} from '../db/userStore.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

export const adminRouter = Router();

// 管理员路由全量要求已登录且角色为 admin
adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/overview', (_req, res) => {
  res.json(adminGetOverviewStats());
});

adminRouter.get('/users', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  res.json(adminListUsersWithStats(q));
});

adminRouter.post('/users', (req, res) => {
  try {
    const { username, password, displayName, department, email, role, aiDailyLimit } = req.body as {
      username: string;
      password: string;
      displayName?: string;
      department?: string;
      email?: string;
      role?: UserRole;
      aiDailyLimit?: number;
    };
    const created = createUser({
      username,
      password,
      displayName,
      department,
      email,
      role,
      aiDailyLimit,
    });
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '创建账号失败' });
  }
});

adminRouter.patch('/users/:id', (req, res) => {
  try {
    const { displayName, department, email, role, status, aiDailyLimit } = req.body as {
      displayName?: string;
      department?: string;
      email?: string;
      role?: UserRole;
      status?: UserStatus;
      aiDailyLimit?: number;
    };
    const updated = adminUpdateUser(req.authUser!.id, req.params.id, {
      displayName,
      department,
      email,
      role,
      status,
      aiDailyLimit,
    });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '更新账号失败' });
  }
});

adminRouter.post('/users/:id/reset-password', (req, res) => {
  try {
    const { newPassword } = req.body as { newPassword: string };
    adminResetUserPassword(req.params.id, newPassword);
    res.json({ ok: true, message: '密码已重置，该用户现有登录会话已全部下线' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '重置密码失败' });
  }
});

adminRouter.delete('/users/:id', (req, res) => {
  try {
    adminDeleteUser(req.authUser!.id, req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '删除账号失败' });
  }
});

adminRouter.put('/policy', (req, res) => {
  try {
    const body = req.body as Partial<TeamPolicySettings>;
    const current = getSettings();
    const prev = current.teamPolicy || {
      allowSelfRegister: true,
      shareAiWithLearners: true,
      defaultDailyAiLimit: 30,
    };
    const nextPolicy: TeamPolicySettings = {
      allowSelfRegister:
        body.allowSelfRegister !== undefined ? Boolean(body.allowSelfRegister) : prev.allowSelfRegister,
      shareAiWithLearners:
        body.shareAiWithLearners !== undefined
          ? Boolean(body.shareAiWithLearners)
          : prev.shareAiWithLearners,
      defaultDailyAiLimit:
        typeof body.defaultDailyAiLimit === 'number' && Number.isFinite(body.defaultDailyAiLimit)
          ? Math.max(0, Math.min(500, Math.round(body.defaultDailyAiLimit)))
          : prev.defaultDailyAiLimit,
    };
    saveSettings({ ...current, teamPolicy: nextPolicy });
    res.json({ ok: true, teamPolicy: nextPolicy });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '保存团队策略失败' });
  }
});

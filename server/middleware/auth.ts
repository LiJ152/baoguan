import type { NextFunction, Request, Response } from 'express';
import type { PublicUser } from '../../shared/types/index.js';
import { checkUserAiAccess, getSessionByToken } from '../db/userStore.js';

export const SESSION_COOKIE_NAME = 'tg_session';

declare global {
  namespace Express {
    interface Request {
      authUser?: PublicUser;
      authSessionId?: string;
      authToken?: string;
    }
  }
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function extractRequestToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || '';
}

export function setSessionCookie(res: Response, token: string, rememberMe = false): void {
  const maxAgeSeconds = (rememberMe ? 30 : 7) * 24 * 60 * 60;
  const secureFlag = process.env.COOKIE_SECURE === 'true' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureFlag}`
  );
}

export function clearSessionCookie(res: Response): void {
  const secureFlag = process.env.COOKIE_SECURE === 'true' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`
  );
}

export function attachAuthContext(req: Request, _res: Response, next: NextFunction): void {
  const token = extractRequestToken(req);
  if (token) {
    const found = getSessionByToken(token);
    if (found) {
      req.authUser = found.user;
      req.authSessionId = found.sessionId;
      req.authToken = token;
    }
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: '登录状态已失效或尚未登录，请先登录账号', code: 'UNAUTHORIZED' });
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: '请先登录管理员账号', code: 'UNAUTHORIZED' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: '仅管理员可执行此操作', code: 'FORBIDDEN' });
    return;
  }
  next();
}

/**
 * 统一校验当前用户的 AI 共享权限与每日调用配额
 */
export function enforceAiQuota(req: Request, res: Response): boolean {
  if (!req.authUser) {
    res.status(401).json({ error: '请先登录后再使用 AI 功能', code: 'UNAUTHORIZED' });
    return false;
  }
  const quota = checkUserAiAccess(req.authUser);
  if (!quota.allowed) {
    const status = quota.dailyLimit === 0 ? 403 : 429;
    res.status(status).json({
      error: quota.reason || '当前无法调用 AI 接口',
      code: status === 429 ? 'AI_QUOTA_EXCEEDED' : 'AI_DISABLED_FOR_LEARNER',
      usedToday: quota.usedToday,
      dailyLimit: quota.dailyLimit,
    });
    return false;
  }
  return true;
}

/**
 * 轻量级内存滑窗限流器（零外部依赖，防公网撞库猜密码与脚本批量注册）
 */
export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  message: string;
}) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  const check = (key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } => {
    // 控制内存占用，周期性清理已过期的 IP 记录
    if (hits.size > 2000) {
      for (const [k, v] of hits.entries()) {
        if (v.resetAt <= now) hits.delete(k);
      }
    }
    const existing = hits.get(key);
    if (!existing || existing.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + options.windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (existing.count >= options.max) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  };

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp =
      (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';
    const result = check(clientIp);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        error: options.message,
        code: 'RATE_LIMITED',
        retryAfterSeconds: result.retryAfterSec,
      });
      return;
    }
    next();
  };

  return { middleware, check, clear: () => hits.clear() };
}

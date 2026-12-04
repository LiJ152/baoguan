import React, { useState } from 'react';
import {
  GraduationCap,
  ShieldCheck,
  Eye,
  EyeOff,
  ArrowRight,
  Users,
  Sparkles,
  FileCheck2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { AuthBootstrapState, PublicUser } from '@shared/types/index.js';
import { api } from '../api';

interface AuthPageProps {
  bootstrap: AuthBootstrapState;
  onAuthenticated: (user: PublicUser, welcomeMsg?: string) => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({ bootstrap, onAuthenticated }) => {
  const isFirstSetup = !bootstrap.hasAdmin;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [department, setDepartment] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUser = username.trim();
    if (!cleanUser) {
      setError('请先填写登录账号');
      return;
    }
    if (!password) {
      setError('请先填写密码');
      return;
    }

    if (isFirstSetup || mode === 'register') {
      if (password.length < 6) {
        setError('密码至少需要 6 位字符');
        return;
      }
      if (password !== confirmPassword) {
        setError('两次输入的密码不一致，请核对');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isFirstSetup) {
        const res = await api.setupInitialAdmin({
          username: cleanUser,
          password,
          displayName: displayName.trim() || '系统管理员',
          department: department.trim() || '关务管理部',
        });
        onAuthenticated(res.user, res.message);
      } else if (mode === 'register') {
        const res = await api.register({
          username: cleanUser,
          password,
          displayName: displayName.trim() || cleanUser,
          department: department.trim(),
        });
        onAuthenticated(res.user, `欢迎加入通关学院，${res.user.displayName}！`);
      } else {
        const res = await api.login({
          username: cleanUser,
          password,
          rememberMe,
        });
        onAuthenticated(res.user, `欢迎回来，${res.user.displayName}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请稍后再试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#eef2f7] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-5xl bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* 左侧深海蓝品牌视觉栏 */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#0b1f3a] via-[#102a4c] to-[#173d6e] text-white p-8 sm:p-10 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center shadow-lg ring-1 ring-white/25">
                <GraduationCap className="w-6 h-6 text-white" />
              </div>
              <div>
                <div className="text-xl font-bold tracking-wide text-white">通关学院</div>
                <div className="text-xs text-blue-100">海关报关新手实训与审单平台</div>
              </div>
            </div>

            <h1 className="mt-8 text-2xl sm:text-3xl font-bold leading-snug text-white">
              每人独立实训档案，
              <br />
              从零练到独立上岗。
            </h1>
            <p className="mt-3 text-sm text-blue-100/90 leading-relaxed">
              每个账号拥有独立的 8 关阶梯进度、个人错题本和真单草稿箱，团队共用管理员托管的 AI 审单能力，既省心又安全。
            </p>

            <div className="mt-8 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-white/12 flex items-center justify-center shrink-0 mt-0.5">
                  <FileCheck2 className="w-4 h-4 text-sky-300" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">8 关真实单证仿真训练</div>
                  <div className="text-xs text-blue-100/80 mt-0.5">
                    对照英文发票/箱单/提单练单，自动出海关电子回执与模拟税单
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-white/12 flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4 text-amber-300" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">
                    {bootstrap.aiConfigured ? 'AI 大模型已就绪，开箱即用' : '支持 AI 识单、归类与深度审单'}
                  </div>
                  <div className="text-xs text-blue-100/80 mt-0.5">
                    管理员统一配置密钥，学员无需自己购买 API 即可用真单工作台
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-white/12 flex items-center justify-center shrink-0 mt-0.5">
                  <Users className="w-4 h-4 text-emerald-300" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">多账号数据严格隔离</div>
                  <div className="text-xs text-blue-100/80 mt-0.5">
                    个人练习记录、错题和真实报关草稿互不干扰，管理员可追踪团队进度
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-white/15 flex items-center gap-2 text-xs text-blue-100/85">
            <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>本地加密存储密码与会话，单据与密钥不出你的服务器</span>
          </div>
        </div>

        {/* 右侧表单区 */}
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
          {isFirstSetup ? (
            <div className="mb-4">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold mb-2.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                首次启用 · 初始化主账号
              </div>
              <h2 className="text-2xl font-bold text-slate-900">创建第一位管理员账号</h2>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                你之前练过的关卡记录、错题本、报关单草稿和已填好的 DeepSeek 配置，都会自动绑定到这个管理员账号下，一点都不会丢。
              </p>
            </div>
          ) : (
            <div className="mb-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">
                    {mode === 'login' ? '登录通关学院' : '注册学员账号'}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    {mode === 'login'
                      ? '输入你的账号和密码，继续上次的练单进度'
                      : '10 秒创建一个独立账号，进度与错题本自动保存'}
                  </p>
                </div>

                {bootstrap.allowSelfRegister && (
                  <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                        mode === 'login'
                          ? 'bg-blue-600 text-white! shadow-sm'
                          : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      登录
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setError(null);
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                        mode === 'register'
                          ? 'bg-blue-600 text-white! shadow-sm'
                          : 'text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      注册
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2">
              <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className={isFirstSetup || mode === 'register' ? '' : 'sm:col-span-2'}>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  登录账号 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={isFirstSetup ? '如 admin 或你的英文名' : '3~24 位字母/数字/下划线'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              {(isFirstSetup || mode === 'register') && (
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1">
                    姓名 / 称呼
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={isFirstSetup ? '如 李经理 / 主管理员' : '如 张三'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
              )}
            </div>

            {(isFirstSetup || mode === 'register') && (
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  部门 / 岗位（选填）
                </label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="如 关务部 / 进出口单证组"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            )}

            <div className={isFirstSetup || mode === 'register' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5' : ''}>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  密码 <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' && !isFirstSetup ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="至少 6 位字符"
                    className="w-full px-3.5 py-2.5 pr-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1"
                    title={showPassword ? '隐藏密码' : '显示密码'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {(isFirstSetup || mode === 'register') && (
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1">
                    确认密码 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="再输一遍上面的密码"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
              )}
            </div>

            {!isFirstSetup && mode === 'login' && (
              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>30 天内免重新登录</span>
                </label>
                <span className="text-xs text-slate-600">忘记密码？联系管理员一键重置</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white! font-semibold text-sm shadow-md shadow-blue-600/20 inline-flex items-center justify-center gap-2 transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>提交中...</span>
                </>
              ) : (
                <>
                  <span>
                    {isFirstSetup
                      ? '创建管理员账号并进入平台'
                      : mode === 'register'
                        ? '完成注册并开始练单'
                        : '登录进入平台'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {!isFirstSetup && !bootstrap.allowSelfRegister && (
            <div className="mt-5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">
              当前已开启内部管理模式，新学员账号由管理员在后台统一开通
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

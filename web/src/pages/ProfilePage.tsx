import React, { useEffect, useRef, useState } from 'react';
import {
  User as UserIcon,
  Shield,
  KeyRound,
  MonitorSmartphone,
  LogOut,
  Save,
  Download,
  Upload,
  Sparkles,
  Trophy,
  BookOpenCheck,
  Loader2,
  Trash2,
} from 'lucide-react';
import { PublicUser, UserSessionInfo } from '@shared/types/index.js';
import { TrainingOverview } from '@shared/types/training.js';
import { api } from '../api';
import { AbilityRadarCard } from '../components/AbilityRadarCard';
import { CertificateModal } from '../components/CertificateModal';

interface ProfilePageProps {
  user: PublicUser;
  onUserUpdated: (user: PublicUser) => void;
  onStartRandomDrill: (focusCategory?: string) => void;
  onStartHsQuiz: () => void;
  onLogout: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  onUserUpdated,
  onStartRandomDrill,
  onStartHsQuiz,
  onLogout,
  onNotify,
}) => {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [department, setDepartment] = useState(user.department);
  const [email, setEmail] = useState(user.email);
  const [savingProfile, setSavingProfile] = useState(false);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [sessions, setSessions] = useState<UserSessionInfo[]>([]);
  const [aiUsageToday, setAiUsageToday] = useState(0);
  const [aiDailyLimit, setAiDailyLimit] = useState(-1);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [overview, setOverview] = useState<TrainingOverview | null>(null);
  const [showCertModal, setShowCertModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [meRes, ovRes] = await Promise.all([api.getMe(), api.getTrainingOverview()]);
      setSessions(meRes.sessions);
      setAiUsageToday(meRes.aiUsageToday);
      setAiDailyLimit(meRes.aiDailyLimit);
      setAiConfigured(meRes.aiConfigured);
      setOverview(ovRes);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载个人资料失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      onNotify('姓名不能为空', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await api.updateProfile({
        displayName: displayName.trim(),
        department: department.trim(),
        email: email.trim(),
      });
      onUserUpdated(res.user);
      onNotify('个人资料已更新', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword || !newPassword) {
      onNotify('请填写当前密码和新密码', 'error');
      return;
    }
    if (newPassword.length < 6) {
      onNotify('新密码至少 6 位', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      onNotify('两次输入的新密码不一致', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await api.changePassword({ oldPassword, newPassword });
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onNotify(res.message, 'success');
      void loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '修改密码失败', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await api.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      onNotify('已踢出该设备会话', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const handleImportArchive = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.importLearningArchive(parsed);
      setOverview(res.overview);
      onNotify(
        `已合并学习存档：关卡 ${res.summary.progressCount} 条、错题 ${res.summary.mistakeCount} 条`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导入失败，请确认文件格式', 'error');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const formatTime = (iso?: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false });
  };

  return (
    <div className="max-w-5xl mx-auto px-5 py-6 space-y-6">
      {/* 顶部个人名片 + 实时实训战绩 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-xs">
        <div className="flex items-center gap-4">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center text-white font-bold text-2xl shadow-sm shrink-0"
            style={{ backgroundColor: user.avatarColor }}
          >
            {(user.displayName || user.username).slice(0, 1).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900">{user.displayName}</h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  user.role === 'admin'
                    ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                    : 'bg-sky-100 text-sky-800 border border-sky-200'
                }`}
              >
                {user.role === 'admin' ? '管理员' : '学员'}
              </span>
              <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                @{user.username}
              </span>
            </div>
            <div className="text-sm text-slate-600 mt-1">
              {user.department || '未填写部门'}
              {user.email ? ` · ${user.email}` : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-sm font-semibold text-slate-700 transition-colors self-start md:self-center"
        >
          <LogOut className="w-4 h-4" />
          退出登录
        </button>
      </div>

      {/* 个人实训与 AI 额度概览 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-600">当前段位 & 通关进度</div>
            <div className="text-base font-bold text-slate-900 mt-0.5">
              {loading || !overview
                ? '加载中...'
                : `${overview.rankTitle} · ${overview.passedCount}/${overview.totalLessons} 关`}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <BookOpenCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-600">历史均分 & 待复习错题</div>
            <div className="text-base font-bold text-slate-900 mt-0.5">
              {loading || !overview
                ? '加载中...'
                : `${overview.averageScore} 分 · 待巩固 ${overview.unmasteredMistakes} 题`}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-600">今日 AI 调用额度</div>
            <div className="text-base font-bold text-slate-900 mt-0.5">
              {!aiConfigured
                ? '演示模式（未配置密钥）'
                : aiDailyLimit < 0
                  ? `今日已用 ${aiUsageToday} 次（不限）`
                  : aiDailyLimit === 0
                    ? '管理员未开放共享'
                    : `今日已用 ${aiUsageToday} / ${aiDailyLimit} 次`}
            </div>
          </div>
        </div>
      </div>

      {/* 5 维能力画像 + 近期实操交卷 + 电子结业证书入口（首页保持极简，完整档案归位个人中心） */}
      {overview?.abilityRadar && (
        <AbilityRadarCard
          radar={overview.abilityRadar}
          recentSubmissions={overview.recentSubmissions || []}
          allPassed={overview.passedCount >= overview.totalLessons}
          onStartWeakestDrill={(actionType, focusCategory) => {
            if (actionType === 'hs_quiz') {
              onStartHsQuiz();
            } else {
              onStartRandomDrill(focusCategory);
            }
          }}
          onOpenCertificate={() => setShowCertModal(true)}
        />
      )}

      {/* 左右双栏：资料+改密 | 会话+存档 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          {/* 基本资料 */}
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <UserIcon className="w-4.5 h-4.5 text-blue-600" />
              个人基本资料
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">显示姓名</label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">部门 / 岗位</label>
                <input
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="如 关务部 / 单证专员"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">联系邮箱（选填）</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white! text-sm font-semibold"
            >
              {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              保存个人资料
            </button>
          </form>

          {/* 修改密码 */}
          <form
            onSubmit={(e) => void handleChangePassword(e)}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <KeyRound className="w-4.5 h-4.5 text-amber-600" />
              修改登录密码
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">当前密码</label>
                <input
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="输入现在的密码"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">新密码（至少 6 位）</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="输入新密码"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">确认新密码</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="再输一遍新密码"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white! text-sm font-semibold"
            >
              {savingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
              确认修改密码
            </button>
          </form>
        </div>

        <div className="space-y-6">
          {/* 登录设备与活跃会话 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <MonitorSmartphone className="w-4.5 h-4.5 text-indigo-600" />
                活跃登录会话（{sessions.length}）
              </div>
            </div>
            <p className="text-xs text-slate-600">
              修改密码会自动让其他设备下线；你也可以在这里随时踢掉不需要的登录记录。
            </p>
            <div className="space-y-2.5">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {s.isCurrent ? '当前浏览器会话' : '其他登录会话'}
                      </span>
                      {s.isCurrent && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                          在线
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5 truncate" title={s.userAgent}>
                      最近活动：{formatTime(s.lastSeenAt)}
                    </div>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeSession(s.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      下线
                    </button>
                  )}
                </div>
              ))}
              {!loading && sessions.length === 0 && (
                <div className="text-sm text-slate-600 py-4 text-center">暂无其他活跃会话</div>
              )}
            </div>
          </div>

          {/* 个人脱敏学习存档 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="font-bold text-slate-900">个人学习存档备份与迁移</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              只导出你当前账号的关卡进度、交卷记录和错题本，严格剔除密码和任何 AI 密钥，换电脑也能把学习记录带走。
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  void api
                    .downloadLearningArchive()
                    .then(() => onNotify('已导出个人脱敏学习存档', 'success'))
                    .catch((err) => onNotify(err instanceof Error ? err.message : '导出失败', 'error'))
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800"
              >
                <Download className="w-4 h-4 text-blue-600" />
                导出个人存档
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleImportArchive(e)}
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-sm font-semibold text-blue-800"
              >
                {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                导入合并存档
              </button>
            </div>
          </div>
        </div>
      </div>

      {overview && (
        <CertificateModal
          open={showCertModal}
          overview={overview}
          defaultStudentName={user.displayName}
          onClose={() => setShowCertModal(false)}
        />
      )}
    </div>
  );
};

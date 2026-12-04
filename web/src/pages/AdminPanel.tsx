import React, { useEffect, useState } from 'react';
import {
  Users,
  UserPlus,
  Search,
  Shield,
  Sparkles,
  Award,
  KeyRound,
  Ban,
  CheckCircle2,
  Trash2,
  Edit3,
  X,
  Save,
  Loader2,
  Settings2,
} from 'lucide-react';
import {
  AdminOverviewStats,
  AdminUserSummary,
  PublicUser,
  TeamPolicySettings,
  UserRole,
} from '@shared/types/index.js';
import { api } from '../api';

interface AdminPanelProps {
  currentUser: PublicUser;
  onOpenAiSettings: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  currentUser,
  onOpenAiSettings,
  onNotify,
}) => {
  const [overview, setOverview] = useState<AdminOverviewStats | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [policy, setPolicy] = useState<TeamPolicySettings>({
    allowSelfRegister: true,
    shareAiWithLearners: true,
    defaultDailyAiLimit: 30,
  });
  const [savingPolicy, setSavingPolicy] = useState(false);

  // 新建账号弹窗
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newDepartment, setNewDepartment] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('learner');
  const [newAiLimit, setNewAiLimit] = useState(0);
  const [creating, setCreating] = useState(false);

  // 编辑账号弹窗
  const [editingUser, setEditingUser] = useState<AdminUserSummary | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('learner');
  const [editAiLimit, setEditAiLimit] = useState(0);
  const [savingEdit, setSavingEdit] = useState(false);

  // 重置密码弹窗
  const [resetTarget, setResetTarget] = useState<AdminUserSummary | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const loadAll = async (kw = search) => {
    setLoading(true);
    try {
      const [ov, list] = await Promise.all([api.adminGetOverview(), api.adminListUsers(kw)]);
      setOverview(ov);
      setPolicy(ov.teamPolicy);
      setUsers(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载管理后台失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll('');
  }, []);

  const handleSavePolicy = async () => {
    setSavingPolicy(true);
    try {
      const res = await api.adminUpdatePolicy(policy);
      setPolicy(res.teamPolicy);
      onNotify('团队注册与 AI 共享策略已保存并即时生效', 'success');
      void loadAll(search);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存策略失败', 'error');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newPassword) {
      onNotify('请填写账号和初始密码', 'error');
      return;
    }
    setCreating(true);
    try {
      await api.adminCreateUser({
        username: newUsername.trim(),
        password: newPassword,
        displayName: newDisplayName.trim() || newUsername.trim(),
        department: newDepartment.trim(),
        role: newRole,
        aiDailyLimit: newRole === 'admin' ? -1 : Number(newAiLimit) || 0,
      });
      onNotify(`已开通账号：${newUsername.trim()}`, 'success');
      setShowCreateModal(false);
      setNewUsername('');
      setNewDisplayName('');
      setNewDepartment('');
      setNewPassword('');
      setNewRole('learner');
      setNewAiLimit(0);
      void loadAll(search);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '创建账号失败', 'error');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (u: AdminUserSummary) => {
    setEditingUser(u);
    setEditDisplayName(u.displayName);
    setEditDepartment(u.department);
    setEditRole(u.role);
    setEditAiLimit(u.aiDailyLimit);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingEdit(true);
    try {
      await api.adminUpdateUser(editingUser.id, {
        displayName: editDisplayName.trim() || editingUser.displayName,
        department: editDepartment.trim(),
        role: editRole,
        aiDailyLimit: editRole === 'admin' ? -1 : Number(editAiLimit) || 0,
      });
      onNotify(`已更新「${editDisplayName.trim() || editingUser.username}」的账号信息`, 'success');
      setEditingUser(null);
      void loadAll(search);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新失败', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleStatus = async (u: AdminUserSummary) => {
    const nextStatus = u.status === 'active' ? 'disabled' : 'active';
    try {
      await api.adminUpdateUser(u.id, { status: nextStatus });
      onNotify(
        nextStatus === 'disabled'
          ? `已停用「${u.displayName}」，对方现有会话已强制下线`
          : `已重新启用「${u.displayName}」`,
        'success'
      );
      void loadAll(search);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || !resetPassword) return;
    setResetting(true);
    try {
      const res = await api.adminResetPassword(resetTarget.id, resetPassword);
      onNotify(res.message, 'success');
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '重置失败', 'error');
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteUser = async (u: AdminUserSummary) => {
    const ok = window.confirm(
      `确定要永久删除账号「${u.displayName}（@${u.username}）」吗？该用户的关卡进度、错题本和报关草稿会一并清除。`
    );
    if (!ok) return;
    try {
      await api.adminDeleteUser(u.id);
      onNotify(`已删除账号：${u.displayName}`, 'success');
      void loadAll(search);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '删除失败', 'error');
    }
  };

  const formatTime = (iso?: string) => {
    if (!iso) return '从未登录';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false });
  };

  return (
    <div className="max-w-7xl mx-auto px-5 py-6 space-y-6">
      {/* 标题栏 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">团队管理与全员实训看板</h1>
          <p className="text-sm text-slate-600 mt-1">
            查看全员练单进度、管理学员账号与权限，并控制 DeepSeek AI 共享配额
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenAiSettings}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800"
          >
            <Settings2 className="w-4 h-4 text-indigo-600" />
            配置全局 AI 密钥
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white! text-sm font-semibold shadow-sm"
          >
            <UserPlus className="w-4 h-4" />
            手动新增账号
          </button>
        </div>
      </div>

      {/* 四大运营数据卡 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>团队账号总数</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            {overview ? overview.totalUsers : '—'}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            正常 {overview?.activeUsers ?? 0} 人 · 停用 {overview?.disabledUsers ?? 0} 人
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>人均通关关卡</span>
            <Award className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            {overview ? `${overview.avgPassedLessons} / ${overview.totalLessons}` : '—'}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            累计全员交卷 {overview?.totalSubmissions ?? 0} 次
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>AI 托管状态</span>
            <Sparkles className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            {overview?.aiConfigured ? '已接入在线 AI' : '演示模式'}
          </div>
          <div className="text-xs text-slate-600 mt-1">
            密钥仅管理员可见，绝不泄露给普通学员
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>全员 AI 调用量</span>
            <Shield className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            今日 {overview?.aiUsageToday ?? 0} 次
          </div>
          <div className="text-xs text-slate-600 mt-1">
            历史累计 {overview?.aiUsageTotal ?? 0} 次
          </div>
        </div>
      </div>

      {/* 团队注册与 AI 共享策略 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6">
            <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.allowSelfRegister}
                onChange={(e) => setPolicy({ ...policy, allowSelfRegister: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600"
              />
              <span>开放自助注册</span>
            </label>

            <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.shareAiWithLearners}
                onChange={(e) => setPolicy({ ...policy, shareAiWithLearners: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600"
              />
              <span>允许普通学员共用管理员托管的 AI</span>
            </label>

            <div className="inline-flex items-center gap-2 text-sm text-slate-800">
              <span className="font-semibold">学员默认每日 AI 上限：</span>
              <input
                type="number"
                min={0}
                max={500}
                value={policy.defaultDailyAiLimit}
                onChange={(e) =>
                  setPolicy({
                    ...policy,
                    defaultDailyAiLimit: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-20 px-2.5 py-1 rounded-lg border border-slate-300 text-center font-mono text-sm"
              />
              <span className="text-xs text-slate-600">次/天（填 0 不限）</span>
            </div>
          </div>

          <button
            type="button"
            disabled={savingPolicy}
            onClick={() => void handleSavePolicy()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white! text-sm font-semibold shrink-0 self-start lg:self-center"
          >
            {savingPolicy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            保存策略
          </button>
        </div>
      </div>

      {/* 全员进度与账号管理列表 */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="font-bold text-slate-900 text-base">全员账号与实训进度（{users.length}）</div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                void loadAll(e.target.value);
              }}
              placeholder="搜姓名、账号或部门..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="py-3 px-4">成员</th>
                <th className="py-3 px-3">角色 / 状态</th>
                <th className="py-3 px-3">通关进度</th>
                <th className="py-3 px-3">均分 / 错题</th>
                <th className="py-3 px-3">真单数</th>
                <th className="py-3 px-3">今日 AI 用量</th>
                <th className="py-3 px-3">最近登录</th>
                <th className="py-3 px-4 text-right">管理操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-600">
                    正在加载成员数据...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-600">
                    未找到匹配的成员
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const pct =
                    u.totalLessons > 0 ? Math.round((u.passedLessons / u.totalLessons) * 100) : 0;
                  const isSelf = u.id === currentUser.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0"
                            style={{ backgroundColor: u.avatarColor }}
                          >
                            {(u.displayName || u.username).slice(0, 1).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                              <span>{u.displayName}</span>
                              {isSelf && (
                                <span className="text-xs px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                                  我
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-600">
                              @{u.username}
                              {u.department ? ` · ${u.department}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                              u.role === 'admin'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {u.role === 'admin' ? '管理员' : '学员'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                              u.status === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {u.status === 'active' ? '正常' : '已停用'}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3 min-w-[140px]">
                        <div className="flex items-center justify-between text-xs font-semibold text-slate-800 mb-1">
                          <span>
                            {u.passedLessons} / {u.totalLessons} 关
                          </span>
                          <span>{pct}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-blue-600 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">
                          {u.totalSubmissions > 0 ? `${u.averageScore} 分` : '未交卷'}
                        </div>
                        <div className="text-xs text-slate-600">待巩固错题 {u.unmasteredMistakes}</div>
                      </td>

                      <td className="py-3 px-3 font-mono font-semibold text-slate-800">
                        {u.declarationsCount}
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">
                          {u.aiUsageToday}
                          {u.effectiveAiDailyLimit > 0 ? ` / ${u.effectiveAiDailyLimit}` : ' / 不限'}
                        </div>
                        <div className="text-xs text-slate-600">累计 {u.aiUsageTotal} 次</div>
                      </td>

                      <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {formatTime(u.lastLoginAt)}
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            title="编辑角色/部门/AI 限额"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setResetPassword('');
                            }}
                            title="重置密码"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 hover:text-amber-700 text-slate-700"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleToggleStatus(u)}
                                title={u.status === 'active' ? '停用并踢下线' : '重新启用'}
                                className={`p-1.5 rounded-lg border border-slate-200 ${
                                  u.status === 'active'
                                    ? 'hover:bg-red-50 hover:text-red-700 text-slate-700'
                                    : 'hover:bg-emerald-50 hover:text-emerald-700 text-emerald-700'
                                }`}
                              >
                                {u.status === 'active' ? (
                                  <Ban className="w-4 h-4" />
                                ) : (
                                  <CheckCircle2 className="w-4 h-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteUser(u)}
                                title="永久删除账号"
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:text-red-700 text-slate-700"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 弹窗 1：手动新增账号 */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="font-bold text-slate-900">手动新增成员账号</div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateUser(e)} className="p-5 space-y-3.5 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">登录账号 *</label>
                <input
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="3~24 位字母/数字/下划线"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">显示姓名</label>
                  <input
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    placeholder="如 王小红"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">部门</label>
                  <input
                    value={newDepartment}
                    onChange={(e) => setNewDepartment(e.target.value)}
                    placeholder="如 单证组"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">初始密码（至少 6 位）*</label>
                <input
                  type="text"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="设置后发给同事登录，对方可在个人中心自改"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">角色</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="learner">普通学员</option>
                    <option value="admin">管理员</option>
                  </select>
                </div>
                {newRole === 'learner' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      单人 AI 日上限（0=默认）
                    </label>
                    <input
                      type="number"
                      min={-1}
                      max={500}
                      value={newAiLimit}
                      onChange={(e) => setNewAiLimit(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white! font-semibold"
                >
                  {creating ? '创建中...' : '确认创建'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 弹窗 2：编辑成员信息 */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="font-bold text-slate-900">编辑账号：@{editingUser.username}</div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEdit(e)} className="p-5 space-y-3.5 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">显示姓名</label>
                <input
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">部门</label>
                <input
                  value={editDepartment}
                  onChange={(e) => setEditDepartment(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">角色</label>
                  <select
                    value={editRole}
                    disabled={editingUser.id === currentUser.id}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white disabled:bg-slate-100"
                  >
                    <option value="learner">普通学员</option>
                    <option value="admin">管理员</option>
                  </select>
                </div>
                {editRole === 'learner' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      单人 AI 日上限（0=默认，-1=不限）
                    </label>
                    <input
                      type="number"
                      min={-1}
                      max={500}
                      value={editAiLimit}
                      onChange={(e) => setEditAiLimit(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white! font-semibold"
                >
                  {savingEdit ? '保存中...' : '保存修改'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 弹窗 3：重置密码 */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="font-bold text-slate-900">重置「{resetTarget.displayName}」的密码</div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleResetPassword(e)} className="p-5 space-y-3.5 text-sm">
              <p className="text-xs text-slate-600">
                重置后该账号在所有设备上的登录状态会立刻失效，需使用新密码重新登录。
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">新密码（至少 6 位）</label>
                <input
                  type="text"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="输入临时新密码"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white! font-semibold"
                >
                  {resetting ? '重置中...' : '确认重置'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

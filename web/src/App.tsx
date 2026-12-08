import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  GraduationCap,
  BookOpenCheck,
  Wrench,
  Settings as SettingsIcon,
  CheckCircle2,
  AlertCircle,
  Info,
  Shield,
  User as UserIcon,
  LogOut,
  ChevronDown,
  Loader2,
} from 'lucide-react';
import {
  AppSettings,
  AuthBootstrapState,
  Declaration,
  DeclarationDirection,
  HsLibraryEntry,
  PublicUser,
} from '@shared/types/index.js';
import { TrainingLesson } from '@shared/types/training.js';
import { api } from './api';
import { AuthPage } from './pages/AuthPage';
import { LearningMap } from './pages/LearningMap';
import type { KnowledgeSubTab } from './pages/KnowledgeGuide';
import { MentorDrawer } from './components/MentorDrawer';

// 非首屏重型业务页按需拆包懒加载，显著压缩登录页与首页首屏体积
const TrainingLab = lazy(() => import('./pages/TrainingLab').then((m) => ({ default: m.TrainingLab })));
const KnowledgeGuide = lazy(() =>
  import('./pages/KnowledgeGuide').then((m) => ({ default: m.KnowledgeGuide }))
);
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Workspace = lazy(() => import('./pages/Workspace').then((m) => ({ default: m.Workspace })));
const HsAssistant = lazy(() =>
  import('./pages/HsAssistant').then((m) => ({ default: m.HsAssistant }))
);
const TaxCalculator = lazy(() =>
  import('./pages/TaxCalculator').then((m) => ({ default: m.TaxCalculator }))
);
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const AdminPanel = lazy(() =>
  import('./pages/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
const HsQuizLab = lazy(() =>
  import('./components/HsQuizLab').then((m) => ({ default: m.HsQuizLab }))
);
const CrisisDrillLab = lazy(() =>
  import('./components/CrisisDrillLab').then((m) => ({ default: m.CrisisDrillLab }))
);

const PageChunkFallback: React.FC = () => (
  <div className="p-16 flex flex-col items-center justify-center gap-2.5 text-slate-600 text-sm">
    <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
    <span>正在加载模块...</span>
  </div>
);

type NavTab =
  | 'map'
  | 'training'
  | 'custom_lesson'
  | 'random_drill'
  | 'hs_quiz'
  | 'crisis_drill'
  | 'knowledge'
  | 'tools'
  | 'free_workspace'
  | 'profile'
  | 'admin'
  | 'settings';

type ToolSubTab = 'hs' | 'tax' | 'free_dashboard';

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

export const App: React.FC = () => {
  const [bootstrap, setBootstrap] = useState<AuthBootstrapState | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  const [tab, setTab] = useState<NavTab>('map');
  const [toolSubTab, setToolSubTab] = useState<ToolSubTab>('free_dashboard');
  const [activeLessonId, setActiveLessonId] = useState<string>('lesson-1');
  const [customLessonPair, setCustomLessonPair] = useState<{
    lesson: TrainingLesson;
    declaration: Declaration;
  } | null>(null);
  const [drillNonce, setDrillNonce] = useState<number>(1);
  const [drillFocusCategory, setDrillFocusCategory] = useState<string | undefined>(undefined);
  const [knowledgeSubTab, setKnowledgeSubTab] = useState<KnowledgeSubTab>('flow');
  const [activeDecId, setActiveDecId] = useState<string | null>(null);
  const [workspaceLaunchOpts, setWorkspaceLaunchOpts] = useState<{
    autoOpenCopyGuide?: boolean;
    missingToConfirm?: string[];
  }>({});
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [hsLibrary, setHsLibrary] = useState<HsLibraryEntry[]>([]);
  const [mentorContext, setMentorContext] = useState<{
    lessonTitle?: string;
    briefing?: string;
    currentSummary?: string;
  }>({});
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now();
    setToast({ id, message, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3800);
  };

  const loadBootstrap = async () => {
    setAuthLoading(true);
    try {
      const state = await api.getAuthBootstrap();
      setBootstrap(state);
      setCurrentUser(state.authenticated ? state.user : null);
    } catch {
      setBootstrap({
        hasAdmin: true,
        allowSelfRegister: true,
        authenticated: false,
        user: null,
        aiConfigured: false,
      });
      setCurrentUser(null);
    } finally {
      setAuthLoading(false);
    }
  };

  useEffect(() => {
    void loadBootstrap();
  }, []);

  // 监听会话过期或管理员停用事件，自动退回登录页
  useEffect(() => {
    const handler = (e: Event) => {
      const msg = (e as CustomEvent<string>).detail || '登录状态已失效，请重新登录';
      setCurrentUser(null);
      setSettings(null);
      setHsLibrary([]);
      setTab('map');
      void loadBootstrap();
      notify(msg, 'error');
    };
    window.addEventListener('tg-auth-expired', handler);
    return () => window.removeEventListener('tg-auth-expired', handler);
  }, []);

  // 点击页面外部关闭右上角个人菜单
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // 登录后拉取设置与共享 HS 库
  useEffect(() => {
    if (!currentUser) return;
    void api.getSettings().then(setSettings).catch(() => {});
    void api.searchHs('').then(setHsLibrary).catch(() => {});
  }, [currentUser?.id]);

  const refreshHs = () => {
    if (!currentUser) return;
    void api.searchHs('').then(setHsLibrary).catch(() => {});
  };

  const handleAuthenticated = (user: PublicUser, welcomeMsg?: string) => {
    setCurrentUser(user);
    setBootstrap((prev) =>
      prev ? { ...prev, hasAdmin: true, authenticated: true, user } : null
    );
    setTab('map');
    if (welcomeMsg) notify(welcomeMsg, 'success');
  };

  const handleLogout = async () => {
    setUserMenuOpen(false);
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setSettings(null);
    setHsLibrary([]);
    setActiveDecId(null);
    setTab('map');
    void loadBootstrap();
    notify('已安全退出登录', 'info');
  };

  const handleStartLesson = (lessonId: string) => {
    setActiveLessonId(lessonId);
    setTab('training');
    refreshHs();
  };

  const handleStartRandomDrill = (focusCategory?: string) => {
    setDrillFocusCategory(focusCategory);
    setDrillNonce((n) => n + 1);
    setTab('random_drill');
    refreshHs();
  };

  const handleStartCustomLesson = (lesson: TrainingLesson, declaration: Declaration) => {
    setCustomLessonPair({ lesson, declaration });
    setTab('custom_lesson');
    refreshHs();
  };

  const handleStartRealDoc = () => {
    setToolSubTab('free_dashboard');
    setTab('tools');
    refreshHs();
  };

  const handleStartHsQuiz = () => {
    setTab('hs_quiz');
  };

  const handleStartCrisisDrill = () => {
    setTab('crisis_drill');
  };

  const handleOpenFreeWorkspace = (
    id: string,
    opts?: { autoOpenCopyGuide?: boolean; missingToConfirm?: string[] }
  ) => {
    setActiveDecId(id);
    setWorkspaceLaunchOpts(opts || {});
    setTab('free_workspace');
    refreshHs();
  };

  const handleCreateFreeNew = async (direction: DeclarationDirection) => {
    try {
      const created = await api.createDeclaration({ direction });
      notify(`已新建自由练习单：${created.internalNo}`, 'success');
      handleOpenFreeWorkspace(created.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : '新建失败', 'error');
    }
  };

  // 启动中画面
  if (authLoading || !bootstrap) {
    return (
      <div className="min-h-screen bg-[#eef2f7] flex flex-col items-center justify-center gap-3 text-slate-700">
        <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        <div className="text-sm font-medium">正在连接通关学院...</div>
      </div>
    );
  }

  // 未登录或首次初始化 → 显示完整认证页
  if (!currentUser) {
    return (
      <>
        <AuthPage bootstrap={bootstrap} onAuthenticated={handleAuthenticated} />
        {toast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-md pointer-events-none">
            <div
              className={`px-4 py-2.5 rounded-xl shadow-lg border text-xs font-medium flex items-center gap-2 ${
                toast.type === 'success'
                  ? 'bg-emerald-900 text-white border-emerald-700'
                  : toast.type === 'error'
                    ? 'bg-red-900 text-white border-red-700'
                    : 'bg-slate-900 text-white border-slate-700'
              }`}
            >
              {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
              {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />}
              {toast.type === 'info' && <Info className="w-4 h-4 text-sky-400 shrink-0" />}
              <span>{toast.message}</span>
            </div>
          </div>
        )}
      </>
    );
  }

  const isAdmin = currentUser.role === 'admin';
  const aiConfigured = Boolean(settings?.aiConfigured || settings?.ai?.apiKey?.trim());

  const navItems = [
    {
      id: 'map',
      label: '首页 · 练单',
      icon: GraduationCap,
      activeIds: ['map', 'training', 'custom_lesson', 'random_drill', 'hs_quiz', 'crisis_drill'],
    },
    {
      id: 'tools',
      label: '传真单 · 审单',
      icon: Wrench,
      activeIds: ['tools', 'free_workspace'],
    },
    {
      id: 'knowledge',
      label: '查词与错题',
      icon: BookOpenCheck,
      activeIds: ['knowledge'],
    },
    ...(isAdmin
      ? [
          {
            id: 'admin',
            label: '团队管理',
            icon: Shield,
            activeIds: ['admin'],
          },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#eef2f7] text-slate-900">
      {/* 深海蓝顶栏 */}
      <header className="h-15 bg-gradient-to-r from-[#0b1f3a] via-[#102a4c] to-[#13335c] text-white px-6 flex items-center justify-between shrink-0 sticky top-0 z-30 shadow-md">
        <div className="flex items-center gap-6 sm:gap-8">
          <button
            onClick={() => setTab('map')}
            className="flex items-center gap-2.5 text-left group"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center shadow-sm ring-1 ring-white/20">
              <GraduationCap className="w-4.5 h-4.5 text-white" />
            </div>
            <div>
              <div className="font-bold text-base tracking-wide leading-tight text-white">通关学院</div>
              <div className="text-xs text-blue-100 leading-tight">报关新手实训平台</div>
            </div>
          </button>

          <nav className="flex items-center gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.activeIds.includes(tab);
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setTab(item.id as NavTab);
                    if (item.id === 'tools') refreshHs();
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors duration-100 ${
                    active
                      ? 'bg-white/20 text-white! shadow-inner ring-1 ring-white/25'
                      : 'text-blue-100 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* 右侧极简用户菜单 */}
        <div className="relative" ref={userMenuRef}>
          <button
            type="button"
            onClick={() => setUserMenuOpen((v) => !v)}
            className="inline-flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 transition-colors"
            title={aiConfigured ? `AI 已就绪：${settings?.ai.model}` : '账号与系统设置'}
          >
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-bold text-xs shadow-xs"
              style={{ backgroundColor: currentUser.avatarColor }}
            >
              {(currentUser.displayName || currentUser.username).slice(0, 1).toUpperCase()}
            </div>
            <div className="text-left hidden sm:block leading-tight">
              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                <span className="max-w-[96px] truncate">{currentUser.displayName}</span>
                <span
                  className={`w-2 h-2 rounded-full ${aiConfigured ? 'bg-emerald-400' : 'bg-amber-300'}`}
                  title={aiConfigured ? '在线 AI 已连通' : '演示模式'}
                />
              </div>
              <div className="text-[11px] text-blue-100/90">
                {isAdmin ? '管理员' : currentUser.department || '学员'}
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-blue-100" />
          </button>

          {userMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-50 text-slate-800">
              <div className="px-3.5 py-2.5 border-b border-slate-100">
                <div className="text-sm font-bold text-slate-900 truncate">{currentUser.displayName}</div>
                <div className="text-xs text-slate-600 truncate">
                  @{currentUser.username} · {isAdmin ? '管理员' : '普通学员'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setTab('profile');
                }}
                className="w-full px-3.5 py-2.5 text-left text-sm hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
              >
                <UserIcon className="w-4 h-4 text-blue-600" />
                个人中心与安全
              </button>

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setTab('settings');
                }}
                className="w-full px-3.5 py-2.5 text-left text-sm hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
              >
                <SettingsIcon className="w-4 h-4 text-indigo-600" />
                {isAdmin ? '系统与 AI 密钥配置' : 'AI 状态与常用档案'}
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    setTab('admin');
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-sm hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 font-medium"
                >
                  <Shield className="w-4 h-4 text-emerald-600" />
                  团队管理控制台
                </button>
              )}

              <div className="my-1 border-t border-slate-100" />

              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full px-3.5 py-2.5 text-left text-sm hover:bg-red-50 flex items-center gap-2.5 text-red-700 font-semibold"
              >
                <LogOut className="w-4 h-4" />
                退出登录
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 页面内容区（非首屏重型模块按需懒加载） */}
      <div className="flex-1">
        <Suspense fallback={<PageChunkFallback />}>
        {tab === 'map' && (
          <LearningMap
            key={currentUser.id}
            onStartLesson={handleStartLesson}
            onStartCustomLesson={handleStartCustomLesson}
            onStartRealDoc={handleStartRealDoc}
            onStartRandomDrill={handleStartRandomDrill}
            onStartHsQuiz={handleStartHsQuiz}
            onStartCrisisDrill={handleStartCrisisDrill}
            onOpenKnowledge={(sub) => {
              setKnowledgeSubTab(sub || 'flow');
              setTab('knowledge');
            }}
            onNotify={notify}
          />
        )}

        {tab === 'hs_quiz' && (
          <HsQuizLab
            onBackToMap={() => setTab('map')}
            onOpenMistakes={() => {
              setKnowledgeSubTab('mistakes');
              setTab('knowledge');
            }}
            onNotify={notify}
          />
        )}

        {tab === 'crisis_drill' && (
          <CrisisDrillLab onBackToMap={() => setTab('map')} onNotify={notify} />
        )}

        {tab === 'training' && (
          <TrainingLab
            key={`${currentUser.id}-${activeLessonId}`}
            lessonId={activeLessonId}
            hsLibrary={hsLibrary}
            onBackToMap={() => setTab('map')}
            onGoNextLesson={handleStartLesson}
            onContextChange={setMentorContext}
            onNotify={notify}
          />
        )}

        {tab === 'custom_lesson' && customLessonPair && (
          <TrainingLab
            key={customLessonPair.lesson.id}
            customLesson={customLessonPair.lesson}
            customDeclaration={customLessonPair.declaration}
            hsLibrary={hsLibrary}
            onBackToMap={() => setTab('map')}
            onGoNextLesson={handleStartLesson}
            onContextChange={setMentorContext}
            onNotify={notify}
          />
        )}

        {tab === 'random_drill' && (
          <TrainingLab
            key={`drill-${drillNonce}`}
            isRandomDrill
            drillFocusCategory={drillFocusCategory}
            hsLibrary={hsLibrary}
            onBackToMap={() => setTab('map')}
            onGoNextLesson={handleStartLesson}
            onContextChange={setMentorContext}
            onNotify={notify}
          />
        )}

        {tab === 'knowledge' && (
          <KnowledgeGuide
            key={currentUser.id}
            initialTab={knowledgeSubTab}
            onRetryLesson={handleStartLesson}
            onStartRandomDrill={handleStartRandomDrill}
            onStartHsQuiz={handleStartHsQuiz}
            onNotify={notify}
          />
        )}

        {tab === 'tools' && (
          <div>
            {/* 实用工具内部分段切换条 */}
            <div className="bg-white border-b border-slate-200/80 px-6 py-2.5">
              <div className="max-w-7xl mx-auto flex items-center gap-2">
                {[
                  { id: 'free_dashboard', label: '我的真单台账（上传识别 & 审单）' },
                  { id: 'hs', label: 'HS 归类库' },
                  { id: 'tax', label: '税费秒算器' },
                ].map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() => {
                      setToolSubTab(sub.id as ToolSubTab);
                      if (sub.id === 'hs') refreshHs();
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      toolSubTab === sub.id
                        ? 'bg-slate-900 text-white!'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {toolSubTab === 'hs' && (
              <HsAssistant
                isAdmin={isAdmin}
                onHsCountChange={() => refreshHs()}
                onNotify={notify}
              />
            )}
            {toolSubTab === 'tax' && <TaxCalculator />}
            {toolSubTab === 'free_dashboard' && (
              <Dashboard
                key={currentUser.id}
                hsCount={hsLibrary.length}
                isAdmin={isAdmin}
                currentUserId={currentUser.id}
                settings={settings}
                hsLibrary={hsLibrary}
                onOpenWorkspace={handleOpenFreeWorkspace}
                onCreateNew={handleCreateFreeNew}
                onNotify={notify}
              />
            )}
          </div>
        )}

        {tab === 'free_workspace' && activeDecId && (
          <Workspace
            declarationId={activeDecId}
            isAdmin={isAdmin}
            settings={settings}
            hsLibrary={hsLibrary}
            autoOpenCopyGuide={Boolean(workspaceLaunchOpts.autoOpenCopyGuide)}
            initialMissingToConfirm={workspaceLaunchOpts.missingToConfirm}
            onBack={() => {
              setWorkspaceLaunchOpts({});
              setToolSubTab('free_dashboard');
              setTab('tools');
            }}
            onNotify={notify}
          />
        )}

        {tab === 'profile' && (
          <ProfilePage
            user={currentUser}
            onUserUpdated={(updated) => setCurrentUser(updated)}
            onStartRandomDrill={handleStartRandomDrill}
            onStartHsQuiz={handleStartHsQuiz}
            onLogout={() => void handleLogout()}
            onNotify={notify}
          />
        )}

        {tab === 'admin' && isAdmin && (
          <AdminPanel
            currentUser={currentUser}
            onOpenAiSettings={() => setTab('settings')}
            onNotify={notify}
          />
        )}

        {tab === 'settings' && (
          <Settings
            currentUser={currentUser}
            onSettingsUpdated={(s) => setSettings(s)}
            onNotify={notify}
          />
        )}
        </Suspense>
      </div>

      {/* 随身报关老师傅抽屉：仅在学习与报关业务页展示，管理/个人/设置页自动收起防遮挡 */}
      {tab !== 'admin' && tab !== 'profile' && tab !== 'settings' && (
        <MentorDrawer context={tab === 'training' || tab === 'random_drill' ? mentorContext : undefined} />
      )}

      {/* 轻量 Toast 提示 */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-md pointer-events-none">
          <div
            className={`px-4 py-2.5 rounded-xl shadow-lg border text-xs font-medium flex items-center gap-2 ${
              toast.type === 'success'
                ? 'bg-emerald-900 text-white border-emerald-700'
                : toast.type === 'error'
                  ? 'bg-red-900 text-white border-red-700'
                  : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
            {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />}
            {toast.type === 'info' && <Info className="w-4 h-4 text-sky-400 shrink-0" />}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
};

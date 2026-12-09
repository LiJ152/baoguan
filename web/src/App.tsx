import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  GraduationCap,
  BookOpenCheck,
  Settings as SettingsIcon,
  CheckCircle2,
  AlertCircle,
  Info,
  Shield,
  User as UserIcon,
  LogOut,
  Loader2,
  FileSpreadsheet,
  Search,
  Calculator,
  Zap,
  ShieldAlert,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Compass,
  Briefcase,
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
import { MentorDrawer, ExternalMentorPrompt } from './components/MentorDrawer';
import { loadMyDefaultCompany } from './utils/companyDefaults';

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
const CustomsWorkflowLab = lazy(() =>
  import('./pages/CustomsWorkflowLab').then((m) => ({ default: m.CustomsWorkflowLab }))
);

const PageChunkFallback: React.FC = () => (
  <div className="p-16 flex flex-col items-center justify-center gap-2.5 text-slate-600 text-sm">
    <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
    <span>正在加载模块...</span>
  </div>
);

class PageErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-10 max-w-md mx-auto my-12 bg-white rounded-2xl border border-slate-200 text-center space-y-3 shadow-sm">
          <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
          <div className="text-base font-bold text-slate-900">页面模块加载遇到网络波动</div>
          <p className="text-xs text-slate-600 leading-relaxed">
            可能是平台刚刚升级或网络瞬时中断，点击下方按钮即可恢复正常，已保存的报关单数据不会丢失。
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl bg-[#0f294a] hover:bg-blue-900 text-white! text-xs font-semibold"
          >
            立即刷新恢复
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

type NavTab =
  | 'map'
  | 'workflow'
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [uiMode, setUiMode] = useState<'pro' | 'training'>(() =>
    typeof window !== 'undefined' && window.localStorage.getItem('tg_ui_mode') === 'training'
      ? 'training'
      : 'pro'
  );

  const [tab, setTab] = useState<NavTab>(() =>
    typeof window !== 'undefined' && window.localStorage.getItem('tg_ui_mode') === 'training'
      ? 'map'
      : 'tools'
  );
  const [toolSubTab, setToolSubTab] = useState<ToolSubTab>('free_dashboard');

  const switchUiMode = (nextMode: 'pro' | 'training') => {
    setUiMode(nextMode);
    try {
      window.localStorage.setItem('tg_ui_mode', nextMode);
    } catch {
      // ignore
    }
    setMobileNavOpen(false);
    if (nextMode === 'pro') {
      setToolSubTab('free_dashboard');
      setTab('tools');
      refreshHs();
      notify('已切换到「熟手实战工作台」，隐藏新手教学入口', 'info');
    } else {
      setTab('map');
      notify('已切换到「新人培训区」，随时可从左下角返回实战工作台', 'info');
    }
  };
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
  const [mentorPrompt, setMentorPrompt] = useState<ExternalMentorPrompt | null>(null);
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
      setToolSubTab('free_dashboard');
      setTab(
        typeof window !== 'undefined' && window.localStorage.getItem('tg_ui_mode') === 'training'
          ? 'map'
          : 'tools'
      );
      void loadBootstrap();
      notify(msg, 'error');
    };
    window.addEventListener('tg-auth-expired', handler);
    return () => window.removeEventListener('tg-auth-expired', handler);
  }, []);

  // 进入宽屏实操台（真单工作台 / 双屏练单台）时自动折叠侧边栏，返回常规页自动展开
  const isWideWorkspace =
    tab === 'free_workspace' ||
    tab === 'training' ||
    tab === 'custom_lesson' ||
    tab === 'random_drill';

  useEffect(() => {
    setSidebarCollapsed(isWideWorkspace);
  }, [isWideWorkspace]);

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
    if (uiMode === 'pro') {
      setToolSubTab('free_dashboard');
      setTab('tools');
    } else {
      setTab('map');
    }
    if (welcomeMsg) notify(welcomeMsg, 'success');
  };

  const handleLogout = async () => {
    setMobileNavOpen(false);
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setSettings(null);
    setHsLibrary([]);
    setActiveDecId(null);
    if (uiMode === 'pro') {
      setToolSubTab('free_dashboard');
      setTab('tools');
    } else {
      setTab('map');
    }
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
      const defaults = loadMyDefaultCompany(currentUser?.id, settings);
      const created = await api.createDeclaration({
        direction,
        ...(defaults.domesticConsignee
          ? {
              domesticConsignee: defaults.domesticConsignee,
              consumptionUnit: defaults.domesticConsignee,
            }
          : {}),
        ...(defaults.domesticCreditCode
          ? { domesticCreditCode: defaults.domesticCreditCode }
          : {}),
        ...(defaults.entryPort
          ? { entryPort: defaults.entryPort, declarePort: defaults.entryPort }
          : {}),
        ...(defaults.transportMode ? { transportMode: defaults.transportMode } : {}),
      });
      notify(`已新建报关单：${created.internalNo}`, 'success');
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

  interface SidebarNavItem {
    key: string;
    label: string;
    shortTip: string;
    icon: React.ComponentType<{ className?: string }>;
    active: boolean;
    onClick: () => void;
  }

  interface SidebarNavGroup {
    title: string;
    items: SidebarNavItem[];
  }

  const navigateAndCloseMobile = (fn: () => void) => {
    fn();
    setMobileNavOpen(false);
  };

  const navGroups: SidebarNavGroup[] = [
    {
      title: '办单实战',
      items: [
        {
          key: 'free_dashboard',
          label: '实战单证台账',
          shortTip: '实战单证台账 · 极速洗单与月度对账',
          icon: FileSpreadsheet,
          active: (tab === 'tools' && toolSubTab === 'free_dashboard') || tab === 'free_workspace',
          onClick: () =>
            navigateAndCloseMobile(() => {
              setToolSubTab('free_dashboard');
              setTab('tools');
              refreshHs();
            }),
        },
        {
          key: 'hs',
          label: '公司品名与税则库',
          shortTip: '公司历史核准品名库 + 2026 全量税则库',
          icon: Search,
          active: tab === 'tools' && toolSubTab === 'hs',
          onClick: () =>
            navigateAndCloseMobile(() => {
              setToolSubTab('hs');
              setTab('tools');
              refreshHs();
            }),
        },
        {
          key: 'tax',
          label: '税费秒算器',
          shortTip: '关税 / 增值税 / 完税价格秒算器',
          icon: Calculator,
          active: tab === 'tools' && toolSubTab === 'tax',
          onClick: () =>
            navigateAndCloseMobile(() => {
              setToolSubTab('tax');
              setTab('tools');
            }),
        },
      ],
    },
    ...(uiMode === 'training'
      ? [
          {
            title: '新手实训',
            items: [
              {
                key: 'workflow',
                label: '报关全流程',
                shortTip: '陆运/海运/空运 · 进/出口 6 套实战流程清单与排序小测',
                icon: Compass,
                active: tab === 'workflow',
                onClick: () => navigateAndCloseMobile(() => setTab('workflow')),
              },
              {
                key: 'map',
                label: '8 关阶梯实训',
                shortTip: '8 关阶梯实训与随机题库',
                icon: GraduationCap,
                active:
                  tab === 'map' ||
                  tab === 'training' ||
                  tab === 'custom_lesson' ||
                  tab === 'random_drill',
                onClick: () => navigateAndCloseMobile(() => setTab('map')),
              },
              {
                key: 'hs_quiz',
                label: 'HS 归类快训营',
                shortTip: 'HS 归类限时快训营',
                icon: Zap,
                active: tab === 'hs_quiz',
                onClick: () => navigateAndCloseMobile(() => setTab('hs_quiz')),
              },
              {
                key: 'crisis_drill',
                label: '口岸应急演练',
                shortTip: '查验 / 退单 / 改单口岸应急演练',
                icon: ShieldAlert,
                active: tab === 'crisis_drill',
                onClick: () => navigateAndCloseMobile(() => setTab('crisis_drill')),
              },
              {
                key: 'knowledge',
                label: '查词与错题本',
                shortTip: '报关流程、外贸词典与错题本',
                icon: BookOpenCheck,
                active: tab === 'knowledge',
                onClick: () => navigateAndCloseMobile(() => setTab('knowledge')),
              },
            ],
          },
        ]
      : []),
    {
      title: '系统与管理',
      items: [
        ...(isAdmin
          ? [
              {
                key: 'admin',
                label: '团队管理',
                shortTip: '团队账号与 AI 额度管理',
                icon: Shield,
                active: tab === 'admin',
                onClick: () => navigateAndCloseMobile(() => setTab('admin')),
              },
            ]
          : []),
        {
          key: 'settings',
          label: isAdmin ? 'AI 与系统设置' : 'AI 状态与档案',
          shortTip: isAdmin ? 'AI 模型配置与常用企业档案' : 'AI 状态与常用企业档案',
          icon: SettingsIcon,
          active: tab === 'settings',
          onClick: () => navigateAndCloseMobile(() => setTab('settings')),
        },
      ],
    },
  ];

  const renderSidebarContent = (collapsed: boolean, isMobile = false) => (
    <div className="flex flex-col h-full select-none">
      {/* 品牌与智能折叠按钮 */}
      <div
        className={`flex items-center border-b border-white/10 shrink-0 ${
          collapsed ? 'flex-col gap-2 py-3 px-2' : 'justify-between px-4 py-3.5'
        }`}
      >
        <button
          type="button"
          onClick={() =>
            navigateAndCloseMobile(() => {
              if (uiMode === 'pro') {
                setToolSubTab('free_dashboard');
                setTab('tools');
              } else {
                setTab('map');
              }
            })
          }
          title={uiMode === 'pro' ? '返回实战单证台账' : '返回新人培训首页'}
          className={`flex items-center gap-2.5 text-left min-w-0 ${collapsed ? 'justify-center' : ''}`}
        >
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center shadow-sm ring-1 ring-white/20 shrink-0">
            {uiMode === 'pro' ? (
              <Briefcase className="w-4.5 h-4.5 text-white" />
            ) : (
              <GraduationCap className="w-4.5 h-4.5 text-white" />
            )}
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-bold text-base tracking-wide leading-tight text-white truncate">
                {uiMode === 'pro' ? '通关工作台' : '通关学院'}
              </div>
              <div className="text-xs text-blue-100/90 leading-tight truncate">
                {uiMode === 'pro' ? '陆运实战制单与对账' : '新人实训与流程沙盘'}
              </div>
            </div>
          )}
        </button>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="关闭侧边导航"
            className="p-1.5 rounded-lg text-blue-100 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={collapsed ? '展开侧边栏' : '收起侧边栏'}
            title={
              collapsed
                ? '展开侧边导航栏（工作台自动收起以留出宽屏）'
                : '收起侧边导航栏为极细图标条'
            }
            className="p-1.5 rounded-lg text-blue-100 hover:text-white hover:bg-white/12 transition-colors shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* 一级分组导航区 */}
      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
        {navGroups.map((group, groupIdx) => (
          <div key={group.title}>
            {!collapsed ? (
              <div className="px-2.5 mb-1.5 text-xs font-semibold tracking-wide text-blue-200/80">
                {group.title}
              </div>
            ) : (
              groupIdx > 0 && <div className="border-t border-white/12 my-2 mx-1.5" />
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.onClick}
                    title={item.shortTip}
                    aria-label={item.label}
                    className={`w-full flex items-center rounded-xl text-sm transition-colors duration-100 ${
                      collapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2.5'
                    } ${
                      item.active
                        ? 'bg-blue-500 text-white! font-semibold shadow-sm ring-1 ring-white/25'
                        : 'text-blue-100 hover:text-white hover:bg-white/10 font-medium'
                    }`}
                  >
                    <Icon className="w-4.5 h-4.5 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* 底部模式切换、个人中心、AI 状态与退出 */}
      <div className="border-t border-white/10 p-2.5 shrink-0 space-y-1.5">
        {!collapsed ? (
          <>
            <button
              type="button"
              onClick={() => switchUiMode(uiMode === 'pro' ? 'training' : 'pro')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/18 text-blue-100 hover:text-white border border-white/10 transition-colors"
              title={
                uiMode === 'pro'
                  ? '展开 8 关阶梯实训、陆运流程沙盘、词典与应急演练'
                  : '收起教学菜单，回归纯净熟手制单台账'
              }
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                {uiMode === 'pro' ? (
                  <GraduationCap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                ) : (
                  <Briefcase className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                )}
                {uiMode === 'pro' ? '切到新人培训区' : '返回熟手工作台'}
              </span>
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-white/15 text-white shrink-0">
                切换
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigateAndCloseMobile(() => setTab('profile'))}
              title="个人中心与账号安全"
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                tab === 'profile'
                  ? 'bg-white/20 text-white! ring-1 ring-white/25'
                  : 'bg-white/8 hover:bg-white/14 text-white'
              }`}
            >
              <div className="relative shrink-0">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold text-xs shadow-xs"
                  style={{ backgroundColor: currentUser.avatarColor }}
                >
                  {(currentUser.displayName || currentUser.username).slice(0, 1).toUpperCase()}
                </div>
                <span
                  className={`absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#0f2644] ${
                    aiConfigured ? 'bg-emerald-400' : 'bg-amber-300'
                  }`}
                  title={aiConfigured ? `AI 已连通：${settings?.ai.model || '在线模型'}` : '当前为演示模式'}
                />
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-xs font-semibold text-white truncate">
                  {currentUser.displayName}
                </div>
                <div className="text-xs text-blue-100/85 truncate mt-0.5">
                  {isAdmin ? '管理员' : currentUser.department || '学员'} ·{' '}
                  {aiConfigured ? 'AI 在线' : '演示模式'}
                </div>
              </div>
              <UserIcon className="w-4 h-4 text-blue-100 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-blue-100 hover:text-white hover:bg-red-500/25 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              退出登录
            </button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => switchUiMode(uiMode === 'pro' ? 'training' : 'pro')}
              title={uiMode === 'pro' ? '切到新人培训区' : '返回熟手工作台'}
              aria-label={uiMode === 'pro' ? '切到新人培训区' : '返回熟手工作台'}
              className="p-2 rounded-xl text-blue-100 hover:text-white hover:bg-white/15 transition-colors"
            >
              {uiMode === 'pro' ? (
                <GraduationCap className="w-4 h-4 text-amber-300" />
              ) : (
                <Briefcase className="w-4 h-4 text-emerald-300" />
              )}
            </button>
            <button
              type="button"
              onClick={() => navigateAndCloseMobile(() => setTab('profile'))}
              title={`个人中心：${currentUser.displayName}（${aiConfigured ? 'AI 在线' : '演示模式'}）`}
              aria-label="个人中心"
              className={`relative p-1 rounded-xl transition-colors ${
                tab === 'profile' ? 'ring-2 ring-blue-300 bg-white/15' : 'hover:bg-white/10'
              }`}
            >
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold text-xs shadow-xs"
                style={{ backgroundColor: currentUser.avatarColor }}
              >
                {(currentUser.displayName || currentUser.username).slice(0, 1).toUpperCase()}
              </div>
              <span
                className={`absolute right-0.5 bottom-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#0f2644] ${
                  aiConfigured ? 'bg-emerald-400' : 'bg-amber-300'
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              title="退出登录"
              aria-label="退出登录"
              className="p-2 rounded-xl text-blue-100 hover:text-white hover:bg-red-500/25 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#eef2f7] text-slate-900">
      {/* 移动端极简顶栏（仅小屏显示，呼出抽屉） */}
      <header className="md:hidden h-13 bg-gradient-to-r from-[#0b1f3a] via-[#102a4c] to-[#13335c] text-white px-4 flex items-center justify-between shrink-0 sticky top-0 z-30 shadow-md">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="打开导航菜单"
          className="p-1.5 rounded-lg text-blue-100 hover:text-white hover:bg-white/10"
        >
          <Menu className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (uiMode === 'pro') {
              setToolSubTab('free_dashboard');
              setTab('tools');
            } else {
              setTab('map');
            }
          }}
          className="flex items-center gap-2 font-bold text-sm text-white"
        >
          {uiMode === 'pro' ? (
            <Briefcase className="w-4.5 h-4.5 text-blue-300" />
          ) : (
            <GraduationCap className="w-4.5 h-4.5 text-blue-300" />
          )}
          {uiMode === 'pro' ? '通关工作台' : '通关学院'}
        </button>
        <button
          type="button"
          onClick={() => setTab('profile')}
          aria-label="个人中心"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-bold text-xs"
          style={{ backgroundColor: currentUser.avatarColor }}
        >
          {(currentUser.displayName || currentUser.username).slice(0, 1).toUpperCase()}
        </button>
      </header>

      {/* 移动端滑出侧边抽屉 */}
      {mobileNavOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] h-full bg-gradient-to-b from-[#0b1f3a] via-[#102a4c] to-[#0e2442] text-white shadow-2xl z-10">
            {renderSidebarContent(false, true)}
          </aside>
        </div>
      )}

      {/* 桌面端智能自动折叠左侧导航栏 */}
      <aside
        data-sidebar-state={sidebarCollapsed ? 'collapsed' : 'expanded'}
        className={`hidden md:flex flex-col shrink-0 sticky top-0 h-screen bg-gradient-to-b from-[#0b1f3a] via-[#102a4c] to-[#0e2442] text-white border-r border-white/10 shadow-lg z-30 transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-16' : 'w-56'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed, false)}
      </aside>

      {/* 页面主内容区（min-w-0 严格防止宽表/三栏横向溢出） */}
      <main className="flex-1 min-w-0">
        <PageErrorBoundary>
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
            onOpenWorkflow={() => setTab('workflow')}
            onOpenKnowledge={(sub) => {
              setKnowledgeSubTab(sub || 'flow');
              setTab('knowledge');
            }}
            onNotify={notify}
          />
        )}

        {tab === 'workflow' && (
          <CustomsWorkflowLab
            key={currentUser.id}
            userId={currentUser.id}
            onNavigateTool={(toolType, lessonId) => {
              if (toolType === 'real_doc') {
                setToolSubTab('free_dashboard');
                setTab('tools');
                refreshHs();
              } else if (toolType === 'hs_library') {
                setToolSubTab('hs');
                setTab('tools');
                refreshHs();
              } else if (toolType === 'tax_calc') {
                setToolSubTab('tax');
                setTab('tools');
              } else if (toolType === 'crisis_drill') {
                setTab('crisis_drill');
              } else if (toolType === 'lesson') {
                handleStartLesson(lessonId || 'lesson-1');
              }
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
          <>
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
          </>
        )}

        {tab === 'free_workspace' && activeDecId && (
          <Workspace
            declarationId={activeDecId}
            isAdmin={isAdmin}
            uiMode={uiMode}
            settings={settings}
            hsLibrary={hsLibrary}
            autoOpenCopyGuide={Boolean(workspaceLaunchOpts.autoOpenCopyGuide)}
            initialMissingToConfirm={workspaceLaunchOpts.missingToConfirm}
            onRefreshHsLibrary={(nextList) => {
              if (nextList) setHsLibrary(nextList);
              else refreshHs();
            }}
            onSwitchDeclaration={(nextId) => setActiveDecId(nextId)}
            onBack={() => {
              setWorkspaceLaunchOpts({});
              setToolSubTab('free_dashboard');
              setTab('tools');
            }}
            onAskMentor={(displayQuestion, question, summary) => {
              setMentorPrompt({
                id: Date.now(),
                displayQuestion,
                question,
                context: {
                  lessonTitle: '真单审单手把手教改',
                  currentSummary: summary,
                },
              });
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
        </PageErrorBoundary>
      </main>

      {/* 随身报关老师傅抽屉：仅在学习与报关业务页展示，管理/个人/设置页自动收起防遮挡 */}
      {tab !== 'admin' && tab !== 'profile' && tab !== 'settings' && (
        <MentorDrawer
          context={tab === 'training' || tab === 'random_drill' ? mentorContext : undefined}
          externalPrompt={mentorPrompt}
          buttonOffsetClass={
            tab === 'training' || tab === 'custom_lesson' || tab === 'random_drill'
              ? 'bottom-16 right-5'
              : 'bottom-4 right-4'
          }
        />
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

import React, { useEffect, useState } from 'react';
import {
  GraduationCap,
  BookOpenCheck,
  Wrench,
  Settings as SettingsIcon,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import { AppSettings, Declaration, DeclarationDirection, HsLibraryEntry } from '@shared/types/index.js';
import { TrainingLesson } from '@shared/types/training.js';
import { api } from './api';
import { LearningMap } from './pages/LearningMap';
import { TrainingLab } from './pages/TrainingLab';
import { KnowledgeGuide, KnowledgeSubTab } from './pages/KnowledgeGuide';
import { Dashboard } from './pages/Dashboard';
import { Workspace } from './pages/Workspace';
import { HsAssistant } from './pages/HsAssistant';
import { TaxCalculator } from './pages/TaxCalculator';
import { Settings } from './pages/Settings';
import { MentorDrawer } from './components/MentorDrawer';
import { HsQuizLab } from './components/HsQuizLab';
import { CrisisDrillLab } from './components/CrisisDrillLab';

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
  | 'settings';

type ToolSubTab = 'hs' | 'tax' | 'free_dashboard';

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

export const App: React.FC = () => {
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

  useEffect(() => {
    void api.getSettings().then(setSettings).catch(() => {});
    void api.searchHs('').then(setHsLibrary).catch(() => {});
  }, []);

  const refreshHs = () => {
    void api.searchHs('').then(setHsLibrary).catch(() => {});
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

  const handleOpenFreeWorkspace = (id: string) => {
    setActiveDecId(id);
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

  const aiConfigured = Boolean(settings?.ai?.apiKey?.trim());

  return (
    <div className="min-h-screen flex flex-col bg-[#eef2f7] text-slate-900">
      {/* 深海蓝高级质感顶栏（稳住视觉重心，仍保持极简 3 入口） */}
      <header className="h-15 bg-gradient-to-r from-[#0b1f3a] via-[#102a4c] to-[#13335c] text-white px-6 flex items-center justify-between shrink-0 sticky top-0 z-30 shadow-md">
        <div className="flex items-center gap-8">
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
            {[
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
            ].map((item) => {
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
                      ? 'bg-white/20 !text-white shadow-inner ring-1 ring-white/25'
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

        {/* 右侧极简设置按钮 */}
        <button
          onClick={() => setTab('settings')}
          title={aiConfigured ? `AI 已接入：${settings?.ai.model}` : '配置 AI 模型与档案'}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            tab === 'settings'
              ? 'bg-amber-400 text-slate-950 border-amber-300 font-semibold'
              : 'bg-white/10 text-blue-100 border-white/15 hover:bg-white/20'
          }`}
        >
          <span className={`w-2 h-2 rounded-full ${aiConfigured ? 'bg-emerald-400' : 'bg-amber-300'}`} />
          <SettingsIcon className="w-3.5 h-3.5" />
          <span>设置</span>
        </button>
      </header>

      {/* 页面内容区 */}
      <div className="flex-1">
        {tab === 'map' && (
          <LearningMap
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
            key={activeLessonId}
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
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {toolSubTab === 'hs' && (
              <HsAssistant onHsCountChange={() => refreshHs()} onNotify={notify} />
            )}
            {toolSubTab === 'tax' && <TaxCalculator />}
            {toolSubTab === 'free_dashboard' && (
              <Dashboard
                hsCount={hsLibrary.length}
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
            settings={settings}
            hsLibrary={hsLibrary}
            onBack={() => {
              setToolSubTab('free_dashboard');
              setTab('tools');
            }}
            onNotify={notify}
          />
        )}

        {tab === 'settings' && (
          <Settings onSettingsUpdated={(s) => setSettings(s)} onNotify={notify} />
        )}
      </div>

      {/* 随身报关老师傅抽屉 */}
      <MentorDrawer context={tab === 'training' || tab === 'random_drill' ? mentorContext : undefined} />

      {/* 轻量 Toast 提示（底部居中悬浮，绝不遮挡顶部操作栏与计时器） */}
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

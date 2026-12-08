import React, { useEffect, useRef, useState } from 'react';
import {
  MessageCircleQuestion,
  X,
  Send,
  Loader2,
  GraduationCap,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { api } from '../api';

export interface MentorContext {
  lessonTitle?: string;
  briefing?: string;
  currentSummary?: string;
}

export interface ExternalMentorPrompt {
  id: number;
  displayQuestion?: string;
  question: string;
  context?: MentorContext;
}

interface MentorDrawerProps {
  context?: MentorContext;
  externalPrompt?: ExternalMentorPrompt | null;
  buttonOffsetClass?: string;
}

interface ChatMessage {
  role: 'user' | 'mentor';
  text: string;
}

const QUICK_QUESTIONS = [
  'FOB 和 CIF 进口运费保费怎么填？',
  '规范申报要素怎么拼才不退单？',
  '三单核对主要看哪几个数？',
  '天然木箱和锂电池分别要备什么？',
];

const SIZE_STORAGE_KEY = 'tg_mentor_drawer_size_v1';
const DEFAULT_WIDTH = 440;
const DEFAULT_HEIGHT = 560;
const MIN_WIDTH = 340;
const MIN_HEIGHT = 380;

function clampDrawerSize(w: number, h: number): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  }
  const maxW = Math.max(MIN_WIDTH, window.innerWidth - 32);
  const maxH = Math.max(MIN_HEIGHT, window.innerHeight - 32);
  return {
    width: Math.round(Math.min(maxW, Math.max(MIN_WIDTH, w))),
    height: Math.round(Math.min(maxH, Math.max(MIN_HEIGHT, h))),
  };
}

export const MentorDrawer: React.FC<MentorDrawerProps> = ({
  context,
  externalPrompt = null,
  buttonOffsetClass = 'bottom-5 right-5',
}) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeContext, setActiveContext] = useState<MentorContext | undefined>(context);
  const handledPromptIdRef = useRef<number>(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // 对话框自由宽高状态（持久化用户习惯）
  const [size, setSize] = useState<{ width: number; height: number }>(() => {
    try {
      const raw = window.localStorage.getItem(SIZE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { width?: number; height?: number };
        if (typeof parsed.width === 'number' && typeof parsed.height === 'number') {
          return clampDrawerSize(parsed.width, parsed.height);
        }
      }
    } catch {
      // ignore
    }
    return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  });
  const [isResizing, setIsResizing] = useState(false);
  const prevSizeBeforeExpandRef = useRef<{ width: number; height: number } | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'mentor',
      text: '你好！我是你的报关老师傅。实操遇到看不懂的英文单据、拿不准的成交方式或审单红黄灯，随时直接问我！',
    },
  ]);

  useEffect(() => {
    setActiveContext(context);
  }, [context]);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  // 窗口缩放时确保对话框不超出可视区
  useEffect(() => {
    const onResize = () => {
      setSize((curr) => clampDrawerSize(curr.width, curr.height));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const persistSize = (next: { width: number; height: number }) => {
    try {
      window.localStorage.setItem(SIZE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // 支持左边缘拉宽、上边缘拉高、左上角斜拉同时调宽高
  const startResize = (
    direction: 'left' | 'top' | 'top-left',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = size.width;
    const startH = size.height;
    let latest = { width: startW, height: startH };
    prevSizeBeforeExpandRef.current = null;
    setIsResizing(true);

    const onMove = (ev: PointerEvent) => {
      const dx = startX - ev.clientX; // 抽屉靠右，往左拖增大宽度
      const dy = startY - ev.clientY; // 抽屉靠下，往上拖增大高度
      const targetW = direction === 'top' ? startW : startW + dx;
      const targetH = direction === 'left' ? startH : startH + dy;
      latest = clampDrawerSize(targetW, targetH);
      setSize(latest);
    };

    const onUp = () => {
      setIsResizing(false);
      persistSize(latest);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const isExpanded =
    typeof window !== 'undefined' &&
    size.width >= Math.min(760, window.innerWidth - 64) &&
    size.height >= Math.min(720, window.innerHeight - 64);

  const toggleExpand = () => {
    if (isExpanded) {
      const restored = clampDrawerSize(
        prevSizeBeforeExpandRef.current?.width || DEFAULT_WIDTH,
        prevSizeBeforeExpandRef.current?.height || DEFAULT_HEIGHT
      );
      prevSizeBeforeExpandRef.current = null;
      setSize(restored);
      persistSize(restored);
    } else {
      prevSizeBeforeExpandRef.current = size;
      const expanded = clampDrawerSize(
        Math.min(820, window.innerWidth - 48),
        Math.min(780, window.innerHeight - 48)
      );
      setSize(expanded);
      persistSize(expanded);
    }
  };

  const sendQuestion = async (
    q: string,
    opts?: { displayQuestion?: string; overrideContext?: MentorContext }
  ) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    const shown = (opts?.displayQuestion || trimmed).trim();
    const ctxToUse = opts?.overrideContext || activeContext || context;
    if (opts?.overrideContext) setActiveContext(opts.overrideContext);
    setMessages((prev) => [...prev, { role: 'user', text: shown }]);
    setInput('');
    setLoading(true);
    try {
      const res = await api.askMentor(trimmed, ctxToUse);
      setMessages((prev) => [...prev, { role: 'mentor', text: res.answer }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'mentor', text: err instanceof Error ? err.message : '回答失败，请稍后重试' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!externalPrompt || externalPrompt.id === handledPromptIdRef.current) return;
    handledPromptIdRef.current = externalPrompt.id;
    setOpen(true);
    void sendQuestion(externalPrompt.question, {
      displayQuestion: externalPrompt.displayQuestion,
      overrideContext: externalPrompt.context,
    });
  }, [externalPrompt?.id]);

  return (
    <>
      {/* 右下角轻巧悬浮呼出按钮（按页面自动避让底部操作条） */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className={`fixed ${buttonOffsetClass} z-40 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/95 backdrop-blur-xs hover:bg-blue-50 text-slate-800 hover:text-blue-700 text-xs font-semibold shadow-md border border-slate-200 transition-all`}
        >
          <GraduationCap className="w-4 h-4 text-blue-600" />
          问老师傅
        </button>
      )}

      {/* 可自由拉伸高宽的 AI 报关老师傅答疑抽屉（手机端自动全宽贴底防溢屏） */}
      {open && (
        <div
          data-mentor-drawer="open"
          style={
            typeof window !== 'undefined' && window.innerWidth < 640
              ? { width: 'calc(100vw - 16px)', height: '78vh' }
              : { width: `${size.width}px`, height: `${size.height}px` }
          }
          className={`fixed bottom-2 right-2 sm:bottom-4 sm:right-4 z-50 max-w-[calc(100vw-1rem)] sm:max-w-[calc(100vw-2rem)] max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)] bg-white rounded-2xl shadow-2xl border border-slate-300 flex flex-col overflow-hidden ${
            isResizing ? 'select-none ring-2 ring-blue-400/70' : ''
          }`}
        >
          {/* 左上角双向拉伸热区（仅桌面/平板） */}
          <div
            data-resize-handle="top-left"
            onPointerDown={(e) => startResize('top-left', e)}
            title="拖拽左上角自由调节宽度和高度"
            className="hidden sm:flex absolute top-0 left-0 w-4 h-4 cursor-nwse-resize z-20 group items-center justify-center"
          >
            <span className="w-2 h-2 border-t-2 border-l-2 border-white/60 group-hover:border-amber-300 rounded-tl-[2px] transition-colors" />
          </div>

          {/* 顶部拉高热区 */}
          <div
            data-resize-handle="top"
            onPointerDown={(e) => startResize('top', e)}
            title="向上下拖拽调节高度"
            className="hidden sm:block absolute top-0 left-4 right-4 h-2 cursor-ns-resize z-10"
          />

          {/* 左侧拉宽热区 */}
          <div
            data-resize-handle="left"
            onPointerDown={(e) => startResize('left', e)}
            title="向左右拖拽调节宽度"
            className="hidden sm:block absolute left-0 top-4 bottom-4 w-2 cursor-ew-resize z-10 hover:bg-blue-400/20 transition-colors"
          />

          <div className="bg-gradient-to-r from-[#0f294a] to-blue-800 text-white px-4 py-3.5 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <MessageCircleQuestion className="w-5 h-5 text-amber-300 shrink-0" />
              <div className="min-w-0">
                <div className="text-base font-bold leading-tight flex items-center gap-2">
                  <span>AI 报关老师傅</span>
                  <span className="text-xs font-normal text-blue-200/90 hidden sm:inline">
                    可拖左/上边自由调大小
                  </span>
                </div>
                <div className="text-xs text-blue-100 leading-tight mt-0.5 truncate">
                  {activeContext?.lessonTitle
                    ? `当前辅导：${activeContext.lessonTitle}`
                    : '随身答疑 · 大模型深度辅导'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={toggleExpand}
                aria-label={isExpanded ? '还原对话窗口大小' : '放大对话窗口'}
                title={isExpanded ? '还原默认大小' : '一键放大方便看长解答'}
                className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-white/15 text-white transition-colors"
              >
                {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="关闭老师傅抽屉"
                className="p-1.5 rounded-lg hover:bg-white/15 text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-slate-50">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#0f294a] text-white rounded-br-none font-medium'
                      : 'bg-white text-slate-900 border border-slate-200 rounded-bl-none shadow-xs'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700" /> 老师傅正在翻看单据思考中...
              </div>
            )}
          </div>

          {/* 快捷提问标签 */}
          <div className="px-3.5 py-2.5 border-t border-slate-200 bg-white flex flex-wrap gap-1.5 shrink-0">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendQuestion(q)}
                className="text-xs font-medium px-2.5 py-1 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200"
              >
                {q}
              </button>
            ))}
          </div>

          {/* 输入框 */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="p-3 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入不懂的栏位或业务问题..."
              className="flex-1 text-sm border border-slate-300 rounded-xl px-3.5 py-2 focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="发送问题"
              className="p-2.5 rounded-xl bg-[#0f294a] hover:bg-blue-900 disabled:opacity-50 text-white!"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};

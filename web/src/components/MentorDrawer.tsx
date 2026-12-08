import React, { useEffect, useRef, useState } from 'react';
import { MessageCircleQuestion, X, Send, Loader2, GraduationCap } from 'lucide-react';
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

      {/* 侧边答疑抽屉（加宽放大字号，适配 DeepSeek 长篇专业解答阅读） */}
      {open && (
        <div className="fixed bottom-5 right-5 z-50 w-[430px] max-w-[calc(100vw-2rem)] h-[560px] bg-white rounded-2xl shadow-2xl border border-slate-300 flex flex-col overflow-hidden">
          <div className="bg-gradient-to-r from-[#0f294a] to-blue-800 text-white px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <MessageCircleQuestion className="w-5 h-5 text-amber-300" />
              <div>
                <div className="text-base font-bold leading-tight">AI 报关老师傅</div>
                <div className="text-xs text-blue-100 leading-tight mt-0.5">
                  {activeContext?.lessonTitle
                    ? `当前辅导：${activeContext.lessonTitle}`
                    : '随身答疑 · 大模型深度辅导'}
                </div>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="关闭老师傅抽屉"
              className="p-1.5 rounded-lg hover:bg-white/15 text-white"
            >
              <X className="w-4 h-4" />
            </button>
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
          <div className="px-3.5 py-2.5 border-t border-slate-200 bg-white flex flex-wrap gap-1.5">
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
            className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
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
              className="p-2.5 rounded-xl bg-[#0f294a] hover:bg-blue-900 disabled:opacity-50 text-white"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};

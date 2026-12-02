import React, { useState } from 'react';
import { MessageCircleQuestion, X, Send, Loader2, GraduationCap } from 'lucide-react';
import { api } from '../api';

interface MentorDrawerProps {
  context?: {
    lessonTitle?: string;
    briefing?: string;
    currentSummary?: string;
  };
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

export const MentorDrawer: React.FC<MentorDrawerProps> = ({ context }) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'mentor',
      text: '你好！我是你的报关老师傅。实操遇到看不懂的英文单据、拿不准的成交方式或规范申报要素，随时直接问我！',
    },
  ]);

  const sendQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);
    try {
      const res = await api.askMentor(trimmed, context);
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

  return (
    <>
      {/* 右下角轻巧悬浮呼出按钮（避开底部操作条） */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-16 right-5 z-40 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-xs font-semibold shadow-md border border-slate-200 transition-all"
        >
          <GraduationCap className="w-4 h-4 text-blue-600" />
          问老师傅
        </button>
      )}

      {/* 侧边答疑抽屉 */}
      {open && (
        <div className="fixed bottom-5 right-5 z-50 w-96 max-w-[calc(100vw-2rem)] h-[520px] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div className="bg-indigo-600 text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageCircleQuestion className="w-5 h-5" />
              <div>
                <div className="text-sm font-bold leading-tight">AI 报关老师傅</div>
                <div className="text-xs text-indigo-100 leading-tight">
                  {context?.lessonTitle ? `当前辅导：${context.lessonTitle}` : '随身答疑 · 离线常识库+大模型'}
                </div>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg hover:bg-indigo-500/70 text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-blue-600 text-white rounded-br-none'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none shadow-xs'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> 老师傅正在翻看单据思考中...
              </div>
            )}
          </div>

          {/* 快捷提问标签 */}
          <div className="px-3 py-2 border-t border-slate-100 bg-white flex flex-wrap gap-1.5">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendQuestion(q)}
                className="text-[11px] px-2 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/70"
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
            className="p-2.5 border-t border-slate-200 bg-white flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入不懂的栏位或业务问题..."
              className="flex-1 text-xs border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};

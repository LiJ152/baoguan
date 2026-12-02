import React, { useEffect, useState } from 'react';
import { Sparkles, X, Loader2, ArrowRight, Globe2 } from 'lucide-react';
import { Declaration, DeclarationDirection } from '@shared/types/index.js';
import { TrainingLesson } from '@shared/types/training.js';
import { api } from '../api';

interface AiLessonGeneratorModalProps {
  open: boolean;
  onClose: () => void;
  onGenerated: (lesson: TrainingLesson, declaration: Declaration, mode: 'live_ai' | 'local_fallback') => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const PRESET_SCENARIOS: Array<{ label: string; prompt: string; direction: DeclarationDirection }> = [
  { label: '汽配精密件进口', prompt: '从德国进口汽车涡轮增压器核心精密部件（FOB汉堡）', direction: 'import' },
  { label: '消费电子出口欧美', prompt: '深圳出口无线降噪蓝牙耳机到美国洛杉矶（CIF）', direction: 'export' },
  { label: '欧洲高档美妆进口', prompt: '从法国空运进口高档抗衰护肤面霜（涉及消费税和法检）', direction: 'import' },
  { label: '东南亚生鲜空运', prompt: '从泰国空运进口鲜榴莲（空运主单+法检A+原产地证）', direction: 'import' },
  { label: '纯棉针织服装出口', prompt: '宁波海运出口男士100%纯棉针织T恤衫到日本东京', direction: 'export' },
  { label: '工业机器人伺服部件', prompt: '从日本进口工业机器人减速机与精密传感器（CFR上海）', direction: 'import' },
];

export const AiLessonGeneratorModal: React.FC<AiLessonGeneratorModalProps> = ({
  open,
  onClose,
  onGenerated,
  onNotify,
}) => {
  const [industryPrompt, setIndustryPrompt] = useState(PRESET_SCENARIOS[0].prompt);
  const [direction, setDirection] = useState<DeclarationDirection>('import');
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(2);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onClose]);

  if (!open) return null;

  const handleGenerate = async () => {
    if (!industryPrompt.trim()) {
      onNotify('请先输入你想练习的行业或货品描述', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await api.generateAiLesson({
        industryPrompt: industryPrompt.trim(),
        direction,
        difficulty,
      });
      onGenerated(res.lesson, res.declaration, res.mode);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '生成专属实战单失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="bg-gradient-to-r from-[#0f294a] to-blue-800 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-300" />
            <div>
              <h3 className="text-base font-bold">AI 无限行业定制出题官</h3>
              <p className="text-xs text-blue-100">
                输入你公司真正在做的产品，由 DeepSeek 实时生成全套英文商业发票、运单与带坑报关单
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            aria-label="关闭弹窗"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-2">
            <label className="block text-sm font-bold text-slate-900">
              1. 一键选用高频行业场景，或直接输入你的真实业务商品
            </label>
            <div className="flex flex-wrap gap-2">
              {PRESET_SCENARIOS.map((sc) => (
                <button
                  key={sc.label}
                  type="button"
                  onClick={() => {
                    setIndustryPrompt(sc.prompt);
                    setDirection(sc.direction);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-800 border border-slate-200 text-xs font-semibold transition-colors"
                >
                  {sc.label}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={industryPrompt}
              onChange={(e) => setIndustryPrompt(e.target.value)}
              placeholder="例如：我刚入职做跨境照明灯具出口到德国，帮我出一票带运费和编码坑的出口单..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-800">2. 业务方向</label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'import', label: '进口报关' },
                    { id: 'export', label: '出口报关' },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDirection(d.id)}
                    className={`py-2 rounded-xl text-xs font-bold border transition-colors ${
                      direction === d.id
                        ? 'bg-[#0f294a] !text-white border-[#0f294a]'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-800">3. 实训难度</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { v: 1, label: '新手入门' },
                    { v: 2, label: '标准实操' },
                    { v: 3, label: '大考无助手' },
                  ] as const
                ).map((lv) => (
                  <button
                    key={lv.v}
                    type="button"
                    onClick={() => setDifficulty(lv.v)}
                    className={`py-2 rounded-xl text-xs font-bold border transition-colors ${
                      difficulty === lv.v
                        ? 'bg-amber-400 text-slate-950 border-amber-500'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {lv.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs text-slate-800 flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-blue-700 shrink-0" />
            <span>
              生成后的定制单自动支持「单据联动高亮 + 22 条海关硬规则实时体检 + 模拟海关电子回执与税单」。
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200"
            >
              取消
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleGenerate()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0f294a] hover:bg-blue-900 disabled:opacity-60 text-white text-sm font-bold shadow-md"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                  DeepSeek 正在定制英文单据与考题...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  立刻生成并开始实操
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

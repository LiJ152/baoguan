import React, { useEffect, useState } from 'react';
import { Award, Printer, X, ShieldCheck } from 'lucide-react';
import { TrainingOverview } from '@shared/types/training.js';

interface CertificateModalProps {
  open: boolean;
  overview: TrainingOverview;
  defaultStudentName?: string;
  onClose: () => void;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  open,
  overview,
  defaultStudentName,
  onClose,
}) => {
  const [studentName, setStudentName] = useState(() => {
    if (defaultStudentName?.trim()) return defaultStudentName.trim();
    try {
      return window.localStorage.getItem('baoguan_student_name') || '实训学员';
    } catch {
      return '实训学员';
    }
  });

  useEffect(() => {
    if (defaultStudentName?.trim()) {
      setStudentName(defaultStudentName.trim());
    }
  }, [defaultStudentName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const allPassed = overview.passedCount >= overview.totalLessons;
  const certNo = `TGXY-${new Date().getFullYear()}-${String(overview.passedCount).padStart(2, '0')}${String(overview.averageScore).padStart(3, '0')}`;
  const todayStr = new Date().toISOString().slice(0, 10);

  const handleNameChange = (val: string) => {
    setStudentName(val);
    try {
      window.localStorage.setItem('baoguan_student_name', val);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Award className="w-4 h-4 text-amber-600" />
            通关学院 · 电子实训结业证书
          </div>
          <div className="flex items-center gap-2">
            <input
              value={studentName}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="输入你的姓名"
              className="w-36 px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
            />
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f294a] hover:bg-blue-900 text-white! text-xs font-bold"
            >
              <Printer className="w-3.5 h-3.5" /> 打印 / 存 PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭弹窗"
              className="p-1 text-slate-700 hover:text-slate-900 rounded"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 证书主体 */}
        <div className="p-6 sm:p-8 bg-slate-100">
          <div className="relative rounded-2xl bg-white border-[6px] border-double border-[#0f294a] p-7 sm:p-10 shadow-lg space-y-6">
            {!allPassed && (
              <div className="absolute top-4 right-4 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold">
                预览样张（已通关 {overview.passedCount}/{overview.totalLessons} 关）
              </div>
            )}

            <div className="text-center space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-[#0f294a] text-xs font-bold tracking-widest">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                CUSTOMS ACADEMY · 报关新手实训结业证明
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0f294a] tracking-wide pt-1">
                报关实务仿真实训结业证书
              </h2>
              <p className="text-xs text-slate-600 font-mono">CERTIFICATE NO. {certNo}</p>
            </div>

            <div className="text-center space-y-3 py-2">
              <p className="text-sm text-slate-700">兹证明学员</p>
              <div className="text-3xl font-extrabold text-slate-950 border-b-2 border-amber-400 inline-block px-8 pb-1">
                {studentName.trim() || '实训学员'}
              </div>
              <p className="text-sm text-slate-700 max-w-xl mx-auto leading-relaxed pt-1">
                已完成「通关学院」{overview.passedCount} / {overview.totalLessons} 关中国海关进/出口报关单全流程仿真实操训练，涵盖单证勾稽核对、FOB/CIF/CFR 运保税费核算、HS 归类与规范申报及口岸查验合规风控，当前段位：
                <strong className="text-[#0f294a]"> Lv.{overview.rankLevel} {overview.rankTitle}</strong>（综合平均分{' '}
                <strong className="font-mono text-blue-700">{overview.averageScore}</strong> 分）。
              </p>
            </div>

            {/* 5 维能力成绩条 */}
            {overview.abilityRadar && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2">
                {overview.abilityRadar.dimensions.map((d) => (
                  <div
                    key={d.key}
                    className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-center"
                  >
                    <div className="text-xs text-slate-600 font-semibold">{d.shortLabel}</div>
                    <div className="font-mono text-lg font-extrabold text-[#0f294a] mt-0.5">
                      {d.score}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 flex items-end justify-between text-xs text-slate-600">
              <div>
                <div>签发机构：通关学院 · 报关实务仿真实训中心</div>
                <div className="font-mono mt-0.5">签发日期：{todayStr}</div>
              </div>
              <div className="px-3.5 py-2 rounded-xl border-2 border-rose-600/80 text-rose-700 font-extrabold text-xs tracking-widest -rotate-6">
                {allPassed ? '实训合格 · 准予出师' : '实训中 · 样张'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

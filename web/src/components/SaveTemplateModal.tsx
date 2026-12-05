import React, { useEffect, useState } from 'react';
import { BookmarkPlus, X, Loader2, ShieldCheck } from 'lucide-react';
import { Declaration, DeclarationTemplateScope } from '@shared/types/index.js';
import { api } from '../api';

interface SaveTemplateModalProps {
  open: boolean;
  isAdmin: boolean;
  defaultName: string;
  declarationId?: string;
  declaration?: Declaration;
  onClose: () => void;
  onSaved: (name: string, scope: DeclarationTemplateScope) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const SaveTemplateModal: React.FC<SaveTemplateModalProps> = ({
  open,
  isAdmin,
  defaultName,
  declarationId,
  declaration,
  onClose,
  onSaved,
  onNotify,
}) => {
  const [name, setName] = useState(defaultName);
  const [note, setNote] = useState('');
  const [scope, setScope] = useState<DeclarationTemplateScope>('personal');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(defaultName);
      setNote('');
      setScope('personal');
    }
  }, [open, defaultName]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('请填写模板名称', 'error');
      return;
    }
    setSaving(true);
    try {
      const resolvedScope: DeclarationTemplateScope = isAdmin ? scope : 'personal';
      await api.createTemplate({
        declarationId,
        declaration,
        name: name.trim(),
        note: note.trim(),
        scope: resolvedScope,
      });
      onSaved(name.trim(), resolvedScope);
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存常用模板失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-base">
            <BookmarkPlus className="w-4.5 h-4.5 text-blue-600" />
            存为常用客户模板
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-800 rounded-lg"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 text-sm">
          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 leading-relaxed flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <span>
              系统会自动保留收发货人、口岸、成交方式、币制与商品规格骨架，并<strong>自动清空提单号、船名航次、合同号、集装箱号、日期、件重和旧附件</strong>，防止套单误报。
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              模板名称 <span className="text-red-500">*</span>
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：德国西门子伺服电机常规进口"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              适用说明 / 备注（选填）
            </label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：海运 CIF 上海外港，需注意电机制造商型号"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {isAdmin && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={scope === 'team'}
                onChange={(e) => setScope(e.target.checked ? 'team' : 'personal')}
                className="mt-0.5 rounded border-slate-300 text-blue-600"
              />
              <div className="text-xs">
                <div className="font-semibold text-slate-900">设为「团队共享模板」</div>
                <div className="text-slate-600 mt-0.5">
                  勾选后全员均可在台账一键套用此模板开新单（仅管理员可删除）
                </div>
              </div>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white! font-semibold text-sm"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookmarkPlus className="w-4 h-4" />}
              {saving ? '保存中...' : '保存模板'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

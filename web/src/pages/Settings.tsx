import React, { useEffect, useRef, useState } from 'react';
import {
  Save,
  PlugZap,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  Loader2,
  KeyRound,
  Building2,
  Download,
  Upload,
  HardDriveDownload,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AI_PROVIDER_PRESETS, AppSettings, CompanyProfile, PublicUser } from '@shared/types/index.js';
import { api } from '../api';

interface SettingsProps {
  currentUser: PublicUser;
  onSettingsUpdated: (settings: AppSettings) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const Settings: React.FC<SettingsProps> = ({ currentUser, onSettingsUpdated, onNotify }) => {
  const isAdmin = currentUser.role === 'admin';
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const archiveInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void api.getSettings().then(setSettings);
  }, []);

  if (!settings) {
    return <div className="p-10 text-center text-sm text-slate-600">正在加载系统配置...</div>;
  }

  const handlePresetSelect = (presetName: string) => {
    const found = AI_PROVIDER_PRESETS.find((p) => p.name === presetName);
    if (!found) return;
    setSettings({
      ...settings,
      ai: {
        ...settings.ai,
        presetName: found.name,
        provider: found.provider,
        baseUrl: found.baseUrl,
        model: found.model,
      },
    });
    setTestResult(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await api.saveSettings(settings);
      onSettingsUpdated(saved);
      onNotify('系统配置已保存到本机数据库', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testAi(settings.ai);
      setTestResult(res);
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : '连接失败' });
    } finally {
      setTesting(false);
    }
  };

  const addCompany = () => {
    const next: CompanyProfile = {
      id: `comp-${Date.now()}`,
      name: '',
      creditCode: '',
      role: 'domestic',
      remarks: '',
    };
    setSettings({
      ...settings,
      companyProfiles: [...settings.companyProfiles, next],
    });
  };

  return (
    <div className="max-w-5xl mx-auto px-5 py-6 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isAdmin ? 'AI 模型配置与常用档案管理' : '系统 AI 状态与常用档案'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isAdmin
              ? 'API Key 与企业档案均保存在本地 SQLite 数据库中；普通学员仅共享 AI 能力，无法查看真实密钥'
              : 'AI 模型接口与全局口岸汇率由管理员统一维护，你可直接安心使用，个人学习存档可随时备份迁移'}
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white! bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm shrink-0"
          >
            <Save className="w-4 h-4" /> {saving ? '保存中...' : '保存全部设置'}
          </button>
        )}
      </div>

      {/* 一、AI 模型接口配置（管理员可配；普通学员显示托管状态，绝不暴露密钥） */}
      {!isAdmin ? (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Sparkles className="w-4.5 h-4.5 text-indigo-600" />
              在线 AI 能力（由管理员统一托管）
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                settings.aiConfigured
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {settings.aiConfigured ? '已接入在线 AI，可直接用' : '当前为本地演示模式'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm pt-1">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-xs text-slate-600">当前接入模型</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {settings.ai.presetName} · {settings.ai.model}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-xs text-slate-600">今日 AI 调用额度</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {settings.myAiDailyLimit === 0
                  ? '管理员暂未开启共享'
                  : (settings.myAiDailyLimit ?? -1) < 0
                    ? `今日已用 ${settings.myAiUsageToday ?? 0} 次（不限）`
                    : `今日已用 ${settings.myAiUsageToday ?? 0} / ${settings.myAiDailyLimit} 次`}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-xs text-slate-600">单据识别支持范围</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {settings.visionConfigured
                  ? '支持文字 / Excel / PDF 与照片直读'
                  : '支持粘文字 / Excel / 文本 PDF'}
              </div>
            </div>
          </div>
        </div>
      ) : (
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <KeyRound className="w-4 h-4 text-indigo-600" /> 在线 AI 大模型 API 配置（单据识别 / HS 归类 / AI 深度审单）
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {AI_PROVIDER_PRESETS.map((p) => {
            const active = settings.ai.presetName === p.name;
            return (
              <button
                key={p.name}
                type="button"
                onClick={() => handlePresetSelect(p.name)}
                className={`text-left p-3 rounded-lg border transition-all ${
                  active
                    ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="text-xs font-bold text-slate-900">{p.name}</div>
                <div className="text-xs text-slate-600 mt-1">{p.note}</div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm pt-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">接口协议类型</label>
            <select
              value={settings.ai.provider}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  ai: { ...settings.ai, provider: e.target.value as AppSettings['ai']['provider'] },
                })
              }
              className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
            >
              <option value="gemini">Google Gemini 原生协议（支持图片 + PDF 直读）</option>
              <option value="openai_compatible">OpenAI 兼容协议（DeepSeek / 豆包 / 通义千问 / Kimi）</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">模型名称 / 接入点 ID</label>
            <input
              value={settings.ai.model}
              onChange={(e) =>
                setSettings({ ...settings, ai: { ...settings.ai, model: e.target.value } })
              }
              placeholder="如 gemini-2.5-flash 或 deepseek-chat"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono text-xs"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">API Base URL</label>
            <input
              value={settings.ai.baseUrl}
              onChange={(e) =>
                setSettings({ ...settings, ai: { ...settings.ai, baseUrl: e.target.value } })
              }
              className="w-full border border-slate-300 rounded-lg px-3 py-2 font-mono text-xs"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">API Key（留空则自动启用无 Key 演示兜底）</label>
            <div className="flex gap-2">
              <input
                type="password"
                value={settings.ai.apiKey}
                onChange={(e) =>
                  setSettings({ ...settings, ai: { ...settings.ai, apiKey: e.target.value } })
                }
                placeholder="粘贴你的 API Key..."
                className="flex-1 border border-slate-300 rounded-lg px-3 py-2 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => void handleTest()}
                disabled={testing || !settings.ai.apiKey.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 border border-indigo-200 rounded-lg shrink-0"
              >
                {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlugZap className="w-4 h-4" />}
                测试连通性
              </button>
            </div>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.ai.enableDemoFallback}
            onChange={(e) =>
              setSettings({
                ...settings,
                ai: { ...settings.ai, enableDemoFallback: e.target.checked },
              })
            }
          />
          未填写 API Key 时允许使用「本地演示解析模式」体验上传提取流程
        </label>

        {/* 可选：图片与扫描件视觉辅助模型（主模型用 DeepSeek 纯文本时可加挂） */}
        <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-800 select-none">
            进阶选填：图片 / 扫描件视觉辅助模型（用 DeepSeek 纯文本做主力时，加配视觉模型可直读单据照片）
          </summary>
          <p className="text-slate-600 mt-2 leading-relaxed">
            留空不影响日常审单、出题与 Excel/文字识单；填写后，仅在上传照片截图或纯图片扫描 PDF 时自动调用此处视觉模型。
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">视觉接口协议</label>
              <select
                value={settings.ai.visionProvider || 'openai_compatible'}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    ai: {
                      ...settings.ai,
                      visionProvider: e.target.value as AppSettings['ai']['provider'],
                    },
                  })
                }
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="openai_compatible">OpenAI 兼容视觉（通义千问 VL / 豆包视觉 / GPT-4o）</option>
                <option value="gemini">Google Gemini 原生（直读照片与扫描 PDF）</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">视觉模型名称</label>
              <input
                value={settings.ai.visionModel || ''}
                onChange={(e) =>
                  setSettings({ ...settings, ai: { ...settings.ai, visionModel: e.target.value } })
                }
                placeholder="如 qwen-vl-max / gemini-2.5-flash"
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">视觉 API Base URL</label>
              <input
                value={settings.ai.visionBaseUrl || ''}
                onChange={(e) =>
                  setSettings({ ...settings, ai: { ...settings.ai, visionBaseUrl: e.target.value } })
                }
                placeholder="留空则沿用主 Base URL"
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">视觉 API Key（留空则复用主 Key）</label>
              <input
                type="password"
                value={settings.ai.visionApiKey || ''}
                onChange={(e) =>
                  setSettings({ ...settings, ai: { ...settings.ai, visionApiKey: e.target.value } })
                }
                placeholder="如视觉模型来自另一平台则填此处 Key"
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-mono"
              />
            </div>
          </div>
        </details>

        {testResult && (
          <div
            className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${
              testResult.ok
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-red-50 text-red-800 border-red-200'
            }`}
          >
            {testResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
            <span>{testResult.message}</span>
          </div>
        )}
      </div>
      )}

      {/* 二、默认口岸与海关参考计征汇率 */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="font-semibold text-slate-900 text-sm">
          默认口岸与海关计征参考汇率（每月第三个星期三更新{!isAdmin ? ' · 管理员统一维护' : ''}）
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          <div>
            <label className="block text-xs text-slate-600 mb-1">默认进/出境关别</label>
            <input
              disabled={!isAdmin}
              value={settings.defaultEntryPort}
              onChange={(e) => setSettings({ ...settings, defaultEntryPort: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 disabled:bg-slate-50 disabled:text-slate-700"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">默认申报地海关</label>
            <input
              disabled={!isAdmin}
              value={settings.defaultDeclarePort}
              onChange={(e) => setSettings({ ...settings, defaultDeclarePort: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 disabled:bg-slate-50 disabled:text-slate-700"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
          {Object.entries(settings.defaultCurrencyRates).map(([code, rate]) => (
            <div key={code}>
              <label className="block text-xs font-mono font-semibold text-slate-600 mb-1">{code}</label>
              <input
                type="number"
                step="0.001"
                disabled={!isAdmin}
                value={rate}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    defaultCurrencyRates: {
                      ...settings.defaultCurrencyRates,
                      [code]: Number(e.target.value),
                    },
                  })
                }
                className="w-full border border-slate-300 rounded-lg px-2 py-1.5 font-mono text-xs disabled:bg-slate-50 disabled:text-slate-700"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 三、常用境内/境外收发货人企业档案 */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
            <Building2 className="w-4 h-4 text-blue-600" /> 常用收发货人档案（制单时一键带入）
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={addCompany}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" /> 新增企业
            </button>
          )}
        </div>
        <div className="space-y-2.5">
          {settings.companyProfiles.map((cp, idx) => (
            <div key={cp.id} className="grid grid-cols-12 gap-2 items-center text-xs">
              <select
                disabled={!isAdmin}
                value={cp.role}
                onChange={(e) => {
                  const next = [...settings.companyProfiles];
                  next[idx] = { ...cp, role: e.target.value as 'domestic' | 'overseas' };
                  setSettings({ ...settings, companyProfiles: next });
                }}
                className="col-span-2 border border-slate-300 rounded-lg px-2 py-1.5 bg-white disabled:bg-slate-50"
              >
                <option value="domestic">境内企业</option>
                <option value="overseas">境外企业</option>
              </select>
              <input
                disabled={!isAdmin}
                value={cp.name}
                placeholder="企业全称"
                onChange={(e) => {
                  const next = [...settings.companyProfiles];
                  next[idx] = { ...cp, name: e.target.value };
                  setSettings({ ...settings, companyProfiles: next });
                }}
                className="col-span-5 border border-slate-300 rounded-lg px-2.5 py-1.5 disabled:bg-slate-50"
              />
              <input
                disabled={!isAdmin}
                value={cp.creditCode}
                placeholder="18位社会信用代码（境内填）"
                onChange={(e) => {
                  const next = [...settings.companyProfiles];
                  next[idx] = { ...cp, creditCode: e.target.value };
                  setSettings({ ...settings, companyProfiles: next });
                }}
                className={`${isAdmin ? 'col-span-4' : 'col-span-5'} border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono disabled:bg-slate-50`}
              />
              {isAdmin && (
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        companyProfiles: settings.companyProfiles.filter((_, i) => i !== idx),
                      })
                    }
                    className="p-1.5 text-slate-600 hover:text-red-500 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 四、跨电脑脱敏学习存档备份与恢复 */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              <HardDriveDownload className="w-4 h-4 text-blue-700" />
              学习存档跨电脑备份与恢复（家里 ↔ 办公室无缝携带）
            </div>
            <p className="text-xs text-slate-700 mt-1">
              一键打包导出你的闯关进度、5 维能力雷达记录、个人错题本、HS 归类库和常用企业档案。导出文件<strong>自动剔除 AI API Key</strong>，可放心通过微信/网盘带到办公室电脑一键恢复。
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  await api.downloadLearningArchive();
                  onNotify('已导出脱敏学习存档（不含 API Key）', 'success');
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : '导出失败', 'error');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0f294a] hover:bg-blue-900 text-white text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" /> 导出学习存档 (.json)
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => archiveInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold"
            >
              {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              导入存档恢复
            </button>
            <input
              ref={archiveInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setImporting(true);
                try {
                  const text = await f.text();
                  const parsed = JSON.parse(text);
                  const res = await api.importLearningArchive(parsed);
                  onNotify(
                    `恢复成功！已合并 ${res.summary.progressCount} 关进度、${res.summary.mistakeCount} 条错题与 ${res.summary.hsCount} 条 HS 词条`,
                    'success'
                  );
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : '存档解析或导入失败', 'error');
                } finally {
                  setImporting(false);
                }
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

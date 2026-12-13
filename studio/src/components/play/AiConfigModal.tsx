import React, { useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Cpu,
  Database,
  EyeOff,
  FlaskConical,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AI_ENDPOINT_PRESETS,
  AI_PERSONA_META,
  AI_PERSONA_ORDER,
  type AiAgentConfig,
  type AiPersonaStyle,
} from '../../lib/aiAutoPlayer';
import {
  evaluatePriorTrust,
  loadTrainingPriors,
} from '../../lib/aiPolicyPriors';

export interface AiConfigModalProps {
  config: AiAgentConfig;
  rulesFingerprint?: string;
  onSave: (next: AiAgentConfig) => void;
  onOpenTrainingLab?: () => void;
  onClose: () => void;
}

export const AiConfigModal: React.FC<AiConfigModalProps> = ({
  config,
  rulesFingerprint,
  onSave,
  onOpenTrainingLab,
  onClose,
}) => {
  const [draft, setDraft] = useState<AiAgentConfig>(config);

  const priorTrust = useMemo(() => {
    const priors = loadTrainingPriors();
    return evaluatePriorTrust(
      priors,
      rulesFingerprint || priors?.rulesFingerprint || 'v0.6.1-default',
      draft.dataAccessMode
    );
  }, [rulesFingerprint, draft.dataAccessMode]);

  const handleSave = () => {
    onSave({
      ...draft,
      baseUrl: draft.baseUrl.trim() || 'https://api.deepseek.com/v1',
      model: draft.model.trim() || 'deepseek-chat',
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0d0a08]/75 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="AI 代打模型与风格设置"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[660px] max-h-[90vh] overflow-y-auto spire-panel rounded-xl border-[#d4aa5c]/50 p-5 text-xs text-[#f3ede2] space-y-4 shadow-2xl my-auto"
      >
        <div className="flex items-center justify-between border-b border-[#d4aa5c]/25 pb-2.5">
          <div className="font-bold text-sm text-[#d4aa5c] flex items-center gap-2">
            <Bot className="w-4 h-4" />
            <span>AI 代打引擎 · 6 预设人设与数据策略</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭 AI 设置"
            className="p-1 rounded hover:bg-[#241d16] text-[#f3ede2]/75 hover:text-[#f3ede2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Provider Mode */}
        <div className="space-y-1.5">
          <div className="font-semibold text-[#d4aa5c]/90">决策引擎来源</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDraft((d) => ({ ...d, provider: 'builtin' }))}
              className={`p-2.5 rounded-lg border text-left transition-colors ${
                draft.provider === 'builtin'
                  ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#f3ede2]'
                  : 'bg-[#15110d] border-[#d4aa5c]/25 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5 text-[#d4aa5c]">
                <Cpu className="w-3.5 h-3.5" />
                <span>内置状态感知 + 前瞻搜索 AI</span>
              </div>
              <div className="text-[11px] text-[#f3ede2]/70 mt-1">
                零配置秒响应，综合单科线缺口、SAN/健康护栏、10月旱/水区压分定校与实时前瞻决策。
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDraft((d) => ({ ...d, provider: 'openai_compatible' }))}
              className={`p-2.5 rounded-lg border text-left transition-colors ${
                draft.provider === 'openai_compatible'
                  ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#f3ede2]'
                  : 'bg-[#15110d] border-[#d4aa5c]/25 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5 text-sky-300">
                <KeyRound className="w-3.5 h-3.5" />
                <span>真实大模型 API（混合架构）</span>
              </div>
              <div className="text-[11px] text-[#f3ede2]/70 mt-1">
                直连 DeepSeek / OpenAI / 本地 Ollama 实时推理，精确数值由引擎提供，断网自动兜底。
              </div>
            </button>
          </div>
        </div>

        {/* Data Access Mode & Version Drift Guard */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-semibold text-[#d4aa5c]/90">历史训练数据策略（防版本漂移过拟合）</span>
            {onOpenTrainingLab && (
              <button
                type="button"
                onClick={() => {
                  onSave(draft);
                  onClose();
                  onOpenTrainingLab();
                }}
                className="inline-flex items-center gap-1 text-[11px] text-amber-300 hover:underline font-medium"
              >
                <FlaskConical className="w-3 h-3" />
                <span>打开快速训练实验室 →</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDraft((d) => ({ ...d, dataAccessMode: 'hybrid_verified' }))}
              className={`p-2.5 rounded-lg border text-left transition-colors ${
                draft.dataAccessMode === 'hybrid_verified'
                  ? 'bg-emerald-950/55 border-emerald-400/75 text-[#f3ede2]'
                  : 'bg-[#15110d] border-[#d4aa5c]/25 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5 text-emerald-300">
                <Database className="w-3.5 h-3.5" />
                <span>融合版本校验先验（推荐）</span>
              </div>
              <div className="text-[11px] text-[#f3ede2]/70 mt-1">
                仅当规则指纹与当前版本一致时融合训练先验（权重上限 ≤32%），版本变动旧数据自动归零。
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDraft((d) => ({ ...d, dataAccessMode: 'no_data_blind' }))}
              className={`p-2.5 rounded-lg border text-left transition-colors ${
                draft.dataAccessMode === 'no_data_blind'
                  ? 'bg-amber-950/60 border-amber-400/80 text-[#f3ede2]'
                  : 'bg-[#15110d] border-[#d4aa5c]/25 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5 text-amber-300">
                <EyeOff className="w-3.5 h-3.5" />
                <span>不看历史数据（纯实时推演）</span>
              </div>
              <div className="text-[11px] text-[#f3ede2]/70 mt-1">
                强制屏蔽一切历史训练统计，AI 严格仅凭当前盘面状态与实时前瞻搜索做零先验决策。
              </div>
            </button>
          </div>

          <div
            className={`rounded-lg px-3 py-2 border text-[11px] flex items-start gap-2 ${
              priorTrust.status === 'verified'
                ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                : priorTrust.status === 'stale_invalidated'
                  ? 'bg-red-950/45 border-red-500/45 text-red-200'
                  : priorTrust.status === 'blind_mode'
                    ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                    : 'bg-[#15110d] border-[#d4aa5c]/20 text-[#f3ede2]/75'
            }`}
          >
            {priorTrust.status === 'stale_invalidated' ? (
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-300" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-300" />
            )}
            <div className="space-y-0.5">
              <div className="font-semibold">
                当前先验状态：{priorTrust.label}
                {rulesFingerprint ? ` · 指纹 ${rulesFingerprint}` : ''}
              </div>
              <div className="opacity-85 leading-snug">{priorTrust.note}</div>
            </div>
          </div>
        </div>

        {/* 6 Rational AI Persona Presets */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-semibold text-[#d4aa5c]/90">6 种预设人设行为模式</span>
            <span className="text-[10px] text-[#f3ede2]/60">
              仅影响策略倾向，SAN/健康红线与 10 月报录理性护栏始终强制生效
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {AI_PERSONA_ORDER.map((style: AiPersonaStyle) => {
              const active = draft.persona === style;
              const meta = AI_PERSONA_META[style];
              return (
                <button
                  key={style}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, persona: style }))}
                  className={`p-2.5 rounded-lg border text-left transition-colors ${
                    active
                      ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#f3ede2]'
                      : 'bg-[#15110d] border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-xs text-[#d4aa5c]">{meta.label}</span>
                  </div>
                  <div className="text-[10px] text-sky-300/90 font-mono mt-0.5">
                    {meta.badge}
                  </div>
                  <div className="text-[10px] text-[#f3ede2]/65 mt-1 leading-snug">
                    {meta.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* LLM API Fields */}
        {draft.provider === 'openai_compatible' && (
          <div className="space-y-3 rounded-lg bg-[#120e0a]/90 border border-[#d4aa5c]/25 p-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-semibold text-[#d4aa5c]">快捷预设接口</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {AI_ENDPOINT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        baseUrl: preset.baseUrl,
                        model: preset.defaultModel,
                      }))
                    }
                    className="px-2 py-0.5 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/35 text-[11px] text-[#f3ede2]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="ai-base-url" className="block text-[11px] text-[#f3ede2]/80">
                API Base URL（OpenAI 兼容格式，结尾不加 /chat/completions）
              </label>
              <input
                id="ai-base-url"
                type="text"
                value={draft.baseUrl}
                onChange={(e) => setDraft((d) => ({ ...d, baseUrl: e.target.value }))}
                placeholder="https://api.deepseek.com/v1"
                className="w-full bg-[#0d0a08] border border-[#d4aa5c]/30 rounded-md px-2.5 py-1.5 text-xs font-mono text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="ai-model-name" className="block text-[11px] text-[#f3ede2]/80">
                  模型名称（Model）
                </label>
                <input
                  id="ai-model-name"
                  type="text"
                  value={draft.model}
                  onChange={(e) => setDraft((d) => ({ ...d, model: e.target.value }))}
                  placeholder="deepseek-chat"
                  className="w-full bg-[#0d0a08] border border-[#d4aa5c]/30 rounded-md px-2.5 py-1.5 text-xs font-mono text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="ai-api-key" className="block text-[11px] text-[#f3ede2]/80">
                  API Key（本地 Ollama 可留空）
                </label>
                <input
                  id="ai-api-key"
                  type="password"
                  value={draft.apiKey}
                  onChange={(e) => setDraft((d) => ({ ...d, apiKey: e.target.value }))}
                  placeholder="sk-..."
                  className="w-full bg-[#0d0a08] border border-[#d4aa5c]/30 rounded-md px-2.5 py-1.5 text-xs font-mono text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-emerald-300/85">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>API Key 仅保存在当前浏览器 localStorage，不会上传至第三方服务器。</span>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-[#18130e] hover:bg-[#241c15] border border-[#d4aa5c]/25 text-[#f3ede2]/80"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-1.5 rounded-lg bg-[#d4aa5c] hover:bg-[#e3bc70] text-[#0d0a08] font-bold flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span>保存并生效</span>
          </button>
        </div>
      </div>
    </div>
  );
};


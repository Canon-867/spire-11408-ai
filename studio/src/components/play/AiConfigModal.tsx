import React, { useState } from 'react';
import { Bot, Check, Cpu, KeyRound, ShieldCheck, X } from 'lucide-react';
import {
  AI_ENDPOINT_PRESETS,
  AI_PERSONA_META,
  type AiAgentConfig,
  type AiPersonaStyle,
} from '../../lib/aiAutoPlayer';

export interface AiConfigModalProps {
  config: AiAgentConfig;
  onSave: (next: AiAgentConfig) => void;
  onClose: () => void;
}

export const AiConfigModal: React.FC<AiConfigModalProps> = ({
  config,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<AiAgentConfig>(config);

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0d0a08]/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="AI 代打模型与风格设置"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] spire-panel rounded-xl border-[#d4aa5c]/50 p-5 text-xs text-[#f3ede2] space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#d4aa5c]/25 pb-2.5">
          <div className="font-bold text-sm text-[#d4aa5c] flex items-center gap-2">
            <Bot className="w-4 h-4" />
            <span>AI 代打引擎与大模型接入</span>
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
          <div className="grid grid-cols-2 gap-2">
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
                <span>内置状态感知 AI</span>
              </div>
              <div className="text-[11px] text-[#f3ede2]/70 mt-1">
                零配置秒响应，综合单科线缺口、SAN/健康风险与估分前瞻自动决策并解释理由。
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
                <span>真实大模型 API</span>
              </div>
              <div className="text-[11px] text-[#f3ede2]/70 mt-1">
                直连 DeepSeek / OpenAI / 本地 Ollama 等兼容接口实时推理决策（断网自动兜底）。
              </div>
            </button>
          </div>
        </div>

        {/* AI Persona Style */}
        <div className="space-y-1.5">
          <div className="font-semibold text-[#d4aa5c]/90">AI 备考决策风格</div>
          <div className="grid grid-cols-3 gap-2">
            {(['steady', 'balanced', 'ambitious'] as AiPersonaStyle[]).map((style) => {
              const active = draft.persona === style;
              return (
                <button
                  key={style}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, persona: style }))}
                  className={`p-2 rounded-lg border text-left transition-colors ${
                    active
                      ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#f3ede2]'
                      : 'bg-[#15110d] border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
                  }`}
                >
                  <div className="font-bold text-xs text-[#d4aa5c]">
                    {AI_PERSONA_META[style].label}
                  </div>
                  <div className="text-[10px] text-[#f3ede2]/65 mt-0.5 leading-snug">
                    {AI_PERSONA_META[style].desc}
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

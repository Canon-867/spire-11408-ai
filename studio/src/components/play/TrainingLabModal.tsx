import React, { useMemo, useState } from 'react';
import {
  Activity,
  Database,
  Download,
  EyeOff,
  FlaskConical,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  AI_PERSONA_META,
  AI_PERSONA_ORDER,
  type AiAgentConfig,
  type AiPersonaStyle,
} from '../../lib/aiAutoPlayer';
import {
  clearTrainingPriors,
  evaluatePriorTrust,
  loadTrainingPriors,
  saveTrainingPriors,
  type AiDataAccessMode,
  type TrainingPriorBundle,
} from '../../lib/aiPolicyPriors';
import {
  downloadTrainingJsonl,
  runHeadlessFastTraining,
  type HeadlessTrainingResult,
} from '../../lib/headlessTrainer';
import type { KaoyanRouteDef, RandomEventDef, SchoolCutoff } from '../../types/schema';

export interface TrainingLabModalProps {
  routes: KaoyanRouteDef[];
  events: RandomEventDef[];
  schools: SchoolCutoff[];
  rulesFingerprint: string;
  aiConfig: AiAgentConfig;
  onChangeDataAccessMode: (mode: AiDataAccessMode) => void;
  onClose: () => void;
}

const EPISODE_PRESETS = [
  { count: 60, label: '60 局（秒级快训）' },
  { count: 180, label: '180 局（标准采样）' },
  { count: 360, label: '360 局（深度统计）' },
];

export const TrainingLabModal: React.FC<TrainingLabModalProps> = ({
  routes,
  events,
  schools,
  rulesFingerprint,
  aiConfig,
  onChangeDataAccessMode,
  onClose,
}) => {
  const [episodeCount, setEpisodeCount] = useState<number>(60);
  const [selectedPersona, setSelectedPersona] = useState<'all' | AiPersonaStyle>('all');
  const [includeAb, setIncludeAb] = useState<boolean>(true);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [result, setResult] = useState<HeadlessTrainingResult | null>(null);
  const [storedPriors, setStoredPriors] = useState<TrainingPriorBundle | null>(() =>
    loadTrainingPriors()
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const activePriors = result?.priors ?? storedPriors;

  const trust = useMemo(
    () => evaluatePriorTrust(activePriors, rulesFingerprint, aiConfig.dataAccessMode),
    [activePriors, rulesFingerprint, aiConfig.dataAccessMode]
  );

  const routeNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of routes) {
      map[r.route_id] = r.short_label || r.name;
    }
    return map;
  }, [routes]);

  const handleRunTraining = () => {
    setIsRunning(true);
    setStatusMessage(null);
    // Defer one tick so the spinner renders before synchronous headless batch runs
    window.setTimeout(() => {
      try {
        const res = runHeadlessFastTraining({
          episodes: episodeCount,
          routes,
          events,
          schools,
          personas: selectedPersona === 'all' ? AI_PERSONA_ORDER : [selectedPersona],
          includeAbBenchmark: includeAb,
          saveToStorage: true,
          collectSampleTrajectories: 3,
        });
        setResult(res);
        setStoredPriors(res.priors);
        setStatusMessage(
          `无头快训完成：${res.priors.episodesCount} 局耗时 ${res.elapsedMs}ms（${res.episodesPerSec} 局/秒），已盖章指纹 ${res.priors.rulesFingerprint}`
        );
      } finally {
        setIsRunning(false);
      }
    }, 24);
  };

  const handleSimulateVersionDrift = () => {
    const base = activePriors ?? {
      schemaVersion: '1.0.0',
      rulesFingerprint: 'v0.5.0-legacy00',
      trainedAt: new Date().toISOString(),
      episodesCount: 120,
      routeStats: {},
      personaStats: {},
      eventChoiceStats: {},
    };
    const drifted: TrainingPriorBundle = {
      ...base,
      rulesFingerprint: 'v0.5.0-legacy00',
    };
    saveTrainingPriors(drifted);
    setResult(null);
    setStoredPriors(drifted);
    setStatusMessage(
      `已注入旧版本指纹 v0.5.0-legacy00（当前规则指纹 ${rulesFingerprint}）：系统已自动隔离旧数据并将权重归零。`
    );
  };

  const handleClearPriors = () => {
    clearTrainingPriors();
    setResult(null);
    setStoredPriors(null);
    setStatusMessage('已清空本地历史训练先验，AI 将纯靠实时前瞻搜索决策。');
  };

  const personaRows = useMemo(() => {
    if (!activePriors) return [];
    return AI_PERSONA_ORDER.filter((p) => activePriors.personaStats[p]).map((p) => ({
      persona: p,
      meta: AI_PERSONA_META[p],
      stat: activePriors.personaStats[p],
    }));
  }, [activePriors]);

  const routeRows = useMemo(() => {
    if (!activePriors) return [];
    return Object.entries(activePriors.routeStats)
      .map(([routeId, stat]) => ({
        routeId,
        name: routeNameMap[routeId] ?? routeId,
        stat,
      }))
      .sort((a, b) => b.stat.winRate - a.stat.winRate);
  }, [activePriors, routeNameMap]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#0d0a08]/80 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="无头快速训练与数据实验室"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[920px] max-h-[92vh] overflow-y-auto spire-panel rounded-xl border-[#d4aa5c]/55 p-4 sm:p-5 text-xs text-[#f3ede2] space-y-4 shadow-2xl my-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#d4aa5c]/25 pb-3">
          <div>
            <div className="font-bold text-base text-[#d4aa5c] flex items-center gap-2">
              <FlaskConical className="w-4 h-4" />
              <span>无头快速训练与数据实验室（Headless Self-Play）</span>
            </div>
            <p className="text-[11px] text-[#f3ede2]/70 mt-1">
              绕开 3D 渲染与动画高速跑完 40 周对局（参考 STS-AI-Master / Amber Eye 过程奖励架构），自动盖章规则指纹防版本漂移，并支持导出 JSONL 离线训练集。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭快速训练实验室"
            className="p-1.5 rounded hover:bg-[#241d16] text-[#f3ede2]/75 hover:text-[#f3ede2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Version Fingerprint & Blind Mode Switch */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div
            className={`md:col-span-2 rounded-lg p-3 border flex items-start gap-2.5 ${
              trust.status === 'verified'
                ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-100'
                : trust.status === 'stale_invalidated'
                  ? 'bg-red-950/45 border-red-500/50 text-red-100'
                  : trust.status === 'blind_mode'
                    ? 'bg-amber-950/45 border-amber-500/45 text-amber-100'
                    : 'bg-[#15110d] border-[#d4aa5c]/25 text-[#f3ede2]/85'
            }`}
          >
            {trust.status === 'stale_invalidated' ? (
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
            ) : (
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
            )}
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold">{trust.label}</span>
                <span className="px-1.5 py-0.5 rounded bg-black/35 border border-white/15 font-mono text-[10px]">
                  当前规则指纹: {rulesFingerprint}
                </span>
              </div>
              <div className="text-[11px] opacity-85 leading-snug">{trust.note}</div>
            </div>
          </div>

          <div className="rounded-lg p-3 bg-[#15110d] border border-[#d4aa5c]/25 space-y-1.5">
            <div className="text-[11px] font-semibold text-[#d4aa5c]">实时 AI 数据权限</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onChangeDataAccessMode('hybrid_verified')}
                className={`px-2 py-1.5 rounded border text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                  aiConfig.dataAccessMode === 'hybrid_verified'
                    ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                    : 'bg-[#0f0c09] border-[#d4aa5c]/20 text-[#f3ede2]/70 hover:border-[#d4aa5c]/45'
                }`}
              >
                <Database className="w-3 h-3" />
                <span>校验先验</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeDataAccessMode('no_data_blind')}
                className={`px-2 py-1.5 rounded border text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                  aiConfig.dataAccessMode === 'no_data_blind'
                    ? 'bg-amber-950/70 border-amber-400 text-amber-200'
                    : 'bg-[#0f0c09] border-[#d4aa5c]/20 text-[#f3ede2]/70 hover:border-[#d4aa5c]/45'
                }`}
              >
                <EyeOff className="w-3 h-3" />
                <span>不看数据</span>
              </button>
            </div>
          </div>
        </div>

        {/* Training Controls */}
        <div className="rounded-xl bg-[#130f0b] border border-[#d4aa5c]/30 p-3.5 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-[#d4aa5c]/90">无头自博弈局数</div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {EPISODE_PRESETS.map((p) => (
                  <button
                    key={p.count}
                    type="button"
                    onClick={() => setEpisodeCount(p.count)}
                    className={`px-2.5 py-1 rounded border text-[11px] transition-colors ${
                      episodeCount === p.count
                        ? 'bg-[#d4aa5c]/25 border-[#d4aa5c] text-[#f3ede2] font-bold'
                        : 'bg-[#1a140e] border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="train-persona-filter"
                className="block text-[11px] font-semibold text-[#d4aa5c]/90"
              >
                采样人设范围
              </label>
              <select
                id="train-persona-filter"
                value={selectedPersona}
                onChange={(e) => setSelectedPersona(e.target.value as 'all' | AiPersonaStyle)}
                className="w-full bg-[#1a140e] border border-[#d4aa5c]/30 rounded-md px-2.5 py-1.5 text-xs text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
              >
                <option value="all">全部 6 种理性人设均衡采样</option>
                {AI_PERSONA_ORDER.map((p) => (
                  <option key={p} value={p}>
                    仅采集：{AI_PERSONA_META[p].label} ({AI_PERSONA_META[p].badge})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-[11px] text-[#f3ede2]/85 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeAb}
                  onChange={(e) => setIncludeAb(e.target.checked)}
                  className="accent-[#d4aa5c]"
                />
                <span>附跑同种子 A/B 对照（不看数据 vs 校验先验）</span>
              </label>

              <button
                type="button"
                onClick={handleRunTraining}
                disabled={isRunning || schools.length === 0}
                className="w-full py-2 px-3 rounded-lg bg-[#d4aa5c] hover:bg-[#e3bc70] disabled:opacity-50 text-[#0d0a08] font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition-colors"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>正在无头高速模拟 {episodeCount} 局...</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5 fill-current" />
                    <span>开始无头快速训练（{episodeCount} 局）</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Version Drift Simulation & Dataset Export Actions */}
          <div className="pt-2 border-t border-[#d4aa5c]/15 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleSimulateVersionDrift}
                className="px-2.5 py-1 rounded bg-[#1d1512] hover:bg-[#2a1d17] border border-red-400/40 text-red-200 text-[11px] flex items-center gap-1"
                title="写入旧版规则指纹 v0.5.0-legacy00，实测系统如何自动隔离旧数据"
              >
                <ShieldAlert className="w-3 h-3" />
                <span>模拟版本漂移检验</span>
              </button>
              <button
                type="button"
                onClick={handleClearPriors}
                className="px-2.5 py-1 rounded bg-[#18130e] hover:bg-[#241c15] border border-[#d4aa5c]/25 text-[#f3ede2]/75 text-[11px] flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>清空历史先验</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => result && downloadTrainingJsonl(result)}
              disabled={!result}
              className="px-3 py-1 rounded bg-sky-950/60 hover:bg-sky-900/60 disabled:opacity-40 border border-sky-400/45 text-sky-200 text-[11px] font-semibold flex items-center gap-1.5"
              title="导出含过程奖励 (processReward) 的标准 JSONL 轨迹与对局统计，供离线 SFT / RL 训练使用"
            >
              <Download className="w-3 h-3" />
              <span>导出 JSONL 训练集</span>
            </button>
          </div>

          {statusMessage && (
            <div className="px-3 py-1.5 rounded bg-[#1b150f] border border-[#d4aa5c]/30 text-[11px] text-[#d4aa5c]">
              {statusMessage}
            </div>
          )}
        </div>

        {/* KPI + Paired A/B Benchmark */}
        {activePriors && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Training Telemetry */}
            <div className="rounded-xl bg-[#15110d] border border-[#d4aa5c]/25 p-3.5 space-y-2">
              <div className="font-semibold text-[#d4aa5c] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5" />
                <span>训练数据集概览</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-[#0f0c09] border border-[#d4aa5c]/20 p-2">
                  <div className="text-[10px] text-[#f3ede2]/60">已采集局数</div>
                  <div className="text-base font-black font-mono text-[#d4aa5c]">
                    {activePriors.episodesCount}
                  </div>
                </div>
                <div className="rounded-lg bg-[#0f0c09] border border-[#d4aa5c]/20 p-2">
                  <div className="text-[10px] text-[#f3ede2]/60">无头吞吐速度</div>
                  <div className="text-base font-black font-mono text-emerald-300">
                    {result ? `${result.episodesPerSec}/s` : '已缓存'}
                  </div>
                </div>
                <div className="rounded-lg bg-[#0f0c09] border border-[#d4aa5c]/20 p-2">
                  <div className="text-[10px] text-[#f3ede2]/60">先验有效权重</div>
                  <div className="text-base font-black font-mono text-sky-300">
                    {Math.round(trust.trustWeight * 100)}%
                  </div>
                </div>
              </div>
            </div>

            {/* Paired Blind vs Hybrid A/B Benchmark */}
            <div className="rounded-xl bg-[#15110d] border border-[#d4aa5c]/25 p-3.5 space-y-2">
              <div className="font-semibold text-[#d4aa5c]">
                同种子 A/B 对照：不看数据（纯推演）vs 融合校验先验
              </div>
              {activePriors.abBenchmark ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-[#0f0c09] border border-amber-500/30 p-2">
                    <div className="text-[10px] text-amber-300 font-semibold">
                      不看数据 · 纯实时推演 ({activePriors.abBenchmark.episodesPerArm}局)
                    </div>
                    <div className="mt-1 flex items-baseline justify-between font-mono">
                      <span className="text-sm font-bold text-[#f3ede2]">
                        上岸 {(activePriors.abBenchmark.blindWinRate * 100).toFixed(1)}%
                      </span>
                      <span className="text-[11px] text-[#f3ede2]/70">
                        均分 {activePriors.abBenchmark.blindAvgScore.toFixed(1)}
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#0f0c09] border border-emerald-500/35 p-2">
                    <div className="text-[10px] text-emerald-300 font-semibold">
                      融合版本校验先验 ({activePriors.abBenchmark.episodesPerArm}局)
                    </div>
                    <div className="mt-1 flex items-baseline justify-between font-mono">
                      <span className="text-sm font-bold text-emerald-200">
                        上岸 {(activePriors.abBenchmark.hybridWinRate * 100).toFixed(1)}%
                      </span>
                      <span className="text-[11px] text-[#f3ede2]/70">
                        均分 {activePriors.abBenchmark.hybridAvgScore.toFixed(1)}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-[#f3ede2]/60 py-2">
                  勾选「附跑同种子 A/B 对照」并运行快训即可对比纯推演与校验先验的胜率差。
                </div>
              )}
            </div>
          </div>
        )}

        {/* 6-Persona & 6-Route Tables */}
        {activePriors && (personaRows.length > 0 || routeRows.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Persona table */}
            <div className="rounded-xl bg-[#15110d] border border-[#d4aa5c]/25 p-3 space-y-2">
              <div className="font-semibold text-[#d4aa5c]">6 种预设人设行为表现统计</div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-[#d4aa5c]/20 text-[#f3ede2]/65">
                      <th className="py-1 pr-2">人设</th>
                      <th className="py-1 px-1.5 text-right">局数</th>
                      <th className="py-1 px-1.5 text-right">上岸率</th>
                      <th className="py-1 px-1.5 text-right">均分</th>
                      <th className="py-1 pl-1.5 text-right">终局SAN/健康</th>
                    </tr>
                  </thead>
                  <tbody>
                    {personaRows.map(({ persona, meta, stat }) => (
                      <tr key={persona} className="border-b border-[#d4aa5c]/10">
                        <td className="py-1.5 pr-2 font-semibold text-[#f3ede2]">{meta.label}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{stat.runs}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono text-emerald-300">
                          {(stat.winRate * 100).toFixed(0)}%
                        </td>
                        <td className="py-1.5 px-1.5 text-right font-mono">
                          {stat.avgScore.toFixed(1)}
                        </td>
                        <td className="py-1.5 pl-1.5 text-right font-mono text-[#f3ede2]/75">
                          {stat.avgEndSan.toFixed(0)} / {stat.avgEndHealth.toFixed(0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Route table */}
            <div className="rounded-xl bg-[#15110d] border border-[#d4aa5c]/25 p-3 space-y-2">
              <div className="font-semibold text-[#d4aa5c]">考研流派胜率与均分分布</div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-[#d4aa5c]/20 text-[#f3ede2]/65">
                      <th className="py-1 pr-2">备考流派</th>
                      <th className="py-1 px-1.5 text-right">采样局数</th>
                      <th className="py-1 px-1.5 text-right">上岸率</th>
                      <th className="py-1 pl-1.5 text-right">平均初试分</th>
                    </tr>
                  </thead>
                  <tbody>
                    {routeRows.map(({ routeId, name, stat }) => (
                      <tr key={routeId} className="border-b border-[#d4aa5c]/10">
                        <td className="py-1.5 pr-2 font-semibold text-[#f3ede2]">{name}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{stat.runs}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono text-emerald-300">
                          {(stat.winRate * 100).toFixed(0)}%
                        </td>
                        <td className="py-1.5 pl-1.5 text-right font-mono">
                          {stat.avgScore.toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Dense Process-Reward Trajectory Sample Preview */}
        {result && result.sampleTrajectories.length > 0 && (
          <div className="rounded-xl bg-[#15110d] border border-[#d4aa5c]/25 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#d4aa5c]">
                过程奖励轨迹样本预览（Amber-Eye 风格：ΔP50 + Δ上岸率×40 + 生存信号）
              </span>
              <span className="text-[10px] font-mono text-[#f3ede2]/60">
                展示前 5 步 / 共采集 {result.sampleTrajectories.length} 步轨迹
              </span>
            </div>
            <div className="space-y-1 max-h-[120px] overflow-y-auto pr-1 font-mono text-[10px]">
              {result.sampleTrajectories.slice(0, 5).map((step, idx) => (
                <div
                  key={`${step.episodeId}-${step.week}-${step.phase}-${idx}`}
                  className="px-2 py-1 rounded bg-[#0f0c09] border border-[#d4aa5c]/15 flex items-center justify-between gap-2"
                >
                  <span className="truncate text-[#f3ede2]/85">
                    [Ep{step.episodeId} · W{step.week} · {AI_PERSONA_META[step.persona].label}] 选「{step.chosenTitle}」
                  </span>
                  <span
                    className={`shrink-0 font-bold ${
                      step.processReward >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    r={step.processReward >= 0 ? '+' : ''}
                    {step.processReward.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

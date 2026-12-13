import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Bot,
  Building2,
  Compass,
  FlaskConical,
  History,
  Play,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Tv,
} from 'lucide-react';
import { AI_PERSONA_META, type AiAgentConfig } from '../../lib/aiAutoPlayer';
import {
  DEFAULT_TOTAL_WEEKS,
  ENGLISH_STRATEGIES,
  getOfficialRegistrationWeek,
  getPredictedSchoolCutoff,
  getSchoolRegionalBias,
  HUMAN_BACKGROUNDS,
  MAX_EXTRA_WEEKS,
  POLITICS_STRATEGIES,
  type ArchivedRunEntry,
  type EnglishStrategyId,
  type HumanBackgroundId,
  type HumanGameState,
  type PoliticsStrategyId,
} from '../../lib/humanGameEngine';
import type { ExamYearDifficulty, SchoolCutoff } from '../../types/schema';
import type { CodexTabId } from '../codex/CodexModal';

export interface StartScreenProps {
  schools: SchoolCutoff[];
  savedHumanGame: HumanGameState | null;
  archivedRuns?: ArchivedRunEntry[];
  aiConfig?: AiAgentConfig;
  onStartNewHumanGame: (params: {
    school: SchoolCutoff;
    yearDifficulty: ExamYearDifficulty;
    backgroundId: HumanBackgroundId;
    englishStrategy: EnglishStrategyId;
    politicsStrategy: PoliticsStrategyId;
    extraWeeks?: number;
    startWithAiAutoPlay?: boolean;
  }) => void;
  onContinueHumanGame: () => void;
  onReplayArchivedRun?: (entry: ArchivedRunEntry) => void;
  onEnterAiStudio: () => void;
  onOpenCodex: (tab: CodexTabId) => void;
  onOpenAiConfig?: () => void;
  onOpenTrainingLab?: () => void;
  onOpenSettings: () => void;
}

const EXTRA_WEEKS_PRESETS = [
  { extra: 0, label: '+0周 (48周)', desc: '4×12标准1年' },
  { extra: 4, label: '+4周 (52周)', desc: '提前1个月' },
  { extra: 8, label: '+8周 (56周)', desc: '提前2个月' },
  { extra: 12, label: '+12周 (60周)', desc: '提前3个月' },
];

const DIFFICULTY_OPTIONS: Array<{
  id: ExamYearDifficulty;
  label: string;
  desc: string;
}> = [
  { id: 'normal', label: '奇数年 · 常规', desc: '难度均衡，贴近多数年份命题' },
  { id: 'hard', label: '偶数年 · 硬核', desc: '数一/408偏难，线略降但压轴狠' },
  { id: 'easy', label: '偏易年 · 友好', desc: '基础题占比高，复试线水涨船高' },
];

export const StartScreen: React.FC<StartScreenProps> = ({
  schools,
  savedHumanGame,
  archivedRuns = [],
  aiConfig,
  onStartNewHumanGame,
  onContinueHumanGame,
  onReplayArchivedRun,
  onEnterAiStudio,
  onOpenCodex,
  onOpenAiConfig,
  onOpenTrainingLab,
  onOpenSettings,
}) => {
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(
    schools.find((s) => s.school_id === 'zju_cs_11408')?.school_id ??
      schools[0]?.school_id ??
      'zju_cs_11408'
  );
  const [yearDifficulty, setYearDifficulty] = useState<ExamYearDifficulty>('normal');
  const [backgroundId, setBackgroundId] = useState<HumanBackgroundId>('cs_steady');
  const [englishStrategy, setEnglishStrategy] = useState<EnglishStrategyId>('app_vocab_first');
  const [politicsStrategy, setPoliticsStrategy] = useState<PoliticsStrategyId>('sept_sprint');
  const [extraWeeks, setExtraWeeks] = useState<number>(0);

  const totalWeeks = DEFAULT_TOTAL_WEEKS + extraWeeks;
  const regWeek = getOfficialRegistrationWeek(totalWeeks);

  useEffect(() => {
    if (schools.length > 0 && !schools.some((s) => s.school_id === selectedSchoolId)) {
      const preferred =
        schools.find((s) => s.school_id === 'zju_cs_11408') ?? schools[0];
      setSelectedSchoolId(preferred.school_id);
    }
  }, [schools, selectedSchoolId]);

  const selectedSchool =
    schools.find((s) => s.school_id === selectedSchoolId) ?? schools[0];

  const selectedBias = selectedSchool ? getSchoolRegionalBias(selectedSchool) : null;

  const aiBadgeLabel = aiConfig
    ? `${
        aiConfig.provider === 'openai_compatible'
          ? `大模型 · ${aiConfig.model || 'API'}`
          : `内置AI · ${AI_PERSONA_META[aiConfig.persona].label}`
      }${aiConfig.dataAccessMode === 'no_data_blind' ? ' · 无数据纯推演' : ''}`
    : '内置策略 AI';

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-gradient-to-b from-[#0d0a08]/88 via-[#0d0a08]/78 to-[#0d0a08]/92 backdrop-blur-[3px] overflow-y-auto"
      role="region"
      aria-label="SPIRE-11408 开始界面"
    >
      {/* Top-right Classic Gear Settings button */}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="设置"
        title="设置（场景光源、3D/2D、美术初版）"
        className="absolute top-4 right-4 p-2.5 rounded-lg bg-[#15110d]/90 hover:bg-[#241d16] border border-[#d4aa5c]/40 text-[#d4aa5c] transition-colors shadow-lg"
      >
        <Settings className="w-5 h-5" />
      </button>

      <div className="w-full max-w-[1000px] space-y-3.5 my-auto">
        {/* Title Banner */}
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1a140e]/90 border border-[#d4aa5c]/40 text-[#d4aa5c] text-xs font-mono tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>SPIRE-11408 · 4×12 = 48周计算机考研冲刺模拟</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-[#f3ede2] drop-shadow">
            考研 11408 · 尖塔书桌
          </h1>
          <p className="text-xs sm:text-sm text-[#f3ede2]/75 max-w-2xl mx-auto">
            真实还原 11408 全年 4×12=48 周节奏（选角可追加额外回合）：前期APP背词与主科攻坚、9–10月起冲刺政治、10月正式报名按旱区/水区压分与实力最终定校。
          </p>
        </div>

        {/* Two Main Mode Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-3.5">
          {/* Primary: Playable Mode (Human or Real AI Auto-Play) (3 cols) */}
          <div className="lg:col-span-3 spire-panel rounded-xl p-4 sm:p-5 border-[#d4aa5c]/55 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[#d4aa5c]/20 pb-2 flex-wrap">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#d4aa5c] flex items-center gap-2">
                  <Play className="w-4 h-4 fill-[#d4aa5c]" />
                  <span>人类玩家模式（支持随时切换 AI 代打）</span>
                </h2>
                <p className="text-[11px] text-[#f3ede2]/70 mt-0.5">
                  开局设梦想校 · W3定流派 · W{regWeek}十月正式报名定校 · 共 {totalWeeks} 周 · 模考与初试全自动阅卷
                </p>
              </div>
              {savedHumanGame && (
                <button
                  type="button"
                  onClick={onContinueHumanGame}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-400/50 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    继续存档 (W{Math.min(savedHumanGame.totalWeeks ?? 48, savedHumanGame.week)}/{savedHumanGame.totalWeeks ?? 48})
                  </span>
                </button>
              )}
            </div>

            {/* Initial Dream School Selector */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="start-school-select"
                  className="text-xs font-semibold text-[#d4aa5c]/90"
                >
                  初始梦想院校（10月 W{regWeek} 正式报名时可改报最终志愿）
                </label>
                {selectedBias && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded border font-mono ${
                      selectedBias.zone === 'drought'
                        ? 'bg-red-950/65 text-red-200 border-red-500/40'
                        : selectedBias.zone === 'lenient'
                          ? 'bg-emerald-950/65 text-emerald-200 border-emerald-500/40'
                          : 'bg-stone-900 text-[#f3ede2]/80 border-[#d4aa5c]/25'
                    }`}
                  >
                    {selectedBias.zoneLabel} · 英{selectedBias.eng1Bias >= 0 ? '+' : ''}
                    {selectedBias.eng1Bias} / 政{selectedBias.politicsBias >= 0 ? '+' : ''}
                    {selectedBias.politicsBias}
                  </span>
                )}
              </div>
              <select
                id="start-school-select"
                value={selectedSchool?.school_id ?? ''}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                className="w-full bg-[#15110d] border border-[#d4aa5c]/35 rounded-lg px-3 py-1.5 text-xs text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
              >
                {schools.map((s) => {
                  const bias = getSchoolRegionalBias(s);
                  const pred = getPredictedSchoolCutoff(s, yearDifficulty);
                  return (
                    <option key={s.school_id} value={s.school_id}>
                      #{s.cs_rank ?? '-'} {s.school_name} [{s.tier} · {bias.zoneLabel}] · 预测线 {pred} 分
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Candidate Background */}
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#d4aa5c]/90">考生开局底盘</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {HUMAN_BACKGROUNDS.map((bg) => {
                  const active = backgroundId === bg.id;
                  return (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => setBackgroundId(bg.id)}
                      className={`text-left p-2 rounded-lg border transition-all ${
                        active
                          ? 'bg-[#d4aa5c]/18 border-[#d4aa5c] text-[#f3ede2]'
                          : 'bg-[#15110d]/80 border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#d4aa5c]">{bg.name}</div>
                      <div className="text-[10px] text-[#f3ede2]/70 mt-0.5 leading-snug">
                        {bg.tagline}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* English & Politics Realistic Pacing Strategies */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="start-eng-strategy"
                  className="block text-xs font-semibold text-[#d4aa5c]/90"
                >
                  英语一备考策略
                </label>
                <select
                  id="start-eng-strategy"
                  value={englishStrategy}
                  onChange={(e) => setEnglishStrategy(e.target.value as EnglishStrategyId)}
                  className="w-full bg-[#15110d] border border-[#d4aa5c]/30 rounded-lg px-2.5 py-1.5 text-xs text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
                >
                  {ENGLISH_STRATEGIES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
                <div className="text-[10px] text-[#f3ede2]/65 leading-snug">
                  {ENGLISH_STRATEGIES.find((s) => s.id === englishStrategy)?.tagline}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="start-pol-strategy"
                  className="block text-xs font-semibold text-[#d4aa5c]/90"
                >
                  政治启动时机（现实多为后期冲刺）
                </label>
                <select
                  id="start-pol-strategy"
                  value={politicsStrategy}
                  onChange={(e) => setPoliticsStrategy(e.target.value as PoliticsStrategyId)}
                  className="w-full bg-[#15110d] border border-[#d4aa5c]/30 rounded-lg px-2.5 py-1.5 text-xs text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
                >
                  {POLITICS_STRATEGIES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
                <div className="text-[10px] text-[#f3ede2]/65 leading-snug">
                  {POLITICS_STRATEGIES.find((s) => s.id === politicsStrategy)?.tagline}
                </div>
              </div>
            </div>

            {/* Year Difficulty */}
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#d4aa5c]/90">年份命题难度</div>
              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTY_OPTIONS.map((opt) => {
                  const active = yearDifficulty === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setYearDifficulty(opt.id)}
                      className={`text-left px-2.5 py-1.5 rounded-lg border transition-colors ${
                        active
                          ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#f3ede2]'
                          : 'bg-[#15110d]/80 border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div className="text-[10px] text-[#f3ede2]/65 leading-snug">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Extra Turns / Prep Cycle Selector (4×12 = 48 base + optional extra weeks) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-[#d4aa5c]/90">
                  备考回合数（基础 4×12 = 48 周，可追加额外回合）
                </span>
                <span className="text-[11px] font-mono text-emerald-300">
                  本局总计 {totalWeeks} 周{extraWeeks > 0 ? `（含额外 +${extraWeeks} 周）` : '（标准1年）'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {EXTRA_WEEKS_PRESETS.map((opt) => {
                  const active = extraWeeks === opt.extra;
                  return (
                    <button
                      key={opt.extra}
                      type="button"
                      onClick={() => setExtraWeeks(opt.extra)}
                      className={`px-2 py-1 rounded-lg border text-left transition-colors ${
                        active
                          ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#f3ede2]'
                          : 'bg-[#15110d]/80 border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                      <div className="text-[9px] text-[#f3ede2]/60 leading-tight">{opt.desc}</div>
                    </button>
                  );
                })}

                <div className="ml-auto inline-flex items-center gap-1 rounded-lg bg-[#15110d] border border-[#d4aa5c]/30 px-2 py-1 text-[11px]">
                  <span className="text-[#f3ede2]/70">自定义+</span>
                  <button
                    type="button"
                    aria-label="减少额外回合"
                    onClick={() => setExtraWeeks((w) => Math.max(0, w - 1))}
                    className="w-5 h-5 rounded bg-[#221a13] hover:bg-[#30241a] text-[#d4aa5c] font-bold"
                  >
                    -
                  </button>
                  <input
                    aria-label="额外回合数"
                    type="number"
                    min={0}
                    max={MAX_EXTRA_WEEKS}
                    value={extraWeeks}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val)) {
                        setExtraWeeks(Math.max(0, Math.min(MAX_EXTRA_WEEKS, Math.round(val))));
                      }
                    }}
                    className="w-10 text-center bg-transparent font-mono font-bold text-[#d4aa5c] outline-none"
                  />
                  <button
                    type="button"
                    aria-label="增加额外回合"
                    onClick={() => setExtraWeeks((w) => Math.min(MAX_EXTRA_WEEKS, w + 1))}
                    className="w-5 h-5 rounded bg-[#221a13] hover:bg-[#30241a] text-[#d4aa5c] font-bold"
                  >
                    +
                  </button>
                  <span className="text-[#f3ede2]/60">周</span>
                </div>
              </div>
            </div>

            {/* Launch Buttons: Human vs Real AI Auto-Play */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  if (selectedSchool) {
                    onStartNewHumanGame({
                      school: selectedSchool,
                      yearDifficulty,
                      backgroundId,
                      englishStrategy,
                      politicsStrategy,
                      extraWeeks,
                      startWithAiAutoPlay: false,
                    });
                  }
                }}
                className="py-2.5 px-3 rounded-lg bg-[#d4aa5c] hover:bg-[#e3bc70] text-[#0d0a08] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors shadow-lg"
              >
                <Play className="w-4 h-4 fill-[#0d0a08]" />
                <span>开始 {totalWeeks} 周个人考研之旅</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (selectedSchool) {
                    onStartNewHumanGame({
                      school: selectedSchool,
                      yearDifficulty,
                      backgroundId,
                      englishStrategy,
                      politicsStrategy,
                      extraWeeks,
                      startWithAiAutoPlay: true,
                    });
                  }
                }}
                className="py-2.5 px-3 rounded-lg bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/60 text-sky-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors shadow-lg"
              >
                <Bot className="w-4 h-4 text-sky-300" />
                <span>AI 真实代打一局（{totalWeeks}周）</span>
              </button>
            </div>

            {(onOpenAiConfig || onOpenTrainingLab) && (
              <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-[#f3ede2]/70">
                <span>
                  当前代打引擎：<strong className="text-sky-300">{aiBadgeLabel}</strong>
                </span>
                <div className="flex items-center gap-3 flex-wrap">
                  {onOpenTrainingLab && (
                    <button
                      type="button"
                      onClick={onOpenTrainingLab}
                      className="inline-flex items-center gap-1 text-amber-300 hover:underline font-medium"
                    >
                      <FlaskConical className="w-3 h-3" />
                      <span>快速训练实验室</span>
                    </button>
                  )}
                  {onOpenAiConfig && (
                    <button
                      type="button"
                      onClick={onOpenAiConfig}
                      className="inline-flex items-center gap-1 text-[#d4aa5c] hover:underline font-medium"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>人设 / 数据策略 / 大模型API</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Secondary: AI Replay Studio + Saved Run Archive + Quick Codex Access (2 cols) */}
          <div className="lg:col-span-2 flex flex-col gap-3">
            <div className="spire-panel rounded-xl p-4 border-[#d4aa5c]/30 space-y-2.5">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[#f3ede2] flex items-center gap-2">
                  <Tv className="w-4 h-4 text-[#d4aa5c]" />
                  <span>AI 实况演播室（观战回放）</span>
                </h2>
                <p className="text-xs text-[#f3ede2]/70 leading-relaxed">
                  回放预生成的多流派 AI 对局，或复盘你与 AI 刚打完的任意 40 周对局记录，支持胜率曲线、FSRS 星图与战报导出。
                </p>
              </div>
              <button
                type="button"
                onClick={onEnterAiStudio}
                className="w-full py-2 rounded-lg bg-[#1d1711] hover:bg-[#2a2118] border border-[#d4aa5c]/50 text-[#d4aa5c] font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Tv className="w-4 h-4" />
                <span>进入 AI 实况演播室</span>
              </button>
            </div>

            {/* Local Replay Archive */}
            <div className="spire-panel rounded-xl p-3.5 border-[#d4aa5c]/30 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[#d4aa5c]">
                <span className="flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  <span>历史对局复盘库 ({archivedRuns.length})</span>
                </span>
              </div>
              {archivedRuns.length === 0 ? (
                <div className="text-[11px] text-[#f3ede2]/55 leading-relaxed">
                  完成任意一局个人游玩或 AI 代打后，将自动保存在此处，随时一键回放每一步决策与理由。
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[104px] overflow-y-auto pr-1">
                  {archivedRuns.slice(0, 4).map((entry) => (
                    <button
                      key={entry.runId}
                      type="button"
                      onClick={() => onReplayArchivedRun?.(entry)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/25 text-left flex items-center justify-between gap-2 text-[11px] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#f3ede2] truncate">
                          {entry.playedBy === 'ai'
                            ? '🤖 AI代打'
                            : entry.playedBy === 'hybrid'
                              ? '🤝 协作'
                              : '🧑 人类'}{' '}
                          · {entry.routeName}
                        </div>
                        <div className="text-[10px] text-[#f3ede2]/60 truncate">
                          {entry.schoolName} · {entry.totalScore.toFixed(1)}分
                          {entry.isFinished ? (entry.admitted ? ' · 拟录取 ✓' : ' · 未过线') : ` · W${entry.weeksCompleted}`}
                        </div>
                      </div>
                      <span className="shrink-0 text-[#d4aa5c] font-semibold">复盘 →</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Codex Quick Launchers */}
            <div className="spire-panel rounded-xl p-3.5 border-[#d4aa5c]/30 space-y-2">
              <div className="text-xs font-semibold text-[#d4aa5c]">考研图鉴与院校资料库</div>
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenCodex('schools')}
                  className="w-full px-3 py-2 rounded-lg bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/40 text-left flex items-center justify-between text-xs text-[#f3ede2] transition-colors"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Building2 className="w-4 h-4 text-emerald-400" />
                    <span>院校排名与分数线预测（{schools.length}所·含旱/水区压分）</span>
                  </span>
                  <span className="text-[#d4aa5c] text-[11px]">查看 →</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCodex('events')}
                  className="w-full px-3 py-2 rounded-lg bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/30 text-left flex items-center justify-between text-xs text-[#f3ede2] transition-colors"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <BookOpen className="w-4 h-4 text-[#d4aa5c]" />
                    <span>事件池图鉴（60+ 时期事件与概率机制）</span>
                  </span>
                  <span className="text-[#d4aa5c] text-[11px]">查看 →</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCodex('routes')}
                  className="w-full px-3 py-2 rounded-lg bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/30 text-left flex items-center justify-between text-xs text-[#f3ede2] transition-colors"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Compass className="w-4 h-4 text-sky-400" />
                    <span>考研流派路线 & 视频课/教材/习题评级</span>
                  </span>
                  <span className="text-[#d4aa5c] text-[11px]">查看 →</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

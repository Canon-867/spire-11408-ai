import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  Bot,
  Building2,
  CheckCircle2,
  Compass,
  Download,
  EyeOff,
  FastForward,
  FlaskConical,
  HeartPulse,
  History,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  AI_PERSONA_META,
  type AiAgentConfig,
  type AiDecisionOutput,
} from '../../lib/aiAutoPlayer';
import {
  classifyEventPolarity,
  computeSanHealthRisk,
  DEFAULT_TOTAL_WEEKS,
  evaluateSchoolsForCandidate,
  getEffectivePoliticsWeeks,
  getEnglishStrategySpec,
  getPoliticsStrategySpec,
  getSchoolRegionalBias,
  type HumanGameState,
  type HumanStudyCard,
} from '../../lib/humanGameEngine';
import type {
  EventChoiceDef,
  KaoyanRouteDef,
  SchoolCutoff,
  Subject,
} from '../../types/schema';
import type { CodexTabId } from '../codex/CodexModal';

export interface HumanPlayOverlayProps {
  game: HumanGameState;
  routes: KaoyanRouteDef[];
  schools: SchoolCutoff[];
  aiConfig: AiAgentConfig;
  isAiAutoPlay: boolean;
  aiSpeed: 'normal' | 'fast';
  isAiThinking: boolean;
  pendingAiDecision: AiDecisionOutput | null;
  onToggleAiAutoPlay: () => void;
  onStepWithAi: () => void;
  onToggleAiSpeed: () => void;
  onOpenAiConfig: () => void;
  onOpenTrainingLab?: () => void;
  onPickEventChoice: (choice: EventChoiceDef) => void;
  onPickRoute: (route: KaoyanRouteDef) => void;
  onSelectOfficialSchool: (school: SchoolCutoff) => void;
  onPickStudyCard: (card: HumanStudyCard) => void;
  onAcknowledgeMockExam: () => void;
  onOpenCodex: (tab: CodexTabId) => void;
  onReplayCurrentRun: () => void;
  onExportCurrentRun: () => void;
  onRestartNewGame: () => void;
  onViewBattleReport: () => void;
}

const SUBJECT_META: Record<Subject, { label: string; color: string }> = {
  math1: { label: '数一', color: 'text-sky-300' },
  cs408: { label: '408', color: 'text-emerald-300' },
  eng1: { label: '英一', color: 'text-amber-300' },
  politics: { label: '政治', color: 'text-rose-300' },
};

export const HumanPlayOverlay: React.FC<HumanPlayOverlayProps> = ({
  game,
  routes,
  schools,
  aiConfig,
  isAiAutoPlay,
  aiSpeed,
  isAiThinking,
  pendingAiDecision,
  onToggleAiAutoPlay,
  onStepWithAi,
  onToggleAiSpeed,
  onOpenAiConfig,
  onOpenTrainingLab,
  onPickEventChoice,
  onPickRoute,
  onSelectOfficialSchool,
  onPickStudyCard,
  onAcknowledgeMockExam,
  onOpenCodex,
  onReplayCurrentRun,
  onExportCurrentRun,
  onRestartNewGame,
  onViewBattleReport,
}) => {
  const [regFilter, setRegFilter] = useState<'all' | 'viable' | 'lenient'>('all');
  const totalWeeks = game.totalWeeks ?? DEFAULT_TOTAL_WEEKS;
  const risk = computeSanHealthRisk(game.san, game.health);
  const canAiAct = game.phase !== 'final_exam';
  const schoolBias = getSchoolRegionalBias(game.school);
  const engSpec = getEnglishStrategySpec(game.englishStrategy);
  const polSpec = getPoliticsStrategySpec(game.politicsStrategy);
  const polWeeks = getEffectivePoliticsWeeks(polSpec, totalWeeks);

  const registrationEvals = useMemo(() => {
    if (game.phase !== 'school_registration') return [];
    const pool = schools.length > 0 ? schools : [game.dreamSchool];
    return evaluateSchoolsForCandidate(game, pool).map((ev, origIdx) => ({
      ...ev,
      origIdx,
    }));
  }, [game, schools]);

  const activeRationale = pendingAiDecision
    ? {
        week: game.week,
        choiceTitle: pendingAiDecision.choiceTitle,
        reason: pendingAiDecision.reason,
        modelLabel: pendingAiDecision.modelLabel,
        source: pendingAiDecision.source,
        fallbackNote: pendingAiDecision.fallbackNote,
        isPending: true,
      }
    : game.lastAiDecision
      ? {
          ...game.lastAiDecision,
          isPending: false,
        }
      : null;

  const aiEngineBadge =
    aiConfig.provider === 'openai_compatible'
      ? `LLM · ${aiConfig.model || 'API'}`
      : `内置AI · ${AI_PERSONA_META[aiConfig.persona].label}`;

  const renderStatusStrip = () => (
    <div className="spire-panel rounded-xl px-3.5 py-2 border-[#d4aa5c]/30 space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="px-2 py-0.5 rounded bg-[#d4aa5c]/20 border border-[#d4aa5c]/45 text-[#d4aa5c] font-mono font-bold">
            {game.week > totalWeeks
              ? '初试成绩单'
              : `第 ${game.week} 周 / ${totalWeeks}${game.extraWeeks > 0 ? ` (+${game.extraWeeks})` : ''}`}
          </span>
          <span className="px-2 py-0.5 rounded bg-[#15110d] border border-[#d4aa5c]/25 text-[#f3ede2]/85">
            {game.chosenRoute ? `${game.chosenRoute.short_label}` : 'W3定流派'} · {engSpec.shortLabel} · {polSpec.shortLabel}
          </span>
          <button
            type="button"
            onClick={() => onOpenCodex('schools')}
            className={`px-2 py-0.5 rounded border text-[11px] flex items-center gap-1 transition-colors ${
              game.registeredSchoolLocked
                ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
                : 'bg-[#15110d] border-[#d4aa5c]/30 text-[#d4aa5c] hover:border-[#d4aa5c]'
            }`}
            title={`点击查看24所院校排名与预测线 · ${schoolBias.zoneLabel}（英一${schoolBias.eng1Bias >= 0 ? '+' : ''}${schoolBias.eng1Bias}/政治${schoolBias.politicsBias >= 0 ? '+' : ''}${schoolBias.politicsBias}）`}
          >
            <Building2 className="w-3 h-3" />
            <span>
              {game.registeredSchoolLocked ? '已报' : '梦想'}：{game.school.school_name.replace(/（.*?）/, '')}
            </span>
            <span className="opacity-75 text-[10px]">({schoolBias.zoneLabel})</span>
          </button>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[11px] ${
              risk.riskLabel === '高压预警'
                ? 'bg-red-950/70 border-red-500/50 text-red-200'
                : risk.riskLabel === '偏高'
                  ? 'bg-amber-950/65 border-amber-500/45 text-amber-200'
                  : 'bg-[#15110d] border-[#d4aa5c]/25 text-emerald-300'
            }`}
            title="心态(SAN)与健康值偏低时，负面与低收益事件刷出概率上升；触发负面事件后将获得情绪缓冲回复SAN"
          >
            <HeartPulse className="w-3 h-3" />
            <span>健康 {Math.round(game.health)}</span>
            <span className="opacity-60">·</span>
            <span>负面事件 {risk.riskPctLabel}</span>
          </span>
        </div>

        {/* 4-Subject Mastery Pills */}
        <div className="flex items-center gap-1.5 font-mono text-[11px] flex-wrap">
          {(['math1', 'cs408', 'eng1', 'politics'] as Subject[]).map((s) => (
            <span
              key={s}
              className="px-2 py-0.5 rounded bg-[#15110d] border border-[#d4aa5c]/20 text-[#f3ede2]/85"
              title={
                s === 'politics' && game.week < polWeeks.startWeek
                  ? `按「${polSpec.shortLabel}」策略，政治将于第 ${polWeeks.startWeek} 周起正式启动`
                  : undefined
              }
            >
              <span className={`${SUBJECT_META[s].color} font-semibold mr-1`}>
                {SUBJECT_META[s].label}
              </span>
              <span>
                {s === 'politics' && game.week < polWeeks.startWeek
                  ? `W${polWeeks.startWeek}启`
                  : `${Math.round(game.subjectMastery[s])}%`}
              </span>
            </span>
          ))}
        </div>
      </div>

      {/* AI Real Auto-Play Control Strip */}
      <div className="pt-1.5 border-t border-[#d4aa5c]/15 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-950/60 border border-sky-500/40 text-sky-200 text-[11px] font-semibold">
            <Bot className="w-3.5 h-3.5" />
            <span>{aiEngineBadge}</span>
          </span>

          {aiConfig.dataAccessMode === 'no_data_blind' && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-400/50 text-amber-200 text-[10px] font-semibold"
              title="已开启不看历史数据模式：AI 仅凭当前盘面与实时前瞻搜索决策"
            >
              <EyeOff className="w-3 h-3" />
              <span>无数据纯推演</span>
            </span>
          )}

          {canAiAct && (
            <>
              <button
                type="button"
                onClick={onStepWithAi}
                disabled={isAiThinking || isAiAutoPlay}
                className="px-2.5 py-1 rounded bg-[#1d1711] hover:bg-[#2b2218] disabled:opacity-50 border border-[#d4aa5c]/45 text-[#d4aa5c] text-[11px] font-semibold flex items-center gap-1 transition-colors"
                title="让 AI 评估当前局面并代选这一步，同时给出一句话解释"
              >
                {isAiThinking && !isAiAutoPlay ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
                <span>AI 代打一步</span>
              </button>

              <button
                type="button"
                onClick={onToggleAiAutoPlay}
                className={`px-2.5 py-1 rounded border text-[11px] font-bold flex items-center gap-1 transition-colors ${
                  isAiAutoPlay
                    ? 'bg-emerald-600/30 hover:bg-emerald-600/40 border-emerald-400 text-emerald-200'
                    : 'bg-[#d4aa5c] hover:bg-[#e3bc70] border-[#e3bc70] text-[#0d0a08]'
                }`}
              >
                {isAiAutoPlay ? (
                  <>
                    <Pause className="w-3 h-3" />
                    <span>暂停代打（我来接管）</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 fill-current" />
                    <span>AI 自动代打托管</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleAiSpeed}
                className="px-2 py-1 rounded bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/25 text-[#f3ede2]/80 text-[11px] flex items-center gap-1"
                title="切换 AI 代打步进速度"
              >
                <FastForward className="w-3 h-3 text-[#d4aa5c]" />
                <span>{aiSpeed === 'fast' ? '极速' : '慢赏'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onOpenAiConfig}
            className="px-2 py-1 rounded bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/25 text-[#f3ede2]/80 text-[11px] flex items-center gap-1"
            title="配置 6 种预设人设、不看历史数据开关或接入 DeepSeek / OpenAI / Ollama"
          >
            <SlidersHorizontal className="w-3 h-3 text-sky-300" />
            <span>AI 设置</span>
          </button>

          {onOpenTrainingLab && (
            <button
              type="button"
              onClick={onOpenTrainingLab}
              className="px-2 py-1 rounded bg-[#15110d] hover:bg-[#221b15] border border-amber-400/35 text-amber-200 text-[11px] flex items-center gap-1"
              title="打开无头快速训练实验室：批量跑 60–360 局、A/B 对照与防版本漂移检验"
            >
              <FlaskConical className="w-3 h-3 text-amber-300" />
              <span>快速训练</span>
            </button>
          )}
        </div>

        {/* Replay & Export shortcuts */}
        {game.weeksHistory.length > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onReplayCurrentRun}
              className="px-2.5 py-1 rounded bg-[#18130e] hover:bg-[#251d15] border border-[#d4aa5c]/35 text-[#d4aa5c] text-[11px] font-semibold flex items-center gap-1 transition-colors"
              title="将本局切入 40 周演播室逐周复盘回放"
            >
              <History className="w-3 h-3" />
              <span>回放复盘</span>
            </button>
            <button
              type="button"
              onClick={onExportCurrentRun}
              className="px-2 py-1 rounded bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/25 text-[#f3ede2]/80 text-[11px] flex items-center gap-1"
              title="导出本局 .run_log.json 存档"
            >
              <Download className="w-3 h-3 text-[#d4aa5c]" />
              <span>导出</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="absolute inset-0 z-20 pointer-events-none flex flex-col items-center justify-center px-3 sm:px-5 pt-[112px] pb-[20px] overflow-y-auto"
      aria-label="人类与AI代打决策界面"
    >
      <div className="pointer-events-auto w-full max-w-[960px] space-y-2.5 my-auto">
        {renderStatusStrip()}

        {/* Prominent 1-Sentence AI Decision Rationale Banner */}
        {(isAiThinking || activeRationale) && (
          <div
            role="status"
            aria-label="AI 决策理由"
            className={`rounded-xl px-4 py-2.5 border shadow-lg flex items-start gap-2.5 text-xs ${
              activeRationale?.isPending
                ? 'bg-sky-950/75 border-sky-400/70 text-sky-100'
                : 'bg-[#17130e]/95 border-[#d4aa5c]/55 text-[#f3ede2]'
            }`}
          >
            {isAiThinking && !pendingAiDecision ? (
              <Loader2 className="w-4 h-4 text-sky-300 animate-spin shrink-0 mt-0.5" />
            ) : (
              <Bot className="w-4 h-4 text-[#d4aa5c] shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              {isAiThinking && !pendingAiDecision ? (
                <div className="font-semibold text-sky-200">
                  AI 军师正在权衡当前分数线缺口、SAN/健康风险与各选项收益...
                </div>
              ) : (
                activeRationale && (
                  <>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-[#d4aa5c]">
                        {activeRationale.isPending
                          ? `W${activeRationale.week} AI 决定选择「${activeRationale.choiceTitle}」`
                          : `W${activeRationale.week} AI 已选「${activeRationale.choiceTitle}」`}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#0d0a08]/80 border border-[#d4aa5c]/30 text-[#d4aa5c]/90 font-mono">
                        {activeRationale.modelLabel}
                      </span>
                    </div>
                    <div className="text-xs sm:text-[13px] text-[#f3ede2] font-medium leading-snug">
                      💡 为什么这么选：{activeRationale.reason}
                    </div>
                    {activeRationale.fallbackNote && (
                      <div className="text-[10px] text-amber-300/85">
                        {activeRationale.fallbackNote}
                      </div>
                    )}
                  </>
                )
              )}
            </div>
          </div>
        )}

        {/* Last turn feedback banner (when human played and no AI rationale banner is covering it) */}
        {!activeRationale && !isAiThinking && game.lastFeedback && game.phase !== 'final_exam' && (
          <div className="rounded-lg bg-[#15110d]/90 border border-[#d4aa5c]/25 px-3.5 py-1.5 text-xs text-[#d4aa5c]/95 flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{game.lastFeedback}</span>
          </div>
        )}

        {/* Phase 1 & 4: Onboarding Event (W1-W2) or Period Random Event */}
        {(game.phase === 'onboarding_event' || game.phase === 'random_event') &&
          game.activeEvent && (
            <div className="spire-panel rounded-xl p-5 border-[#d4aa5c]/50 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#d4aa5c]/20 text-[#d4aa5c] border border-[#d4aa5c]/45">
                      {game.phase === 'onboarding_event'
                        ? '★ 固定开局 · 考研信息搜集'
                        : `? ${game.activeEvent.event_tier === 'milestone' ? '★ ' : ''}${game.activeEvent.period_label ?? '时期随机事件'}`}
                    </span>
                    {game.activeEvent.calendar_month && (
                      <span className="text-[11px] font-mono text-[#f3ede2]/65">
                        {game.activeEvent.calendar_month}
                      </span>
                    )}
                    {game.phase === 'random_event' &&
                      (classifyEventPolarity(game.activeEvent) === 'negative' ||
                        classifyEventPolarity(game.activeEvent) === 'low_yield') && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-950/75 text-amber-200 border border-amber-500/45 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          <span>
                            负面/低收益事件 · 结算后若心态偏低将回复 SAN +
                            {risk.reboundSanRecovery}
                          </span>
                        </span>
                      )}
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-[#f3ede2]">
                    {game.activeEvent.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#f3ede2]/80 leading-relaxed">
                    {game.activeEvent.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenCodex('events')}
                  className="shrink-0 px-2.5 py-1 rounded bg-[#18130e] hover:bg-[#241c15] border border-[#d4aa5c]/30 text-[11px] text-[#d4aa5c] flex items-center gap-1"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>事件图鉴</span>
                </button>
              </div>

              {/* 3-Choice Event Cards */}
              <div
                className="grid grid-cols-1 md:grid-cols-3 gap-3"
                aria-label="事件三选一选项"
              >
                {game.activeEvent.choices.map((ch, idx) => {
                  const aiHighlighted = pendingAiDecision?.choiceIndex === idx;
                  return (
                    <button
                      key={ch.choice_id}
                      type="button"
                      disabled={isAiThinking}
                      onClick={() => onPickEventChoice(ch)}
                      className={`group text-left rounded-xl p-4 flex flex-col justify-between gap-3 transition-all shadow-lg border ${
                        aiHighlighted
                          ? 'bg-[#2a2115] border-sky-400 ring-2 ring-sky-400/60 -translate-y-1'
                          : 'bg-[#16120e]/95 hover:bg-[#221b14] border-[#d4aa5c]/35 hover:border-[#d4aa5c] hover:-translate-y-0.5'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-mono text-[#d4aa5c]/80">
                          <span>选项 {idx + 1}</span>
                          {aiHighlighted ? (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-200 font-bold">
                              🤖 AI 选定
                            </span>
                          ) : (
                            <span className="opacity-0 group-hover:opacity-100 transition-opacity text-[#d4aa5c] font-bold">
                              点击选择 →
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-[#f3ede2] group-hover:text-[#f7d88b]">
                          {ch.label}
                        </div>
                        <div className="text-xs text-[#f3ede2]/75 leading-relaxed">
                          {ch.description}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-[#d4aa5c]/15 flex flex-wrap gap-1.5 text-[11px] font-mono">
                        {ch.san_delta ? (
                          <span
                            className={`px-1.5 py-0.5 rounded ${
                              ch.san_delta > 0
                                ? 'bg-emerald-950/75 text-emerald-300 border border-emerald-500/30'
                                : 'bg-red-950/75 text-red-300 border border-red-500/30'
                            }`}
                          >
                            SAN {ch.san_delta > 0 ? '+' : ''}
                            {ch.san_delta}
                          </span>
                        ) : null}
                        {ch.hours_delta ? (
                          <span className="px-1.5 py-0.5 rounded bg-stone-900 text-[#f3ede2]/85 border border-[#d4aa5c]/20">
                            工时 {ch.hours_delta > 0 ? '+' : ''}
                            {ch.hours_delta}h
                          </span>
                        ) : null}
                        {ch.fatigue_delta ? (
                          <span
                            className={`px-1.5 py-0.5 rounded ${
                              ch.fatigue_delta < 0
                                ? 'bg-emerald-950/65 text-emerald-300'
                                : 'bg-amber-950/65 text-amber-200'
                            }`}
                          >
                            疲劳 {ch.fatigue_delta > 0 ? '+' : ''}
                            {ch.fatigue_delta}
                          </span>
                        ) : null}
                        {ch.target_subject ? (
                          <span className="px-1.5 py-0.5 rounded bg-sky-950/60 text-sky-200 border border-sky-500/30">
                            {SUBJECT_META[ch.target_subject].label}提升
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        {/* Phase 2: Fixed W3 Route Selection (学长学姐路线定轨) */}
        {game.phase === 'route_selection' && (
          <div className="spire-panel rounded-xl p-5 border-[#d4aa5c]/55 shadow-2xl space-y-4 max-h-[68vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-semibold bg-[#d4aa5c]/20 text-[#d4aa5c] border border-[#d4aa5c]/45">
                  <Compass className="w-3.5 h-3.5" />
                  <span>★ 第 3 周固定事件 · 根据学长学姐路线选定你的考研流派</span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-[#f3ede2]">
                  流派定轨：决定你的 11408 备考打法
                </h2>
                <p className="text-xs text-[#f3ede2]/75">
                  不同流派将永久影响你全年各科的深度学习效率、熟练度增速以及心态/健康损耗。可亲自点选，或点击上方让 AI 代选并给出理由。
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenCodex('resources')}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-[#1d1711] hover:bg-[#2a2118] border border-[#d4aa5c]/45 text-xs text-[#d4aa5c] font-semibold"
              >
                📚 查看教材/视频课评级
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {routes.map((rt, idx) => {
                const aiHighlighted = pendingAiDecision?.choiceIndex === idx;
                return (
                  <button
                    key={rt.route_id}
                    type="button"
                    disabled={isAiThinking}
                    onClick={() => onPickRoute(rt)}
                    className={`group text-left rounded-xl p-3.5 flex flex-col justify-between gap-2.5 transition-all shadow-lg border ${
                      aiHighlighted
                        ? 'bg-[#2a2115] border-sky-400 ring-2 ring-sky-400/60 -translate-y-1'
                        : 'bg-[#16120e]/95 hover:bg-[#231c15] border-[#d4aa5c]/35 hover:border-[#d4aa5c] hover:-translate-y-0.5'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-bold text-[#d4aa5c] group-hover:text-[#f7d88b]">
                          {rt.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#251d15] border border-[#d4aa5c]/35 text-[#f3ede2]/85">
                          {aiHighlighted ? '🤖 AI 选定' : rt.short_label}
                        </span>
                      </div>
                      <p className="text-xs text-[#f3ede2]/85 leading-snug">{rt.tagline}</p>
                      <p className="text-[11px] italic text-[#f3ede2]/65 line-clamp-2">
                        “{rt.senior_quote}”
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#d4aa5c]/15">
                      <div className="text-[11px] font-mono text-emerald-300">
                        {rt.gameplay_modifiers.summary}
                      </div>
                      <div className="text-[11px] text-[#d4aa5c] font-semibold group-hover:underline">
                        选择此流派开局 →
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Phase 2b: Fixed W29 Official October School Registration (10月研招网正式报名定校) */}
        {game.phase === 'school_registration' && (
          <div className="spire-panel rounded-xl p-5 border-[#d4aa5c]/60 shadow-2xl space-y-3.5 max-h-[68vh] flex flex-col">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-semibold bg-emerald-950/75 text-emerald-200 border border-emerald-500/45">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>★ 第 29 周固定节点 · 10月研招网正式报名定校</span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-[#f3ede2]">
                  最终定校：坚持梦想校，还是按实力与旱/水区压分改报？
                </h2>
                <p className="text-xs text-[#f3ede2]/75">
                  前期目标「{game.dreamSchool.school_name}」仅作梦想激励。下方已按你十月真实掌握度 + 各省英语/政治压分尺度实时测算各校预测线与上岸胜率，点选一所完成正式报名！
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-[11px]">
                {(
                  [
                    ['all', '全部24校'],
                    ['viable', '胜率≥45%稳妥'],
                    ['lenient', '非大旱区(中/水)'],
                  ] as const
                ).map(([fid, flabel]) => (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => setRegFilter(fid)}
                    className={`px-2.5 py-1 rounded border transition-colors ${
                      regFilter === fid
                        ? 'bg-[#d4aa5c]/25 border-[#d4aa5c] text-[#d4aa5c] font-bold'
                        : 'bg-[#15110d] border-[#d4aa5c]/25 text-[#f3ede2]/75'
                    }`}
                  >
                    {flabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pr-1">
              {registrationEvals
                .filter((ev) => {
                  if (regFilter === 'viable') return ev.winRate >= 0.45;
                  if (regFilter === 'lenient') {
                    return getSchoolRegionalBias(ev.school).zone !== 'drought';
                  }
                  return true;
                })
                .map((ev) => {
                  const isDream = ev.school.school_id === game.dreamSchool.school_id;
                  const aiHighlighted = pendingAiDecision?.choiceIndex === ev.origIdx;
                  const bias = getSchoolRegionalBias(ev.school);
                  return (
                    <button
                      key={ev.school.school_id}
                      type="button"
                      disabled={isAiThinking}
                      onClick={() => onSelectOfficialSchool(ev.school)}
                      className={`group text-left rounded-xl p-3 flex flex-col justify-between gap-2 transition-all border ${
                        aiHighlighted
                          ? 'bg-[#2a2115] border-sky-400 ring-2 ring-sky-400/60'
                          : isDream
                            ? 'bg-[#1f1810] hover:bg-[#2a2015] border-[#d4aa5c]/75'
                            : 'bg-[#15110d]/95 hover:bg-[#221b14] border-[#d4aa5c]/30 hover:border-[#d4aa5c]'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[#f3ede2] group-hover:text-[#f7d88b] truncate">
                            #{ev.school.cs_rank ?? '-'} {ev.school.school_name}
                          </span>
                          {aiHighlighted ? (
                            <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-200 font-bold">
                              🤖 AI定校
                            </span>
                          ) : isDream ? (
                            <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-[#d4aa5c]/25 text-[#d4aa5c] font-bold">
                              原梦想校
                            </span>
                          ) : (
                            <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-[#241c14] text-[#f3ede2]/75">
                              {ev.school.tier}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between text-[11px] font-mono">
                          <span
                            className={
                              bias.zone === 'drought'
                                ? 'text-red-300'
                                : bias.zone === 'lenient'
                                  ? 'text-emerald-300'
                                  : 'text-[#f3ede2]/70'
                            }
                          >
                            {ev.zoneLabel} (英{ev.eng1Bias >= 0 ? '+' : ''}
                            {ev.eng1Bias}/政{ev.politicsBias >= 0 ? '+' : ''}
                            {ev.politicsBias})
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[#d4aa5c]/15 flex items-center justify-between text-[11px] font-mono">
                        <div>
                          <span className="text-[#f3ede2]/60">预测线 </span>
                          <span className="font-bold text-[#d4aa5c]">{ev.predictedCutoff}</span>
                          <span className="text-[#f3ede2]/55 ml-1.5">
                            (你估 {ev.projectedP50.toFixed(0)})
                          </span>
                        </div>
                        <span
                          className={`font-bold ${
                            ev.winRate >= 0.65
                              ? 'text-emerald-300'
                              : ev.winRate >= 0.42
                                ? 'text-[#d4aa5c]'
                                : 'text-red-300'
                          }`}
                        >
                          {(ev.winRate * 100).toFixed(0)}% · {ev.recommendationTag}
                        </span>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {/* Phase 3: Regular Weekly 3-Choice Spire Study Cards */}
        {game.phase === 'weekly_decision' && (
          <div className="spire-panel rounded-xl p-5 border-[#d4aa5c]/45 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="text-[11px] font-mono text-[#d4aa5c] uppercase tracking-wider">
                  本周策略三选一 · 点击卡牌执行，或开启上方 AI 代打
                </div>
                <h2 className="text-lg font-bold text-[#f3ede2] mt-0.5">
                  决定第 {game.week} 周的复习重心
                </h2>
              </div>
              <div className="text-xs text-[#f3ede2]/70">
                下一次阶段模考：
                <span className="font-mono text-[#d4aa5c] ml-1">
                  {[8, 16, 22, 28, 34, 38].find((w) => w > game.week)
                    ? `W${[8, 16, 22, 28, 34, 38].find((w) => w > game.week)}`
                    : 'W41 正式初试'}
                </span>
              </div>
            </div>

            <div
              className="grid grid-cols-1 md:grid-cols-3 gap-3.5"
              aria-label="每周三选一卡牌"
            >
              {game.activeStudyCards.map((card, idx) => {
                const aiHighlighted = pendingAiDecision?.choiceIndex === idx;
                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={isAiThinking}
                    onClick={() => onPickStudyCard(card)}
                    className={`group text-left rounded-xl p-4 flex flex-col justify-between gap-3.5 transition-all shadow-xl border ${
                      aiHighlighted
                        ? 'bg-gradient-to-b from-[#2b2216] to-[#19140e] border-sky-400 ring-2 ring-sky-400/70 -translate-y-1'
                        : 'bg-gradient-to-b from-[#1c1610] to-[#130f0b] hover:from-[#261e16] hover:to-[#1a140f] border-[#d4aa5c]/40 hover:border-[#f0c774] hover:-translate-y-1'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#d4aa5c]/20 text-[#d4aa5c] border border-[#d4aa5c]/40">
                          {aiHighlighted ? '🤖 AI 已选' : card.shortTag}
                        </span>
                        <span className="text-[11px] font-mono text-[#f3ede2]/60">
                          {card.effects.hours}h
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#f3ede2] group-hover:text-[#f7d88b]">
                        {card.title}
                      </h3>
                      <p className="text-xs font-medium text-[#f3ede2]/90 leading-snug">
                        {card.headline}
                      </p>
                      <p className="text-[11px] text-[#f3ede2]/65 leading-relaxed">
                        {card.summary}
                      </p>
                    </div>

                    <div className="pt-2.5 border-t border-[#d4aa5c]/20 flex flex-wrap gap-1.5">
                      {card.effectBadges.map((b, i) => (
                        <span
                          key={i}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold ${
                            b.tone === 'pos'
                              ? 'bg-emerald-950/75 text-emerald-300 border border-emerald-500/35'
                              : b.tone === 'neg'
                                ? 'bg-red-950/75 text-red-300 border border-red-500/35'
                                : 'bg-stone-900 text-[#f3ede2]/80 border border-[#d4aa5c]/20'
                          }`}
                        >
                          {b.text}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Phase 5 & 6: Auto-Simulated Mock Exam or Final 11408 Exam (No Manual Solving) */}
        {(game.phase === 'mock_exam' || game.phase === 'final_exam') &&
          game.activeExam && (
            <div className="spire-panel rounded-xl p-5 border-[#d4aa5c]/60 shadow-2xl space-y-4 max-w-[780px] mx-auto">
              <div className="flex items-start justify-between gap-3 flex-wrap border-b border-[#d4aa5c]/20 pb-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#d4aa5c]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {game.activeExam.isFinal
                        ? '11408 最终初试 · 全自动阅卷出分（本局已自动存入复盘库）'
                        : '阶段模考周 · 全自动阅卷（无需手操试卷）'}
                    </span>
                  </div>
                  <h2 className="text-xl font-black text-[#f3ede2] mt-1">
                    {game.activeExam.title}
                  </h2>
                </div>

                <div className="text-right font-mono">
                  <div className="text-[11px] text-[#f3ede2]/65">总分 / 目标校均线</div>
                  <div className="text-2xl font-black text-[#d4aa5c]">
                    {game.activeExam.totalScore.toFixed(1)}
                    <span className="text-sm font-normal text-[#f3ede2]/60">
                      {' '}
                      / {game.activeExam.targetCutoff.toFixed(0)}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4-Subject Score Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(['math1', 'cs408', 'eng1', 'politics'] as Subject[]).map((s) => {
                  const score = game.activeExam!.subjectScores[s];
                  const cutoff = game.activeExam!.singleCutoffs[s];
                  const maxScore = s === 'math1' || s === 'cs408' ? 150 : 100;
                  const passed = score >= cutoff;
                  return (
                    <div
                      key={s}
                      className="rounded-lg bg-[#15110d] border border-[#d4aa5c]/25 p-3 text-center space-y-1"
                    >
                      <div className={`text-xs font-bold ${SUBJECT_META[s].color}`}>
                        {SUBJECT_META[s].label}
                      </div>
                      <div className="text-lg font-black font-mono text-[#f3ede2]">
                        {score.toFixed(1)}
                        <span className="text-[11px] font-normal text-[#f3ede2]/50">
                          /{maxScore}
                        </span>
                      </div>
                      <div
                        className={`text-[10px] font-mono ${
                          game.activeExam!.isFinal
                            ? passed
                              ? 'text-emerald-300'
                              : 'text-red-300'
                            : 'text-[#f3ede2]/60'
                        }`}
                      >
                        单科线 {cutoff}
                        {game.activeExam!.isFinal ? (passed ? ' ✓' : ' ✗') : ''}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Verdict / Diagnosis */}
              <div
                className={`rounded-lg p-3.5 border text-xs leading-relaxed flex items-start gap-2.5 ${
                  game.activeExam.isFinal
                    ? game.activeExam.admitted
                      ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-100'
                      : 'bg-red-950/50 border-red-500/50 text-red-100'
                    : 'bg-[#16120e] border-[#d4aa5c]/30 text-[#f3ede2]/85'
                }`}
              >
                {game.activeExam.isFinal ? (
                  <Award className="w-5 h-5 shrink-0 text-[#d4aa5c] mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#d4aa5c] mt-0.5" />
                )}
                <div>
                  {game.activeExam.isFinal && (
                    <div className="font-bold text-sm mb-0.5">
                      {game.activeExam.admitted
                        ? `🎉 恭喜拟录取 · ${game.school.school_name}！`
                        : `未能过线 · ${game.school.school_name}`}
                    </div>
                  )}
                  <div>{game.activeExam.diagnosis}</div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 flex-wrap">
                {game.activeExam.isFinal ? (
                  <>
                    <button
                      type="button"
                      onClick={onReplayCurrentRun}
                      className="px-4 py-2 rounded-lg bg-[#d4aa5c] hover:bg-[#e3bc70] text-[#0d0a08] text-xs font-bold flex items-center gap-1.5 shadow-lg"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>回放复盘本局（40周演播）</span>
                    </button>
                    <button
                      type="button"
                      onClick={onViewBattleReport}
                      className="px-3.5 py-2 rounded-lg bg-[#1d1711] hover:bg-[#2a2118] border border-[#d4aa5c]/45 text-[#d4aa5c] text-xs font-semibold"
                    >
                      查看完整战报
                    </button>
                    <button
                      type="button"
                      onClick={onExportCurrentRun}
                      className="px-3 py-2 rounded-lg bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/35 text-[#f3ede2] text-xs font-semibold flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5 text-[#d4aa5c]" />
                      <span>导出 JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={onRestartNewGame}
                      className="px-3.5 py-2 rounded-lg bg-[#221510] hover:bg-[#311c14] border border-[#d4aa5c]/40 text-[#f3ede2] text-xs font-semibold flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>返回开始界面</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onAcknowledgeMockExam}
                    className="px-5 py-2 rounded-lg bg-[#d4aa5c] hover:bg-[#e3bc70] text-[#0d0a08] text-xs font-bold transition-colors"
                  >
                    收卷复盘 · 进入第 {game.week + 1} 周 →
                  </button>
                )}
              </div>
            </div>
          )}
      </div>
    </div>
  );
};

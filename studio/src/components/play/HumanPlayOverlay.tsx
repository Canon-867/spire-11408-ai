import React from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Compass,
  HeartPulse,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  classifyEventPolarity,
  computeSanHealthRisk,
  type HumanGameState,
  type HumanStudyCard,
} from '../../lib/humanGameEngine';
import type {
  EventChoiceDef,
  KaoyanRouteDef,
  Subject,
} from '../../types/schema';

export interface HumanPlayOverlayProps {
  game: HumanGameState;
  routes: KaoyanRouteDef[];
  onPickEventChoice: (choice: EventChoiceDef) => void;
  onPickRoute: (route: KaoyanRouteDef) => void;
  onPickStudyCard: (card: HumanStudyCard) => void;
  onAcknowledgeMockExam: () => void;
  onOpenCodex: (tab: 'events' | 'routes' | 'resources') => void;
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
  onPickEventChoice,
  onPickRoute,
  onPickStudyCard,
  onAcknowledgeMockExam,
  onOpenCodex,
  onRestartNewGame,
  onViewBattleReport,
}) => {
  const risk = computeSanHealthRisk(game.san, game.health);

  const renderStatusStrip = () => (
    <div className="spire-panel rounded-xl px-3.5 py-2 border-[#d4aa5c]/30 flex items-center justify-between gap-2.5 flex-wrap text-xs">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="px-2 py-0.5 rounded bg-[#d4aa5c]/20 border border-[#d4aa5c]/45 text-[#d4aa5c] font-mono font-bold">
          {game.week > 40 ? '初试成绩单' : `第 ${game.week} 周 / 40`}
        </span>
        <span className="px-2 py-0.5 rounded bg-[#15110d] border border-[#d4aa5c]/25 text-[#f3ede2]/85">
          {game.chosenRoute ? `流派：${game.chosenRoute.name}` : '流派：待第3周定轨'}
        </span>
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
          <span>负面事件概率 {risk.riskPctLabel}</span>
        </span>
      </div>

      {/* 4-Subject Mastery Pills */}
      <div className="flex items-center gap-2 font-mono text-[11px]">
        {(['math1', 'cs408', 'eng1', 'politics'] as Subject[]).map((s) => (
          <span
            key={s}
            className="px-2 py-0.5 rounded bg-[#15110d] border border-[#d4aa5c]/20 text-[#f3ede2]/85"
          >
            <span className={`${SUBJECT_META[s].color} font-semibold mr-1`}>
              {SUBJECT_META[s].label}
            </span>
            <span>{Math.round(game.subjectMastery[s])}%</span>
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <div
      className="absolute inset-0 z-20 pointer-events-none flex flex-col items-center justify-center px-3 sm:px-5 pt-[112px] pb-[24px] overflow-y-auto"
      aria-label="人类玩家决策界面"
    >
      <div className="pointer-events-auto w-full max-w-[960px] space-y-3 my-auto">
        {renderStatusStrip()}

        {/* Last turn feedback banner */}
        {game.lastFeedback && game.phase !== 'final_exam' && (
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
                {game.activeEvent.choices.map((ch, idx) => (
                  <button
                    key={ch.choice_id}
                    type="button"
                    onClick={() => onPickEventChoice(ch)}
                    className="group text-left rounded-xl bg-[#16120e]/95 hover:bg-[#221b14] border border-[#d4aa5c]/35 hover:border-[#d4aa5c] p-4 flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 shadow-lg"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono text-[#d4aa5c]/80">
                        <span>选项 {idx + 1}</span>
                        <span className="opacity-0 group-hover:opacity-100 transition-opacity text-[#d4aa5c] font-bold">
                          点击选择 →
                        </span>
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
                ))}
              </div>
            </div>
          )}

        {/* Phase 2: Fixed W3 Route Selection (学长学姐路线定轨) */}
        {game.phase === 'route_selection' && (
          <div className="spire-panel rounded-xl p-5 border-[#d4aa5c]/55 shadow-2xl space-y-4 max-h-[72vh] overflow-y-auto">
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
                  不同流派将永久影响你全年各科的深度学习效率、熟练度增速以及心态/健康损耗。可以先点右侧查看视频课与教材评级再做决定。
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
              {routes.map((rt) => (
                <button
                  key={rt.route_id}
                  type="button"
                  onClick={() => onPickRoute(rt)}
                  className="group text-left rounded-xl bg-[#16120e]/95 hover:bg-[#231c15] border border-[#d4aa5c]/35 hover:border-[#d4aa5c] p-3.5 flex flex-col justify-between gap-2.5 transition-all hover:-translate-y-0.5 shadow-lg"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-bold text-[#d4aa5c] group-hover:text-[#f7d88b]">
                        {rt.name}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#251d15] border border-[#d4aa5c]/35 text-[#f3ede2]/85">
                        {rt.short_label}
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
              ))}
            </div>
          </div>
        )}

        {/* Phase 3: Regular Weekly 3-Choice Spire Study Cards */}
        {game.phase === 'weekly_decision' && (
          <div className="spire-panel rounded-xl p-5 border-[#d4aa5c]/45 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="text-[11px] font-mono text-[#d4aa5c] uppercase tracking-wider">
                  本周策略三选一 · 点击卡牌直接执行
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
              aria-label="人类玩家每周三选一卡牌"
            >
              {game.activeStudyCards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onPickStudyCard(card)}
                  className="group text-left rounded-xl bg-gradient-to-b from-[#1c1610] to-[#130f0b] hover:from-[#261e16] hover:to-[#1a140f] border border-[#d4aa5c]/40 hover:border-[#f0c774] p-4 flex flex-col justify-between gap-3.5 transition-all hover:-translate-y-1 shadow-xl"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#d4aa5c]/20 text-[#d4aa5c] border border-[#d4aa5c]/40">
                        {card.shortTag}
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
              ))}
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
                        ? '11408 最终初试 · 全自动阅卷出分'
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
              <div className="flex items-center justify-end gap-2.5 flex-wrap">
                {game.activeExam.isFinal ? (
                  <>
                    <button
                      type="button"
                      onClick={onViewBattleReport}
                      className="px-4 py-2 rounded-lg bg-[#1d1711] hover:bg-[#2a2118] border border-[#d4aa5c]/45 text-[#d4aa5c] text-xs font-semibold"
                    >
                      查看完整战报
                    </button>
                    <button
                      type="button"
                      onClick={onRestartNewGame}
                      className="px-4 py-2 rounded-lg bg-[#d4aa5c] hover:bg-[#e3bc70] text-[#0d0a08] text-xs font-bold flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>返回开始界面 / 再战一年</span>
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

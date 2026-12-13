import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, FileCheck2, Flag, Sparkles } from 'lucide-react';
import { buildWeekDecisionDeck, type DecisionCardEffect } from '../../lib/decisionCards';

const PRELOAD_ART_URLS = [
  '/assets/art/card_art_math1.webp',
  '/assets/art/card_art_cs408.webp',
  '/assets/art/card_art_eng1.webp',
  '/assets/art/card_art_politics.webp',
  '/assets/art/event_art_midnight_desk.webp',
] as const;
import {
  ACT_LABELS,
  formatRouteDisplay,
  formatWinRatePct,
  inferSubjectFromTarget,
  SUBJECT_LABELS,
  SUBJECT_MAX_SCORES,
  SUBJECT_ORDER,
} from '../../lib/formatters';
import type {
  CompactRunLog,
  KnowledgeNode,
  RandomEventDef,
  Subject,
  WeekRunRecord,
} from '../../types/schema';

export interface WeekDecisionModalProps {
  run: CompactRunLog;
  currentStep: number; // 1..40 or 41 (Final)
  events?: RandomEventDef[];
  cards?: KnowledgeNode[];
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onInspectMock: (week: number) => void;
  onInspectFinal: () => void;
}

const SUBJECT_BAR_COLORS: Record<Subject | 'general', string> = {
  math1: 'bg-[#d4aa5c]',
  cs408: 'bg-sky-500/85',
  eng1: 'bg-emerald-500/85',
  politics: 'bg-red-500/80',
  general: 'bg-stone-500/75',
};

function computeSubjectAllocation(week: WeekRunRecord): Array<{
  key: Subject | 'general';
  label: string;
  hours: number;
  pct: number;
}> {
  const buckets: Record<Subject | 'general', number> = {
    math1: 0,
    cs408: 0,
    eng1: 0,
    politics: 0,
    general: 0,
  };

  for (const act of week.actions) {
    if (act.hours <= 0) continue;
    if (act.action_type === 'rest_recover') {
      buckets.general += act.hours;
      continue;
    }
    const subj = act.subject ?? inferSubjectFromTarget(act.target_id);
    if (subj) {
      buckets[subj] += act.hours;
    } else {
      buckets.general += act.hours;
    }
  }

  const total = Object.values(buckets).reduce((s, x) => s + x, 0);
  const denom = total > 0 ? total : Math.max(1, week.hours_allocated);

  const items: Array<{ key: Subject | 'general'; label: string; hours: number; pct: number }> = [];
  for (const subj of SUBJECT_ORDER) {
    if (buckets[subj] > 0) {
      items.push({
        key: subj,
        label: SUBJECT_LABELS[subj],
        hours: +buckets[subj].toFixed(1),
        pct: Math.round((buckets[subj] / denom) * 100),
      });
    }
  }
  if (buckets.general > 0 || items.length === 0) {
    items.push({
      key: 'general',
      label: '综合复盘 / 调整',
      hours: +(buckets.general || week.hours_allocated).toFixed(1),
      pct: Math.round(((buckets.general || week.hours_allocated) / denom) * 100),
    });
  }
  return items;
}

export const WeekDecisionModal: React.FC<WeekDecisionModalProps> = ({
  run,
  currentStep,
  events = [],
  cards = [],
  collapsed,
  onToggleCollapsed,
  onInspectMock,
  onInspectFinal,
}) => {
  const totalWeeks = run.weeks.length;
  const isFinal = currentStep > totalWeeks;
  const weekRec = run.weeks[Math.min(totalWeeks - 1, Math.max(0, currentStep - 1))];
  const prevWeekRec =
    currentStep > 1 && !isFinal
      ? run.weeks[Math.min(totalWeeks - 1, Math.max(0, currentStep - 2))]
      : null;

  const [failedArtUrls, setFailedArtUrls] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (typeof Image === 'undefined') return;
    const preloaded = PRELOAD_ART_URLS.map((url) => {
      const img = new Image();
      img.src = url;
      return img;
    });
    return () => {
      void preloaded;
    };
  }, []);

  if (collapsed) {
    return (
      <div className="pointer-events-none absolute top-[116px] left-1/2 -translate-x-1/2 z-20 flex justify-center">
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="pointer-events-auto spire-gold-badge rounded-full px-4 py-1.5 text-xs font-semibold text-[#d4aa5c] hover:text-[#f3ede2] flex items-center gap-1.5 shadow-lg"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>
            {isFinal ? '展开 Final 初试结算卡' : `展开 W${weekRec.week} 本周抉择卡`}
          </span>
        </button>
      </div>
    );
  }

  if (isFinal) {
    const fe = run.final_exam;
    return (
      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4 pt-[112px] pb-[68px]">
        <div
          role="region"
          aria-label="Final 11408 初试终局结算卡"
          className="pointer-events-auto spire-panel rounded-xl w-[min(94vw,740px)] max-h-full overflow-y-auto thin-scroll text-[#f3ede2] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
        >
          <div className="mb-2.5 rounded-lg overflow-hidden border border-[#d4aa5c]/30 h-20 relative">
            <img
              src="/assets/art/event_art_midnight_desk.webp"
              alt="11408 终局木屋考桌"
              className="w-full h-full object-cover opacity-90"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0d0a08] via-transparent to-transparent" />
          </div>
          <div className="flex items-start justify-between gap-3 border-b border-[#d4aa5c]/30 pb-2.5">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#d4aa5c]">
                FINAL BOSS · 11408 初试结算
              </div>
              <h2 className="mt-0.5 text-sm sm:text-base font-bold text-[#f3ede2] exam-serif">
                {run.target_school_name}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded border text-xs font-bold ${
                  fe.admitted
                    ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                    : 'bg-red-950/80 border-red-500/50 text-red-300'
                }`}
              >
                {fe.admitted ? '拟录取过线 ✓' : '遗憾未过线 ✗'}
              </span>
              <button
                type="button"
                onClick={onToggleCollapsed}
                title="收起弹窗查看桌面"
                className="p-1 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/25 text-[#f3ede2]/75"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Total Score vs Cutoff */}
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/30 p-2.5">
              <div className="text-[10px] text-[#f3ede2]/65">初试实得总分</div>
              <div className="mt-0.5 text-xl font-bold font-mono text-[#d4aa5c] tabular-nums">
                {fe.total_score.toFixed(1)}
                <span className="text-[11px] font-normal text-[#f3ede2]/50"> / 500</span>
              </div>
            </div>
            <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/20 p-2.5">
              <div className="text-[10px] text-[#f3ede2]/65">当年复试线</div>
              <div className="mt-0.5 text-xl font-bold font-mono text-[#f3ede2] tabular-nums">
                {fe.target_total_cutoff.toFixed(1)}
              </div>
            </div>
            <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/20 p-2.5">
              <div className="text-[10px] text-[#f3ede2]/65">考前胜率 / 投入</div>
              <div className="mt-0.5 text-sm font-bold font-mono text-emerald-300 tabular-nums">
                {formatWinRatePct(run.summary.pre_exam_win_rate)}
              </div>
              <div className="text-[10px] font-mono text-[#f3ede2]/60">
                {Math.round(run.summary.total_hours_spent)}h · SAN {Math.round(run.summary.final_san)}
              </div>
            </div>
          </div>

          {/* 4-Subject Scores */}
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SUBJECT_ORDER.map((subj) => {
              const sc = fe.subject_scores[subj];
              const cut = fe.single_cutoffs[subj];
              const ok = sc >= cut;
              return (
                <div
                  key={subj}
                  className="rounded border border-[#d4aa5c]/20 bg-[#f3ede2] text-[#181715] px-2.5 py-2 exam-serif"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold">{SUBJECT_LABELS[subj]}</span>
                    <span
                      className={`font-mono font-bold ${ok ? 'text-emerald-800' : 'text-[#991b1b]'}`}
                    >
                      {ok ? '✓' : '✗'}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-base font-bold tabular-nums">
                    {sc.toFixed(1)}
                    <span className="text-[10px] font-normal text-[#4c463d]">
                      /{SUBJECT_MAX_SCORES[subj]}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#4c463d] font-mono">单科线 {cut}</div>
                </div>
              );
            })}
          </div>

          {run.summary.highlights.length > 0 && (
            <div className="mt-3 rounded-lg bg-[#0d0a08]/75 border border-[#d4aa5c]/20 px-3 py-2 space-y-1 text-xs">
              {run.summary.highlights.map((hl, i) => (
                <div key={i} className="text-[#f3ede2]/90 leading-snug">
                  • {hl}
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={onInspectFinal}
              className="px-3.5 py-1.5 rounded-md bg-[#d4aa5c] hover:bg-[#e0b86b] text-[#0d0a08] text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>进入考桌查看初试真卷与答卷轨迹 →</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const routeInfo = formatRouteDisplay(weekRec.active_math1_route);
  const allocation = computeSubjectAllocation(weekRec);
  const eventObj = weekRec.event ?? weekRec.events?.[0] ?? null;
  const deck = buildWeekDecisionDeck({
    run,
    weekRec,
    prevWeekRec,
    eventsCatalog: events,
    cardsCatalog: cards,
  });

  const displayTitle =
    eventObj && !deck.promptTitle.includes(eventObj.title)
      ? `${deck.promptTitle} · ${eventObj.title}`
      : deck.promptTitle;

  const effectStyle = (tone: DecisionCardEffect['tone'], chosen: boolean): { row: string; val: string } => {
    if (chosen) {
      if (tone === 'positive') {
        return {
          row: 'bg-emerald-900/12 border-emerald-800/30 text-emerald-950',
          val: 'text-emerald-800',
        };
      }
      if (tone === 'negative') {
        return {
          row: 'bg-red-900/12 border-red-800/30 text-red-950',
          val: 'text-[#991b1b]',
        };
      }
      return {
        row: 'bg-[#181715]/8 border-[#3a3630]/25 text-[#2d2924]',
        val: 'text-[#181410]',
      };
    }
    if (tone === 'positive') {
      return {
        row: 'bg-emerald-950/55 border-emerald-700/35 text-emerald-200/95',
        val: 'text-emerald-300',
      };
    }
    if (tone === 'negative') {
      return {
        row: 'bg-red-950/55 border-red-700/35 text-red-200/95',
        val: 'text-red-300',
      };
    }
    return {
      row: 'bg-[#0d0a08]/75 border-[#d4aa5c]/18 text-[#f3ede2]/80',
      val: 'text-[#f3ede2]',
    };
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-3 sm:px-5 pt-[112px] pb-[68px]">
      <div
        role="region"
        aria-label={`第 ${weekRec.week} 周策略抉择卡`}
        className="pointer-events-auto w-[min(95vw,920px)] max-h-full overflow-y-auto thin-scroll rounded-xl border border-[#d4aa5c]/45 bg-[#100c09]/92 text-[#f3ede2] p-3.5 sm:p-4 shadow-[0_24px_60px_rgba(0,0,0,0.85)] backdrop-blur-[2px]"
      >
        {/* Compact Header */}
        <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-[#d4aa5c]/25">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-mono font-bold text-[#d4aa5c]">
                WEEK {String(weekRec.week).padStart(2, '0')} / 40
              </span>
              <span className="text-[#f3ede2]/45">·</span>
              <span className="text-[#f3ede2]/80">{ACT_LABELS[weekRec.act]}</span>
              <span className="px-2 py-0.5 rounded bg-[#d4aa5c]/15 text-[#d4aa5c] border border-[#d4aa5c]/35 font-semibold">
                {deck.phaseBadge}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#1a140f] text-[#f3ede2]/85 border border-[#d4aa5c]/25">
                {routeInfo.shortLabel}
              </span>
              {weekRec.route_switch && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2a1d0d] text-[#f6d37e] border border-[#e0b86b]/50 font-semibold font-mono">
                  <Flag className="w-3 h-3" />
                  <span>
                    衔接效率 ×{weekRec.route_switch.efficiency_multiplier.toFixed(2)}
                  </span>
                </span>
              )}
            </div>

            <h2 className="mt-1 text-base sm:text-lg font-bold text-[#f3ede2] leading-snug">
              {displayTitle}
            </h2>
            <p
              title={deck.aiMonologue}
              className="mt-0.5 text-xs text-[#e6d5b8]/85 line-clamp-1"
            >
              AI 推演：「{deck.aiMonologue}」
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-block px-2.5 py-1 rounded bg-[#0d0a08]/85 border border-[#d4aa5c]/25 font-mono text-xs tabular-nums text-[#f3ede2]/90">
              {weekRec.hours_allocated.toFixed(1)}h · 均R {(weekRec.mean_r_unlocked * 100).toFixed(0)}%
            </span>
            <button
              type="button"
              onClick={onToggleCollapsed}
              title="收起弹窗查看桌面"
              aria-label="收起弹窗查看桌面"
              className="px-2.5 py-1 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/35 text-xs font-medium text-[#f3ede2]/85 flex items-center gap-1 transition-colors"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">收起</span>
            </button>
          </div>
        </div>

        {/* Slay-the-Spire Centered 3-Choice Card Spread */}
        <div
          aria-label="策略三选一卡牌"
          className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3.5 items-stretch"
        >
          {deck.cards.map((card, idx) => (
            <article
              key={`slot-${idx}`}
              aria-label={`${card.tag}：${card.headline}`}
              data-chosen={card.chosen ? 'true' : 'false'}
              className={
                card.chosen
                  ? 'relative flex flex-col rounded-xl overflow-hidden border-2 border-[#e0b86b] bg-[#f4ebd8] text-[#1a1612] md:-translate-y-1.5 shadow-[0_14px_34px_rgba(224,184,107,0.34)] ring-1 ring-[#f6d37e]/65 transition-all'
                  : 'relative flex flex-col rounded-xl overflow-hidden border border-[#d4aa5c]/22 bg-[#16110d]/92 text-[#f3ede2]/85 opacity-80 hover:opacity-95 transition-all'
              }
            >
              {/* Card Woodcut Art Header */}
              <div
                className={`h-20 relative overflow-hidden border-b bg-gradient-to-br from-[#2a1f15] via-[#1a130d] to-[#0d0a08] ${
                  card.chosen ? 'border-[#3a3630]/35' : 'border-[#d4aa5c]/15'
                }`}
              >
                {!failedArtUrls.has(card.artUrl) && (
                  <img
                    src={card.artUrl}
                    alt=""
                    onError={() =>
                      setFailedArtUrls((prev) => {
                        const next = new Set(prev);
                        next.add(card.artUrl);
                        return next;
                      })
                    }
                    className={
                      card.chosen
                        ? 'w-full h-full object-cover'
                        : 'w-full h-full object-cover opacity-55 saturate-75'
                    }
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#0d0a08]/85 text-[#d4aa5c]/90 border border-[#d4aa5c]/30 font-mono text-[11px] font-semibold">
                  方案 {idx + 1}
                </span>
                <span
                  className={
                    card.chosen
                      ? 'absolute top-2 right-2 px-2 py-0.5 rounded bg-[#181715] text-[#f6d37e] border border-[#e0b86b] text-xs font-extrabold tracking-wide shadow'
                      : 'absolute top-2 right-2 px-2 py-0.5 rounded bg-[#0d0a08]/85 text-[#f3ede2]/65 border border-[#f3ede2]/15 text-xs font-semibold'
                  }
                >
                  {card.tag}
                </span>
              </div>

              {/* Punchy Summary Headline + Concrete Effects */}
              <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                <div>
                  <h3
                    className={
                      card.chosen
                        ? 'text-base font-extrabold leading-snug text-[#181410]'
                        : 'text-[15px] font-bold leading-snug text-[#f3ede2]/95'
                    }
                  >
                    {card.headline}
                  </h3>
                  <p
                    className={
                      card.chosen
                        ? 'mt-1 text-xs leading-snug text-[#4a4135] line-clamp-2'
                        : 'mt-1 text-xs leading-snug text-[#f3ede2]/65 line-clamp-2'
                    }
                  >
                    {card.subSummary}
                  </p>
                </div>

                <div
                  className={`pt-2 border-t space-y-1.5 ${
                    card.chosen ? 'border-dashed border-[#3a3630]/30' : 'border-[#d4aa5c]/15'
                  }`}
                >
                  {card.effects.map((eff, eIdx) => {
                    const cls = effectStyle(eff.tone, card.chosen);
                    return (
                      <div
                        key={`${eff.label}-${eIdx}`}
                        className={`flex items-center justify-between gap-2 rounded border px-2 py-1 text-xs ${cls.row}`}
                      >
                        <span className="truncate font-medium">{eff.label}</span>
                        <span className={`font-mono font-bold shrink-0 tabular-nums ${cls.val}`}>
                          {eff.value}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Single-Line Footer Strip */}
        <div className="mt-3 pt-2.5 border-t border-[#d4aa5c]/20 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            {allocation.slice(0, 4).map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1.5 text-[#f3ede2]/85">
                <span className={`w-2 h-2 rounded-xs ${SUBJECT_BAR_COLORS[item.key]}`} />
                <span>{item.label}</span>
                <span className="font-mono text-[#d4aa5c] tabular-nums">{item.hours}h</span>
              </span>
            ))}
            <span className="text-[#f3ede2]/55 font-mono tabular-nums">
              · 已解锁 {weekRec.unlocked_count}/78 卡
            </span>
          </div>

          {weekRec.mock_exam && (
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1 text-[#d4aa5c] font-mono font-semibold tabular-nums">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  模考 {weekRec.mock_exam.awarded_score.toFixed(0)}/{weekRec.mock_exam.max_score.toFixed(0)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => onInspectMock(weekRec.week)}
                className="px-3 py-1.5 rounded bg-[#d4aa5c] hover:bg-[#e0b86b] text-[#0d0a08] text-xs font-bold flex items-center gap-1.5 transition-colors shadow"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>查看 W{weekRec.week} 模考真卷与答题卡 →</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { Eye, EyeOff, FileCheck2, Flag, Sparkles } from 'lucide-react';
import {
  ACT_LABELS,
  formatActionTypeLabel,
  formatRouteDisplay,
  formatWinRatePct,
  inferSubjectFromTarget,
  SUBJECT_LABELS,
  SUBJECT_MAX_SCORES,
  SUBJECT_ORDER,
} from '../../lib/formatters';
import type { CompactRunLog, Subject, WeekRunRecord } from '../../types/schema';

export interface WeekDecisionModalProps {
  run: CompactRunLog;
  currentStep: number; // 1..40 or 41 (Final)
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
  collapsed,
  onToggleCollapsed,
  onInspectMock,
  onInspectFinal,
}) => {
  const totalWeeks = run.weeks.length;
  const isFinal = currentStep > totalWeeks;
  const weekRec = run.weeks[Math.min(totalWeeks - 1, Math.max(0, currentStep - 1))];

  if (collapsed) {
    return (
      <div className="pointer-events-none absolute right-3 top-[88px] z-20 flex justify-end">
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="pointer-events-auto spire-gold-badge rounded-full px-3.5 py-1 text-xs font-semibold text-[#d4aa5c] hover:text-[#f3ede2] flex items-center gap-1.5"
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
      <div className="pointer-events-none absolute inset-0 z-20 flex items-start justify-end pr-3 pt-[88px] pb-[88px]">
        <div
          role="region"
          aria-label="Final 11408 初试终局结算卡"
          className="pointer-events-auto spire-panel rounded-xl w-[min(94vw,420px)] max-h-full overflow-y-auto thin-scroll text-[#f3ede2] p-3.5"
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

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-start justify-end pr-3 pt-[88px] pb-[88px]">
      <div
        role="region"
        aria-label={`第 ${weekRec.week} 周策略抉择卡`}
        className="pointer-events-auto spire-panel rounded-xl w-[min(92vw,356px)] max-h-full overflow-y-auto thin-scroll text-[#f3ede2] p-3.5"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#d4aa5c]/30 pb-2.5">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono text-[#d4aa5c]">
              <span>WEEK {String(weekRec.week).padStart(2, '0')} / 40</span>
              <span>·</span>
              <span>{ACT_LABELS[weekRec.act]}</span>
            </div>
            <h2 className="mt-0.5 text-sm sm:text-base font-bold text-[#f3ede2] flex flex-wrap items-center gap-2">
              <span>第 {weekRec.week} 周 · 备考抉择与执行</span>
              <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#d4aa5c]/15 text-[#d4aa5c] border border-[#d4aa5c]/35">
                {routeInfo.shortLabel}
              </span>
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="px-2 py-1 rounded bg-[#0d0a08]/80 border border-[#d4aa5c]/25 font-mono text-[11px] tabular-nums">
              {weekRec.hours_allocated.toFixed(1)}h · R {(weekRec.mean_r_unlocked * 100).toFixed(0)}%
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

        {/* Route Switch Banner */}
        {weekRec.route_switch && (
          <div className="mt-3 rounded-lg border border-[#d4aa5c]/65 bg-[#23190d]/95 px-3 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2 font-bold text-[#d4aa5c]">
              <span className="flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5" />
                数学一换轨：{formatRouteDisplay(weekRec.route_switch.from_route).shortLabel} →{' '}
                {formatRouteDisplay(weekRec.route_switch.to_route).shortLabel}
              </span>
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#0d0a08]/60 border border-[#d4aa5c]/30">
                衔接效率 ×{weekRec.route_switch.efficiency_multiplier.toFixed(2)}
              </span>
            </div>
            <p className="mt-1 text-[#f3ede2]/90 leading-snug">{weekRec.route_switch.reason}</p>
          </div>
        )}

        {/* ? Random Event Choice & Effects */}
        {eventObj && (
          <div className="mt-3 rounded-lg border border-[#d4aa5c]/50 bg-[#f3ede2] text-[#181715] overflow-hidden exam-serif">
            <div className="h-16 bg-[#0d0a08] overflow-hidden border-b border-[#3a3630]/35">
              <img
                src="/assets/art/event_art_midnight_desk.webp"
                alt="木屋书桌事件插画"
                className="w-full h-full object-cover opacity-90"
              />
            </div>
            <div className="px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2 border-b border-[#3a3630]/25 pb-1">
              <span className="text-xs font-bold flex items-center gap-1.5 text-[#181715]">
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#181715] text-[#d4aa5c] font-mono text-[10px] font-bold">
                  ?
                </span>
                <span>{eventObj.title}</span>
              </span>
              {eventObj.choice_label && (
                <span className="px-1.5 py-0.5 rounded-xs bg-[#181715] text-[#f3ede2] font-sans text-[10px] font-semibold">
                  选择：{eventObj.choice_label}
                </span>
              )}
            </div>
            {(eventObj.description || eventObj.narrative) && (
              <p className="mt-1.5 text-xs leading-relaxed text-[#2d2924]">
                {eventObj.description ?? eventObj.narrative}
              </p>
            )}
            {eventObj.choice_description && (
              <p className="mt-1 text-[11px] leading-snug text-[#4c463d] italic">
                → {eventObj.choice_description}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
              {typeof eventObj.san_delta === 'number' && eventObj.san_delta !== 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-xs border ${
                    eventObj.san_delta > 0
                      ? 'bg-emerald-900/15 border-emerald-800/35 text-emerald-900'
                      : 'bg-red-900/15 border-red-800/35 text-[#991b1b]'
                  }`}
                >
                  SAN {eventObj.san_delta > 0 ? `+${eventObj.san_delta}` : eventObj.san_delta}
                </span>
              )}
              {typeof eventObj.hours_delta === 'number' && eventObj.hours_delta !== 0 && (
                <span className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/35 text-[#2d2924]">
                  工时 {eventObj.hours_delta > 0 ? `+${eventObj.hours_delta}h` : `${eventObj.hours_delta}h`}
                </span>
              )}
              {typeof eventObj.fatigue_delta === 'number' && eventObj.fatigue_delta !== 0 && (
                <span className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/35 text-[#2d2924]">
                  疲劳 {eventObj.fatigue_delta > 0 ? `+${eventObj.fatigue_delta}` : eventObj.fatigue_delta}
                </span>
              )}
              {typeof eventObj.review_boost === 'number' && eventObj.review_boost !== 0 && (
                <span className="px-1.5 py-0.5 rounded-xs border border-emerald-800/35 text-emerald-900">
                  复习巩固 +{eventObj.review_boost.toFixed(1)}h
                </span>
              )}
              {typeof eventObj.depth_boost === 'number' && eventObj.depth_boost !== 0 && (
                <span className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/35 text-[#2d2924]">
                  深度 D {eventObj.depth_boost > 0 ? `+${(eventObj.depth_boost * 100).toFixed(1)}%` : `${(eventObj.depth_boost * 100).toFixed(1)}%`}
                </span>
              )}
              {typeof eventObj.prof_boost === 'number' && eventObj.prof_boost !== 0 && (
                <span className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/35 text-[#2d2924]">
                  熟练 P {eventObj.prof_boost > 0 ? `+${(eventObj.prof_boost * 100).toFixed(1)}%` : `${(eventObj.prof_boost * 100).toFixed(1)}%`}
                </span>
              )}
              {typeof eventObj.r_delta === 'number' && eventObj.r_delta !== 0 && (
                <span className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/35 text-[#2d2924]">
                  记忆 R {eventObj.r_delta > 0 ? `+${eventObj.r_delta}` : eventObj.r_delta}
                </span>
              )}
              {eventObj.effect_summary && (
                <span className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/35 text-[#2d2924] font-sans">
                  {eventObj.effect_summary}
                </span>
              )}
              {eventObj.effects &&
                Object.entries(eventObj.effects).map(([k, v]) => (
                  <span
                    key={k}
                    className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/35 text-[#2d2924]"
                  >
                    {k}: {String(v)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Subject Time Allocation Bar & Weekly Actions */}
        <div className="mt-3 rounded-lg bg-[#0d0a08]/75 border border-[#d4aa5c]/20 p-3">
          <div className="flex items-center justify-between text-[11px] mb-1.5">
            <span className="font-semibold text-[#d4aa5c]">本周科目工时分配与策略行动</span>
            <span className="text-[#f3ede2]/65 font-mono tabular-nums">
              已解锁 {weekRec.unlocked_count}/78 节点
            </span>
          </div>

          {/* Stacked proportional allocation bar */}
          <div className="h-2 w-full rounded-xs bg-[#261f18] overflow-hidden flex">
            {allocation.map((item) => (
              <div
                key={item.key}
                className={`h-full ${SUBJECT_BAR_COLORS[item.key]}`}
                style={{ width: `${Math.max(4, item.pct)}%` }}
                title={`${item.label}: ${item.hours}h (${item.pct}%)`}
              />
            ))}
          </div>

          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
            {allocation.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1 text-[#f3ede2]/85">
                <span className={`w-2 h-2 rounded-xs ${SUBJECT_BAR_COLORS[item.key]}`} />
                <span>{item.label}</span>
                <span className="font-mono text-[#d4aa5c] tabular-nums">{item.hours}h</span>
              </span>
            ))}
          </div>

          {/* Action list */}
          <div className="mt-2.5 space-y-1.5 max-h-36 overflow-y-auto thin-scroll pr-1">
            {weekRec.actions.map((act, idx) => (
              <div
                key={`${act.action_type}-${act.target_id ?? idx}-${idx}`}
                className="flex items-start justify-between gap-2 rounded bg-[#15110d]/90 border border-[#d4aa5c]/15 px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="inline-block mr-1.5 px-1.5 py-0.2 rounded-xs bg-[#d4aa5c]/15 text-[#d4aa5c] font-semibold text-[10px]">
                    {formatActionTypeLabel(act.action_type)}
                  </span>
                  <span className="text-[#f3ede2]/90 leading-snug">{act.note}</span>
                </div>
                {act.hours > 0 && (
                  <span className="shrink-0 font-mono text-[11px] text-[#d4aa5c] tabular-nums">
                    {act.hours.toFixed(1)}h
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Mini-Mock Result & Quick Inspect Button */}
        {weekRec.mock_exam && (
          <div className="mt-3 rounded-lg border border-[#d4aa5c]/55 bg-[#f3ede2] text-[#181715] p-3 exam-serif">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-[#991b1b] flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>本周阶段 Mini-Mock 成绩单</span>
                </div>
                <div className="text-sm font-bold">{weekRec.mock_exam.title}</div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-base font-bold text-[#991b1b]">
                  {weekRec.mock_exam.awarded_score.toFixed(0)}{' '}
                  <span className="text-xs font-normal text-[#4c463d]">
                    / {weekRec.mock_exam.max_score.toFixed(0)}
                  </span>
                </div>
                <div className="text-[10px] text-[#4c463d]">
                  预期 {weekRec.mock_exam.expected_score.toFixed(0)} · SAN{' '}
                  {weekRec.mock_exam.san_before.toFixed(0)}→{weekRec.mock_exam.san_after.toFixed(0)}
                </div>
              </div>
            </div>

            {weekRec.mock_exam.calibration && (
              <div className="mt-1.5 text-xs font-sans text-[#2d2924] border-t border-dashed border-[#4c463d]/35 pt-1.5">
                贝叶斯校准：{weekRec.mock_exam.calibration.summary}
              </div>
            )}

            {(weekRec.mock_exam.pass_summary ?? weekRec.mock_exam.math1_pass_summary) && (
              <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10px] text-[#17284a]">
                {(() => {
                  const ps = (weekRec.mock_exam.pass_summary ??
                    weekRec.mock_exam.math1_pass_summary)!;
                  return (
                    <>
                      <span className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/30">
                        策略 {ps.strategy_id}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/30">
                        跳过 {ps.deferred_count} 题
                      </span>
                      <span className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/30">
                        回马枪 +{ps.comeback_recovered}分
                      </span>
                      <span className="px-1.5 py-0.5 rounded-xs border border-[#3a3630]/30">
                        复查捡回 +{ps.review_recovered}分
                      </span>
                    </>
                  );
                })()}
              </div>
            )}

            <div className="mt-2.5 flex justify-end font-sans">
              <button
                type="button"
                onClick={() => onInspectMock(weekRec.week)}
                className="px-3 py-1.5 rounded bg-[#181715] hover:bg-[#2a251f] text-[#d4aa5c] text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>查看 W{weekRec.week} 模考真卷与答题卡 →</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

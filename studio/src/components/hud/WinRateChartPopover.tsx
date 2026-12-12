import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import {
  formatWinRatePct,
  SUBJECT_LABELS,
  SUBJECT_MAX_SCORES,
  SUBJECT_ORDER,
} from '../../lib/formatters';
import type { CompactRunLog, SchoolCutoff, Subject } from '../../types/schema';

export interface WinRateChartPopoverProps {
  run: CompactRunLog;
  currentStep: number; // 1..40, or 41 for Final Exam
  schoolCutoff: SchoolCutoff;
  onSelectWeek?: (week: number) => void;
  onClose: () => void;
}

export const WinRateChartPopover: React.FC<WinRateChartPopoverProps> = ({
  run,
  currentStep,
  schoolCutoff,
  onSelectWeek,
  onClose,
}) => {
  const weeks = run.weeks;
  const activeWeekIdx = Math.min(weeks.length - 1, Math.max(0, currentStep - 1));
  const activeWeek = weeks[activeWeekIdx];
  const isFinal = currentStep > weeks.length;

  const targetTotalMean = schoolCutoff.cutoff_model.total_mean;
  const singleCutoffs = schoolCutoff.cutoff_model.single_cutoffs;

  // Chart geometry constants
  const W = 380;
  const H = 152;
  const padL = 34;
  const padR = 12;
  const padT = 14;
  const padB = 22;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const xForWeek = (weekNum: number) => {
    const denom = Math.max(1, weeks.length - 1);
    return padL + ((weekNum - 1) / denom) * innerW;
  };

  // Win-rate curve data
  const winPoints = useMemo(() => {
    return weeks.map((w) => ({
      week: w.week,
      x: xForWeek(w.week),
      y: padT + (1 - w.monte_carlo.win_rate) * innerH,
      winRate: w.monte_carlo.win_rate,
      mock: w.mock_exam,
      routeSwitch: w.route_switch,
    }));
  }, [weeks]);

  const activePointsWin = winPoints.slice(0, activeWeekIdx + 1);
  const fullWinPolyline = winPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const activeWinPolyline = activePointsWin
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');
  const activeWinArea =
    activePointsWin.length > 0
      ? `${activePointsWin[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} ${activeWinPolyline} ${activePointsWin[activePointsWin.length - 1].x.toFixed(1)},${(padT + innerH).toFixed(1)}`
      : '';

  // Score fan band bounds (P10 / P50 / P90)
  const { minScore, maxScore, scorePoints } = useMemo(() => {
    let lo = Math.min(180, targetTotalMean - 40);
    let hi = Math.max(430, targetTotalMean + 40);
    for (const w of weeks) {
      if (w.monte_carlo.p10 < lo) lo = w.monte_carlo.p10;
      if (w.monte_carlo.p90 > hi) hi = w.monte_carlo.p90;
    }
    const minS = Math.floor(lo / 20) * 20;
    const maxS = Math.ceil(hi / 20) * 20;
    const span = Math.max(60, maxS - minS);

    const yScore = (s: number) => padT + (1 - (s - minS) / span) * innerH;
    const pts = weeks.map((w) => ({
      week: w.week,
      x: xForWeek(w.week),
      y10: yScore(w.monte_carlo.p10),
      y50: yScore(w.monte_carlo.p50),
      y90: yScore(w.monte_carlo.p90),
      p10: w.monte_carlo.p10,
      p50: w.monte_carlo.p50,
      p90: w.monte_carlo.p90,
      mock: w.mock_exam,
    }));
    return { minScore: minS, maxScore: maxS, scorePoints: pts };
  }, [weeks, targetTotalMean]);

  const yForScore = (s: number) => {
    const span = Math.max(60, maxScore - minScore);
    return padT + (1 - (s - minScore) / span) * innerH;
  };

  const activeScorePts = scorePoints.slice(0, activeWeekIdx + 1);
  const fanPolygon =
    activeScorePts.length > 0
      ? [
          ...activeScorePts.map((p) => `${p.x.toFixed(1)},${p.y90.toFixed(1)}`),
          ...[...activeScorePts].reverse().map((p) => `${p.x.toFixed(1)},${p.y10.toFixed(1)}`),
        ].join(' ')
      : '';
  const fullP50Line = scorePoints.map((p) => `${p.x.toFixed(1)},${p.y50.toFixed(1)}`).join(' ');
  const activeP50Line = activeScorePts.map((p) => `${p.x.toFixed(1)},${p.y50.toFixed(1)}`).join(' ');
  const cutoffY = yForScore(targetTotalMean);

  const cursorX = xForWeek(activeWeek.week);
  const act2X = xForWeek(17);
  const act3X = xForWeek(31);

  return (
    <div
      role="dialog"
      aria-label="40周 985 胜率与分数线曲线"
      className="spire-panel rounded-xl p-4 w-[min(92vw,820px)] text-[#f3ede2]"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[#d4aa5c]/25 pb-2.5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-[#d4aa5c]">
              AI 预测胜率曲线 · {schoolCutoff.school_name}
            </span>
            <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold bg-[#d4aa5c]/15 text-[#d4aa5c] border border-[#d4aa5c]/35">
              {schoolCutoff.tier} · 复试均线 {targetTotalMean.toFixed(0)} ±{' '}
              {schoolCutoff.cutoff_model.total_std.toFixed(1)}
            </span>
          </div>
          <div className="mt-1 text-xs text-[#f3ede2]/70 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              当前定位：
              <strong className="text-[#f3ede2] font-mono">
                {isFinal ? 'Final 初试终局' : `第 ${activeWeek.week} 周`}
              </strong>
            </span>
            <span>
              985 胜率：
              <strong
                className={
                  activeWeek.monte_carlo.win_rate >= 0.65
                    ? 'text-emerald-300 font-mono'
                    : activeWeek.monte_carlo.win_rate >= 0.35
                      ? 'text-[#d4aa5c] font-mono'
                      : 'text-red-300 font-mono'
                }
              >
                {formatWinRatePct(activeWeek.monte_carlo.win_rate)}
              </strong>
            </span>
            <span>
              P10 / P50 / P90：
              <strong className="text-[#f3ede2] font-mono tabular-nums">
                {activeWeek.monte_carlo.p10.toFixed(0)} / {activeWeek.monte_carlo.p50.toFixed(0)}{' '}
                / {activeWeek.monte_carlo.p90.toFixed(0)}
              </strong>
            </span>
            {activeWeek.mock_exam?.calibration && (
              <span className="text-[#d4aa5c]">
                ◆ 本周模考贝叶斯校准：{activeWeek.mock_exam.calibration.summary}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭胜率曲线"
          className="rounded-md p-1.5 bg-[#1c1611] hover:bg-[#2a2119] border border-[#d4aa5c]/30 text-[#f3ede2]/80"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Dual Pure SVG Charts */}
      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Left Chart: 40-Week Win Rate Curve */}
        <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/20 p-2.5">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-semibold text-[#d4aa5c]">40 周 985 录取胜率演化（5000x MC）</span>
            <span className="text-[#f3ede2]/60">◆ 6 次模考校准跳变点</span>
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto select-none overflow-visible"
            role="img"
            aria-label="40周胜率折线图"
          >
            <defs>
              <linearGradient id="winAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Act background bands */}
            <rect
              x={padL}
              y={padT}
              width={act2X - padL}
              height={innerH}
              fill="rgba(212,170,92,0.03)"
            />
            <rect
              x={act2X}
              y={padT}
              width={act3X - act2X}
              height={innerH}
              fill="rgba(212,170,92,0.06)"
            />
            <rect
              x={act3X}
              y={padT}
              width={padL + innerW - act3X}
              height={innerH}
              fill="rgba(212,170,92,0.09)"
            />

            {/* Gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
              const y = padT + (1 - tick) * innerH;
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    x2={padL + innerW}
                    y1={y}
                    y2={y}
                    stroke="rgba(243,237,226,0.10)"
                    strokeDasharray={tick === 0.5 ? '3 3' : undefined}
                  />
                  <text
                    x={padL - 5}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="9"
                    fill="rgba(243,237,226,0.55)"
                    className="font-mono"
                  >
                    {Math.round(tick * 100)}%
                  </text>
                </g>
              );
            })}

            {/* Ghost full curve */}
            <polyline
              fill="none"
              stroke="rgba(212,170,92,0.22)"
              strokeWidth="1.2"
              strokeDasharray="3 3"
              points={fullWinPolyline}
            />

            {/* Active filled area & line */}
            {activeWinArea && <polygon points={activeWinArea} fill="url(#winAreaGrad)" />}
            <polyline
              fill="none"
              stroke="#34d399"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={activeWinPolyline}
            />

            {/* Vertical week cursor */}
            <line
              x1={cursorX}
              x2={cursorX}
              y1={padT}
              y2={padT + innerH}
              stroke="#d4aa5c"
              strokeWidth="1.2"
              strokeDasharray="3 2"
            />

            {/* Mini-Mock diamond markers */}
            {winPoints
              .filter((p) => p.mock !== null)
              .map((p) => {
                const reached = p.week <= activeWeek.week;
                const neg = (p.mock?.calibration?.residual ?? 0) < -3;
                const fill = !reached ? '#44403c' : neg ? '#dc2626' : '#d4aa5c';
                return (
                  <g
                    key={p.week}
                    className={onSelectWeek ? 'cursor-pointer' : undefined}
                    onClick={() => onSelectWeek?.(p.week)}
                  >
                    <polygon
                      points={`${p.x},${p.y - 4.5} ${p.x + 4.5},${p.y} ${p.x},${p.y + 4.5} ${p.x - 4.5},${p.y}`}
                      fill={fill}
                      stroke="#0d0a08"
                      strokeWidth="1"
                    />
                    <title>
                      W{p.week} 模考：{p.mock?.awarded_score}/{p.mock?.max_score} · 胜率{' '}
                      {formatWinRatePct(p.winRate)}
                    </title>
                  </g>
                );
              })}

            {/* Current cursor dot */}
            {activePointsWin.length > 0 && (
              <circle
                cx={activePointsWin[activePointsWin.length - 1].x}
                cy={activePointsWin[activePointsWin.length - 1].y}
                r="4"
                fill="#34d399"
                stroke="#0d0a08"
                strokeWidth="1.5"
              />
            )}

            {/* X-axis week ticks */}
            {[1, 8, 16, 22, 28, 34, 40].map((wk) => (
              <text
                key={wk}
                x={xForWeek(wk)}
                y={H - 5}
                textAnchor="middle"
                fontSize="9"
                fill={wk === activeWeek.week ? '#d4aa5c' : 'rgba(243,237,226,0.52)'}
                className="font-mono"
              >
                W{wk}
              </text>
            ))}
          </svg>
        </div>

        {/* Right Chart: P10 / P50 / P90 Fan Band vs School Cutoff */}
        <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/20 p-2.5">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-semibold text-[#d4aa5c]">P10 / P50 / P90 总分预测扇形区间</span>
            <span className="text-red-300/90 font-mono">
              --- 校线 {targetTotalMean.toFixed(0)} 分
            </span>
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto select-none overflow-visible"
            role="img"
            aria-label="总分P10-P50-P90扇形预测图"
          >
            {/* Score gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const scoreVal = minScore + t * (maxScore - minScore);
              const y = padT + (1 - t) * innerH;
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={padL + innerW}
                    y1={y}
                    y2={y}
                    stroke="rgba(243,237,226,0.10)"
                  />
                  <text
                    x={padL - 5}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="9"
                    fill="rgba(243,237,226,0.55)"
                    className="font-mono"
                  >
                    {Math.round(scoreVal)}
                  </text>
                </g>
              );
            })}

            {/* Target school total_mean dashed line */}
            <line
              x1={padL}
              x2={padL + innerW}
              y1={cutoffY}
              y2={cutoffY}
              stroke="#dc2626"
              strokeWidth="1.4"
              strokeDasharray="5 3"
            />

            {/* P10-P90 shaded fan band */}
            {fanPolygon && (
              <polygon
                points={fanPolygon}
                fill="rgba(212, 170, 92, 0.18)"
                stroke="rgba(212, 170, 92, 0.35)"
                strokeWidth="0.7"
              />
            )}

            {/* Ghost full P50 */}
            <polyline
              fill="none"
              stroke="rgba(243,237,226,0.18)"
              strokeWidth="1.2"
              strokeDasharray="3 3"
              points={fullP50Line}
            />

            {/* Active P50 line */}
            <polyline
              fill="none"
              stroke="#d4aa5c"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={activeP50Line}
            />

            {/* Vertical week cursor */}
            <line
              x1={cursorX}
              x2={cursorX}
              y1={padT}
              y2={padT + innerH}
              stroke="#d4aa5c"
              strokeWidth="1.2"
              strokeDasharray="3 2"
            />

            {/* Mock markers on P50 */}
            {scorePoints
              .filter((p) => p.mock !== null)
              .map((p) => (
                <circle
                  key={p.week}
                  cx={p.x}
                  cy={p.y50}
                  r="3"
                  fill={p.week <= activeWeek.week ? '#d4aa5c' : '#44403c'}
                  stroke="#0d0a08"
                  strokeWidth="1"
                />
              ))}

            {/* Current P50 marker */}
            {activeScorePts.length > 0 && (
              <circle
                cx={activeScorePts[activeScorePts.length - 1].x}
                cy={activeScorePts[activeScorePts.length - 1].y50}
                r="4"
                fill="#f3ede2"
                stroke="#d4aa5c"
                strokeWidth="1.8"
              />
            )}

            {/* X-axis week ticks */}
            {[1, 8, 16, 22, 28, 34, 40].map((wk) => (
              <text
                key={wk}
                x={xForWeek(wk)}
                y={H - 5}
                textAnchor="middle"
                fontSize="9"
                fill={wk === activeWeek.week ? '#d4aa5c' : 'rgba(243,237,226,0.52)'}
                className="font-mono"
              >
                W{wk}
              </text>
            ))}
          </svg>
        </div>
      </div>

      {/* 4-Subject Predicted Score vs Single-Cutoff Progress Bars */}
      <div className="mt-3 rounded-lg bg-[#0d0a08]/75 border border-[#d4aa5c]/20 p-3">
        <div className="flex items-center justify-between text-[11px] mb-2">
          <span className="font-semibold text-[#d4aa5c]">
            {isFinal ? '四科初试实得分 vs 院校单科线' : '四科蒙特卡洛预测均分 vs 单科线达线率'}
          </span>
          <span className="text-[#f3ede2]/60">竖线为 {schoolCutoff.tier} 单科最低复试线</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {SUBJECT_ORDER.map((subj: Subject) => {
            const maxS = SUBJECT_MAX_SCORES[subj];
            const score = isFinal
              ? run.final_exam.subject_scores[subj]
              : activeWeek.monte_carlo.subject_means[subj];
            const cutoff =
              (isFinal ? run.final_exam.single_cutoffs[subj] : singleCutoffs[subj]) ??
              singleCutoffs[subj];
            const passRate = activeWeek.monte_carlo.single_pass_rates[subj] ?? 0;
            const scorePct = Math.min(100, Math.max(0, (score / maxS) * 100));
            const cutoffPct = Math.min(100, Math.max(0, (cutoff / maxS) * 100));
            const safe = score >= cutoff && (isFinal || passRate >= 0.75);
            const warn = score >= cutoff * 0.92;

            return (
              <div
                key={subj}
                className="rounded border border-[#d4aa5c]/20 bg-[#15110d]/90 px-2.5 py-2"
              >
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-[#f3ede2]">{SUBJECT_LABELS[subj]}</span>
                  <span className="font-mono tabular-nums text-[11px]">
                    <strong
                      className={
                        safe
                          ? 'text-emerald-300'
                          : warn
                            ? 'text-[#d4aa5c]'
                            : 'text-red-300'
                      }
                    >
                      {score.toFixed(1)}
                    </strong>
                    <span className="text-[#f3ede2]/50"> / {maxS}</span>
                  </span>
                </div>

                {/* Progress bar with single-cutoff tick */}
                <div className="relative mt-1.5 h-2 w-full rounded-xs bg-[#261f18] overflow-visible">
                  <div
                    className={`h-full rounded-xs transition-all duration-300 ${
                      safe ? 'bg-emerald-500' : warn ? 'bg-[#d4aa5c]' : 'bg-red-600'
                    }`}
                    style={{ width: `${scorePct}%` }}
                  />
                  <div
                    className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-[#f3ede2]/85"
                    style={{ left: `${cutoffPct}%` }}
                    title={`单科线 ${cutoff} 分`}
                  />
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-[#f3ede2]/65">
                  <span>单科线 {cutoff}</span>
                  <span>
                    {isFinal
                      ? score >= cutoff
                        ? '已过线 ✓'
                        : '未过线 ✗'
                      : `过线率 ${formatWinRatePct(passRate)}`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

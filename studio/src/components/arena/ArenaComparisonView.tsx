import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Award, ExternalLink, Flame, Swords, TrendingUp } from 'lucide-react';
import type { StudioSlotContext } from '../../App';
import { formatWinRatePct, shortSchoolName } from '../../lib/formatters';
import { loadRunLogFromManifestEntry } from '../../lib/logLoader';
import type { CompactRunLog, RunManifestEntry } from '../../types/schema';

export interface ArenaComparisonViewProps {
  ctx: StudioSlotContext;
}

const PROFILE_COLORS: Record<string, string> = {
  steady_red: '#34d399',
  red_to_hybrid: '#d4aa5c',
  blue_zhangyu: '#60a5fa',
  gambler_tilt_switch: '#f87171',
};

function getRunColor(profileId: string, idx: number): string {
  const palette = ['#34d399', '#d4aa5c', '#60a5fa', '#f87171', '#fbbf24'];
  return PROFILE_COLORS[profileId] ?? palette[idx % palette.length];
}

interface ArenaBatchGroup {
  key: string;
  label: string;
  entries: RunManifestEntry[];
}

export const ArenaComparisonView: React.FC<ArenaComparisonViewProps> = ({ ctx }) => {
  const batches = useMemo<ArenaBatchGroup[]>(() => {
    const map = new Map<string, RunManifestEntry[]>();
    for (const entry of ctx.manifestRuns) {
      const diff = entry.exam_year_difficulty ?? 'normal';
      const key = `${entry.target_school_id}__s${entry.seed}__${diff}`;
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([key, entries]) => {
      const first = entries[0];
      const diffLabel =
        first.exam_year_difficulty === 'hard'
          ? '偶数年难题'
          : first.exam_year_difficulty === 'easy'
            ? '偏易年份'
            : '常年难度';
      return {
        key,
        label: `${shortSchoolName(first.target_school_name)} · Seed #${first.seed} · ${diffLabel} (${entries.length}流派)`,
        entries,
      };
    });
  }, [ctx.manifestRuns]);

  const defaultBatchKey = useMemo(() => {
    const activeDiff = ctx.run.exam_year_difficulty ?? 'normal';
    const match = batches.find(
      (b) => b.key === `${ctx.run.target_school_id}__s${ctx.run.seed}__${activeDiff}`
    );
    return match?.key ?? batches[0]?.key ?? '';
  }, [batches, ctx.run]);

  const [selectedBatchKey, setSelectedBatchKey] = useState<string>(defaultBatchKey);
  const [loadedRuns, setLoadedRuns] = useState<CompactRunLog[]>([ctx.run]);
  const [loading, setLoading] = useState<boolean>(false);
  const [hoveredWeek, setHoveredWeek] = useState<number>(40);

  useEffect(() => {
    if (!selectedBatchKey && defaultBatchKey) {
      setSelectedBatchKey(defaultBatchKey);
    }
  }, [selectedBatchKey, defaultBatchKey]);

  const activeBatch = useMemo(
    () => batches.find((b) => b.key === selectedBatchKey) ?? batches[0] ?? null,
    [batches, selectedBatchKey]
  );

  useEffect(() => {
    if (!activeBatch || activeBatch.entries.length === 0) {
      setLoadedRuns([ctx.run]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void Promise.all(
      activeBatch.entries.map((entry) =>
        entry.run_id === ctx.run.run_id
          ? Promise.resolve(ctx.run)
          : loadRunLogFromManifestEntry(entry)
      )
    )
      .then((runs) => {
        if (!cancelled) {
          setLoadedRuns(runs);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedRuns([ctx.run]);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeBatch, ctx.run]);

  const sortedRuns = useMemo(
    () =>
      loadedRuns
        .slice()
        .sort((a, b) => b.summary.final_total_score - a.summary.final_total_score),
    [loadedRuns]
  );

  // Extract event-divergence rows across weeks where at least 1 run triggered a random event
  const eventDivergenceRows = useMemo(() => {
    const weekSet = new Set<number>();
    for (const r of sortedRuns) {
      for (const w of r.weeks) {
        if (w.event || (w.events && w.events.length > 0)) {
          weekSet.add(w.week);
        }
      }
    }
    const weeks = Array.from(weekSet).sort((a, b) => a - b);
    return weeks.slice(0, 8).map((wk) => {
      const choices = sortedRuns.map((r) => {
        const wRec = r.weeks.find((w) => w.week === wk);
        const ev = wRec?.event ?? wRec?.events?.[0] ?? null;
        return {
          runId: r.run_id,
          title: ev?.title ?? '—',
          choice: ev?.choice_label ?? ev?.choice_id ?? '未触发',
          sanDelta: ev?.san_delta ?? 0,
        };
      });
      const mainTitle = choices.find((c) => c.title !== '—')?.title ?? `W${wk} 备考事件`;
      return { week: wk, title: mainTitle, choices };
    });
  }, [sortedRuns]);

  const chartW = 720;
  const chartH = 220;
  const padL = 44;
  const padR = 18;
  const padT = 16;
  const padB = 26;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const weekToX = (wk: number) => padL + ((wk - 1) / 39) * innerW;
  const pctToY = (p: number) => padT + (1 - Math.max(0, Math.min(1, p))) * innerH;
  const sanToY = (san: number) => padT + (1 - Math.max(0, Math.min(100, san)) / 100) * 116;

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center px-3 sm:px-5 pt-[88px] pb-[84px] bg-[#0d0a08]/76 backdrop-blur-xs">
      <div
        role="region"
        aria-label="多流派同台竞速擂台"
        className="spire-panel rounded-xl w-full h-full max-w-[1340px] flex flex-col overflow-hidden text-[#f3ede2]"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#d4aa5c]/30 bg-[#0d0a08]/85 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-[#d4aa5c]/15 border border-[#d4aa5c]/40 text-[#d4aa5c]">
              <Swords className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#f3ede2]">
                多流派同台竞速擂台（Arena · 同种子 / 同考卷）
              </h2>
              <div className="text-[11px] text-[#f3ede2]/65">
                对比 40 周蒙特卡洛上岸胜率、SAN 心态轨迹、阶段模考曲线与随机事件抉择分歧
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {batches.length > 0 && (
              <select
                aria-label="选择对战批次"
                value={selectedBatchKey}
                onChange={(e) => setSelectedBatchKey(e.target.value)}
                className="rounded bg-[#18130e] border border-[#d4aa5c]/35 px-2.5 py-1 text-xs text-[#f3ede2] outline-none"
              >
                {batches.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => ctx.onChangeViewMode('replay')}
              className="px-3 py-1.5 rounded-md bg-[#d4aa5c] hover:bg-[#e0b86b] text-[#0d0a08] text-xs font-bold flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              返回 40 周演播
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-4">
          {loading && (
            <div className="text-xs text-[#d4aa5c] font-mono">正在加载同批次多流派实况日志...</div>
          )}

          {/* Top Row: 40-Week Win-Rate Race + SAN / Mock Dual Sparklines */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* Win-Rate 40-Week Race SVG */}
            <div className="xl:col-span-2 rounded-xl bg-[#0d0a08]/85 border border-[#d4aa5c]/25 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="text-xs font-bold text-[#d4aa5c] flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  40 周 5000x 蒙特卡洛上岸胜率竞速（悬停/点击切换周次：W{hoveredWeek}）
                </div>
                <div className="flex flex-wrap items-center gap-2.5 text-[10px]">
                  {sortedRuns.map((r, idx) => (
                    <span key={r.run_id} className="inline-flex items-center gap-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block"
                        style={{ backgroundColor: getRunColor(r.profile_id, idx) }}
                      />
                      <span>{r.profile_name}</span>
                    </span>
                  ))}
                </div>
              </div>

              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-auto"
                onMouseLeave={() => setHoveredWeek(40)}
              >
                {/* Grid */}
                {[0, 0.25, 0.5, 0.75, 1].map((g) => (
                  <g key={g}>
                    <line
                      x1={padL}
                      y1={pctToY(g)}
                      x2={chartW - padR}
                      y2={pctToY(g)}
                      stroke="rgba(212,170,92,0.14)"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padL - 6}
                      y={pctToY(g) + 3}
                      textAnchor="end"
                      fill="rgba(243,237,226,0.55)"
                      fontSize={10}
                      fontFamily="ui-monospace, monospace"
                    >
                      {Math.round(g * 100)}%
                    </text>
                  </g>
                ))}

                {/* Act markers */}
                {[1, 14, 28, 40].map((wk) => (
                  <text
                    key={wk}
                    x={weekToX(wk)}
                    y={chartH - 6}
                    textAnchor="middle"
                    fill="rgba(243,237,226,0.55)"
                    fontSize={10}
                    fontFamily="ui-monospace, monospace"
                  >
                    W{wk}
                  </text>
                ))}

                {/* Hovered vertical guide */}
                <line
                  x1={weekToX(hoveredWeek)}
                  y1={padT}
                  x2={weekToX(hoveredWeek)}
                  y2={chartH - padB}
                  stroke="rgba(245,217,153,0.45)"
                  strokeDasharray="2 2"
                />

                {/* Curves */}
                {sortedRuns.map((r, idx) => {
                  const color = getRunColor(r.profile_id, idx);
                  const pts = r.weeks
                    .map((w) => `${weekToX(w.week).toFixed(1)},${pctToY(w.monte_carlo.win_rate).toFixed(1)}`)
                    .join(' ');
                  const hovRec = r.weeks.find((w) => w.week === hoveredWeek) ?? r.weeks[r.weeks.length - 1];
                  return (
                    <g key={r.run_id}>
                      <polyline
                        fill="none"
                        stroke={color}
                        strokeWidth={r.run_id === ctx.run.run_id ? 2.8 : 1.9}
                        points={pts}
                      />
                      {hovRec && (
                        <circle
                          cx={weekToX(hovRec.week)}
                          cy={pctToY(hovRec.monte_carlo.win_rate)}
                          r={3.8}
                          fill={color}
                          stroke="#0d0a08"
                          strokeWidth={1.2}
                        />
                      )}
                    </g>
                  );
                })}

                {/* Invisible interactive scrub columns */}
                {Array.from({ length: 40 }, (_, i) => i + 1).map((wk) => (
                  <rect
                    key={wk}
                    x={weekToX(wk) - innerW / 80}
                    y={padT}
                    width={innerW / 40}
                    height={innerH}
                    fill="transparent"
                    onMouseEnter={() => setHoveredWeek(wk)}
                    onClick={() => setHoveredWeek(wk)}
                    style={{ cursor: 'crosshair' }}
                  />
                ))}
              </svg>

              {/* Week Snapshot Readout */}
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] font-mono border-t border-[#d4aa5c]/15 pt-2">
                <span className="text-[#d4aa5c] font-bold">W{hoveredWeek} 实时胜率：</span>
                {sortedRuns.map((r, idx) => {
                  const wRec = r.weeks.find((w) => w.week === hoveredWeek) ?? r.weeks[r.weeks.length - 1];
                  return (
                    <span key={r.run_id} style={{ color: getRunColor(r.profile_id, idx) }}>
                      {r.profile_name.split('·')[0].trim()} {formatWinRatePct(wRec.monte_carlo.win_rate)}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Right Column: SAN Trajectory & Math-I Mock Comparison */}
            <div className="rounded-xl bg-[#0d0a08]/85 border border-[#d4aa5c]/25 p-3.5 flex flex-col justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[#d4aa5c] flex items-center gap-1.5 mb-2">
                  <Flame className="w-3.5 h-3.5" />
                  40 周 SAN 心理承压轨迹
                </div>
                <svg viewBox="0 0 360 140" className="w-full h-auto">
                  {[25, 50, 75, 100].map((v) => (
                    <line
                      key={v}
                      x1={26}
                      y1={sanToY(v)}
                      x2={350}
                      y2={sanToY(v)}
                      stroke="rgba(212,170,92,0.12)"
                    />
                  ))}
                  {sortedRuns.map((r, idx) => {
                    const color = getRunColor(r.profile_id, idx);
                    const pts = r.weeks
                      .map((w) => `${(26 + ((w.week - 1) / 39) * 320).toFixed(1)},${sanToY(w.san).toFixed(1)}`)
                      .join(' ');
                    return (
                      <polyline
                        key={r.run_id}
                        fill="none"
                        stroke={color}
                        strokeWidth={1.8}
                        points={pts}
                      />
                    );
                  })}
                </svg>
              </div>

              {/* Math-I Mock Trajectory Summary */}
              <div className="border-t border-[#d4aa5c]/20 pt-2.5 space-y-1.5">
                <div className="text-xs font-bold text-[#d4aa5c]">数一 6 次模考 → 初试实得走势</div>
                {sortedRuns.map((r, idx) => {
                  const traj = r.summary.math1_mock_trajectory;
                  const lastMock = traj.length > 0 ? traj[traj.length - 1][1] : 0;
                  return (
                    <div
                      key={r.run_id}
                      className="flex items-center justify-between text-[11px] font-mono"
                    >
                      <span
                        className="truncate max-w-[140px]"
                        style={{ color: getRunColor(r.profile_id, idx) }}
                      >
                        {r.profile_name}
                      </span>
                      <span>
                        末模 {lastMock.toFixed(0)} → 初试{' '}
                        <strong className="text-[#f3ede2]">
                          {r.summary.final_math1_score.toFixed(1)}
                        </strong>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Leaderboard Table with "切入单局回放" */}
          <div className="rounded-xl bg-[#0d0a08]/85 border border-[#d4aa5c]/25 p-3.5 overflow-x-auto">
            <div className="text-xs font-bold text-[#d4aa5c] flex items-center gap-1.5 mb-2.5">
              <Award className="w-3.5 h-3.5" />
              同场初试排行榜（复试线 {sortedRuns[0]?.final_exam.target_total_cutoff.toFixed(1) ?? '—'} 分）
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#d4aa5c]/25 text-[11px] text-[#f3ede2]/65">
                  <th className="py-1.5 pr-3">排名 / 流派</th>
                  <th className="py-1.5 px-2">总分</th>
                  <th className="py-1.5 px-2">数一</th>
                  <th className="py-1.5 px-2">408</th>
                  <th className="py-1.5 px-2">英语</th>
                  <th className="py-1.5 px-2">政治</th>
                  <th className="py-1.5 px-2">考前胜率</th>
                  <th className="py-1.5 px-2">换轨</th>
                  <th className="py-1.5 px-2">结果</th>
                  <th className="py-1.5 pl-2 text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {sortedRuns.map((r, idx) => {
                  const scores = r.final_exam.subject_scores;
                  const isCurrent = r.run_id === ctx.run.run_id;
                  return (
                    <tr
                      key={r.run_id}
                      className={`border-b border-[#d4aa5c]/10 ${
                        isCurrent ? 'bg-[#d4aa5c]/10' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <td className="py-2 pr-3 font-semibold">
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-2"
                          style={{ backgroundColor: getRunColor(r.profile_id, idx) }}
                        />
                        #{idx + 1} {r.profile_name}
                      </td>
                      <td className="py-2 px-2 font-mono font-bold text-[#f5d999]">
                        {r.summary.final_total_score.toFixed(1)}
                      </td>
                      <td className="py-2 px-2 font-mono">{scores.math1.toFixed(1)}</td>
                      <td className="py-2 px-2 font-mono">{scores.cs408.toFixed(1)}</td>
                      <td className="py-2 px-2 font-mono">{scores.eng1.toFixed(1)}</td>
                      <td className="py-2 px-2 font-mono">{scores.politics.toFixed(1)}</td>
                      <td className="py-2 px-2 font-mono">
                        {formatWinRatePct(r.summary.pre_exam_win_rate)}
                      </td>
                      <td className="py-2 px-2 font-mono">{r.summary.route_switches}次</td>
                      <td className="py-2 px-2">
                        {r.summary.admitted ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/45 text-emerald-300 text-[10px] font-bold">
                            拟录取 ✓
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-red-950/80 border border-red-500/40 text-red-300 text-[10px]">
                            未过线
                          </span>
                        )}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            ctx.onSelectRunId(r.run_id);
                            ctx.onChangeViewMode('replay');
                          }}
                          className="px-2.5 py-1 rounded bg-[#1d1711] hover:bg-[#d4aa5c] hover:text-[#0d0a08] border border-[#d4aa5c]/40 text-[#d4aa5c] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                        >
                          <span>切入单局回放</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Event-Divergence Comparison Table */}
          {eventDivergenceRows.length > 0 && (
            <div className="rounded-xl bg-[#0d0a08]/85 border border-[#d4aa5c]/25 p-3.5 overflow-x-auto">
              <div className="text-xs font-bold text-[#d4aa5c] mb-2">
                关键周随机事件分歧对照表（同周不同流派抉择）
              </div>
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-[#d4aa5c]/20 text-[#f3ede2]/60">
                    <th className="py-1.5 pr-3">周次 / 事件</th>
                    {sortedRuns.map((r) => (
                      <th key={r.run_id} className="py-1.5 px-2">
                        {r.profile_name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {eventDivergenceRows.map((row) => (
                    <tr key={row.week} className="border-b border-[#d4aa5c]/10">
                      <td className="py-1.5 pr-3 font-semibold text-[#f3ede2]">
                        <span className="font-mono text-[#d4aa5c] mr-1.5">W{row.week}</span>
                        {row.title}
                      </td>
                      {row.choices.map((ch) => (
                        <td key={ch.runId} className="py-1.5 px-2 text-[#f3ede2]/80">
                          <div>{ch.choice}</div>
                          {ch.sanDelta !== 0 && (
                            <span
                              className={`font-mono text-[10px] ${
                                ch.sanDelta > 0 ? 'text-emerald-300' : 'text-red-300'
                              }`}
                            >
                              SAN {ch.sanDelta > 0 ? `+${ch.sanDelta}` : ch.sanDelta}
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

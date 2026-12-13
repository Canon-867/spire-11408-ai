import React, { useRef } from 'react';
import { Box, ChevronDown, ChevronUp, Palette, Upload } from 'lucide-react';
import {
  ACT_SHORT_LABELS,
  ARCHETYPE_LABELS,
  formatRouteDisplay,
  formatWinRatePct,
  shortSchoolName,
} from '../../lib/formatters';
import type {
  CompactRunLog,
  RunManifestEntry,
  SchoolCutoff,
  StudioViewMode,
} from '../../types/schema';
import { DESK_LIGHTING_MODES, type DeskLightingMode } from '../desk/DeskStage';
import { WinRateChartPopover } from './WinRateChartPopover';

const VIEW_TABS: Array<{ id: StudioViewMode; label: string }> = [
  { id: 'map', label: '进度地图' },
  { id: 'replay', label: '40周演播' },
  { id: 'exam', label: '考桌真卷与手操' },
  { id: 'arena', label: '多流派同台' },
  { id: 'copilot', label: '人类What-If参谋' },
  { id: 'report', label: '战报导出' },
];

const LIGHTING_ORDER: DeskLightingMode[] = ['lamp', 'daylight', 'winter'];

export interface SpireTopHudProps {
  run: CompactRunLog;
  currentStep: number; // 1..40 or 41 for Final Exam
  schoolCutoff: SchoolCutoff;
  viewMode: StudioViewMode;
  onChangeViewMode: (mode: StudioViewMode) => void;
  isDeckOpen: boolean;
  onToggleDeck: () => void;
  isWinRateOpen: boolean;
  onToggleWinRate: () => void;
  onCloseWinRate: () => void;
  onSelectWeek?: (week: number) => void;
  lightingMode: DeskLightingMode;
  onChangeLightingMode: (mode: DeskLightingMode) => void;
  exposure: number;
  onChangeExposure: (val: number) => void;
  renderMode?: '3d' | 'photo';
  onToggleRenderMode?: () => void;
  onOpenArtModal?: () => void;
  manifestRuns: RunManifestEntry[];
  activeRunId: string;
  onSelectRunId: (runId: string) => void;
  onImportRunFile: (jsonText: string, filename: string) => void;
}

export const SpireTopHud: React.FC<SpireTopHudProps> = ({
  run,
  currentStep,
  schoolCutoff,
  viewMode,
  onChangeViewMode,
  isDeckOpen,
  onToggleDeck,
  isWinRateOpen,
  onToggleWinRate,
  onCloseWinRate,
  onSelectWeek,
  lightingMode,
  onChangeLightingMode,
  exposure,
  onChangeExposure,
  renderMode,
  onToggleRenderMode,
  onOpenArtModal,
  manifestRuns,
  activeRunId,
  onSelectRunId,
  onImportRunFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isFinal = currentStep > run.weeks.length;
  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
  const prevWeekRec =
    currentStep > 1 && !isFinal ? run.weeks[Math.min(run.weeks.length - 1, currentStep - 2)] : null;

  const activeRoute = formatRouteDisplay(
    isFinal ? run.weeks[run.weeks.length - 1].active_math1_route : weekRec.active_math1_route
  );
  const currentAct = isFinal ? 'final_exam' : weekRec.act;
  const san = isFinal ? run.summary.final_san : weekRec.san;
  const hoursCum = isFinal ? run.summary.total_hours_spent : weekRec.hours_cumulative;
  const unlockedCount = isFinal ? run.summary.cards_unlocked : weekRec.unlocked_count;

  const winRate = weekRec.monte_carlo.win_rate;
  const winDelta = prevWeekRec ? winRate - prevWeekRec.monte_carlo.win_rate : 0;
  const p50Total = isFinal ? run.final_exam.total_score : weekRec.monte_carlo.p50;
  const targetCutoff = isFinal
    ? run.final_exam.target_total_cutoff
    : schoolCutoff.cutoff_model.total_mean;

  const sanBarColor =
    san < 50 ? 'bg-[#dc2626]' : san < 72 ? 'bg-[#d4aa5c]' : 'bg-emerald-500';
  const sanTextColor =
    san < 50 ? 'text-red-300' : san < 72 ? 'text-[#d4aa5c]' : 'text-[#f3ede2]';

  const routeDotColor =
    activeRoute.tagColor === 'red'
      ? 'bg-[#dc2626]'
      : activeRoute.tagColor === 'blue'
        ? 'bg-sky-400'
        : 'bg-[#d4aa5c]';

  const cycleLighting = () => {
    const idx = LIGHTING_ORDER.indexOf(lightingMode);
    const next = LIGHTING_ORDER[(idx + 1) % LIGHTING_ORDER.length];
    onChangeLightingMode(next);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onImportRunFile(text, file.name);
    e.target.value = '';
  };

  return (
    <>
      <header className="spire-bar absolute inset-x-0 top-0 z-30 px-2.5 pt-1.5 pb-1 select-none">
        {/* Tier 1: Ultra-Slim Spire Broadcast Bar */}
        <div className="flex items-center justify-between gap-2 text-[11px] leading-none">
          {/* Top-Left: Knowledge Deck + Route/Archetype + Week/Act + SAN + Hours */}
          <div className="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
            <button
              type="button"
              onClick={onToggleDeck}
              aria-expanded={isDeckOpen}
              className={`shrink-0 px-2 py-1 rounded border font-semibold flex items-center gap-1 transition-colors ${
                isDeckOpen
                  ? 'bg-[#2a2117] border-[#d4aa5c] text-[#f3ede2]'
                  : 'bg-[#15110d]/90 hover:bg-[#211b15] border-[#d4aa5c]/45 text-[#f3ede2]'
              }`}
              title="展开/收起 11408 知识卡组与 FSRS 记忆状态"
            >
              <span>🃏 知识卡组</span>
              <span className="px-1 py-0.5 rounded bg-[#d4aa5c]/20 text-[#d4aa5c] font-mono text-[10px]">
                {unlockedCount}/78
              </span>
            </button>

            {/* Route & Archetype Pill */}
            <div
              className="hidden md:flex items-center gap-1 px-1.5 py-1 rounded bg-[#15110d]/85 border border-[#d4aa5c]/25 text-[#f3ede2]/90 shrink-0"
              title={`${run.profile_name} · ${ARCHETYPE_LABELS[run.archetype]}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${routeDotColor}`} />
              <span className="font-medium truncate max-w-[92px]">
                {ARCHETYPE_LABELS[run.archetype]} · {activeRoute.shortLabel}
              </span>
              {run.exam_year_difficulty && run.exam_year_difficulty !== 'normal' && (
                <span className="text-[10px] px-1 rounded bg-[#dc2626]/25 text-red-200 border border-[#dc2626]/40">
                  {run.exam_year_difficulty === 'hard' ? '偶数年' : '偏易年'}
                </span>
              )}
            </div>

            {/* Week / Act Pill */}
            <div className="px-1.5 py-1 rounded bg-[#15110d]/85 border border-[#d4aa5c]/25 text-[#d4aa5c] font-mono font-semibold shrink-0 tabular-nums">
              {isFinal ? 'Final' : `W${String(weekRec.week).padStart(2, '0')}/40`}
              <span className="hidden 2xl:inline text-[#f3ede2]/75 font-sans font-normal ml-1">
                · {ACT_SHORT_LABELS[currentAct]}
              </span>
            </div>

            {/* SAN Blood Bar */}
            <div
              className="flex items-center gap-1 px-1.5 py-1 rounded bg-[#15110d]/85 border border-[#d4aa5c]/25 shrink-0"
              title={`心态 SAN ${san.toFixed(1)}/100 · 疲劳 ${weekRec.fatigue.toFixed(0)}`}
            >
              <span className="text-[10px] text-[#f3ede2]/65 font-semibold">SAN</span>
              <div className="w-8 h-1.5 rounded-xs bg-[#261f18] overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${sanBarColor}`}
                  style={{ width: `${Math.max(0, Math.min(100, san))}%` }}
                />
              </div>
              <span className={`font-mono font-bold tabular-nums ${sanTextColor}`}>
                {Math.round(san)}
              </span>
            </div>

            {/* Cumulative Hours */}
            <div
              className="hidden 2xl:flex items-center gap-1 px-1.5 py-1 rounded bg-[#15110d]/85 border border-[#d4aa5c]/25 font-mono text-[#f3ede2]/80 shrink-0 tabular-nums"
              title={`累计投入 ${hoursCum.toFixed(1)} 小时 / 总预算 ${run.budget_hours_total} 小时`}
            >
              <span>{Math.round(hoursCum)}</span>
              <span className="text-[#f3ede2]/45">/ {Math.round(run.budget_hours_total)}h</span>
            </div>
          </div>

          {/* Top-Center: Dark-Gold Spire Floating AI Win-Rate Badge */}
          <button
            type="button"
            onClick={onToggleWinRate}
            aria-expanded={isWinRateOpen}
            className="spire-gold-badge shrink-0 rounded-lg px-3 py-1 flex items-center gap-2.5 hover:border-[#d4aa5c] transition-colors"
            title="点击展开 40 周 985 胜率曲线、P10/P50/P90 区间与四科单科线"
          >
            <div className="text-left">
              <div className="text-[10px] text-[#d4aa5c]/85 tracking-wider">
                AI 预测胜率 · {shortSchoolName(run.target_school_name)}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                <span
                  className={`text-sm font-bold font-mono ${
                    isFinal
                      ? run.final_exam.admitted
                        ? 'text-emerald-300'
                        : 'text-red-300'
                      : winRate >= 0.65
                        ? 'text-emerald-300'
                        : winRate >= 0.35
                          ? 'text-[#d4aa5c]'
                          : 'text-red-300'
                  }`}
                >
                  {isFinal
                    ? run.final_exam.admitted
                      ? '拟录取 ✓'
                      : '未过线 ✗'
                    : formatWinRatePct(winRate)}
                </span>
                {!isFinal && Math.abs(winDelta) >= 0.002 && (
                  <span
                    className={`text-[10px] font-mono ${
                      winDelta > 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {winDelta > 0 ? '▲' : '▼'}
                    {Math.abs(winDelta * 100).toFixed(1)}%
                  </span>
                )}
              </div>
            </div>

            <div className="h-5 w-px bg-[#d4aa5c]/30" />

            <div className="text-left tabular-nums">
              <div className="text-[10px] text-[#f3ede2]/65">
                {isFinal ? '初试总分 / 当年线' : 'P50 估分 / 均线'}
              </div>
              <div className="mt-0.5 text-xs font-bold font-mono text-[#f3ede2]">
                {p50Total.toFixed(1)}
                <span className="text-[#f3ede2]/50 font-normal"> / {targetCutoff.toFixed(0)}</span>
              </div>
            </div>

            {isWinRateOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-[#d4aa5c]" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[#d4aa5c]" />
            )}
          </button>

          {/* Top-Right: Run Switcher + .run_log.json Import + Lighting Controls */}
          <div className="flex items-center justify-end gap-1.5 min-w-0 flex-1">
            <select
              aria-label="切换实况局日志"
              value={activeRunId}
              onChange={(e) => onSelectRunId(e.target.value)}
              className="bg-[#15110d]/90 border border-[#d4aa5c]/30 rounded px-1.5 py-1 text-[#f3ede2] outline-none max-w-[132px] xl:max-w-[165px] truncate"
            >
              {manifestRuns.map((entry) => (
                <option key={entry.run_id} value={entry.run_id}>
                  {entry.profile_name}
                </option>
              ))}
            </select>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.run_log.json,application/json"
              onChange={handleFileChange}
              className="hidden"
              aria-label="上传 run_log.json 文件"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="shrink-0 px-2 py-1 rounded bg-[#15110d]/90 hover:bg-[#221b15] border border-[#d4aa5c]/35 text-[#d4aa5c] flex items-center gap-1 transition-colors"
              title="导入本地 .run_log.json 文件（也支持直接拖拽至桌面）"
            >
              <Upload className="w-3 h-3" />
              <span className="hidden md:inline">导入日志</span>
            </button>

            <button
              type="button"
              onClick={cycleLighting}
              className="shrink-0 px-2 py-1 rounded bg-[#15110d]/90 hover:bg-[#221b15] border border-[#d4aa5c]/25 text-[#f3ede2]/85 transition-colors"
              title="切换考桌环境光源"
            >
              {DESK_LIGHTING_MODES[lightingMode].label}
            </button>

            <label
              className="hidden xl:flex items-center gap-1 px-2 py-0.5 rounded bg-[#15110d]/85 border border-[#d4aa5c]/20 text-[#f3ede2]/75 shrink-0"
              title="微调桌面曝光亮度"
            >
              <span className="text-[10px]">曝光</span>
              <input
                type="range"
                aria-label="桌面曝光"
                min={0.82}
                max={1.22}
                step={0.02}
                value={exposure}
                onChange={(e) => onChangeExposure(parseFloat(e.target.value))}
                className="w-11 accent-[#d4aa5c]"
              />
            </label>
          </div>
        </div>

        {/* Tier 2: Compact Studio View-Mode Tabs + Art & 3D Toggle */}
        <nav
          aria-label="演播室视图模式"
          className="mt-1 flex items-center justify-center gap-2 flex-wrap"
        >
          <div className="inline-flex items-center gap-0.5 rounded-md bg-[#15110d]/85 border border-[#d4aa5c]/25 p-0.5 text-[11px]">
            {VIEW_TABS.map((tab) => {
              const active = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeViewMode(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`px-2.5 py-0.5 rounded-xs transition-colors font-medium ${
                    active
                      ? 'bg-[#d4aa5c]/20 text-[#d4aa5c] border border-[#d4aa5c]/45 font-semibold'
                      : 'text-[#f3ede2]/70 hover:text-[#f3ede2] hover:bg-[#f3ede2]/5 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-1 text-[11px]">
            {onOpenArtModal && (
              <button
                type="button"
                onClick={onOpenArtModal}
                className="px-2 py-0.5 rounded-md bg-[#15110d]/85 hover:bg-[#221b15] border border-[#d4aa5c]/35 text-[#d4aa5c] flex items-center gap-1 transition-colors"
                title="查看《邪恶冥刻》风格美术初版资产与后续排期"
              >
                <Palette className="w-3 h-3" />
                <span>美术初版</span>
              </button>
            )}

            {onToggleRenderMode && renderMode && (
              <button
                type="button"
                onClick={onToggleRenderMode}
                className="px-2 py-0.5 rounded-md bg-[#15110d]/85 hover:bg-[#221b15] border border-[#d4aa5c]/30 text-[#f3ede2]/85 flex items-center gap-1 transition-colors"
                title="在 Three.js 3D 建模桌面与 2D 实拍底图间切换"
              >
                <Box className="w-3 h-3 text-[#d4aa5c]" />
                <span>{renderMode === '3d' ? '3D 建模桌' : '2D 底图'}</span>
              </button>
            )}
          </div>
        </nav>
      </header>

      {/* Click-away Backdrop & Popover for WinRateChartPopover */}
      {isWinRateOpen && (
        <div
          className="absolute inset-0 z-40 flex items-start justify-center pt-16 px-3 bg-[#0d0a08]/45"
          onClick={onCloseWinRate}
        >
          <WinRateChartPopover
            run={run}
            currentStep={currentStep}
            schoolCutoff={schoolCutoff}
            onSelectWeek={(wk) => {
              onSelectWeek?.(wk);
            }}
            onClose={onCloseWinRate}
          />
        </div>
      )}
    </>
  );
};

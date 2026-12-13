import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Box,
  ChevronDown,
  ChevronUp,
  HeartPulse,
  Home,
  Palette,
  Settings,
  Upload,
  X,
} from 'lucide-react';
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
import {
  CAMERA_PRESET_LABELS,
  DESK_LIGHTING_MODES,
  type DeskCameraPreset,
  type DeskLightingMode,
} from '../desk/DeskStage';
import { WinRateChartPopover } from './WinRateChartPopover';

const AI_VIEW_TABS: Array<{ id: StudioViewMode; label: string }> = [
  { id: 'map', label: '进度地图' },
  { id: 'replay', label: '40周演播' },
  { id: 'exam', label: '考桌真卷与手操' },
  { id: 'arena', label: '多流派同台' },
  { id: 'copilot', label: '人类What-If参谋' },
  { id: 'report', label: '战报导出' },
];

const HUMAN_VIEW_TABS: Array<{ id: StudioViewMode; label: string }> = [
  { id: 'replay', label: '游玩桌面' },
  { id: 'map', label: '进度地图' },
  { id: 'report', label: '战报导出' },
];

const LIGHTING_ORDER: DeskLightingMode[] = ['lamp', 'daylight', 'winter'];

export interface SpireTopHudProps {
  run: CompactRunLog;
  currentStep: number; // 1..40 or 41 for Final Exam
  schoolCutoff: SchoolCutoff;
  viewMode: StudioViewMode;
  onChangeViewMode: (mode: StudioViewMode) => void;
  isHumanMode?: boolean;
  totalWeeks?: number;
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
  cameraPreset?: DeskCameraPreset;
  onChangeCameraPreset?: (preset: DeskCameraPreset) => void;
  renderMode?: '3d' | 'photo';
  onToggleRenderMode?: () => void;
  onOpenArtModal?: () => void;
  onOpenCodex?: (tab?: 'events' | 'routes' | 'resources') => void;
  onReturnToStart?: () => void;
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
  isHumanMode = false,
  totalWeeks,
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
  cameraPreset = 'overview',
  onChangeCameraPreset,
  renderMode,
  onToggleRenderMode,
  onOpenArtModal,
  onOpenCodex,
  onReturnToStart,
  manifestRuns,
  activeRunId,
  onSelectRunId,
  onImportRunFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  useEffect(() => {
    if (!isSettingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSettingsOpen]);

  const isFinal = currentStep > run.weeks.length;
  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
  const prevWeekRec =
    currentStep > 1 && !isFinal ? run.weeks[Math.min(run.weeks.length - 1, currentStep - 2)] : null;

  const activeRoute = formatRouteDisplay(
    isFinal ? run.weeks[run.weeks.length - 1].active_math1_route : weekRec.active_math1_route
  );
  const currentAct = isFinal ? 'final_exam' : weekRec.act;
  const san = isFinal ? run.summary.final_san : weekRec.san;
  const health = weekRec.health ?? Math.max(35, Math.min(100, 96 - weekRec.fatigue * 0.65));
  const hoursCum = isFinal ? run.summary.total_hours_spent : weekRec.hours_cumulative;
  const unlockedCount = isFinal ? run.summary.cards_unlocked : weekRec.unlocked_count;
  const viewTabs = isHumanMode ? HUMAN_VIEW_TABS : AI_VIEW_TABS;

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

  const healthTextColor =
    health < 55 ? 'text-red-300' : health < 75 ? 'text-amber-300' : 'text-emerald-300';

  const routeDotColor =
    activeRoute.tagColor === 'red'
      ? 'bg-[#dc2626]'
      : activeRoute.tagColor === 'blue'
        ? 'bg-sky-400'
        : 'bg-[#d4aa5c]';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onImportRunFile(text, file.name);
    e.target.value = '';
  };

  return (
    <>
      <header className="spire-bar absolute inset-x-0 top-0 z-30 px-3 pt-2 pb-1.5 select-none">
        {/* Tier 1: Minimalist Game Broadcast Bar (Left core stats · Center Win Rate · Right Codex + Classic Gear Settings) */}
        <div className="flex items-center justify-between gap-2.5 text-xs leading-tight">
          {/* Top-Left: Knowledge Deck + Week/Act + SAN + Health */}
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            <button
              type="button"
              onClick={onToggleDeck}
              aria-expanded={isDeckOpen}
              className={`shrink-0 px-2.5 py-1.5 rounded border font-semibold flex items-center gap-1.5 transition-colors ${
                isDeckOpen
                  ? 'bg-[#2a2117] border-[#d4aa5c] text-[#f3ede2]'
                  : 'bg-[#15110d]/90 hover:bg-[#211b15] border-[#d4aa5c]/45 text-[#f3ede2]'
              }`}
              title="展开/收起 11408 知识卡组与 FSRS 记忆状态"
            >
              <span>🃏 知识卡组</span>
              <span className="px-1.5 py-0.5 rounded bg-[#d4aa5c]/20 text-[#d4aa5c] font-mono text-[11px] font-bold tabular-nums">
                {unlockedCount}/78
              </span>
            </button>

            {/* Week / Act Pill */}
            <div className="px-2.5 py-1.5 rounded bg-[#15110d]/85 border border-[#d4aa5c]/25 text-[#d4aa5c] font-mono font-semibold shrink-0 tabular-nums">
              {isFinal ? 'Final' : `W${String(weekRec.week).padStart(2, '0')}/${totalWeeks ?? run.weeks.length}`}
              <span className="hidden xl:inline text-[#f3ede2]/75 font-sans font-normal ml-1.5">
                · {ACT_SHORT_LABELS[currentAct]}
              </span>
            </div>

            {/* SAN Compact Bar */}
            <div
              className="flex items-center gap-1.5 px-2 py-1.5 rounded bg-[#15110d]/85 border border-[#d4aa5c]/25 shrink-0"
              title={`心态 SAN ${san.toFixed(1)}/100 · 健康 ${health.toFixed(0)}/100 · 疲劳 ${weekRec.fatigue.toFixed(0)} · 累计 ${Math.round(hoursCum)}/${Math.round(run.budget_hours_total)}h`}
            >
              <span className="text-[11px] text-[#f3ede2]/70 font-semibold">SAN</span>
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

            {/* Health Compact Pill */}
            <div
              className="hidden md:flex items-center gap-1 px-2 py-1.5 rounded bg-[#15110d]/85 border border-[#d4aa5c]/25 shrink-0"
              title={`健康 ${health.toFixed(0)}/100（心态与健康偏低会提高负面/低收益事件概率）`}
            >
              <HeartPulse className="w-3.5 h-3.5 text-emerald-400/90" />
              <span className={`font-mono font-bold tabular-nums ${healthTextColor}`}>
                {Math.round(health)}
              </span>
            </div>
          </div>

          {/* Top-Center: Dark-Gold Floating AI Win-Rate Badge */}
          <button
            type="button"
            onClick={onToggleWinRate}
            aria-expanded={isWinRateOpen}
            className="spire-gold-badge shrink-0 rounded-lg px-3.5 py-1.5 flex items-center gap-3 hover:border-[#d4aa5c] transition-colors"
            title="点击展开 40 周 985 胜率曲线、P10/P50/P90 区间与四科单科线"
          >
            <div className="text-left">
              <div className="text-[11px] text-[#d4aa5c]/90 font-medium tracking-wide">
                {isHumanMode ? '预测胜率' : 'AI 预测胜率'} · {shortSchoolName(run.target_school_name)}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                <span
                  className={`text-base font-bold font-mono ${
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
                    className={`text-[11px] font-mono ${
                      winDelta > 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {winDelta > 0 ? '▲' : '▼'}
                    {Math.abs(winDelta * 100).toFixed(1)}%
                  </span>
                )}
              </div>
            </div>

            <div className="h-6 w-px bg-[#d4aa5c]/30" />

            <div className="text-left tabular-nums">
              <div className="text-[11px] text-[#f3ede2]/70">
                {isFinal ? '初试总分 / 当年线' : 'P50 估分 / 均线'}
              </div>
              <div className="mt-0.5 text-sm font-bold font-mono text-[#f3ede2]">
                {p50Total.toFixed(1)}
                <span className="text-[#f3ede2]/55 font-normal"> / {targetCutoff.toFixed(0)}</span>
              </div>
            </div>

            {isWinRateOpen ? (
              <ChevronUp className="w-4 h-4 text-[#d4aa5c]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#d4aa5c]" />
            )}
          </button>

          {/* Top-Right: Compact Profile Pill + Codex + Classic Gear Settings */}
          <div className="flex items-center justify-end gap-1.5 min-w-0 flex-1">
            <div
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#15110d]/85 border border-[#d4aa5c]/25 text-[#f3ede2]/90 max-w-[175px]"
              title={`${run.profile_name} · ${ARCHETYPE_LABELS[run.archetype]} · ${activeRoute.shortLabel}`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${routeDotColor}`} />
              <span className="font-medium truncate">{run.profile_name}</span>
              {run.exam_year_difficulty && run.exam_year_difficulty !== 'normal' && (
                <span className="shrink-0 text-[11px] px-1 rounded bg-[#dc2626]/25 text-red-200 border border-[#dc2626]/40">
                  {run.exam_year_difficulty === 'hard' ? '偶数年' : '偏易年'}
                </span>
              )}
            </div>

            {onOpenCodex && (
              <button
                type="button"
                onClick={() => onOpenCodex('events')}
                className="shrink-0 px-2.5 py-1.5 rounded border bg-[#15110d]/90 hover:bg-[#221b15] border-[#d4aa5c]/35 text-[#f3ede2] font-semibold flex items-center gap-1.5 transition-colors"
                title="打开事件池图鉴、考研流派路线与视频课/教材/习题评级"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#d4aa5c]" />
                <span>图鉴</span>
              </button>
            )}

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
              onClick={() => setIsSettingsOpen((o) => !o)}
              aria-expanded={isSettingsOpen}
              aria-label="设置"
              className={`shrink-0 p-1.5 rounded border transition-colors ${
                isSettingsOpen
                  ? 'bg-[#2a2117] border-[#d4aa5c] text-[#f3ede2]'
                  : 'bg-[#15110d]/90 hover:bg-[#221b15] border-[#d4aa5c]/40 text-[#d4aa5c]'
              }`}
              title="设置（场景光源、3D机位、美术初版、实况局与返回主界面）"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tier 2: Clean Centered Studio Navigation (misc buttons moved into Settings) */}
        <nav
          aria-label="演播室视图模式"
          className="mt-1.5 flex items-center justify-center gap-2 flex-wrap"
        >
          <div className="inline-flex items-center gap-0.5 rounded-md bg-[#15110d]/85 border border-[#d4aa5c]/25 p-0.5 text-xs">
            {viewTabs.map((tab) => {
              const active = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeViewMode(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3 py-1 rounded-xs transition-colors font-medium ${
                    active
                      ? 'bg-[#d4aa5c]/20 text-[#d4aa5c] border border-[#d4aa5c]/45 font-semibold'
                      : 'text-[#f3ede2]/75 hover:text-[#f3ede2] hover:bg-[#f3ede2]/5 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Click-away Backdrop & Popover for Settings (经典齿轮设置) */}
      {isSettingsOpen && (
        <div
          className="absolute inset-0 z-40 flex items-start justify-end pt-14 pr-3 bg-[#0d0a08]/40"
          onClick={() => setIsSettingsOpen(false)}
        >
          <div
            role="dialog"
            aria-label="设置"
            onClick={(e) => e.stopPropagation()}
            className="w-[min(92vw,340px)] max-h-[82vh] overflow-y-auto spire-panel rounded-xl p-4 text-xs text-[#f3ede2] space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#d4aa5c]/25 pb-2">
              <div className="font-bold text-sm text-[#d4aa5c] flex items-center gap-1.5">
                <Settings className="w-4 h-4" />
                <span>设置</span>
              </div>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                aria-label="关闭设置"
                className="p-1 rounded hover:bg-[#221b15] text-[#f3ede2]/75 hover:text-[#f3ede2]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Active Run Metadata */}
            <div className="rounded-lg bg-[#0d0a08]/75 border border-[#d4aa5c]/20 px-3 py-2 text-[#f3ede2]/85 space-y-1">
              <div className="font-semibold text-[#d4aa5c]">
                {run.profile_name} · {activeRoute.shortLabel}
              </div>
              <div className="font-mono text-[11px] text-[#f3ede2]/70 tabular-nums">
                累计学时 {Math.round(hoursCum)} / {Math.round(run.budget_hours_total)}h · 已开{' '}
                {unlockedCount}/78 卡
              </div>
            </div>

            {/* Run Log Switcher & JSON Import (AI Studio Mode) */}
            {!isHumanMode && (
              <div className="space-y-1.5">
                <div className="text-[#d4aa5c]/90 font-semibold">实况对局与日志导入</div>
                <select
                  aria-label="切换实况局日志"
                  value={activeRunId}
                  onChange={(e) => onSelectRunId(e.target.value)}
                  className="w-full bg-[#15110d] border border-[#d4aa5c]/35 rounded-md px-2.5 py-1.5 text-xs text-[#f3ede2] outline-none"
                >
                  {manifestRuns.map((entry) => (
                    <option key={entry.run_id} value={entry.run_id}>
                      {entry.profile_name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-3 py-1.5 rounded-md bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/35 text-[#d4aa5c] font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>导入本地 .run_log.json</span>
                </button>
              </div>
            )}

            {/* 3D Camera Preset */}
            {onChangeCameraPreset && renderMode === '3d' && (
              <div className="space-y-1.5">
                <div className="text-[#d4aa5c]/90 font-semibold">3D 考桌机位</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {CAMERA_PRESET_LABELS.map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => onChangeCameraPreset(cam.id)}
                      className={`px-2.5 py-1.5 rounded border text-xs transition-colors ${
                        cameraPreset === cam.id
                          ? 'bg-[#d4aa5c] text-[#0d0a08] border-[#e0b86b] font-bold'
                          : 'bg-[#15110d] text-[#f3ede2]/80 border-[#d4aa5c]/25 hover:border-[#d4aa5c]/50'
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Lighting Mode & Exposure */}
            <div className="space-y-2">
              <div className="text-[#d4aa5c]/90 font-semibold">考桌环境光源</div>
              <div className="grid grid-cols-3 gap-1.5">
                {LIGHTING_ORDER.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeLightingMode(mode)}
                    className={`px-2 py-1.5 rounded border text-[11px] font-medium transition-colors ${
                      lightingMode === mode
                        ? 'bg-[#d4aa5c]/25 border-[#d4aa5c] text-[#d4aa5c] font-bold'
                        : 'bg-[#15110d] border-[#d4aa5c]/25 text-[#f3ede2]/80 hover:border-[#d4aa5c]/50'
                    }`}
                  >
                    {DESK_LIGHTING_MODES[mode].label}
                  </button>
                ))}
              </div>

              <label className="flex items-center justify-between gap-2 pt-1 text-[#f3ede2]/85">
                <span>桌面曝光</span>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    aria-label="桌面曝光"
                    min={0.82}
                    max={1.22}
                    step={0.02}
                    value={exposure}
                    onChange={(e) => onChangeExposure(parseFloat(e.target.value))}
                    className="w-28 accent-[#d4aa5c]"
                  />
                  <span className="font-mono text-[11px] text-[#d4aa5c] w-9 text-right tabular-nums">
                    {exposure.toFixed(2)}
                  </span>
                </div>
              </label>
            </div>

            {/* Misc UI: 3D/2D Toggle, Art Assets, Return to Start Screen */}
            <div className="pt-2 border-t border-[#d4aa5c]/20 space-y-2">
              {onToggleRenderMode && renderMode && (
                <button
                  type="button"
                  onClick={onToggleRenderMode}
                  className="w-full px-3 py-1.5 rounded-md bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/35 text-[#f3ede2] font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Box className="w-3.5 h-3.5 text-[#d4aa5c]" />
                  <span>
                    {renderMode === '3d'
                      ? '当前：3D 建模桌（点击切 2D 底图）'
                      : '当前：2D 实拍底图（点击切 3D 建模桌）'}
                  </span>
                </button>
              )}

              {onOpenArtModal && (
                <button
                  type="button"
                  onClick={() => {
                    setIsSettingsOpen(false);
                    onOpenArtModal();
                  }}
                  className="w-full px-3 py-1.5 rounded-md bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/35 text-[#d4aa5c] font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>美术初版资产与排期</span>
                </button>
              )}

              {onReturnToStart && (
                <button
                  type="button"
                  onClick={() => {
                    setIsSettingsOpen(false);
                    onReturnToStart();
                  }}
                  className="w-full px-3 py-1.5 rounded-md bg-[#221510] hover:bg-[#311c14] border border-[#d4aa5c]/40 text-[#f3ede2] font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Home className="w-3.5 h-3.5 text-[#d4aa5c]" />
                  <span>返回开始界面</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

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

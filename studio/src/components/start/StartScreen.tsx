import React, { useState } from 'react';
import {
  BookOpen,
  Compass,
  Play,
  RotateCcw,
  Settings,
  Sparkles,
  Tv,
} from 'lucide-react';
import {
  HUMAN_BACKGROUNDS,
  type HumanBackgroundId,
  type HumanGameState,
} from '../../lib/humanGameEngine';
import type { ExamYearDifficulty, SchoolCutoff } from '../../types/schema';

export interface StartScreenProps {
  schools: SchoolCutoff[];
  savedHumanGame: HumanGameState | null;
  onStartNewHumanGame: (params: {
    school: SchoolCutoff;
    yearDifficulty: ExamYearDifficulty;
    backgroundId: HumanBackgroundId;
  }) => void;
  onContinueHumanGame: () => void;
  onEnterAiStudio: () => void;
  onOpenCodex: (tab: 'events' | 'routes' | 'resources') => void;
  onOpenSettings: () => void;
}

const DIFFICULTY_OPTIONS: Array<{
  id: ExamYearDifficulty;
  label: string;
  desc: string;
}> = [
  { id: 'normal', label: '奇数年 · 常规', desc: '难度均衡，贴近多数年份命题' },
  { id: 'hard', label: '偶数年 · 硬核', desc: '数一/408偏难，压轴与计算坑多' },
  { id: 'easy', label: '偏易年 · 友好', desc: '基础题占比高，高分线水涨船高' },
];

export const StartScreen: React.FC<StartScreenProps> = ({
  schools,
  savedHumanGame,
  onStartNewHumanGame,
  onContinueHumanGame,
  onEnterAiStudio,
  onOpenCodex,
  onOpenSettings,
}) => {
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(
    schools[0]?.school_id ?? 'zju_cs'
  );
  const [yearDifficulty, setYearDifficulty] = useState<ExamYearDifficulty>('normal');
  const [backgroundId, setBackgroundId] = useState<HumanBackgroundId>('cs_steady');

  const selectedSchool =
    schools.find((s) => s.school_id === selectedSchoolId) ?? schools[0];

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center p-4 sm:p-6 bg-gradient-to-b from-[#0d0a08]/88 via-[#0d0a08]/78 to-[#0d0a08]/92 backdrop-blur-[3px] overflow-y-auto"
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

      <div className="w-full max-w-[960px] space-y-5 my-auto">
        {/* Title Banner */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1a140e]/90 border border-[#d4aa5c]/40 text-[#d4aa5c] text-xs font-mono tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>SPIRE-11408 · 40周计算机考研冲刺模拟</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-[#f3ede2] drop-shadow">
            考研 11408 · 尖塔书桌
          </h1>
          <p className="text-xs sm:text-sm text-[#f3ede2]/75 max-w-2xl mx-auto">
            从三月考研信息搜集与学长学姐流派定轨出发，历经 40 周三选一决策、真实时期随机事件与全自动阶段模考，直面十二月 11408 初试。
          </p>
        </div>

        {/* Two Main Mode Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* Primary: Human Playable Mode (3 cols) */}
          <div className="lg:col-span-3 spire-panel rounded-xl p-5 border-[#d4aa5c]/55 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[#d4aa5c]/20 pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#d4aa5c] flex items-center gap-2">
                  <Play className="w-4 h-4 fill-[#d4aa5c]" />
                  <span>人类玩家模式（亲自决策）</span>
                </h2>
                <p className="text-xs text-[#f3ede2]/70 mt-0.5">
                  每周三选一推进备考 · 开局固定搜集情报并选定流派 · 模考与初试全自动阅卷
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
                    继续存档 (W{Math.min(40, savedHumanGame.week)})
                  </span>
                </button>
              )}
            </div>

            {/* Target School Selector */}
            <div className="space-y-1.5">
              <label
                htmlFor="start-school-select"
                className="block text-xs font-semibold text-[#d4aa5c]/90"
              >
                目标 985 院校（影响复试总分线与四科单科线）
              </label>
              <select
                id="start-school-select"
                value={selectedSchool?.school_id ?? ''}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                className="w-full bg-[#15110d] border border-[#d4aa5c]/35 rounded-lg px-3 py-2 text-xs text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
              >
                {schools.map((s) => (
                  <option key={s.school_id} value={s.school_id}>
                    {s.school_name} · 均线 {s.cutoff_model.total_mean} 分（数一{' '}
                    {s.cutoff_model.single_cutoffs.math1} / 408{' '}
                    {s.cutoff_model.single_cutoffs.cs408}）
                  </option>
                ))}
              </select>
            </div>

            {/* Candidate Background */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#d4aa5c]/90">考生开局底盘</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {HUMAN_BACKGROUNDS.map((bg) => {
                  const active = backgroundId === bg.id;
                  return (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => setBackgroundId(bg.id)}
                      className={`text-left p-2.5 rounded-lg border transition-all ${
                        active
                          ? 'bg-[#d4aa5c]/18 border-[#d4aa5c] text-[#f3ede2]'
                          : 'bg-[#15110d]/80 border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#d4aa5c]">{bg.name}</div>
                      <div className="text-[11px] text-[#f3ede2]/70 mt-1 leading-snug">
                        {bg.tagline}
                      </div>
                      <div className="mt-1.5 text-[10px] font-mono text-[#f3ede2]/60">
                        SAN {bg.startingSan} · 健康 {bg.startingHealth}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Year Difficulty */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#d4aa5c]/90">年份命题难度</div>
              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTY_OPTIONS.map((opt) => {
                  const active = yearDifficulty === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setYearDifficulty(opt.id)}
                      className={`text-left px-2.5 py-2 rounded-lg border transition-colors ${
                        active
                          ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#f3ede2]'
                          : 'bg-[#15110d]/80 border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:border-[#d4aa5c]/45'
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div className="text-[10px] text-[#f3ede2]/65 mt-0.5 leading-snug">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (selectedSchool) {
                  onStartNewHumanGame({
                    school: selectedSchool,
                    yearDifficulty,
                    backgroundId,
                  });
                }
              }}
              className="w-full py-2.5 rounded-lg bg-[#d4aa5c] hover:bg-[#e3bc70] text-[#0d0a08] font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg"
            >
              <Play className="w-4 h-4 fill-[#0d0a08]" />
              <span>开始 40 周个人考研之旅</span>
            </button>
          </div>

          {/* Secondary: AI Broadcast Studio + Quick Codex Access (2 cols) */}
          <div className="lg:col-span-2 flex flex-col gap-4">
            <div className="spire-panel rounded-xl p-5 border-[#d4aa5c]/30 flex-1 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <h2 className="text-base font-bold text-[#f3ede2] flex items-center gap-2">
                  <Tv className="w-4 h-4 text-[#d4aa5c]" />
                  <span>AI 实况演播室（观战回放）</span>
                </h2>
                <p className="text-xs text-[#f3ede2]/70 leading-relaxed">
                  观看稳健派、激进派、赌狗派 AI 跑完 40 周 11408 完整推演，支持多流派同台对比、FSRS 知识星图、What-If 参谋与战报导出。
                </p>
              </div>
              <button
                type="button"
                onClick={onEnterAiStudio}
                className="w-full py-2.5 rounded-lg bg-[#1d1711] hover:bg-[#2a2118] border border-[#d4aa5c]/50 text-[#d4aa5c] font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Tv className="w-4 h-4" />
                <span>进入 AI 实况演播室</span>
              </button>
            </div>

            {/* Codex Quick Launchers */}
            <div className="spire-panel rounded-xl p-4 border-[#d4aa5c]/30 space-y-2.5">
              <div className="text-xs font-semibold text-[#d4aa5c]">考研图鉴与攻略资料库</div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenCodex('events')}
                  className="w-full px-3 py-2 rounded-lg bg-[#15110d] hover:bg-[#221b15] border border-[#d4aa5c]/30 text-left flex items-center justify-between text-xs text-[#f3ede2] transition-colors"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <BookOpen className="w-4 h-4 text-[#d4aa5c]" />
                    <span>事件池图鉴（40+ 时期事件与概率机制）</span>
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

import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  Calendar,
  Compass,
  GraduationCap,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  classifyEventPolarity,
  evaluateSchoolsForCandidate,
  FIXED_ONBOARDING_EVENTS,
  getPredictedSchoolCutoff,
  getSchoolRegionalBias,
  type EventPolarity,
  type HumanGameState,
} from '../../lib/humanGameEngine';
import type {
  ExamYearDifficulty,
  KaoyanResourceCategory,
  KaoyanResourceTier,
  KaoyanRoutesAndResourcesCatalog,
  RandomEventDef,
  SchoolCutoff,
  Subject,
} from '../../types/schema';

export type CodexTabId = 'events' | 'routes' | 'resources' | 'schools';

export interface CodexModalProps {
  initialTab?: CodexTabId;
  events: RandomEventDef[];
  kaoyanGuide?: KaoyanRoutesAndResourcesCatalog | null;
  schools?: SchoolCutoff[];
  liveGame?: HumanGameState | null;
  encounteredEventIds?: string[];
  onClose: () => void;
}

const POLARITY_META: Record<
  EventPolarity,
  { label: string; badgeClass: string; effectNote: string }
> = {
  negative: {
    label: '负面/高压',
    badgeClass: 'bg-red-950/70 text-red-200 border-red-500/40',
    effectNote: '低 SAN / 低健康时刷出概率显著上升；度过后触发情绪缓冲回复 SAN',
  },
  low_yield: {
    label: '低收益/分心',
    badgeClass: 'bg-amber-950/70 text-amber-200 border-amber-500/40',
    effectNote: '低 SAN / 低健康时更易触发；止损休整可稳住心态',
  },
  neutral: {
    label: '常规抉择',
    badgeClass: 'bg-stone-900/80 text-[#f3ede2]/80 border-[#d4aa5c]/30',
    effectNote: '按时期权重平稳触发',
  },
  positive: {
    label: '增益/机遇',
    badgeClass: 'bg-emerald-950/70 text-emerald-200 border-emerald-500/40',
    effectNote: '高 SAN / 健康状态更易把握正向收益',
  },
};

const TIER_META: Record<
  KaoyanResourceTier,
  { label: string; badgeClass: string }
> = {
  T0: {
    label: 'T0 · 必入神作',
    badgeClass: 'bg-[#d4aa5c]/25 text-[#f7d88b] border-[#d4aa5c]',
  },
  T1: {
    label: 'T1 · 主流强推',
    badgeClass: 'bg-emerald-950/70 text-emerald-200 border-emerald-500/50',
  },
  T2: {
    label: 'T2 · 特定人群',
    badgeClass: 'bg-sky-950/70 text-sky-200 border-sky-500/45',
  },
  T3: {
    label: 'T3 · 慎选避坑',
    badgeClass: 'bg-red-950/70 text-red-200 border-red-500/45',
  },
};

const SUBJECT_LABELS: Record<Subject, string> = {
  math1: '数学一',
  cs408: '计算机 408',
  eng1: '英语一',
  politics: '政治',
};

const CATEGORY_LABELS: Record<KaoyanResourceCategory, string> = {
  video_course: '视频课',
  textbook: '教材/讲义',
  problem_set: '习题集',
  mock_paper: '模拟卷',
};

export const CodexModal: React.FC<CodexModalProps> = ({
  initialTab = 'events',
  events,
  kaoyanGuide,
  schools = [],
  liveGame = null,
  encounteredEventIds = [],
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<CodexTabId>(initialTab);
  const [searchText, setSearchText] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('all');
  const [selectedPolarity, setSelectedPolarity] = useState<string>('all');
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedTier, setSelectedTier] = useState<string>('all');

  const [schoolTierFilter, setSchoolTierFilter] = useState<string>('all');
  const [schoolZoneFilter, setSchoolZoneFilter] = useState<string>('all');
  const [schoolDiffPreview, setSchoolDiffPreview] = useState<ExamYearDifficulty>(
    liveGame?.yearDifficulty ?? 'normal'
  );

  const encounteredSet = useMemo(() => new Set(encounteredEventIds), [encounteredEventIds]);

  const allEvents = useMemo<RandomEventDef[]>(() => {
    const onboarding: RandomEventDef[] = [
      FIXED_ONBOARDING_EVENTS[1],
      FIXED_ONBOARDING_EVENTS[2],
      {
        event_id: 'evt_onboard_w3_route_choice',
        title: '考研信息搜集③ · 学长学姐路线定轨',
        act: 'act1_foundation',
        min_week: 3,
        max_week: 3,
        period_id: 'p0_onboarding_intel',
        period_label: '3月下旬 · 考研流派定轨（固定）',
        calendar_month: '3月下旬',
        event_tier: 'milestone',
        weight: 5,
        condition_hint: '第3周固定触发：从6大真实考研流派中选择全年路线（如蓝基础·红强化派）',
        description:
          '结合前两周搜集的院校情报与名师试听体验，参考上岸学长学姐路线，正式选定你的 11408 备考流派。',
        tags: ['onboarding', 'route_choice'],
        choices: [],
      },
    ];
    return [...onboarding, ...events];
  }, [events]);

  const periodOptions = useMemo(() => {
    const map = new Map<string, string>();
    allEvents.forEach((ev) => {
      const pid = ev.period_id ?? 'other';
      const plabel = ev.period_label ?? '通用时期';
      if (!map.has(pid)) map.set(pid, plabel);
    });
    return Array.from(map.entries());
  }, [allEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allEvents.filter((ev) => {
      if (selectedPeriod !== 'all' && (ev.period_id ?? 'other') !== selectedPeriod) {
        return false;
      }
      if (selectedPolarity !== 'all' && classifyEventPolarity(ev) !== selectedPolarity) {
        return false;
      }
      if (q) {
        const hay = `${ev.title} ${ev.description} ${ev.period_label ?? ''} ${ev.calendar_month ?? ''} ${(ev.tags ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allEvents, selectedPeriod, selectedPolarity, searchText]);

  const routes = kaoyanGuide?.routes ?? [];
  const resources = kaoyanGuide?.resources ?? [];

  const resourceMap = useMemo(() => {
    const m = new Map<string, string>();
    resources.forEach((r) => m.set(r.resource_id, `${r.name} (${r.tier})`));
    return m;
  }, [resources]);

  const filteredResources = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return resources.filter((res) => {
      if (selectedSubject !== 'all' && res.subject !== selectedSubject) return false;
      if (selectedCategory !== 'all' && res.category !== selectedCategory) return false;
      if (selectedTier !== 'all' && res.tier !== selectedTier) return false;
      if (q) {
        const hay = `${res.name} ${res.author} ${res.tier_reason} ${res.knowledge_covered.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resources, selectedSubject, selectedCategory, selectedTier, searchText]);

  const sortedSchools = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return [...schools]
      .sort((a, b) => (a.cs_rank ?? 99) - (b.cs_rank ?? 99))
      .filter((s) => {
        if (schoolTierFilter !== 'all' && s.tier !== schoolTierFilter) return false;
        const zone = getSchoolRegionalBias(s).zone;
        if (schoolZoneFilter !== 'all' && zone !== schoolZoneFilter) return false;
        if (q) {
          const hay = `${s.school_name} ${s.province ?? ''} ${s.tier} ${s.competition_note ?? ''} ${s.grading_zone_label ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [schools, searchText, schoolTierFilter, schoolZoneFilter]);

  const liveEvalMap = useMemo(() => {
    const m = new Map<string, ReturnType<typeof evaluateSchoolsForCandidate>[number]>();
    if (!liveGame || schools.length === 0) return m;
    const evals = evaluateSchoolsForCandidate(
      { ...liveGame, yearDifficulty: schoolDiffPreview },
      schools
    );
    evals.forEach((ev) => m.set(ev.school.school_id, ev));
    return m;
  }, [liveGame, schools, schoolDiffPreview]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#0d0a08]/80 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="考研图鉴与资料评级"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1100px] h-[min(88vh,790px)] spire-panel rounded-xl border-[#d4aa5c]/45 flex flex-col overflow-hidden shadow-2xl text-[#f3ede2]"
      >
        {/* Header + Tabs */}
        <div className="px-4 py-3 border-b border-[#d4aa5c]/25 bg-[#120e0a]/95 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab('events')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                activeTab === 'events'
                  ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#d4aa5c]'
                  : 'bg-[#18130e] border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:text-[#f3ede2]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>事件池图鉴 ({allEvents.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('schools')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                activeTab === 'schools'
                  ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#d4aa5c]'
                  : 'bg-[#18130e] border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:text-[#f3ede2]'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>院校排名与分数线预测 ({schools.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('routes')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                activeTab === 'routes'
                  ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#d4aa5c]'
                  : 'bg-[#18130e] border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:text-[#f3ede2]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>考研流派路线 ({routes.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('resources')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                activeTab === 'resources'
                  ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#d4aa5c]'
                  : 'bg-[#18130e] border-[#d4aa5c]/20 text-[#f3ede2]/75 hover:text-[#f3ede2]'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>视频课/教材/习题评级 ({resources.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭图鉴"
            className="p-1.5 rounded-lg hover:bg-[#241d16] text-[#f3ede2]/75 hover:text-[#f3ede2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab 1: Event Pool Compendium */}
        {activeTab === 'events' && (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Filters */}
            <div className="px-4 py-2.5 border-b border-[#d4aa5c]/15 bg-[#15110d]/85 flex items-center gap-2 flex-wrap text-xs">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-[#d4aa5c]/70 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="搜索事件标题、月份或关键词..."
                  className="w-full bg-[#0d0a08] border border-[#d4aa5c]/25 rounded-md pl-8 pr-3 py-1.5 text-xs text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
                />
              </div>

              <select
                aria-label="按出现时期筛选事件"
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="bg-[#0d0a08] border border-[#d4aa5c]/25 rounded-md px-2.5 py-1.5 text-xs text-[#f3ede2]"
              >
                <option value="all">全部时期 ({periodOptions.length})</option>
                {periodOptions.map(([pid, label]) => (
                  <option key={pid} value={pid}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="按事件倾向筛选"
                value={selectedPolarity}
                onChange={(e) => setSelectedPolarity(e.target.value)}
                className="bg-[#0d0a08] border border-[#d4aa5c]/25 rounded-md px-2.5 py-1.5 text-xs text-[#f3ede2]"
              >
                <option value="all">全部倾向</option>
                <option value="negative">负面/高压（低SAN/健康易刷）</option>
                <option value="low_yield">低收益/分心</option>
                <option value="neutral">常规抉择</option>
                <option value="positive">增益/机遇</option>
              </select>
            </div>

            {/* Event List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {filteredEvents.map((ev) => {
                const polarity = classifyEventPolarity(ev);
                const pMeta = POLARITY_META[polarity];
                const isExpanded = expandedEventId === ev.event_id;
                const seen = encounteredSet.has(ev.event_id);

                return (
                  <div
                    key={ev.event_id}
                    className="rounded-lg bg-[#15110d]/90 border border-[#d4aa5c]/25 p-3.5 hover:border-[#d4aa5c]/50 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-[#f3ede2]">{ev.title}</span>
                          {ev.event_tier === 'milestone' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#d4aa5c]/20 text-[#d4aa5c] border border-[#d4aa5c]/45">
                              ★ 关键节点
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${pMeta.badgeClass}`}
                          >
                            {pMeta.label}
                          </span>
                          {seen && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                              本局已触发 ✓
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-[#d4aa5c]/85 font-mono flex-wrap">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            <span>{ev.period_label ?? '通用时期'}</span>
                          </span>
                          {ev.calendar_month && <span>· {ev.calendar_month}</span>}
                          <span>
                            · 窗口 W{String(ev.min_week ?? 1).padStart(2, '0')}–W
                            {String(ev.max_week ?? 40).padStart(2, '0')}
                          </span>
                        </div>
                      </div>

                      {ev.choices.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedEventId(isExpanded ? null : ev.event_id)
                          }
                          className="text-[11px] px-2.5 py-1 rounded bg-[#211a13] hover:bg-[#2d231a] border border-[#d4aa5c]/30 text-[#d4aa5c]"
                        >
                          {isExpanded ? '收起选项 ▲' : `查看 ${ev.choices.length} 个选项 ▼`}
                        </button>
                      )}
                    </div>

                    <p className="mt-2 text-xs text-[#f3ede2]/80 leading-relaxed">
                      {ev.description}
                    </p>

                    <div className="mt-2 flex items-center justify-between gap-2 flex-wrap text-[11px] text-[#f3ede2]/60">
                      <span>{ev.condition_hint ?? pMeta.effectNote}</span>
                      {(polarity === 'negative' || polarity === 'low_yield') && (
                        <span className="text-amber-300/85">
                          ⚡ 受 SAN/健康 概率加成 · 结束后可回复 SAN
                        </span>
                      )}
                    </div>

                    {isExpanded && ev.choices.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-[#d4aa5c]/15 grid grid-cols-1 md:grid-cols-3 gap-2">
                        {ev.choices.map((ch) => (
                          <div
                            key={ch.choice_id}
                            className="rounded-md bg-[#0e0b09] border border-[#d4aa5c]/20 p-2.5 space-y-1"
                          >
                            <div className="text-xs font-semibold text-[#d4aa5c]">
                              {ch.label}
                            </div>
                            <div className="text-[11px] text-[#f3ede2]/70 leading-snug">
                              {ch.description}
                            </div>
                            <div className="pt-1 flex flex-wrap gap-1 text-[10px] font-mono">
                              {ch.san_delta ? (
                                <span
                                  className={`px-1.5 py-0.5 rounded ${
                                    ch.san_delta > 0
                                      ? 'bg-emerald-950/70 text-emerald-300'
                                      : 'bg-red-950/70 text-red-300'
                                  }`}
                                >
                                  SAN {ch.san_delta > 0 ? '+' : ''}
                                  {ch.san_delta}
                                </span>
                              ) : null}
                              {ch.hours_delta ? (
                                <span className="px-1.5 py-0.5 rounded bg-stone-900 text-[#f3ede2]/80">
                                  工时 {ch.hours_delta > 0 ? '+' : ''}
                                  {ch.hours_delta}h
                                </span>
                              ) : null}
                              {ch.fatigue_delta ? (
                                <span className="px-1.5 py-0.5 rounded bg-stone-900 text-amber-200/85">
                                  疲劳 {ch.fatigue_delta > 0 ? '+' : ''}
                                  {ch.fatigue_delta}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 2: Kaoyan Study Routes */}
        {activeTab === 'routes' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
            <div className="rounded-lg bg-[#1a140e]/90 border border-[#d4aa5c]/30 px-3.5 py-2.5 text-xs text-[#f3ede2]/80 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#d4aa5c] shrink-0" />
              <span>
                {kaoyanGuide?.updated_note ??
                  '基于真实 11408 考研社区共识整理的 6 大备考流派，在个人游玩第 3 周定轨时可直接选用。'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {routes.map((rt) => (
                <div
                  key={rt.route_id}
                  className="rounded-xl bg-[#15110d]/95 border border-[#d4aa5c]/30 p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#d4aa5c]">{rt.name}</h3>
                      <div className="text-xs text-[#f3ede2]/80 mt-0.5">{rt.tagline}</div>
                    </div>
                    <span className="shrink-0 px-2 py-0.5 rounded text-[10px] font-mono bg-[#241c14] border border-[#d4aa5c]/40 text-[#d4aa5c]">
                      {rt.short_label}
                    </span>
                  </div>

                  <blockquote className="text-[11px] italic text-[#f3ede2]/75 bg-[#0e0b09] border-l-2 border-[#d4aa5c]/60 px-2.5 py-1.5 rounded-r">
                    “{rt.senior_quote}”
                  </blockquote>

                  <div className="text-[11px] text-emerald-300 font-mono bg-emerald-950/35 border border-emerald-500/25 rounded px-2.5 py-1.5">
                    局内加成：{rt.gameplay_modifiers.summary}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="space-y-1">
                      <div className="font-semibold text-emerald-300">优势</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[#f3ede2]/75">
                        {rt.pros.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-1">
                      <div className="font-semibold text-red-300">短板/风险</div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[#f3ede2]/75">
                        {rt.cons.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="text-[11px] space-y-1 pt-2 border-t border-[#d4aa5c]/15 text-[#f3ede2]/75">
                    <div>
                      <span className="text-[#d4aa5c] font-semibold">基础期：</span>
                      {rt.stage_plan.foundation}
                    </div>
                    <div>
                      <span className="text-[#d4aa5c] font-semibold">强化期：</span>
                      {rt.stage_plan.reinforcement}
                    </div>
                    <div>
                      <span className="text-[#d4aa5c] font-semibold">冲刺期：</span>
                      {rt.stage_plan.sprint}
                    </div>
                  </div>

                  {rt.recommended_resource_ids.length > 0 && (
                    <div className="pt-2 border-t border-[#d4aa5c]/15 flex flex-wrap gap-1">
                      {rt.recommended_resource_ids.slice(0, 6).map((rid) => (
                        <button
                          key={rid}
                          type="button"
                          onClick={() => {
                            setActiveTab('resources');
                            setSearchText('');
                          }}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-[#211a13] hover:bg-[#2d231a] border border-[#d4aa5c]/25 text-[#f3ede2]/80"
                        >
                          {resourceMap.get(rid) ?? rid}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 3: Resources Tier Guide */}
        {activeTab === 'resources' && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-4 py-2.5 border-b border-[#d4aa5c]/15 bg-[#15110d]/85 flex items-center gap-2 flex-wrap text-xs">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="w-3.5 h-3.5 text-[#d4aa5c]/70 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="搜索名师、教材、习题或知识点..."
                  className="w-full bg-[#0d0a08] border border-[#d4aa5c]/25 rounded-md pl-8 pr-3 py-1.5 text-xs text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
                />
              </div>

              <select
                aria-label="按科目筛选资料"
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="bg-[#0d0a08] border border-[#d4aa5c]/25 rounded-md px-2.5 py-1.5 text-xs text-[#f3ede2]"
              >
                <option value="all">全部科目</option>
                <option value="math1">数学一</option>
                <option value="cs408">计算机 408</option>
                <option value="eng1">英语一</option>
                <option value="politics">政治</option>
              </select>

              <select
                aria-label="按类型筛选资料"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="bg-[#0d0a08] border border-[#d4aa5c]/25 rounded-md px-2.5 py-1.5 text-xs text-[#f3ede2]"
              >
                <option value="all">全部类型</option>
                <option value="video_course">视频课</option>
                <option value="textbook">教材/讲义</option>
                <option value="problem_set">习题集</option>
                <option value="mock_paper">模拟卷</option>
              </select>

              <select
                aria-label="按评级筛选资料"
                value={selectedTier}
                onChange={(e) => setSelectedTier(e.target.value)}
                className="bg-[#0d0a08] border border-[#d4aa5c]/25 rounded-md px-2.5 py-1.5 text-xs text-[#f3ede2]"
              >
                <option value="all">全部等级 (T0–T3)</option>
                <option value="T0">T0 必入神作</option>
                <option value="T1">T1 主流强推</option>
                <option value="T2">T2 特定人群</option>
                <option value="T3">T3 慎选避坑</option>
              </select>
            </div>

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-3 content-start">
              {filteredResources.map((res) => {
                const tMeta = TIER_META[res.tier];
                return (
                  <div
                    key={res.resource_id}
                    className="rounded-lg bg-[#15110d]/95 border border-[#d4aa5c]/25 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-[#f3ede2]">{res.name}</div>
                        <div className="text-[11px] text-[#f3ede2]/65 mt-0.5">
                          {res.author} · {SUBJECT_LABELS[res.subject]} ·{' '}
                          {CATEGORY_LABELS[res.category]} · {res.stage} · 约{' '}
                          {res.recommended_hours}h
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold border ${tMeta.badgeClass}`}
                      >
                        {tMeta.label}
                      </span>
                    </div>

                    <div className="text-xs text-[#d4aa5c]/90">{res.tier_reason}</div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <div className="font-semibold text-emerald-300 mb-0.5">优点</div>
                        <ul className="list-disc pl-3.5 space-y-0.5 text-[#f3ede2]/75">
                          {res.pros.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div className="font-semibold text-red-300 mb-0.5">缺点/避坑</div>
                        <ul className="list-disc pl-3.5 space-y-0.5 text-[#f3ede2]/75">
                          {res.cons.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="pt-1.5 border-t border-[#d4aa5c]/15 flex flex-wrap gap-1">
                      {res.knowledge_covered.map((k, i) => (
                        <span
                          key={i}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-[#0e0b09] border border-[#d4aa5c]/20 text-[#f3ede2]/75"
                        >
                          {k}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 4: 11408 Schools Ranking & Regional Grading / Cutoff Prediction */}
        {activeTab === 'schools' && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-4 py-2.5 border-b border-[#d4aa5c]/15 bg-[#15110d]/85 flex items-center gap-2 flex-wrap text-xs">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="w-3.5 h-3.5 text-[#d4aa5c]/70 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="搜索院校名称、省份或关键词..."
                  className="w-full bg-[#0d0a08] border border-[#d4aa5c]/25 rounded-md pl-8 pr-3 py-1.5 text-xs text-[#f3ede2] outline-none focus:border-[#d4aa5c]"
                />
              </div>

              <select
                aria-label="按院校层次筛选"
                value={schoolTierFilter}
                onChange={(e) => setSchoolTierFilter(e.target.value)}
                className="bg-[#0d0a08] border border-[#d4aa5c]/25 rounded-md px-2.5 py-1.5 text-xs text-[#f3ede2]"
              >
                <option value="all">全部层次</option>
                <option value="C9">C9 顶尖名校</option>
                <option value="985">985 强校</option>
                <option value="211">211 CS强校</option>
                <option value="双非强校">热门双非强校</option>
              </select>

              <select
                aria-label="按压分区筛选"
                value={schoolZoneFilter}
                onChange={(e) => setSchoolZoneFilter(e.target.value)}
                className="bg-[#0d0a08] border border-[#d4aa5c]/25 rounded-md px-2.5 py-1.5 text-xs text-[#f3ede2]"
              >
                <option value="all">全部阅卷区（旱/中/水）</option>
                <option value="drought">大旱区（京沪浙苏川·压分严）</option>
                <option value="moderate">适中区（鄂粤陕黑皖湘闽）</option>
                <option value="lenient">水区（甘吉等·给分宽松）</option>
              </select>

              <select
                aria-label="切换年份难度预测线"
                value={schoolDiffPreview}
                onChange={(e) => setSchoolDiffPreview(e.target.value as ExamYearDifficulty)}
                className="bg-[#0d0a08] border border-[#d4aa5c]/40 rounded-md px-2.5 py-1.5 text-xs text-[#d4aa5c] font-semibold"
              >
                <option value="normal">预测线：奇数年·常规</option>
                <option value="hard">预测线：偶数年·偏难</option>
                <option value="easy">预测线：偏易年·高线</option>
              </select>
            </div>

            <div className="px-4 py-1.5 bg-[#1a140e]/85 border-b border-[#d4aa5c]/15 text-[11px] text-[#f3ede2]/75 flex items-center justify-between gap-2 flex-wrap">
              <span>
                说明：北京/上海/浙江/江苏/四川等大旱区在英语一主观题与政治大题普遍压分；西北/东北水区主观题给分偏松。10 月正式报名（W29）前初始院校仅作梦想目标，可随时对比改报。
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#d4aa5c]/25 text-[#d4aa5c]/90 text-[11px]">
                      <th className="py-2 px-2">排名</th>
                      <th className="py-2 px-2">院校 / 学科评估</th>
                      <th className="py-2 px-2">区域压分尺度（英一 / 政治）</th>
                      <th className="py-2 px-2 text-right">预测复试线</th>
                      <th className="py-2 px-2 text-right">单科线 (数/408/英/政)</th>
                      {liveGame && <th className="py-2 px-2 text-right">你的实时预测</th>}
                      <th className="py-2 px-2">趋势与竞争特点</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d4aa5c]/12">
                    {sortedSchools.map((sc) => {
                      const bias = getSchoolRegionalBias(sc);
                      const predicted = getPredictedSchoolCutoff(sc, schoolDiffPreview);
                      const liveEval = liveEvalMap.get(sc.school_id);
                      const zoneBadgeClass =
                        bias.zone === 'drought'
                          ? 'bg-red-950/70 text-red-200 border-red-500/40'
                          : bias.zone === 'lenient'
                            ? 'bg-emerald-950/70 text-emerald-200 border-emerald-500/40'
                            : 'bg-stone-900 text-[#f3ede2]/80 border-[#d4aa5c]/25';

                      return (
                        <tr key={sc.school_id} className="hover:bg-[#1b150f]/80 transition-colors">
                          <td className="py-2.5 px-2 font-mono font-bold text-[#d4aa5c] whitespace-nowrap">
                            #{sc.cs_rank ?? '-'}
                          </td>
                          <td className="py-2.5 px-2">
                            <div className="font-bold text-[#f3ede2]">{sc.school_name}</div>
                            <div className="text-[10px] text-[#f3ede2]/65 mt-0.5 flex items-center gap-1.5">
                              <span className="px-1.5 py-0.2 rounded bg-[#241c14] border border-[#d4aa5c]/30 text-[#d4aa5c]">
                                {sc.tier}
                              </span>
                              {sc.discipline_grade && (
                                <span className="font-mono text-sky-300">评估 {sc.discipline_grade}</span>
                              )}
                              {sc.reexam_ratio && <span>差额 {sc.reexam_ratio}</span>}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold ${zoneBadgeClass}`}
                            >
                              {bias.zoneLabel}
                            </span>
                            <div className="font-mono text-[10px] text-[#f3ede2]/70 mt-0.5">
                              英 {bias.eng1Bias >= 0 ? '+' : ''}
                              {bias.eng1Bias.toFixed(1)} · 政 {bias.politicsBias >= 0 ? '+' : ''}
                              {bias.politicsBias.toFixed(1)}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono whitespace-nowrap">
                            <div className="text-sm font-black text-[#d4aa5c]">{predicted}</div>
                            <div className="text-[10px] text-[#f3ede2]/55">
                              均线 {sc.cutoff_model.total_mean}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-[11px] text-[#f3ede2]/80 whitespace-nowrap">
                            {sc.cutoff_model.single_cutoffs.math1}/
                            {sc.cutoff_model.single_cutoffs.cs408}/
                            {sc.cutoff_model.single_cutoffs.eng1}/
                            {sc.cutoff_model.single_cutoffs.politics}
                          </td>
                          {liveGame && (
                            <td className="py-2.5 px-2 text-right font-mono whitespace-nowrap">
                              {liveEval ? (
                                <>
                                  <div
                                    className={`font-bold ${
                                      liveEval.winRate >= 0.65
                                        ? 'text-emerald-300'
                                        : liveEval.winRate >= 0.4
                                          ? 'text-[#d4aa5c]'
                                          : 'text-red-300'
                                    }`}
                                  >
                                    {(liveEval.winRate * 100).toFixed(0)}% · {liveEval.recommendationTag}
                                  </div>
                                  <div className="text-[10px] text-[#f3ede2]/65">
                                    估分 {liveEval.projectedP50.toFixed(0)} ({liveEval.margin >= 0 ? '+' : ''}
                                    {liveEval.margin.toFixed(0)})
                                  </div>
                                </>
                              ) : (
                                '-'
                              )}
                            </td>
                          )}
                          <td className="py-2.5 px-2 text-[11px] text-[#f3ede2]/75 max-w-[240px]">
                            {sc.trend_tag && (
                              <span className="inline-block mr-1.5 px-1.5 py-0.2 rounded bg-[#d4aa5c]/15 text-[#d4aa5c] text-[10px]">
                                {sc.trend_tag}
                              </span>
                            )}
                            <span>{sc.competition_note ?? '参考近三年复试分数线波动'}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

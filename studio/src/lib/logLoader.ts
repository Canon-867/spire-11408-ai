import type {
  Act,
  Archetype,
  CompactMonteCarlo,
  CompactRunLog,
  FinalExamBundle,
  FullKnowledgeCard,
  KaoyanRoutesAndResourcesCatalog,
  KnowledgeNode,
  Math1RoutesCatalog,
  MockExamRecord,
  NodeStateTuple,
  RandomEventDef,
  RunLogSummary,
  RunManifest,
  RunManifestEntry,
  SchoolCutoff,
  StaticCatalogsBundle,
  Subject,
  WeekEventRecord,
  WeekRunRecord,
} from '../types/schema';

const SUBJECTS: Subject[] = ['math1', 'cs408', 'eng1', 'politics'];

const FALLBACK_SCHOOLS: SchoolCutoff[] = [
  {
    school_id: 'zju_cs_11408',
    school_name: '浙江大学（计算机科学与技术 / 11408）',
    tier: 'C9',
    history: [
      {
        year: 2023,
        total_cutoff: 374,
        single_cutoffs: { politics: 55, eng1: 55, math1: 85, cs408: 85 },
      },
      {
        year: 2024,
        total_cutoff: 370,
        single_cutoffs: { politics: 55, eng1: 55, math1: 85, cs408: 85 },
      },
      {
        year: 2025,
        total_cutoff: 372,
        single_cutoffs: { politics: 55, eng1: 55, math1: 85, cs408: 85 },
      },
    ],
    cutoff_model: {
      total_mean: 372,
      total_std: 8.5,
      single_cutoffs: { politics: 55, eng1: 55, math1: 85, cs408: 85 },
    },
  },
  {
    school_id: 'sjtu_cs_11408',
    school_name: '上海交通大学（计算机科学与技术 / 11408）',
    tier: 'C9',
    history: [
      {
        year: 2025,
        total_cutoff: 372,
        single_cutoffs: { politics: 55, eng1: 55, math1: 90, cs408: 90 },
      },
    ],
    cutoff_model: {
      total_mean: 375,
      total_std: 8.5,
      single_cutoffs: { politics: 55, eng1: 55, math1: 90, cs408: 90 },
    },
  },
  {
    school_id: 'hust_cs_11408',
    school_name: '华中科技大学（计算机科学与技术 / 11408）',
    tier: '985',
    history: [
      {
        year: 2025,
        total_cutoff: 348,
        single_cutoffs: { politics: 50, eng1: 50, math1: 80, cs408: 80 },
      },
    ],
    cutoff_model: {
      total_mean: 348,
      total_std: 9.0,
      single_cutoffs: { politics: 50, eng1: 50, math1: 80, cs408: 80 },
    },
  },
];

const DEFAULT_MANIFEST_ENTRIES: RunManifestEntry[] = [
  {
    run_id: 'run_steady_red_zju_cs_11408_s2026',
    filename: 'run_steady_red_zju_cs_11408_s2026.run_log.json',
    url: '/data/runs/run_steady_red_zju_cs_11408_s2026.run_log.json',
    schema_version: '0.2.0',
    profile_id: 'steady_red',
    profile_name: '稳健派 · 武忠祥红开',
    archetype: 'steady',
    target_school_id: 'zju_cs_11408',
    target_school_name: '浙江大学（计算机科学与技术 / 11408）',
    seed: 2026,
    admitted: true,
    final_total_score: 418.9,
    pre_exam_win_rate: 0.9034,
  },
  {
    run_id: 'run_red_to_hybrid_zju_cs_11408_s2026',
    filename: 'run_red_to_hybrid_zju_cs_11408_s2026.run_log.json',
    url: '/data/runs/run_red_to_hybrid_zju_cs_11408_s2026.run_log.json',
    schema_version: '0.2.0',
    profile_id: 'red_to_hybrid',
    profile_name: '实战派 · 武基张强混搭流',
    archetype: 'steady',
    target_school_id: 'zju_cs_11408',
    target_school_name: '浙江大学（计算机科学与技术 / 11408）',
    seed: 2026,
    admitted: true,
    final_total_score: 406.1,
    pre_exam_win_rate: 0.8144,
  },
  {
    run_id: 'run_blue_zhangyu_zju_cs_11408_s2026',
    filename: 'run_blue_zhangyu_zju_cs_11408_s2026.run_log.json',
    url: '/data/runs/run_blue_zhangyu_zju_cs_11408_s2026.run_log.json',
    schema_version: '0.2.0',
    profile_id: 'blue_zhangyu',
    profile_name: '激进派 · 张宇30讲蓝开',
    archetype: 'anxious',
    target_school_id: 'zju_cs_11408',
    target_school_name: '浙江大学（计算机科学与技术 / 11408）',
    seed: 2026,
    admitted: false,
    final_total_score: 365.0,
    pre_exam_win_rate: 0.0532,
  },
  {
    run_id: 'run_gambler_tilt_switch_zju_cs_11408_s2026',
    filename: 'run_gambler_tilt_switch_zju_cs_11408_s2026.run_log.json',
    url: '/data/runs/run_gambler_tilt_switch_zju_cs_11408_s2026.run_log.json',
    schema_version: '0.2.0',
    profile_id: 'gambler_tilt_switch',
    profile_name: '赌狗派 · 蓝开破防转红开',
    archetype: 'gambler',
    target_school_id: 'zju_cs_11408',
    target_school_name: '浙江大学（计算机科学与技术 / 11408）',
    seed: 2026,
    admitted: false,
    final_total_score: 318.6,
    pre_exam_win_rate: 0.0066,
  },
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function normalizeSubjectMap(raw: unknown, defaultVal: number): Record<Subject, number> {
  const rec = isRecord(raw) ? raw : {};
  return {
    math1: asNumber(rec.math1, defaultVal),
    cs408: asNumber(rec.cs408, defaultVal),
    eng1: asNumber(rec.eng1, defaultVal),
    politics: asNumber(rec.politics, defaultVal),
  };
}

function normalizeMonteCarlo(raw: unknown): CompactMonteCarlo {
  const rec = isRecord(raw) ? raw : {};
  const legacyPct = isRecord(rec.total_score_percentiles) ? rec.total_score_percentiles : {};
  return {
    samples: asNumber(rec.samples, 5000),
    win_rate: Math.max(0, Math.min(1, asNumber(rec.win_rate, 0))),
    p10: asNumber(rec.p10, asNumber(legacyPct.p10, 0)),
    p50: asNumber(rec.p50, asNumber(legacyPct.p50, 0)),
    p90: asNumber(rec.p90, asNumber(legacyPct.p90, 0)),
    subject_means: normalizeSubjectMap(rec.subject_means, 0),
    single_pass_rates: normalizeSubjectMap(rec.single_pass_rates, 0),
  };
}

function normalizeNodeStates(
  rawNodeStates: unknown,
  rawCardStates: unknown
): Record<string, NodeStateTuple> {
  const out: Record<string, NodeStateTuple> = {};
  if (isRecord(rawNodeStates)) {
    for (const [nid, val] of Object.entries(rawNodeStates)) {
      if (Array.isArray(val) && val.length >= 4) {
        out[nid] = [
          asNumber(val[0], 0),
          asNumber(val[1], 0),
          asNumber(val[2], 0),
          asNumber(val[3], 0),
        ];
      }
    }
    return out;
  }

  if (Array.isArray(rawCardStates)) {
    for (const item of rawCardStates) {
      if (isRecord(item) && typeof item.card_id === 'string' && item.unlocked) {
        out[item.card_id] = [
          asNumber(item.retrievability, 0),
          asNumber(item.depth, 0.5),
          asNumber(item.proficiency, 0.5),
          asNumber(item.stability_days, 7),
        ];
      }
    }
  }
  return out;
}

function normalizeAct(raw: unknown, week: number): Act {
  if (
    raw === 'act1_foundation' ||
    raw === 'act2_reinforcement' ||
    raw === 'act3_sprint' ||
    raw === 'final_exam'
  ) {
    return raw;
  }
  if (week <= 16) return 'act1_foundation';
  if (week <= 30) return 'act2_reinforcement';
  return 'act3_sprint';
}

function normalizeArchetype(raw: unknown): Archetype {
  if (raw === 'steady' || raw === 'gambler' || raw === 'anxious') {
    return raw;
  }
  return 'steady';
}

function normalizeWeekEvent(rawEvent: unknown, rawEvents: unknown): WeekEventRecord | null {
  const candidate = isRecord(rawEvent)
    ? rawEvent
    : Array.isArray(rawEvents) && isRecord(rawEvents[0])
      ? rawEvents[0]
      : null;
  if (!candidate) return null;
  return {
    ...(candidate as unknown as WeekEventRecord),
    event_id: asString(candidate.event_id, 'random_event'),
    title: asString(candidate.title, '备考随机事件'),
  };
}

/**
 * Parse and strictly validate/normalize a 0.2.0 or 0.3.0 (or 0.1.0 fallback) RunLog JSON string.
 * Throws an Error with clear Chinese diagnostics if malformed.
 */
export function parseAndValidateRunLog(jsonText: string): CompactRunLog {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(
      `JSON 解析失败：${err instanceof Error ? err.message : '文件内容不是有效的 JSON 格式'}`
    );
  }

  if (!isRecord(raw)) {
    throw new Error('RunLog 校验失败：顶层必须为 JSON 对象。');
  }
  if (!Array.isArray(raw.weeks) || raw.weeks.length === 0) {
    throw new Error('RunLog 校验失败：缺少非空的 weeks 周记录数组。');
  }
  if (!isRecord(raw.final_exam)) {
    throw new Error('RunLog 校验失败：缺少 final_exam 终局初试结算对象。');
  }

  const weeks: WeekRunRecord[] = raw.weeks
    .map((item, idx): WeekRunRecord => {
      if (!isRecord(item)) {
        throw new Error(`RunLog 校验失败：weeks[${idx}] 不是有效对象。`);
      }
      const weekNum = asNumber(item.week, idx + 1);
      if (!isRecord(item.monte_carlo)) {
        throw new Error(`RunLog 校验失败：W${weekNum} 缺少 monte_carlo 胜率快照。`);
      }
      const nodeStates = normalizeNodeStates(item.node_states, item.card_states);
      const unlockedVals = Object.values(nodeStates);
      const computedMeanR =
        unlockedVals.length > 0
          ? unlockedVals.reduce((acc, tup) => acc + tup[0], 0) / unlockedVals.length
          : 0;

      const eventObj = normalizeWeekEvent(item.event, item.events);
      const eventsList = Array.isArray(item.events)
        ? (item.events.filter(isRecord) as unknown as WeekEventRecord[])
        : eventObj
          ? [eventObj]
          : undefined;

      return {
        week: weekNum,
        act: normalizeAct(item.act, weekNum),
        active_math1_route: asString(
          item.active_math1_route,
          asString(raw.initial_math1_route, 'math1_red_wuzhongxiang')
        ),
        hours_allocated: asNumber(item.hours_allocated, 60),
        hours_cumulative: asNumber(item.hours_cumulative, weekNum * 60),
        san: asNumber(item.san, 80),
        fatigue: asNumber(item.fatigue, 20),
        unlocked_count: asNumber(item.unlocked_count, unlockedVals.length),
        mean_r_unlocked: asNumber(item.mean_r_unlocked, Number(computedMeanR.toFixed(3))),
        actions: Array.isArray(item.actions)
          ? item.actions.filter(isRecord).map((a) => ({
              action_type: asString(a.action_type, 'learn_new'),
              target_id: typeof a.target_id === 'string' ? a.target_id : typeof a.card_id === 'string' ? a.card_id : null,
              hours: asNumber(a.hours, 0),
              note: asString(a.note, ''),
              subject: typeof a.subject === 'string' ? (a.subject as Subject) : undefined,
            }))
          : [],
        route_switch: isRecord(item.route_switch)
          ? {
              week: asNumber(item.route_switch.week, weekNum),
              from_route: asString(item.route_switch.from_route, ''),
              to_route: asString(item.route_switch.to_route, ''),
              efficiency_multiplier: asNumber(item.route_switch.efficiency_multiplier, 0.9),
              reason: asString(item.route_switch.reason, ''),
            }
          : null,
        event: eventObj,
        events: eventsList,
        monologue: asString(item.monologue, `第 ${weekNum} 周按计划推进。`),
        node_states: nodeStates,
        mock_exam: isRecord(item.mock_exam) ? (item.mock_exam as unknown as MockExamRecord) : null,
        monte_carlo: normalizeMonteCarlo(item.monte_carlo),
      };
    })
    .sort((a, b) => a.week - b.week);

  const rawFinal = raw.final_exam;
  const legacySchool = isRecord(raw.target_school) ? raw.target_school : null;
  const targetSchoolId = asString(
    raw.target_school_id,
    legacySchool ? asString(legacySchool.school_id, 'zju_cs_11408') : 'zju_cs_11408'
  );
  const targetSchoolName = asString(
    raw.target_school_name,
    legacySchool ? asString(legacySchool.school_name, '浙江大学（计算机科学与技术 / 11408）') : targetSchoolId
  );

  const subjectScores = normalizeSubjectMap(rawFinal.subject_scores, 0);
  const singleCutoffs = normalizeSubjectMap(rawFinal.single_cutoffs, 55);
  const totalScore = asNumber(
    rawFinal.total_score,
    subjectScores.math1 + subjectScores.cs408 + subjectScores.eng1 + subjectScores.politics
  );

  const finalExam: FinalExamBundle = {
    subject_scores: subjectScores,
    total_score: totalScore,
    single_cutoffs: singleCutoffs,
    target_total_cutoff: asNumber(rawFinal.target_total_cutoff, 372),
    passed_single_cutoffs:
      typeof rawFinal.passed_single_cutoffs === 'boolean' ? rawFinal.passed_single_cutoffs : true,
    admitted: Boolean(rawFinal.admitted),
    math1_trace: isRecord(rawFinal.math1_trace)
      ? (rawFinal.math1_trace as unknown as FinalExamBundle['math1_trace'])
      : {
          exam_id: '2026_math1_final',
          subject: 'math1',
          archetype: asString(raw.archetype, 'steady'),
          seed: asNumber(raw.seed, 2026),
          duration_minutes: 180,
          total_max_score: 150,
          total_awarded_score: subjectScores.math1,
          san_start: weeks[weeks.length - 1].san,
          san_end: weeks[weeks.length - 1].san,
          time_exhausted_questions: 0,
          loss_breakdown: {},
          attempts: [],
        },
    cs408_trace: isRecord(rawFinal.cs408_trace)
      ? (rawFinal.cs408_trace as unknown as FinalExamBundle['cs408_trace'])
      : {
          exam_id: '2026_cs408_final',
          subject: 'cs408',
          archetype: asString(raw.archetype, 'steady'),
          seed: asNumber(raw.seed, 2026),
          duration_minutes: 180,
          total_max_score: 150,
          total_awarded_score: subjectScores.cs408,
          san_start: weeks[weeks.length - 1].san,
          san_end: weeks[weeks.length - 1].san,
          time_exhausted_questions: 0,
          loss_breakdown: {},
          attempts: [],
        },
    math1_stems: isRecord(rawFinal.math1_stems)
      ? (rawFinal.math1_stems as Record<string, string>)
      : {},
    math1_solving_trace: isRecord(rawFinal.math1_solving_trace)
      ? (rawFinal.math1_solving_trace as unknown as FinalExamBundle['math1_solving_trace'])
      : null,
    math1_pass_summary: isRecord(rawFinal.math1_pass_summary)
      ? (rawFinal.math1_pass_summary as unknown as FinalExamBundle['math1_pass_summary'])
      : null,
  };

  const lastWeek = weeks[weeks.length - 1];
  const rawSummary = isRecord(raw.summary) ? raw.summary : {};
  const mockTraj: Array<[number, number, number]> = Array.isArray(rawSummary.math1_mock_trajectory)
    ? (rawSummary.math1_mock_trajectory as Array<[number, number, number]>)
    : weeks
        .filter((w) => w.mock_exam !== null)
        .map((w) => [w.week, w.mock_exam!.awarded_score, w.mock_exam!.max_score]);

  const summary: RunLogSummary = {
    total_hours_spent: asNumber(rawSummary.total_hours_spent, lastWeek.hours_cumulative),
    cards_unlocked: asNumber(rawSummary.cards_unlocked, lastWeek.unlocked_count),
    math1_cards_unlocked: asNumber(rawSummary.math1_cards_unlocked, 26),
    final_san: asNumber(rawSummary.final_san, lastWeek.san),
    route_switches: asNumber(
      rawSummary.route_switches,
      weeks.filter((w) => w.route_switch !== null).length
    ),
    math1_mock_trajectory: mockTraj,
    pre_exam_win_rate: asNumber(rawSummary.pre_exam_win_rate, lastWeek.monte_carlo.win_rate),
    final_total_score: asNumber(rawSummary.final_total_score, finalExam.total_score),
    final_math1_score: asNumber(rawSummary.final_math1_score, finalExam.subject_scores.math1),
    final_cs408_score: asNumber(rawSummary.final_cs408_score, finalExam.subject_scores.cs408),
    admitted: typeof rawSummary.admitted === 'boolean' ? rawSummary.admitted : finalExam.admitted,
    highlights: Array.isArray(rawSummary.highlights)
      ? rawSummary.highlights.filter((x): x is string => typeof x === 'string')
      : [],
    events_triggered:
      typeof rawSummary.events_triggered === 'number' ? rawSummary.events_triggered : undefined,
  };

  const diffRaw = raw.exam_year_difficulty;
  const examYearDifficulty =
    diffRaw === 'easy' || diffRaw === 'normal' || diffRaw === 'hard' ? diffRaw : undefined;

  return {
    schema_version: asString(raw.schema_version, '0.2.0'),
    run_id: asString(raw.run_id, 'custom_run_log'),
    profile_id: asString(raw.profile_id, 'steady_red'),
    profile_name: asString(raw.profile_name, asString(raw.run_id, '自定义考研局')),
    archetype: normalizeArchetype(raw.archetype),
    seed: asNumber(raw.seed, 2026),
    initial_math1_route: asString(raw.initial_math1_route, 'math1_red_wuzhongxiang'),
    target_school_id: targetSchoolId,
    target_school_name: targetSchoolName,
    budget_hours_total: asNumber(raw.budget_hours_total, 2500),
    candidate_id: typeof raw.candidate_id === 'string' ? raw.candidate_id : undefined,
    candidate_name: typeof raw.candidate_name === 'string' ? raw.candidate_name : undefined,
    exam_year_difficulty: examYearDifficulty,
    math1_exam_strategy:
      typeof raw.math1_exam_strategy === 'string' ? raw.math1_exam_strategy : undefined,
    weeks,
    final_exam: finalExam,
    summary,
  };
}

/**
 * Deterministic 40-week embedded fallback RunLog so the Studio always renders cleanly
 * even offline or before `/data/runs/manifest.json` is populated.
 */
export function createFallbackRunLog(): CompactRunLog {
  const mockWeeks = new Set([8, 16, 22, 28, 34, 38]);
  const sampleNodes = [
    'math1.calculus.limit_equiv',
    'math1.calculus.diff_concept_calc',
    'math1.calculus.mean_value_theorems',
    'math1.calculus.double_triple_integral',
    'math1.linear_algebra.eigen_diagonalization',
    'cs408.ds.complexity_linear_list',
    'cs408.co.cache_mapping',
    'cs408.os.virtual_memory',
    'eng1.eng_reading.vocab_core',
    'politics.pol_theory.marxism',
  ];

  const weeks: WeekRunRecord[] = [];
  let hoursCum = 0;

  for (let w = 1; w <= 40; w++) {
    const act: Act =
      w <= 16 ? 'act1_foundation' : w <= 30 ? 'act2_reinforcement' : 'act3_sprint';
    const progress = w / 40;
    const hoursAlloc = w >= 31 ? 64.5 : 62.0;
    hoursCum = Math.min(2500, +(hoursCum + hoursAlloc).toFixed(1));
    const san = +(92 - 14 * Math.sin((w / 40) * Math.PI * 1.4) + (w > 34 ? 6 : 0)).toFixed(1);
    const winRate = +(1 / (1 + Math.exp(-6.2 * (progress - 0.56)))).toFixed(4);
    const p50 = +(245 + 150 * Math.pow(progress, 0.85)).toFixed(1);
    const p10 = +(p50 - 26).toFixed(1);
    const p90 = +(p50 + 24).toFixed(1);

    const unlockedTotal = Math.min(78, Math.max(4, Math.round(4 + progress * 74)));
    const nodeStates: Record<string, NodeStateTuple> = {};
    sampleNodes.forEach((nid, idx) => {
      if (idx <= Math.floor(progress * sampleNodes.length)) {
        const r = +(0.68 + 0.28 * Math.min(1, progress + 0.2)).toFixed(3);
        const d = +(0.35 + 0.48 * progress).toFixed(3);
        const p = +(0.32 + 0.50 * progress).toFixed(3);
        nodeStates[nid] = [r, d, p, +(12 + w * 0.9).toFixed(1)];
      }
    });

    const isMock = mockWeeks.has(w);
    const mockMax = w <= 16 ? 100 : w <= 28 ? 120 : 150;
    const mockScore = Math.round(mockMax * (0.42 + 0.45 * progress));
    const mockExp = Math.round(mockScore - (w === 16 ? 4 : -3));

    const routeSwitch =
      w === 17
        ? {
            week: 17,
            from_route: 'math1_red_wuzhongxiang',
            to_route: 'math1_hybrid_wu_zhang_reinforce',
            efficiency_multiplier: 0.92,
            reason: '进入 Act II 强化阶段，按计划切换至「武基张强」混搭强化路线。',
          }
        : null;

    const eventRecord: WeekEventRecord | null =
      w === 24
        ? {
            event_id: 'evt_dorm_renovation',
            title: '自习室邻桌通宵背书外放',
            description: '冲刺期前夕备考节奏被打乱，需要决定是否转移去图书馆预约静修席位。',
            choice_id: 'quiet_seat',
            choice_label: '果断预约图书馆静音区',
            san_delta: 4,
            hours_delta: -2,
            notes: '保住了本周睡眠与情绪 SAN 值。',
          }
        : null;

    weeks.push({
      week: w,
      act,
      active_math1_route:
        w >= 17 ? 'math1_hybrid_wu_zhang_reinforce' : 'math1_red_wuzhongxiang',
      hours_allocated: hoursAlloc,
      hours_cumulative: hoursCum,
      san,
      fatigue: +(14 + 26 * Math.sin((w / 40) * Math.PI)).toFixed(1),
      unlocked_count: unlockedTotal,
      mean_r_unlocked: +(0.76 + 0.16 * progress).toFixed(3),
      actions: [
        {
          action_type: 'review_card',
          target_id: 'math1.calculus.limit_equiv',
          hours: +(hoursAlloc * 0.35).toFixed(1),
          note: 'FSRS 间隔复习到期核心考点，维持 R >= 0.85',
        },
        {
          action_type: 'learn_new',
          target_id: w <= 16 ? 'math1.calculus.mean_value_theorems' : 'cs408.os.virtual_memory',
          hours: +(hoursAlloc * 0.38).toFixed(1),
          note: w <= 16 ? '红开夯实基础证明与计算框架' : '408 与数一强化双线推进',
        },
        {
          action_type: 'learn_new',
          target_id: w >= 18 ? 'politics.pol_theory.marxism' : 'eng1.eng_reading.vocab_core',
          hours: +(hoursAlloc * 0.27).toFixed(1),
          note: w >= 18 ? '政治马原/肖系刷题推进' : '英语一核心阅读与词汇保持',
        },
      ],
      route_switch: routeSwitch,
      event: eventRecord,
      monologue: routeSwitch
        ? routeSwitch.reason
        : isMock
          ? `W${w} 数学一模考拿下 ${mockScore}/${mockMax} 分，贝叶斯校准后 985 胜率来到 ${(winRate * 100).toFixed(1)}%。`
          : eventRecord
            ? `W${w} 遭遇「${eventRecord.title}」，选择「${eventRecord.choice_label}」稳住状态。`
            : `W${w} 稳步按计划推进 11408 四科联动，保持 FSRS 记忆清晰度。`,
      node_states: nodeStates,
      mock_exam: isMock
        ? {
            exam_id: `math1_mini_w${w}`,
            subject: 'math1',
            title: `数学（一）阶段 Mini-Mock（W${w}）`,
            duration_minutes: w <= 16 ? 90 : w <= 28 ? 120 : 180,
            max_score: mockMax,
            awarded_score: mockScore,
            expected_score: mockExp,
            san_before: san,
            san_after: +(san + 2.5).toFixed(1),
            time_remaining_min: 7.5,
            loss_breakdown: { low_proficiency: 12, forgotten: 4 },
            calibration: {
              subject: 'math1',
              prior_bias: 0,
              posterior_bias: +(mockScore - mockExp).toFixed(1),
              residual: +(mockScore - mockExp).toFixed(1),
              posterior_std: 4.5,
              summary: `模考残差 ${mockScore - mockExp >= 0 ? '+' : ''}${mockScore - mockExp} 分`,
            },
            sheet_slots: [],
            highlights: [],
          }
        : null,
      monte_carlo: {
        samples: 5000,
        win_rate: winRate,
        p10,
        p50,
        p90,
        subject_means: {
          math1: +(62 + 73 * progress).toFixed(1),
          cs408: +(58 + 66 * progress).toFixed(1),
          eng1: +(55 + 21 * progress).toFixed(1),
          politics: +(35 + 37 * progress).toFixed(1),
        },
        single_pass_rates: {
          math1: +(Math.min(0.99, 0.15 + 0.82 * progress)).toFixed(3),
          cs408: +(Math.min(0.99, 0.12 + 0.84 * progress)).toFixed(3),
          eng1: +(Math.min(0.99, 0.45 + 0.53 * progress)).toFixed(3),
          politics: +(Math.min(0.99, 0.25 + 0.72 * progress)).toFixed(3),
        },
      },
    });
  }

  return {
    schema_version: '0.2.0',
    run_id: 'fallback_steady_red_zju_s2026',
    profile_id: 'steady_red',
    profile_name: '稳健派 · 武忠祥红开（离线示例局）',
    archetype: 'steady',
    seed: 2026,
    initial_math1_route: 'math1_red_wuzhongxiang',
    target_school_id: 'zju_cs_11408',
    target_school_name: '浙江大学（计算机科学与技术 / 11408）',
    budget_hours_total: 2500,
    weeks,
    final_exam: {
      subject_scores: { politics: 72, eng1: 76, math1: 136, cs408: 124 },
      total_score: 408,
      single_cutoffs: { politics: 55, eng1: 55, math1: 85, cs408: 85 },
      target_total_cutoff: 372,
      passed_single_cutoffs: true,
      admitted: true,
      math1_trace: {
        exam_id: '2026_math1_final',
        subject: 'math1',
        archetype: 'steady',
        seed: 2026,
        duration_minutes: 180,
        total_max_score: 150,
        total_awarded_score: 136,
        san_start: 88,
        san_end: 91,
        time_exhausted_questions: 0,
        loss_breakdown: { low_depth: 8, low_proficiency: 6 },
        attempts: [],
      },
      cs408_trace: {
        exam_id: '2026_cs408_final',
        subject: 'cs408',
        archetype: 'steady',
        seed: 2026,
        duration_minutes: 180,
        total_max_score: 150,
        total_awarded_score: 124,
        san_start: 88,
        san_end: 86,
        time_exhausted_questions: 0,
        loss_breakdown: { forgotten: 10, low_proficiency: 16 },
        attempts: [],
      },
      math1_stems: {},
    },
    summary: {
      total_hours_spent: hoursCum,
      cards_unlocked: 78,
      math1_cards_unlocked: 26,
      final_san: 89.5,
      route_switches: 1,
      math1_mock_trajectory: [
        [8, 51, 100],
        [16, 60, 100],
        [22, 80, 120],
        [28, 88, 120],
        [34, 120, 150],
        [38, 126, 150],
      ],
      pre_exam_win_rate: weeks[39].monte_carlo.win_rate,
      final_total_score: 408,
      final_math1_score: 136,
      final_cs408_score: 124,
      admitted: true,
      highlights: [
        'W17 按计划切换「武基张强」混搭强化，兼顾选填稳态与压轴上限',
        '终局初试总分 408.0（数一 136 / 408 124），稳健过线浙江大学！',
      ],
    },
  };
}

async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (ct.includes('text/html')) return null;
    const text = await res.text();
    if (text.trimStart().startsWith('<')) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function loadRunManifest(): Promise<RunManifest> {
  const data = await fetchJsonSafe<RunManifest>('/data/runs/manifest.json');
  if (data && Array.isArray(data.runs) && data.runs.length > 0) {
    return data;
  }
  return {
    schema_version: '0.2.0',
    generated_by: 'embedded-default',
    runs: DEFAULT_MANIFEST_ENTRIES,
  };
}

export async function loadRunLogByUrl(url: string): Promise<CompactRunLog> {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} (${url})`);
    }
    const text = await res.text();
    if (text.trimStart().startsWith('<')) {
      throw new Error(`Received HTML fallback instead of JSON for ${url}`);
    }
    return parseAndValidateRunLog(text);
  } catch (err) {
    console.warn(`[logLoader] Falling back to offline run log because loading ${url} failed:`, err);
    return createFallbackRunLog();
  }
}

export async function loadRunLogFromManifestEntry(
  entry: RunManifestEntry
): Promise<CompactRunLog> {
  const targetUrl = entry.url ?? `/data/runs/${entry.filename}`;
  return loadRunLogByUrl(targetUrl);
}

export async function loadKnowledgeCards(
  subjects: Subject[] = SUBJECTS
): Promise<KnowledgeNode[]> {
  const results = await Promise.all(
    subjects.map((subj) => fetchJsonSafe<KnowledgeNode[]>(`/data/cards/${subj}.json`))
  );
  return results.flatMap((items) => (Array.isArray(items) ? items : []));
}

export async function loadFullKnowledgeCards(
  subjects: Subject[] = SUBJECTS
): Promise<FullKnowledgeCard[]> {
  const results = await Promise.all(
    subjects.map(async (subj) => {
      const full = await fetchJsonSafe<FullKnowledgeCard[]>(`/data/cards_full/${subj}.json`);
      if (Array.isArray(full) && full.length > 0) return full;
      const base = await fetchJsonSafe<KnowledgeNode[]>(`/data/cards/${subj}.json`);
      return Array.isArray(base)
        ? base.map((n) => ({
            ...n,
            card_id: n.node_id,
            parent_node_id: n.node_id,
          }))
        : [];
    })
  );
  return results.flatMap((items) => items);
}

export async function loadSchools985(): Promise<SchoolCutoff[]> {
  const ranked = await fetchJsonSafe<SchoolCutoff[] | { schools: SchoolCutoff[] }>(
    '/data/schools/schools_11408_ranking.json'
  );
  if (Array.isArray(ranked) && ranked.length > 0) return ranked;
  if (ranked && !Array.isArray(ranked) && Array.isArray(ranked.schools) && ranked.schools.length > 0) {
    return ranked.schools;
  }

  const raw = await fetchJsonSafe<SchoolCutoff[] | { schools: SchoolCutoff[] }>(
    '/data/schools/schools_985.json'
  );
  if (Array.isArray(raw) && raw.length > 0) return raw;
  if (raw && !Array.isArray(raw) && Array.isArray(raw.schools) && raw.schools.length > 0) {
    return raw.schools;
  }
  return FALLBACK_SCHOOLS;
}

export async function loadMath1Routes(): Promise<Math1RoutesCatalog | null> {
  return fetchJsonSafe<Math1RoutesCatalog>('/data/curricula/math1_routes.json');
}

export async function loadEventsCatalog(): Promise<RandomEventDef[]> {
  const raw = await fetchJsonSafe<RandomEventDef[] | { events: RandomEventDef[] }>(
    '/data/events/events.json'
  );
  if (Array.isArray(raw)) return raw;
  if (raw && !Array.isArray(raw) && Array.isArray(raw.events)) return raw.events;
  return [];
}

export async function loadKaoyanGuide(): Promise<KaoyanRoutesAndResourcesCatalog | null> {
  return fetchJsonSafe<KaoyanRoutesAndResourcesCatalog>(
    '/data/curricula/kaoyan_routes_and_resources.json'
  );
}

export async function loadAllStaticCatalogs(): Promise<StaticCatalogsBundle> {
  const [cards, fullCards, schools, math1Routes, events, kaoyanGuide] = await Promise.all([
    loadKnowledgeCards(),
    loadFullKnowledgeCards(),
    loadSchools985(),
    loadMath1Routes(),
    loadEventsCatalog(),
    loadKaoyanGuide(),
  ]);
  return { cards, fullCards, schools, math1Routes, events, kaoyanGuide };
}

export function getSchoolCutoffOrFallback(
  schools: SchoolCutoff[],
  schoolId: string,
  schoolName?: string
): SchoolCutoff {
  const found = schools.find((s) => s.school_id === schoolId);
  if (found) return found;
  const fallback = FALLBACK_SCHOOLS.find((s) => s.school_id === schoolId) ?? FALLBACK_SCHOOLS[0];
  if (schoolName && fallback.school_id !== schoolId) {
    return {
      ...fallback,
      school_id: schoolId,
      school_name: schoolName,
    };
  }
  return fallback;
}

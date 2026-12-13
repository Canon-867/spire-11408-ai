import { SUBJECT_CARD_ART } from './artCatalog';
import {
  formatRouteDisplay,
  formatWinRatePct,
  inferSubjectFromTarget,
  SUBJECT_LABELS,
  SUBJECT_ORDER,
  SUBJECT_SHORT_LABELS,
} from './formatters';
import type {
  CompactRunLog,
  EventChoiceDef,
  KnowledgeNode,
  RandomEventDef,
  Subject,
  WeekEventRecord,
  WeekRunRecord,
} from '../types/schema';

export type DecisionEffectTone = 'positive' | 'negative' | 'neutral';

export interface DecisionCardEffect {
  label: string;
  value: string;
  tone: DecisionEffectTone;
}

export interface DecisionCardOption {
  id: string;
  chosen: boolean;
  tag: string;
  artUrl: string;
  headline: string;
  subSummary: string;
  effects: DecisionCardEffect[];
}

export interface WeekDecisionDeck {
  kind: 'event' | 'route_switch' | 'mock' | 'study';
  phaseBadge: string;
  promptTitle: string;
  aiMonologue: string;
  cards: DecisionCardOption[];
}

function signed(val: number, suffix = ''): string {
  const fixed = Number.isInteger(val) ? String(val) : val.toFixed(1);
  return `${val > 0 ? `+${fixed}` : fixed}${suffix}`;
}

function extractEventChoiceEffects(ch: {
  san_delta?: number;
  hours_delta?: number;
  fatigue_delta?: number;
  review_boost?: number;
  depth_boost?: number;
  prof_boost?: number;
  r_delta?: number;
  effect_summary?: string;
}): DecisionCardEffect[] {
  const out: DecisionCardEffect[] = [];

  if (typeof ch.san_delta === 'number' && ch.san_delta !== 0) {
    out.push({
      label: '心态 SAN',
      value: signed(ch.san_delta),
      tone: ch.san_delta > 0 ? 'positive' : 'negative',
    });
  }
  if (typeof ch.hours_delta === 'number' && ch.hours_delta !== 0) {
    out.push({
      label: '可用工时',
      value: signed(ch.hours_delta, 'h'),
      tone: ch.hours_delta > 0 ? 'positive' : 'negative',
    });
  }
  if (typeof ch.fatigue_delta === 'number' && ch.fatigue_delta !== 0) {
    out.push({
      label: '疲劳负荷',
      value: signed(ch.fatigue_delta),
      tone: ch.fatigue_delta < 0 ? 'positive' : 'negative',
    });
  }
  if (typeof ch.review_boost === 'number' && ch.review_boost !== 0) {
    out.push({
      label: '复习巩固',
      value: `+${ch.review_boost.toFixed(1)}h`,
      tone: 'positive',
    });
  }
  if (typeof ch.depth_boost === 'number' && ch.depth_boost !== 0) {
    out.push({
      label: '概念深度 D',
      value: signed(ch.depth_boost * 100, '%'),
      tone: ch.depth_boost > 0 ? 'positive' : 'negative',
    });
  }
  if (typeof ch.prof_boost === 'number' && ch.prof_boost !== 0) {
    out.push({
      label: '熟练度 P',
      value: signed(ch.prof_boost * 100, '%'),
      tone: ch.prof_boost > 0 ? 'positive' : 'negative',
    });
  }
  if (typeof ch.r_delta === 'number' && ch.r_delta !== 0) {
    out.push({
      label: '记忆 R',
      value: signed(ch.r_delta * 100, '%'),
      tone: ch.r_delta > 0 ? 'positive' : 'negative',
    });
  }
  if (out.length === 0 && ch.effect_summary) {
    out.push({
      label: '事件影响',
      value: ch.effect_summary,
      tone: 'neutral',
    });
  }
  if (out.length === 0) {
    out.push({ label: '节奏变化', value: '平稳过渡', tone: 'neutral' });
  }
  return out.slice(0, 4);
}

function buildEventDeck(
  weekRec: WeekRunRecord,
  eventObj: WeekEventRecord,
  eventsCatalog: RandomEventDef[]
): WeekDecisionDeck {
  const def =
    eventsCatalog.find((e) => e.event_id === eventObj.event_id) ??
    eventsCatalog.find((e) => e.title === eventObj.title);

  const periodLabel = eventObj.period_label ?? def?.period_label;
  const tier = eventObj.event_tier ?? def?.event_tier;
  const tierStar = tier === 'milestone' ? '★ ' : '';
  const phaseBadge = periodLabel ? `? ${tierStar}${periodLabel}` : '? 随机事件';
  const promptTitle = `随机事件：${eventObj.title}`;

  if (def && def.choices.length >= 2) {
    let matchedIdx = def.choices.findIndex(
      (c: EventChoiceDef) =>
        (eventObj.choice_id && c.choice_id === eventObj.choice_id) ||
        (eventObj.choice_label && c.label === eventObj.choice_label)
    );
    if (matchedIdx < 0) matchedIdx = 0;

    const cards: DecisionCardOption[] = def.choices.slice(0, 3).map((ch, idx) => {
      const subj = ch.target_subject;
      const artUrl = subj ? SUBJECT_CARD_ART[subj] : '/assets/art/event_art_midnight_desk.webp';
      const isChosen = idx === matchedIdx;
      const chosenEffects = isChosen
        ? extractEventChoiceEffects({
            san_delta: eventObj.san_delta ?? ch.san_delta,
            hours_delta: eventObj.hours_delta ?? ch.hours_delta,
            fatigue_delta: eventObj.fatigue_delta ?? ch.fatigue_delta,
            review_boost: eventObj.review_boost ?? ch.review_boost,
            depth_boost: eventObj.depth_boost ?? ch.depth_boost,
            prof_boost: eventObj.prof_boost ?? ch.prof_boost,
            r_delta: eventObj.r_delta,
            effect_summary: eventObj.effect_summary,
          })
        : extractEventChoiceEffects(ch);

      return {
        id: ch.choice_id,
        chosen: isChosen,
        tag: isChosen ? 'AI 已选 ✓' : '未选',
        artUrl,
        headline: ch.label,
        subSummary: ch.description ?? (isChosen ? eventObj.choice_description ?? '执行当前应对分支' : '备选应对方案'),
        effects: chosenEffects,
      };
    });

    return {
      kind: 'event',
      phaseBadge,
      promptTitle,
      aiMonologue: weekRec.monologue?.startsWith('【AI')
        ? weekRec.monologue
        : (eventObj.description ?? eventObj.narrative ?? weekRec.monologue),
      cards,
    };
  }

  // Fallback 3-choice spread when offline fallback log runs without fetched events.json
  const chosenCard: DecisionCardOption = {
    id: eventObj.choice_id ?? 'event_chosen',
    chosen: true,
    tag: 'AI 已选 ✓',
    artUrl: '/assets/art/event_art_midnight_desk.webp',
    headline: eventObj.choice_label ?? '稳住节奏妥善应对',
    subSummary: eventObj.choice_description ?? eventObj.description ?? weekRec.monologue,
    effects: extractEventChoiceEffects(eventObj),
  };

  const alt1: DecisionCardOption = {
    id: 'event_alt_push',
    chosen: false,
    tag: '未选',
    artUrl: SUBJECT_CARD_ART.math1,
    headline: '硬扛干扰继续强刷',
    subSummary: '强迫推进既定刷题清单，不调整作息节奏。',
    effects: [
      { label: '心态 SAN', value: '-6', tone: 'negative' },
      { label: '疲劳负荷', value: '+5', tone: 'negative' },
      { label: '刷题学时', value: '+2.0h', tone: 'positive' },
    ],
  };

  const alt2: DecisionCardOption = {
    id: 'event_alt_rest',
    chosen: false,
    tag: '未选',
    artUrl: SUBJECT_CARD_ART.eng1,
    headline: '直接回寝提前休整',
    subSummary: '果断止损避免内耗，保留明日高效状态。',
    effects: [
      { label: '心态 SAN', value: '+4', tone: 'positive' },
      { label: '可用工时', value: '-3.0h', tone: 'negative' },
      { label: '疲劳负荷', value: '-6', tone: 'positive' },
    ],
  };

  return {
    kind: 'event',
    phaseBadge,
    promptTitle,
    aiMonologue: weekRec.monologue?.startsWith('【AI')
      ? weekRec.monologue
      : (eventObj.description ?? eventObj.narrative ?? weekRec.monologue),
    cards: [alt1, chosenCard, alt2],
  };
}

function buildRouteSwitchDeck(weekRec: WeekRunRecord): WeekDecisionDeck {
  const rs = weekRec.route_switch!;
  const fromShort = formatRouteDisplay(rs.from_route).shortLabel;
  const toShort = formatRouteDisplay(rs.to_route).shortLabel;
  const phaseBadge = '⚑ 路线抉择';

  return {
    kind: 'route_switch',
    phaseBadge,
    promptTitle: `数学一换轨：${fromShort} → ${toShort}`,
    aiMonologue: rs.reason || weekRec.monologue,
    cards: [
      {
        id: 'route_hold',
        chosen: false,
        tag: '未选',
        artUrl: SUBJECT_CARD_ART.politics,
        headline: `死守${fromShort}原线`,
        subSummary: '维持原教材框架推进，不承担换轨切换损耗。',
        effects: [
          { label: '衔接效率', value: '×1.00', tone: 'neutral' },
          { label: '压轴大题上限', value: '易遇瓶颈', tone: 'negative' },
          { label: '心态 SAN 压力', value: '持续承压', tone: 'negative' },
        ],
      },
      {
        id: 'route_switch_chosen',
        chosen: true,
        tag: 'AI 已选 ✓',
        artUrl: SUBJECT_CARD_ART.math1,
        headline: `切入${toShort}体系`,
        subSummary: rs.reason || '补齐大题深度与解题母题视野，突破上限。',
        effects: [
          {
            label: '衔接效率',
            value: `×${rs.efficiency_multiplier.toFixed(2)}`,
            tone: rs.efficiency_multiplier >= 0.9 ? 'positive' : 'neutral',
          },
          { label: '概念深度上限', value: '↑ 显著拔高', tone: 'positive' },
          { label: '心态 SAN', value: `${Math.round(weekRec.san)}`, tone: 'positive' },
        ],
      },
      {
        id: 'route_pause_review',
        chosen: false,
        tag: '未选',
        artUrl: SUBJECT_CARD_ART.cs408,
        headline: '暂缓推进 · 回补基础',
        subSummary: '暂停解锁高难新卡，集中一周清扫前置漏洞。',
        effects: [
          { label: '旧卡提取率 R', value: '+8%', tone: 'positive' },
          { label: '开荒进度', value: '滞后 1 周', tone: 'negative' },
          { label: '熟练度 P', value: '温和巩固', tone: 'neutral' },
        ],
      },
    ],
  };
}

export function buildWeekDecisionDeck(params: {
  run: CompactRunLog;
  weekRec: WeekRunRecord;
  prevWeekRec: WeekRunRecord | null;
  eventsCatalog: RandomEventDef[];
  cardsCatalog: KnowledgeNode[];
}): WeekDecisionDeck {
  const { weekRec, prevWeekRec, eventsCatalog, cardsCatalog } = params;

  const eventObj = weekRec.event ?? weekRec.events?.[0] ?? null;
  if (eventObj) {
    return buildEventDeck(weekRec, eventObj, eventsCatalog);
  }
  if (weekRec.route_switch) {
    return buildRouteSwitchDeck(weekRec);
  }

  // Aggregate weekly subject & action-type hours
  const subjHours: Record<Subject, number> = {
    math1: 0,
    cs408: 0,
    eng1: 0,
    politics: 0,
  };
  let learnHours = 0;
  let reviewHours = 0;
  let drillHours = 0;
  let restHours = 0;

  for (const act of weekRec.actions) {
    if (act.hours <= 0) continue;
    const subj = act.subject ?? inferSubjectFromTarget(act.target_id);
    if (subj) subjHours[subj] += act.hours;
    if (act.action_type === 'learn_new') learnHours += act.hours;
    else if (act.action_type === 'review_card') reviewHours += act.hours;
    else if (act.action_type === 'drill_pack' || act.action_type === 'cram_guess') {
      drillHours += act.hours;
    } else if (act.action_type === 'rest_recover') {
      restHours += act.hours;
    }
  }

  const topSubj = SUBJECT_ORDER.slice().sort((a, b) => subjHours[b] - subjHours[a])[0];
  const topSubjHours = subjHours[topSubj];

  const cardById = new Map<string, KnowledgeNode>();
  for (const c of cardsCatalog) cardById.set(c.node_id, c);

  const topSubjAction = weekRec.actions
    .filter((a) => (a.subject ?? inferSubjectFromTarget(a.target_id)) === topSubj && a.hours > 0)
    .sort((a, b) => b.hours - a.hours)[0];
  const primaryAction =
    topSubjAction ??
    weekRec.actions.find((a) => a.action_type !== 'rest_recover') ??
    weekRec.actions[0];
  const primaryNode = primaryAction?.target_id ? cardById.get(primaryAction.target_id) : undefined;

  const sanDelta = prevWeekRec ? weekRec.san - prevWeekRec.san : 0;
  const winDelta = prevWeekRec ? weekRec.monte_carlo.win_rate - prevWeekRec.monte_carlo.win_rate : 0;
  const unlockedDelta = prevWeekRec
    ? weekRec.unlocked_count - prevWeekRec.unlocked_count
    : weekRec.unlocked_count;

  const isMock = Boolean(weekRec.mock_exam);
  const phaseBadge = isMock ? '◆ 阶段模考' : '策略三选一';

  let chosenHeadline: string;
  let chosenSummary: string;
  const chosenEffects: DecisionCardEffect[] = [];

  if (isMock && weekRec.mock_exam) {
    const m = weekRec.mock_exam;
    const resid = m.awarded_score - m.expected_score;
    chosenHeadline = `迎战 W${weekRec.week} 限时模考`;
    chosenSummary = `${m.title}（完成后自动校准贝叶斯胜率）`;
    chosenEffects.push(
      {
        label: '模考实得',
        value: `${m.awarded_score.toFixed(1)} / ${m.max_score}`,
        tone: m.awarded_score >= m.expected_score ? 'positive' : 'negative',
      },
      {
        label: '预期残差',
        value: signed(resid, ' 分'),
        tone: resid >= 0 ? 'positive' : 'negative',
      },
      {
        label: '985 胜率',
        value: formatWinRatePct(weekRec.monte_carlo.win_rate),
        tone: winDelta >= 0 ? 'positive' : 'neutral',
      },
      {
        label: '心态 SAN',
        value: `${Math.round(weekRec.san)} (${signed(Math.round(sanDelta))})`,
        tone: sanDelta >= 0 ? 'positive' : 'negative',
      }
    );
  } else {
    if (restHours >= 12) {
      chosenHeadline = '主动休整 · 稳住心态';
    } else if (reviewHours >= Math.max(learnHours, drillHours) && reviewHours > 0) {
      chosenHeadline = `FSRS 抢修 · 巩固${SUBJECT_SHORT_LABELS[topSubj]}`;
    } else if (drillHours > learnHours && drillHours > 0) {
      chosenHeadline = `专题刷题 · 拉升${SUBJECT_SHORT_LABELS[topSubj]}`;
    } else {
      chosenHeadline = `主攻${SUBJECT_SHORT_LABELS[topSubj]} · 稳步开荒`;
    }

    chosenSummary = primaryNode
      ? `重点推进「${primaryNode.title}」等本周核心任务`
      : primaryAction?.note || '按当前流派权重分配 40 周学习工时';

    chosenEffects.push(
      {
        label: `主攻 ${SUBJECT_LABELS[topSubj]}`,
        value: `${topSubjHours.toFixed(1)}h / ${weekRec.hours_allocated.toFixed(0)}h`,
        tone: 'neutral',
      },
      {
        label: '考点与均 R',
        value: `${unlockedDelta > 0 ? `+${unlockedDelta}卡 · ` : ''}R ${(weekRec.mean_r_unlocked * 100).toFixed(0)}%`,
        tone: weekRec.mean_r_unlocked >= 0.72 ? 'positive' : 'negative',
      },
      {
        label: '心态 SAN',
        value: `${Math.round(weekRec.san)}${Math.abs(sanDelta) >= 1 ? ` (${signed(Math.round(sanDelta))})` : ''}`,
        tone: sanDelta >= 0 ? 'positive' : 'negative',
      },
      {
        label: '预测胜率',
        value: `${formatWinRatePct(weekRec.monte_carlo.win_rate)}${Math.abs(winDelta) >= 0.002 ? ` (${signed(winDelta * 100, '%')})` : ''}`,
        tone: winDelta > 0 ? 'positive' : winDelta < -0.005 ? 'negative' : 'neutral',
      }
    );
  }

  const chosenCard: DecisionCardOption = {
    id: `week_${weekRec.week}_chosen`,
    chosen: true,
    tag: 'AI 已选 ✓',
    artUrl: isMock ? '/assets/art/event_art_midnight_desk.webp' : SUBJECT_CARD_ART[topSubj],
    headline: chosenHeadline,
    subSummary: chosenSummary,
    effects: chosenEffects,
  };

  // Construct 2 crisp contrasting counterfactual alternatives for Slay-the-Spire 3-choice clarity
  const secondSubj =
    SUBJECT_ORDER.find((s) => s !== topSubj && subjHours[s] > 0) ??
    (topSubj === 'math1' ? 'cs408' : 'math1');

  const altRush: DecisionCardOption = {
    id: `week_${weekRec.week}_alt_rush`,
    chosen: false,
    tag: '未选',
    artUrl: SUBJECT_CARD_ART[secondSubj],
    headline: '激进强开新卡 · 压缩复习',
    subSummary: '跳过 FSRS 到期召回，强行拉满新考点解锁速度。',
    effects: [
      { label: '新卡进度', value: '+2 节点', tone: 'positive' },
      { label: '旧卡提取率 R', value: '-12%', tone: 'negative' },
      { label: '心态 SAN', value: '-6', tone: 'negative' },
    ],
  };

  const altRecover: DecisionCardOption = {
    id: `week_${weekRec.week}_alt_rest`,
    chosen: false,
    tag: '未选',
    artUrl: SUBJECT_CARD_ART.eng1,
    headline: '放缓节奏 · 全周休整回血',
    subSummary: '大幅削减高强度做题，优先恢复 SAN 与降低疲劳。',
    effects: [
      { label: '心态 SAN', value: '+9', tone: 'positive' },
      { label: '疲劳负荷', value: '-14', tone: 'positive' },
      { label: '开荒学时', value: '-18.0h', tone: 'negative' },
    ],
  };

  const altBalanced: DecisionCardOption = {
    id: `week_${weekRec.week}_alt_drill`,
    chosen: false,
    tag: '未选',
    artUrl: SUBJECT_CARD_ART.cs408,
    headline: `重仓 ${SUBJECT_SHORT_LABELS[secondSubj]} 刷题`,
    subSummary: `将本周主要精力转向${SUBJECT_LABELS[secondSubj]}真题演练。`,
    effects: [
      { label: `${SUBJECT_SHORT_LABELS[secondSubj]}熟练 P`, value: '+6%', tone: 'positive' },
      { label: `${SUBJECT_SHORT_LABELS[topSubj]}进度`, value: '-12.0h', tone: 'negative' },
      { label: '疲劳负荷', value: '+4', tone: 'negative' },
    ],
  };

  const pair = restHours >= 12 ? [altRush, altBalanced] : [altRush, altRecover];

  // Vary the chosen slot deterministically (center slot 1 on W1 & mock weeks)
  const slot = weekRec.week === 1 || isMock ? 1 : weekRec.week % 3;
  const ordered =
    slot === 0
      ? [chosenCard, pair[0], pair[1]]
      : slot === 1
        ? [pair[0], chosenCard, pair[1]]
        : [pair[0], pair[1], chosenCard];

  return {
    kind: isMock ? 'mock' : 'study',
    phaseBadge,
    promptTitle: isMock
      ? `第 ${weekRec.week} 周 · 阶段模考校准`
      : `第 ${weekRec.week} 周 · AI 三选一备考抉择`,
    aiMonologue: weekRec.monologue,
    cards: ordered,
  };
}

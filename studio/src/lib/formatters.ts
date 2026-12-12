import type { Act, Archetype, Subject } from '../types/schema';

export const SUBJECT_ORDER: Subject[] = ['math1', 'cs408', 'eng1', 'politics'];

export const SUBJECT_LABELS: Record<Subject, string> = {
  math1: '数学一',
  cs408: '408 专业课',
  eng1: '英语一',
  politics: '政治',
};

export const SUBJECT_SHORT_LABELS: Record<Subject, string> = {
  math1: '数一',
  cs408: '408',
  eng1: '英语一',
  politics: '政治',
};

export const SUBJECT_MAX_SCORES: Record<Subject, number> = {
  math1: 150,
  cs408: 150,
  eng1: 100,
  politics: 100,
};

export const ACT_LABELS: Record<Act, string> = {
  act1_foundation: 'Act I · 基础夯实',
  act2_reinforcement: 'Act II · 强化冲刺',
  act3_sprint: 'Act III · 模考押题',
  final_exam: 'Final · 11408 初试',
};

export const ACT_SHORT_LABELS: Record<Act, string> = {
  act1_foundation: 'Act I 基础',
  act2_reinforcement: 'Act II 强化',
  act3_sprint: 'Act III 冲刺',
  final_exam: 'Final 初试',
};

export const ARCHETYPE_LABELS: Record<Archetype, string> = {
  steady: '稳健派',
  gambler: '赌狗派',
  anxious: '激进焦虑派',
};

export function formatRouteDisplay(routeId: string): {
  label: string;
  shortLabel: string;
  tagColor: 'red' | 'blue' | 'hybrid';
} {
  const r = routeId.toLowerCase();
  if (r.includes('hybrid') || r.includes('wu_zhang')) {
    return {
      label: '武基张强 · 混搭强化',
      shortLabel: '混搭强化',
      tagColor: 'hybrid',
    };
  }
  if (r.includes('blue') || r.includes('zhangyu')) {
    return {
      label: '蓝开 · 张宇 30/18 讲',
      shortLabel: '蓝开 · 张宇',
      tagColor: 'blue',
    };
  }
  if (r.includes('red') || r.includes('wuzhongxiang')) {
    return {
      label: '红开 · 武忠祥体系',
      shortLabel: '红开 · 武忠祥',
      tagColor: 'red',
    };
  }
  return {
    label: routeId,
    shortLabel: routeId,
    tagColor: 'hybrid',
  };
}

export function inferSubjectFromTarget(targetId?: string | null): Subject | null {
  if (!targetId) return null;
  if (targetId.startsWith('math1.') || targetId.startsWith('drill_') || targetId.includes('math1')) {
    return 'math1';
  }
  if (targetId.startsWith('cs408.') || targetId.includes('cs408')) {
    return 'cs408';
  }
  if (targetId.startsWith('eng1.') || targetId.includes('eng1')) {
    return 'eng1';
  }
  if (targetId.startsWith('politics.') || targetId.includes('politics')) {
    return 'politics';
  }
  return null;
}

export function formatActionTypeLabel(actionType: string): string {
  switch (actionType) {
    case 'learn_new':
      return '开荒新卡';
    case 'review_card':
      return 'FSRS 复习';
    case 'drill_pack':
      return '刷题强化';
    case 'mini_mock':
      return '阶段模考';
    case 'rest_recover':
      return '主动回血';
    case 'route_switch':
      return '切换路线';
    case 'random_event':
      return '随机事件';
    case 'cram_guess':
      return '考前突击';
    default:
      return actionType;
  }
}

export function formatWinRatePct(winRate: number): string {
  const clamped = Math.max(0, Math.min(1, winRate));
  return `${(clamped * 100).toFixed(1)}%`;
}

export function shortSchoolName(fullName: string): string {
  const idx = fullName.indexOf('（');
  return idx > 0 ? fullName.slice(0, idx) : fullName;
}

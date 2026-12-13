import type {
  CorruptionLevel,
  FullKnowledgeCard,
  KnowledgeNode,
  NodeStateTuple,
  Subject,
} from '../types/schema';
import { SUBJECT_LABELS, SUBJECT_ORDER } from './formatters';

export type StarMapHeatMetric = 'r' | 'd' | 'p';

export interface DagLayoutNode {
  id: string;
  node: KnowledgeNode;
  x: number;
  y: number;
  width: number;
  height: number;
  layer: number;
  unlocked: boolean;
  r: number;
  d: number;
  p: number;
  sDays: number;
}

export interface DagLayoutEdge {
  id: string;
  from: string;
  to: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  crossSubject: boolean;
  satisfied: boolean;
}

export interface DagLaneHeader {
  subject: Subject;
  label: string;
  yStart: number;
  yEnd: number;
  nodeCount: number;
  unlockedCount: number;
}

export interface DagLayoutResult {
  nodes: DagLayoutNode[];
  edges: DagLayoutEdge[];
  laneHeaders: DagLaneHeader[];
  width: number;
  height: number;
}

export interface RecallPreviewResult {
  level: CorruptionLevel;
  levelLabel: string;
  retrievability: number;
  formulaText: string | null;
  canonicalLatex: string | null;
  trapWarning: string | null;
  explanation: string;
  relatedFullCards: FullKnowledgeCard[];
}

const NODE_W = 164;
const NODE_H = 54;
const COL_GAP = 64;
const ROW_GAP = 16;
const PAD_LEFT = 110;
const PAD_TOP = 36;
const LANE_GAP = 42;

function sanitizeNum(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

/**
 * Compute a deterministic, NaN-free layered topological DAG layout
 * organized by 11408 subject swimlanes (Math-I, CS408, Eng-I, Politics).
 */
export function computeKnowledgeDagLayout(
  cards: KnowledgeNode[],
  nodeStates: Record<string, NodeStateTuple>,
  subjectFilter: 'all' | Subject = 'all'
): DagLayoutResult {
  const sourceNodes: KnowledgeNode[] =
    cards.length > 0
      ? cards
      : Object.keys(nodeStates).map((nid) => {
          const prefix = nid.split('.')[0] as Subject;
          const validSubj: Subject = SUBJECT_ORDER.includes(prefix) ? prefix : 'math1';
          return {
            node_id: nid,
            title: nid.split('.').slice(1).join(' · ') || nid,
            subject: validSubj,
            sub_domain: 'calculus',
            chapter: SUBJECT_LABELS[validSubj],
            exam_weight: 5,
            frequency: 'medium',
            difficulty_base: 0.5,
            estimated_learn_hours: 12,
            decay_profile: 'skill_steady',
            volatility: 0.3,
            unlock_week: 1,
            prereq_ids: [],
            dimension_weights: { depth: 0.5, proficiency: 0.5 },
            question_types: ['mcq'],
            key_points: [],
            common_traps: [],
          };
        });

  const filtered = sourceNodes.filter(
    (n) => subjectFilter === 'all' || n.subject === subjectFilter
  );

  const byId = new Map<string, KnowledgeNode>();
  for (const n of filtered) {
    byId.set(n.node_id, n);
  }

  // Memoized topological layer with cycle guard
  const layerMemo = new Map<string, number>();
  const visiting = new Set<string>();

  function getLayer(id: string): number {
    const cached = layerMemo.get(id);
    if (cached !== undefined) return cached;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const node = byId.get(id);
    let maxParent = -1;
    if (node) {
      for (const pid of node.prereq_ids) {
        if (byId.has(pid) && pid !== id) {
          maxParent = Math.max(maxParent, getLayer(pid));
        }
      }
    }
    visiting.delete(id);
    const layer = maxParent + 1;
    layerMemo.set(id, layer);
    return layer;
  }

  for (const n of filtered) {
    getLayer(n.node_id);
  }

  // Group by subject swimlane
  const subjectsToRender: Subject[] =
    subjectFilter === 'all' ? SUBJECT_ORDER : [subjectFilter];

  const layoutNodes: DagLayoutNode[] = [];
  const nodePosMap = new Map<string, DagLayoutNode>();
  const laneHeaders: DagLaneHeader[] = [];

  let cursorY = PAD_TOP;
  let maxX = PAD_LEFT + NODE_W + 80;

  for (const subj of subjectsToRender) {
    const subjNodes = filtered.filter((n) => n.subject === subj);
    if (subjNodes.length === 0) continue;

    // Group into columns by topological layer; cap column height by wrapping dense layers
    const rawCols = new Map<number, KnowledgeNode[]>();
    for (const n of subjNodes) {
      const l = layerMemo.get(n.node_id) ?? 0;
      const arr = rawCols.get(l) ?? [];
      arr.push(n);
      rawCols.set(l, arr);
    }

    const sortedLayers = Array.from(rawCols.keys()).sort((a, b) => a - b);
    // Split overly tall columns (e.g., > 7 nodes in layer 0) into sub-columns so the aspect ratio stays readable
    const expandedCols: Array<{ layer: number; items: KnowledgeNode[] }> = [];
    const maxPerCol = subjectFilter === 'all' ? 6 : 8;

    for (const l of sortedLayers) {
      const items = (rawCols.get(l) ?? []).slice().sort((a, b) => {
        if (a.sub_domain !== b.sub_domain) return a.sub_domain.localeCompare(b.sub_domain);
        if (a.unlock_week !== b.unlock_week) return a.unlock_week - b.unlock_week;
        return b.exam_weight - a.exam_weight;
      });
      for (let i = 0; i < items.length; i += maxPerCol) {
        expandedCols.push({ layer: l, items: items.slice(i, i + maxPerCol) });
      }
    }

    const maxRowsInLane = Math.max(1, ...expandedCols.map((c) => c.items.length));
    const laneHeight = maxRowsInLane * (NODE_H + ROW_GAP) - ROW_GAP + 24;
    const laneStart = cursorY;

    let unlockedInLane = 0;
    expandedCols.forEach((col, colIdx) => {
      const colHeight = col.items.length * (NODE_H + ROW_GAP) - ROW_GAP;
      const verticalOffset = (laneHeight - 24 - colHeight) / 2;

      col.items.forEach((node, rowIdx) => {
        const st = nodeStates[node.node_id];
        const unlocked = Boolean(st);
        if (unlocked) unlockedInLane += 1;

        const r = sanitizeNum(st?.[0] ?? 0, 0);
        const d = sanitizeNum(st?.[1] ?? 0, 0);
        const p = sanitizeNum(st?.[2] ?? 0, 0);
        const sDays = sanitizeNum(st?.[3] ?? 0, 0);

        const x = sanitizeNum(PAD_LEFT + colIdx * (NODE_W + COL_GAP), PAD_LEFT);
        const y = sanitizeNum(
          laneStart + 12 + verticalOffset + rowIdx * (NODE_H + ROW_GAP),
          laneStart
        );

        const placed: DagLayoutNode = {
          id: node.node_id,
          node,
          x,
          y,
          width: NODE_W,
          height: NODE_H,
          layer: col.layer,
          unlocked,
          r,
          d,
          p,
          sDays,
        };
        layoutNodes.push(placed);
        nodePosMap.set(node.node_id, placed);
        maxX = Math.max(maxX, x + NODE_W + 64);
      });
    });

    laneHeaders.push({
      subject: subj,
      label: SUBJECT_LABELS[subj],
      yStart: laneStart,
      yEnd: laneStart + laneHeight,
      nodeCount: subjNodes.length,
      unlockedCount: unlockedInLane,
    });

    cursorY += laneHeight + LANE_GAP;
  }

  const edges: DagLayoutEdge[] = [];
  for (const target of layoutNodes) {
    for (const pid of target.node.prereq_ids) {
      const src = nodePosMap.get(pid);
      if (!src) continue;
      edges.push({
        id: `${src.id}->${target.id}`,
        from: src.id,
        to: target.id,
        x1: sanitizeNum(src.x + src.width, 0),
        y1: sanitizeNum(src.y + src.height / 2, 0),
        x2: sanitizeNum(target.x, 0),
        y2: sanitizeNum(target.y + target.height / 2, 0),
        crossSubject: src.node.subject !== target.node.subject,
        satisfied: src.unlocked && src.r >= 0.65,
      });
    }
  }

  return {
    nodes: layoutNodes,
    edges,
    laneHeaders,
    width: Math.max(900, sanitizeNum(maxX, 900)),
    height: Math.max(420, sanitizeNum(cursorY + 24, 420)),
  };
}

/**
 * Find all direct and transitive ancestors & descendants of a node for DAG path highlighting.
 */
export function getRelatedDagNodeIds(
  selectedId: string | null,
  edges: DagLayoutEdge[]
): { ancestors: Set<string>; descendants: Set<string> } {
  const ancestors = new Set<string>();
  const descendants = new Set<string>();
  if (!selectedId) return { ancestors, descendants };

  const parentAdj = new Map<string, string[]>();
  const childAdj = new Map<string, string[]>();
  for (const e of edges) {
    const pList = parentAdj.get(e.to) ?? [];
    pList.push(e.from);
    parentAdj.set(e.to, pList);

    const cList = childAdj.get(e.from) ?? [];
    cList.push(e.to);
    childAdj.set(e.from, cList);
  }

  const qUp = [selectedId];
  while (qUp.length > 0) {
    const cur = qUp.pop()!;
    for (const p of parentAdj.get(cur) ?? []) {
      if (!ancestors.has(p)) {
        ancestors.add(p);
        qUp.push(p);
      }
    }
  }

  const qDown = [selectedId];
  while (qDown.length > 0) {
    const cur = qDown.pop()!;
    for (const c of childAdj.get(cur) ?? []) {
      if (!descendants.has(c)) {
        descendants.add(c);
        qDown.push(c);
      }
    }
  }

  return { ancestors, descendants };
}

/**
 * Map a node's FSRS R/D/P metric onto cohesive warm-desk / archival colors (never neon purple).
 */
export function getMetricHeatColor(
  unlocked: boolean,
  metricValue: number
): { bg: string; border: string; text: string; bar: string } {
  if (!unlocked) {
    return {
      bg: '#14100d',
      border: 'rgba(180, 150, 110, 0.22)',
      text: '#9c9284',
      bar: '#4a433b',
    };
  }
  if (metricValue >= 0.82) {
    return {
      bg: '#132119',
      border: 'rgba(52, 211, 153, 0.65)',
      text: '#a7f3d0',
      bar: '#34d399',
    };
  }
  if (metricValue >= 0.6) {
    return {
      bg: '#231b11',
      border: 'rgba(212, 170, 92, 0.72)',
      text: '#f5d999',
      bar: '#d4aa5c',
    };
  }
  return {
    bg: '#281312',
    border: 'rgba(220, 38, 38, 0.72)',
    text: '#fca5a5',
    bar: '#ef4444',
  };
}

/**
 * Simulate exam-hall memory recall corruption based on current FSRS retrievability R
 * and the node's linked FullKnowledgeCard canonical formula + corruption variants.
 */
export function simulateRecallPreview(
  node: KnowledgeNode,
  stateTuple: NodeStateTuple | undefined,
  fullCards: FullKnowledgeCard[]
): RecallPreviewResult {
  const relatedFullCards = fullCards.filter(
    (fc) => fc.parent_node_id === node.node_id || fc.card_id === node.node_id
  );
  const formulaCard = relatedFullCards.find((fc) => fc.canonical_formula?.sympy_expr);
  const canonicalExpr = formulaCard?.canonical_formula?.sympy_expr ?? null;
  const canonicalLatex = formulaCard?.canonical_formula?.latex ?? null;

  if (!stateTuple) {
    return {
      level: 'blank',
      levelLabel: '未学习（空白）',
      retrievability: 0,
      formulaText: null,
      canonicalLatex,
      trapWarning: '当前周尚未解锁该考点，考场遇到大概率直接弃题或盲蒙。',
      explanation: '请先在第一幕或强化阶段分配学时解锁前置与本考点。',
      relatedFullCards,
    };
  }

  const r = sanitizeNum(stateTuple[0], 0);
  let level: CorruptionLevel;
  let levelLabel: string;
  let explanation: string;

  if (r >= 0.85) {
    level = 'clear';
    levelLabel = '清晰提取 (Clear)';
    explanation = 'FSRS 提取率 R ≥ 85%，考场可直接精准写出核心定理、边界条件与公式。';
  } else if (r >= 0.62) {
    level = 'foggy';
    levelLabel = '边界模糊 (Foggy)';
    explanation = '提取率 62%–85%，主体框架在，但系数、正负号或前提条件容易混淆，需耗时验算。';
  } else if (r >= 0.35) {
    level = 'corrupted';
    levelLabel = '记忆畸变 (Corrupted)';
    explanation = '提取率 35%–62%，大脑会自动补全错误变体公式（高危陷阱），亟需间隔复习！';
  } else {
    level = 'blank';
    levelLabel = '严重遗忘 (Blank)';
    explanation = '提取率 < 35%，考场脑海一片空白，仅残留“好像见过”的熟悉感。';
  }

  if (level === 'clear') {
    return {
      level,
      levelLabel,
      retrievability: r,
      formulaText: canonicalLatex || canonicalExpr,
      canonicalLatex,
      trapWarning: null,
      explanation,
      relatedFullCards,
    };
  }

  const matchedVariant = formulaCard?.corruption_variants?.find((v) => v.level === level);
  if (matchedVariant) {
    return {
      level,
      levelLabel,
      retrievability: r,
      formulaText: matchedVariant.sympy_expr,
      canonicalLatex,
      trapWarning:
        matchedVariant.trap_name || matchedVariant.note || node.common_traps[0] || null,
      explanation,
      relatedFullCards,
    };
  }

  return {
    level,
    levelLabel,
    retrievability: r,
    formulaText:
      level === 'blank'
        ? '???（公式与结论提取失败）'
        : canonicalLatex || canonicalExpr
          ? `${canonicalLatex || canonicalExpr}  [条件/符号存疑]`
          : null,
    canonicalLatex,
    trapWarning: node.common_traps[0] ?? null,
    explanation,
    relatedFullCards,
  };
}

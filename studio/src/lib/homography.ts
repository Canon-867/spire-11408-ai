export type DeskSurfaceId = 'paper' | 'card' | 'scratch' | 'lcd';

export type QuadPoints = [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
];

export interface DeskQuadConfig {
  id: DeskSurfaceId;
  w: number;
  h: number;
  /** Percentage coordinates [x%, y%] in top-left, top-right, bottom-right, bottom-left order */
  pts: QuadPoints;
}

export type DeskTransforms = Record<DeskSurfaceId, string>;

export const DESK_BASE_WIDTH = 1376;
export const DESK_BASE_HEIGHT = 768;

/**
 * Exact 4-corner calibrated quads for the 75° walnut exam desk baseplate (1376x768 / 1280x714).
 */
export const DESK_QUADS: Record<DeskSurfaceId, DeskQuadConfig> = {
  paper: {
    id: 'paper',
    w: 1040,
    h: 640,
    pts: [
      [24.1, 13.3],
      [77.6, 12.6],
      [84.3, 83.2],
      [19.4, 82.8],
    ],
  },
  card: {
    id: 'card',
    w: 240,
    h: 150,
    pts: [
      [4.3, 22.4],
      [16.3, 14.8],
      [18.9, 24.4],
      [6.7, 32.8],
    ],
  },
  scratch: {
    id: 'scratch',
    w: 210,
    h: 340,
    pts: [
      [0.4, 40.4],
      [13.7, 36.8],
      [15.4, 81.2],
      [0.4, 85.4],
    ],
  },
  lcd: {
    id: 'lcd',
    w: 112,
    h: 64,
    pts: [
      [88.1, 28.0],
      [93.1, 25.8],
      [94.3, 29.8],
      [89.2, 32.0],
    ],
  },
};

const IDENTITY_MATRIX3D = 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)';

/**
 * Solve the 8x8 homography linear system via Gaussian elimination with partial pivoting
 * and format as a CSS `matrix3d(...)` transform string mapping `(0,0)-(srcW,srcH)` onto `dst`.
 */
export function computeMatrix3d(srcW: number, srcH: number, dst: QuadPoints): string {
  if (!Number.isFinite(srcW) || !Number.isFinite(srcH) || srcW <= 0 || srcH <= 0) {
    return IDENTITY_MATRIX3D;
  }

  const src: QuadPoints = [
    [0, 0],
    [srcW, 0],
    [srcW, srcH],
    [0, srcH],
  ];

  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [X, Y] = dst[i];
    if (!Number.isFinite(X) || !Number.isFinite(Y)) {
      return IDENTITY_MATRIX3D;
    }
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]);
    b.push(Y);
  }

  const n = 8;
  for (let i = 0; i < n; i++) {
    let maxR = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(A[r][i]) > Math.abs(A[maxR][i])) {
        maxR = r;
      }
    }
    [A[i], A[maxR]] = [A[maxR], A[i]];
    [b[i], b[maxR]] = [b[maxR], b[i]];

    const pivot = A[i][i];
    if (Math.abs(pivot) < 1e-12) {
      return IDENTITY_MATRIX3D;
    }

    for (let c = i; c < n; c++) {
      A[i][c] /= pivot;
    }
    b[i] /= pivot;

    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = A[r][i];
      if (f === 0) continue;
      for (let c = i; c < n; c++) {
        A[r][c] -= f * A[i][c];
      }
      b[r] -= f * b[i];
    }
  }

  const [h11, h12, h13, h21, h22, h23, h31, h32] = b;
  const m = [h11, h21, 0, h31, h12, h22, 0, h32, 0, 0, 1, 0, h13, h23, 0, 1];
  return `matrix3d(${m.map((v) => v.toFixed(9)).join(',')})`;
}

/**
 * Compute calibrated CSS `matrix3d(...)` transforms for all 4 physical desk surfaces
 * given the current rendered stage pixel dimensions `(stageW, stageH)`.
 */
export function computeDeskTransforms(stageW: number, stageH: number): DeskTransforms {
  if (!Number.isFinite(stageW) || !Number.isFinite(stageH) || stageW <= 0 || stageH <= 0) {
    return {
      paper: IDENTITY_MATRIX3D,
      card: IDENTITY_MATRIX3D,
      scratch: IDENTITY_MATRIX3D,
      lcd: IDENTITY_MATRIX3D,
    };
  }

  const buildFor = (cfg: DeskQuadConfig): string => {
    const dst = cfg.pts.map(([px, py]) => [(stageW * px) / 100, (stageH * py) / 100]) as QuadPoints;
    return computeMatrix3d(cfg.w, cfg.h, dst);
  };

  return {
    paper: buildFor(DESK_QUADS.paper),
    card: buildFor(DESK_QUADS.card),
    scratch: buildFor(DESK_QUADS.scratch),
    lcd: buildFor(DESK_QUADS.lcd),
  };
}

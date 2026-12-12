import React, { useEffect, useRef, useState } from 'react';
import {
  computeDeskTransforms,
  DESK_QUADS,
  type DeskTransforms,
} from '../../lib/homography';

export type DeskLightingMode = 'daylight' | 'lamp' | 'winter';

export interface DeskLightingPreset {
  id: DeskLightingMode;
  label: string;
  contrast: number;
  sepia: number;
  sat: number;
}

export const DESK_LIGHTING_MODES: Record<DeskLightingMode, DeskLightingPreset> = {
  daylight: {
    id: 'daylight',
    label: '☀ 考场自然光',
    contrast: 1.0,
    sepia: 0.0,
    sat: 0.98,
  },
  lamp: {
    id: 'lamp',
    label: '💡 暖黄台灯',
    contrast: 1.03,
    sepia: 0.14,
    sat: 1.08,
  },
  winter: {
    id: 'winter',
    label: '☁ 冬日晴窗',
    contrast: 0.97,
    sepia: 0.0,
    sat: 0.9,
  },
};

export interface DeskStageProps {
  lightingMode: DeskLightingMode;
  exposure: number;
  cardSlot?: React.ReactNode;
  scratchSlot?: React.ReactNode;
  lcdSlot?: React.ReactNode;
  paperSlot?: React.ReactNode;
  topHud?: React.ReactNode;
  bottomDock?: React.ReactNode;
  modalOverlay?: React.ReactNode;
  drawerOverlay?: React.ReactNode;
  onDropJsonText?: (jsonText: string, filename: string) => void;
  children?: React.ReactNode;
}

export const DeskStage: React.FC<DeskStageProps> = ({
  lightingMode,
  exposure,
  cardSlot,
  scratchSlot,
  lcdSlot,
  paperSlot,
  topHud,
  bottomDock,
  modalOverlay,
  drawerOverlay,
  onDropJsonText,
  children,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [imgSrc, setImgSrc] = useState<string>('/assets/exam_desk_daylight.webp');
  const [transforms, setTransforms] = useState<DeskTransforms>(() =>
    computeDeskTransforms(1376, 768)
  );
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setTransforms(computeDeskTransforms(w, h));
      }
    };

    update();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => update());
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const light = DESK_LIGHTING_MODES[lightingMode];
  const safeExposure = Math.max(0.82, Math.min(1.22, exposure));
  const photoFilter = `brightness(${safeExposure.toFixed(2)}) contrast(${light.contrast}) sepia(${light.sepia}) saturate(${light.sat})`;

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!onDropJsonText) return;
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!onDropJsonText) return;
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    if (!onDropJsonText) return;
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const text = await file.text();
    onDropJsonText(text, file.name);
  };

  return (
    <div className="cinema-wrapper">
      <div
        ref={stageRef}
        data-testid="desk-stage"
        className="desk-stage"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* 1. Photorealistic 75-degree Walnut Exam Desk Baseplate */}
        <img
          src={imgSrc}
          alt="75° 俯视实拍胡桃木考研书桌"
          className="desk-photo"
          style={{ filter: photoFilter }}
          onError={() => {
            if (imgSrc !== '/assets/exam_desk_daylight.jpg') {
              setImgSrc('/assets/exam_desk_daylight.jpg');
            }
          }}
        />

        {/* Subtle warm walnut vignette so outer HUD stays legible without darkening center paper */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at 52% 48%, transparent 56%, rgba(13, 10, 8, 0.36) 100%)',
          }}
        />

        {/* 2. Projected Surface A: Top-Left Admission Card (240x150) */}
        <div
          id="surf-card"
          className="projected-surface pointer-events-none"
          style={{
            width: `${DESK_QUADS.card.w}px`,
            height: `${DESK_QUADS.card.h}px`,
            transform: transforms.card,
          }}
        >
          {cardSlot}
        </div>

        {/* 3. Projected Surface B: Mid-Left Lined Scratch Pad (210x340) */}
        <div
          id="surf-scratch"
          className="projected-surface pointer-events-none"
          style={{
            width: `${DESK_QUADS.scratch.w}px`,
            height: `${DESK_QUADS.scratch.h}px`,
            transform: transforms.scratch,
          }}
        >
          {scratchSlot}
        </div>

        {/* 4. Projected Surface C: Top-Right Digital Stopwatch LCD (112x64) */}
        <div
          id="surf-lcd"
          className="projected-surface pointer-events-none"
          style={{
            width: `${DESK_QUADS.lcd.w}px`,
            height: `${DESK_QUADS.lcd.h}px`,
            transform: transforms.lcd,
          }}
        >
          {lcdSlot}
        </div>

        {/* 5. Projected Surface D: Center ~70% Unfolded A3 Physical Paper (1040x640) */}
        <div
          id="surf-paper"
          className="projected-surface"
          style={{
            width: `${DESK_QUADS.paper.w}px`,
            height: `${DESK_QUADS.paper.h}px`,
            transform: transforms.paper,
          }}
        >
          {paperSlot}
        </div>

        {/* 6. Collapsible Drawer Overlay (Knowledge Deck / StarMap) */}
        {drawerOverlay}

        {/* 7. Centered Spire Decision / Wave-2 Dark-Glass Modal Overlay */}
        {modalOverlay}

        {/* 8. Slim Top Broadcast HUD */}
        {topHud}

        {/* 9. Bottom Monologue & 40-Week Timeline Scrubber */}
        {bottomDock}

        {children}

        {/* Drag-and-drop JSON drop indicator */}
        {isDragOver && (
          <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-[#0d0a08]/75 backdrop-blur-xs border-2 border-dashed border-[#d4aa5c]/70">
            <div className="spire-gold-badge rounded-xl px-6 py-4 text-center">
              <div className="text-sm font-bold text-[#d4aa5c]">松开即可载入 11408 实况日志</div>
              <div className="mt-1 text-xs text-[#f3ede2]/75">
                支持 .run_log.json（0.2.0 / 0.3.0 格式）
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

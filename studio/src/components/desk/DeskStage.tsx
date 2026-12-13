import React, { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import {
  computeDeskTransforms,
  DESK_QUADS,
  type DeskTransforms,
} from '../../lib/homography';
import type { UnifiedExamPayload, UnifiedExamQuestion } from '../../lib/irtEngine';
import type { CompactRunLog, StudioViewMode } from '../../types/schema';
import {
  InscryptionDesk3D,
  type DeskCameraPreset,
  type DeskInteractiveTarget,
} from './InscryptionDesk3D';

export type { DeskCameraPreset, DeskInteractiveTarget };
export type DeskLightingMode = 'daylight' | 'lamp' | 'winter';

export interface DeskLightingPreset {
  id: DeskLightingMode;
  label: string;
  contrast: number;
  sepia: number;
  sat: number;
}

export const DESK_LIGHTING_MODES: Record<DeskLightingMode, DeskLightingPreset> = {
  lamp: {
    id: 'lamp',
    label: '🕯 冥刻台灯',
    contrast: 1.03,
    sepia: 0.14,
    sat: 1.08,
  },
  daylight: {
    id: 'daylight',
    label: '☀ 考场自然光',
    contrast: 1.0,
    sepia: 0.0,
    sat: 0.98,
  },
  winter: {
    id: 'winter',
    label: '☁ 凛冬寒窗',
    contrast: 0.97,
    sepia: 0.0,
    sat: 0.9,
  },
};

const CAMERA_PRESET_LABELS: Array<{ id: DeskCameraPreset; label: string }> = [
  { id: 'overview', label: '全桌俯视' },
  { id: 'paper', label: '聚焦考卷' },
  { id: 'map', label: '聚焦卷轴' },
  { id: 'dramatic', label: '冥刻低角' },
];

export interface DeskStageProps {
  lightingMode: DeskLightingMode;
  exposure: number;
  renderMode?: '3d' | 'photo';
  pause3D?: boolean;
  cameraPreset?: DeskCameraPreset;
  onChangeCameraPreset?: (preset: DeskCameraPreset) => void;
  run?: CompactRunLog;
  currentStep?: number;
  viewMode?: StudioViewMode;
  examPayload?: UnifiedExamPayload | null;
  activeExamQuestion?: UnifiedExamQuestion | null;
  onSelectDeskObject?: (target: DeskInteractiveTarget) => void;
  desk3dOverlay?: React.ReactNode;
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
  renderMode = 'photo',
  pause3D = false,
  cameraPreset = 'overview',
  onChangeCameraPreset,
  run,
  currentStep = 1,
  viewMode = 'replay',
  examPayload = null,
  activeExamQuestion = null,
  onSelectDeskObject,
  desk3dOverlay,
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

  const is3D = renderMode === '3d' && Boolean(run);

  useEffect(() => {
    if (is3D) return;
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
  }, [is3D]);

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
        {is3D && run ? (
          /* 1A. Real-Time Three.js Inscryption 3D Tabletop */
          <>
            <InscryptionDesk3D
              lightingMode={lightingMode}
              exposure={safeExposure}
              cameraPreset={cameraPreset}
              paused={pause3D}
              run={run}
              currentStep={currentStep}
              viewMode={viewMode}
              examPayload={examPayload}
              activeExamQuestion={activeExamQuestion}
              onSelectDeskObject={onSelectDeskObject}
            />
            {onChangeCameraPreset && (viewMode === 'replay' || viewMode === 'exam') && (
              <div
                aria-label="3D 机位切换"
                className="absolute bottom-[88px] left-3 z-20 flex items-center gap-1 rounded-lg bg-[#120e0a]/90 border border-[#d4aa5c]/35 px-2 py-1 text-[10px] text-[#f3ede2] shadow-lg"
              >
                <Camera className="w-3 h-3 text-[#d4aa5c] mr-0.5" />
                {CAMERA_PRESET_LABELS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => onChangeCameraPreset(cam.id)}
                    className={`px-1.5 py-0.5 rounded transition-colors ${
                      cameraPreset === cam.id
                        ? 'bg-[#d4aa5c] text-[#0d0a08] font-bold'
                        : 'text-[#f3ede2]/75 hover:text-[#f3ede2]'
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>
            )}
            {desk3dOverlay}
          </>
        ) : (
          /* 1B. Preserved 2D Photorealistic Fallback Mode (JSDOM & manual 2D switch) */
          <>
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

            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse at 52% 48%, transparent 56%, rgba(13, 10, 8, 0.36) 100%)',
              }}
            />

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
          </>
        )}

        {/* 6. Collapsible Drawer Overlay (Knowledge Deck / StarMap) */}
        {drawerOverlay}

        {/* 7. Centered Spire Decision / Dark-Glass Modal Overlay */}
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


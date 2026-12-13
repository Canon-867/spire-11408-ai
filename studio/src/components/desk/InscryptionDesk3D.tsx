import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  renderAdmissionCardCanvas,
  renderExamPaperCanvas,
  renderMapScrollCanvas,
  renderScratchPadCanvas,
  renderStopwatchCanvas,
} from '../../lib/desk3dTextures';
import type { UnifiedExamPayload, UnifiedExamQuestion } from '../../lib/irtEngine';
import type { CompactRunLog, StudioViewMode } from '../../types/schema';
import type { DeskLightingMode } from './DeskStage';

export type DeskCameraPreset = 'overview' | 'paper' | 'map' | 'dramatic';
export type DeskInteractiveTarget = 'paper' | 'map' | 'deck' | 'stopwatch';

export interface InscryptionDesk3DProps {
  lightingMode: DeskLightingMode;
  exposure: number;
  cameraPreset: DeskCameraPreset;
  paused?: boolean;
  run: CompactRunLog;
  currentStep: number;
  viewMode: StudioViewMode;
  examPayload?: UnifiedExamPayload | null;
  activeExamQuestion?: UnifiedExamQuestion | null;
  onSelectDeskObject?: (target: DeskInteractiveTarget) => void;
}

const CAMERA_TARGETS: Record<
  DeskCameraPreset,
  { pos: [number, number, number]; look: [number, number, number] }
> = {
  overview: { pos: [0, 7.6, 5.25], look: [0, 0.05, 0.2] },
  paper: { pos: [0.08, 4.95, 2.35], look: [0.05, 0.08, 0.65] },
  map: { pos: [0, 4.65, 0.75], look: [0, 0.14, -2.05] },
  dramatic: { pos: [-0.85, 4.55, 6.45], look: [0.1, 0.25, -0.3] },
};

const HOVER_LABELS: Record<DeskInteractiveTarget, string> = {
  paper: '点击 3D 考卷 · 进入真卷做题与 IRT 采分审计',
  map: '点击桌顶卷轴 · 展开 40 周线性进度地图',
  deck: '点击 11408 牌堆 · 展开知识卡组与 78 节点星图',
  stopwatch: '点击考桌秒表 · 切入时间演播与考场节拍',
};

function createCurvedPaperGeometry(
  width: number,
  height: number,
  segW = 38,
  segH = 18
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height, segW, segH);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / (width * 0.5); // -1..1
    const ny = y / (height * 0.5); // -1..1
    // Physical open-book arch: subtle dip at spine center (nx=0), gentle dome on left/right spreads,
    // plus softly curled outer corners
    const spreadDome = Math.sin(Math.abs(nx) * Math.PI) * 0.075;
    const cornerCurl = Math.pow(Math.max(0, Math.abs(nx) - 0.58), 2) * (ny < -0.25 ? 0.14 : 0.07);
    const zLift = spreadDome + cornerCurl;
    pos.setZ(i, zLift);
  }
  geo.computeVertexNormals();
  return geo;
}

function createArchedScrollGeometry(
  width: number,
  height: number,
  segW = 32,
  segH = 10
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height, segW, segH);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const nx = x / (width * 0.5);
    const curl = Math.pow(Math.abs(nx), 4) * 0.08 + Math.sin(nx * Math.PI * 2) * 0.008;
    pos.setZ(i, curl);
  }
  geo.computeVertexNormals();
  return geo;
}

export const InscryptionDesk3D: React.FC<InscryptionDesk3DProps> = ({
  lightingMode,
  exposure,
  cameraPreset,
  paused = false,
  run,
  currentStep,
  viewMode,
  examPayload = null,
  activeExamQuestion = null,
  onSelectDeskObject,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<DeskInteractiveTarget | null>(null);

  // Refs synced to RAF loop without recreating WebGL scene
  const lightingRef = useRef(lightingMode);
  const exposureRef = useRef(exposure);
  const presetRef = useRef(cameraPreset);
  const pausedRef = useRef(paused);
  const stepRef = useRef(currentStep);
  const onSelectRef = useRef(onSelectDeskObject);
  const paperBounceRef = useRef(0);
  const shadowFramesLeftRef = useRef(20);

  lightingRef.current = lightingMode;
  exposureRef.current = exposure;
  presetRef.current = cameraPreset;
  pausedRef.current = paused;
  stepRef.current = currentStep;
  onSelectRef.current = onSelectDeskObject;

  // Dynamic 2D canvases backing live Three.js CanvasTextures
  const canvasesRef = useRef<{
    paper: HTMLCanvasElement;
    card: HTMLCanvasElement;
    scratch: HTMLCanvasElement;
    lcd: HTMLCanvasElement;
    map: HTMLCanvasElement;
  } | null>(null);

  const texturesRef = useRef<{
    paper?: THREE.CanvasTexture;
    card?: THREE.CanvasTexture;
    scratch?: THREE.CanvasTexture;
    lcd?: THREE.CanvasTexture;
    map?: THREE.CanvasTexture;
  }>({});

  if (!canvasesRef.current && typeof document !== 'undefined') {
    canvasesRef.current = {
      paper: document.createElement('canvas'),
      card: document.createElement('canvas'),
      scratch: document.createElement('canvas'),
      lcd: document.createElement('canvas'),
      map: document.createElement('canvas'),
    };
  }

  // Trigger shadow rebaking when scene state changes
  useEffect(() => {
    shadowFramesLeftRef.current = 25;
  }, [lightingMode, currentStep, viewMode, activeExamQuestion]);

  // Update dynamic CanvasTextures whenever run/step/view/question changes
  useEffect(() => {
    const c = canvasesRef.current;
    if (!c) return;

    renderExamPaperCanvas(c.paper, {
      run,
      currentStep,
      viewMode,
      examPayload,
      activeQuestion: activeExamQuestion,
    });
    renderAdmissionCardCanvas(c.card, run, currentStep);
    renderScratchPadCanvas(c.scratch, run, currentStep, activeExamQuestion);
    renderMapScrollCanvas(c.map, run, currentStep);

    const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
    const topLabel = viewMode === 'exam' ? 'EXAM 180M' : currentStep > 40 ? 'FINAL' : `WEEK ${weekRec.week}`;
    const digits =
      viewMode === 'exam' && examPayload
        ? `${examPayload.totalAwarded.toFixed(0)}/${examPayload.totalMax}`
        : `${String(Math.round(weekRec.hours_cumulative)).padStart(4, '0')}h`;
    renderStopwatchCanvas(c.lcd, topLabel, digits);

    if (texturesRef.current.paper) texturesRef.current.paper.needsUpdate = true;
    if (texturesRef.current.card) texturesRef.current.card.needsUpdate = true;
    if (texturesRef.current.scratch) texturesRef.current.scratch.needsUpdate = true;
    if (texturesRef.current.lcd) texturesRef.current.lcd.needsUpdate = true;
    if (texturesRef.current.map) texturesRef.current.map.needsUpdate = true;

    paperBounceRef.current = 1.0;
  }, [run, currentStep, viewMode, examPayload, activeExamQuestion]);

  useEffect(() => {
    const container = mountRef.current;
    const c = canvasesRef.current;
    if (!container || !c) return;

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080604);
    scene.fog = new THREE.FogExp2(0x080604, 0.045);

    const initW = Math.max(container.clientWidth, 640);
    const initH = Math.max(container.clientHeight, 360);
    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 60);
    const initTarget = CAMERA_TARGETS[presetRef.current];
    camera.position.set(...initTarget.pos);
    camera.lookAt(...initTarget.look);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(initW, initH);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = exposureRef.current;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // --- Textures ---
    const texLoader = new THREE.TextureLoader();
    const bumpShadow = () => {
      shadowFramesLeftRef.current = Math.max(shadowFramesLeftRef.current, 2);
    };
    const woodTex = track(texLoader.load('/assets/art/wood_desk_tex.webp', bumpShadow));
    woodTex.colorSpace = THREE.SRGBColorSpace;
    woodTex.wrapS = THREE.RepeatWrapping;
    woodTex.wrapT = THREE.RepeatWrapping;
    woodTex.repeat.set(2, 1.4);

    const cardBackTex = track(texLoader.load('/assets/art/card_back_art.webp', bumpShadow));
    cardBackTex.colorSpace = THREE.SRGBColorSpace;

    const paperTex = track(new THREE.CanvasTexture(c.paper));
    paperTex.colorSpace = THREE.SRGBColorSpace;
    paperTex.anisotropy = 4;

    const cardTex = track(new THREE.CanvasTexture(c.card));
    cardTex.colorSpace = THREE.SRGBColorSpace;

    const scratchTex = track(new THREE.CanvasTexture(c.scratch));
    scratchTex.colorSpace = THREE.SRGBColorSpace;

    const lcdTex = track(new THREE.CanvasTexture(c.lcd));
    lcdTex.colorSpace = THREE.SRGBColorSpace;

    const mapTex = track(new THREE.CanvasTexture(c.map));
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.anisotropy = 2;

    texturesRef.current = {
      paper: paperTex,
      card: cardTex,
      scratch: scratchTex,
      lcd: lcdTex,
      map: mapTex,
    };

    // --- 1. Dramatic Inscryption Lighting Rig ---
    const hemiLight = new THREE.HemisphereLight(0x403224, 0x100c08, 0.35);
    scene.add(hemiLight);

    // Overhead hanging banker lamp spotlight
    const lampSpot = new THREE.SpotLight(0xffc178, 86, 22, 0.68, 0.65, 1.3);
    lampSpot.position.set(0.15, 6.2, -0.35);
    lampSpot.target.position.set(0, 0, 0.25);
    lampSpot.castShadow = true;
    lampSpot.shadow.mapSize.width = 1024;
    lampSpot.shadow.mapSize.height = 1024;
    lampSpot.shadow.camera.near = 1.5;
    lampSpot.shadow.camera.far = 14;
    lampSpot.shadow.bias = -0.0005;
    scene.add(lampSpot);
    scene.add(lampSpot.target);

    // Daylight / winter directional light
    const sunDir = new THREE.DirectionalLight(0xfff0d6, 0.4);
    sunDir.position.set(-4.5, 7.2, 3.8);
    sunDir.castShadow = false;
    sunDir.shadow.mapSize.width = 1024;
    sunDir.shadow.mapSize.height = 1024;
    sunDir.shadow.camera.left = -7;
    sunDir.shadow.camera.right = 7;
    sunDir.shadow.camera.top = 5;
    sunDir.shadow.camera.bottom = -5;
    sunDir.shadow.bias = -0.0006;
    scene.add(sunDir);

    // Cool moonlight / cabin rim light from upper right
    const rimDir = new THREE.DirectionalLight(0x5f7da6, 0.55);
    rimDir.position.set(5.5, 4.2, -4.5);
    scene.add(rimDir);

    // Flickering wax candle light on left edge of table
    const candleLight = new THREE.PointLight(0xff8c38, 7.5, 7.2, 1.6);
    candleLight.position.set(-4.15, 1.15, -1.55);
    candleLight.castShadow = false;
    scene.add(candleLight);

    // Visible Hanging Banker Lamp Fixture + Volumetric Beam Cone
    const lampRig = new THREE.Group();
    lampRig.position.set(0.15, 5.15, -0.55);
    const cordMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 8)),
      track(new THREE.MeshStandardMaterial({ color: 0x1c1713, roughness: 0.9 }))
    );
    cordMesh.position.y = 1.1;
    lampRig.add(cordMesh);

    const shadeMesh = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.72, 0.42, 20, 1, true)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0x1f4931,
          roughness: 0.38,
          metalness: 0.25,
          side: THREE.DoubleSide,
        })
      )
    );
    lampRig.add(shadeMesh);

    const bulbMesh = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.14, 12, 12)),
      track(
        new THREE.MeshBasicMaterial({
          color: 0xffdf9e,
        })
      )
    );
    bulbMesh.position.y = -0.06;
    lampRig.add(bulbMesh);

    const beamMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffc67c,
        transparent: true,
        opacity: 0.055,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    const beamCone = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.55, 3.65, 5.2, 24, 1, true)),
      beamMat
    );
    beamCone.position.y = -2.65;
    lampRig.add(beamCone);
    scene.add(lampRig);

    // --- 2. Multi-Plank Weathered Wooden Cabin Desk ---
    const deskGroup = new THREE.Group();
    const plankMat = track(
      new THREE.MeshStandardMaterial({
        map: woodTex,
        color: 0x99795c,
        roughness: 0.84,
        metalness: 0.04,
      })
    );
    const plankCount = 7;
    const plankDepth = 7.4 / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const zCenter = -3.7 + (i + 0.5) * plankDepth;
      const geo = track(new THREE.BoxGeometry(11.8, 0.28, plankDepth - 0.03));
      const plank = new THREE.Mesh(geo, plankMat);
      plank.position.set(0, -0.14 + ((i % 2) * 0.004 - 0.002), zCenter);
      plank.receiveShadow = true;
      deskGroup.add(plank);
    }

    // Dark cabin backdrop void plane beneath table
    const floorBackdrop = new THREE.Mesh(
      track(new THREE.PlaneGeometry(34, 24)),
      track(new THREE.MeshStandardMaterial({ color: 0x070504, roughness: 1 }))
    );
    floorBackdrop.rotation.x = -Math.PI / 2;
    floorBackdrop.position.y = -0.5;
    scene.add(floorBackdrop);
    scene.add(deskGroup);

    // --- 3. 3D Wax Candle + Brass Holder (Upper-Left) ---
    const candleGroup = new THREE.Group();
    candleGroup.position.set(-4.15, 0, -1.55);
    const holderMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.32, 0.38, 0.09, 18)),
      track(new THREE.MeshStandardMaterial({ color: 0x70542c, roughness: 0.42, metalness: 0.72 }))
    );
    holderMesh.position.y = 0.045;
    holderMesh.castShadow = true;
    holderMesh.receiveShadow = true;
    candleGroup.add(holderMesh);

    const waxMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.14, 0.16, 0.76, 16)),
      track(new THREE.MeshStandardMaterial({ color: 0xe8ddc6, roughness: 0.75 }))
    );
    waxMesh.position.y = 0.47;
    waxMesh.castShadow = true;
    candleGroup.add(waxMesh);

    const flameMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffb347,
      })
    );
    const flameMesh = new THREE.Mesh(track(new THREE.ConeGeometry(0.065, 0.22, 10)), flameMat);
    flameMesh.position.y = 0.98;
    candleGroup.add(flameMesh);
    scene.add(candleGroup);

    // --- 4. Interactive Targets List for Raycasting ---
    const interactiveRoots: Array<{ target: DeskInteractiveTarget; object: THREE.Object3D }> = [];

    // --- 5. Curved-Spine 3D Exam Paper Booklet (Center) ---
    const paperGroup = new THREE.Group();
    paperGroup.position.set(0.1, 0.03, 0.62);

    // Under-stack paper sheets (4 stacked lower pages giving real thickness)
    const underPaperMat = track(
      new THREE.MeshStandardMaterial({ color: 0xdccbb0, roughness: 0.92, side: THREE.DoubleSide })
    );
    for (let s = 0; s < 4; s++) {
      const sheetGeo = track(new THREE.BoxGeometry(5.28 - s * 0.02, 0.012, 3.4 - s * 0.02));
      const sheet = new THREE.Mesh(sheetGeo, underPaperMat);
      sheet.position.set((s - 1.5) * 0.015, s * 0.011, 0);
      sheet.rotation.y = (s % 2 === 0 ? 1 : -1) * 0.008;
      sheet.castShadow = true;
      sheet.receiveShadow = true;
      paperGroup.add(sheet);
    }

    const topPaperGeo = track(createCurvedPaperGeometry(5.22, 3.36, 38, 18));
    const topPaperMat = track(
      new THREE.MeshStandardMaterial({
        map: paperTex,
        roughness: 0.86,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );
    const topPaperMesh = new THREE.Mesh(topPaperGeo, topPaperMat);
    topPaperMesh.rotation.x = -Math.PI / 2;
    topPaperMesh.position.y = 0.055;
    topPaperMesh.castShadow = true;
    topPaperMesh.receiveShadow = true;
    paperGroup.add(topPaperMesh);

    scene.add(paperGroup);
    interactiveRoots.push({ target: 'paper', object: paperGroup });

    // --- 6. 3D Unrolled Progress Map Scroll + Moving Wooden Pawn (Upper Desk) ---
    const mapGroup = new THREE.Group();
    mapGroup.position.set(0.05, 0.05, -2.02);

    const scrollMat = track(
      new THREE.MeshStandardMaterial({
        map: mapTex,
        roughness: 0.88,
        side: THREE.DoubleSide,
      })
    );
    const scrollPlane = new THREE.Mesh(track(createArchedScrollGeometry(6.1, 1.48, 32, 10)), scrollMat);
    scrollPlane.rotation.x = -Math.PI / 2;
    scrollPlane.position.y = 0.04;
    scrollPlane.castShadow = true;
    scrollPlane.receiveShadow = true;
    mapGroup.add(scrollPlane);

    const rollerGeo = track(new THREE.CylinderGeometry(0.095, 0.095, 1.72, 14));
    const rollerMat = track(new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.72 }));
    const brassCapGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14));
    const brassMat = track(
      new THREE.MeshStandardMaterial({ color: 0xb68b44, roughness: 0.35, metalness: 0.75 })
    );

    [-3.06, 3.06].forEach((rx) => {
      const roller = new THREE.Mesh(rollerGeo, rollerMat);
      roller.rotation.x = Math.PI / 2;
      roller.position.set(rx, 0.095, 0);
      roller.castShadow = true;
      mapGroup.add(roller);

      [-0.9, 0.9].forEach((capZ) => {
        const cap = new THREE.Mesh(brassCapGeo, brassMat);
        cap.rotation.x = Math.PI / 2;
        cap.position.set(rx, 0.095, capZ);
        mapGroup.add(cap);
      });
    });

    // 3D Carved Wooden Pawn figurine tracking currentStep along the scroll
    const pawnGroup = new THREE.Group();
    const pawnMat = track(
      new THREE.MeshStandardMaterial({ color: 0xc23b2b, roughness: 0.52, metalness: 0.08 })
    );
    const pawnBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.15, 0.08, 14)), pawnMat);
    pawnBase.position.y = 0.04;
    pawnBase.castShadow = true;
    const pawnBody = new THREE.Mesh(track(new THREE.ConeGeometry(0.095, 0.28, 14)), pawnMat);
    pawnBody.position.y = 0.2;
    pawnBody.castShadow = true;
    const pawnHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.075, 14, 12)), pawnMat);
    pawnHead.position.y = 0.36;
    pawnHead.castShadow = true;
    pawnGroup.add(pawnBase, pawnBody, pawnHead);
    pawnGroup.position.set(-2.7, 0.07, 0.1);
    mapGroup.add(pawnGroup);

    scene.add(mapGroup);
    interactiveRoots.push({ target: 'map', object: mapGroup });

    // --- 7. 3D 11408 Knowledge Deck Card Stack (Left of Paper) ---
    const deckGroup = new THREE.Group();
    deckGroup.position.set(-3.55, 0.02, 0.05);
    deckGroup.rotation.y = 0.14;

    const cardSideMat = track(new THREE.MeshStandardMaterial({ color: 0xc7b495, roughness: 0.9 }));
    const cardTopMat = track(
      new THREE.MeshStandardMaterial({ map: cardBackTex, roughness: 0.72, metalness: 0.05 })
    );
    const cardBodyMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.06, 0.22, 1.54)),
      [cardSideMat, cardSideMat, cardTopMat, cardSideMat, cardSideMat, cardSideMat]
    );
    cardBodyMesh.position.y = 0.11;
    cardBodyMesh.castShadow = true;
    cardBodyMesh.receiveShadow = true;
    deckGroup.add(cardBodyMesh);

    const topHoverCard = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.06, 0.015, 1.54)),
      [cardSideMat, cardSideMat, cardTopMat, cardSideMat, cardSideMat, cardSideMat]
    );
    topHoverCard.position.y = 0.23;
    topHoverCard.castShadow = true;
    deckGroup.add(topHoverCard);

    scene.add(deckGroup);
    interactiveRoots.push({ target: 'deck', object: deckGroup });

    // --- 8. Admission Card + Scratch Pad + Stationery + Stopwatch ---
    // Admission card (upper-left angled)
    const admissionCard = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.38, 0.014, 0.88)),
      [
        cardSideMat,
        cardSideMat,
        track(new THREE.MeshStandardMaterial({ map: cardTex, roughness: 0.82 })),
        cardSideMat,
        cardSideMat,
        cardSideMat,
      ]
    );
    admissionCard.position.set(-3.45, 0.02, -1.52);
    admissionCard.rotation.y = 0.34;
    admissionCard.castShadow = true;
    admissionCard.receiveShadow = true;
    scene.add(admissionCard);

    // Scratch pad (lower-left)
    const scratchPad = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.35, 0.06, 2.08)),
      [
        cardSideMat,
        cardSideMat,
        track(new THREE.MeshStandardMaterial({ map: scratchTex, roughness: 0.88 })),
        cardSideMat,
        cardSideMat,
        cardSideMat,
      ]
    );
    scratchPad.position.set(-3.58, 0.03, 1.75);
    scratchPad.rotation.y = -0.1;
    scratchPad.castShadow = true;
    scratchPad.receiveShadow = true;
    scene.add(scratchPad);

    // 2B Pencil & Crimson Grading Pen
    const pencilGroup = new THREE.Group();
    pencilGroup.position.set(-2.65, 0.05, 1.52);
    pencilGroup.rotation.y = 0.22;
    const pencilBody = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.04, 0.04, 1.85, 6)),
      track(new THREE.MeshStandardMaterial({ color: 0xc28a29, roughness: 0.55 }))
    );
    pencilBody.rotation.x = Math.PI / 2;
    pencilBody.castShadow = true;
    const pencilTip = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.04, 0.22, 6)),
      track(new THREE.MeshStandardMaterial({ color: 0xdec49b, roughness: 0.8 }))
    );
    pencilTip.rotation.x = -Math.PI / 2;
    pencilTip.position.z = -1.03;
    pencilTip.castShadow = true;
    pencilGroup.add(pencilBody, pencilTip);
    scene.add(pencilGroup);

    const redPen = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.042, 0.042, 1.75, 10)),
      track(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.42, metalness: 0.2 }))
    );
    redPen.rotation.x = Math.PI / 2;
    redPen.rotation.z = -0.18;
    redPen.position.set(3.25, 0.05, 1.38);
    redPen.castShadow = true;
    scene.add(redPen);

    // Rubber eraser
    const eraser = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.46, 0.14, 0.26)),
      track(new THREE.MeshStandardMaterial({ color: 0xe6dfd1, roughness: 0.92 }))
    );
    eraser.position.set(-2.5, 0.07, 2.38);
    eraser.rotation.y = 0.4;
    eraser.castShadow = true;
    scene.add(eraser);

    // Vintage Brass/Steel Stopwatch LCD (Right)
    const stopwatchGroup = new THREE.Group();
    stopwatchGroup.position.set(3.55, 0.14, -0.55);
    stopwatchGroup.rotation.y = -0.26;

    const watchCase = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.66, 0.72, 0.22, 24)),
      track(new THREE.MeshStandardMaterial({ color: 0x2a2723, roughness: 0.4, metalness: 0.72 }))
    );
    watchCase.castShadow = true;
    watchCase.receiveShadow = true;
    stopwatchGroup.add(watchCase);

    const watchCrown = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 12)),
      brassMat
    );
    watchCrown.rotation.x = Math.PI / 2;
    watchCrown.position.set(0, 0.04, -0.74);
    stopwatchGroup.add(watchCrown);

    const watchLcd = new THREE.Mesh(
      track(new THREE.PlaneGeometry(0.84, 0.48)),
      track(new THREE.MeshBasicMaterial({ map: lcdTex }))
    );
    watchLcd.rotation.x = -Math.PI / 2;
    watchLcd.position.y = 0.115;
    stopwatchGroup.add(watchLcd);

    scene.add(stopwatchGroup);
    interactiveRoots.push({ target: 'stopwatch', object: stopwatchGroup });

    // --- 9. Floating Dust Motes in Volumetric Lamp Beam ---
    const moteCount = 130;
    const motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePositions[i * 3] = (Math.random() - 0.5) * 6.5;
      motePositions[i * 3 + 1] = 0.35 + Math.random() * 4.5;
      motePositions[i * 3 + 2] = (Math.random() - 0.5) * 4.8;
    }
    const moteGeo = track(new THREE.BufferGeometry());
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const moteMat = track(
      new THREE.PointsMaterial({
        color: 0xffd9a0,
        size: 0.04,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    );
    const dustMotes = new THREE.Points(moteGeo, moteMat);
    scene.add(dustMotes);

    // --- 10. Pointer Parallax, Raycasting, & Resize ---
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerNormX = 0;
    let pointerNormY = 0;
    let currentHovered: DeskInteractiveTarget | null = null;

    const resolveHover = (clientX: number, clientY: number): DeskInteractiveTarget | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNormX = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNormY = -((clientY - rect.top) / rect.height) * 2 + 1;
      pointerNdc.set(pointerNormX, pointerNormY);
      raycaster.setFromCamera(pointerNdc, camera);

      for (const item of interactiveRoots) {
        const hits = raycaster.intersectObject(item.object, true);
        if (hits.length > 0) return item.target;
      }
      return null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const hit = resolveHover(e.clientX, e.clientY);
      if (hit !== currentHovered) {
        currentHovered = hit;
        setHoveredTarget(hit);
        renderer.domElement.style.cursor = hit ? 'pointer' : 'default';
      }
    };

    const handleClick = (e: MouseEvent) => {
      const hit = resolveHover(e.clientX, e.clientY);
      if (hit && onSelectRef.current) {
        onSelectRef.current(hit);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('click', handleClick);

    const handleResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(container);
    window.addEventListener('resize', handleResize);

    // --- 11. Render Loop (capped ~22fps so software WebGL & browser compositor stay responsive) ---
    const curCamPos = new THREE.Vector3(...initTarget.pos);
    const curLookAt = new THREE.Vector3(...initTarget.look);
    const clock = new THREE.Clock();
    let rafId = 0;
    let lastRenderMs = 0;

    const animate = (nowMs = 0) => {
      rafId = window.requestAnimationFrame(animate);
      if (pausedRef.current) {
        return;
      }
      if (lastRenderMs !== 0 && nowMs - lastRenderMs < 45) {
        return;
      }
      lastRenderMs = nowMs;
      const t = clock.getElapsedTime();

      // Update lighting preset dynamically (only active primary light casts shadows)
      const lm = lightingRef.current;
      renderer.toneMappingExposure = exposureRef.current;
      lampSpot.castShadow = lm !== 'daylight';
      sunDir.castShadow = lm === 'daylight';

      if (lm === 'lamp') {
        lampSpot.intensity = 88 + Math.sin(t * 7.3) * 1.6;
        lampSpot.color.setHex(0xffbe73);
        sunDir.intensity = 0.22;
        hemiLight.intensity = 0.24;
        rimDir.intensity = 0.65;
        candleLight.intensity = 7.4 + Math.sin(t * 11.5) * 1.4 + Math.cos(t * 17.2) * 0.8;
        beamMat.opacity = 0.06;
        moteMat.opacity = 0.55;
        flameMesh.visible = true;
        flameMesh.scale.y = 0.95 + Math.sin(t * 14) * 0.14;
      } else if (lm === 'daylight') {
        lampSpot.intensity = 18;
        sunDir.color.setHex(0xfff1d6);
        sunDir.intensity = 1.9;
        hemiLight.intensity = 0.85;
        rimDir.intensity = 0.45;
        candleLight.intensity = 1.2;
        beamMat.opacity = 0.01;
        moteMat.opacity = 0.15;
        flameMesh.visible = true;
      } else {
        // winter
        lampSpot.intensity = 42;
        lampSpot.color.setHex(0xffe1b3);
        sunDir.color.setHex(0xa8c7e8);
        sunDir.intensity = 1.45;
        hemiLight.intensity = 0.55;
        rimDir.intensity = 0.95;
        candleLight.intensity = 4.6 + Math.sin(t * 9.2) * 0.9;
        beamMat.opacity = 0.035;
        moteMat.opacity = 0.32;
        flameMesh.visible = true;
      }

      // Smoothly move 3D wooden pawn along linear map scroll
      const stepFraction = Math.max(0, Math.min(1, (stepRef.current - 1) / 40));
      const targetPawnX = -2.62 + stepFraction * 5.24;
      const targetPawnZ = Math.sin(stepRef.current * 0.45) * 0.14;
      pawnGroup.position.x += (targetPawnX - pawnGroup.position.x) * 0.14;
      pawnGroup.position.z += (targetPawnZ - pawnGroup.position.z) * 0.14;

      // Subtle card hover lift on 11408 Knowledge Deck
      const desiredDeckY = currentHovered === 'deck' ? 0.34 : 0.23;
      topHoverCard.position.y += (desiredDeckY - topHoverCard.position.y) * 0.16;

      // Subtle paper settle impulse when step changes
      if (paperBounceRef.current > 0.005) {
        paperBounceRef.current *= 0.88;
        paperGroup.position.y = 0.03 + paperBounceRef.current * 0.045;
      }

      // Drift dust motes gently
      const mAttr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        let py = mAttr.getY(i) + 0.0028;
        if (py > 4.9) py = 0.35;
        mAttr.setY(i, py);
      }
      mAttr.needsUpdate = true;

      // Smooth camera transition + subtle mouse parallax
      const target = CAMERA_TARGETS[presetRef.current];
      const desiredPos = new THREE.Vector3(
        target.pos[0] + pointerNormX * 0.22,
        target.pos[1] - pointerNormY * 0.14,
        target.pos[2] + pointerNormY * 0.1
      );
      const desiredLook = new THREE.Vector3(...target.look);
      curCamPos.lerp(desiredPos, 0.08);
      curLookAt.lerp(desiredLook, 0.08);
      camera.position.copy(curCamPos);
      camera.lookAt(curLookAt);

      if (shadowFramesLeftRef.current > 0) {
        renderer.shadowMap.needsUpdate = true;
        shadowFramesLeftRef.current -= 1;
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('click', handleClick);
      for (const d of disposables) {
        d.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full" data-testid="inscryption-desk-3d">
      <div ref={mountRef} className="w-full h-full" />
      {hoveredTarget && (
        <div className="pointer-events-none absolute bottom-[92px] left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-[#120e0a]/92 border border-[#d4aa5c]/55 text-[#f5d999] text-[11px] font-semibold shadow-lg">
          {HOVER_LABELS[hoveredTarget]}
        </div>
      )}
    </div>
  );
};

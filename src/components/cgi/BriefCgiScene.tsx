import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { FxQuality, ThemeMode } from '../../types/brief';

interface BriefCgiSceneProps {
  clarityScore: number;
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  scanning: boolean;
  fxQuality: FxQuality;
  theme?: ThemeMode;
  compact?: boolean;
  activeStatus?: 'confirmed' | 'unclear' | 'missing' | null;
  className?: string;
}

function canUseWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

// Renders stacked sheet textures showing confirmed, unclear, and missing marks.
function paintSheetTexture(
  canvas: HTMLCanvasElement,
  variant: 'brief' | 'findings' | 'source',
  clarityScore: number,
  confirmedCount: number,
  unclearCount: number,
  missingCount: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  // Cotton archival stock background
  ctx.fillStyle = variant === 'brief' ? '#FCFBF7' : variant === 'findings' ? '#F6F2E9' : '#EFEAE0';
  ctx.fillRect(0, 0, w, h);

  // Subtle paper border rule
  ctx.strokeStyle = '#D5CEBE';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  if (variant === 'source') {
    // Bottom sheet: Raw client message with subtle pencil lines
    ctx.fillStyle = '#787268';
    ctx.font = '600 18px "IBM Plex Mono", monospace';
    ctx.fillText('ORIGINAL REQUEST', 42, 62);
    ctx.fillStyle = '#C83226';
    ctx.fillRect(42, 76, 120, 3);
    for (let i = 0; i < 12; i++) {
      const y = 122 + i * 36;
      const len = i === 11 ? 180 : 320 + ((i * 37) % 100);
      ctx.fillStyle = i === 2 || i === 7 ? 'rgba(217,149,10,0.34)' : 'rgba(22,21,19,0.16)';
      ctx.fillRect(42, y, len, i === 2 || i === 7 ? 16 : 9);
    }
    return;
  }

  if (variant === 'findings') {
    // Middle sheet: Margin audit bands
    ctx.fillStyle = '#57524A';
    ctx.font = '600 18px "IBM Plex Mono", monospace';
    ctx.fillText('LINE AUDIT', 42, 62);
    ctx.fillStyle = '#146C43';
    ctx.fillRect(42, 76, 100, 3);

    const rows = Math.min(10, Math.max(4, confirmedCount + unclearCount + missingCount));
    for (let i = 0; i < rows; i++) {
      const y = 120 + i * 44;
      const col =
        i < confirmedCount
          ? '#146C43'
          : i < confirmedCount + unclearCount
            ? '#C27803'
            : '#C83226';
      ctx.fillStyle = col;
      ctx.fillRect(42, y, 10, 22);
      ctx.fillStyle = 'rgba(22,21,19,0.14)';
      ctx.fillRect(66, y + 4, 260 + ((i * 29) % 110), 10);
    }
    return;
  }

  // Top sheet: Aki Helper Canonical Specification
  ctx.fillStyle = '#161513';
  ctx.fillRect(42, 46, 36, 36);
  ctx.fillStyle = '#FCFBF7';
  ctx.font = '700 20px sans-serif';
  ctx.fillText('A', 53, 71);

  ctx.fillStyle = '#161513';
  ctx.font = '700 24px sans-serif';
  ctx.fillText('PROJECT BRIEF', 92, 64);
  ctx.fillStyle = '#787268';
  ctx.font = '500 14px "IBM Plex Mono", monospace';
  ctx.fillText('QUOTE-VERIFIED DRAFT', 92, 84);

  // Live clarity stamp box in top right
  const stampColor =
    clarityScore >= 65 ? '#146C43' : clarityScore >= 35 ? '#9A5B00' : '#B42318';
  ctx.strokeStyle = stampColor;
  ctx.lineWidth = 3;
  ctx.strokeRect(w - 138, 42, 96, 52);
  ctx.fillStyle = stampColor;
  ctx.font = '700 24px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${clarityScore}%`, w - 90, 74);
  ctx.font = '500 10px "IBM Plex Mono", monospace';
  ctx.fillText('CLARITY', w - 90, 88);
  ctx.textAlign = 'left';

  // Horizontal hairline rule
  ctx.fillStyle = '#161513';
  ctx.fillRect(42, 114, w - 84, 2);

  // Section 1: Confirmed checklist rows
  ctx.fillStyle = '#146C43';
  ctx.font = '600 13px "IBM Plex Mono", monospace';
  ctx.fillText(`CONFIRMED (${confirmedCount})`, 42, 148);

  const cRows = Math.min(4, Math.max(1, confirmedCount));
  for (let i = 0; i < cRows; i++) {
    const y = 166 + i * 38;
    // Checkbox
    ctx.strokeStyle = '#146C43';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(42, y, 16, 16);
    ctx.beginPath();
    ctx.moveTo(45, y + 8);
    ctx.lineTo(49, y + 12);
    ctx.lineTo(56, y + 4);
    ctx.stroke();

    // Forest highlighter wash bar
    const bw = 200 + ((i * 53) % 150);
    ctx.fillStyle = 'rgba(20, 108, 67, 0.16)';
    ctx.fillRect(70, y - 1, bw, 18);
    ctx.fillStyle = 'rgba(22, 21, 19, 0.72)';
    ctx.fillRect(74, y + 5, bw - 22, 6);
  }

  // Section 2: Unclear / highlighter rows
  const uStart = 184 + cRows * 38;
  ctx.fillStyle = '#9A5B00';
  ctx.font = '600 13px "IBM Plex Mono", monospace';
  ctx.fillText(`UNCLEAR (${unclearCount})`, 42, uStart);

  const uRows = Math.min(3, Math.max(0, unclearCount));
  for (let i = 0; i < uRows; i++) {
    const y = uStart + 18 + i * 34;
    const bw = 180 + ((i * 71) % 170);
    ctx.fillStyle = 'rgba(245, 196, 66, 0.42)';
    ctx.fillRect(42, y, bw, 16);
    ctx.fillStyle = 'rgba(90, 52, 0, 0.55)';
    ctx.fillRect(48, y + 5, bw - 24, 5);
  }

  // Section 3: Missing / To be confirmed red-pen markers
  const mStart = uStart + 36 + uRows * 34;
  if (mStart < h - 70) {
    ctx.fillStyle = '#B42318';
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillText(`TO BE CONFIRMED (${missingCount})`, 42, mStart);
    const mRows = Math.min(3, Math.max(0, missingCount));
    for (let i = 0; i < mRows; i++) {
      const y = mStart + 18 + i * 34;
      if (y > h - 38) break;
      ctx.strokeStyle = 'rgba(200, 50, 38, 0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(42, y, w - 84, 20);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(180, 35, 24, 0.1)';
      ctx.fillRect(42, y, 118, 20);
    }
  }

  // Bottom footer stamp line
  ctx.fillStyle = '#D6CFC0';
  ctx.fillRect(42, h - 42, w - 84, 1.5);
  ctx.fillStyle = '#787268';
  ctx.font = '500 11px "IBM Plex Mono", monospace';
  ctx.fillText('NO ASSUMPTIONS INVENTED', 42, h - 22);
}

/**
 * Three.js miniature folio desk preview with live canvas-textured sheets,
 * colored margin tabs, pencil, and brass loupe.
 */
export function BriefCgiScene({
  clarityScore,
  confirmedCount,
  unclearCount,
  missingCount,
  scanning,
  fxQuality,
  theme = 'light',
  compact = false,
  activeStatus = null,
  className = '',
}: BriefCgiSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglReady, setWebglReady] = useState(true);

  const stateRef = useRef({
    clarityScore,
    confirmedCount,
    unclearCount,
    missingCount,
    scanning,
    activeStatus,
    compact,
    theme,
  });

  const texturesRef = useRef<{
    briefCanvas: HTMLCanvasElement;
    findingsCanvas: HTMLCanvasElement;
    briefTex: THREE.CanvasTexture | null;
    findingsTex: THREE.CanvasTexture | null;
  } | null>(null);

  useEffect(() => {
    stateRef.current = {
      clarityScore,
      confirmedCount,
      unclearCount,
      missingCount,
      scanning,
      activeStatus,
      compact,
      theme,
    };

    // Dynamically repaint live sheet textures whenever brief counts change
    if (texturesRef.current?.briefTex && texturesRef.current?.findingsTex) {
      paintSheetTexture(
        texturesRef.current.briefCanvas,
        'brief',
        clarityScore,
        confirmedCount,
        unclearCount,
        missingCount
      );
      paintSheetTexture(
        texturesRef.current.findingsCanvas,
        'findings',
        clarityScore,
        confirmedCount,
        unclearCount,
        missingCount
      );
      texturesRef.current.briefTex.needsUpdate = true;
      texturesRef.current.findingsTex.needsUpdate = true;
    }
  }, [clarityScore, confirmedCount, unclearCount, missingCount, scanning, activeStatus, compact, theme]);

  useEffect(() => {
    if (fxQuality === 'eco') return;
    if (!canUseWebGL()) {
      setWebglReady(false);
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isMobileGpu =
      window.innerWidth < 768 ||
      window.matchMedia?.('(pointer: coarse)').matches;
    const width = Math.max(120, container.clientWidth);
    const height = Math.max(90, container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobileGpu || fxQuality === 'high',
        alpha: true,
        powerPreference: isMobileGpu ? 'default' : 'high-performance',
      });
    } catch {
      setWebglReady(false);
      return;
    }

    const dprCap = isMobileGpu ? 1.25 : fxQuality === 'high' ? 2 : 1.4;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Architectural low-distortion 30° studio camera
    const camera = new THREE.PerspectiveCamera(compact ? 30 : 29, width / height, 0.1, 50);
    camera.position.set(compact ? 2.4 : 2.9, compact ? 4.3 : 4.7, compact ? 4.2 : 5.1);
    camera.lookAt(0, 0.12, 0.05);

    // Warm sunlit gallery studio lighting
    const hemi = new THREE.HemisphereLight('#FFFDF8', '#D8D0C1', 1.25);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#FFF6E6', 1.85);
    sun.position.set(4.8, 7.2, 4.2);
    sun.castShadow = true;
    const shadowSize = isMobileGpu ? 512 : 1024;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 18;
    const sBound = 4.2;
    sun.shadow.camera.left = -sBound;
    sun.shadow.camera.right = sBound;
    sun.shadow.camera.top = sBound;
    sun.shadow.camera.bottom = -sBound;
    sun.shadow.bias = -0.0005;
    sun.shadow.radius = 4;
    scene.add(sun);

    const rim = new THREE.DirectionalLight('#DDE6F5', 0.65);
    rim.position.set(-4.5, 3.0, -3.5);
    scene.add(rim);

    // Ground shadow catcher plane
    const shadowPlaneGeo = new THREE.PlaneGeometry(18, 18);
    const shadowPlaneMat = new THREE.ShadowMaterial({ opacity: 0.13, color: '#2B241A' });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.18;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const deskGroup = new THREE.Group();
    scene.add(deskGroup);

    // 1. Milled Warm Aluminum / Drafting Board Plinth
    const boardGeo = new THREE.BoxGeometry(3.5, 0.14, 3.9);
    const boardMat = new THREE.MeshStandardMaterial({
      color: '#E5DFD3',
      roughness: 0.62,
      metalness: 0.12,
    });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(0, -0.09, 0);
    board.castShadow = true;
    board.receiveShadow = true;
    deskGroup.add(board);

    // Dark anodized charcoal edge strip along top edge (Braun clip rail)
    const clipGeo = new THREE.BoxGeometry(1.45, 0.11, 0.28);
    const clipMat = new THREE.MeshStandardMaterial({
      color: '#23221F',
      roughness: 0.34,
      metalness: 0.72,
    });
    const clip = new THREE.Mesh(clipGeo, clipMat);
    clip.position.set(0, 0.22, -1.52);
    clip.castShadow = true;
    deskGroup.add(clip);

    // Brass clip hinge pin
    const pinGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.52, 20);
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#C29B48',
      roughness: 0.26,
      metalness: 0.88,
    });
    const pin = new THREE.Mesh(pinGeo, brassMat);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0, 0.28, -1.52);
    deskGroup.add(pin);

    // 2. Canvas Textures for Live Paper Stack
    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = 512;
    sourceCanvas.height = 640;
    paintSheetTexture(sourceCanvas, 'source', 0, 0, 0, 0);

    const findingsCanvas = document.createElement('canvas');
    findingsCanvas.width = 512;
    findingsCanvas.height = 640;
    paintSheetTexture(
      findingsCanvas,
      'findings',
      stateRef.current.clarityScore,
      stateRef.current.confirmedCount,
      stateRef.current.unclearCount,
      stateRef.current.missingCount
    );

    const briefCanvas = document.createElement('canvas');
    briefCanvas.width = 512;
    briefCanvas.height = 640;
    paintSheetTexture(
      briefCanvas,
      'brief',
      stateRef.current.clarityScore,
      stateRef.current.confirmedCount,
      stateRef.current.unclearCount,
      stateRef.current.missingCount
    );

    const sourceTex = new THREE.CanvasTexture(sourceCanvas);
    const findingsTex = new THREE.CanvasTexture(findingsCanvas);
    const briefTex = new THREE.CanvasTexture(briefCanvas);
    sourceTex.colorSpace = THREE.SRGBColorSpace;
    findingsTex.colorSpace = THREE.SRGBColorSpace;
    briefTex.colorSpace = THREE.SRGBColorSpace;
    sourceTex.anisotropy = 4;
    findingsTex.anisotropy = 4;
    briefTex.anisotropy = 4;

    texturesRef.current = {
      briefCanvas,
      findingsCanvas,
      briefTex,
      findingsTex,
    };

    const sheetEdgeMat = new THREE.MeshStandardMaterial({
      color: '#DED7C8',
      roughness: 0.9,
      metalness: 0,
    });
    const sheetGeo = new THREE.BoxGeometry(2.38, 0.026, 3.04);

    const makeSheet = (tex: THREE.CanvasTexture) => {
      const topMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.88,
        metalness: 0.0,
      });
      const mesh = new THREE.Mesh(sheetGeo, [
        sheetEdgeMat,
        sheetEdgeMat,
        topMat,
        sheetEdgeMat,
        sheetEdgeMat,
        sheetEdgeMat,
      ]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return { mesh, topMat };
    };

    const sheetSource = makeSheet(sourceTex);
    const sheetFindings = makeSheet(findingsTex);
    const sheetBrief = makeSheet(briefTex);
    deskGroup.add(sheetSource.mesh, sheetFindings.mesh, sheetBrief.mesh);

    // 3. Colored Index Margin Tabs attached to the Findings sheet
    const tabGeo = new THREE.BoxGeometry(0.32, 0.022, 0.44);
    const tabForestMat = new THREE.MeshStandardMaterial({ color: '#146C43', roughness: 0.65 });
    const tabOchreMat = new THREE.MeshStandardMaterial({ color: '#C27803', roughness: 0.65 });
    const tabRedMat = new THREE.MeshStandardMaterial({ color: '#B42318', roughness: 0.65 });

    const tabForest = new THREE.Mesh(tabGeo, tabForestMat);
    tabForest.position.set(1.25, 0.004, -0.78);
    tabForest.castShadow = true;

    const tabOchre = new THREE.Mesh(tabGeo, tabOchreMat);
    tabOchre.position.set(1.25, 0.004, -0.18);
    tabOchre.castShadow = true;

    const tabRed = new THREE.Mesh(tabGeo, tabRedMat);
    tabRed.position.set(1.25, 0.004, 0.42);
    tabRed.castShadow = true;

    sheetFindings.mesh.add(tabForest, tabOchre, tabRed);

    // 4. Red-Ink Drafting Pencil resting on left margin
    const pencilGroup = new THREE.Group();
    const bodyGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.35, 6);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#B42318',
      roughness: 0.42,
      metalness: 0.1,
    });
    const pencilBody = new THREE.Mesh(bodyGeo, bodyMat);
    pencilBody.rotation.x = Math.PI / 2;
    pencilBody.castShadow = true;
    pencilGroup.add(pencilBody);

    const tipWoodGeo = new THREE.ConeGeometry(0.05, 0.22, 16);
    const tipWoodMat = new THREE.MeshStandardMaterial({ color: '#DEC19A', roughness: 0.78 });
    const tipWood = new THREE.Mesh(tipWoodGeo, tipWoodMat);
    tipWood.rotation.x = Math.PI / 2;
    tipWood.position.z = 1.28;
    pencilGroup.add(tipWood);

    const ferruleGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.18, 16);
    const ferrule = new THREE.Mesh(ferruleGeo, brassMat);
    ferrule.rotation.x = Math.PI / 2;
    ferrule.position.z = -1.24;
    pencilGroup.add(ferrule);

    pencilGroup.position.set(-1.46, 0.032, 0.28);
    pencilGroup.rotation.y = 0.06;
    deskGroup.add(pencilGroup);

    // 5. Machined Brass & Glass Optical Loupe hovering above top sheet
    const loupeGroup = new THREE.Group();
    const bezelGeo = new THREE.TorusGeometry(0.46, 0.052, 18, 48);
    const bezel = new THREE.Mesh(bezelGeo, brassMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.castShadow = true;
    loupeGroup.add(bezel);

    const lensGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.045, 36);
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: '#EEF4FF',
      roughness: 0.05,
      metalness: 0.0,
      transparent: true,
      opacity: isMobileGpu ? 0.36 : 0.42,
      transmission: !isMobileGpu && fxQuality === 'high' ? 0.5 : 0,
      ior: 1.5,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    });
    const lens = new THREE.Mesh(lensGeo, lensMat);
    loupeGroup.add(lens);

    const handleGeo = new THREE.CylinderGeometry(0.048, 0.038, 0.72, 16);
    const handleMat = new THREE.MeshStandardMaterial({
      color: '#1E1D1B',
      roughness: 0.38,
      metalness: 0.45,
    });
    const handle = new THREE.Mesh(handleGeo, handleMat);
    handle.rotation.z = Math.PI / 2;
    handle.rotation.y = -0.58;
    handle.position.set(0.66, 0, 0.43);
    handle.castShadow = true;
    loupeGroup.add(handle);

    // Subtle cobalt hairline inspection ring cast directly under loupe when scanning
    const focusRingGeo = new THREE.RingGeometry(0.38, 0.415, 48);
    const focusRingMat = new THREE.MeshBasicMaterial({
      color: '#1B49C2',
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
    });
    const focusRing = new THREE.Mesh(focusRingGeo, focusRingMat);
    focusRing.rotation.x = -Math.PI / 2;
    focusRing.position.y = -0.34;
    loupeGroup.add(focusRing);

    deskGroup.add(loupeGroup);

    // Damped pointer parallax (subtle, tactile desk-object weight)
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      pointer.tx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.ty = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = Math.max(120, container.clientWidth);
      const h = Math.max(90, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    let rafId = 0;
    let isVisibleOnScreen = true;
    let isPageActive = !document.hidden;
    const startMs = performance.now();

    const animate = () => {
      if (!isVisibleOnScreen || !isPageActive) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(animate);
      const t = (performance.now() - startMs) / 1000;
      const s = stateRef.current;
      const m = prefersReduced ? 0.15 : 1;

      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;

      // Desk subtle parallax rotation
      const targetRotY = (s.compact ? -0.26 : -0.18) + pointer.x * 0.16;
      const targetRotX = pointer.y * 0.07;
      deskGroup.rotation.y += (targetRotY - deskGroup.rotation.y) * 0.06;
      deskGroup.rotation.x += (targetRotX - deskGroup.rotation.x) * 0.06;

      // Fan sheets apart when clarity is low, align them as clarity rises
      const chaos = s.scanning ? 0.0 : Math.max(0, 1 - s.clarityScore / 100);

      const srcRotY = 0.09 * chaos + Math.sin(t * 0.55) * 0.008 * m;
      const fndRotY = -0.07 * chaos;
      const brfRotY = 0.035 * chaos;

      sheetSource.mesh.position.set(
        -0.14 * chaos,
        0.02 + chaos * 0.02,
        0.08 * chaos
      );
      sheetSource.mesh.rotation.y += (srcRotY - sheetSource.mesh.rotation.y) * 0.08;

      sheetFindings.mesh.position.set(
        0.1 * chaos,
        0.068 + chaos * 0.08,
        -0.02 * chaos
      );
      sheetFindings.mesh.rotation.y += (fndRotY - sheetFindings.mesh.rotation.y) * 0.08;

      sheetBrief.mesh.position.set(
        0,
        0.12 + chaos * 0.15 + Math.sin(t * 1.1) * 0.008 * m,
        0
      );
      sheetBrief.mesh.rotation.y += (brfRotY - sheetBrief.mesh.rotation.y) * 0.08;

      // Margin tabs pop outward proportionally to active counts & hover state
      const pulseF = s.activeStatus === 'confirmed' ? 1.38 : 1.0;
      const pulseO = s.activeStatus === 'unclear' ? 1.38 : 1.0;
      const pulseR = s.activeStatus === 'missing' ? 1.38 : 1.0;
      tabForest.position.x += (1.16 + Math.min(0.22, s.confirmedCount * 0.028) * pulseF - tabForest.position.x) * 0.1;
      tabOchre.position.x += (1.16 + Math.min(0.22, s.unclearCount * 0.035) * pulseO - tabOchre.position.x) * 0.1;
      tabRed.position.x += (1.16 + Math.min(0.22, s.missingCount * 0.032) * pulseR - tabRed.position.x) * 0.1;

      // Loupe sweeps while scanning, then rests over the top-right corner
      const lx = s.scanning ? Math.sin(t * 4.2) * 0.72 : 0.34 + Math.sin(t * 0.7) * 0.08 * m;
      const lz = s.scanning ? Math.cos(t * 2.4) * 0.95 : 0.42 + Math.cos(t * 0.55) * 0.07 * m;
      const ly = s.scanning ? 0.56 : 0.48 + Math.sin(t * 1.2) * 0.025 * m;

      loupeGroup.position.x += (lx - loupeGroup.position.x) * 0.09;
      loupeGroup.position.z += (lz - loupeGroup.position.z) * 0.09;
      loupeGroup.position.y += (ly - loupeGroup.position.y) * 0.09;
      loupeGroup.rotation.y = Math.sin(t * 0.6) * 0.06 * m;

      const targetFocusOpacity = s.scanning ? 0.72 : s.activeStatus ? 0.25 : 0.0;
      focusRingMat.opacity += (targetFocusOpacity - focusRingMat.opacity) * 0.1;
      focusRingMat.color.set(
        s.activeStatus === 'confirmed'
          ? s.theme === 'dark' ? '#5EC48F' : '#146C43'
          : s.activeStatus === 'unclear'
            ? s.theme === 'dark' ? '#E8B854' : '#C27803'
            : s.activeStatus === 'missing'
              ? s.theme === 'dark' ? '#EE7A70' : '#B42318'
              : s.theme === 'dark' ? '#7EA2F7' : '#1B49C2'
      );

      // Shift lighting between daylight and dark mode
      const isDark = s.theme === 'dark';
      boardMat.color.lerp(new THREE.Color(isDark ? '#2E2A25' : '#E5DFD3'), 0.08);
      clipMat.color.lerp(new THREE.Color(isDark ? '#181614' : '#23221F'), 0.08);
      hemi.intensity += ((isDark ? 0.58 : 1.25) - hemi.intensity) * 0.08;
      sun.color.lerp(new THREE.Color(isDark ? '#FFE7BD' : '#FFF6E6'), 0.08);
      sun.intensity += ((isDark ? 1.55 : 1.85) - sun.intensity) * 0.08;
      // Subtle specular glint orbiting the brass loupe bezel
      rim.position.x = -4.0 + Math.sin(t * 0.7) * 2.4;
      rim.intensity += ((isDark ? 0.55 : 0.78) - rim.intensity) * 0.08;
      shadowPlaneMat.opacity += ((isDark ? 0.34 : 0.13) - shadowPlaneMat.opacity) * 0.08;

      renderer.render(scene, camera);
    };

    const resumeLoop = () => {
      if (!rafId && isVisibleOnScreen && isPageActive) {
        animate();
      }
    };

    const onVisibility = () => {
      isPageActive = !document.hidden;
      if (isPageActive) resumeLoop();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const io = new IntersectionObserver(
      ([entry]) => {
        isVisibleOnScreen = entry?.isIntersecting ?? true;
        if (isVisibleOnScreen) resumeLoop();
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      boardGeo.dispose();
      boardMat.dispose();
      clipGeo.dispose();
      clipMat.dispose();
      pinGeo.dispose();
      brassMat.dispose();
      sheetGeo.dispose();
      sheetEdgeMat.dispose();
      sheetSource.topMat.dispose();
      sheetFindings.topMat.dispose();
      sheetBrief.topMat.dispose();
      sourceTex.dispose();
      findingsTex.dispose();
      briefTex.dispose();
      tabGeo.dispose();
      tabForestMat.dispose();
      tabOchreMat.dispose();
      tabRedMat.dispose();
      bodyGeo.dispose();
      bodyMat.dispose();
      tipWoodGeo.dispose();
      tipWoodMat.dispose();
      ferruleGeo.dispose();
      bezelGeo.dispose();
      lensGeo.dispose();
      lensMat.dispose();
      handleGeo.dispose();
      handleMat.dispose();
      focusRingGeo.dispose();
      focusRingMat.dispose();
      texturesRef.current = null;
    };
  }, [fxQuality, compact]);

  // Tactile SVG architectural fallback for Eco mode / non-WebGL
  if (fxQuality === 'eco' || !webglReady) {
    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden ${className}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 260 220" className="h-full w-full max-h-[240px]">
          <g transform="translate(26,18)">
            <rect
              x="28"
              y="32"
              width="148"
              height="154"
              rx="3"
              fill="#EFEAE0"
              stroke="#C8C0AF"
              strokeWidth="1.5"
              transform="rotate(-4 102 109)"
            />
            <rect
              x="34"
              y="22"
              width="148"
              height="154"
              rx="3"
              fill="#F6F2E9"
              stroke="#C8C0AF"
              strokeWidth="1.5"
              transform="rotate(2.5 108 99)"
            />
            <rect x="176" y="48" width="16" height="22" rx="1" fill="#146C43" />
            <rect x="176" y="78" width="16" height="22" rx="1" fill="#C27803" />
            <rect x="176" y="108" width="16" height="22" rx="1" fill="#B42318" />
            <rect x="30" y="16" width="148" height="154" rx="3" fill="#FCFBF7" stroke="#BFB6A3" strokeWidth="1.5" />
            <rect x="46" y="34" width="66" height="7" rx="1" fill="#161513" />
            <rect x="132" y="30" width="32" height="18" rx="1" fill="none" stroke="#146C43" strokeWidth="1.5" />
            <text x="148" y="43" textAnchor="middle" fill="#146C43" fontSize="9" fontFamily="IBM Plex Mono, monospace">
              {clarityScore}%
            </text>
            <rect x="46" y="64" width="108" height="8" rx="1" fill="#146C43" fillOpacity="0.22" />
            <rect x="46" y="84" width="92" height="8" rx="1" fill="#F5C442" fillOpacity="0.48" />
            <rect x="46" y="104" width="114" height="12" rx="1" fill="none" stroke="#C83226" strokeDasharray="4 3" />
            <rect x="46" y="128" width="84" height="7" rx="1" fill="#E5DFD3" />
          </g>
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden select-none pointer-events-none ${className}`}
      aria-hidden="true"
    />
  );
}

import * as THREE from './vendor/three.module.min.js';
import { IRL_THUMBNAILS, CATEGORIES, LAYOUTS, THEMES } from './data/thumbnails.js';

/* =========================================================================
   DOTNOT THUMBNAIL PORTFOLIO — 3D Gallery Engine
   Self-contained Three.js WebGL exhibition of IRL thumbnails
   ========================================================================= */

const FRAME_W = 4.96;
const FRAME_H = 2.79; // Exact 16:9
const FRAME_DEPTH = 0.22;
const BEZEL = 0.14;
const FLOOR_Y = -2.25;

// --- State ---
const state = {
  items: [...IRL_THUMBNAILS],
  activeCategory: 'All',
  activeLayout: 'ring',
  activeThemeId: 'darkroom',
  autoOrbit: true,
  showHooks: false,
  selectedId: null,
  hoveredId: null,
  hasInteracted: false,
};

// Camera spherical orbit targets (smoothed via exponential damping)
const orbit = {
  theta: 0.35,
  targetTheta: 0.35,
  phi: 1.44,
  targetPhi: 1.44,
  radius: 13.8,
  targetRadius: 13.8,
  panX: 0,
  targetPanX: 0,
  panY: 0.15,
  targetPanY: 0.15,
};

const camPosTarget = new THREE.Vector3();
const camLookTarget = new THREE.Vector3();
const currentLookAt = new THREE.Vector3(0, 0.1, 0);

// Pointer tracking
const pointer = new THREE.Vector2(-99, -99);
const pointerClient = { x: 0, y: 0 };
let isDragging = false;
let dragMoved = 0;
let lastPointer = { x: 0, y: 0 };
let pinchStartDist = 0;
let pinchStartRadius = 0;

// --- DOM References ---
const container = document.getElementById('scene-container');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingBar = document.getElementById('loading-bar');
const loadingStatus = document.getElementById('loading-status');
const hoverTooltip = document.getElementById('hover-tooltip');
const tooltipIndex = document.getElementById('tooltip-index');
const tooltipTitle = document.getElementById('tooltip-title');
const tooltipMeta = document.getElementById('tooltip-meta');
const categoryGroup = document.getElementById('category-group');
const layoutGroup = document.getElementById('layout-group');
const hudDock = document.getElementById('hud-dock');
const gestureHint = document.getElementById('gesture-hint');
const orbitToggle = document.getElementById('orbit-toggle');
const overlayToggle = document.getElementById('overlay-toggle');
const toastEl = document.getElementById('toast');

// Inspector refs
const inspector = document.getElementById('inspector');
const inspIndex = document.getElementById('insp-index');
const inspCategory = document.getElementById('insp-category');
const inspTitle = document.getElementById('insp-title');
const inspLocation = document.getElementById('insp-location');
const inspDescription = document.getElementById('insp-description');
const inspCreator = document.getElementById('insp-creator');
const inspViews = document.getElementById('insp-views');
const inspCtr = document.getElementById('insp-ctr');
const inspDuration = document.getElementById('insp-duration');
const inspCamera = document.getElementById('insp-camera');
const inspExposure = document.getElementById('insp-exposure');
const inspGrade = document.getElementById('insp-grade');
const inspDownload = document.getElementById('insp-download');
const inspHookBtn = document.getElementById('insp-hook-btn');

// Upload modal refs
const uploadModal = document.getElementById('upload-modal');
const addFrameBtn = document.getElementById('add-frame-btn');
const uploadClose = document.getElementById('upload-close');
const uploadCancel = document.getElementById('upload-cancel');
const uploadForm = document.getElementById('upload-form');
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const dropzoneEmpty = document.getElementById('dropzone-empty');
const dropzonePreview = document.getElementById('dropzone-preview');
const uploadSubmit = document.getElementById('upload-submit');

let pendingUploadDataUrl = null;
let toastTimer = null;

// --- Three.js Scene Setup ---
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const initialTheme = THEMES[0];
scene.background = new THREE.Color(initialTheme.bg);
scene.fog = new THREE.Fog(initialTheme.fog, initialTheme.fogNear, initialTheme.fogFar);

const camera = new THREE.PerspectiveCamera(
  44,
  window.innerWidth / window.innerHeight,
  0.1,
  120
);
camera.position.set(0, 1.8, 14);

const raycaster = new THREE.Raycaster();
const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

// --- Lights ---
const ambientLight = new THREE.AmbientLight(initialTheme.ambientColor, initialTheme.ambientIntensity);
scene.add(ambientLight);

const keyLight = new THREE.DirectionalLight(initialTheme.keyColor, initialTheme.keyIntensity);
keyLight.position.set(8, 11, 9);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(initialTheme.fillColor, initialTheme.fillIntensity);
fillLight.position.set(-10, 5, -6);
scene.add(fillLight);

const rimLight = new THREE.PointLight(initialTheme.rimColor, initialTheme.rimIntensity * 12, 34, 1.5);
rimLight.position.set(0, 5.2, 0);
scene.add(rimLight);

// --- Shared Procedural Textures ---
function createRadialGlowTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.32, 'rgba(255,255,255,0.34)');
  g.addColorStop(0.68, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFloorAlphaTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 30, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function createSubtleFloorNoiseTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = 128 + (Math.random() - 0.5) * 26;
    img.data[i] = n;
    img.data[i + 1] = n;
    img.data[i + 2] = n;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

function createReflectionMaskTexture() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.38, 'rgba(255,255,255,0.18)');
  g.addColorStop(0.82, 'rgba(255,255,255,0.0)');
  g.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  return new THREE.CanvasTexture(c);
}

function createHookOverlayTexture(item) {
  const w = 1024;
  const h = 576;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Subtle cinema vignette band on bottom-left for legibility
  const grad = ctx.createLinearGradient(0, h * 0.45, 0, h);
  grad.addColorStop(0, 'rgba(10,10,10,0)');
  grad.addColorStop(1, 'rgba(10,10,10,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle top duration pill (authentic IRL thumbnail cue)
  ctx.font = '600 22px "JetBrains Mono", monospace';
  const dur = item.duration || '12:00';
  const durMetrics = ctx.measureText(dur);
  const pillW = durMetrics.width + 26;
  ctx.fillStyle = 'rgba(14,13,12,0.82)';
  roundRect(ctx, w - pillW - 30, h - 68, pillW, 40, 8);
  ctx.fill();
  ctx.fillStyle = '#f5f2ec';
  ctx.textBaseline = 'middle';
  ctx.fillText(dur, w - pillW - 17, h - 47);

  // Crisp editorial hook headline
  ctx.fillStyle = '#f5f2ec';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 18;
  ctx.font = '600 72px "Inter", sans-serif';
  ctx.textBaseline = 'bottom';
  const hook = (item.overlayHook || item.title.slice(0, 18)).toUpperCase();
  ctx.fillText(hook, 38, h - 44);

  // Small index + location eyebrow above hook
  ctx.shadowBlur = 8;
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillStyle = '#e5c592';
  ctx.fillText(`${item.index} · ${(item.location || 'IRL').toUpperCase()}`, 40, h - 124);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createIndexBadgeTexture(indexStr, label, isLightTheme = false) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.textBaseline = 'middle';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  ctx.fillStyle = isLightTheme ? 'rgba(116,84,38,0.96)' : 'rgba(211,178,130,0.94)';
  ctx.fillText(indexStr, 8, 32);
  ctx.font = '500 22px "Inter", sans-serif';
  ctx.fillStyle = isLightTheme ? 'rgba(25,23,20,0.88)' : 'rgba(245,242,236,0.82)';
  ctx.fillText(label.toUpperCase(), 58, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const glowTexture = createRadialGlowTexture();
const reflectionMaskTexture = createReflectionMaskTexture();

// --- Architectural Floor & Center Plinth Ring ---
const floorGeo = new THREE.CircleGeometry(38, 96);
const floorNoise = createSubtleFloorNoiseTexture();
const floorMat = new THREE.MeshStandardMaterial({
  color: initialTheme.floor,
  roughness: 0.72,
  metalness: 0.14,
  roughnessMap: floorNoise,
  transparent: true,
  alphaMap: createFloorAlphaTexture(),
});
const floorMesh = new THREE.Mesh(floorGeo, floorMat);
floorMesh.rotation.x = -Math.PI / 2;
floorMesh.position.y = FLOOR_Y;
scene.add(floorMesh);

// Subtle architectural circular inlaid brass track beneath the Ring layout
const trackGeo = new THREE.RingGeometry(7.25, 7.31, 128);
const trackMat = new THREE.MeshBasicMaterial({
  color: 0xc9a978,
  transparent: true,
  opacity: 0.22,
  side: THREE.DoubleSide,
});
const trackMesh = new THREE.Mesh(trackGeo, trackMat);
trackMesh.rotation.x = -Math.PI / 2;
trackMesh.position.y = FLOOR_Y + 0.01;
scene.add(trackMesh);

// Subtle inner plinth disc
const innerRingGeo = new THREE.RingGeometry(1.85, 1.88, 96);
const innerRingMat = new THREE.MeshBasicMaterial({
  color: 0xc9a978,
  transparent: true,
  opacity: 0.14,
  side: THREE.DoubleSide,
});
const innerRingMesh = new THREE.Mesh(innerRingGeo, innerRingMat);
innerRingMesh.rotation.x = -Math.PI / 2;
innerRingMesh.position.y = FLOOR_Y + 0.01;
scene.add(innerRingMesh);

// --- Sparse Floating Dust Motes ---
const dustCount = 140;
const dustPositions = new Float32Array(dustCount * 3);
const dustSpeeds = new Float32Array(dustCount);
for (let i = 0; i < dustCount; i++) {
  const angle = Math.random() * Math.PI * 2;
  const dist = 2 + Math.random() * 19;
  dustPositions[i * 3] = Math.cos(angle) * dist;
  dustPositions[i * 3 + 1] = FLOOR_Y + 0.4 + Math.random() * 10;
  dustPositions[i * 3 + 2] = Math.sin(angle) * dist;
  dustSpeeds[i] = 0.08 + Math.random() * 0.16;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
const dustMat = new THREE.PointsMaterial({
  color: initialTheme.dustColor,
  size: 0.06,
  transparent: true,
  opacity: initialTheme.dustOpacity,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const dustPoints = new THREE.Points(dustGeo, dustMat);
scene.add(dustPoints);

// --- Shared Frame Materials & Geometries ---
const outerGeo = new THREE.BoxGeometry(
  FRAME_W + BEZEL * 2,
  FRAME_H + BEZEL * 2,
  FRAME_DEPTH
);
const backingGeo = new THREE.PlaneGeometry(FRAME_W + BEZEL * 1.4, FRAME_H + BEZEL * 1.4);
const photoGeo = new THREE.PlaneGeometry(FRAME_W, FRAME_H);
const overlayGeo = new THREE.PlaneGeometry(FRAME_W, FRAME_H);
const glowGeo = new THREE.PlaneGeometry(FRAME_W * 2.25, FRAME_H * 2.4);
const reflGeo = new THREE.PlaneGeometry(FRAME_W, FRAME_H * 0.85);
const edgeLipGeo = new THREE.BoxGeometry(FRAME_W + BEZEL * 2 + 0.02, 0.018, FRAME_DEPTH + 0.02);
const badgeGeo = new THREE.PlaneGeometry(2.3, 0.28);

const outerMat = new THREE.MeshStandardMaterial({
  color: initialTheme.frameOuter,
  metalness: initialTheme.frameMetal,
  roughness: initialTheme.frameRough,
});
const bezelBackMat = new THREE.MeshStandardMaterial({
  color: initialTheme.bezel,
  roughness: 0.8,
  metalness: 0.25,
});
const rimTrimMat = new THREE.MeshStandardMaterial({
  color: 0xc9a978,
  metalness: 0.85,
  roughness: 0.28,
});

// --- Frame Registry ---
const galleryGroup = new THREE.Group();
scene.add(galleryGroup);

const frameNodes = [];
const pickableMeshes = [];
const textureLoader = new THREE.TextureLoader();

function loadImageTexture(src) {
  return new Promise((resolve) => {
    textureLoader.load(
      src,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAnisotropy;
        resolve(tex);
      },
      undefined,
      () => {
        // Clean monochrome fallback canvas if an image fails to load
        const c = document.createElement('canvas');
        c.width = 640;
        c.height = 360;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#201d1a';
        ctx.fillRect(0, 0, 640, 360);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        resolve(tex);
      }
    );
  });
}

function createFrameNode(item, texture) {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  // Outer anodized metal housing
  const outer = new THREE.Mesh(outerGeo, outerMat);
  pivot.add(outer);

  // Subtle top & bottom champagne chamfer edge trim
  const topTrim = new THREE.Mesh(edgeLipGeo, rimTrimMat);
  topTrim.position.y = (FRAME_H + BEZEL * 2) / 2;
  pivot.add(topTrim);

  const botTrim = new THREE.Mesh(edgeLipGeo, rimTrimMat);
  botTrim.position.y = -(FRAME_H + BEZEL * 2) / 2;
  pivot.add(botTrim);

  // Subtly lit reverse photographic print so opposite frames in Ring/Helix glow richly from every angle
  const rearPhotoMat = new THREE.MeshStandardMaterial({
    map: texture,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: texture,
    emissiveIntensity: 0.44,
    roughness: 0.42,
    metalness: 0.06,
    transparent: true,
    opacity: 0.92,
  });
  const rearPhoto = new THREE.Mesh(photoGeo, rearPhotoMat);
  rearPhoto.position.z = -FRAME_DEPTH / 2 - 0.006;
  rearPhoto.rotation.y = Math.PI;
  rearPhoto.userData.frameId = item.id;
  pivot.add(rearPhoto);
  pickableMeshes.push(rearPhoto);

  // Main glossy photographic print (self-illuminated lightbox balance!)
  const photoMat = new THREE.MeshStandardMaterial({
    map: texture,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: texture,
    emissiveIntensity: 0.72,
    roughness: 0.24,
    metalness: 0.04,
    transparent: true,
    opacity: 1,
  });
  const photo = new THREE.Mesh(photoGeo, photoMat);
  photo.position.z = FRAME_DEPTH / 2 + 0.006;
  photo.userData.frameId = item.id;
  pivot.add(photo);
  pickableMeshes.push(photo);
  outer.userData.frameId = item.id;
  pickableMeshes.push(outer);

  // Backlit ambient color glow halo
  const haloMat = new THREE.MeshBasicMaterial({
    map: glowTexture,
    color: new THREE.Color(item.glowColor || '#d3b282'),
    transparent: true,
    opacity: getCurrentTheme().haloOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(glowGeo, haloMat);
  halo.position.z = -FRAME_DEPTH / 2 - 0.08;
  pivot.add(halo);

  // Subtle hook overlay plane (visible when hook mode is toggled)
  const hookMat = new THREE.MeshBasicMaterial({
    map: createHookOverlayTexture(item),
    transparent: true,
    opacity: state.showHooks ? 0.96 : 0,
    depthWrite: false,
  });
  const hookPlane = new THREE.Mesh(overlayGeo, hookMat);
  hookPlane.position.z = FRAME_DEPTH / 2 + 0.014;
  pivot.add(hookPlane);

  // Minimal floating brass index caption underneath frame
  const isLight = state.activeThemeId === 'atrium';
  const badgeMat = new THREE.MeshBasicMaterial({
    map: createIndexBadgeTexture(item.index, item.location || item.category, isLight),
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const badge = new THREE.Mesh(badgeGeo, badgeMat);
  badge.position.set(-(FRAME_W / 2) + 1.15, -(FRAME_H / 2 + BEZEL + 0.28), FRAME_DEPTH / 2 + 0.01);
  pivot.add(badge);

  // Faded inverted floor reflection plane beneath each lightbox
  const reflMat = new THREE.MeshBasicMaterial({
    map: texture,
    alphaMap: reflectionMaskTexture,
    transparent: true,
    opacity: getCurrentTheme().reflectionOpacity,
    depthWrite: false,
  });
  const reflection = new THREE.Mesh(reflGeo, reflMat);
  reflection.scale.y = -1;
  reflection.position.set(0, -(FRAME_H + BEZEL * 2) - 0.02, 0.02);
  root.add(reflection);

  // Layout animation targets
  const node = {
    id: item.id,
    item,
    root,
    pivot,
    photoMat,
    rearPhotoMat,
    haloMat,
    hookMat,
    badgeMat,
    reflMat,
    reflection,
    targetPos: new THREE.Vector3(),
    targetRot: new THREE.Euler(0, 0, 0, 'YXZ'),
    targetScale: 1,
    targetOpacity: 1,
    phase: Math.random() * Math.PI * 2,
    hoverTiltX: 0,
    hoverTiltY: 0,
    hoverLift: 0,
  };

  frameNodes.push(node);
  galleryGroup.add(root);
  return node;
}

function getCurrentTheme() {
  return THEMES.find((t) => t.id === state.activeThemeId) || THEMES[0];
}

// --- Spatial Layouts ---
function computeLayoutTargets() {
  const layout = state.activeLayout;
  const total = frameNodes.length;
  const matchingIds = new Set(
    frameNodes
      .filter((n) => state.activeCategory === 'All' || n.item.category === state.activeCategory)
      .map((n) => n.id)
  );

  // Show floor track ring only in Ring layout for crisp architectural purity
  trackMesh.visible = layout === 'ring';
  innerRingMesh.visible = layout === 'ring' || layout === 'helix';

  frameNodes.forEach((node, i) => {
    const isMatch = matchingIds.has(node.id);
    const t = total > 1 ? i / (total - 1) : 0.5;
    let x = 0;
    let y = 0.25;
    let z = 0;
    let ry = 0;
    let rx = 0;

    if (layout === 'ring') {
      const radius = Math.max(7.9, total * 1.44);
      const angle = (i / total) * Math.PI * 2;
      x = Math.sin(angle) * radius;
      z = Math.cos(angle) * radius;
      y = 0.25;
      // Face outward so orbiting around the ring reveals each hero print front-on
      ry = angle;
    } else if (layout === 'arc') {
      // Guarantee generous non-overlapping gap between every frame along the gentle panoramic curve
      const chord = FRAME_W + BEZEL * 2 + 0.85;
      const radius = Math.max(19.5, (total * chord) / 1.45);
      const angleStep = chord / radius;
      const totalSpan = Math.max(0, total - 1) * angleStep;
      const angle = -totalSpan / 2 + i * angleStep;
      x = Math.sin(angle) * radius;
      z = (Math.cos(angle) - 1) * radius + 1.8;
      y = 0.28 + Math.sin(t * Math.PI) * 0.25;
      ry = -angle * 0.92;
    } else if (layout === 'helix') {
      const angle = i * 1.12;
      const radius = 7.4;
      x = Math.sin(angle) * radius;
      z = Math.cos(angle) * radius;
      y = (t - 0.5) * Math.min(3.5, total * 0.58) + 0.35;
      ry = angle;
      rx = -0.04;
    } else if (layout === 'corridor') {
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2);
      const spacing = 5.8;
      const zCenter = ((Math.ceil(total / 2) - 1) * spacing) / 2;
      x = side * 4.55;
      z = zCenter - row * spacing;
      y = 0.25;
      ry = -side * 0.45;
    }

    // Recede non-matching frames subtly during filtering
    if (!isMatch) {
      node.targetOpacity = 0.14;
      node.targetScale = 0.82;
      y -= 0.55;
    } else {
      node.targetOpacity = 1;
      node.targetScale =
        layout === 'arc'
          ? state.activeCategory !== 'All'
            ? 0.98
            : 0.86
          : state.activeCategory !== 'All'
            ? 1.05
            : 0.96;
    }

    node.targetPos.set(x, y, z);
    node.targetRot.set(rx, ry, 0, 'YXZ');
    node.reflection.visible = layout === 'ring' || layout === 'arc';
  });

  // Set default ideal camera distance per layout when nothing is selected
  if (!state.selectedId) {
    const aspectBoost = window.innerWidth < 900 ? 1.32 : 1;
    if (layout === 'ring') {
      orbit.targetRadius = Math.max(16.8, frameNodes.length * 2.35) * aspectBoost;
      orbit.targetPhi = 1.44;
      orbit.targetPanY = 0.18;
    } else if (layout === 'arc') {
      orbit.targetRadius = Math.max(24.5, frameNodes.length * 4.1) * aspectBoost;
      orbit.targetTheta = 0;
      orbit.targetPhi = 1.5;
      orbit.targetPanY = 0.22;
    } else if (layout === 'helix') {
      orbit.targetRadius = 18.8 * aspectBoost;
      orbit.targetPhi = 1.4;
      orbit.targetPanY = 0.3;
    } else if (layout === 'corridor') {
      orbit.targetRadius = 16.5 * aspectBoost;
      orbit.targetTheta = 0.04;
      orbit.targetPhi = 1.48;
      orbit.targetPanY = 0.22;
    }
  }
}

// --- Build UI Controls ---
function renderControls() {
  categoryGroup.innerHTML = '';
  CATEGORIES.forEach((cat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `dock-btn${state.activeCategory === cat ? ' is-active' : ''}`;
    btn.id = `cat-${cat.toLowerCase()}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(state.activeCategory === cat));
    btn.textContent = cat;
    btn.addEventListener('click', () => {
      state.activeCategory = cat;
      if (state.selectedId) closeInspector();
      computeLayoutTargets();
      renderControls();
    });
    categoryGroup.appendChild(btn);
  });

  layoutGroup.innerHTML = '';
  LAYOUTS.forEach((l) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `dock-btn${state.activeLayout === l.id ? ' is-active' : ''}`;
    btn.id = `layout-${l.id}`;
    btn.textContent = l.label;
    btn.addEventListener('click', () => {
      state.activeLayout = l.id;
      if (state.selectedId) closeInspector();
      computeLayoutTargets();
      renderControls();
      showToast(`${l.label} layout`);
    });
    layoutGroup.appendChild(btn);
  });
}

// --- Theme Switching ---
function applyTheme(themeId) {
  const theme = THEMES.find((t) => t.id === themeId);
  if (!theme) return;
  state.activeThemeId = themeId;
  document.documentElement.setAttribute('data-theme', themeId);

  document.querySelectorAll('[data-theme-btn]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.themeBtn === themeId);
  });

  scene.background = new THREE.Color(theme.bg);
  scene.fog.color.setHex(theme.fog);
  scene.fog.near = theme.fogNear;
  scene.fog.far = theme.fogFar;

  floorMat.color.setHex(theme.floor);
  outerMat.color.setHex(theme.frameOuter);
  outerMat.metalness = theme.frameMetal;
  outerMat.roughness = theme.frameRough;
  bezelBackMat.color.setHex(theme.bezel);

  keyLight.color.setHex(theme.keyColor);
  keyLight.intensity = theme.keyIntensity;
  fillLight.color.setHex(theme.fillColor);
  fillLight.intensity = theme.fillIntensity;
  ambientLight.color.setHex(theme.ambientColor);
  ambientLight.intensity = theme.ambientIntensity;
  rimLight.color.setHex(theme.rimColor);
  rimLight.intensity = theme.rimIntensity * 12;

  dustMat.color.setHex(theme.dustColor);
  dustMat.opacity = theme.dustOpacity;

  const isLight = themeId === 'atrium';
  frameNodes.forEach((n) => {
    n.haloMat.opacity = theme.haloOpacity;
    n.reflMat.opacity = theme.reflectionOpacity;
    if (n.badgeMat.map) n.badgeMat.map.dispose();
    n.badgeMat.map = createIndexBadgeTexture(n.item.index, n.item.location || n.item.category, isLight);
    n.badgeMat.needsUpdate = true;
  });
}

document.querySelectorAll('[data-theme-btn]').forEach((btn) => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.themeBtn));
});

// --- Inspector / Focus Mode ---
function selectFrame(id) {
  const node = frameNodes.find((n) => n.id === id);
  if (!node) return;

  state.selectedId = id;
  hideTooltip();
  hudDock.classList.add('is-receded');
  markInteracted();

  const it = node.item;
  inspIndex.textContent = `${it.index} / ${String(frameNodes.length).padStart(2, '0')}`;
  inspCategory.textContent = it.category;
  inspTitle.textContent = it.title;
  inspLocation.textContent = it.coords ? `${it.location} · ${it.coords}` : it.location || 'Custom Upload';
  inspDescription.textContent =
    it.description || 'Custom IRL thumbnail mounted locally into the DOTNOT THUMBNAIL PORTFOLIO.';
  inspCreator.textContent = it.creator || '@you';
  inspViews.textContent = it.views || '—';
  inspCtr.textContent = it.ctr || '—';
  inspDuration.textContent = it.duration || '—';
  inspCamera.textContent = it.camera || 'Custom Source Image';
  inspExposure.textContent = it.exposure || '16:9 Lightbox Mount';
  inspGrade.textContent = it.gradeNote || 'Mounted with balanced emissive luminance and ambient halo.';
  inspDownload.href = it.image;
  inspDownload.download = `${it.id}.jpg`;

  inspHookBtn.textContent = state.showHooks ? 'Hide Hook' : 'Show Hook';
  inspector.classList.add('is-open');
  inspector.setAttribute('aria-hidden', 'false');
}

function closeInspector() {
  state.selectedId = null;
  inspector.classList.remove('is-open');
  inspector.setAttribute('aria-hidden', 'true');
  hudDock.classList.remove('is-receded');
}

function stepSelection(dir) {
  if (!frameNodes.length) return;
  const visible = frameNodes.filter(
    (n) => state.activeCategory === 'All' || n.item.category === state.activeCategory
  );
  const pool = visible.length ? visible : frameNodes;
  const idx = pool.findIndex((n) => n.id === state.selectedId);
  const next = pool[(idx + dir + pool.length) % pool.length];
  selectFrame(next.id);
}

document.getElementById('insp-close').addEventListener('click', closeInspector);
document.getElementById('insp-prev').addEventListener('click', () => stepSelection(-1));
document.getElementById('insp-next').addEventListener('click', () => stepSelection(1));

function toggleHooks() {
  state.showHooks = !state.showHooks;
  overlayToggle.classList.toggle('is-active', state.showHooks);
  overlayToggle.setAttribute('aria-pressed', String(state.showHooks));
  inspHookBtn.textContent = state.showHooks ? 'Hide Hook' : 'Show Hook';
  showToast(state.showHooks ? 'Title hooks visible' : 'Clean plates mode');
}

overlayToggle.addEventListener('click', toggleHooks);
inspHookBtn.addEventListener('click', toggleHooks);

function toggleOrbit() {
  state.autoOrbit = !state.autoOrbit;
  orbitToggle.classList.toggle('is-active', state.autoOrbit);
  orbitToggle.setAttribute('aria-pressed', String(state.autoOrbit));
  showToast(state.autoOrbit ? 'Auto-orbit resumed' : 'Auto-orbit paused');
}
orbitToggle.addEventListener('click', toggleOrbit);

// --- Tooltip ---
function updateTooltip(node) {
  if (!node || state.selectedId) {
    hideTooltip();
    return;
  }
  tooltipIndex.textContent = node.item.index;
  tooltipTitle.textContent = node.item.title;
  tooltipMeta.textContent = `${node.item.location || node.item.category}${
    node.item.views ? ` · ${node.item.views}` : ''
  }`;
  hoverTooltip.classList.add('is-visible');
  hoverTooltip.style.transform = `translate(${Math.min(
    window.innerWidth - 260,
    pointerClient.x + 18
  )}px, ${Math.max(16, pointerClient.y - 46)}px)`;
}

function hideTooltip() {
  hoverTooltip.classList.remove('is-visible');
}

function markInteracted() {
  if (!state.hasInteracted) {
    state.hasInteracted = true;
    gestureHint.classList.add('is-hidden');
  }
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2000);
}

// --- Custom Upload Modal Logic ---
function extractDominantColor(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 24, 24);
      const d = ctx.getImageData(0, 0, 24, 24).data;
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let i = 0; i < d.length; i += 4) {
        r += d[i];
        g += d[i + 1];
        b += d[i + 2];
        count++;
      }
      r = Math.round(r / count);
      g = Math.round(g / count);
      b = Math.round(b / count);
      resolve(`rgb(${r}, ${g}, ${b})`);
    };
    img.onerror = () => resolve('#d3b282');
    img.src = dataUrl;
  });
}

function openUploadModal() {
  uploadModal.classList.add('is-open');
  uploadModal.setAttribute('aria-hidden', 'false');
}

function closeUploadModal() {
  uploadModal.classList.remove('is-open');
  uploadModal.setAttribute('aria-hidden', 'true');
}

function handleSelectedFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Please choose an image file');
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => {
    pendingUploadDataUrl = ev.target.result;
    dropzonePreview.src = pendingUploadDataUrl;
    dropzonePreview.hidden = false;
    dropzoneEmpty.style.display = 'none';
    uploadSubmit.disabled = false;
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    const titleInput = document.getElementById('input-title');
    if (!titleInput.value.trim()) {
      titleInput.value = baseName.replace(/\b\w/g, (m) => m.toUpperCase()).slice(0, 48);
    }
  };
  reader.readAsDataURL(file);
}

addFrameBtn.addEventListener('click', openUploadModal);
uploadClose.addEventListener('click', closeUploadModal);
uploadCancel.addEventListener('click', closeUploadModal);
uploadModal.addEventListener('click', (e) => {
  if (e.target === uploadModal) closeUploadModal();
});

fileInput.addEventListener('change', (e) => handleSelectedFile(e.target.files[0]));
['dragenter', 'dragover'].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  })
);
['dragleave', 'drop'].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
  })
);
dropzone.addEventListener('drop', (e) => {
  handleSelectedFile(e.dataTransfer.files[0]);
});

uploadForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!pendingUploadDataUrl) return;

  const title = document.getElementById('input-title').value.trim() || 'Untitled Frame';
  const hook = document.getElementById('input-hook').value.trim() || title.slice(0, 16);
  const location = document.getElementById('input-location').value.trim() || 'On Location';
  const category = document.getElementById('input-category').value;
  const creator = document.getElementById('input-creator').value.trim() || '@you';

  const glowColor = await extractDominantColor(pendingUploadDataUrl);
  const idx = String(frameNodes.length + 1).padStart(2, '0');
  const newItem = {
    id: `custom-${Date.now()}`,
    index: idx,
    title,
    overlayHook: hook.toUpperCase(),
    category,
    location,
    coords: 'Local Mount',
    creator,
    duration: 'NEW',
    views: 'Draft',
    ctr: 'Live',
    camera: 'User Upload',
    exposure: '16:9 Lightbox Frame',
    gradeNote: `Ambient halo auto-sampled from your image (${glowColor}).`,
    description:
      'Mounted directly into the 3D gallery inside your browser. Zero upload leaves your device.',
    image: pendingUploadDataUrl,
    glowColor,
  };

  const tex = await loadImageTexture(pendingUploadDataUrl);
  state.items.push(newItem);
  const node = createFrameNode(newItem, tex);
  node.root.scale.setScalar(0.01);
  state.activeCategory = 'All';
  computeLayoutTargets();
  renderControls();

  // Reset form
  uploadForm.reset();
  pendingUploadDataUrl = null;
  dropzonePreview.hidden = true;
  dropzoneEmpty.style.display = '';
  uploadSubmit.disabled = true;
  closeUploadModal();

  // Glide straight to the newly mounted 3D lightbox!
  setTimeout(() => selectFrame(newItem.id), 140);
  showToast(`Mounted frame ${idx} in 3D`);
});

// --- Pointer & Touch Events ---
function updatePointerNDC(clientX, clientY) {
  pointerClient.x = clientX;
  pointerClient.y = clientY;
  pointer.x = (clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(clientY / window.innerHeight) * 2 + 1;
}

container.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  isDragging = true;
  dragMoved = 0;
  lastPointer.x = e.clientX;
  lastPointer.y = e.clientY;
  updatePointerNDC(e.clientX, e.clientY);
  markInteracted();
});

let pointerOverCanvas = false;

window.addEventListener('pointermove', (e) => {
  pointerOverCanvas = e.target === renderer.domElement;
  updatePointerNDC(e.clientX, e.clientY);

  if (isDragging) {
    const dx = e.clientX - lastPointer.x;
    const dy = e.clientY - lastPointer.y;
    dragMoved += Math.abs(dx) + Math.abs(dy);
    lastPointer.x = e.clientX;
    lastPointer.y = e.clientY;

    if (!state.selectedId) {
      orbit.targetTheta -= dx * 0.0062;
      orbit.targetPhi = THREE.MathUtils.clamp(orbit.targetPhi - dy * 0.0048, 0.72, 1.62);
    }
  }
});

window.addEventListener('pointerup', (e) => {
  if (!isDragging) return;
  isDragging = false;

  if (dragMoved < 8 && e.target === renderer.domElement) {
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickableMeshes, false);
    if (hits.length > 0) {
      const hitId = hits[0].object.userData.frameId;
      const node = frameNodes.find((n) => n.id === hitId);
      if (node && node.targetOpacity > 0.3) {
        if (state.selectedId === hitId) {
          closeInspector();
        } else {
          selectFrame(hitId);
        }
      }
    } else if (state.selectedId) {
      closeInspector();
    }
  }
});

container.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    markInteracted();
    if (state.selectedId) {
      if (Math.abs(e.deltaY) > 18 || Math.abs(e.deltaX) > 18) {
        stepSelection(e.deltaY + e.deltaX > 0 ? 1 : -1);
      }
      return;
    }
    orbit.targetRadius = THREE.MathUtils.clamp(orbit.targetRadius + e.deltaY * 0.012, 7.8, 34);
    if (Math.abs(e.deltaX) > 2) {
      orbit.targetTheta -= e.deltaX * 0.0028;
    }
  },
  { passive: false }
);

// Mobile pinch-to-zoom
container.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
      pinchStartRadius = orbit.targetRadius;
    }
  },
  { passive: true }
);

container.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length === 2 && pinchStartDist > 0) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const ratio = pinchStartDist / Math.max(10, Math.hypot(dx, dy));
      orbit.targetRadius = THREE.MathUtils.clamp(pinchStartRadius * ratio, 7.8, 25);
    }
  },
  { passive: true }
);

// Keyboard navigation
window.addEventListener('keydown', (e) => {
  if (uploadModal.classList.contains('is-open')) {
    if (e.key === 'Escape') closeUploadModal();
    return;
  }
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

  if (e.key === 'Escape' && state.selectedId) {
    closeInspector();
  } else if (e.key === 'ArrowRight') {
    stepSelection(1);
  } else if (e.key === 'ArrowLeft') {
    stepSelection(-1);
  } else if (e.key === ' ') {
    e.preventDefault();
    toggleOrbit();
  } else if (e.key.toLowerCase() === 'h') {
    toggleHooks();
  }
});

// Resize
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
});

// --- Animation Loop ---
const clock = new THREE.Clock();
const tempNormal = new THREE.Vector3();
const tempQuat = new THREE.Quaternion();
const tempWorldPos = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  const damp = 1 - Math.exp(-5.4 * dt);
  const fastDamp = 1 - Math.exp(-9.5 * dt);

  // Subtle slow ambient auto-orbit when idle
  if (state.autoOrbit && !isDragging && !state.selectedId) {
    if (state.activeLayout === 'arc') {
      orbit.targetTheta = Math.sin(elapsed * 0.14) * 0.32;
    } else if (state.activeLayout === 'corridor') {
      orbit.targetTheta = Math.sin(elapsed * 0.18) * 0.14;
    } else {
      orbit.targetTheta += dt * 0.09;
    }
  }

  // Raycast hover detection when not dragging, not focused, and pointer is directly on canvas
  let hoveredNode = null;
  if (pointerOverCanvas && !isDragging && !state.selectedId && pointer.x > -1.5) {
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickableMeshes, false);
    if (hits.length > 0) {
      const candidate = frameNodes.find((n) => n.id === hits[0].object.userData.frameId);
      if (candidate && candidate.targetOpacity > 0.3) {
        hoveredNode = candidate;
      }
    }
  }

  state.hoveredId = hoveredNode ? hoveredNode.id : null;
  container.classList.toggle('is-hovering', Boolean(hoveredNode));
  updateTooltip(hoveredNode);

  // Update each physical 3D lightbox frame
  frameNodes.forEach((node) => {
    const isHovered = node.id === state.hoveredId;
    const isSelected = node.id === state.selectedId;

    // Gentle living float
    const bob = Math.sin(elapsed * 0.72 + node.phase) * (isSelected ? 0.02 : 0.085);
    node.root.position.x = THREE.MathUtils.lerp(node.root.position.x, node.targetPos.x, damp);
    node.root.position.y = THREE.MathUtils.lerp(node.root.position.y, node.targetPos.y + bob, damp);
    node.root.position.z = THREE.MathUtils.lerp(node.root.position.z, node.targetPos.z, damp);

    // Smooth orientation
    node.root.rotation.x = THREE.MathUtils.lerp(node.root.rotation.x, node.targetRot.x, damp);
    node.root.rotation.y = THREE.MathUtils.lerp(node.root.rotation.y, node.targetRot.y, damp);
    node.root.rotation.z = THREE.MathUtils.lerp(node.root.rotation.z, node.targetRot.z, damp);

    // Scale + hover elevation
    const targetS = isSelected ? 1.04 : isHovered ? node.targetScale * 1.055 : node.targetScale;
    const nextS = THREE.MathUtils.lerp(node.root.scale.x, targetS, fastDamp);
    node.root.scale.setScalar(nextS);

    node.hoverLift = THREE.MathUtils.lerp(node.hoverLift, isHovered ? 0.22 : 0, fastDamp);
    node.pivot.position.y = node.hoverLift;

    // Subtle pointer tilt on hover or selected focus
    const tx = isHovered || isSelected ? -pointer.y * 0.07 : 0;
    const ty = isHovered || isSelected ? pointer.x * 0.09 : 0;
    node.hoverTiltX = THREE.MathUtils.lerp(node.hoverTiltX, tx, fastDamp);
    node.hoverTiltY = THREE.MathUtils.lerp(node.hoverTiltY, ty, fastDamp);
    node.pivot.rotation.x = node.hoverTiltX;
    node.pivot.rotation.y = node.hoverTiltY;
    node.pivot.position.z = THREE.MathUtils.lerp(
      node.pivot.position.z,
      isSelected ? 0.95 : 0,
      fastDamp
    );

    // Keep floor reflection anchored smoothly to floor height
    node.reflection.position.y = -(node.root.position.y - FLOOR_Y) - FRAME_H * 0.425;

    // Opacity & hook overlay fading
    const targetOp = state.selectedId && !isSelected ? Math.min(node.targetOpacity, 0.22) : node.targetOpacity;
    node.photoMat.opacity = THREE.MathUtils.lerp(node.photoMat.opacity, targetOp, damp);
    node.rearPhotoMat.opacity = THREE.MathUtils.lerp(
      node.rearPhotoMat.opacity,
      targetOp * 0.92,
      damp
    );
    node.photoMat.emissiveIntensity = THREE.MathUtils.lerp(
      node.photoMat.emissiveIntensity,
      isSelected ? 0.88 : isHovered ? 0.84 : 0.68,
      fastDamp
    );
    node.rearPhotoMat.emissiveIntensity = THREE.MathUtils.lerp(
      node.rearPhotoMat.emissiveIntensity,
      isHovered ? 0.56 : 0.44,
      fastDamp
    );
    node.hookMat.opacity = THREE.MathUtils.lerp(
      node.hookMat.opacity,
      state.showHooks ? targetOp * 0.96 : 0,
      fastDamp
    );
    node.badgeMat.opacity = THREE.MathUtils.lerp(
      node.badgeMat.opacity,
      isSelected ? 0 : targetOp * (isHovered ? 1 : 0.85),
      damp
    );
    const theme = getCurrentTheme();
    node.haloMat.opacity = THREE.MathUtils.lerp(
      node.haloMat.opacity,
      (isSelected ? theme.haloOpacity * 1.45 : theme.haloOpacity) * targetOp,
      damp
    );
    node.reflMat.opacity = THREE.MathUtils.lerp(
      node.reflMat.opacity,
      theme.reflectionOpacity * targetOp,
      damp
    );
  });

  // Update camera position (either Focus Fly-To or Smooth Orbit)
  if (state.selectedId) {
    const targetNode = frameNodes.find((n) => n.id === state.selectedId);
    if (targetNode) {
      targetNode.root.getWorldPosition(tempWorldPos);
      targetNode.root.getWorldQuaternion(tempQuat);
      tempNormal.set(0, 0, 1).applyQuaternion(tempQuat);

      // Offset slightly rightward on desktop so the slide-in inspector panel never covers the photo
      const isNarrow = window.innerWidth <= 760;
      const dist = isNarrow ? 7.8 : 7.05;
      const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(tempQuat);
      const sideOffset = isNarrow ? 0 : 1.1;
      const verticalOffset = isNarrow ? -0.9 : 0.1;

      camPosTarget
        .copy(tempWorldPos)
        .addScaledVector(tempNormal, dist)
        .addScaledVector(rightVec, sideOffset);
      camPosTarget.y += verticalOffset;

      camLookTarget
        .copy(tempWorldPos)
        .addScaledVector(rightVec, isNarrow ? 0 : 1.05);
      camLookTarget.y += isNarrow ? -0.75 : 0.08;

      camera.position.lerp(camPosTarget, damp);
      currentLookAt.lerp(camLookTarget, damp);
      camera.lookAt(currentLookAt);
    }
  } else {
    orbit.theta = THREE.MathUtils.lerp(orbit.theta, orbit.targetTheta, damp);
    orbit.phi = THREE.MathUtils.lerp(orbit.phi, orbit.targetPhi, damp);
    orbit.radius = THREE.MathUtils.lerp(orbit.radius, orbit.targetRadius, damp);
    orbit.panY = THREE.MathUtils.lerp(orbit.panY, orbit.targetPanY, damp);

    const sinPhi = Math.sin(orbit.phi);
    const px = orbit.radius * sinPhi * Math.sin(orbit.theta) + (pointer.x > -1.5 ? pointer.x * 0.28 : 0);
    const py = orbit.radius * Math.cos(orbit.phi) + orbit.panY + (pointer.y > -1.5 ? pointer.y * 0.18 : 0);
    const pz = orbit.radius * sinPhi * Math.cos(orbit.theta);

    camPosTarget.set(px, Math.max(FLOOR_Y + 0.65, py), pz);
    camera.position.lerp(camPosTarget, fastDamp);

    camLookTarget.set(orbit.panX, orbit.panY + 0.1, 0);
    currentLookAt.lerp(camLookTarget, damp);
    camera.lookAt(currentLookAt);
  }

  // Gentle vertical drift of ambient dust motes
  const posAttr = dustGeo.attributes.position;
  for (let i = 0; i < dustCount; i++) {
    let y = posAttr.getY(i) + dustSpeeds[i] * dt;
    if (y > 8.5) y = FLOOR_Y + 0.4;
    posAttr.setY(i, y);
  }
  posAttr.needsUpdate = true;

  renderer.render(scene, camera);
}

// --- Initialize Gallery ---
async function init() {
  renderControls();
  loadingStatus.textContent = 'Developing photographic plates…';

  let loaded = 0;
  for (const item of state.items) {
    const tex = await loadImageTexture(item.image);
    createFrameNode(item, tex);
    loaded++;
    const pct = Math.round((loaded / state.items.length) * 100);
    loadingBar.style.width = `${pct}%`;
    loadingStatus.textContent = `Mounted ${loaded} of ${state.items.length} frames…`;
  }

  computeLayoutTargets();

  // Snap starting positions gently expanded outward for an elegant opening drift-in
  frameNodes.forEach((n) => {
    n.root.position.copy(n.targetPos).multiplyScalar(1.2);
    n.root.rotation.copy(n.targetRot);
    n.root.scale.setScalar(0.88);
  });

  // Start rendering
  animate();

  // Fade out loading screen smoothly once fonts/textures are mounted
  setTimeout(() => {
    loadingOverlay.classList.add('is-hidden');
  }, 220);
}

init();

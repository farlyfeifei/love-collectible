/**
 * 爱心照片墙终章
 * 浓密粉色粒子星云爱心（填满体积，非轮廓线）+ bloom；
 * 手势弹出拍立得时星云散开环绕，放下再聚回。
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CARD_POOL, ASSET_CACHE } from './cards-config.js?v=20261205-template';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';

const $ = (id) => document.getElementById(id);

const canvas = $('heartCanvas');
const video = $('camVideo');
const camFallback = $('camFallback');
const polaroid = $('polaroid');
const polaroidImg = $('polaroidImg');
const polaroidCaption = $('polaroidCaption');
const statusToast = $('statusToast');
const cdnToast = $('cdnToast');
const app = $('app');

const MEMORIES = CARD_POOL.map((c) => ({
  id: c.id,
  name: c.name,
  image: `${c.fullArtImage}?v=${ASSET_CACHE}`,
}));

let uiHidden = false;
let cameraOk = false;
let handLandmarker = null;
let lastVideoTime = -1;
let gestureActive = false;
let gestureStable = 0;
let idleStable = 0;
let showingPhoto = false;
let lastPhotoId = null;
let toastTimer = 0;
let shotMode = '';
let forceMorph = 0;

let heartGroup = null;
let nebulaLayers = [];
let stars = null;
let renderer;
let scene;
let camera;
let clock;
let composer;
let bloomPass;
let reduceMotion = false;
let glowTex = null;
let burst = 0;
let burstTarget = 0;

function showToast(el, text, ms = 4200) {
  if (!el || shotMode) return; // QA 截图时不挡画面
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  if (ms > 0) {
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, ms);
  }
}

function heartCurve(t) {
  const x = 16 * Math.sin(t) ** 3;
  const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
  return { x, y };
}

/**
 * 在心形「体积」内采样（不是描边）。
 * u≈0 靠芯，u≈1 靠边；面积近似均匀用 sqrt，再按 centerBias 往芯部压。
 * depth 是前后厚度；morph 把整团云拉成竖向纺锤（仍保持体积，不是竖线）。
 */
function insideHeart(x, y) {
  // 经典心形隐式方程（单位坐标）；均匀体积采样，避免曲线径向叠出中柱
  const xx = x * x;
  const yy = y * y;
  return Math.pow(xx + yy - 1, 3) - xx * y * yy <= 0;
}

function sampleHeartPoint({ depth = 1, fluff = 0.1, centerBias = 0.35, morph = 0 } = {}) {
  // 紧凑经典心：SDF 内采样 + 向内收缩偏置（芯密边疏），整体缩小到半屏高
  let x = 0;
  let y = 0;
  let u = 0.5;
  let ok = false;
  for (let tries = 0; tries < 80; tries += 1) {
    // 略压扁宽度、拉高，加深顶凹与尖端可读性
    const rx = (Math.random() * 2 - 1) * 1.15;
    const ry = (Math.random() * 2 - 1) * 1.32 - 0.06;
    if (!insideHeart(rx, ry)) continue;

    // 向原点收缩：centerBias 越大越堆在内部，边缘更快变疏
    // pow<1 → 更多点靠近芯部；保留少量靠边点勾轮廓
    const inward = Math.pow(Math.random(), 0.55 + centerBias * 0.55);
    const edgeKeep = Math.random() < 0.12 + fluff * 0.35 ? 0.92 + Math.random() * 0.08 : inward;
    const scale = 0.22 + 0.78 * edgeKeep;
    x = rx * scale;
    y = ry * scale;

    // 轻微加宽两叶（不推中柱）：|x| 大时略外扩
    const lobe = Math.abs(x) / 1.15;
    x *= 1 + 0.05 * lobe;

    // 加深顶凹：顶心附近下压
    if (y > 0.25 && Math.abs(x) < 0.28) {
      const v = 1 - Math.abs(x) / 0.28;
      y -= 0.1 * v * v;
    }
    // 尖端更收：下半叶向中轴收一点
    if (y < -0.15) {
      const tdown = Math.min(1, (-0.15 - y) / 0.9);
      x *= 1 - 0.18 * tdown;
      y -= 0.04 * tdown;
    }

    const r2 = x * x + y * y;
    u = Math.min(1, Math.sqrt(r2) / 1.25);
    ok = true;
    break;
  }
  if (!ok) {
    const tt = Math.random() * Math.PI * 2;
    const c = heartCurve(tt);
    const uu = Math.pow(Math.random(), 0.7);
    x = (c.x / 16) * uu * 0.85;
    y = (c.y / 16) * uu * 0.85;
    u = uu;
  }

  // 世界尺度：半屏高左右的一团心（不要铺满）
  const WORLD = 9.8;
  x *= WORLD;
  y *= WORLD;

  const maxZ = (5.04 + Math.random() * 2.88) * depth * (1.05 - 0.55 * u);
  let z = (Math.random() * 2 - 1) * maxZ;

  // 蓬松约 +20%：更厚的毛边，但仍贴着心形，禁止喷满屏
  if (fluff > 0 && Math.random() < 0.12 + fluff * 0.3) {
    const f = fluff * (0.42 + Math.random() * 0.48);
    x += (Math.random() - 0.5) * f * WORLD * 0.054;
    y += (Math.random() - 0.5) * f * WORLD * 0.048;
    z += (Math.random() - 0.5) * f * 2.64;
  }

  const s = 0.078;
  x *= s * 1.224; // act11m 横向 +20%，高度不变
  y *= s * 1.16; // 半屏高、尖端可读
  z *= s * 1.02; // 厚度约 +20%，更蓬松体积

  const m = Math.max(0, Math.min(1, morph));
  // 轻拉长：仍是同一颗紧心，不要散成大斑
  x *= 1 - m * 0.22;
  z *= 1 - m * 0.12;
  y = y * (1 + m * 0.48) + m * 0.02;

  return new THREE.Vector3(x, y, z);
}

function makeGlowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(255,240,245,1)');
  g.addColorStop(0.18, 'rgba(255,198,214,0.88)');
  g.addColorStop(0.42, 'rgba(245,140,170,0.45)');
  g.addColorStop(0.72, 'rgba(210,90,130,0.12)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function roseColor(warmth) {
  const w = Math.max(0, Math.min(1, warmth));
  // 尘粉玫瑰 / 桃粉 → 粉白；加色下抬 G/B，截图目标 G/R≈0.55–0.65，且 B≥G 防金
  const r = 1.0;
  const g = 0.72 + 0.14 * w;
  const b = 0.74 + 0.14 * w;
  return [r, Math.min(0.94, g), Math.min(0.96, b)];
}

function buildStarfield() {
  const count = 1400;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const r = 10 + Math.random() * 40;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    pos[i * 3 + 2] = r * Math.cos(phi) - 2;
    const c = 0.45 + Math.random() * 0.55;
    const warm = Math.random() < 0.12;
    col[i * 3] = c;
    col[i * 3 + 1] = warm ? c * 0.88 : c * 0.95;
    col[i * 3 + 2] = warm ? c * 0.75 : c;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size: 0.08,
      map: glowTex,
      alphaMap: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
}

function buildNebulaLayer({ count, size, depth, fluff, opacity, brightBias, centerBias, additive = true }) {
  const home = new Float32Array(count * 3);
  const scatter = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const twinkle = new Float32Array(count);
  const warm = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const p = sampleHeartPoint({ depth, fluff, centerBias, morph: 0 });
    home[i * 3] = p.x;
    home[i * 3 + 1] = p.y;
    home[i * 3 + 2] = p.z;

    // 散开：较疏的玫瑰色星点环绕照片，黑底留呼吸（避免萤火虫墙）
    const cluster = Math.floor(Math.random() * 7);
    const baseAng = (cluster / 7) * Math.PI * 2 + (Math.random() - 0.5) * 0.85;
    const ring = 2.8 + Math.random() * 3.9 + (Math.random() < 0.32 ? 2.4 : 0);
    const skip = Math.random() < 0.42;
    const rMul = skip ? 1.95 : 1;
    const far = Math.random() < 0.3 ? 1.65 : 1;
    scatter[i * 3] = Math.cos(baseAng) * ring * rMul * far * (0.95 + Math.random() * 0.55);
    scatter[i * 3 + 1] = (Math.random() - 0.5) * 3.2;
    scatter[i * 3 + 2] = Math.sin(baseAng) * ring * 0.5 * rMul * far + (Math.random() - 0.5) * 1.35;

    const warmth = brightBias + Math.random() * (1 - brightBias);
    const [r, g, b] = roseColor(warmth);
    col[i * 3] = r;
    col[i * 3 + 1] = g;
    col[i * 3 + 2] = b;
    phase[i] = Math.random() * Math.PI * 2;
    twinkle[i] = 0.7 + Math.random() * 2.2;
    warm[i] = warmth;
  }

  const pos = new Float32Array(home);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.userData = { home, scatter, phase, twinkle, warm, count, baseSize: size, depth, fluff, centerBias };

  const mat = new THREE.PointsMaterial({
    size,
    map: glowTex,
    alphaMap: glowTex,
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    sizeAttenuation: true,
  });
  mat.userData.baseOpacity = opacity;
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}

function updateNebulaLayer(points, morph, burstAmt, time) {
  const { home, scatter, phase, twinkle, warm, count, baseSize, depth, fluff, centerBias } =
    points.geometry.userData;
  const pos = points.geometry.attributes.position.array;
  const col = points.geometry.attributes.color.array;
  const b = burstAmt;
  const oneMinus = 1 - b;
  const m = morph * oneMinus;

  for (let i = 0; i < count; i += 1) {
    let hx = home[i * 3];
    let hy = home[i * 3 + 1];
    let hz = home[i * 3 + 2];

    // 实时 morph：整团云拉成纺锤，保留体积
    const mx = hx * (1 - m * 0.22);
    const my = hy * (1 + m * 0.48) + m * 0.02;
    const mz = hz * (1 - m * 0.12);

    const sx = scatter[i * 3];
    const sy = scatter[i * 3 + 1];
    const sz = scatter[i * 3 + 2];
    const drift = b * 0.1 * Math.sin(time * 0.65 + phase[i]);

    pos[i * 3] = mx * oneMinus + sx * b + drift;
    pos[i * 3 + 1] = my * oneMinus + sy * b + drift * 0.55;
    pos[i * 3 + 2] = mz * oneMinus + sz * b;

    const tw = 0.9 + 0.1 * Math.sin(time * twinkle[i] + phase[i]);
    const [r, g, bl] = roseColor(Math.min(0.88, warm[i] * tw));
    col[i * 3] = r;
    col[i * 3 + 1] = g;
    col[i * 3 + 2] = bl;
  }

  // silence unused
  void depth;
  void fluff;
  void centerBias;

  points.geometry.attributes.position.needsUpdate = true;
  points.geometry.attributes.color.needsUpdate = true;
  // 弹出时：细尘大幅淡出，留下较疏粉星点，给拍立得呼吸空间
  points.material.size = baseSize * (1 - b * (baseSize < 0.09 ? 0.35 : 0.18));
  const baseOp = points.material.userData.baseOpacity || 0.85;
  const burstFade = 1 - b * (baseSize < 0.09 ? 0.82 : baseSize < 0.15 ? 0.55 : 0.28);
  points.material.opacity = Math.min(0.95, baseOp * burstFade * (0.96 + 0.04 * Math.sin(time * 1.4)));
}

function initThree() {
  reduceMotion = reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  glowTex = makeGlowTexture();

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x000000, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.LinearToneMapping;
  renderer.toneMappingExposure = 1.05;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 120);
  camera.position.set(0, 0.12, 5.5);
  camera.lookAt(0, 0.05, 0);

  stars = buildStarfield();
  scene.add(stars);

  heartGroup = new THREE.Group();
  scene.add(heartGroup);

  // 多层浓密星云：细尘填满体积 + 中层 + 大火花 + 超亮芯
  // 细尘（半透明暖玫瑰）+ 中点 + 较大亮火花 + 少量碎钻/余烬
  const dust = buildNebulaLayer({
    count: 14000,
    size: 0.055,
    depth: 1.14,
    fluff: 0.048,
    opacity: 0.6,
    brightBias: 0.22,
    centerBias: 0.55,
    additive: true,
  });
  const mid = buildNebulaLayer({
    count: 9000,
    size: 0.09,
    depth: 1.056,
    fluff: 0.054,
    opacity: 0.72,
    brightBias: 0.42,
    centerBias: 0.52,
    additive: true,
  });
  const sparks = buildNebulaLayer({
    count: 2000,
    size: 0.11,
    depth: 0.96,
    fluff: 0.072,
    opacity: 0.86,
    brightBias: 0.55,
    centerBias: 0.5,
    additive: true,
  });
  const embers = buildNebulaLayer({
    count: 550,
    size: 0.15,
    depth: 0.816,
    fluff: 0.036,
    opacity: 0.9,
    brightBias: 0.72,
    centerBias: 0.52,
    additive: true,
  });

  nebulaLayers = [dust, mid, sparks, embers];
  for (const layer of nebulaLayers) heartGroup.add(layer);

  // 不要大范围粉红光罩；辉光只来自粒子 sprite
  // (intentionally no haze mesh)

  const w = window.innerWidth;
  const h = window.innerHeight;
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.45, 0.4, 0.68);
  bloomPass.threshold = 0.68;
  bloomPass.strength = 0.45;
  bloomPass.radius = 0.4;
  composer.addPass(bloomPass);

  clock = new THREE.Clock();
  window.addEventListener('resize', onResize);
}

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  if (bloomPass) bloomPass.setSize(w, h);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;

  burstTarget = showingPhoto ? 1 : 0;
  const lerp = 1 - Math.exp(-(showingPhoto ? 3.0 : 2.2) * dt);
  burst += (burstTarget - burst) * lerp;

  let morph = 0;
  if (forceMorph > 0) {
    morph = forceMorph * (1 - burst);
  } else if (!reduceMotion) {
    morph = (1 - burst) * Math.pow(Math.max(0, Math.sin(t * 0.15)), 5.2) * (0.18 + 0.2 * Math.sin(t * 0.05));
  }

  if (heartGroup) {
    const spin = (reduceMotion || shotMode === 'idle' || shotMode === 'morph' ? 0 : 0.12) * (1 - burst * 0.6);
    if (spin) {
      heartGroup.rotation.y = t * spin;
      heartGroup.rotation.x = Math.sin(t * 0.16) * 0.09 * (1 - burst);
      heartGroup.rotation.z = Math.sin(t * 0.1) * 0.05 * (1 - burst);
    }
    heartGroup.scale.setScalar(1 + burst * 0.4);
  }

  for (const layer of nebulaLayers) updateNebulaLayer(layer, morph, burst, t);
  if (stars) {
    stars.rotation.y = t * 0.012;
    stars.rotation.x = t * 0.005;
  }
  if (bloomPass) {
    // 弹出时略压 bloom，保证黑底与拍立得清晰
    bloomPass.strength = 0.45 - burst * 0.18 + 0.015 * Math.sin(t * 1.2);
  }

  detectGestures();
  composer.render();
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
}

function classifyHand(landmarks) {
  if (!landmarks || landmarks.length < 21) return 'none';
  const wrist = landmarks[0];
  const palm = landmarks[9];
  const handSize = Math.max(1e-6, dist(wrist, palm));
  const fingerPairs = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ];
  let extended = 0;
  for (const [tip, pip] of fingerPairs) {
    if (dist(landmarks[tip], wrist) > dist(landmarks[pip], wrist) * 1.05) extended += 1;
  }
  const thumbOut = dist(landmarks[4], palm) > handSize * 0.55;
  if ((extended >= 3 && thumbOut) || extended >= 4) return 'open';
  const tips = [8, 12, 16, 20];
  let curled = 0;
  for (const tip of tips) {
    if (dist(landmarks[tip], palm) < handSize * 0.85) curled += 1;
  }
  const thumbIn = dist(landmarks[4], palm) < handSize * 0.95;
  if ((curled >= 3 && thumbIn) || curled >= 4) return 'fist';
  return 'none';
}

function pickRandomMemory() {
  if (!MEMORIES.length) return null;
  if (MEMORIES.length === 1) return MEMORIES[0];
  let pick = MEMORIES[Math.floor(Math.random() * MEMORIES.length)];
  let guard = 0;
  while (pick.id === lastPhotoId && guard < 8) {
    pick = MEMORIES[Math.floor(Math.random() * MEMORIES.length)];
    guard += 1;
  }
  return pick;
}

function showPolaroid(mem) {
  if (!mem) return;
  lastPhotoId = mem.id;
  polaroidImg.src = mem.image;
  polaroidImg.alt = mem.name;
  polaroidCaption.textContent = mem.name;
  polaroid.hidden = false;
  requestAnimationFrame(() => polaroid.classList.add('show'));
  showingPhoto = true;
}

function hidePolaroid() {
  polaroid.classList.remove('show');
  showingPhoto = false;
  setTimeout(() => {
    if (!showingPhoto) polaroid.hidden = true;
  }, 380);
}

/** 手势状态机：握拳出/换片；张开五指收回；其他（放下）保持现状 */
let fistStable = 0;
let openStable = 0;
let lastGesture = 'none'; // none | fist | open
const GESTURE_HOLD = 5; // 连续稳定帧才切换，防抖

function onGestureClass(kind) {
  // kind: 'fist' | 'open' | 'none'
  if (kind === 'fist') {
    fistStable += 1;
    openStable = 0;
    if (fistStable >= GESTURE_HOLD && lastGesture !== 'fist') {
      lastGesture = 'fist';
      showPolaroid(pickRandomMemory());
      gestureActive = true;
    }
    return;
  }
  if (kind === 'open') {
    openStable += 1;
    fistStable = 0;
    if (openStable >= GESTURE_HOLD && lastGesture !== 'open') {
      lastGesture = 'open';
      if (showingPhoto) hidePolaroid();
      gestureActive = false;
    }
    return;
  }
  // 手放下去：重置稳定计数，但不要收走已弹出的照片
  fistStable = 0;
  openStable = 0;
  if (lastGesture !== 'none') {
    // 离开握拳/开掌后记为 none，下次再握拳可再次触发换片
    lastGesture = 'none';
  }
}

function detectGestures() {
  if (!handLandmarker || !cameraOk || video.readyState < 2) return;
  const now = performance.now();
  if (video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;
  let result;
  try {
    result = handLandmarker.detectForVideo(video, now);
  } catch (_) {
    return;
  }
  const hands = result?.landmarks || [];
  if (!hands.length) {
    onGestureClass('none');
    return;
  }
  const kind = classifyHand(hands[0]);
  if (kind === 'fist' || kind === 'open') onGestureClass(kind);
  else onGestureClass('none');
}

async function setupCamera() {
  if (shotMode) {
    camFallback.hidden = false;
    camFallback.textContent = '';
    return false;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    camFallback.hidden = false;
    camFallback.textContent = '此设备不支持摄像头';
    showToast(statusToast, '爱心仍可转动。需要摄像头才能用手势查看照片。', 7000);
    return false;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    });
    video.srcObject = stream;
    await video.play().catch(() => {});
    camFallback.hidden = true;
    cameraOk = true;
    return true;
  } catch (err) {
    camFallback.hidden = false;
    camFallback.textContent = '需要摄像头权限';
    showToast(
      statusToast,
      '未获得摄像头权限：爱心与星空仍会转动；允许摄像头后即可用手势翻开纪念照。',
      9000,
    );
    return false;
  }
}

async function setupHands() {
  if (shotMode) return false;
  try {
    const visionMod = await import('@mediapipe/tasks-vision');
    const { HandLandmarker, FilesetResolver } = visionMod;
    const fileset = await FilesetResolver.forVisionTasks(WASM_CDN);
    handLandmarker = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    return true;
  } catch (err) {
    try {
      const visionMod = await import('@mediapipe/tasks-vision');
      const { HandLandmarker, FilesetResolver } = visionMod;
      const fileset = await FilesetResolver.forVisionTasks(WASM_CDN);
      handLandmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 1,
      });
      return true;
    } catch (err2) {
      showToast(
        cdnToast,
        '手势识别资源加载失败（网络或 CDN）。爱心仍可欣赏；刷新或换网络后再试手势。',
        0,
      );
      return false;
    }
  }
}

function bindUi() {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'h' || e.key === 'H') {
      uiHidden = !uiHidden;
      app.classList.toggle('ui-hidden', uiHidden);
    }
  });
  canvas.addEventListener('pointerdown', () => {
    if (cameraOk && handLandmarker) return;
    // 无摄像头：点一下出照片，再点收回星云（切换，非按住）
    if (showingPhoto) {
      hidePolaroid();
      gestureActive = false;
      lastGesture = 'open';
    } else {
      showPolaroid(pickRandomMemory());
      gestureActive = true;
      lastGesture = 'fist';
    }
  });
}

async function main() {
  bindUi();
  try {
    shotMode = new URLSearchParams(window.location.search).get('shot') || '';
  } catch (_) {
    shotMode = '';
  }
  if (shotMode === 'idle' || shotMode === 'morph') reduceMotion = true;
  if (shotMode === 'morph') forceMorph = 0.38;
  if (shotMode) {
    camFallback.hidden = true;
    const camWrap = document.getElementById('camWrap');
    if (camWrap) camWrap.style.visibility = 'hidden';
    if (statusToast) statusToast.hidden = true;
    app.classList.add('ui-hidden'); // hide title/hint for pure nebula QA? keep title actually
    app.classList.remove('ui-hidden');
  }

  try {
    initThree();
  } catch (err) {
    console.error(err);
    showToast(cdnToast, 'Three.js 场景初始化失败，请刷新重试。', 0);
    return;
  }

  if (shotMode === 'idle' && heartGroup) {
    heartGroup.rotation.set(0.04, 0.12, -0.015);
  }
  if (shotMode === 'morph' && heartGroup) {
    heartGroup.rotation.set(0.05, 0.15, 0);
  }
  if (shotMode === 'burst') {
    setTimeout(() => {
      showPolaroid(pickRandomMemory());
      gestureActive = true;
    }, 1600);
  }

  animate();

  if (!shotMode) {
    await Promise.all([setupCamera(), setupHands()]);
    if (cameraOk && !handLandmarker) {
      showToast(statusToast, '摄像头已开，但手势模型未就绪。可点屏幕预览照片。', 7000);
    } else if (cameraOk) {
      showToast(statusToast, '握拳翻开纪念照；张开五指回到星云。', 3500);
    }
  }
}

main();



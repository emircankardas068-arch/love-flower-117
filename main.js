import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { LANGUAGES } from './languages.js';
import { buildFlowerInstanceData, TOTAL_EXPRESSIONS } from './flowerGeometry.js';

// ---------------------------------------------------------------------------
// 1. Build High-Resolution 117-Language Text Texture Atlas
// ---------------------------------------------------------------------------
const ATLAS_COLS = 8;
const ATLAS_ROWS = 16; // 128 slots >= 117 languages
const CELL_W = 512;
const CELL_H = 128;

function createLanguageAtlas(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * CELL_W;
  canvas.height = ATLAS_ROWS * CELL_H;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const aspectRatios = new Float32Array(LANGUAGES.length);
  const fontStack =
    '"Cormorant Garamond", "Georgia", "Times New Roman", "Segoe UI", "Nirmala UI", "Malgun Gothic", "Meiryo", "Microsoft YaHei", "Arial Unicode MS", serif';

  for (let i = 0; i < LANGUAGES.length; i++) {
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    const cx = col * CELL_W + CELL_W * 0.5;
    const cy = row * CELL_H + CELL_H * 0.52;
    const phrase = LANGUAGES[i].text;

    // Auto-fit font size inside cell
    let fontSize = 64;
    ctx.font = `500 ${fontSize}px ${fontStack}`;
    let measured = ctx.measureText(phrase).width;
    const maxW = CELL_W - 28;
    if (measured > maxW) {
      fontSize = Math.max(24, Math.floor(fontSize * (maxW / measured)));
      ctx.font = `500 ${fontSize}px ${fontStack}`;
      measured = ctx.measureText(phrase).width;
    }

    // Subtle crisp glow baked into glyphs for luminous neon-text feel
    ctx.save();
    ctx.shadowColor = 'rgba(255, 255, 255, 0.55)';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(phrase, cx, cy);
    ctx.restore();

    // Aspect ratio of the full cell so UV mapping matches text proportions cleanly
    // We use cell aspect (4.0) scaled slightly by text density for natural spacing
    const fillRatio = THREE.MathUtils.clamp(measured / CELL_W, 0.35, 0.96);
    aspectRatios[i] = (CELL_W / CELL_H) * (0.72 + 0.28 * fillRatio);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texture.flipY = false;
  texture.needsUpdate = true;

  return { texture, aspectRatios };
}

// ---------------------------------------------------------------------------
// 2. Renderer, Scene, Camera & Post-processing
// ---------------------------------------------------------------------------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x020204, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x020204, 0.032);

const camera = new THREE.PerspectiveCamera(
  44,
  window.innerWidth / window.innerHeight,
  0.04,
  120
);
camera.position.set(0, 1.4, 8.6);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 0.45; // Allow deep close-up to read every language crisply!
controls.maxDistance = 18.0;
controls.target.set(0, 0.2, 0);

// Bloom post-processing for subtle romantic glow without blowing out petals
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.22, // strength
  0.42, // radius
  0.58  // threshold
);
composer.addPass(bloomPass);

// ---------------------------------------------------------------------------
// 3. Instanced 22,186-Text Flower Mesh + Custom Shader
// ---------------------------------------------------------------------------
const { texture: atlasTexture, aspectRatios } = createLanguageAtlas(renderer);
const flowerData = buildFlowerInstanceData(aspectRatios);

const baseQuad = new THREE.PlaneGeometry(1, 1);
const instancedGeo = new THREE.InstancedBufferGeometry();
instancedGeo.index = baseQuad.index;
instancedGeo.attributes.position = baseQuad.attributes.position;
instancedGeo.attributes.uv = baseQuad.attributes.uv;
instancedGeo.instanceCount = flowerData.count;

instancedGeo.setAttribute('aStartPos', new THREE.InstancedBufferAttribute(flowerData.aStartPos, 3));
instancedGeo.setAttribute('aBudPos', new THREE.InstancedBufferAttribute(flowerData.aBudPos, 3));
instancedGeo.setAttribute('aBloomPos', new THREE.InstancedBufferAttribute(flowerData.aBloomPos, 3));
instancedGeo.setAttribute('aBudRight', new THREE.InstancedBufferAttribute(flowerData.aBudRight, 3));
instancedGeo.setAttribute('aBudUp', new THREE.InstancedBufferAttribute(flowerData.aBudUp, 3));
instancedGeo.setAttribute('aBloomRight', new THREE.InstancedBufferAttribute(flowerData.aBloomRight, 3));
instancedGeo.setAttribute('aBloomUp', new THREE.InstancedBufferAttribute(flowerData.aBloomUp, 3));
instancedGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(flowerData.aColor, 3));
instancedGeo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(flowerData.aMeta, 4));
instancedGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(flowerData.aSize, 2));

const uniforms = {
  uAtlas: { value: atlasTexture },
  uCols: { value: ATLAS_COLS },
  uRows: { value: ATLAS_ROWS },
  uAssemble: { value: 0.0 },
  uStemReveal: { value: 0.0 },
  uBloom: { value: 0.0 },
  uTime: { value: 0.0 }
};

const vertexShader = /* glsl */ `
  attribute vec3 aStartPos;
  attribute vec3 aBudPos;
  attribute vec3 aBloomPos;
  attribute vec3 aBudRight;
  attribute vec3 aBudUp;
  attribute vec3 aBloomRight;
  attribute vec3 aBloomUp;
  attribute vec3 aColor;
  attribute vec4 aMeta; // x: atlasIndex, y: seed, z: revealOrder, w: partType (0=petal, 1=stem/leaf)
  attribute vec2 aSize;

  uniform float uCols;
  uniform float uRows;
  uniform float uAssemble;
  uniform float uStemReveal;
  uniform float uBloom;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vShimmer;

  float easeOutCubic(float t) {
    float f = 1.0 - t;
    return 1.0 - f * f * f;
  }

  float easeInOutCubic(float t) {
    return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5;
  }

  void main() {
    float atlasIdx = aMeta.x;
    float seed = aMeta.y;
    float revealOrder = aMeta.z;
    float isStem = aMeta.w;

    // Individual arrival progress
    float driver = mix(uAssemble, uStemReveal, isStem);
    float localT = clamp((driver - revealOrder * 0.55) / 0.45, 0.0, 1.0);
    float arrive = easeOutCubic(localT);

    // Bloom morph (smooth opening from bud to full rose)
    float bloomDelay = revealOrder * 0.25;
    float localBloom = easeInOutCubic(clamp((uBloom - bloomDelay) / 0.75, 0.0, 1.0));

    vec3 targetPos = mix(aBudPos, aBloomPos, localBloom);
    vec3 rightVec = normalize(mix(aBudRight, aBloomRight, localBloom));
    vec3 upVec = normalize(mix(aBudUp, aBloomUp, localBloom));

    // Gentle living breeze sway once assembled
    float sway = sin(uTime * 0.9 + targetPos.y * 1.1 + seed * 6.2831) * 0.022 * arrive;
    float swayZ = cos(uTime * 0.75 + targetPos.x * 1.2 + seed * 6.2831) * 0.018 * arrive;
    targetPos.x += sway * (0.4 + max(0.0, targetPos.y + 1.0) * 0.35);
    targetPos.z += swayZ * (0.4 + max(0.0, targetPos.y + 1.0) * 0.35);

    // Sweeping arc while flying in
    float flyArc = sin(arrive * 3.14159265) * (0.85 + seed * 1.1);
    vec3 worldCenter = mix(aStartPos, targetPos, arrive);
    worldCenter.y += flyArc * 0.35;

    // Horizontal streak stretch while flying in (gives the video's streaming text-lines effect!)
    float flyStretch = 1.0 + (1.0 - arrive) * 2.2;
    vec2 quadSize = vec2(aSize.x * flyStretch, aSize.y);

    vec3 localOffset = rightVec * (position.x * quadSize.x) + upVec * (position.y * quadSize.y);
    vec3 worldPos = worldCenter + localOffset;

    // Atlas UV calculation (flipY = false, so row 0 is top of canvas)
    float col = mod(atlasIdx, uCols);
    float row = floor(atlasIdx / uCols);
    // Flip v inside cell because PlaneGeometry uv.y=1 is top
    vec2 cellUv = vec2(uv.x, 1.0 - uv.y);
    vUv = (vec2(col, row) + cellUv) / vec2(uCols, uRows);

    // Subtle distance-based brightness & shimmer
    vShimmer = 0.88 + 0.16 * sin(uTime * 1.8 + seed * 18.0);
    vColor = aColor;

    // Fade in smoothly as particles launch
    vAlpha = smoothstep(0.0, 0.18, localT) * (0.62 + 0.38 * arrive);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uAtlas;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vShimmer;

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);
    float alpha = tex.a * vAlpha;
    if (alpha < 0.05) discard;

    // Rich rose & emerald saturation without whiteout blowout
    vec3 col = vColor * (0.85 + 0.25 * tex.r) * vShimmer;
    gl_FragColor = vec4(col, alpha * 0.82);
  }
`;

const material = new THREE.ShaderMaterial({
  uniforms,
  vertexShader,
  fragmentShader,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.NormalBlending
});

const flowerMesh = new THREE.Mesh(instancedGeo, material);
flowerMesh.frustumCulled = false;
scene.add(flowerMesh);

// Subtle ambient floating stardust for depth
const dustCount = 320;
const dustGeo = new THREE.BufferGeometry();
const dustPositions = new Float32Array(dustCount * 3);
for (let i = 0; i < dustCount; i++) {
  dustPositions[i * 3] = (Math.random() - 0.5) * 18;
  dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 14;
  dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 18;
}
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
const dustMat = new THREE.PointsMaterial({
  color: 0xffb3d6,
  size: 0.032,
  transparent: true,
  opacity: 0.32,
  blending: THREE.AdditiveBlending,
  depthWrite: false
});
const dustPoints = new THREE.Points(dustGeo, dustMat);
scene.add(dustPoints);

// ---------------------------------------------------------------------------
// 4. Timeline, Cinematic Camera Choreography & HUD Wiring
// ---------------------------------------------------------------------------
const exprCountEl = document.getElementById('expr-count');
const langCountEl = document.getElementById('lang-count');
const quoteEl = document.getElementById('quote-overlay');
const stageButtons = Array.from(document.querySelectorAll('.stage-btn'));
const btnReplay = document.getElementById('btn-replay');
const btnCinema = document.getElementById('btn-cinema');
const btnLangs = document.getElementById('btn-langs');
const langDrawer = document.getElementById('lang-drawer');
const btnCloseDrawer = document.getElementById('btn-close-drawer');
const langSearch = document.getElementById('lang-search');
const langListEl = document.getElementById('lang-list');
const hintEl = document.getElementById('hint');

// Populate 117 languages drawer
function renderLanguageList(filter = '') {
  const q = filter.trim().toLowerCase();
  const frag = document.createDocumentFragment();
  for (const item of LANGUAGES) {
    if (
      q &&
      !item.lang.toLowerCase().includes(q) &&
      !item.text.toLowerCase().includes(q)
    ) {
      continue;
    }
    const li = document.createElement('li');
    li.innerHTML = `<span class="lang-name">${item.lang}</span><span class="lang-phrase">${item.text}</span>`;
    frag.appendChild(li);
  }
  langListEl.innerHTML = '';
  langListEl.appendChild(frag);
}
renderLanguageList();

btnLangs.addEventListener('click', () => {
  langDrawer.classList.add('open');
  langDrawer.setAttribute('aria-hidden', 'false');
});
btnCloseDrawer.addEventListener('click', () => {
  langDrawer.classList.remove('open');
  langDrawer.setAttribute('aria-hidden', 'true');
});
langSearch.addEventListener('input', (e) => renderLanguageList(e.target.value));

// Timeline duration (seconds) matching the video's 24-second rhythm
const TOTAL_DURATION = 24.0;
let timeline = 0.0;
let cinemaMode = true;
let userInteracting = false;

// Camera keyframes for cinema tour
// [time, camPos(x,y,z), target(x,y,z)]
const CAM_KEYFRAMES = [
  { t: 0.0,  pos: new THREE.Vector3(0.0,  0.4,  8.2), target: new THREE.Vector3(0.0,  0.4, 0.0) },
  { t: 3.5,  pos: new THREE.Vector3(2.8,  1.2,  6.8), target: new THREE.Vector3(0.0,  0.6, 0.0) },
  { t: 6.5,  pos: new THREE.Vector3(4.2,  3.2,  4.8), target: new THREE.Vector3(0.0,  1.2, 0.0) },
  { t: 9.5,  pos: new THREE.Vector3(0.4,  3.6,  3.2), target: new THREE.Vector3(0.0,  1.3, 0.0) },
  // Deep close-up into petals so 117 languages are crystal clear
  { t: 12.2, pos: new THREE.Vector3(-0.9, 1.75, 1.85), target: new THREE.Vector3(-0.35, 1.45, 0.4) },
  // Sweep down to green leaf close-up
  { t: 14.8, pos: new THREE.Vector3(1.4, -1.25, 2.3), target: new THREE.Vector3(0.35, -1.5, 0.1) },
  // Pull back & orbit overhead to show full blooming rose cleanly above quote
  { t: 18.2, pos: new THREE.Vector3(-2.6, 4.6,  5.8), target: new THREE.Vector3(0.0,  0.9, 0.0) },
  { t: 21.5, pos: new THREE.Vector3(0.0,  1.8,  9.8), target: new THREE.Vector3(0.0, -0.85, 0.0) },
  { t: 24.0, pos: new THREE.Vector3(0.5,  1.5,  9.9), target: new THREE.Vector3(0.0, -0.95, 0.0) }
];

function sampleCinemaCamera(t) {
  const clamped = THREE.MathUtils.clamp(t, 0, TOTAL_DURATION);
  let k0 = CAM_KEYFRAMES[0];
  let k1 = CAM_KEYFRAMES[CAM_KEYFRAMES.length - 1];
  for (let i = 0; i < CAM_KEYFRAMES.length - 1; i++) {
    if (clamped >= CAM_KEYFRAMES[i].t && clamped <= CAM_KEYFRAMES[i + 1].t) {
      k0 = CAM_KEYFRAMES[i];
      k1 = CAM_KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, k1.t - k0.t);
  const u = (clamped - k0.t) / span;
  // Smoothstep easing between keyframes
  const s = u * u * (3 - 2 * u);
  return {
    pos: new THREE.Vector3().lerpVectors(k0.pos, k1.pos, s),
    target: new THREE.Vector3().lerpVectors(k0.target, k1.target, s)
  };
}

// Pause cinema mode automatically if user grabs/zooms the canvas
controls.addEventListener('start', () => {
  userInteracting = true;
  if (cinemaMode) {
    cinemaMode = false;
    btnCinema.classList.remove('active');
    hintEl.style.opacity = '0';
  }
});
controls.addEventListener('end', () => {
  userInteracting = false;
});

btnCinema.addEventListener('click', () => {
  cinemaMode = !cinemaMode;
  btnCinema.classList.toggle('active', cinemaMode);
});

btnReplay.addEventListener('click', () => {
  timeline = 0.0;
  cinemaMode = true;
  btnCinema.classList.add('active');
  quoteEl.classList.remove('visible');
});

// Stage jump buttons
const STAGE_TIMES = {
  bud: 2.2,
  stem: 4.8,
  bloom: 9.2,
  quote: 22.5
};

stageButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const stage = btn.dataset.stage;
    timeline = STAGE_TIMES[stage] ?? 0;
  });
});

function updateStageUI(t) {
  let active = 'bud';
  if (t >= 20.5) active = 'quote';
  else if (t >= 5.2) active = 'bloom';
  else if (t >= 2.8) active = 'stem';

  const order = ['bud', 'stem', 'bloom', 'quote'];
  const activeIdx = order.indexOf(active);

  stageButtons.forEach((btn) => {
    const idx = order.indexOf(btn.dataset.stage);
    btn.classList.toggle('active', idx === activeIdx);
    btn.classList.toggle('done', idx < activeIdx);
  });

  quoteEl.classList.toggle('visible', t >= 20.5);
}

// ---------------------------------------------------------------------------
// 5. Animation Loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
let lastRenderedExpr = -1;
let lastRenderedLang = -1;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  uniforms.uTime.value += dt;

  // Advance timeline
  if (timeline < TOTAL_DURATION) {
    timeline = Math.min(TOTAL_DURATION, timeline + dt);
  }

  // Stage progress curves
  // Bud assembly: 0.0s -> 5.8s
  const assembleP = THREE.MathUtils.clamp(timeline / 5.8, 0, 1);
  // Stem & leaves assembly: 1.4s -> 6.2s
  const stemP = THREE.MathUtils.clamp((timeline - 1.4) / 4.8, 0, 1);
  // Bloom opening: 4.8s -> 10.6s
  const bloomP = THREE.MathUtils.clamp((timeline - 4.8) / 5.8, 0, 1);

  uniforms.uAssemble.value = assembleP;
  uniforms.uStemReveal.value = stemP;
  uniforms.uBloom.value = bloomP;

  // Counters (reach 22,186 and 117 smoothly as flower assembles)
  const countProgress = Math.pow(THREE.MathUtils.clamp(timeline / 6.2, 0, 1), 0.72);
  const exprCount = Math.round(countProgress * TOTAL_EXPRESSIONS);
  const langCount = Math.min(LANGUAGES.length, Math.round(Math.pow(THREE.MathUtils.clamp(timeline / 2.2, 0, 1), 0.65) * LANGUAGES.length));

  if (exprCount !== lastRenderedExpr) {
    exprCountEl.textContent = exprCount.toLocaleString('en-US');
    lastRenderedExpr = exprCount;
  }
  if (langCount !== lastRenderedLang) {
    langCountEl.textContent = String(langCount);
    lastRenderedLang = langCount;
  }

  updateStageUI(timeline);

  // Subtle slow rotation of the flower itself once fully open
  flowerMesh.rotation.y += dt * 0.09;
  dustPoints.rotation.y -= dt * 0.025;

  // Cinema camera motion
  if (cinemaMode && !userInteracting) {
    if (timeline < TOTAL_DURATION) {
      const sample = sampleCinemaCamera(timeline);
      camera.position.lerp(sample.pos, Math.min(1, dt * 3.5));
      controls.target.lerp(sample.target, Math.min(1, dt * 3.5));
    } else {
      // Gentle idle showcase orbit after timeline ends
      const idleT = uniforms.uTime.value * 0.14;
      const targetPos = new THREE.Vector3(
        Math.sin(idleT) * 9.6,
        1.7 + Math.sin(idleT * 0.7) * 0.45,
        Math.cos(idleT) * 9.6
      );
      camera.position.lerp(targetPos, Math.min(1, dt * 1.4));
      controls.target.lerp(new THREE.Vector3(0, -0.9, 0), Math.min(1, dt * 1.8));
    }
  }

  controls.update();
  composer.render();
}

animate();

// ---------------------------------------------------------------------------
// 6. Resize Handling
// ---------------------------------------------------------------------------
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
});

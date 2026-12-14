import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createEnvironment } from './scene/index.js';
import { createBike } from './bike/bike.js';
import { BIKE, getGripCenter, getPedalTopCenter } from './bike/dimensions.js';
import { loadPerlica } from './rider/perlica.js';

/* -------------------------------------------------------------------------- */
/*  page / debug plumbing                                                     */
/* -------------------------------------------------------------------------- */

const params = new URLSearchParams(location.search);
const DEBUG = params.get('debug') === '1';
const UI_HIDDEN = params.get('ui') === '0';
const FIXED_CAMERA = params.get('fixed') === '1';
const $ = (id) => document.getElementById(id);

const app = $('app');
const loading = $('loading');
const loadFill = $('loadFill');
const loadText = $('loadText');
const debugEl = $('debug');
const hintEl = $('hint');
const pauseBtn = $('pauseBtn');
const speedInput = $('speed');
const speedVal = $('speedVal');
const speedLabel = $('speedLabel');
const resetBtn = $('resetBtn');
const infoBtn = $('infoBtn');
const about = $('about');
const aboutClose = $('aboutClose');

if (UI_HIDDEN) document.body.classList.add('ui-hidden');
if (DEBUG) debugEl.hidden = false;

const problems = [];
function noteProblem(...args) {
  const text = args.map((a) => (a && a.stack) || String(a)).join(' ');
  problems.push(text.length > 900 ? `${text.slice(0, 900)}…` : text);
  if (problems.length > 10) problems.shift();
}
const nativeConsoleError = console.error.bind(console);
console.error = (...args) => {
  noteProblem(...args);
  nativeConsoleError(...args);
};
window.addEventListener('error', (e) => noteProblem(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => noteProblem(e.reason || 'unhandled rejection'));

function setLoading(fraction, text) {
  const p = Math.max(0, Math.min(100, Math.round(fraction * 100)));
  if (loadFill) loadFill.style.width = `${p}%`;
  if (loadText && text) loadText.textContent = text;
  else if (loadText) loadText.textContent = `潮声渐近 · ${p}%`;
}

function failLoading(message) {
  loading.classList.add('is-error');
  const textEl = loadText;
  if (textEl) textEl.textContent = message;
  loadText.style.padding = '0 10px';
}

/* -------------------------------------------------------------------------- */
/*  renderer / scene / camera                                                 */
/* -------------------------------------------------------------------------- */

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
} catch (err) {
  noteProblem(err);
  failLoading('这台设备似乎无法创建 WebGL 画面。请换一个支持 WebGL 的浏览器或设备再试。');
  throw err;
}

const DPR_QUERY = params.get('dpr');
const isTouch =
  (navigator.maxTouchPoints || 0) > 1 ||
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const baseDprCap = isTouch ? 1.5 : 2;
let dprCap = DPR_QUERY ? Math.max(0.75, Math.min(3, Number(DPR_QUERY) || baseDprCap)) : baseDprCap;

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setClearColor('#070c18', 1);
renderer.domElement.setAttribute('aria-label', '佩丽卡海边骑行三维场景');
renderer.domElement.setAttribute('role', 'img');
$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.2, 1800);

const DEFAULT_VIEW = {
  position: new THREE.Vector3(2.6, 1.6, 3.6),
  target: new THREE.Vector3(0, 1.0, 0.2),
  fov: 45,
};
camera.position.copy(DEFAULT_VIEW.position);
camera.lookAt(DEFAULT_VIEW.target);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(DEFAULT_VIEW.target);
controls.enablePan = false;
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.8;
controls.minDistance = 2.0;
controls.maxDistance = 9.2;
controls.minPolarAngle = 0.32;
controls.maxPolarAngle = 1.52;
controls.enabled = !FIXED_CAMERA;
controls.update();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* -------------------------------------------------------------------------- */
/*  environment, bike, rider                                                  */
/* -------------------------------------------------------------------------- */

let env = null;
let bike = null;
let rider = null;

const state = {
  paused: params.get('paused') === '1',
  targetSpeedKmh: Math.min(28, Math.max(4, Number(params.get('speed')) || 16)),
  currentSpeedKmh: 16,
  distance: 0,
  time: 0,
  crankAngle: 0.85,
  wheelAngle: 0,
  fps: 0,
  slowWindows: 0,
  ready: false,
};
state.currentSpeedKmh = state.targetSpeedKmh;

// Start at a pleasant mid-stroke phase.
state.distance = state.crankAngle * BIKE.gearRatio * BIKE.wheelRadius;

const gripL = new THREE.Vector3(getGripCenter('left').x, getGripCenter('left').y, getGripCenter('left').z);
const gripR = new THREE.Vector3(getGripCenter('right').x, getGripCenter('right').y, getGripCenter('right').z);
const saddleTop = new THREE.Vector3(BIKE.saddleTop.x, BIKE.saddleTop.y, BIKE.saddleTop.z);
const pedalLTop = new THREE.Vector3();
const pedalRTop = new THREE.Vector3();

let quality = null;

function createWorld() {
  env = createEnvironment(renderer, scene);
  quality = env.getQuality ? env.getQuality() : 'medium';
  if (params.get('quality')) quality = env.setQuality(params.get('quality'));

  // Balance the warm sunset key with a cooler fill so white fabric, silver bike
  // parts and the blue eyes keep reading as themselves instead of turning peach.
  if (env.hemisphereLight) {
    env.hemisphereLight.color.set('#e8dbe4');
    env.hemisphereLight.intensity = 0.7;
  }
  if (env.coolFill) env.coolFill.intensity = 1.0;
  if (env.warmFill) env.warmFill.intensity = 0.25;
  if (env.sunLight) env.sunLight.intensity = 2.7;
  renderer.toneMappingExposure = 0.98;

  // Grade overrides (used mostly for visual tuning via ?cool=... etc.).
  const numParam = (key) => {
    const raw = params.get(key);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const exp = numParam('exposure');
  if (exp !== null) renderer.toneMappingExposure = exp;
  const sunI = numParam('sun');
  if (sunI !== null) env.sunLight.intensity = sunI;
  const hemiI = numParam('hemi');
  if (hemiI !== null && env.hemisphereLight) env.hemisphereLight.intensity = hemiI;
  const coolI = numParam('cool');
  if (coolI !== null && env.coolFill) env.coolFill.intensity = coolI;
  const warmI = numParam('warm');
  if (warmI !== null && env.warmFill) env.warmFill.intensity = warmI;

  bike = createBike();
  scene.add(bike.group);
  bike.group.traverse((o) => {
    if (o.isMesh) {
      // The bike already sets castShadow where it matters; make sure wheels and
      // small parts look grounded too.
      o.receiveShadow = false;
    }
  });

  updatePose(0, true);
  env.update(0, 0, state.distance, state.currentSpeedKmh / 3.6, true);
}

function updatePose(dt, first = false) {
  const speedMps = state.paused ? 0 : state.currentSpeedKmh / 3.6;
  if (!first) {
    if (!state.paused) {
      const target = state.targetSpeedKmh;
      const k = 1 - Math.exp(-dt * 2.8);
      state.currentSpeedKmh += (target - state.currentSpeedKmh) * k;
      state.time += dt;
      state.distance += (state.currentSpeedKmh / 3.6) * dt;
    }
  }

  state.wheelAngle = state.distance / BIKE.wheelRadius;
  state.crankAngle = state.wheelAngle / BIKE.gearRatio;

  const crank = state.crankAngle;
  if (bike) bike.update(crank, state.wheelAngle);
  getPedalTopCenter(crank, 'left', pedalLTop);
  getPedalTopCenter(crank, 'right', pedalRTop);

  if (rider) {
    rider.update({
      crankAngle: crank,
      pedalLTop,
      pedalRTop,
      gripL,
      gripR,
      saddleTop,
      time: state.time,
      speed: speedMps,
      paused: state.paused,
    });
  }

  if (env) env.update(dt, state.time, state.distance, speedMps, state.paused);
}

/* -------------------------------------------------------------------------- */
/*  camera helpers                                                            */
/* -------------------------------------------------------------------------- */

const resetTween = {
  active: false,
  t: 0,
  duration: 0.9,
  fromPos: new THREE.Vector3(),
  fromTarget: new THREE.Vector3(),
  fromFov: 45,
};

function orbitBy(azimuth, polar) {
  if (!controls.enabled) return;
  const offset = camera.position.clone().sub(controls.target);
  const spherical = new THREE.Spherical().setFromVector3(offset);
  spherical.theta += azimuth;
  spherical.phi = Math.max(
    controls.minPolarAngle,
    Math.min(controls.maxPolarAngle, spherical.phi + polar),
  );
  offset.setFromSpherical(spherical);
  camera.position.copy(controls.target).add(offset);
  camera.lookAt(controls.target);
  controls.update();
}

function zoomBy(factor) {
  if (!controls.enabled) return;
  const offset = camera.position.clone().sub(controls.target);
  const distance = Math.max(
    controls.minDistance,
    Math.min(controls.maxDistance, offset.length() * factor),
  );
  offset.setLength(distance);
  camera.position.copy(controls.target).add(offset);
  controls.update();
}

function resetView() {
  if (FIXED_CAMERA) return;
  resetTween.active = true;
  resetTween.t = 0;
  resetTween.fromPos.copy(camera.position);
  resetTween.fromTarget.copy(controls.target);
  resetTween.fromFov = camera.fov;
  controls.enabled = false;
}

function stepResetTween(dt) {
  if (!resetTween.active) return;
  resetTween.t = Math.min(1, resetTween.t + dt / resetTween.duration);
  const t = resetTween.t;
  const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  camera.position.lerpVectors(resetTween.fromPos, DEFAULT_VIEW.position, eased);
  controls.target.lerpVectors(resetTween.fromTarget, DEFAULT_VIEW.target, eased);
  camera.fov = THREE.MathUtils.lerp(resetTween.fromFov, DEFAULT_VIEW.fov, eased);
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
  if (t >= 1) {
    resetTween.active = false;
    if (!FIXED_CAMERA) controls.enabled = true;
  }
}

/* -------------------------------------------------------------------------- */
/*  UI                                                                        */
/* -------------------------------------------------------------------------- */

let hintTimer = 0;
function showHint(text, duration = 0) {
  hintEl.textContent = text;
  hintEl.classList.add('is-visible');
  window.clearTimeout(hintTimer);
  if (duration > 0) {
    hintTimer = window.setTimeout(() => hintEl.classList.remove('is-visible'), duration);
  }
}
function hideHint() {
  window.clearTimeout(hintTimer);
  hintEl.classList.remove('is-visible');
}

function updateSpeedUi() {
  const v = state.targetSpeedKmh;
  speedVal.textContent = Number.isInteger(v) ? String(v) : v.toFixed(1);
  const pct = ((v - 4) / (28 - 4)) * 100;
  speedInput.style.setProperty('--pct', `${pct}%`);
  speedInput.setAttribute('aria-valuetext', `${v} 公里每小时`);
  speedInput.value = String(v);
}

speedInput.addEventListener('input', () => {
  state.targetSpeedKmh = Number(speedInput.value);
  updateSpeedUi();
});

function setPaused(paused) {
  state.paused = paused;
  document.body.classList.toggle('is-paused', paused);
  pauseBtn.setAttribute('aria-label', paused ? '继续骑行' : '暂停骑行');
  pauseBtn.setAttribute('title', paused ? '继续骑行（空格）' : '暂停骑行（空格）');
  if (paused) {
    showHint('已暂停 · 点击 ▶ 继续骑行');
  } else {
    showHint('继续骑行 · 海风正好', 1800);
  }
}

function togglePause() {
  setPaused(!state.paused);
}

pauseBtn.addEventListener('click', togglePause);
resetBtn.addEventListener('click', resetView);

function openAbout() {
  about.hidden = false;
  controls.enabled = false;
  aboutClose.focus({ preventScroll: true });
}
function closeAbout() {
  about.hidden = true;
  if (!FIXED_CAMERA) controls.enabled = true;
  infoBtn.focus({ preventScroll: true });
}
infoBtn.addEventListener('click', openAbout);
aboutClose.addEventListener('click', closeAbout);
about.addEventListener('click', (e) => {
  if (e.target === about) closeAbout();
});

renderer.domElement.addEventListener('pointerdown', () => {
  if (resetTween.active) {
    resetTween.active = false;
    if (!FIXED_CAMERA) controls.enabled = true;
  }
  if (!state.paused) hideHint();
});

window.addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if (e.code === 'Space' && (tag === 'BUTTON' || tag === 'A')) return;
  if (e.key === 'Escape' && !about.hidden) {
    closeAbout();
    return;
  }
  if (!about.hidden) return;
  if (typing) return;
  switch (e.code) {
    case 'Space':
      e.preventDefault();
      if (e.repeat) return;
      togglePause();
      break;
    case 'ArrowLeft':
      e.preventDefault();
      orbitBy(0.075, 0);
      break;
    case 'ArrowRight':
      e.preventDefault();
      orbitBy(-0.075, 0);
      break;
    case 'ArrowUp':
      e.preventDefault();
      orbitBy(0, -0.055);
      break;
    case 'ArrowDown':
      e.preventDefault();
      orbitBy(0, 0.055);
      break;
    case 'Equal':
    case 'NumpadAdd':
      e.preventDefault();
      zoomBy(0.9);
      break;
    case 'Minus':
    case 'NumpadSubtract':
      e.preventDefault();
      zoomBy(1.1);
      break;
    case 'KeyR':
      e.preventDefault();
      resetView();
      break;
    default:
      break;
  }
});

// About dialog should not trap the camera while open; re-entering the app after
// switching tabs should not cause a huge animation jump.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    frameLast = performance.now();
  }
});

/* -------------------------------------------------------------------------- */
/*  bootstrap                                                                 */
/* -------------------------------------------------------------------------- */

let frameLast = performance.now();
let debugLast = 0;
let fpsFrames = 0;
let fpsWindow = performance.now();

function updateDebug(now) {
  if (!DEBUG) return;
  if (now - debugLast < 450) return;
  debugLast = now;
  const diag = rider ? rider.lastDiagnostics : null;
  const cam = camera.position;
  const tgt = controls.target;
  const mm = (x) => (x * 1000).toFixed(1);
  const lines = [
    `fps ${state.fps.toFixed(1)} · calls ${renderer.info.render.calls} · tri ${Math.round(renderer.info.render.triangles / 1000)}k`,
    `dpr ${renderer.getPixelRatio().toFixed(2)}/${dprCap.toFixed(2)} · quality ${quality || '?'} · paused ${state.paused ? 1 : 0}`,
    `speed ${state.currentSpeedKmh.toFixed(1)} → ${state.targetSpeedKmh} km/h · dist ${state.distance.toFixed(1)} m`,
    `cam (${cam.x.toFixed(2)},${cam.y.toFixed(2)},${cam.z.toFixed(2)}) → (${tgt.x.toFixed(2)},${tgt.y.toFixed(2)},${tgt.z.toFixed(2)})`,
    diag
      ? `IK arm ${mm(diag.armL)}/${mm(diag.armR)} mm · leg ${mm(diag.legL)}/${mm(diag.legR)} mm`
      : 'rider loading…',
    problems.length ? `ERRORS ${problems.length}: ${problems[problems.length - 1]}` : 'errors 0',
  ];
  debugEl.textContent = lines.join('\n');
}

function maybeAdaptQuality(now, dt) {
  if (!state.ready) return;
  if (now - state.startedAt < 4500) return;
  if (now - fpsWindow < 1800) return;
  const measured = fpsFrames / ((now - fpsWindow) / 1000);
  fpsFrames = 0;
  fpsWindow = now;
  if (!measured || state.paused) return;
  state.fps = measured;
  if (params.get('quality') || params.get('dpr')) return;
  if (measured < 27) state.slowWindows += 1;
  else state.slowWindows = 0;
  if (state.slowWindows >= 2) {
    state.slowWindows = 0;
    if (dprCap > 1.05) {
      dprCap = Math.max(1.0, dprCap - 0.25);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
      renderer.setSize(window.innerWidth, window.innerHeight);
    } else if (quality !== 'low') {
      quality = env.setQuality('low');
    }
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = (now - frameLast) / 1000;
  frameLast = now;
  const dt = Math.max(0, Math.min(0.05, rawDt));

  if (!state.paused) {
    updatePose(dt);
  }
  if (resetTween.active) stepResetTween(dt);
  controls.update();
  renderer.render(scene, camera);

  fpsFrames++;
  maybeAdaptQuality(now);
  updateDebug(now);
}

async function bootstrap() {
  setLoading(0.04, '潮声渐近 · 4%');
  await new Promise((resolve) => requestAnimationFrame(resolve));

  try {
    setLoading(0.14, '铺开海岸线 · 14%');
    createWorld();
    updateSpeedUi();
    if (state.paused) {
      document.body.classList.add('is-paused');
      pauseBtn.setAttribute('aria-label', '继续骑行');
      pauseBtn.setAttribute('title', '继续骑行（空格）');
    }
    setLoading(0.38, '海岸线已就绪 · 角色登场中');
    await new Promise((resolve) => requestAnimationFrame(resolve));

    const t0 = performance.now();
    rider = await loadPerlica({
      renderer,
      onProgress: (f) => setLoading(0.38 + f * 0.52, `角色登场中 · ${Math.round((0.38 + f * 0.52) * 100)}%`),
    });
    scene.add(rider.group);
    window.__perlica = { rider, bike, env, scene, camera, controls, state, renderer };
    if (DEBUG) {
      const hide = (params.get('hide') || '').split(',').filter(Boolean);
      if (hide.length) {
        env.group.traverse((o) => {
          if (hide.includes(o.name)) o.visible = false;
        });
        bike.group.traverse((o) => {
          if (hide.includes(o.name)) o.visible = false;
        });
      }
      if (params.get('shadow') === '0') renderer.shadowMap.enabled = false;
      if (params.get('nochar') === '1') rider.group.visible = false;
      if (params.get('nobike') === '1') bike.group.visible = false;
      if (params.get('noenv') === '1') env.group.visible = false;
      if (params.get('ridersh') === '0') rider.mesh.castShadow = false;
    }
    // First posed frame.
    updatePose(0, true);
    setLoading(0.96, '点亮车灯 · 96%');
    await new Promise((resolve) => requestAnimationFrame(resolve));
    state.startedAt = performance.now();
    state.ready = true;
    setLoading(1, '准备出发 · 100%');
    renderer.render(scene, camera);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    loading.classList.add('is-done');
    app.classList.add('is-ready');
    window.setTimeout(() => {
      loading.style.display = 'none';
    }, 1100);
    showHint('拖动旋转视角 · 双指缩放', 8000);
    if (DEBUG) {
      const loadMs = Math.round(performance.now() - t0);
      nativeConsoleError(`[perlica] ready; rider load ${loadMs} ms; quality ${quality}; dpr ${renderer.getPixelRatio().toFixed(2)}`);
    }
    if (DEBUG && params.get('shot') === '1') {
      // Dev-only: export a clean canvas frame (no UI overlays) for README/wallpaper.
      window.setTimeout(() => {
        const oldRatio = renderer.getPixelRatio();
        renderer.setPixelRatio(2);
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.render(scene, camera);
        renderer.domElement.toBlob((blob) => {
          if (blob) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'perlica-wallpaper.png';
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 8000);
          }
          renderer.setPixelRatio(oldRatio);
          renderer.setSize(window.innerWidth, window.innerHeight);
        }, 'image/png');
      }, 2600);
    }
    if (params.get('cam')) {
      const presets = {
        hero: { pos: [2.6, 1.6, 3.6], target: [0, 1.0, 0.2], fov: 45 },
        face: { pos: [0.7, 1.56, 1.55], target: [0, 1.4, 0.1], fov: 34 },
        close: { pos: [1.35, 1.45, 2.5], target: [0, 1.25, 0.08], fov: 36 },
        front: { pos: [0, 1.45, 4.0], target: [0, 1.05, 0.1], fov: 40 },
        side: { pos: [3.7, 1.25, 0.2], target: [0, 1.0, 0.0], fov: 38 },
        top: { pos: [0.01, 6.2, 0.01], target: [0, 0.9, 0.0], fov: 45 },
      };
      const p = presets[params.get('cam')];
      if (p) {
        camera.position.set(...p.pos);
        camera.fov = p.fov;
        camera.updateProjectionMatrix();
        controls.target.set(...p.target);
        controls.update();
      }
    }
  } catch (err) {
    noteProblem(err);
    failLoading('角色载入失败，请刷新重试。如果仍然失败，请检查网络或换一个浏览器。');
    if (DEBUG) debugEl.textContent = problems.join('\n---\n');
    nativeConsoleError(err);
  }
}

updatePose(0, true);
animate(performance.now());
bootstrap();

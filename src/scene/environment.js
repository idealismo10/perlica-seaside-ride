/**
 * environment.js — 程序化海边夕阳环境入口。
 *
 * 用法：
 *   import { createEnvironment } from './scene/environment.js';
 *   const env = createEnvironment(renderer, scene);
 *   // 每帧：
 *   env.update(dt, time, distance, speed, paused);
 *   // 清理：
 *   env.dispose();
 *
 * 返回 API：
 *   {
 *     group,            // 全部环境物体的根节点（已 add 到 scene）
 *     update(dt, time, distance, speed, paused),
 *     sunDirection,     // 归一化 Vector3（从原点指向太阳）
 *     sunLight,         // 唯一的阴影方向光
 *     setQuality(quality), // 'high' | 'medium' | 'low'
 *     dispose(),
 *   }
 *
 * 约定：
 *   - distance 为已行驶米数；路面贴图 / 护栏立柱 / 路桩 / 路灯 / 礁石 / 灌木 / 树木
 *     只随 distance 移动（暂停时 distance 不变，它们就静止）。
 *   - 海波、云、灯塔光束、飞鸟、光尘由累积的 ambientTime 驱动；暂停时以 0.35 倍速继续。
 *   - 环境自己设置 scene.fog（FogExp2），dispose 时恢复原 fog。
 *   - 环境设置 renderer.shadowMap.enabled = true（若尚未开启），不改 shadowMap.type。
 *   - 自定义 ShaderMaterial 都包含 tonemapping_fragment / colorspace_fragment，
 *     与主场景的 ACESFilmToneMapping + sRGB 输出一致。
 */

import {
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
} from 'three';
import { PALETTE, SCENE, SUN_DIRECTION, DEFAULT_VIEW } from './constants.js';
import { disposeMaterial } from './utils.js';
import { buildSky } from './sky.js';
import { buildSea } from './sea.js';
import { buildRoad } from './road.js';
import { buildCoast } from './coast.js';
import { buildLighthouse } from './lighthouse.js';
import { buildAmbience } from './ambience.js';

const QUALITY_NAMES = ['high', 'medium', 'low'];

const QUALITY_ALIASES = {
  ultra: 'high',
  high: 'high',
  medium: 'medium',
  med: 'medium',
  balanced: 'medium',
  mobile: 'medium',
  low: 'low',
  performance: 'low',
  potato: 'low',
};

function normalizeQuality(quality) {
  if (typeof quality !== 'string') return null;
  const mapped = QUALITY_ALIASES[quality.trim().toLowerCase()];
  return mapped || null;
}

function detectDefaultQuality(renderer) {
  const caps = renderer && renderer.capabilities;
  const maxTextureSize = caps && caps.maxTextureSize ? caps.maxTextureSize : 4096;
  let touch = false;
  if (typeof navigator !== 'undefined') {
    touch =
      (navigator.maxTouchPoints || 0) > 1 ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  }
  let coarse = false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    coarse = window.matchMedia('(pointer: coarse)').matches;
  }
  if (touch || coarse || maxTextureSize < 8192) return 'medium';
  if (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) <= 4) {
    return 'medium';
  }
  return 'high';
}

/**
 * 创建海边夕阳环境并挂到 scene 上。
 * @param {import('three').WebGLRenderer} renderer
 * @param {import('three').Scene} scene
 */
export function createEnvironment(renderer, scene) {
  if (!renderer) throw new Error('createEnvironment: renderer is required');
  if (!scene) throw new Error('createEnvironment: scene is required');

  let quality = detectDefaultQuality(renderer);

  // 移动端贴图各向异性最多 4，桌面 high 可到 8
  const maxAnisotropy =
    renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function'
      ? renderer.capabilities.getMaxAnisotropy()
      : 1;
  const anisotropy = Math.max(1, Math.min(quality === 'high' ? 8 : 4, maxAnisotropy));

  const sunDirection = SUN_DIRECTION.clone();
  const fogColor = new Color(SCENE.fog.color);

  // 阴影：只保证开启，不覆盖主场景选择的 shadowMap.type
  if (renderer.shadowMap && renderer.shadowMap.enabled !== true) {
    renderer.shadowMap.enabled = true;
  }

  const group = new Group();
  group.name = 'SeasideEnvironment';

  // 雾（环境拥有；dispose 时恢复）
  const previousFog = scene.fog;
  const fog = new FogExp2(SCENE.fog.color, SCENE.fog.density);
  scene.fog = fog;

  /* ------------------------------ 灯光 ------------------------------ */

  const sunLight = new DirectionalLight(new Color(PALETTE.sunLight), 3.0);
  sunLight.name = 'EnvironmentSun';
  sunLight.position.copy(sunDirection).multiplyScalar(90);
  sunLight.target.position.set(0, 0.9, 0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.left = -8;
  sunLight.shadow.camera.right = 8;
  sunLight.shadow.camera.top = 8;
  sunLight.shadow.camera.bottom = -8;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 160;
  sunLight.shadow.camera.updateProjectionMatrix();
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  group.add(sunLight);
  group.add(sunLight.target);

  const hemisphereLight = new HemisphereLight(
    new Color(PALETTE.hemisphereSky),
    new Color(PALETTE.hemisphereGround),
    0.9,
  );
  hemisphereLight.name = 'EnvironmentHemisphere';
  group.add(hemisphereLight);

  // 冷补光：从陆侧 / 镜头斜前方打亮角色正面阴影
  const coolFill = new DirectionalLight(new Color(PALETTE.coolFill), 0.6);
  coolFill.name = 'EnvironmentCoolFill';
  coolFill.position.set(36, 22, 28);
  coolFill.target.position.set(0, 1.0, 0);
  group.add(coolFill);
  group.add(coolFill.target);

  // 暖补光：从海侧低处补一点橙色轮廓，让阴影不死黑
  const warmFill = new DirectionalLight(new Color(PALETTE.warmFill), 0.55);
  warmFill.name = 'EnvironmentWarmFill';
  warmFill.position.set(-30, 10, 26);
  warmFill.target.position.set(0, 1.0, 0);
  group.add(warmFill);
  group.add(warmFill.target);

  /* ------------------------------ 场景部件 ------------------------------ */

  const buildOptions = { anisotropy };

  function buildPart(name, factory) {
    try {
      return factory();
    } catch (error) {
      const detail = error && error.message ? error.message : String(error);
      const wrapped = new Error(`[environment] 构建 "${name}" 失败：${detail}`);
      wrapped.cause = error;
      throw wrapped;
    }
  }

  const parts = [
    buildPart('sky', () => buildSky({ ...buildOptions, sunDirection, fogColor })),
    buildPart('sea', () =>
      buildSea({ sunDirection, fogColor, fogDensity: SCENE.fog.density }),
    ),
    buildPart('road', () => buildRoad({ ...buildOptions, renderer })),
    buildPart('coast', () => buildCoast(buildOptions)),
    buildPart('lighthouse', () => buildLighthouse()),
    buildPart('ambience', () => buildAmbience()),
  ];

  for (const part of parts) {
    if (part && part.group) group.add(part.group);
  }

  scene.add(group);

  /* ------------------------------ 更新 ------------------------------ */

  let ambientTime = 0;

  function applyQuality(q) {
    quality = q;
    for (const part of parts) {
      if (part && typeof part.setQuality === 'function') part.setQuality(q);
    }
  }

  applyQuality(quality);

  // 自定义 shader（天空 / 海）不参与 Three 的自动 fog uniform 更新，
  // 这里在雾被主场景改动时同步过去（修改 env.fog.color / env.fog.density 即可）。
  const lastFogColor = fog.color.clone();
  let lastFogDensity = fog.density;
  function syncFog() {
    if (scene.fog !== fog) return;
    if (fog.density === lastFogDensity && fog.color.equals(lastFogColor)) return;
    lastFogColor.copy(fog.color);
    lastFogDensity = fog.density;
    for (const part of parts) {
      if (part && typeof part.setFog === 'function') part.setFog(fog.color, fog.density);
    }
  }

  /**
   * @param {number} dt 秒（主场景帧间隔）
   * @param {number} time 秒（主场景时钟，仅传递）
   * @param {number} distance 已行驶米数（暂停时不变）
   * @param {number} speed m/s
   * @param {boolean} paused 暂停
   */
  function update(dt = 0, time = 0, distance = 0, speed = 0, paused = false) {
    const rawDt = Number.isFinite(dt) ? dt : 0.016;
    const step = Math.min(Math.max(rawDt, 0), 0.1); // 切后台回来时避免环境动画跳变
    ambientTime += step * (paused ? 0.35 : 1);

    const d = Number.isFinite(distance) ? distance : 0;
    const ctx = {
      dt: step,
      time: Number.isFinite(time) ? time : 0,
      distance: d,
      speed: Number.isFinite(speed) ? speed : 0,
      paused: Boolean(paused),
      ambientTime,
      quality,
    };

    syncFog();

    for (const part of parts) {
      if (part && typeof part.update === 'function') part.update(ctx);
    }
  }

  function setQuality(nextQuality) {
    const normalized = normalizeQuality(nextQuality);
    if (!normalized) {
      console.warn(`[environment] 未知画质 "${nextQuality}"，可选：${QUALITY_NAMES.join(' / ')}`);
      return quality;
    }
    applyQuality(normalized);
    return quality;
  }

  /* ------------------------------ 释放 ------------------------------ */

  let disposed = false;

  function dispose() {
    if (disposed) return;
    disposed = true;

    const geometries = new Set();
    const materials = new Set();
    group.traverse((object) => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) {
        const list = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of list) {
          if (material) materials.add(material);
        }
      }
    });

    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) disposeMaterial(material);

    sunLight.dispose?.();
    hemisphereLight.dispose?.();
    coolFill.dispose?.();
    warmFill.dispose?.();

    group.removeFromParent();

    if (scene.fog === fog) scene.fog = previousFog === undefined ? null : previousFog;

    parts.length = 0;
  }

  return {
    group,
    update,
    sunDirection,
    sunLight,
    setQuality,
    dispose,
    // 额外但有用的引用（非必需 API，便于主场景统一调光）
    fog,
    hemisphereLight,
    coolFill,
    warmFill,
    getQuality: () => quality,
  };
}

// 方便主场景直接读取常量 / 默认机位
export { SCENE, PALETTE, SUN_DIRECTION, DEFAULT_VIEW, QUALITY_NAMES };

export default createEnvironment;

/**
 * ambience.js — 低成本氛围元素：
 *   - 飞鸟：1 个 InstancedMesh（6 只海鸟绕圈滑翔，始终在天空/远景中）
 *   - 暖色光尘：1 个 Points + 光晕贴图（相机附近少量漂浮粒子）
 *
 * 都是纯环境动画，只依赖 ambientTime（暂停时降速），与 distance 无关。
 * 光尘在低画质下隐藏。
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  Points,
  PointsMaterial,
} from 'three';
import { PALETTE } from './constants.js';
import { createGlowTexture } from './textures.js';
import { createRng } from './utils.js';

/** 一只海鸟 = 两片后掠翼 + 细身体；正面 +Z 为飞行方向。 */
function createBirdGeometry() {
  const positions = new Float32Array([
    // 左翼
    0, 0, 0.15, -0.95, 0.12, -0.12, -0.2, 0, 0.32,
    // 右翼
    0, 0, 0.15, 0.95, 0.12, -0.12, 0.2, 0, 0.32,
    // 身体
    0, 0, 0.15, -0.2, 0, 0.32, 0.2, 0, 0.32,
  ]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

const BIRD_DATA = [
  { cx: -26, cy: 10.5, cz: -46, radius: 11, speed: 0.16, phase: 0.3, bob: 1.0, scale: 1.6 },
  { cx: -34, cy: 12.5, cz: -54, radius: 14, speed: -0.11, phase: 2.1, bob: 1.3, scale: 1.4 },
  { cx: -42, cy: 15.0, cz: -68, radius: 18, speed: 0.08, phase: 4.0, bob: 1.6, scale: 1.9 },
  { cx: -20, cy: 14.0, cz: -40, radius: 9, speed: -0.19, phase: 1.2, bob: 0.8, scale: 1.25 },
  { cx: -55, cy: 18.0, cz: -86, radius: 22, speed: 0.065, phase: 5.2, bob: 1.9, scale: 2.1 },
  { cx: -30, cy: 9.0, cz: -36, radius: 8, speed: 0.22, phase: 3.4, bob: 0.7, scale: 1.15 },
];

/**
 * @returns {{group: Group, update: Function, setQuality: Function}}
 */
export function buildAmbience() {
  const group = new Group();
  group.name = 'Ambience';

  /* ---------------------------- 飞鸟 ---------------------------- */
  const birdMaterial = new MeshBasicMaterial({
    color: PALETTE.bird,
    side: DoubleSide,
  });
  const birds = new InstancedMesh(createBirdGeometry(), birdMaterial, BIRD_DATA.length);
  birds.name = 'Birds';
  birds.instanceMatrix.setUsage(DynamicDrawUsage);
  birds.frustumCulled = false;
  birds.castShadow = false;
  birds.receiveShadow = false;
  group.add(birds);

  /* ---------------------------- 光尘 ---------------------------- */
  const rng = createRng(60607);
  const dustCount = 44;
  const dustBase = [];
  const dustPhase = [];
  for (let i = 0; i < dustCount; i++) {
    dustBase.push(
      -5 + rng() * 10,
      0.15 + rng() * 3.3,
      -5 + rng() * 11,
    );
    dustPhase.push({
      a: rng() * Math.PI * 2,
      b: rng() * Math.PI * 2,
      c: rng() * Math.PI * 2,
      speed: 0.18 + rng() * 0.3,
      amp: 0.2 + rng() * 0.45,
    });
  }
  const dustGeometry = new BufferGeometry();
  const dustArray = new Float32Array(dustBase);
  const dustAttribute = new BufferAttribute(dustArray, 3);
  dustAttribute.setUsage(DynamicDrawUsage);
  dustGeometry.setAttribute('position', dustAttribute);
  const dustMaterial = new PointsMaterial({
    map: createGlowTexture(64, 1),
    color: PALETTE.dust,
    size: 0.022,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.8,
    blending: AdditiveBlending,
    depthWrite: false,
    alphaTest: 0.01,
    fog: false,
  });
  const dust = new Points(dustGeometry, dustMaterial);
  dust.name = 'FloatingDust';
  dust.frustumCulled = false;
  dust.renderOrder = 5;
  group.add(dust);

  let dustVisible = true;

  const dummy = new Object3D();

  function update({ ambientTime = 0 } = {}) {
    const t = ambientTime;

    // 飞鸟：绕各自的中心缓慢盘旋
    for (let i = 0; i < BIRD_DATA.length; i++) {
      const b = BIRD_DATA[i];
      const a = b.phase + t * b.speed;
      const x = b.cx + Math.cos(a) * b.radius;
      const z = b.cz + Math.sin(a) * b.radius * 0.75;
      const y = b.cy + Math.sin(a * 2.0 + b.phase) * b.bob;
      const dx = -Math.sin(a) * b.speed * b.radius;
      const dz = Math.cos(a) * b.speed * b.radius * 0.75;
      const yaw = Math.atan2(dx, dz);
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, Math.sin(a * 3.0 + b.phase) * 0.22);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      birds.setMatrixAt(i, dummy.matrix);
    }
    birds.instanceMatrix.needsUpdate = true;

    // 光尘：围绕基准位置小幅漂浮
    if (dustVisible) {
      for (let i = 0; i < dustCount; i++) {
        const p = dustPhase[i];
        const s = t * p.speed + p.a;
        dustArray[i * 3] = dustBase[i * 3] + Math.sin(s) * p.amp;
        dustArray[i * 3 + 1] = dustBase[i * 3 + 1] + Math.sin(s * 1.3 + p.b) * p.amp * 0.6;
        dustArray[i * 3 + 2] = dustBase[i * 3 + 2] + Math.cos(s * 0.8 + p.c) * p.amp;
      }
      dustAttribute.needsUpdate = true;
    }
  }

  function setQuality(quality) {
    dustVisible = quality !== 'low';
    dust.visible = dustVisible;
  }

  // 初始化（固定鸟/光尘位置）
  update({ ambientTime: 0 });

  return { group, update, setQuality };
}

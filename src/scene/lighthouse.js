/**
 * lighthouse.js — 远处岬角 + 灯塔 + 旋转光束 + 灯室光晕。
 *
 * 位置：(-95, 4.2, -160)，默认机位下出现在角色右侧、画面偏右上方。
 * 灯塔 = 合并的塔身（白 / 橙红环带 / 观景台 / 塔顶，顶点色）+ 单独的自发光灯室
 *        + 1 个 Additive Sprite 光晕 + 1 个两束相反的锥形光束（旋转）。
 * 全部静态，只有光束旋转和灯晕呼吸，不随 distance 移动。
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import { PALETTE, SCENE } from './constants.js';
import { createGlowTexture } from './textures.js';
import { mergeParts } from './utils.js';

const BEAM_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormalW;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix[0].xyz, modelMatrix[1].xyz, modelMatrix[2].xyz) * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uOrigin;
  uniform float uLength;
  uniform float uOpacity;

  varying vec3 vWorldPos;
  varying vec3 vNormalW;

  void main() {
    float dist = length(vWorldPos - uOrigin);
    float t = clamp(dist / uLength, 0.0, 1.0);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float rim = 1.0 - abs(dot(normalize(vNormalW), V));
    rim *= rim;
    float fade = pow(1.0 - t, 2.2) * smoothstep(0.0, 0.06, t);
    float a = fade * (0.18 + 0.82 * rim) * uOpacity;
    gl_FragColor = vec4(uColor * a * 0.8, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** 岬角：极坐标网格的小山，中心平顶 y = 4.2，外缘沉入水下。 */
function buildHeadlandGeometry() {
  const rings = [
    { r: 0.6, y: 4.2 },
    { r: 5.6, y: 4.0 },
    { r: 12, y: 2.5 },
    { r: 21, y: 0.2 },
    { r: 30, y: -3.3 },
    { r: 39, y: -5.2 },
  ];
  const segments = 16;
  const positions = [];
  const colors = [];
  const indices = [];
  const rockColor = new Color(PALETTE.headlandRock);
  const grassColor = new Color(PALETTE.headlandGrass);
  const tmp = new Color();

  for (let ri = 0; ri < rings.length; ri++) {
    const ring = rings[ri];
    for (let si = 0; si < segments; si++) {
      const a = (si / segments) * Math.PI * 2;
      const n1 = Math.sin(a * 3.0 + ri * 1.7) * 0.5 + Math.sin(a * 7.0 - ri * 2.3) * 0.5;
      const n2 = Math.sin(a * 4.0 + ri * 2.1);
      const radius = ring.r * (1 + n1 * 0.13);
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      let y = ring.y + (ring.y > 3.8 ? 0.08 : 0.8) * n2;
      if (ring.r > 35) y -= 1.2;
      positions.push(x, y, z);

      // 顶部偏草绿，其余偏岩石紫灰
      if (y > 0.9) {
        tmp.copy(rockColor).lerp(grassColor, Math.min(1, (y - 0.9) / 3.0));
      } else {
        tmp.copy(rockColor).multiplyScalar(0.86);
      }
      const shade = 0.9 + n1 * 0.12;
      colors.push(tmp.r * shade, tmp.g * shade, tmp.b * shade);
    }
  }

  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let si = 0; si < segments; si++) {
      const s2 = (si + 1) % segments;
      const a = ri * segments + si;
      const b = ri * segments + s2;
      const c = (ri + 1) * segments + si;
      const d = (ri + 1) * segments + s2;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildLighthouseTowerGeometry(towerHeight) {
  const parts = [];
  const white = PALETTE.lighthouseWhite;
  const red = PALETTE.lighthouseRed;
  const dark = PALETTE.lighthouseDark;

  // 基座
  parts.push({
    geometry: new CylinderGeometry(2.95, 3.2, 0.9, 14),
    position: [0, 0.45, 0],
    color: '#8f8378',
  });

  // 塔身：白 / 橙红分段，半径逐渐收窄，总高 = towerHeight
  const sections = [
    { h: 3.1, rb: 2.45, rt: 2.25, color: white },
    { h: 2.5, rb: 2.25, rt: 2.08, color: red },
    { h: 3.1, rb: 2.08, rt: 1.9, color: white },
    { h: 2.5, rb: 1.9, rt: 1.74, color: red },
    { h: 3.6, rb: 1.74, rt: 1.5, color: white },
  ];
  let y = 0.9;
  for (const section of sections) {
    parts.push({
      geometry: new CylinderGeometry(section.rt, section.rb, section.h, 14),
      position: [0, y + section.h / 2, 0],
      color: section.color,
    });
    y += section.h;
  }

  // 观景台 + 栏杆
  parts.push({
    geometry: new CylinderGeometry(1.98, 1.98, 0.26, 16),
    position: [0, towerHeight + 0.13, 0],
    color: dark,
  });
  parts.push({
    geometry: new TorusGeometry(1.86, 0.05, 4, 24),
    position: [0, towerHeight + 0.72, 0],
    rotation: [Math.PI / 2, 0, 0],
    color: dark,
  });
  // 灯室底环
  parts.push({
    geometry: new CylinderGeometry(1.34, 1.4, 0.22, 14),
    position: [0, towerHeight + 0.37, 0],
    color: dark,
  });
  // 灯室屋顶
  parts.push({
    geometry: new ConeGeometry(1.7, 1.6, 14),
    position: [0, towerHeight + 3.0, 0],
    color: dark,
  });
  // 塔尖
  parts.push({
    geometry: new CylinderGeometry(0.045, 0.06, 1.2, 5),
    position: [0, towerHeight + 4.3, 0],
    color: dark,
  });

  return mergeParts(parts);
}

function buildBeamGeometry(length) {
  // 实机首版：6.8m 远端半径 + 高不透明度 = 一大块白楔形。
  // 现在收成 2.2m 半径的细光束，配合更低的 opacity。
  const forward = new CylinderGeometry(2.2, 0.12, length, 12, 1, true);
  forward.translate(0, length / 2, 0);
  forward.rotateZ(-Math.PI / 2); // +Y -> +X
  const backward = forward.clone();
  backward.rotateY(Math.PI);
  return mergeParts([{ geometry: forward }, { geometry: backward }]);
}

/**
 * @returns {{group: Group, update: Function, setQuality: Function}}
 */
export function buildLighthouse() {
  const group = new Group();
  group.name = 'LighthouseHeadland';

  const { x, y, z, towerHeight, beamLength } = SCENE.lighthouse;

  // 岬角
  const headlandMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 1.0,
    metalness: 0.0,
    flatShading: true,
    side: DoubleSide,
  });
  const headland = new Mesh(buildHeadlandGeometry(), headlandMaterial);
  headland.position.set(x, 0, z);
  headland.name = 'Headland';
  headland.receiveShadow = true;
  headland.castShadow = false;
  group.add(headland);

  // 塔身（合并几何 + 顶点色）
  const towerMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.0,
  });
  const towerLocalY = towerHeight + 1.34; // 灯室中心（相对塔基）
  const tower = new Mesh(buildLighthouseTowerGeometry(towerHeight), towerMaterial);
  tower.position.set(x, y, z);
  tower.name = 'LighthouseTower';
  tower.receiveShadow = false;
  tower.castShadow = false;
  group.add(tower);

  // 灯室玻璃 + 朝默认机位的暖色小窗（自发光材质；合并为一个网格）
  const lampGlowParts = [
    {
      geometry: new CylinderGeometry(1.08, 1.16, 1.72, 14),
      position: [0, towerLocalY, 0],
    },
  ];
  const viewDir = new Vector3(2.6 - x, 0, 3.6 - z);
  if (viewDir.lengthSq() > 0.0001) {
    viewDir.normalize();
    const windowSpecs = [
      { radius: 1.98, ly: 8.9 },
      { radius: 1.86, ly: 11.5 },
      { radius: 1.7, ly: 13.9 },
    ];
    for (const w of windowSpecs) {
      lampGlowParts.push({
        geometry: new BoxGeometry(0.46, 0.72, 0.14),
        position: [viewDir.x * w.radius, w.ly, viewDir.z * w.radius],
        rotation: [0, Math.atan2(viewDir.x, viewDir.z), 0],
      });
    }
  }
  const lampGlowGeometry = mergeParts(lampGlowParts);
  const lampGlow = new Mesh(
    lampGlowGeometry,
    new MeshBasicMaterial({ color: PALETTE.lighthouseLamp }),
  );
  lampGlow.position.set(x, y, z);
  lampGlow.name = 'LighthouseLampRoom';
  group.add(lampGlow);

  // 灯室位置（世界坐标）
  const lampWorld = new Vector3(x, y + towerLocalY, z);

  // 灯晕 Sprite
  const glowTexture = createGlowTexture(128, 1);
  const glowMaterial = new SpriteMaterial({
    map: glowTexture,
    color: '#ffd48a',
    transparent: true,
    opacity: 0.68,
    blending: AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const glowSprite = new Sprite(glowMaterial);
  // 往默认机位方向挪 3m，避免光晕被灯室玻璃/塔顶的深度遮住中心
  glowSprite.position.copy(lampWorld).addScaledVector(viewDir, 3.0);
  glowSprite.scale.set(7, 7, 1);
  glowSprite.name = 'LighthouseGlow';
  glowSprite.renderOrder = 4;
  group.add(glowSprite);

  // 旋转光束
  const beamMaterial = new ShaderMaterial({
    uniforms: {
      uColor: { value: new Color(PALETTE.lighthouseBeam) },
      uOrigin: { value: lampWorld.clone() },
      uLength: { value: beamLength },
      uOpacity: { value: 0.16 },
    },
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: DoubleSide,
    fog: false,
  });
  const beams = new Mesh(buildBeamGeometry(beamLength), beamMaterial);
  beams.position.copy(lampWorld);
  beams.name = 'LighthouseBeams';
  beams.frustumCulled = false;
  beams.renderOrder = 3;
  group.add(beams);

  const beamOpacityByQuality = { high: 0.17, medium: 0.14, low: 0.09 };
  const glowOpacityByQuality = { high: 0.68, medium: 0.64, low: 0.55 };
  let currentQuality = 'high';

  function update({ ambientTime = 0 } = {}) {
    // 两束反向，约 19.6 秒转一圈（每 ~9.8 秒扫过镜头一次）
    beams.rotation.y = ambientTime * 0.32;
    glowMaterial.opacity =
      (glowOpacityByQuality[currentQuality] ?? 0.68) +
      Math.sin(ambientTime * 1.7) * 0.04;
  }

  function setQuality(quality) {
    currentQuality = quality;
    beamMaterial.uniforms.uOpacity.value = beamOpacityByQuality[quality] ?? 0.16;
    glowMaterial.opacity = glowOpacityByQuality[quality] ?? 0.68;
  }

  return { group, update, setQuality };
}

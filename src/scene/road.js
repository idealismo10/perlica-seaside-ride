/**
 * road.js — 沿海公路：沥青 / 路肩 / 车道线（随 distance 滚动）、
 * 海侧护栏与路桩、海侧路灯（合并几何 + InstancedMesh + 光晕 Points）。
 *
 * 所有随路滚动的物体只依赖 distance，暂停（distance 不变）时自动静止。
 * 道路在 x ∈ [-4.5, 4.5]（含两侧 1m 路肩），沥青在 x ∈ [-3.5, 3.5]，中线 x=0。
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
} from 'three';
import { PALETTE, SCENE } from './constants.js';
import { createAsphaltTexture, createDelineatorTexture, createGlowTexture } from './textures.js';
import { mergeParts, mod, wrapAround } from './utils.js';

const RAIL_CENTER_Z = 15;
const RAIL_LENGTH = 292;

function buildRoadGeometry() {
  const { roadXMin: x0, roadXMax: x1, roadZMin: z0, roadZMax: z1, roadTileLength } = SCENE;
  const geometry = new BufferGeometry();
  const positions = new Float32Array([
    x0, 0, z0,
    x1, 0, z0,
    x1, 0, z1,
    x0, 0, z1,
  ]);
  const uvs = new Float32Array([
    0, z0 / roadTileLength,
    1, z0 / roadTileLength,
    1, z1 / roadTileLength,
    0, z1 / roadTileLength,
  ]);
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  // 逆时针（从 +Y 看）保证法线朝上
  geometry.setIndex([0, 3, 1, 1, 3, 2]);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * @param {{anisotropy?:number}} options
 * @returns {{group: Group, update: Function}}
 */
export function buildRoad({ anisotropy = 4 } = {}) {
  const group = new Group();
  group.name = 'Road';

  /* ---------------------------- 路面 ---------------------------- */
  const asphaltTexture = createAsphaltTexture(anisotropy);
  const roadMaterial = new MeshStandardMaterial({
    map: asphaltTexture,
    roughness: 0.96,
    metalness: 0.0,
  });
  const roadMesh = new Mesh(buildRoadGeometry(), roadMaterial);
  roadMesh.name = 'Asphalt';
  roadMesh.receiveShadow = true;
  roadMesh.castShadow = false;
  group.add(roadMesh);

  /* ---------------------------- 护栏 ---------------------------- */
  const railMaterial = new MeshStandardMaterial({
    color: PALETTE.rail,
    roughness: 0.5,
    metalness: 0.25,
  });
  const railGeometry = mergeParts([
    { geometry: new BoxGeometry(0.07, 0.12, RAIL_LENGTH), position: [0, 0.7, 0] },
    { geometry: new BoxGeometry(0.07, 0.12, RAIL_LENGTH), position: [0, 0.53, 0] },
    { geometry: new BoxGeometry(0.045, 0.07, RAIL_LENGTH), position: [0, 0.615, 0] },
  ]);
  const railMesh = new Mesh(railGeometry, railMaterial);
  railMesh.name = 'Guardrail';
  railMesh.position.set(SCENE.guardrailX, 0, RAIL_CENTER_Z);
  railMesh.receiveShadow = true;
  railMesh.castShadow = false;
  group.add(railMesh);

  const matrix = new Matrix4();

  // 护栏立柱（每 3m 一根，共 90 根，正好覆盖 270m 循环窗口）
  const postWindow = SCENE.guardrailWindow;
  const postGeometry = new BoxGeometry(0.12, 0.88, 0.12);
  const posts = new InstancedMesh(postGeometry, railMaterial, postWindow.count);
  posts.name = 'GuardrailPosts';
  posts.instanceMatrix.setUsage(DynamicDrawUsage);
  posts.receiveShadow = true;
  posts.castShadow = false;
  posts.frustumCulled = false;
  const postBaseZ = new Float32Array(postWindow.count);
  for (let i = 0; i < postWindow.count; i++) {
    postBaseZ[i] = postWindow.min + i * postWindow.spacing;
  }
  group.add(posts);

  // 海侧路桩（白色桩体 + 反光片）
  const delineatorWindow = SCENE.delineatorWindow;
  const delineatorTexture = createDelineatorTexture(2);
  const delineatorMaterial = new MeshStandardMaterial({
    map: delineatorTexture,
    roughness: 0.72,
    metalness: 0.0,
  });
  const delineatorGeometry = new BoxGeometry(0.14, 0.95, 0.07);
  const delineators = new InstancedMesh(
    delineatorGeometry,
    delineatorMaterial,
    delineatorWindow.count,
  );
  delineators.name = 'Delineators';
  delineators.instanceMatrix.setUsage(DynamicDrawUsage);
  delineators.receiveShadow = true;
  delineators.castShadow = false;
  delineators.frustumCulled = false;
  const delineatorBaseZ = new Float32Array(delineatorWindow.count);
  for (let i = 0; i < delineatorWindow.count; i++) {
    delineatorBaseZ[i] = delineatorWindow.min + i * delineatorWindow.spacing;
  }
  group.add(delineators);

  /* ---------------------------- 路灯 ---------------------------- */
  const lampWindow = SCENE.lampWindow;
  const lampMetalMaterial = new MeshStandardMaterial({
    color: PALETTE.lampMetal,
    roughness: 0.55,
    metalness: 0.35,
  });
  // 灯杆 + 灯臂 + 灯头合并为一个几何体；灯臂伸向 +X（路面方向）
  const lampGeometry = mergeParts([
    { geometry: new CylinderGeometry(0.055, 0.09, 7.2, 6), position: [0, 3.6, 0] },
    { geometry: new CylinderGeometry(0.17, 0.23, 0.32, 8), position: [0, 0.16, 0] },
    { geometry: new BoxGeometry(2.5, 0.08, 0.08), position: [1.2, 7.16, 0] },
    { geometry: new BoxGeometry(0.66, 0.14, 0.3), position: [2.35, 6.98, 0] },
  ]);
  const lamps = new InstancedMesh(lampGeometry, lampMetalMaterial, lampWindow.count);
  lamps.name = 'StreetLamps';
  lamps.instanceMatrix.setUsage(DynamicDrawUsage);
  lamps.receiveShadow = true;
  lamps.castShadow = false;
  lamps.frustumCulled = false;
  group.add(lamps);

  const bulbGeometry = new BoxGeometry(0.52, 0.05, 0.22);
  bulbGeometry.translate(2.35, 6.895, 0);
  const bulbMaterial = new MeshBasicMaterial({ color: PALETTE.lampBulb });
  const bulbs = new InstancedMesh(bulbGeometry, bulbMaterial, lampWindow.count);
  bulbs.name = 'StreetLampBulbs';
  bulbs.instanceMatrix.setUsage(DynamicDrawUsage);
  bulbs.frustumCulled = false;
  group.add(bulbs);

  const lampBaseZ = new Float32Array(lampWindow.count);
  for (let i = 0; i < lampWindow.count; i++) {
    lampBaseZ[i] = lampWindow.min + i * lampWindow.spacing;
  }

  // 路灯光晕（1 个 Points，Additive 光晕贴图；位置随灯杆循环）
  const haloGeometry = new BufferGeometry();
  const haloArray = new Float32Array(lampWindow.count * 3);
  const haloAttribute = new Float32BufferAttribute(haloArray, 3);
  haloAttribute.setUsage(DynamicDrawUsage);
  haloGeometry.setAttribute('position', haloAttribute);
  const haloTexture = createGlowTexture(128, 1);
  const haloMaterial = new PointsMaterial({
    map: haloTexture,
    color: PALETTE.lampGlow,
    size: 0.95,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.78,
    blending: AdditiveBlending,
    depthWrite: false,
    alphaTest: 0.01,
    fog: false,
  });
  const halos = new Points(haloGeometry, haloMaterial);
  halos.name = 'StreetLampHalos';
  halos.frustumCulled = false;
  halos.renderOrder = 2;
  group.add(halos);

  let lastDistance = Number.NaN;

  function applyScroll(distance) {
    // 护栏立柱
    for (let i = 0; i < posts.count; i++) {
      const z = wrapAround(postBaseZ[i], distance, postWindow.min, postWindow.max);
      matrix.makeTranslation(SCENE.guardrailX, 0.44, z);
      posts.setMatrixAt(i, matrix);
    }
    posts.instanceMatrix.needsUpdate = true;

    // 路桩
    for (let i = 0; i < delineators.count; i++) {
      const z = wrapAround(delineatorBaseZ[i], distance, delineatorWindow.min, delineatorWindow.max);
      matrix.makeTranslation(SCENE.delineatorX, 0.475, z);
      delineators.setMatrixAt(i, matrix);
    }
    delineators.instanceMatrix.needsUpdate = true;

    // 灯杆、灯泡、光晕
    for (let i = 0; i < lamps.count; i++) {
      const z = wrapAround(lampBaseZ[i], distance, lampWindow.min, lampWindow.max);
      matrix.makeTranslation(SCENE.lampX, 0, z);
      lamps.setMatrixAt(i, matrix);
      bulbs.setMatrixAt(i, matrix);
      haloArray[i * 3] = SCENE.lampX + 2.35;
      haloArray[i * 3 + 1] = 6.9;
      haloArray[i * 3 + 2] = z;
    }
    lamps.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    haloAttribute.needsUpdate = true;
  }

  function update({ distance = 0 } = {}) {
    const d = Number.isFinite(distance) ? distance : 0;

    // 路面贴图、护栏梁：按自身周期取模，避免长时间行驶后浮点精度变差
    asphaltTexture.offset.y = mod(d, SCENE.roadTileLength) / SCENE.roadTileLength;
    railMesh.position.z = RAIL_CENTER_Z - mod(d, 3);

    // 实例变换只在行驶距离变化时更新（暂停 / 静止时零开销）
    if (d !== lastDistance) {
      lastDistance = d;
      applyScroll(d);
    }
  }

  // 初始化实例位置
  applyScroll(0);

  return { group, update };
}

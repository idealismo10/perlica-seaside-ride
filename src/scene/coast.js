/**
 * coast.js — 海岸 / 陆地地形与植被：
 *   - 海侧悬崖（剖面网格 + 岩石贴图，贴图随 distance 沿 z 滚动）
 *   - 礁石（InstancedMesh，沿路循环）
 *   - 陆侧草坡（高度函数 + 草贴图）
 *   - 灌木 / 针叶树（InstancedMesh）
 *   - 陆侧远山（两层剪影）
 *   - 隔着海湾的工业远岸剪影（烟囱、冷却塔、储罐、龙门吊）
 *
 * 所有环境网格 castShadow = false、receiveShadow = true（阴影只留给角色/自行车）。
 */

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
} from 'three';
import { Color } from 'three';
import { PALETTE, SCENE } from './constants.js';
import { createGrassTexture, createRockTexture } from './textures.js';
import { createRng, mergeParts, mod, wrapAround } from './utils.js';

/* ------------------------------------------------------------------ */
/* 地形高度函数（几何与植被共用）                                      */
/* ------------------------------------------------------------------ */

function smooth01(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** 陆侧草坡高度（x >= 4.55 处从路面边缘缓缓抬高）。 */
export function landHeight(x, z) {
  const t = smooth01((x - SCENE.landXMin) / (SCENE.landXMax - SCENE.landXMin));
  const rolling =
    Math.sin(z * 0.07 + x * 0.13) * 0.5 +
    Math.sin(z * 0.17 - x * 0.09 + 1.7) * 0.28 +
    Math.sin(z * 0.33 + x * 0.21 + 0.4) * 0.12;
  return -0.04 + t * 7.4 + rolling * (0.05 + t * 1.25);
}

/* ------------------------------------------------------------------ */
/* 悬崖网格                                                            */
/* ------------------------------------------------------------------ */

function buildCliffGeometry() {
  const z0 = SCENE.coastZMin;
  const z1 = SCENE.coastZMax;
  const nz = 140;
  const rows = [
    { x: -4.44, y: -0.05, amp: 0.0 },
    { x: -4.72, y: -1.05, amp: 0.3 },
    { x: -5.18, y: -2.3, amp: 0.55 },
    { x: -5.95, y: -3.22, amp: 0.8 },
    { x: -7.0, y: -3.78, amp: 0.95 },
    { x: -8.45, y: -3.98, amp: 1.05 },
    { x: -9.8, y: -4.55, amp: 1.2 },
    { x: -11.3, y: -4.9, amp: 1.3 },
  ];
  const nr = rows.length;
  const count = (nz + 1) * nr;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);

  for (let iz = 0; iz <= nz; iz++) {
    const z = z0 + ((z1 - z0) * iz) / nz;
    for (let ir = 0; ir < nr; ir++) {
      const row = rows[ir];
      const nA =
        Math.sin(z * 0.37 + ir * 1.7) * 0.5 + Math.sin(z * 0.13 - ir * 2.3 + 0.7) * 0.5;
      const nB = Math.sin(z * 0.91 + ir * 4.1 + 1.3);
      const x = row.x + nA * 0.34 * row.amp + nB * 0.08 * row.amp;
      let y = row.y + nA * 0.36 * row.amp + nB * 0.1 * row.amp;
      if (ir === 0) y = Math.min(y, -0.02);
      if (ir === 1) y = Math.min(y, -0.25);

      const vi = iz * nr + ir;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;

      const shade = 0.78 + nA * 0.15 + nB * 0.07 - ir * 0.014;
      colors[vi * 3] = shade;
      colors[vi * 3 + 1] = shade * 0.94;
      colors[vi * 3 + 2] = shade * 0.98;

      uvs[vi * 2] = ir / (nr - 1);
      uvs[vi * 2 + 1] = z / 6.5;
    }
  }

  const indices = [];
  for (let iz = 0; iz < nz; iz++) {
    for (let ir = 0; ir < nr - 1; ir++) {
      const a = iz * nr + ir;
      const b = a + 1;
      const c = a + nr;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/* ------------------------------------------------------------------ */
/* 陆侧草坡网格                                                        */
/* ------------------------------------------------------------------ */

function buildTerrainGeometry() {
  const x0 = SCENE.landXMin;
  const x1 = SCENE.landXMax;
  const z0 = SCENE.coastZMin;
  const z1 = SCENE.coastZMax;
  const nx = 24;
  const nz = 120;
  const cols = nx + 1;
  const rows = nz + 1;
  const count = cols * rows;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const rng = createRng(31337);

  for (let iz = 0; iz < rows; iz++) {
    const z = z0 + ((z1 - z0) * iz) / nz;
    for (let ix = 0; ix < cols; ix++) {
      const x = x0 + ((x1 - x0) * ix) / nx;
      const vi = iz * cols + ix;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = landHeight(x, z);
      positions[vi * 3 + 2] = z;

      const patch = 0.86 + 0.12 * Math.sin(z * 0.21 + x * 0.37) + (rng() - 0.5) * 0.08;
      colors[vi * 3] = patch;
      colors[vi * 3 + 1] = patch;
      colors[vi * 3 + 2] = patch * 0.92;

      uvs[vi * 2] = x / 10;
      uvs[vi * 2 + 1] = z / 10;
    }
  }

  const indices = [];
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // 与悬崖相反，保证法线朝上
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/* ------------------------------------------------------------------ */
/* 陆侧远山剪影                                                        */
/* ------------------------------------------------------------------ */

function buildRidgeGeometry({ x, z0, z1, minHeight, maxHeight, seed }) {
  const rng = createRng(seed);
  const segments = 30;
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const z = z0 + ((z1 - z0) * i) / segments;
    const h =
      minHeight +
      (maxHeight - minHeight) *
        (0.5 + 0.28 * Math.sin(i * 0.62 + seed * 0.37) + 0.22 * (rng() - 0.5));
    positions.push(x, h, z);
    positions.push(x, -30, z);
  }
  for (let i = 0; i < segments; i++) {
    const topA = i * 2;
    const botA = topA + 1;
    const topB = topA + 2;
    const botB = topA + 3;
    indices.push(topA, botA, topB, botA, botB, topB);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/* ------------------------------------------------------------------ */
/* 工业远岸剪影                                                        */
/* ------------------------------------------------------------------ */

function buildIndustrialGeometry() {
  const parts = [
    // 远岸陆地基座（顶部 y=6，作为所有建筑的地面）
    { geometry: new BoxGeometry(330, 6, 46), position: [0, 3, 0] },
    { geometry: new BoxGeometry(84, 5, 34), position: [-104, 8.5, 2] },
    { geometry: new BoxGeometry(120, 4, 30), position: [92, 8, -2] },
    // 厂房
    { geometry: new BoxGeometry(34, 10, 16), position: [-50, 11, 0] },
    { geometry: new BoxGeometry(26, 7, 14), position: [-12, 9.5, 2] },
    { geometry: new BoxGeometry(40, 9, 18), position: [55, 10.5, 0] },
    { geometry: new BoxGeometry(18, 14, 14), position: [110, 13, 2] },
    // 烟囱
    { geometry: new CylinderGeometry(1.3, 1.9, 36, 8), position: [-120, 24, 0] },
    { geometry: new CylinderGeometry(1.1, 1.6, 30, 8), position: [-104, 21, 6] },
    { geometry: new CylinderGeometry(1.4, 2.0, 40, 8), position: [-87, 26, -2] },
    // 冷却塔
    { geometry: new CylinderGeometry(7.2, 10, 16, 12), position: [-66, 14, 2] },
    { geometry: new CylinderGeometry(6.2, 8.5, 13, 12), position: [-35, 12.5, 4] },
    // 储罐
    { geometry: new CylinderGeometry(6, 6, 9, 12), position: [15, 10.5, 4] },
    { geometry: new CylinderGeometry(5, 5, 8, 12), position: [30, 10, 2] },
    { geometry: new CylinderGeometry(5.5, 5.5, 9, 12), position: [42, 10.5, 6] },
    // 龙门吊
    { geometry: new BoxGeometry(2, 28, 2), position: [78, 20, 0] },
    { geometry: new BoxGeometry(36, 1.2, 1.2), position: [92, 35, 0] },
    { geometry: new BoxGeometry(2, 20, 2), position: [106, 26, 0] },
    { geometry: new BoxGeometry(1, 8, 1), position: [88, 31, 0] },
  ];
  return mergeParts(parts);
}

/* ------------------------------------------------------------------ */
/* 主构建函数                                                          */
/* ------------------------------------------------------------------ */

/**
 * @param {{anisotropy?:number}} options
 * @returns {{group: Group, update: Function}}
 */
export function buildCoast({ anisotropy = 4 } = {}) {
  const group = new Group();
  group.name = 'Coast';

  const rockTexture = createRockTexture(anisotropy);
  const grassTexture = createGrassTexture(anisotropy);

  /* ---------------- 悬崖 ---------------- */
  const cliffMaterial = new MeshStandardMaterial({
    map: rockTexture,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.0,
    side: DoubleSide,
  });
  const cliff = new Mesh(buildCliffGeometry(), cliffMaterial);
  cliff.name = 'SeaCliff';
  cliff.receiveShadow = true;
  cliff.castShadow = false;
  group.add(cliff);

  /* ---------------- 草坡 ---------------- */
  const terrainMaterial = new MeshStandardMaterial({
    map: grassTexture,
    vertexColors: true,
    roughness: 1.0,
    metalness: 0.0,
  });
  const terrain = new Mesh(buildTerrainGeometry(), terrainMaterial);
  terrain.name = 'GrassSlope';
  terrain.receiveShadow = true;
  terrain.castShadow = false;
  group.add(terrain);

  /* ---------------- 礁石（海侧循环） ---------------- */
  const rngRocks = createRng(8081);
  const rockWindow = SCENE.rockWindow;
  const rockCount = 34;
  const rockData = [];
  for (let i = 0; i < rockCount; i++) {
    const sy = 0.55 + rngRocks() * 1.15;
    rockData.push({
      x: -12.6 + rngRocks() * 4.0,
      z: rockWindow.min + rngRocks() * rockWindow.span,
      y: SCENE.seaLevel + sy * 0.32,
      rx: (rngRocks() - 0.5) * 0.5,
      ry: rngRocks() * Math.PI * 2,
      rz: (rngRocks() - 0.5) * 0.5,
      sx: 0.55 + rngRocks() * 1.25,
      sy,
      sz: 0.55 + rngRocks() * 1.25,
    });
  }
  const rockMaterial = new MeshStandardMaterial({
    color: PALETTE.shoreRock,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });
  const rocks = new InstancedMesh(
    new IcosahedronGeometry(1, 0),
    rockMaterial,
    rockCount,
  );
  rocks.name = 'ShoreRocks';
  rocks.instanceMatrix.setUsage(DynamicDrawUsage);
  rocks.receiveShadow = true;
  rocks.castShadow = false;
  rocks.frustumCulled = false;
  group.add(rocks);

  /* ---------------- 灌木（陆侧循环） ---------------- */
  const rngBush = createRng(9091);
  const bushWindow = SCENE.bushWindow;
  const bushCount = 26;
  const bushData = [];
  for (let i = 0; i < bushCount; i++) {
    const sy = 0.45 + rngBush() * 0.55;
    bushData.push({
      x: 5.6 + rngBush() * 21,
      z: bushWindow.min + rngBush() * bushWindow.span,
      ry: rngBush() * Math.PI * 2,
      sx: 0.65 + rngBush() * 0.75,
      sy,
      sz: 0.65 + rngBush() * 0.75,
    });
  }
  const bushMaterial = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.0,
    flatShading: true,
  });
  const bushes = new InstancedMesh(new IcosahedronGeometry(1, 1), bushMaterial, bushCount);
  bushes.name = 'Bushes';
  bushes.instanceMatrix.setUsage(DynamicDrawUsage);
  bushes.receiveShadow = true;
  bushes.castShadow = false;
  bushes.frustumCulled = false;
  const bushColors = ['#4c5f35', '#5c6d3c', '#6b6b40', '#55663a', '#465a36'];
  for (let i = 0; i < bushCount; i++) {
    bushes.setColorAt(i, new Color(bushColors[i % bushColors.length]));
  }
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  group.add(bushes);

  /* ---------------- 针叶树（陆侧循环） ---------------- */
  const rngTree = createRng(12345);
  const treeWindow = SCENE.treeWindow;
  const treeCount = 14;
  const treeData = [];
  for (let i = 0; i < treeCount; i++) {
    treeData.push({
      x: 9 + rngTree() * 24,
      z: treeWindow.min + rngTree() * treeWindow.span,
      ry: rngTree() * Math.PI * 2,
      s: 0.8 + rngTree() * 0.75,
    });
  }
  const treeGeometry = mergeParts([
    { geometry: new CylinderGeometry(0.11, 0.17, 1.8, 6), position: [0, 0.9, 0], color: PALETTE.trunk },
    { geometry: new ConeGeometry(1.35, 3.4, 7), position: [0, 2.6, 0], color: PALETTE.tree },
    { geometry: new ConeGeometry(1.05, 2.8, 7), position: [0, 4.2, 0], color: '#46563a' },
  ]);
  const treeMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 1.0,
    metalness: 0.0,
    flatShading: true,
  });
  const trees = new InstancedMesh(treeGeometry, treeMaterial, treeCount);
  trees.name = 'CoastTrees';
  trees.instanceMatrix.setUsage(DynamicDrawUsage);
  trees.receiveShadow = true;
  trees.castShadow = false;
  trees.frustumCulled = false;
  group.add(trees);

  /* ---------------- 远山 ---------------- */
  const ridgeNear = new Mesh(
    buildRidgeGeometry({
      x: 210,
      z0: -470,
      z1: 280,
      minHeight: 34,
      maxHeight: 92,
      seed: 7,
    }),
    new MeshBasicMaterial({
      color: PALETTE.farMountainNear,
      side: DoubleSide,
      fog: true,
    }),
  );
  ridgeNear.name = 'FarRidgeNear';
  ridgeNear.frustumCulled = false;
  group.add(ridgeNear);

  const ridgeFar = new Mesh(
    buildRidgeGeometry({
      x: 320,
      z0: -520,
      z1: 320,
      minHeight: 55,
      maxHeight: 140,
      seed: 21,
    }),
    new MeshBasicMaterial({
      color: PALETTE.farMountainFar,
      side: DoubleSide,
      fog: true,
    }),
  );
  ridgeFar.name = 'FarRidgeFar';
  ridgeFar.frustumCulled = false;
  group.add(ridgeFar);

  /* ---------------- 工业远岸 ---------------- */
  const industrial = new Mesh(
    buildIndustrialGeometry(),
    new MeshBasicMaterial({ color: PALETTE.industrial, fog: true }),
  );
  industrial.name = 'IndustrialSkyline';
  industrial.position.set(SCENE.industrial.x, SCENE.industrial.y, SCENE.industrial.z);
  group.add(industrial);

  /* ---------------- 实例更新 ---------------- */
  const dummy = new Object3D();
  let lastDistance = Number.NaN;

  function updateInstances(distance) {
    for (let i = 0; i < rocks.count; i++) {
      const r = rockData[i];
      const z = wrapAround(r.z, distance, rockWindow.min, rockWindow.max);
      dummy.position.set(r.x, r.y, z);
      dummy.rotation.set(r.rx, r.ry, r.rz);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < bushes.count; i++) {
      const b = bushData[i];
      const z = wrapAround(b.z, distance, bushWindow.min, bushWindow.max);
      dummy.position.set(b.x, landHeight(b.x, z) + b.sy * 0.55, z);
      dummy.rotation.set(0, b.ry, 0);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      bushes.setMatrixAt(i, dummy.matrix);
    }
    bushes.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < trees.count; i++) {
      const t = treeData[i];
      const z = wrapAround(t.z, distance, treeWindow.min, treeWindow.max);
      dummy.position.set(t.x, landHeight(t.x, z) - 0.05, z);
      dummy.rotation.set(0, t.ry, 0);
      dummy.scale.set(t.s, t.s, t.s);
      dummy.updateMatrix();
      trees.setMatrixAt(i, dummy.matrix);
    }
    trees.instanceMatrix.needsUpdate = true;
  }

  function update({ distance = 0 } = {}) {
    const d = Number.isFinite(distance) ? distance : 0;
    rockTexture.offset.y = mod(d, 6.5) / 6.5;
    grassTexture.offset.y = mod(d, 10) / 10;
    if (d !== lastDistance) {
      lastDistance = d;
      updateInstances(d);
    }
  }

  // 初始化实例
  update({ distance: 0 });

  return { group, update };
}

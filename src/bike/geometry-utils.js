/**
 * 程序化自行车内部几何工具。
 * 目标是尽量把静态零件按材质合并成少量 BufferGeometry，降低 draw call。
 * 注意：mergeGeometries 要求所有几何要么都有索引、要么都无索引；
 * 这里统一转成无索引，并只保留 position / normal / uv。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const Y_AXIS = new THREE.Vector3(0, 1, 0);

/** 接受 Vector3 或 {x,y,z}，返回 Vector3（不复制已有的 Vector3）。 */
export function toV3(p) {
  if (p && p.isVector3) return p;
  return new THREE.Vector3(p.x, p.y, p.z);
}

function normalizeGeometry(geometry) {
  let g = geometry;
  if (g.index) g = g.toNonIndexed();
  if (!g.attributes.normal) g.computeVertexNormals();
  const count = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }
  g.clearGroups();
  return g;
}

/** 合并一组 BufferGeometry；失败直接抛错，避免悄悄少部件。 */
export function mergeAll(list, label = 'geometry') {
  if (!list || list.length === 0) return null;
  const prepared = list.map(normalizeGeometry);
  const merged = mergeGeometries(prepared, false);
  if (!merged) throw new Error(`[bike] mergeAll failed: ${label}`);
  merged.name = label;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** 沿 A→B 的一段圆柱（可锥形，可开口），几何直接落在世界/父级坐标里。 */
export function addCylinder(
  list,
  a,
  b,
  radiusA,
  radiusB = radiusA,
  radialSegments = 10,
  openEnded = false,
) {
  const A = toV3(a);
  const B = toV3(b);
  const dir = B.clone().sub(A);
  const length = dir.length();
  if (length < 1e-7) return null;
  const g = new THREE.CylinderGeometry(radiusB, radiusA, length, radialSegments, 1, openEnded);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y_AXIS, dir.normalize()));
  g.translate((A.x + B.x) * 0.5, (A.y + B.y) * 0.5, (A.z + B.z) * 0.5);
  list.push(g);
  return g;
}

/** 沿 X 轴的圆柱，center 可为 Vector3 或 {x,y,z}。 */
export function addCylinderX(list, center, radius, length, radialSegments = 16, openEnded = false) {
  const C = toV3(center);
  return addCylinder(
    list,
    new THREE.Vector3(C.x - length * 0.5, C.y, C.z),
    new THREE.Vector3(C.x + length * 0.5, C.y, C.z),
    radius,
    radius,
    radialSegments,
    openEnded,
  );
}

/** 沿 Z 轴的圆柱。 */
export function addCylinderZ(list, center, radius, length, radialSegments = 16, openEnded = false) {
  const C = toV3(center);
  return addCylinder(
    list,
    new THREE.Vector3(C.x, C.y, C.z - length * 0.5),
    new THREE.Vector3(C.x, C.y, C.z + length * 0.5),
    radius,
    radius,
    radialSegments,
    openEnded,
  );
}

/** 沿任意方向（过 center）的圆柱。 */
export function addCylinderAlong(
  list,
  center,
  direction,
  radius,
  length,
  radialSegments = 16,
  openEnded = false,
) {
  const C = toV3(center);
  const d = toV3(direction).clone().normalize();
  return addCylinder(
    list,
    C.clone().addScaledVector(d, -length * 0.5),
    C.clone().addScaledVector(d, length * 0.5),
    radius,
    radius,
    radialSegments,
    openEnded,
  );
}

/**
 * CatmullRomCurve3 + TubeGeometry。
 * options: { tubularSegments, radialSegments, closed, curveType, tension }
 */
export function addTube(list, points, radius, options = {}) {
  const {
    tubularSegments = 24,
    radialSegments = 8,
    closed = false,
    curveType = 'centripetal',
    tension = 0.5,
  } = options;
  const pts = points.map(toV3);
  let curve;
  if (pts.length === 2) {
    curve = new THREE.LineCurve3(pts[0], pts[1]);
  } else {
    curve = new THREE.CatmullRomCurve3(pts, closed, curveType, tension);
  }
  const g = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
  list.push(g);
  return g;
}

/** 绕 X 轴的圆环（车轮、轮圈饰线等）。 */
export function addTorusX(
  list,
  majorRadius,
  tubeRadius,
  x = 0,
  y = 0,
  z = 0,
  radialSegments = 8,
  tubularSegments = 64,
  arc = Math.PI * 2,
) {
  const g = new THREE.TorusGeometry(majorRadius, tubeRadius, radialSegments, tubularSegments, arc);
  g.rotateY(Math.PI / 2);
  g.translate(x, y, z);
  list.push(g);
  return g;
}

/** 中心在 center 的盒子；rotation 以 X→Y→Z 顺序应用。 */
export function addBox(list, sizeX, sizeY, sizeZ, center, rotation = {}) {
  const C = toV3(center);
  const g = new THREE.BoxGeometry(sizeX, sizeY, sizeZ);
  if (rotation.rx) g.rotateX(rotation.rx);
  if (rotation.ry) g.rotateY(rotation.ry);
  if (rotation.rz) g.rotateZ(rotation.rz);
  g.translate(C.x, C.y, C.z);
  list.push(g);
  return g;
}

/** 球 / 球冠（车铃、铆钉等小件）。thetaStart/thetaLength 可做半球。 */
export function addSphere(
  list,
  radius,
  center,
  widthSegments = 16,
  heightSegments = 10,
  thetaStart = 0,
  thetaLength = Math.PI,
) {
  const C = toV3(center);
  const g = new THREE.SphereGeometry(
    radius,
    widthSegments,
    heightSegments,
    0,
    Math.PI * 2,
    thetaStart,
    thetaLength,
  );
  g.translate(C.x, C.y, C.z);
  list.push(g);
  return g;
}

/**
 * 挡泥板弧面：圆筒的一段，轴向 X。
 * 角度约定（rotateZ(+90°) 后）：theta = 0 指向 +Z（车头前方），
 * theta = +PI/2 指向 +Y（正上方），theta = +PI 指向 -Z（车尾）。
 */
export function addFenderArc(
  list,
  center,
  radius,
  width,
  thetaStart,
  thetaLength,
  radialSegments = 56,
) {
  const C = toV3(center);
  const g = new THREE.CylinderGeometry(
    radius,
    radius,
    width,
    radialSegments,
    1,
    true,
    thetaStart,
    thetaLength,
  );
  g.rotateZ(Math.PI / 2);
  g.translate(C.x, C.y, C.z);
  list.push(g);
  return g;
}

/** 从 (0,1,0) 转到 dir 的四元数（握把、脚踏等）。 */
export function quaternionFromY(dir) {
  return new THREE.Quaternion().setFromUnitVectors(Y_AXIS, toV3(dir).clone().normalize());
}

/** 径向柔光贴图（程序生成，无外部图片）。用于车灯 sprite glow。 */
export function makeRadialGlowTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = ((x + 0.5) / size) * 2 - 1;
      const dy = ((y + 0.5) / size) * 2 - 1;
      const r = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(1 - r, 2.2);
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.name = 'bike-glow';
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** 三角形数（索引或非索引几何都适用）。 */
export function countTriangles(geometry) {
  if (!geometry) return 0;
  const position = geometry.attributes.position;
  if (!position) return 0;
  if (geometry.index) return Math.floor(geometry.index.count / 3);
  return Math.floor(position.count / 3);
}

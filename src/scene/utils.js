/**
 * utils.js — 场景内部使用的小工具：可复现随机数、循环窗口、几何合并。
 */

import { BufferAttribute, Color, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** mulberry32 确定性随机数。同一个 seed 每次得到同样的画面。 */
export function createRng(seed = 1) {
  let state = (seed >>> 0) || 1;
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 正模（结果始终落在 [0, m)）。 */
export function mod(value, m) {
  return ((value % m) + m) % m;
}

/**
 * 把世界坐标 baseZ 的道具沿 -Z 方向随 distance 移动，并在 [min, max) 内循环。
 * 视角朝向 -Z 时道具随行驶从远处向镜头移动；循环跳变点放在视野外 / 雾里。
 */
export function wrapAround(baseZ, distance, min, max) {
  const span = max - min;
  const t = baseZ - distance - min;
  return min + mod(t, span);
}

/**
 * 给几何体加上统一顶点色（线性工作空间）。返回同一个几何体，便于链式调用。
 */
export function paintGeometry(geometry, color) {
  const c = color instanceof Color ? color : new Color(color);
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

/** 对几何体应用平移 / 旋转 / 缩放。 */
export function transformGeometry(geometry, { position, rotation, scale } = {}) {
  const pos = new Vector3(...(position || [0, 0, 0]));
  const rot = new Euler(...(rotation || [0, 0, 0]));
  const scl = new Vector3(...(scale || [1, 1, 1]));
  const matrix = new Matrix4().compose(pos, new Quaternion().setFromEuler(rot), scl);
  geometry.applyMatrix4(matrix);
  return geometry;
}

/**
 * 合并若干零件成为一个几何体，尽量减少 draw call。
 * parts: [{ geometry, color?, position?, rotation?, scale? }]
 * 所有零件都必须有相同属性集合（基本几何体默认都有 position / normal / uv）；
 * 只要有一个零件带 color，就应为全部零件指定 color。
 */
export function mergeParts(parts) {
  const withColor = parts.some((part) => part.color !== undefined);
  const geometries = parts.map((part) => {
    const geometry = part.geometry;
    transformGeometry(geometry, {
      position: part.position,
      rotation: part.rotation,
      scale: part.scale,
    });
    if (withColor) paintGeometry(geometry, part.color ?? '#ffffff');
    return geometry;
  });
  const merged = mergeGeometries(geometries, false);
  for (const geometry of geometries) geometry.dispose();
  if (!merged) throw new Error('mergeParts: geometries have incompatible attributes');
  return merged;
}

/**
 * 让材质安全释放贴图（含 ShaderMaterial.uniforms 里的纹理）。
 */
export function disposeMaterial(material) {
  if (!material) return;
  for (const key of Object.keys(material)) {
    const value = material[key];
    if (value && value.isTexture) value.dispose();
  }
  const uniforms = material.uniforms;
  if (uniforms) {
    for (const key of Object.keys(uniforms)) {
      const value = uniforms[key]?.value;
      if (value && value.isTexture) value.dispose();
    }
  }
  material.dispose();
}

/**
 * constants.js — 海边夕阳场景的共享常量与配色。
 *
 * 世界坐标约定（与主场景一致）：
 *   - Y 向上。
 *   - 自行车 / 镜头前进方向为 +Z。
 *   - 角色左侧为 +X。
 *   - 海在 -X 侧，陆地在 +X 侧。
 *   - 路面 y = 0，海面 y = -4。
 *
 * 默认机位（见 DEFAULT_VIEW）位于 (+X, +Z)，朝 (-X, -Z) 回看角色，
 * 因此太阳和灯塔会出现在角色身后的天空里：太阳在画面左侧，灯塔在右侧。
 */

import { Vector3 } from 'three';

export const SCENE = {
  // 路面
  roadWidth: 7.0, // 两条 3.5m 车道
  laneWidth: 3.5,
  corridorWidth: 9.0, // 沥青 + 两侧各 1m 路肩
  roadXMin: -4.5,
  roadXMax: 4.5,
  roadZMin: -450,
  roadZMax: 260,
  roadTileLength: 12.0, // 路面贴图一个纵向循环长度（m）

  // 海侧（-X）设施
  guardrailX: -4.06,
  delineatorX: -4.44,
  lampX: -4.34,
  cliffTopX: -4.44, // 崖顶略压进路肩 6cm，避免缝隙
  shoreX: -8.8, // 水面与崖脚大致相交的位置
  seaLevel: -4.0,

  // 陆侧（+X）；起点略压进路肩 5cm，避免路肩与草坡之间露出空隙
  landXMin: 4.45,
  landXMax: 55.0,

  // 地形 / 海面纵向范围
  coastZMin: -450,
  coastZMax: 250,
  seaZMin: -520,
  seaZMax: 280,
  seaXMin: -420,
  seaXMax: -4.6,

  // 沿路滚动道具的循环窗口（span 均为对应 spacing 的整数倍，保证无缝）
  guardrailWindow: { min: -120, max: 150, spacing: 3, count: 90, span: 270 },
  delineatorWindow: { min: -120, max: 152, spacing: 8, count: 34, span: 272 },
  lampWindow: { min: -120, max: 140, spacing: 26, count: 10, span: 260 },
  rockWindow: { min: -120, max: 160, span: 280 },
  bushWindow: { min: -120, max: 160, span: 280 },
  treeWindow: { min: -140, max: 160, span: 300 },

  // 远处岬角灯塔（世界坐标；炮塔底部 y = lighthouse.y）
  lighthouse: {
    x: -95,
    y: 4.2,
    z: -160,
    towerHeight: 15.7,
    lampRoomHeight: 1.8,
    headlandRadius: 38,
    beamLength: 60,
  },

  // 隔着海湾的远工业剪影（放在 -X/-Z 远处的海对岸）
  industrial: { x: -200, y: -4.5, z: -255 },

  // 雾（实机反馈后压深、去“奶油粉”：从 #d69a8c/0.0028 调到现在的尘土玫瑰紫）
  fog: { color: '#a06b82', density: 0.0025 },
};

/**
 * 太阳方向（从场景原点指向太阳；低空、位于 -X/-Z 海侧）。
 *
 * 任务建议值为 (-0.72, 0.11, -0.68)，这里把方位角向画面中心收了约 1.5°：
 * 在默认机位（相机在 +X/+Z 回看）下，太阳位于画面中心左侧约 7.8°、海平线上方约 6.3°。
 * 这样即使竖屏 + fov 40（水平半视角约 9.5°）太阳圆盘也完整可见；如果主场景
 * 用更窄的竖屏 FOV，请优先加宽 FOV / 后移相机，而不是把太阳挪到角色正后方。
 */
export const SUN_DIRECTION = new Vector3(-0.7, 0.11, -0.7).normalize();

/**
 * 默认机位参考（主场景可选用；主场景自行控制相机时忽略即可）。
 * 相机必须 far >= 600（建议 1200+），否则海面会提前被远裁剪面切掉。
 */
export const DEFAULT_VIEW = Object.freeze({
  position: [2.6, 1.6, 3.6],
  target: [0, 1.0, 0.2],
  fov: 45,
  near: 0.2,
  far: 1500,
});

/** 统一配色（Canvas / 材质 / 灯光 / 天空共用）。十六进制字符串按 sRGB 解释。 */
export const PALETTE = {
  // 天空（实机首帧过曝后整体压深：橙 → 紫 → 深蓝的三段过渡）
  skyZenith: '#0c1634',
  skyMid: '#3b2963',
  skyHorizonWarm: '#f08b4d',
  skyHorizonCool: '#674578',
  sunCore: '#ffd79a',
  sunGlow: '#ff7433',

  // 云（更深的云影 + 更饱和的珊瑚/橙，避免一整片奶油色薄纱）
  cloudShadow: '#3d2a58',
  cloudLit: '#ff9a66',
  cloudGlow: '#ffb27a',

  // 海（深蓝/青 + 低亮度珊瑚反射；反光带用独立的暖橙）
  seaDeep: '#07182e',
  seaShallow: '#123a52',
  seaHorizon: '#c96b4f',
  seaFoam: '#dccfbe',
  seaHighlight: '#ffcf96',
  seaPath: '#ff9552',

  // 灯光
  sunLight: '#ffb070',
  hemisphereSky: '#ffc2a6',
  hemisphereGround: '#2b2d59',
  coolFill: '#6f82d8',
  warmFill: '#ff8a5c',

  // 材质
  asphalt: '#2f2c35',
  shoulder: '#6b5a52',
  laneLine: '#f0e6d2',
  centerDash: '#ecd6a6',
  rail: '#b8a48d',
  railPost: '#a89682',
  lampMetal: '#393440',
  lampGlow: '#ffbf80',
  lampBulb: '#ffd79a',
  delineator: '#f2eee4',

  grass: '#5f6f3f',
  bush: '#4f6036',
  bushDry: '#6f6a3f',
  tree: '#3b4a33',
  trunk: '#3a2e2a',
  rock: '#7a6259',
  rockDark: '#4a3b44',
  shoreRock: '#5d4d55',

  lighthouseWhite: '#f0e9dd',
  lighthouseRed: '#d9513a',
  lighthouseDark: '#2f2c3b',
  lighthouseLamp: '#ffe2a6',
  lighthouseBeam: '#ffb266',
  headlandRock: '#5c5660',
  headlandGrass: '#5e6044',

  // 远景
  farMountainNear: '#443a61',
  farMountainFar: '#564a72',
  industrial: '#2c2444',

  // 氛围
  bird: '#241f31',
  dust: '#ffd49a',
};

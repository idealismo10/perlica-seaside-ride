/**
 * 佩丽卡 · 海风骑行 —— 程序化自行车
 * ===========================================================================
 * createBike() => {
 *   group,                       THREE.Group（放在世界原点即可，车自身不动）
 *   update(crankAngle, wheelAngle), 每帧驱动：车轮、曲柄、牙盘、脚踏、链条
 *   parts,                       可用的部件引用（详见返回处注释 / parts）
 *   dispose(),                   释放几何、材质、贴图并移除 group
 *   getStats()                   运行时统计：meshes / drawCalls / triangles
 * }
 *
 * 坐标：Y 上、前进 +Z、角色左侧 +X、路面 y=0；驱动侧（链条/牙盘）在 +X。
 * 全部程序化，无外部图片 / CDN / HDR。
 *
 * 传动约定：
 *   车轮绕 +X 旋转 wheelAngle；曲柄/牙盘绕 +X 旋转 crankAngle；
 *   主场景保证 wheelAngle = crankAngle * BIKE.gearRatio（同号）；
 *   链条位移 = chainringRadius * crankAngle（与齿比 2.7 自洽）。
 * 脚踏：不挂在旋转的曲柄组下，而是每帧按公式摆位并保持水平，
 *   方便角色 IK 直接读取 pedal.position（脚踏中心）或 getPedalTopCenter()。
 * ===========================================================================
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  BIKE,
  getPedalCenter,
  getPedalTopCenter,
  getPedalAngle,
  getGripCenter,
} from './dimensions.js';
import {
  mergeAll,
  addCylinder,
  addCylinderX,
  addCylinderZ,
  addCylinderAlong,
  addTube,
  addTorusX,
  addBox,
  addSphere,
  addFenderArc,
  quaternionFromY,
  makeRadialGlowTexture,
  countTriangles,
} from './geometry-utils.js';

// ---------------------------------------------------------------------------
// 小工具 / 固定位置
// ---------------------------------------------------------------------------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const TIRE_TUBE_RADIUS = 0.026;
/** 车把侧边控制点（左侧 +X 版本，x 取绝对值；握点单独从 BIKE.grip 取） */
const BAR_SIDE_SHAPE = [
  [0.0, 1.1, 0.36],
  [0.055, 1.102, 0.352],
  [0.115, 1.112, 0.326],
  [0.17, 1.125, 0.281],
  [0.235, 1.14, 0.22], // 与 BIKE.grip.left 对齐
  [0.288, 1.147, 0.178],
];
const FRONT_LAMP = { x: 0, y: 0.8, z: 0.47 };
const TAIL_LAMP = { x: 0, y: 0.742, z: -0.775 };

// ---------------------------------------------------------------------------
// 材质（每个 bike 独立创建，dispose() 时统一释放）
// ---------------------------------------------------------------------------
function createMaterials() {
  const frame = new THREE.MeshPhysicalMaterial({
    name: 'bike-frame-pearl',
    color: 0xf2ecdf,
    roughness: 0.32,
    metalness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.05,
  });
  const fender = new THREE.MeshPhysicalMaterial({
    name: 'bike-fender-ivory',
    color: 0xefe7d5,
    roughness: 0.38,
    metalness: 0.04,
    clearcoat: 0.8,
    clearcoatRoughness: 0.24,
    side: THREE.DoubleSide,
    envMapIntensity: 0.95,
  });
  const mint = new THREE.MeshStandardMaterial({
    name: 'bike-mint',
    color: 0x69c9c0,
    roughness: 0.34,
    metalness: 0.38,
    side: THREE.DoubleSide,
    envMapIntensity: 0.95,
  });
  const graphite = new THREE.MeshStandardMaterial({
    name: 'bike-graphite',
    color: 0x23262b,
    roughness: 0.44,
    metalness: 0.56,
    envMapIntensity: 0.85,
  });
  const metal = new THREE.MeshStandardMaterial({
    name: 'bike-metal',
    color: 0xc7ccd2,
    roughness: 0.26,
    metalness: 0.92,
    side: THREE.DoubleSide,
    envMapIntensity: 1.1,
  });
  const gold = new THREE.MeshStandardMaterial({
    name: 'bike-gold',
    color: 0xd0a55c,
    roughness: 0.24,
    metalness: 0.95,
    envMapIntensity: 1.15,
  });
  const leather = new THREE.MeshStandardMaterial({
    name: 'bike-leather',
    color: 0x2a211d,
    roughness: 0.6,
    metalness: 0.04,
    envMapIntensity: 0.55,
  });
  const tire = new THREE.MeshStandardMaterial({
    name: 'bike-tire',
    color: 0x16171a,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });
  const chain = new THREE.MeshStandardMaterial({
    name: 'bike-chain',
    color: 0xffffff, // 由 instanceColor 提供每节颜色
    roughness: 0.34,
    metalness: 0.9,
    envMapIntensity: 1.0,
  });
  const lensWarm = new THREE.MeshStandardMaterial({
    name: 'bike-lens-warm',
    color: 0xffe2b8,
    emissive: 0xff9e42,
    emissiveIntensity: 2.4,
    roughness: 0.18,
    metalness: 0,
  });
  const lensRed = new THREE.MeshStandardMaterial({
    name: 'bike-lens-red',
    color: 0xff5a44,
    emissive: 0xff1f0f,
    emissiveIntensity: 2.2,
    roughness: 0.25,
    metalness: 0,
  });
  return { frame, fender, mint, graphite, metal, gold, leather, tire, chain, lensWarm, lensRed };
}

/**
 * 合并并创建一个 Mesh。返回 null 表示没有几何（调用方需判断）。
 */
function addMergedMesh(
  parent,
  geometries,
  material,
  name,
  castShadow = false,
  receiveShadow = false,
) {
  const geometry = mergeAll(geometries, name);
  if (!geometry) return null;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------------------
// 车轮：轮胎、轮圈、花鼓、辐条、飞轮（后轮）、轮圈饰线
// 所有零件都在 wheel Group 内，随 group.rotation.x 一起旋转。
// ---------------------------------------------------------------------------
function buildWheel(isFront, mats) {
  const center = isFront ? BIKE.wheelCenters.front : BIKE.wheelCenters.rear;
  const R = BIKE.wheelRadius;
  const wheel = new THREE.Group();
  wheel.name = isFront ? 'bikeWheelFront' : 'bikeWheelRear';
  wheel.position.set(center.x, center.y, center.z);
  wheel.userData = { isFront, wheelRadius: R, spokes: 32, cogTeeth: isFront ? 0 : 16 };

  const tireParts = [];
  const metalParts = [];
  const mintParts = [];
  const goldParts = [];

  // --- 轮胎：黑色胎体，外半径 = wheelRadius ---
  {
    const g = new THREE.TorusGeometry(R - TIRE_TUBE_RADIUS, TIRE_TUBE_RADIUS, 16, 72);
    g.rotateY(Math.PI / 2);
    tireParts.push(g);
  }

  // --- 轮圈：Lathe 截面绕 X 轴旋转，银白金属 ---
  {
    const rimOuter = R - 0.044;
    const rimInner = R - 0.078;
    const rimHalf = 0.013;
    const profile = [
      new THREE.Vector2(rimInner, -rimHalf),
      new THREE.Vector2(rimOuter - 0.01, -rimHalf),
      new THREE.Vector2(rimOuter, -0.008),
      new THREE.Vector2(rimOuter, 0.008),
      new THREE.Vector2(rimOuter - 0.01, rimHalf),
      new THREE.Vector2(rimInner, rimHalf),
      new THREE.Vector2(rimInner, -rimHalf),
    ];
    const g = new THREE.LatheGeometry(profile, 64);
    g.rotateZ(-Math.PI / 2);
    metalParts.push(g);
  }

  // --- 轮圈两侧薄荷色饰线 ---
  for (const sx of [-1, 1]) {
    const g = new THREE.TorusGeometry(R - 0.064, 0.0014, 5, 64);
    g.rotateY(Math.PI / 2);
    g.translate(sx * 0.0132, 0, 0);
    mintParts.push(g);
  }

  // --- 辐条：32 根，两侧交错，hub 端切向偏移 ---
  const spokeCount = 32;
  const spokeRimR = R - 0.077;
  for (let i = 0; i < spokeCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const a = (i / spokeCount) * Math.PI * 2;
    const hubAngle = a + side * 0.24;
    const hub = V(side * 0.03, Math.sin(hubAngle) * 0.026, Math.cos(hubAngle) * 0.026);
    const rim = V(0, Math.sin(a) * spokeRimR, Math.cos(a) * spokeRimR);
    addCylinder(metalParts, hub, rim, 0.0013, 0.0013, 5, true);
    // 辐条帽
    const nipple = rim.clone().lerp(hub, 0.07);
    addCylinder(metalParts, rim, nipple, 0.0024, 0.0024, 6, true);
  }

  // --- 花鼓 / 法兰 / 轴 ---
  const hubHalf = isFront ? 0.0365 : 0.043;
  addCylinder(metalParts, V(-hubHalf, 0, 0), V(hubHalf, 0, 0), 0.02, 0.02, 16, false);
  for (const sx of [-1, 1]) {
    addCylinder(metalParts, V(sx * 0.028, 0, 0), V(sx * 0.03, 0, 0), 0.034, 0.034, 20, false);
  }
  const axleA = isFront ? -0.066 : -0.071;
  const axleB = isFront ? 0.066 : 0.092;
  addCylinder(metalParts, V(axleA, 0, 0), V(axleB, 0, 0), 0.006, 0.006, 10, false);

  // 花鼓端部暖金环（随轮转）
  for (const sx of [-1, 1]) {
    const x0 = sx * (hubHalf - 0.004);
    addCylinder(
      goldParts,
      V(x0, 0, 0),
      V(x0 + sx * 0.006, 0, 0),
      0.0145,
      0.0145,
      14,
      false,
    );
  }

  // --- 后飞轮 / 齿盘（与后轮同转） ---
  if (!isFront) {
    const CL = BIKE.chainLineX;
    // 自由轮主体
    addCylinder(metalParts, V(0.034, 0, 0), V(0.08, 0, 0), 0.017, 0.017, 18, false);
    // 齿盘基盘
    addCylinder(metalParts, V(CL - 0.0022, 0, 0), V(CL + 0.0022, 0, 0), 0.0272, 0.0272, 28, false);
    // 16 齿
    const teeth = 16;
    for (let i = 0; i < teeth; i++) {
      const ang = (i / teeth) * Math.PI * 2;
      const t = new THREE.BoxGeometry(0.0036, 0.0095, 0.0044);
      t.translate(0, BIKE.cogRadius - 0.0002, 0);
      t.rotateX(ang);
      t.translate(CL, 0, 0);
      metalParts.push(t);
    }
    // 飞轮锁环（暖金）
    addCylinder(goldParts, V(0.064, 0, 0), V(0.071, 0, 0), 0.019, 0.019, 20, false);
  }

  // --- 气门嘴（很小的细节） ---
  {
    const va = isFront ? -2.2 : 2.3;
    const sy = Math.sin(va);
    const sz = Math.cos(va);
    addCylinder(metalParts, V(0, sy * 0.264, sz * 0.264), V(0, sy * 0.236, sz * 0.236), 0.0022, 0.0022, 6, false);
    addCylinder(goldParts, V(0, sy * 0.238, sz * 0.238), V(0, sy * 0.23, sz * 0.23), 0.003, 0.003, 8, false);
  }

  addMergedMesh(wheel, tireParts, mats.tire, wheel.name + 'Tire', true, false);
  addMergedMesh(wheel, metalParts, mats.metal, wheel.name + 'Metal', false, false);
  addMergedMesh(wheel, mintParts, mats.mint, wheel.name + 'Mint', false, false);
  addMergedMesh(wheel, goldParts, mats.gold, wheel.name + 'Gold', false, false);

  return wheel;
}

// ---------------------------------------------------------------------------
// 曲柄 / 牙盘
// ---------------------------------------------------------------------------
function makeCrankArmShape(length, rootRadius, endRadius) {
  const shape = new THREE.Shape();
  const segments = 10;
  shape.moveTo(rootRadius, 0);
  for (let i = 1; i <= segments; i++) {
    const t = (Math.PI * i) / segments;
    shape.lineTo(Math.cos(t) * rootRadius, -Math.sin(t) * rootRadius);
  }
  shape.lineTo(-endRadius, length);
  for (let i = 1; i <= segments; i++) {
    const t = (Math.PI * i) / segments;
    shape.lineTo(-Math.cos(t) * endRadius, length + Math.sin(t) * endRadius);
  }
  shape.lineTo(rootRadius, 0);
  shape.closePath();
  return shape;
}

function makeCrankArmGeometry() {
  const shape = makeCrankArmShape(BIKE.crankLength, 0.02, 0.0135);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0015,
    bevelSegments: 2,
    curveSegments: 4,
    steps: 1,
  });
  g.rotateY(Math.PI / 2); // 截面 x -> -Z，厚度 -> X
  g.computeBoundingBox();
  const cx = (g.boundingBox.min.x + g.boundingBox.max.x) * 0.5;
  g.translate(-cx, 0, 0); // 厚度居中
  return g;
}

function buildCrankSet(mats) {
  const group = new THREE.Group();
  group.name = 'bikeCrankset';
  group.position.set(BIKE.bb.x, BIKE.bb.y, BIKE.bb.z);

  // 左右曲柄臂：左 +Y，右严格相反（绕 X 转 PI），中间相差 180°
  const armBase = makeCrankArmGeometry();
  const leftArm = armBase.clone();
  leftArm.translate(BIKE.crankArmX, 0, 0);
  const rightArm = armBase.clone();
  rightArm.rotateX(Math.PI);
  rightArm.translate(-BIKE.crankArmX, 0, 0);
  armBase.dispose();

  const armParts = [leftArm, rightArm];
  for (const sx of [-1, 1]) {
    // 中轴端部凸台
    addCylinder(
      armParts,
      V(sx * BIKE.crankArmX - 0.011, 0, 0),
      V(sx * BIKE.crankArmX + 0.011, 0, 0),
      0.0215,
      0.0215,
      18,
      false,
    );
    // 脚踏端部凸台（右曲柄臂朝下，端点在 y=-crankLength）
    addCylinder(
      armParts,
      V(sx * BIKE.crankArmX - 0.01, sx * BIKE.crankLength, 0),
      V(sx * BIKE.crankArmX + 0.01, sx * BIKE.crankLength, 0),
      0.0135,
      0.0135,
      14,
      false,
    );
  }

  const armsMesh = addMergedMesh(group, armParts, mats.graphite, 'bikeCrankArms', true, false);

  // 牙盘：5 爪 + 42 齿，位于 +X 驱动侧
  const CL = BIKE.chainLineX;
  const ringParts = [];
  const goldParts = [];

  const ringProfile = [
    new THREE.Vector2(0.064, -0.0018),
    new THREE.Vector2(0.078, -0.0018),
    new THREE.Vector2(0.078, 0.0018),
    new THREE.Vector2(0.064, 0.0018),
    new THREE.Vector2(0.064, -0.0018),
  ];
  const ring = new THREE.LatheGeometry(ringProfile, 56);
  ring.rotateZ(-Math.PI / 2);
  ring.translate(CL, 0, 0);
  ringParts.push(ring);

  const frontTeeth = 42;
  for (let i = 0; i < frontTeeth; i++) {
    const ang = (i / frontTeeth) * Math.PI * 2;
    const t = new THREE.BoxGeometry(0.0032, 0.011, 0.0046);
    t.translate(0, 0.0835, 0);
    t.rotateX(ang);
    t.translate(CL, 0, 0);
    ringParts.push(t);
  }

  // 中央盘 + 5 根金色盘爪
  const centerBoss = new THREE.CylinderGeometry(0.021, 0.021, 0.008, 20, 1, false);
  centerBoss.rotateZ(-Math.PI / 2);
  centerBoss.translate(CL, 0, 0);
  goldParts.push(centerBoss);

  const spiderArms = 5;
  for (let i = 0; i < spiderArms; i++) {
    const ang = (i / spiderArms) * Math.PI * 2 + 0.3;
    const arm = new THREE.BoxGeometry(0.0055, 0.064, 0.012);
    arm.translate(0, 0.043, 0);
    arm.rotateX(ang);
    arm.translate(CL + 0.001, 0, 0);
    goldParts.push(arm);
  }
  // 盘爪螺栓
  for (let i = 0; i < spiderArms; i++) {
    const ang = (i / spiderArms) * Math.PI * 2 + 0.3;
    const py = Math.cos(ang) * 0.057;
    const pz = Math.sin(ang) * 0.057;
    addCylinder(
      goldParts,
      V(CL - 0.002, py, pz),
      V(CL + 0.006, py, pz),
      0.0035,
      0.0035,
      8,
      false,
    );
  }
  // 牙盘金色细饰环
  addTorusX(goldParts, 0.07, 0.0012, CL + 0.003, 0, 0, 5, 48);

  const ringMesh = addMergedMesh(group, ringParts, mats.metal, 'bikeChainring', false, false);
  const goldMesh = addMergedMesh(group, goldParts, mats.gold, 'bikeCrankGold', false, false);

  group.userData = {
    chainringRadius: BIKE.chainringRadius,
    frontTeeth,
    gearRatio: BIKE.gearRatio,
    crankLength: BIKE.crankLength,
  };

  return { group, armsMesh, ringMesh, goldMesh, frontTeeth };
}

// ---------------------------------------------------------------------------
// 脚踏：独立 Group，每帧由 update() 摆位并保持水平。
// 局部原点 = 曲柄端点；平台顶部 = local y +0.015（BIKE.pedalTopOffset）。
// ---------------------------------------------------------------------------
function buildPedal(sign, mats) {
  const group = new THREE.Group();
  group.name = sign > 0 ? 'bikePedalLeft' : 'bikePedalRight';
  group.userData = { side: sign > 0 ? 'left' : 'right' };

  const graphiteParts = [];
  const metalParts = [];
  const goldParts = [];

  // 平台本体：高 0.028，中心 y=0.001 => 顶面 y=0.015；宽 0.086 × 长 0.096
  const body = new RoundedBoxGeometry(0.086, 0.028, 0.096, 2, 0.006);
  body.translate(0, 0.001, 0);
  graphiteParts.push(body);

  // 前后金属护边
  for (const sz of [-1, 1]) {
    const bar = new THREE.BoxGeometry(0.08, 0.008, 0.006);
    bar.translate(0, 0.002, sz * 0.0505);
    metalParts.push(bar);
  }

  // 脚踏轴（穿过曲柄臂到踏板外侧；按左右镜像）
  addCylinder(metalParts, V(-sign * 0.062, 0, 0), V(sign * 0.052, 0, 0), 0.0065, 0.0065, 10, false);

  // 踏钉（顶部正好与平台顶面齐平，不改变 0.015 接触面）
  for (const px of [-0.03, 0.03]) {
    for (const pz of [-0.032, 0.032]) {
      addCylinder(metalParts, V(px, 0.009, pz), V(px, 0.015, pz), 0.0022, 0.0022, 6, false);
    }
  }

  // 内侧锁紧螺母 + 外侧端盖（暖金）
  addCylinder(goldParts, V(-sign * 0.062, 0, 0), V(-sign * 0.05, 0, 0), 0.0095, 0.0095, 12, false);
  addCylinder(goldParts, V(sign * 0.05, 0, 0), V(sign * 0.057, 0, 0), 0.008, 0.008, 10, false);

  addMergedMesh(group, graphiteParts, mats.graphite, group.name + 'Platform', true, false);
  addMergedMesh(group, metalParts, mats.metal, group.name + 'Metal', false, false);
  addMergedMesh(group, goldParts, mats.gold, group.name + 'Gold', false, false);

  return group;
}

// ---------------------------------------------------------------------------
// 链条：InstancedMesh（每个实例一节链节），沿闭合链路径运动。
// 路径由牙盘/飞轮外公切线 + 两段圆弧组成；半径比严格 = gearRatio。
// ---------------------------------------------------------------------------
function buildChain(mats) {
  const F = { z: BIKE.bb.z, y: BIKE.bb.y };
  const R = { z: BIKE.wheelCenters.rear.z, y: BIKE.wheelCenters.rear.y };
  const rF = BIKE.chainringRadius;
  const rR = BIKE.cogRadius;

  const dz = R.z - F.z;
  const dy = R.y - F.y;
  const dist = Math.hypot(dz, dy);
  const a = (rF - rR) / dist;
  const b = Math.sqrt(Math.max(0, 1 - a * a));
  const uz = dz / dist;
  const uy = dy / dist;

  // 两条外公切线的单位法线（z,y）：
  // nUp 指向上方，nDown 指向下方。
  const nUp = { z: a * uz + b * uy, y: a * uy - b * uz };
  const nDown = { z: a * uz - b * uy, y: a * uy + b * uz };

  const tangent = (C, radius, n) => ({ z: C.z + radius * n.z, y: C.y + radius * n.y });
  const U_F = tangent(F, rF, nUp);
  const U_R = tangent(R, rR, nUp);
  const L_F = tangent(F, rF, nDown);
  const L_R = tangent(R, rR, nDown);

  const aU = Math.atan2(nUp.y, nUp.z);
  let aD = Math.atan2(nDown.y, nDown.z);
  // 让前弧从 aU 逆时针数到 aD 的较短（经过 +Z 前方）路径：aD 取在 aU 之下。
  while (aD > aU) aD -= Math.PI * 2;
  while (aD < aU - Math.PI * 2) aD += Math.PI * 2;

  const lineDir = (A, B) => {
    const l = Math.hypot(B.z - A.z, B.y - A.y);
    return { z: (B.z - A.z) / l, y: (B.y - A.y) / l };
  };
  const topDir = lineDir(U_R, U_F);
  const bottomDir = lineDir(L_F, L_R);
  const topLen = Math.hypot(U_F.z - U_R.z, U_F.y - U_R.y);
  const bottomLen = Math.hypot(L_R.z - L_F.z, L_R.y - L_F.y);
  const frontArcDelta = aD - aU; // 负，角度递减
  const rearArcDelta = aU - Math.PI * 2 - aD; // 负
  const frontArcLen = rF * Math.abs(frontArcDelta);
  const rearArcLen = rR * Math.abs(rearArcDelta);

  const segments = [
    { type: 'line', length: topLen, a: U_R, dir: topDir },
    {
      type: 'arc',
      length: frontArcLen,
      center: F,
      radius: rF,
      a0: aU,
      da: frontArcDelta,
    },
    { type: 'line', length: bottomLen, a: L_F, dir: bottomDir },
    {
      type: 'arc',
      length: rearArcLen,
      center: R,
      radius: rR,
      a0: aD,
      da: rearArcDelta,
    },
  ];
  const totalLength = segments.reduce((sum, seg) => sum + seg.length, 0);

  const linkCount = Math.max(24, Math.round(totalLength / 0.015));
  const pitch = totalLength / linkCount;

  // 链节几何：两块侧板 + 中间滚子；局部 +Z 为链条前进方向
  const linkParts = [];
  for (const sx of [-1, 1]) {
    const plate = new THREE.BoxGeometry(0.0017, 0.0085, pitch * 0.86);
    plate.translate(sx * 0.0047, 0, 0);
    linkParts.push(plate);
  }
  const roller = new THREE.CylinderGeometry(0.0025, 0.0025, 0.0076, 6, 1, false);
  roller.rotateZ(Math.PI / 2);
  linkParts.push(roller);
  const linkGeometry = mergeAll(linkParts, 'bikeChainLink');

  const mesh = new THREE.InstancedMesh(linkGeometry, mats.chain, linkCount);
  mesh.name = 'bikeChain';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  // 深色钢链节，每隔一些节有暖金“魔术扣”点缀
  const steel = new THREE.Color(0x8f8778);
  const accent = new THREE.Color(0xd2a85f);
  const color = new THREE.Color();
  for (let i = 0; i < linkCount; i++) {
    color.copy(i % 24 === 0 ? accent : steel);
    mesh.setColorAt(i, color);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const _out = { z: 0, y: 0, tz: 1, ty: 0 };
  const _matrix = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _pos = new THREE.Vector3();
  const _scale = new THREE.Vector3(1, 1, 1);

  function fillSegment(seg, d, out) {
    if (seg.type === 'line') {
      out.z = seg.a.z + seg.dir.z * d;
      out.y = seg.a.y + seg.dir.y * d;
      out.tz = seg.dir.z;
      out.ty = seg.dir.y;
      return;
    }
    const angle = seg.a0 + seg.da * (seg.length > 0 ? d / seg.length : 0);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    out.z = seg.center.z + seg.radius * c;
    out.y = seg.center.y + seg.radius * s;
    const sign = seg.da < 0 ? 1 : -1;
    out.tz = sign * s;
    out.ty = -sign * c;
  }

  function sample(s, out) {
    let d = s % totalLength;
    if (d < 0) d += totalLength;
    for (const seg of segments) {
      if (d <= seg.length) {
        fillSegment(seg, d, out);
        return out;
      }
      d -= seg.length;
    }
    fillSegment(segments[segments.length - 1], segments[segments.length - 1].length, out);
    return out;
  }

  function updateChain(crankAngle) {
    const travel = rF * crankAngle;
    for (let i = 0; i < linkCount; i++) {
      sample(travel + i * pitch, _out);
      // 绕 X 旋转，使局部 +Z 对齐链条切向 (0, ty, tz)
      const alpha = Math.atan2(-_out.ty, _out.tz);
      _quat.setFromAxisAngle(X_AXIS, alpha);
      _pos.set(BIKE.chainLineX, _out.y, _out.z);
      _matrix.compose(_pos, _quat, _scale);
      mesh.setMatrixAt(i, _matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  updateChain(0);

  return {
    mesh,
    update: updateChain,
    pathLength: totalLength,
    linkCount,
    pitch,
    chainringRadius: rF,
    cogRadius: rR,
    chainLineX: BIKE.chainLineX,
    frontWrapAngle: Math.abs(frontArcDelta),
    rearWrapAngle: Math.abs(rearArcDelta),
  };
}

// ---------------------------------------------------------------------------
// 车把折线 / 握把方向
// ---------------------------------------------------------------------------
function makeBarPoints(sign) {
  const pts = BAR_SIDE_SHAPE.map(([x, y, z]) => V(sign * x, y, z));
  // 中心与握点直接取 BIKE 里的权威数值，避免常数漂移
  pts[0].set(BIKE.handlebarCenter.x, BIKE.handlebarCenter.y, BIKE.handlebarCenter.z);
  pts[4].set(sign * BIKE.grip.left.x, BIKE.grip.left.y, BIKE.grip.left.z);
  return pts;
}

function gripDirection(sign) {
  const pts = makeBarPoints(sign);
  return pts[5].clone().sub(pts[3]).normalize();
}

// ---------------------------------------------------------------------------
// 车座：深色皮革，几何顶部平面 = group 的 y=0；group 放在 BIKE.saddleTop。
// 因此 parts.saddle.position 严格等于 (0, 0.965, -0.14)；
// 局部 (0,0,0) 位于坐垫顶面最宽处（骨盆/坐骨落点），鞍体向 +Z 鼻端约 0.21、
// 向 -Z 尾端约 0.06，这样不会整体伸到参考点后方太远。
// ---------------------------------------------------------------------------
function buildSaddle(mats) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.013, 0.004, 0.022, 0.02, 0.026, 0.05);
  shape.bezierCurveTo(0.03, 0.08, 0.044, 0.1, 0.06, 0.125);
  shape.bezierCurveTo(0.078, 0.152, 0.092, 0.18, 0.092, 0.212);
  shape.bezierCurveTo(0.092, 0.245, 0.068, 0.27, 0, 0.27);
  shape.bezierCurveTo(-0.068, 0.27, -0.092, 0.245, -0.092, 0.212);
  shape.bezierCurveTo(-0.092, 0.18, -0.078, 0.152, -0.06, 0.125);
  shape.bezierCurveTo(-0.044, 0.1, -0.03, 0.08, -0.026, 0.05);
  shape.bezierCurveTo(-0.022, 0.02, -0.013, 0.004, 0, 0);
  shape.closePath();

  // 截面 y（0→0.27）经 rotateX(-90°) 后成为世界 -Z：鼻端在 +Z，尾端在 -Z。
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 3,
    curveSegments: 12,
    steps: 1,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  // 坐垫最宽处位于截面 y≈0.21；把它对齐到局部 z=0（即 BIKE.saddleTop 的顶部参考点，
  // 也就是骨盆落点）。这样鞍体大致从 z=-0.20 到 z=+0.07，不会过度前飘/后飘。
  geometry.translate(
    -(bounds.min.x + bounds.max.x) * 0.5,
    -bounds.max.y, // 顶部平面 -> 局部 y=0
    0.21,
  );
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const mesh = new THREE.Mesh(geometry, mats.leather);
  mesh.name = 'bikeSaddleLeather';
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const group = new THREE.Group();
  group.name = 'bikeSaddle';
  group.position.set(BIKE.saddleTop.x, BIKE.saddleTop.y, BIKE.saddleTop.z);
  group.add(mesh);
  return { group, mesh };
}

// ---------------------------------------------------------------------------
// 握把：Group 原点严格 = BIKE.grip.left / right，局部圆柱沿握把方向。
// ---------------------------------------------------------------------------
function buildGrip(sign, mats) {
  const G = sign > 0 ? BIKE.grip.left : BIKE.grip.right;
  const dir = gripDirection(sign);
  const group = new THREE.Group();
  group.name = sign > 0 ? 'bikeGripLeft' : 'bikeGripRight';
  group.position.set(G.x, G.y, G.z);

  const geometry = new THREE.CylinderGeometry(0.0185, 0.016, BIKE.gripLength, 18, 3, false);
  geometry.applyQuaternion(quaternionFromY(dir));
  const mesh = new THREE.Mesh(geometry, mats.leather);
  mesh.name = group.name + 'Leather';
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  group.add(mesh);
  return group;
}

// ---------------------------------------------------------------------------
// 静态几何：车架 / 前叉 / 挡泥板 / 货架 / 车把 / 把立 / 车铃 / 灯具外壳 / 金属件
// 全部按材质进各自的合并数组，最后 6 个 draw call。
// ---------------------------------------------------------------------------
function addStaticGeometry(lists) {
  const { pearl, fender, mint, graphite, metal, gold } = lists;

  const BB = BIKE.bb;
  const BBV = V(BB.x, BB.y, BB.z);
  const HTB = V(BIKE.headTubeBottom.x, BIKE.headTubeBottom.y, BIKE.headTubeBottom.z);
  const U_HEAD = V(
    BIKE.headTubeDirection.x,
    BIKE.headTubeDirection.y,
    BIKE.headTubeDirection.z,
  );
  const SEAT_U = V(BIKE.seatTubeDirection.x, BIKE.seatTubeDirection.y, BIKE.seatTubeDirection.z);
  const SC = V(BIKE.seatCluster.x, BIKE.seatCluster.y, BIKE.seatCluster.z);
  const ST = V(BIKE.seatStayTop.x, BIKE.seatStayTop.y, BIKE.seatStayTop.z);
  const TTR = V(BIKE.topTubeRear.x, BIKE.topTubeRear.y, BIKE.topTubeRear.z);
  const TTF = V(BIKE.topTubeFront.x, BIKE.topTubeFront.y, BIKE.topTubeFront.z);
  const DTF = V(BIKE.downTubeFront.x, BIKE.downTubeFront.y, BIKE.downTubeFront.z);
  const DTR = V(BIKE.downTubeRear.x, BIKE.downTubeRear.y, BIKE.downTubeRear.z);
  const FC = V(BIKE.forkCrown.x, BIKE.forkCrown.y, BIKE.forkCrown.z);
  const HBC = BIKE.handlebarCenter;
  const FWC = BIKE.wheelCenters.front;
  const RWC = BIKE.wheelCenters.rear;
  const SEAT_POST_TOP = V(BIKE.seatPostTop.x, BIKE.seatPostTop.y, BIKE.seatPostTop.z);

  // ===== 车架主三角 ========================================================
  // 头管
  addCylinder(
    pearl,
    HTB.clone().addScaledVector(U_HEAD, 0.002),
    HTB.clone().addScaledVector(U_HEAD, 0.193),
    0.0225,
    0.0225,
    20,
    false,
  );

  // 上管：轻微上拱，增加优雅感
  {
    const pts = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const p = TTF.clone().lerp(TTR, t);
      p.y += BIKE.topTubeArch * Math.sin(Math.PI * t);
      pts.push(p);
    }
    addTube(pearl, pts, 0.016, { tubularSegments: 28, radialSegments: 12 });
  }

  // 下管（头端细、五通端略粗）
  addCylinder(pearl, DTF, DTR, 0.019, 0.021, 16, false);

  // 立管（下粗上细）
  addCylinder(pearl, BBV, SC, 0.021, 0.016, 16, false);

  // 后下叉 / 后上叉（左右）
  for (const side of [-1, 1]) {
    addTube(
      pearl,
      [
        V(side * 0.036, BB.y + 0.004, BB.z - 0.038),
        V(side * 0.046, 0.315, -0.3),
        V(side * 0.058, RWC.y, RWC.z + 0.004),
      ],
      0.0105,
      { tubularSegments: 18, radialSegments: 8 },
    );
    addCylinder(
      pearl,
      V(side * 0.0165, ST.y, ST.z),
      V(side * 0.058, RWC.y, RWC.z + 0.002),
      0.0082,
      0.0062,
      10,
      false,
    );
  }

  // 五通壳体
  addCylinder(pearl, V(-0.0345, BB.y, BB.z), V(0.0345, BB.y, BB.z), 0.03, 0.03, 20, false);

  // 前叉：叉肩 + 两条微弯叉腿 + 前叉端片
  addCylinder(
    pearl,
    V(-0.035, FC.y, FC.z + 0.004),
    V(0.035, FC.y, FC.z + 0.004),
    0.014,
    0.014,
    16,
    false,
  );
  for (const side of [-1, 1]) {
    addTube(
      pearl,
      [
        V(side * 0.03, 0.7, 0.404),
        V(side * 0.039, 0.6, 0.438),
        V(side * 0.05, 0.47, 0.503),
        V(side * 0.057, 0.34, 0.56),
      ],
      0.0105,
      { tubularSegments: 22, radialSegments: 10 },
    );
    addBox(pearl, 0.008, 0.05, 0.04, V(side * 0.061, 0.34, 0.56));
    addBox(pearl, 0.008, 0.052, 0.05, V(side * 0.061, 0.34, -0.556));
  }

  // ===== 车把 / 把立 ========================================================
  for (const sign of [1, -1]) {
    addTube(graphite, makeBarPoints(sign), 0.012, { tubularSegments: 44, radialSegments: 10 });
  }
  // 把立竖管（插入头管，上端露出）
  addCylinder(
    metal,
    HTB.clone().addScaledVector(U_HEAD, -0.024),
    HTB.clone().addScaledVector(U_HEAD, 0.278),
    0.0135,
    0.0135,
    14,
    false,
  );
  // 上掠 + 前伸把立颈部（珍珠白）
  addTube(
    pearl,
    [
      V(0, 0.972, 0.302),
      V(0, 1.005, 0.291),
      V(0, 1.04, 0.293),
      V(0, 1.075, 0.317),
      V(HBC.x, HBC.y, HBC.z),
    ],
    0.0145,
    { tubularSegments: 28, radialSegments: 12 },
  );
  // 把横夹座
  addCylinderX(pearl, V(HBC.x, HBC.y, HBC.z), 0.0205, 0.066, 20, false);
  // 把立顶部金色收口环 + 两颗面盖螺栓
  addCylinder(
    gold,
    HTB.clone().addScaledVector(U_HEAD, 0.268),
    HTB.clone().addScaledVector(U_HEAD, 0.276),
    0.0155,
    0.0155,
    16,
    false,
  );
  for (const sy of [-0.014, 0.014]) {
    addCylinder(
      gold,
      V(0.03, HBC.y + sy, HBC.z),
      V(0.038, HBC.y + sy, HBC.z),
      0.0042,
      0.0042,
      8,
      false,
    );
  }

  // ===== 头管 / 立管 / 下管饰带、头徽 =======================================
  addCylinder(
    mint,
    HTB.clone().addScaledVector(U_HEAD, 0.078),
    HTB.clone().addScaledVector(U_HEAD, 0.102),
    0.0232,
    0.0232,
    20,
    false,
  );
  addCylinder(
    gold,
    HTB.clone().addScaledVector(U_HEAD, -0.003),
    HTB.clone().addScaledVector(U_HEAD, 0.01),
    0.0242,
    0.0242,
    20,
    false,
  );
  addCylinder(
    gold,
    HTB.clone().addScaledVector(U_HEAD, 0.185),
    HTB.clone().addScaledVector(U_HEAD, 0.198),
    0.0242,
    0.0242,
    20,
    false,
  );

  {
    // 头管前方金色椭圆徽章
    const forwardNormal = V(0, -U_HEAD.z, U_HEAD.y);
    const badgeCenter = HTB.clone()
      .addScaledVector(U_HEAD, 0.128)
      .addScaledVector(forwardNormal, 0.0228);
    const badge = new THREE.SphereGeometry(1, 16, 10);
    badge.scale(0.017, 0.024, 0.0042);
    badge.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Z_AXIS, forwardNormal));
    badge.translate(badgeCenter.x, badgeCenter.y, badgeCenter.z);
    gold.push(badge);
  }

  addCylinder(
    mint,
    BBV.clone().addScaledVector(SEAT_U, 0.416),
    BBV.clone().addScaledVector(SEAT_U, 0.444),
    0.0175,
    0.0175,
    18,
    false,
  );
  addCylinder(
    gold,
    BBV.clone().addScaledVector(SEAT_U, 0.502),
    BBV.clone().addScaledVector(SEAT_U, 0.52),
    0.0192,
    0.0192,
    18,
    false,
  );
  addCylinder(
    mint,
    DTF.clone().lerp(DTR, 0.13),
    DTF.clone().lerp(DTR, 0.17),
    0.0203,
    0.0203,
    18,
    false,
  );
  // 五通金色轴承碗
  for (const sx of [-1, 1]) {
    addCylinder(
      gold,
      V(sx * 0.0345, BB.y, BB.z),
      V(sx * 0.0455, BB.y, BB.z),
      0.0245,
      0.0245,
      18,
      false,
    );
  }

  // ===== 座管 / 坐垫滑轨 ====================================================
  addCylinder(graphite, SC, SEAT_POST_TOP, 0.0135, 0.0135, 14, false);
  for (const side of [-1, 1]) {
    addTube(
      metal,
      [
        V(side * 0.021, 0.932, -0.19),
        V(side * 0.021, 0.93, -0.174),
        V(side * 0.021, 0.933, 0.02),
      ],
      0.0032,
      { tubularSegments: 12, radialSegments: 6 },
    );
  }
  addCylinderX(metal, V(0, 0.9295, -0.174), 0.0125, 0.058, 16, false);
  addBox(metal, 0.03, 0.022, 0.046, V(0, 0.926, -0.174));
  // 坐垫侧后方金色铆钉（3 对；贴在坐垫外轮廓上，略突出 1~2mm）
  for (const side of [-1, 1]) {
    addSphere(gold, 0.004, V(side * 0.091, 0.948, -0.155), 10, 8);
    addSphere(gold, 0.004, V(side * 0.078, 0.948, -0.177), 10, 8);
    addSphere(gold, 0.0035, V(side * 0.048, 0.948, -0.194), 10, 8);
  }

  // ===== 挡泥板 + 薄荷中线条 + 金属支撑 =====================================
  addFenderArc(fender, V(0, FWC.y, FWC.z), 0.372, 0.062, -0.5, 2.65, 56);
  addFenderArc(fender, V(0, RWC.y, RWC.z), 0.372, 0.062, 0.55, Math.PI - 0.1, 56);
  addFenderArc(mint, V(0, FWC.y, FWC.z), 0.3735, 0.01, -0.42, 2.49, 56);
  addFenderArc(mint, V(0, RWC.y, RWC.z), 0.3735, 0.01, 0.63, Math.PI - 0.26, 56);
  for (const side of [-1, 1]) {
    addCylinder(
      metal,
      V(side * 0.062, FWC.y, FWC.z),
      V(side * 0.034, 0.2844, 0.9278),
      0.0024,
      0.0024,
      6,
      false,
    );
    addCylinder(
      metal,
      V(side * 0.062, RWC.y, RWC.z),
      V(side * 0.034, 0.2661, -0.9246),
      0.0024,
      0.0024,
      6,
      false,
    );
  }

  // ===== 后货架 ============================================================
  for (const sx of [-0.06, 0.06]) {
    addCylinder(metal, V(sx, 0.775, -0.445), V(sx, 0.775, -0.755), 0.0045, 0.0045, 8, false);
  }
  for (const z of [-0.46, -0.56, -0.66, -0.748]) {
    addCylinder(metal, V(-0.06, 0.775, z), V(0.06, 0.775, z), 0.004, 0.004, 8, false);
  }
  for (const side of [-1, 1]) {
    // 后支撑：后轴 → 货架后端
    addCylinder(
      metal,
      V(side * 0.06, 0.345, -0.562),
      V(side * 0.06, 0.775, -0.725),
      0.0045,
      0.0045,
      8,
      false,
    );
    // 前支撑：后上叉高位 → 货架前端
    addCylinder(
      metal,
      V(side * 0.026, 0.7, -0.205),
      V(side * 0.06, 0.775, -0.46),
      0.0042,
      0.0042,
      8,
      false,
    );
  }
  addCylinder(metal, V(-0.026, 0.7, -0.205), V(0.026, 0.7, -0.205), 0.0032, 0.0032, 8, false);

  // ===== 车灯外壳 + 尾灯外壳 =================================================
  {
    const lamp = new THREE.CylinderGeometry(0.037, 0.033, 0.06, 20, 1, false);
    lamp.rotateX(Math.PI / 2);
    lamp.translate(FRONT_LAMP.x, FRONT_LAMP.y, FRONT_LAMP.z);
    pearl.push(lamp);
    addCylinder(
      graphite,
      HTB.clone().addScaledVector(U_HEAD, 0.07),
      V(0, 0.8, 0.443),
      0.0055,
      0.0055,
      8,
      false,
    );
    const bezel = new THREE.TorusGeometry(0.032, 0.0045, 8, 32);
    bezel.translate(0, FRONT_LAMP.y, 0.501);
    gold.push(bezel);
  }
  {
    const tailBody = new RoundedBoxGeometry(0.05, 0.034, 0.03, 2, 0.006);
    tailBody.translate(TAIL_LAMP.x, TAIL_LAMP.y, TAIL_LAMP.z);
    graphite.push(tailBody);
    addCylinder(metal, V(0, 0.759, -0.772), V(0, 0.775, -0.748), 0.003, 0.003, 6, false);
    const bezel = new THREE.TorusGeometry(0.0165, 0.0032, 6, 24);
    bezel.translate(TAIL_LAMP.x, TAIL_LAMP.y, -0.7935);
    gold.push(bezel);
  }

  // ===== 车铃（左把） =======================================================
  {
    addCylinder(graphite, V(0.105, 1.108, 0.33), V(0.105, 1.126, 0.33), 0.019, 0.018, 16, false);
    const dome = new THREE.SphereGeometry(0.024, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    dome.scale(1, 0.86, 1);
    dome.translate(0.105, 1.126, 0.33);
    gold.push(dome);
    addSphere(gold, 0.0035, V(0.105, 1.147, 0.33), 8, 6);
    addCylinder(gold, V(0.127, 1.13, 0.33), V(0.146, 1.134, 0.338), 0.0025, 0.0025, 6, false);
  }

  // ===== 握把端盖 / 内锁环 / 车把端塞 =======================================
  for (const sign of [1, -1]) {
    const dir = gripDirection(sign);
    const G = sign > 0 ? BIKE.grip.left : BIKE.grip.right;
    const Gv = V(G.x, G.y, G.z);
    addCylinderAlong(gold, Gv.clone().addScaledVector(dir, 0.06), dir, 0.0185, 0.01, 14, false);
    addCylinderAlong(mint, Gv.clone().addScaledVector(dir, -0.062), dir, 0.0136, 0.012, 12, false);
    const pts = makeBarPoints(sign);
    const end = pts[pts.length - 1];
    const endDir = end.clone().sub(pts[pts.length - 2]).normalize();
    addCylinderAlong(gold, end.clone().addScaledVector(endDir, 0.003), endDir, 0.0125, 0.01, 12, false);
  }

  // ===== 轮轴螺母（静态，不随轮转） =========================================
  addCylinder(gold, V(0.06, FWC.y, FWC.z), V(0.072, FWC.y, FWC.z), 0.0115, 0.0115, 12, false);
  addCylinder(gold, V(-0.072, FWC.y, FWC.z), V(-0.06, FWC.y, FWC.z), 0.0115, 0.0115, 12, false);
  addCylinder(gold, V(0.083, RWC.y, RWC.z), V(0.092, RWC.y, RWC.z), 0.0115, 0.0115, 12, false);
  addCylinder(gold, V(-0.072, RWC.y, RWC.z), V(-0.063, RWC.y, RWC.z), 0.0115, 0.0115, 12, false);
}

// ---------------------------------------------------------------------------
// 公开入口
// ---------------------------------------------------------------------------
export function createBike() {
  const group = new THREE.Group();
  group.name = 'bike';

  const materials = createMaterials();

  // ===== 静态合并几何 ========================================================
  const lists = { pearl: [], fender: [], mint: [], graphite: [], metal: [], gold: [] };
  addStaticGeometry(lists);
  const staticFrame = addMergedMesh(group, lists.pearl, materials.frame, 'bikeFrame', true, true);
  const staticFenders = addMergedMesh(group, lists.fender, materials.fender, 'bikeFenders', true, true);
  const staticMint = addMergedMesh(group, lists.mint, materials.mint, 'bikeMintAccents', false, false);
  const staticGraphite = addMergedMesh(
    group,
    lists.graphite,
    materials.graphite,
    'bikeGraphiteParts',
    true,
    false,
  );
  const staticMetal = addMergedMesh(group, lists.metal, materials.metal, 'bikeMetalParts', true, false);
  const staticGold = addMergedMesh(group, lists.gold, materials.gold, 'bikeGoldAccents', false, false);

  // ===== 会动的部件 ==========================================================
  const frontWheel = buildWheel(true, materials);
  const rearWheel = buildWheel(false, materials);
  group.add(frontWheel, rearWheel);

  const crankSet = buildCrankSet(materials);
  group.add(crankSet.group);

  const leftPedal = buildPedal(1, materials);
  const rightPedal = buildPedal(-1, materials);
  group.add(leftPedal, rightPedal);

  const saddle = buildSaddle(materials);
  group.add(saddle.group);

  const gripLeft = buildGrip(1, materials);
  const gripRight = buildGrip(-1, materials);
  group.add(gripLeft, gripRight);

  const chain = buildChain(materials);
  group.add(chain.mesh);

  // ===== 车灯镜片与柔光 ======================================================
  const frontLensParts = [];
  addCylinderZ(frontLensParts, V(FRONT_LAMP.x, FRONT_LAMP.y, 0.5015), 0.0295, 0.006, 24, false);
  const frontLens = addMergedMesh(
    group,
    frontLensParts,
    materials.lensWarm,
    'bikeFrontLampLens',
    false,
    false,
  );

  const tailLensParts = [];
  addCylinderZ(tailLensParts, V(TAIL_LAMP.x, TAIL_LAMP.y, -0.7935), 0.015, 0.006, 20, false);
  const tailLens = addMergedMesh(
    group,
    tailLensParts,
    materials.lensRed,
    'bikeTailLampLens',
    false,
    false,
  );

  const glowTexture = makeRadialGlowTexture(64);

  // 前灯柔光：小而暖的琥珀色光晕，避免在车头变成抢眼的白球。
  const frontGlowMaterial = new THREE.SpriteMaterial({
    name: 'bike-front-lamp-glow',
    map: glowTexture,
    color: 0xff9a3c,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const frontGlow = new THREE.Sprite(frontGlowMaterial);
  frontGlow.name = 'bikeFrontLampGlow';
  frontGlow.position.set(FRONT_LAMP.x, FRONT_LAMP.y, 0.51);
  frontGlow.scale.set(0.17, 0.17, 1);
  frontGlow.renderOrder = 2;
  group.add(frontGlow);

  // 尾灯柔光同样收小，避免与角色/车尾抢视线。
  const tailGlowMaterial = new THREE.SpriteMaterial({
    name: 'bike-tail-lamp-glow',
    map: glowTexture,
    color: 0xff3a20,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const tailGlow = new THREE.Sprite(tailGlowMaterial);
  tailGlow.name = 'bikeTailLampGlow';
  tailGlow.position.set(TAIL_LAMP.x, TAIL_LAMP.y, -0.806);
  tailGlow.scale.set(0.15, 0.15, 1);
  tailGlow.renderOrder = 2;
  group.add(tailGlow);

  // ===== 对外引用 ============================================================
  const anchors = {
    bb: V(BIKE.bb.x, BIKE.bb.y, BIKE.bb.z),
    saddleTop: V(BIKE.saddleTop.x, BIKE.saddleTop.y, BIKE.saddleTop.z),
    handlebarCenter: V(BIKE.handlebarCenter.x, BIKE.handlebarCenter.y, BIKE.handlebarCenter.z),
    gripLeft: V(BIKE.grip.left.x, BIKE.grip.left.y, BIKE.grip.left.z),
    gripRight: V(BIKE.grip.right.x, BIKE.grip.right.y, BIKE.grip.right.z),
    frontWheelCenter: V(
      BIKE.wheelCenters.front.x,
      BIKE.wheelCenters.front.y,
      BIKE.wheelCenters.front.z,
    ),
    rearWheelCenter: V(BIKE.wheelCenters.rear.x, BIKE.wheelCenters.rear.y, BIKE.wheelCenters.rear.z),
    headTubeTop: V(BIKE.headTubeTop.x, BIKE.headTubeTop.y, BIKE.headTubeTop.z),
    steererTop: V(BIKE.steererTop.x, BIKE.steererTop.y, BIKE.steererTop.z),
    frontLamp: V(FRONT_LAMP.x, FRONT_LAMP.y, 0.5045),
    tailLamp: V(TAIL_LAMP.x, TAIL_LAMP.y, -0.7965),
  };

  const parts = {
    static: {
      frame: staticFrame,
      fenders: staticFenders,
      mint: staticMint,
      graphite: staticGraphite,
      metal: staticMetal,
      gold: staticGold,
    },
    materials,
    anchors,
    contact: {
      getPedalCenter,
      getPedalTopCenter,
      getPedalAngle,
      getGripCenter,
    },
    // 车轮（Group：轮胎/轮圈/辐条/花鼓/飞轮全部随 rotation.x 一起转）
    wheels: { front: frontWheel, rear: rearWheel },
    frontWheel,
    rearWheel,
    // 曲柄组（position = BB；rotation.x = crankAngle；牙盘在其内部）
    crankSet: crankSet.group,
    crankArms: crankSet.armsMesh,
    chainring: crankSet.ringMesh,
    crankGold: crankSet.goldMesh,
    chainringTeeth: crankSet.frontTeeth,
    cogTeeth: 16,
    // 脚踏（position 每帧由公式更新，rotation.x 恒为 0，平台保持水平）
    leftPedal,
    rightPedal,
    pedals: { left: leftPedal, right: rightPedal },
    // 坐垫 / 握把（Group 原点严格位于 BIKE.saddleTop / BIKE.grip.*）
    saddle: saddle.group,
    saddleMesh: saddle.mesh,
    leftGrip: gripLeft,
    rightGrip: gripRight,
    grips: { left: gripLeft, right: gripRight },
    // 链条
    chain: chain.mesh,
    chainPath: {
      length: chain.pathLength,
      linkCount: chain.linkCount,
      pitch: chain.pitch,
      chainringRadius: chain.chainringRadius,
      cogRadius: chain.cogRadius,
      chainLineX: chain.chainLineX,
      frontWrapAngle: chain.frontWrapAngle,
      rearWrapAngle: chain.rearWrapAngle,
    },
    lights: { frontLens, frontGlow, tailLens, tailGlow, frontGlowMaterial, tailGlowMaterial },
  };

  group.userData = {
    kind: 'bicycle',
    wheelRadius: BIKE.wheelRadius,
    wheelbase: BIKE.wheelbase,
    crankLength: BIKE.crankLength,
    gearRatio: BIKE.gearRatio,
    saddleTop: BIKE.saddleTop,
    grip: BIKE.grip,
  };

  let disposed = false;

  /**
   * 每帧驱动。
   * @param {number} crankAngle 曲柄角（绕 +X 正角 = 向前踩踏）
   * @param {number} [wheelAngle] 车轮角；默认 crankAngle * gearRatio
   */
  function update(crankAngle = 0, wheelAngle = crankAngle * BIKE.gearRatio) {
    if (disposed) return;

    // 车轮：两轮同角，含轮圈/辐条/花鼓/飞轮
    frontWheel.rotation.x = wheelAngle;
    rearWheel.rotation.x = wheelAngle;

    // 曲柄 + 牙盘（同一 Group）
    crankSet.group.rotation.x = crankAngle;

    // 左右脚踏：严格 180°，平台保持水平
    getPedalCenter(crankAngle, 'left', leftPedal.position);
    getPedalCenter(crankAngle, 'right', rightPedal.position);
    leftPedal.rotation.x = 0;
    rightPedal.rotation.x = 0;

    // 链条相位（视觉传动比 = 牙盘/飞轮半径比 = gearRatio）
    chain.update(crankAngle);

    group.userData.crankAngle = crankAngle;
    group.userData.wheelAngle = wheelAngle;
  }

  /** 运行时统计（用于主场景预算检查 / 回归测试）。 */
  function getStats() {
    let meshes = 0;
    let instancedMeshes = 0;
    let sprites = 0;
    let triangles = 0;
    const geometrySet = new Set();
    const materialSet = new Set();

    group.traverse((object) => {
      if (object.isMesh) {
        meshes++;
        if (object.isInstancedMesh) instancedMeshes++;
        if (object.geometry) {
          geometrySet.add(object.geometry);
          const tri = countTriangles(object.geometry);
          triangles += object.isInstancedMesh ? tri * object.count : tri;
        }
        const mats = Array.isArray(object.material) ? object.material : [object.material];
        for (const mat of mats) {
          if (mat) materialSet.add(mat);
        }
      } else if (object.isSprite) {
        sprites++;
        if (object.material) materialSet.add(object.material);
      }
    });

    return {
      meshes,
      instancedMeshes,
      sprites,
      drawCalls: meshes + sprites,
      triangles,
      geometries: geometrySet.size,
      materials: materialSet.size,
      chainLinks: chain.linkCount,
    };
  }

  /** 释放本 bike 创建的几何、材质、贴图，并从父节点移除。 */
  function dispose() {
    if (disposed) return;
    disposed = true;

    const geometries = new Set();
    const materialsSet = new Set();
    const textures = new Set();

    group.traverse((object) => {
      // 注意：Sprite 使用 three 内部共享几何，不能 dispose。
      if (object.isMesh && object.geometry) geometries.add(object.geometry);

      const mats = object.material
        ? Array.isArray(object.material)
          ? object.material
          : [object.material]
        : [];
      for (const mat of mats) {
        if (!mat) continue;
        materialsSet.add(mat);
        for (const key of Object.keys(mat)) {
          const value = mat[key];
          if (value && value.isTexture) textures.add(value);
        }
      }
    });

    for (const geometry of geometries) geometry.dispose();
    for (const texture of textures) texture.dispose();
    for (const material of materialsSet) material.dispose();

    group.removeFromParent();
  }

  // 初始姿态：曲柄 0°（左踏板上死点），车轮 0°
  update(0, 0);

  return { group, update, parts, dispose, getStats };
}

export { BIKE, getPedalCenter, getPedalTopCenter, getPedalAngle, getGripCenter };
export default createBike;

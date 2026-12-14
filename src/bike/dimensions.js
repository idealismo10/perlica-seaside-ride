/**
 * 佩丽卡 · 海风骑行 —— 自行车尺寸 / 接口常量
 * ---------------------------------------------------------------------------
 * 坐标系：Y 向上，前进方向 +Z，角色左侧 +X，路面 y = 0。
 * 轮心高度 y = 0.34；驱动侧（牙盘 / 链条 / 飞轮）在 +X，也就是默认相机一侧。
 *
 * 所有主场景、角色 IK 需要对齐的数值都从这里取，避免多处硬编码。
 * 2026-12 接口更新（Lead 确认）：
 *   bb         = (0, 0.30, -0.03)
 *   saddleTop  = (0, 0.965, -0.14)
 *   车把中心 ≈ (0, 1.10, 0.36)，握把加高并后掠：
 *   grip.left  = (+0.235, 1.14, 0.22)
 *   grip.right = (-0.235, 1.14, 0.22)
 *
 * 脚踏：曲柄端点（pedal spindle 中心）按公式
 *   left  center = bb + (+pedalSpindleX, +crankLength*cos(crankAngle), +crankLength*sin(crankAngle))
 *   right center = bb + (-pedalSpindleX, +crankLength*cos(crankAngle+PI), +crankLength*sin(crankAngle+PI))
 * 脚踏平台保持水平，其**上表面**（脚底接触点）= 曲柄端点 + (0, pedalTopOffset, 0)。
 * 即 getPedalTopCenter() 的结果就是脚 IK 的目标点（脚底中心）。
 *
 * 角度方向：沿 +Z 前进时，车轮 / 曲柄绕 +X 轴按正角旋转。
 * 主场景需保证 wheelAngle = crankAngle * BIKE.gearRatio（方向相同）。
 *
 * 坐垫：BIKE.saddleTop 是坐垫顶面最宽处（骨盆落点，y=0.965, z=-0.14）；
 * 鞍体从这里向鼻端（+Z）约 0.21m、向尾端（-Z）约 0.06m，座管夹在 z≈-0.174。
 */

const DEG = Math.PI / 180;

const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const along = (base, dir, distance) => add(base, scale(dir, distance));

const WHEEL_RADIUS = 0.34;
const WHEELBASE = 1.12;

// --- 五通 / 曲柄 / 传动 -----------------------------------------------------
const BB = { x: 0, y: 0.30, z: -0.03 };
const CRANK_LENGTH = 0.155;
const CRANK_ARM_X = 0.075; // 曲柄臂中心平面到车架中线的距离
const PEDAL_SPINDLE_X = 0.13; // 脚踏中心（脚中心）的 X
const PEDAL_TOP_OFFSET = 0.015; // 踏板上表面相对曲柄端点的 +Y 偏移
const GEAR_RATIO = 2.7;
const CHAIN_LINE_X = 0.052;
const CHAINRING_RADIUS = 0.086; // 牙盘节圆半径
const COG_RADIUS = CHAINRING_RADIUS / GEAR_RATIO; // 后飞轮节圆半径

// --- 坐垫 -------------------------------------------------------------------
const SADDLE_TOP = { x: 0, y: 0.965, z: -0.14 };
const SADDLE_LENGTH = 0.27;

// --- 车把 / 握把 -------------------------------------------------------------
// 2026-12 第二次接口更新（Lead 确认）：更直立的休闲骑姿，握把上抬 6cm、后掠 8cm。
const GRIP_LEFT = { x: 0.235, y: 1.14, z: 0.22 };
const GRIP_RIGHT = { x: -0.235, y: 1.14, z: 0.22 };
const GRIP_LENGTH = 0.112;
const HANDLEBAR_CENTER = { x: 0, y: 1.1, z: 0.36 };

// --- 车架几何 ---------------------------------------------------------------
// 头管：71°（相对水平面），上端向后倾；沿 +Y 方向的单位向量。
const HEAD_TUBE_ANGLE_DEG = 71;
const HEAD_TUBE_ANGLE = HEAD_TUBE_ANGLE_DEG * DEG;
const HEAD_TUBE_DIR = {
  x: 0,
  y: Math.sin(HEAD_TUBE_ANGLE),
  z: -Math.cos(HEAD_TUBE_ANGLE),
};
const HEAD_TUBE_BOTTOM = { x: 0, y: 0.728, z: 0.385 };
const HEAD_TUBE_LENGTH = 0.195;
const HEAD_TUBE_TOP = along(HEAD_TUBE_BOTTOM, HEAD_TUBE_DIR, HEAD_TUBE_LENGTH);
const STEERER_TOP = along(HEAD_TUBE_BOTTOM, HEAD_TUBE_DIR, 0.278);
const TOP_TUBE_FRONT = along(HEAD_TUBE_BOTTOM, HEAD_TUBE_DIR, 0.163);
const DOWN_TUBE_FRONT = along(HEAD_TUBE_BOTTOM, HEAD_TUBE_DIR, 0.034);
const FORK_CROWN = along(HEAD_TUBE_BOTTOM, HEAD_TUBE_DIR, -0.03);

// 前叉前伸量（前轮心相对转向轴在 y=0.34 处的 +Z 偏移），仅作参考。
const steerAxisZAtAxle =
  HEAD_TUBE_BOTTOM.z +
  ((WHEEL_RADIUS - HEAD_TUBE_BOTTOM.y) * HEAD_TUBE_DIR.z) / HEAD_TUBE_DIR.y;
const FORK_OFFSET = 0.56 - steerAxisZAtAxle;

// 立管：77°（相对水平面），上端向后倾。比常规 73° 更陡，让坐垫能落在 z=-0.14。
const SEAT_TUBE_ANGLE_DEG = 77;
const SEAT_TUBE_ANGLE = SEAT_TUBE_ANGLE_DEG * DEG;
const SEAT_TUBE_DIR = {
  x: 0,
  y: Math.sin(SEAT_TUBE_ANGLE),
  z: -Math.cos(SEAT_TUBE_ANGLE),
};
const SEAT_CLUSTER = along(BB, SEAT_TUBE_DIR, 0.505); // 立管顶端
const SEAT_STAY_TOP = along(BB, SEAT_TUBE_DIR, 0.48); // 后上叉与立管连接高度
const TOP_TUBE_REAR = along(BB, SEAT_TUBE_DIR, 0.49); // 上管后端
const SEAT_POST_TOP = along(BB, SEAT_TUBE_DIR, 0.641); // 座管露出段顶端

// 下管下端落在五通壳体边缘，避免管子穿过 BB 中心。
const _downDx = DOWN_TUBE_FRONT.x - BB.x;
const _downDy = DOWN_TUBE_FRONT.y - BB.y;
const _downDz = DOWN_TUBE_FRONT.z - BB.z;
const _downLen = Math.hypot(_downDx, _downDy, _downDz);
const DOWN_TUBE_REAR = {
  x: BB.x + (_downDx / _downLen) * 0.028,
  y: BB.y + (_downDy / _downLen) * 0.028,
  z: BB.z + (_downDz / _downLen) * 0.028,
};

const BIKE = {
  // --- 必需接口（主场景 / IK 依赖） ---
  wheelRadius: WHEEL_RADIUS,
  wheelCenters: {
    front: { x: 0, y: WHEEL_RADIUS, z: 0.56 },
    rear: { x: 0, y: WHEEL_RADIUS, z: -0.56 },
  },
  bb: { ...BB },
  crankLength: CRANK_LENGTH,
  pedalSpindleX: PEDAL_SPINDLE_X,
  pedalTopOffset: PEDAL_TOP_OFFSET,
  saddleTop: { ...SADDLE_TOP },
  grip: { left: { ...GRIP_LEFT }, right: { ...GRIP_RIGHT } },
  gearRatio: GEAR_RATIO,

  // --- 传动细节 ---
  chainLineX: CHAIN_LINE_X,
  chainringRadius: CHAINRING_RADIUS,
  cogRadius: COG_RADIUS,
  crankArmX: CRANK_ARM_X,
  leftSide: 1, // +X
  driveSide: 1, // +X

  // --- 车轮 / 轮胎参考 ---
  wheelbase: WHEELBASE,
  tireWidth: 0.0524,
  tireTubeRadius: 0.026,

  // --- 坐垫 / 座管 ---
  saddleLength: SADDLE_LENGTH,
  // 坐垫最宽处/骨盆落点严格在 BIKE.saddleTop；鞍体从此处向前 0.21、向后 0.06。
  saddleNoseZ: SADDLE_TOP.z + 0.21, // 约 +0.07
  saddleRearZ: SADDLE_TOP.z - 0.06, // 约 -0.20
  seatPostTop: { ...SEAT_POST_TOP },
  seatCluster: { ...SEAT_CLUSTER },
  seatTubeAngle: SEAT_TUBE_ANGLE,
  seatTubeAngleDegrees: SEAT_TUBE_ANGLE_DEG,
  seatTubeDirection: { ...SEAT_TUBE_DIR },

  // --- 车架关键点 ---
  headTubeAngle: HEAD_TUBE_ANGLE,
  headTubeAngleDegrees: HEAD_TUBE_ANGLE_DEG,
  headTubeDirection: { ...HEAD_TUBE_DIR },
  headTubeLength: HEAD_TUBE_LENGTH,
  headTubeBottom: { ...HEAD_TUBE_BOTTOM },
  headTubeTop: { ...HEAD_TUBE_TOP },
  steererTop: { ...STEERER_TOP },
  topTubeFront: { ...TOP_TUBE_FRONT },
  topTubeRear: { ...TOP_TUBE_REAR },
  topTubeArch: 0.02,
  downTubeFront: { ...DOWN_TUBE_FRONT },
  downTubeRear: { ...DOWN_TUBE_REAR },
  seatStayTop: { ...SEAT_STAY_TOP },
  forkCrown: { ...FORK_CROWN },
  forkOffset: FORK_OFFSET,

  // --- 车把 / 握把 ---
  handlebarCenter: { ...HANDLEBAR_CENTER },
  gripLength: GRIP_LENGTH,
};

// 说明：BIKE 不冻结，方便调试/视觉微调；主场景请把这里当“权威尺寸”只读使用。

/** 归一化 side：'left'/+1 => +1（+X）；'right'/'-1' => -1（-X）。 */
export function sideSign(side) {
  return side === 'right' || side === 'R' || side === -1 || side === '-1' ? -1 : 1;
}

/** 左脚踏角 = crankAngle；右脚踏角 = crankAngle + PI。 */
export function getPedalAngle(crankAngle, side = 'left') {
  return sideSign(side) > 0 ? crankAngle : crankAngle + Math.PI;
}

function writeVec(target, x, y, z) {
  const out = target || {};
  if (typeof out.set === 'function') {
    out.set(x, y, z);
  } else {
    out.x = x;
    out.y = y;
    out.z = z;
  }
  return out;
}

/**
 * 曲柄端点 / 脚踏转轴中心（世界坐标）。
 * @param {number} crankAngle 曲柄角（绕 +X，正角前进）
 * @param {'left'|'right'|1|-1} [side='left']
 * @param {THREE.Vector3|{x:number,y:number,z:number}} [target] 可复用输出对象
 */
export function getPedalCenter(crankAngle, side = 'left', target) {
  const sign = sideSign(side);
  const angle = sign > 0 ? crankAngle : crankAngle + Math.PI;
  const x = sign * BIKE.pedalSpindleX;
  const y = BIKE.bb.y + BIKE.crankLength * Math.cos(angle);
  const z = BIKE.bb.z + BIKE.crankLength * Math.sin(angle);
  return writeVec(target, x, y, z);
}

/**
 * 脚踏**上表面中心** / 脚底接触点（世界坐标）= getPedalCenter() + (0, pedalTopOffset, 0)。
 * 骨骼 IK 的脚 IK 目标建议用这个点（脚底中心）。
 */
export function getPedalTopCenter(crankAngle, side = 'left', target) {
  const sign = sideSign(side);
  const angle = sign > 0 ? crankAngle : crankAngle + Math.PI;
  const x = sign * BIKE.pedalSpindleX;
  const y = BIKE.bb.y + BIKE.crankLength * Math.cos(angle) + BIKE.pedalTopOffset;
  const z = BIKE.bb.z + BIKE.crankLength * Math.sin(angle);
  return writeVec(target, x, y, z);
}

/** 握把中心（静态）：left (+0.235, 1.14, 0.22)，right (-0.235, 1.14, 0.22)。 */
export function getGripCenter(side = 'left') {
  return sideSign(side) > 0 ? BIKE.grip.left : BIKE.grip.right;
}

export { BIKE, WHEEL_RADIUS };
export default BIKE;

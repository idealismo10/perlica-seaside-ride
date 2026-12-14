import * as THREE from 'three';
import { MMDLoader, CCDIKSolver } from 'three-stdlib';

/**
 * Perlica rider rig.
 *
 * The PMX is loaded with three-stdlib's MMDLoader (keeps the model's own
 * materials/toon shading and IK bone metadata). We do NOT use MMDAnimationHelper:
 * the bike is driven by our own crank/wheel state, and the pose is built from
 * scratch every frame so grants never compound.
 *
 * World convention: +Y up, +X rider-left, +Z forward. The bike is stationary at
 * the origin while the road scrolls.
 */

export const MODEL_SCALE = 0.08;

// Rest-pose geometry facts measured from the PMX (in PMX units).
// The lowest vertex weighted to the lower body / waist sits at y=10.9802 and
// z=0.1681; this is what we place on the saddle.
const REST_CROTCH_Y = 10.9802;
const REST_CROTCH_Z = 0.1681;
// Rest ankle height above the ground at scale 1 (PMX units).
const REST_ANKLE_Y = 1.94;

// PMX texture names -> optimized WebP files shipped in public/model/tex.
const TEXTURE_MAP = {
  'T_actor_pelica_face_01_D.png': 'model/tex/face_01.webp',
  'T_actor_pelica_iris_01_D.png': 'model/tex/iris_01.webp',
  'T_actor_pelica_hair_01_D.png': 'model/tex/hair_01.webp',
  'T_actor_pelica_body_01_D.png': 'model/tex/body_01.webp',
  'T_actor_pelica_cloth_01_D.png': 'model/tex/cloth_01.webp',
  'T_actor_pelica_cloth_02_D.png': 'model/tex/cloth_02.webp',
  'T_actor_common_female_emotion_atlas_01_D.png': 'model/tex/emotion_01.webp',
};

const KEEP_MORPHS = ['まばたき', '口角上げ'];
const SIDE = {
  L: { sign: 1, footIk: '左足ＩＫ', ankle: '左足首', shoulder: '左腕', elbow: '左ひじ', wrist: '左手首', thumb: '左親指', fingers: ['左人指', '左中指', '左薬指', '左小指'] },
  R: { sign: -1, footIk: '右足ＩＫ', ankle: '右足首', shoulder: '右腕', elbow: '右ひじ', wrist: '右手首', thumb: '右親指', fingers: ['右人指', '右中指', '右薬指', '右小指'] },
};

const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _xAxis = new THREE.Vector3(1, 0, 0);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);

function worldDirection(fromObj, toObj, out) {
  fromObj.getWorldPosition(_v1);
  toObj.getWorldPosition(_v2);
  return out.copy(_v2).sub(_v1).normalize();
}

function setBoneWorldQuaternion(bone, worldQuat) {
  bone.parent.getWorldQuaternion(_q1);
  _q1.invert();
  bone.quaternion.copy(_q1).multiply(worldQuat);
  bone.updateMatrixWorld(true);
}

function rotateWorldDirection(bone, fromDir, toDir) {
  const delta = new THREE.Quaternion().setFromUnitVectors(fromDir, toDir);
  bone.getWorldQuaternion(_q1);
  const worldQ = delta.multiply(_q1);
  setBoneWorldQuaternion(bone, worldQ);
}

function orthogonalBasis(f, sRaw, out) {
  // out = {f, s, n} with n = f x s, s rebuilt orthogonal to f.
  const fN = out.f.copy(f).normalize();
  const n = out.n.crossVectors(fN, sRaw).normalize();
  out.s.crossVectors(n, fN).normalize();
  return out;
}

/**
 * Load the PMX and return a posed rider rig.
 * @param {{renderer?: THREE.WebGLRenderer, onProgress?: (fraction: number)=>void}} options
 */
export async function loadPerlica({ renderer, onProgress } = {}) {
  const baseHref = document.baseURI;
  const modelUrl = new URL('model/perlica.pmx', baseHref).href;

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (!url || url.startsWith('data:') || url.startsWith('blob:')) return url;
    const clean = url.split('?')[0].split('#')[0];
    const fileName = decodeURIComponent(clean.substring(clean.lastIndexOf('/') + 1));
    const mapped = TEXTURE_MAP[fileName];
    if (mapped) return new URL(mapped, baseHref).href;
    return url;
  });

  const loader = new MMDLoader(manager);
  const mesh = await new Promise((resolve, reject) => {
    loader.load(
      modelUrl,
      resolve,
      (ev) => {
        if (onProgress && ev && ev.total) onProgress(Math.min(1, ev.loaded / ev.total));
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });

  return new PerlicaRider(mesh, { renderer });
}

export class PerlicaRider {
  constructor(mesh, { renderer } = {}) {
    this.mesh = mesh;
    this.group = new THREE.Group();
    this.group.name = 'PerlicaRider';
    this.group.scale.setScalar(MODEL_SCALE);
    this.group.add(mesh);

    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = false;

    // Color maps are sRGB; gradient maps are data. Improve texture filtering and
    // rein in the MMD ambient glow so scene lighting can do its job.
    const maxAniso = renderer ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!material) continue;
      if (material.map) {
        material.map.colorSpace = THREE.SRGBColorSpace;
        material.map.anisotropy = maxAniso;
        material.map.needsUpdate = true;
      }
      if (material.emissive) material.emissive.multiplyScalar(0.28);
      // The source tights texture is dark brown; the reference outfit uses black
      // tights, so tint that one material down without touching anything else.
      if (material.name === '丝袜') material.color.setRGB(0.34, 0.34, 0.39);
      if (material.name === '发') material.color.setRGB(1.04, 0.975, 0.87);
      if (material.name === '肌') material.color.setRGB(1.0, 0.985, 0.96);
      material.toneMapped = true;
    }

    // Keep only the facial morphs we drive. This saves ~35 MB of GPU morph data.
    const rawMorphs = mesh.geometry.morphAttributes.position;
    if (rawMorphs) {
      mesh.geometry.morphAttributes.position = rawMorphs.filter((attr) => KEEP_MORPHS.includes(attr.name));
      mesh.updateMorphTargets();
    }

    this.bones = mesh.skeleton.bones;
    this.boneByName = new Map();
    this.rest = this.bones.map((bone, index) => {
      this.boneByName.set(bone.name, bone);
      return { position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.clone() };
    });

    this.B = {};
    for (const name of [
      'センター', '腰', '下半身', '上半身', '上半身1', '上半身2', '首', '頭',
      '左足', '左ひざ', '左足首', '右足', '右ひざ', '右足首',
      '左肩P', '左肩', '左肩C', '左腕', '左腕捩', '左ひじ', '左手捩', '左手首',
      '右肩P', '右肩', '右肩C', '右腕', '右腕捩', '右ひじ', '右手捩', '右手首',
    ]) {
      this.B[name] = this.boneByName.get(name);
    }

    // Leg IK: only the foot IK controllers. Toe IK is intentionally omitted so
    // the boot stays flat on the pedal.
    const iks = mesh.geometry.userData.MMD.iks;
    this.footIks = iks.filter((ik) => {
      const bone = this.bones[ik.target];
      return bone && /^[左右]足ＩＫ$/.test(bone.name);
    });
    this.footIkBones = {
      L: this.boneByName.get(SIDE.L.footIk),
      R: this.boneByName.get(SIDE.R.footIk),
    };
    // The PMX asks for 40 CCD iterations per leg. 20 is visually identical here
    // (sub-millimetre ankle error) and halves the per-frame solver work.
    for (const ik of this.footIks) ik.iteration = Math.min(ik.iteration || 40, 20);
    this.ikSolver = new CCDIKSolver(mesh, this.footIks);

    this.grantBones = mesh.geometry.userData.MMD.grants || [];
    this.grantBoneSet = new Set(this.grantBones.map((g) => g.index));

    // Rest-pose data for hand orientation and secondary motion.
    this.group.updateMatrixWorld(true);
    this.restWorld = {
      shoulderL: this.B['左腕'].getWorldPosition(new THREE.Vector3()),
      elbowL: this.B['左ひじ'].getWorldPosition(new THREE.Vector3()),
      wristL: this.B['左手首'].getWorldPosition(new THREE.Vector3()),
      shoulderR: this.B['右腕'].getWorldPosition(new THREE.Vector3()),
      elbowR: this.B['右ひじ'].getWorldPosition(new THREE.Vector3()),
      wristR: this.B['右手首'].getWorldPosition(new THREE.Vector3()),
    };
    this.armLength = {
      L: { l1: this.restWorld.shoulderL.distanceTo(this.restWorld.elbowL), l2: this.restWorld.elbowL.distanceTo(this.restWorld.wristL) },
      R: { l1: this.restWorld.shoulderR.distanceTo(this.restWorld.elbowR), l2: this.restWorld.elbowR.distanceTo(this.restWorld.wristR) },
    };

    this.handRestBasis = {
      L: this._handBasis('L'),
      R: this._handBasis('R'),
    };

    // Secondary-motion bones (hair, sleeve frills, ribbons).
    this.hairBones = [];
    this.clothBones = [];
    for (const bone of this.bones) {
      if (bone.name.startsWith('hair_base_')) {
        const kind = /hair_base_Back/.test(bone.name) ? 'back' : /hair_base_Front/.test(bone.name) ? 'front' : 'side';
        this.hairBones.push({ bone, kind, phase: this.hairBones.length * 1.71 });
      } else if (/clothes_spring|beidai_bnd|_c_0[12]_jnt_ctrl|_b_01_jnt_ctrl/.test(bone.name)) {
        this.clothBones.push({ bone, phase: this.clothBones.length * 2.13 });
      }
    }

    // Top-level coat / skirt / ribbon bones hang from the upper torso. Left to
    // their own devices a torso lean pitches the whole skirt backwards; keep the
    // garment plumb and only let it follow a little of the body motion.
    this.skirtRoots = [];
    for (const bone of this.bones) {
      if (!bone.parent || bone.parent.name !== '上半身2') continue;
      if (/^(内裙_0_|外套_0_|qunbai|clothes_ribbon)/.test(bone.name)) this.skirtRoots.push(bone);
    }

    this.morphDict = mesh.morphTargetDictionary || {};
    this.morph = {
      blink: this.morphDict['まばたき'],
      smile: this.morphDict['口角上げ'],
    };

    // Tunable pose parameters. Can be overridden from the lab via URL query.
    this.tuning = {
      lean: 0.31,          // total forward lean of torso, rad
      spineSplit: [0.34, 0.33, 0.33],
      headCompensation: 0.80,
      headYaw: 0.06,       // slight glance toward camera (+X)
      shoulderTwist: 0.016,
      torsoRoll: 0.012,
      bob: 0.085,          // PMX units (~6.8 mm)
      leanBob: 0.012,      // extra pitch oscillation, rad
      seatSink: 0.022,     // metres the hip mesh is allowed to sink into saddle
      ankleForward: 0.052, // ankle sits this far behind the pedal spindle (ball of foot over pedal)
      footPitch: 0.0,      // world pitch of foot (rad)
      gripOffset: { x: -0.012, y: 0.018, z: -0.058 }, // wrist target relative to grip
      pole: { x: 0.75, y: -1.0, z: -0.35 },
      handPitch: 0.22,     // fingers point forward and slightly down
      fingerCurl: [0.42, 0.58, 0.46],
      hairWind: 1.0,
      skirtFollow: 0.12,    // how much torso lean/roll the coat skirt inherits; 0 hangs plumb
      skirtSit: 0.0,        // extra outward/forward flare for sitting on the saddle
      blinkPeriod: 4.4,
    };

    this.ankleHeight = REST_ANKLE_Y * MODEL_SCALE;
    this.crotchY = REST_CROTCH_Y * MODEL_SCALE;
    this.crotchZ = REST_CROTCH_Z * MODEL_SCALE;

    this.lastDiagnostics = { armL: 0, armR: 0, legL: 0, legR: 0 };
    this._pedalTargetL = new THREE.Vector3();
    this._pedalTargetR = new THREE.Vector3();
  }

  _handBasis(side) {
    const cfg = SIDE[side];
    const wrist = this.B[cfg.wrist];
    const index = this.boneByName.get(cfg.fingers[0] + '１');
    const middle = this.boneByName.get(cfg.fingers[1] + '１');
    const pinky = this.boneByName.get(cfg.fingers[3] + '１');
    const f = new THREE.Vector3();
    middle.getWorldPosition(_v1);
    wrist.getWorldPosition(_v2);
    f.subVectors(_v1, _v2).normalize();
    const sRaw = new THREE.Vector3();
    pinky.getWorldPosition(_v1);
    index.getWorldPosition(_v2);
    sRaw.subVectors(_v1, _v2).normalize();
    const basis = { f: f.clone(), s: new THREE.Vector3(), n: new THREE.Vector3() };
    orthogonalBasis(f, sRaw, basis);
    basis.side = side;
    return basis;
  }

  _applyFingerCurl(side) {
    const cfg = SIDE[side];
    const angles = this.tuning.fingerCurl;
    for (const finger of cfg.fingers) {
      for (let seg = 0; seg < 3; seg++) {
        const bone = this.boneByName.get(finger + ['１', '２', '３'][seg]);
        if (!bone) continue;
        const angle = -cfg.sign * angles[seg];
        bone.quaternion.setFromAxisAngle(_zAxis, angle);
      }
    }
    // Thumb: a light inward curl reads better than a flat splayed thumb.
    const thumbRoot = this.boneByName.get(cfg.thumb + '０');
    const thumb1 = this.boneByName.get(cfg.thumb + '１');
    const thumb2 = this.boneByName.get(cfg.thumb + '２');
    if (thumbRoot) thumbRoot.quaternion.setFromAxisAngle(_zAxis, -cfg.sign * 0.18);
    if (thumb1) thumb1.quaternion.setFromAxisAngle(_zAxis, -cfg.sign * 0.28);
    if (thumb2) thumb2.quaternion.setFromAxisAngle(_yAxis, -cfg.sign * 0.35);
  }

  _applyHair(speedNorm, time) {
    const wind = Math.max(0, Math.min(1, speedNorm)) * this.tuning.hairWind;
    for (const { bone, kind, phase } of this.hairBones) {
      const strength = kind === 'back' ? 0.075 : kind === 'side' ? 0.035 : 0.010;
      const sway = Math.sin(time * 3.1 + phase) * 0.018 + Math.sin(time * 1.3 + phase * 0.5) * 0.010;
      bone.quaternion.multiply(_q1.setFromAxisAngle(_xAxis, wind * strength + wind * sway));
      bone.quaternion.multiply(_q2.setFromAxisAngle(_zAxis, wind * sway * 0.7));
    }
    for (const { bone, phase } of this.clothBones) {
      const sway = Math.sin(time * 4.2 + phase) * 0.018 + Math.sin(time * 1.7 + phase * 1.3) * 0.010;
      bone.quaternion.multiply(_q1.setFromAxisAngle(_xAxis, wind * (0.035 + sway)));
      bone.quaternion.multiply(_q2.setFromAxisAngle(_zAxis, wind * sway * 0.9));
    }
  }

  _resetBones() {
    for (let i = 0; i < this.bones.length; i++) {
      const bone = this.bones[i];
      const r = this.rest[i];
      bone.position.copy(r.position);
      bone.quaternion.copy(r.quaternion);
      bone.scale.copy(r.scale);
    }
  }

  _applyGrants() {
    for (const grant of this.grantBones) {
      const bone = this.bones[grant.index];
      const parent = this.bones[grant.parentIndex];
      if (!bone || !parent) continue;
      if (grant.affectRotation) {
        _q1.identity().slerp(parent.quaternion, grant.ratio);
        bone.quaternion.multiply(_q1);
      }
      if (grant.affectPosition && grant.isLocal) {
        bone.position.addScaledVector(parent.position, grant.ratio);
      }
    }
  }

  _resetGrantBones() {
    for (const grant of this.grantBones) {
      const bone = this.bones[grant.index];
      const r = this.rest[grant.index];
      bone.position.copy(r.position);
      bone.quaternion.copy(r.quaternion);
    }
  }

  _setLegTarget(side, pedalTopWorld) {
    const t = side === 'L' ? this._pedalTargetL : this._pedalTargetR;
    t.copy(pedalTopWorld);
    t.y += this.ankleHeight;
    t.z -= this.tuning.ankleForward;
    const ikBone = this.footIkBones[side];
    ikBone.parent.worldToLocal(t); // now t is local to 左足IK親 / 右足IK親
    ikBone.position.copy(t);
  }

  _solveArm(side, gripWorld) {
    const cfg = SIDE[side];
    const shoulder = this.B[cfg.shoulder];
    const elbow = this.B[cfg.elbow];
    const wrist = this.B[cfg.wrist];
    const { l1, l2 } = this.armLength[side];
    const { sign } = cfg;

    const target = new THREE.Vector3().copy(gripWorld);
    target.x += sign * this.tuning.gripOffset.x;
    target.y += this.tuning.gripOffset.y;
    target.z += this.tuning.gripOffset.z;

    shoulder.getWorldPosition(_v1);
    elbow.getWorldPosition(_v2);
    wrist.getWorldPosition(_v3);

    const toTarget = new THREE.Vector3().subVectors(target, _v1);
    let dist = toTarget.length();
    const maxReach = l1 + l2 - 0.002;
    const minReach = Math.abs(l1 - l2) + 0.002;
    dist = Math.max(minReach, Math.min(maxReach, dist));
    toTarget.normalize();

    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const pole = new THREE.Vector3(sign * this.tuning.pole.x, this.tuning.pole.y, this.tuning.pole.z);
    pole.addScaledVector(toTarget, -pole.dot(toTarget));
    if (pole.lengthSq() < 1e-8) pole.set(0, -1, 0).addScaledVector(toTarget, toTarget.y);
    pole.normalize();
    const desiredElbow = _v2.copy(_v1).addScaledVector(toTarget, a).addScaledVector(pole, h).clone();

    // Rotate upper arm so the shoulder->elbow direction points at the solved elbow.
    const currentUpper = new THREE.Vector3().subVectors(elbow.getWorldPosition(_v2), _v1).normalize();
    const desiredUpper = new THREE.Vector3().subVectors(desiredElbow, _v1).normalize();
    rotateWorldDirection(shoulder, currentUpper, desiredUpper);
    shoulder.updateWorldMatrix(false, true);

    // Rotate forearm so the elbow->wrist direction points at the target.
    const ePos = elbow.getWorldPosition(new THREE.Vector3());
    const currentFore = new THREE.Vector3().subVectors(wrist.getWorldPosition(_v2), ePos).normalize();
    const desiredFore = new THREE.Vector3().subVectors(target, ePos).normalize();
    rotateWorldDirection(elbow, currentFore, desiredFore);
    elbow.updateWorldMatrix(false, true);

    // Orient the hand so fingers point forward/down and the palm faces the grip.
    // R = B_desired * B_rest^T maps the rest-pose finger/spread basis onto the
    // desired one (both bases are right-handed).
    const hand = this.B[cfg.wrist];
    const f1 = new THREE.Vector3(0, -this.tuning.handPitch, 1).normalize();
    const s1 = new THREE.Vector3(sign, 0, 0);
    const n1 = new THREE.Vector3().crossVectors(f1, s1).normalize();
    const from = this.handRestBasis[side];
    const restBasis = new THREE.Matrix4().makeBasis(from.f, from.s, from.n).transpose();
    const desiredBasis = new THREE.Matrix4().makeBasis(f1, s1, n1);
    const desired = new THREE.Quaternion().setFromRotationMatrix(desiredBasis.multiply(restBasis));
    setBoneWorldQuaternion(hand, desired);

    return target;
  }

  _setFootOrientation(side) {
    const cfg = SIDE[side];
    const foot = this.B[cfg.ankle];
    const desired = _q2.setFromAxisAngle(_xAxis, this.tuning.footPitch);
    setBoneWorldQuaternion(foot, desired);
  }

  /**
   * Pose and animate the rider.
   * @param {object} state
   * @param {number} state.crankAngle radians (left pedal at angle; right at +PI)
   * @param {number} state.pedalLTopY? unused; use pedalLTop/pedalRTop Vector3
   * @param {THREE.Vector3} state.pedalLTop world position of left pedal platform top
   * @param {THREE.Vector3} state.pedalRTop world position of right pedal platform top
   * @param {THREE.Vector3} state.gripL world position of left grip centre
   * @param {THREE.Vector3} state.gripR world position of right grip centre
   * @param {THREE.Vector3} state.saddleTop world position of saddle top contact
   * @param {number} state.time seconds
   * @param {number} state.speed m/s
   * @param {boolean} [state.paused]
   */
  update(state) {
    const {
      crankAngle = 0,
      pedalLTop,
      pedalRTop,
      gripL,
      gripR,
      saddleTop,
      time = 0,
      speed = 0,
      paused = false,
    } = state || {};
    const T = this.tuning;

    // ---- Restore rest pose -------------------------------------------------
    this._resetBones();

    // ---- Fit the model's seat onto the saddle ------------------------------
    this.group.position.set(
      0,
      saddleTop.y - T.seatSink - this.crotchY,
      saddleTop.z - this.crotchZ + 0.012,
    );

    const bobAngle = crankAngle * 2;
    const bob = paused ? 0 : Math.sin(bobAngle + 0.7) * T.bob;
    const twist = paused ? 0 : Math.sin(crankAngle) * T.shoulderTwist;
    const roll = paused ? 0 : Math.sin(crankAngle + 0.4) * T.torsoRoll;
    const lean = T.lean + (paused ? 0 : Math.sin(bobAngle + 1.3) * T.leanBob);

    // Torso lean distributed over the three spine bones. Hips stay locked.
    const spine = [this.B['上半身'], this.B['上半身1'], this.B['上半身2']];
    for (let i = 0; i < 3; i++) {
      const q = new THREE.Quaternion().setFromAxisAngle(_xAxis, lean * T.spineSplit[i]);
      q.multiply(_q1.setFromAxisAngle(_yAxis, twist * (i === 2 ? 0.7 : 0.15)));
      q.multiply(_q2.setFromAxisAngle(_zAxis, roll * (i === 2 ? 0.6 : 0.2)));
      spine[i].quaternion.copy(q);
    }
    spine[2].position.y += bob;

    // Head stays level and turns very slightly toward the camera/sunset side.
    const neck = this.B['首'];
    const head = this.B['頭'];
    const compensate = lean * T.headCompensation;
    neck.quaternion.setFromAxisAngle(_xAxis, -compensate * 0.42);
    neck.quaternion.multiply(_q1.setFromAxisAngle(_yAxis, T.headYaw * 0.35));
    head.quaternion.setFromAxisAngle(_xAxis, -compensate * 0.58 + (paused ? 0 : Math.sin(bobAngle + 0.2) * 0.008));
    head.quaternion.multiply(_q1.setFromAxisAngle(_yAxis, T.headYaw * 0.65));

    // Keep the coat/skirt hanging from the waist instead of pitching with the
    // torso. Their root positions still follow the waist; the orientation is
    // counter-rotated so the hem stays plumb.
    this.group.updateMatrixWorld(true);
    this.B['上半身2'].getWorldQuaternion(_q1);
    const parentQInv = _q1.clone().invert();
    const skirtQ = new THREE.Quaternion().setFromAxisAngle(_xAxis, lean * T.skirtFollow);
    skirtQ.multiply(_q2.setFromAxisAngle(_yAxis, twist * T.skirtFollow));
    skirtQ.multiply(_q2.setFromAxisAngle(_zAxis, roll * T.skirtFollow));
    for (const bone of this.skirtRoots) {
      bone.quaternion.copy(parentQInv).multiply(skirtQ);
      if (T.skirtSit) {
        const y = bone.position.y;
        // root row is near y=14.2-15; a positive pitch lifts the front hem.
        bone.quaternion.multiply(_q2.setFromAxisAngle(_xAxis, T.skirtSit));
      }
    }

    // Fingers and secondary cloth/hair.
    this._applyFingerCurl('L');
    this._applyFingerCurl('R');
    this._applyHair(speed > 0 ? Math.min(1, speed / 6.5) : 0, time);

    // ---- Exact sculpted pelvis / leg targets ------------------------------
    // Set IK controllers after the group transform is known.
    this.group.updateMatrixWorld(true);
    this._setLegTarget('L', pedalLTop);
    this._setLegTarget('R', pedalRTop);
    this.group.updateMatrixWorld(true);

    // Grants that affect the shoulder chain must be valid before arm IK.
    this._applyGrants();
    this.group.updateMatrixWorld(true);

    // Foot IK (MMD knee angle limits keep the knees bending forward).
    this.ikSolver.update();
    this.group.updateMatrixWorld(true);

    // Solve arms in world space.
    const armTargetL = this._solveArm('L', gripL);
    const armTargetR = this._solveArm('R', gripR);

    // Feet flat on the pedals, then re-run grants so D-bones follow the posed legs.
    this._setFootOrientation('L');
    this._setFootOrientation('R');

    this._resetGrantBones();
    this._applyGrants();
    this.group.updateMatrixWorld(true);

    // ---- Facial expression -------------------------------------------------
    if (this.mesh.morphTargetInfluences) {
      const period = T.blinkPeriod;
      const bt = time % period;
      const blink = bt < 0.16 ? Math.sin((bt / 0.16) * Math.PI) : 0;
      if (this.morph.blink !== undefined) this.mesh.morphTargetInfluences[this.morph.blink] = blink;
      if (this.morph.smile !== undefined) this.mesh.morphTargetInfluences[this.morph.smile] = 0.20;
    }

    // ---- Diagnostics (used by lab overlay) --------------------------------
    const wristL = this.B['左手首'].getWorldPosition(new THREE.Vector3());
    const wristR = this.B['右手首'].getWorldPosition(new THREE.Vector3());
    const ankleL = this.B['左足首'].getWorldPosition(new THREE.Vector3());
    const ankleR = this.B['右足首'].getWorldPosition(new THREE.Vector3());
    const tL = this.footIkBones.L.getWorldPosition(new THREE.Vector3());
    const tR = this.footIkBones.R.getWorldPosition(new THREE.Vector3());
    this.lastDiagnostics = {
      armL: wristL.distanceTo(armTargetL),
      armR: wristR.distanceTo(armTargetR),
      legL: ankleL.distanceTo(tL),
      legR: ankleR.distanceTo(tR),
      wristL, wristR, ankleL, ankleR,
      shoulderL: this.B['左腕'].getWorldPosition(new THREE.Vector3()),
      shoulderR: this.B['右腕'].getWorldPosition(new THREE.Vector3()),
      pelvis: this.B['下半身'].getWorldPosition(new THREE.Vector3()),
    };
  }
}

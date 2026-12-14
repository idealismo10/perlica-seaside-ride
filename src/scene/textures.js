/**
 * textures.js — 全部程序化 CanvasTexture（无外部图片 / CDN）。
 *
 * 贴图尺寸刻意克制，适合移动端：
 *   - 路面沥青 + 车道线：512 × 1024（纵向循环 12m）
 *   - 主云带：2048 × 512，轻薄高层云：1024 × 256
 *   - 草地 / 岩石：各 512 × 512
 *   - 光晕：128 × 128；路桩：64 × 128
 */

import * as THREE from 'three';
import { createRng } from './utils.js';
import { SCENE, PALETTE } from './constants.js';

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('createEnvironment: 2D canvas context unavailable');
  return { canvas, ctx };
}

function finalizeTexture(canvas, { anisotropy = 4, wrapS = THREE.RepeatWrapping, wrapT = THREE.RepeatWrapping } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = wrapS;
  texture.wrapT = wrapT;
  texture.anisotropy = Math.max(1, anisotropy);
  texture.needsUpdate = true;
  return texture;
}

/* ------------------------------------------------------------------ */
/* 路面：沥青 + 路肩 + 车道线                                          */
/* ------------------------------------------------------------------ */

export function createAsphaltTexture(anisotropy = 4) {
  const w = 512;
  const h = 1024;
  const { canvas, ctx } = makeCanvas(w, h);
  const rng = createRng(20240613);
  const pxPerM = w / SCENE.corridorWidth; // 56.9 px / m
  const X = (x) => (x - SCENE.roadXMin) * pxPerM;
  const roadLeft = X(-SCENE.laneWidth); // -3.5m
  const roadRight = X(SCENE.laneWidth); // +3.5m

  // 沥青底色
  ctx.fillStyle = PALETTE.asphalt;
  ctx.fillRect(0, 0, w, h);

  // 沥青大块明暗
  for (let i = 0; i < 60; i++) {
    const cx = rng() * w;
    const cy = rng() * h;
    const r = 30 + rng() * 150;
    const light = rng() > 0.45;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, light ? 'rgba(94,86,92,0.16)' : 'rgba(6,6,12,0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // 两侧碎石路肩（沥青之外各 1m）
  ctx.fillStyle = PALETTE.shoulder;
  ctx.fillRect(0, 0, roadLeft - 0.5, h);
  ctx.fillRect(roadRight + 0.5, 0, w - roadRight, h);
  for (let i = 0; i < 1800; i++) {
    const leftSide = rng() > 0.5;
    const x = leftSide ? rng() * (roadLeft - 1) : roadRight + 1 + rng() * (w - roadRight - 1);
    const y = rng() * h;
    const v = rng();
    ctx.fillStyle = v > 0.5
      ? `rgba(255,235,215,${0.05 + rng() * 0.1})`
      : `rgba(10,8,10,${0.06 + rng() * 0.12})`;
    const s = 0.7 + rng() * 2.2;
    ctx.fillRect(x, y, s, s);
  }

  // 沥青与路肩之间的排水沟暗线
  ctx.fillStyle = 'rgba(12,10,14,0.75)';
  ctx.fillRect(roadLeft - 2, 0, 4, h);
  ctx.fillRect(roadRight - 2, 0, 4, h);

  // 轮迹（仅在车道内）
  ctx.save();
  ctx.beginPath();
  ctx.rect(roadLeft, 0, roadRight - roadLeft, h);
  ctx.clip();
  for (const xm of [-2.55, -0.95, 0.95, 2.55]) {
    const cx = X(xm);
    const g = ctx.createLinearGradient(cx - 22, 0, cx + 22, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.15)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 22, 0, 44, h);
  }
  ctx.restore();

  // 沥青颗粒
  for (let i = 0; i < 9000; i++) {
    const x = roadLeft + rng() * (roadRight - roadLeft);
    const y = rng() * h;
    const v = rng();
    ctx.fillStyle = v > 0.5
      ? `rgba(255,240,225,${0.03 + rng() * 0.05})`
      : `rgba(0,0,0,${0.05 + rng() * 0.08})`;
    const s = 0.6 + rng() * 1.8;
    ctx.fillRect(x, y, s, s);
  }

  // 几条裂缝
  ctx.strokeStyle = 'rgba(8,8,10,0.34)';
  ctx.lineWidth = 1;
  for (let c = 0; c < 5; c++) {
    let x = X(-3.2) + rng() * (X(3.2) - X(-3.2));
    let y = rng() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 9; k++) {
      x += (rng() - 0.5) * 24;
      y += 10 + rng() * 30;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // 两侧白色实线（x = ±3.25m）
  ctx.fillStyle = 'rgba(240,233,216,0.90)';
  for (const xm of [-3.25, 3.25]) {
    ctx.fillRect(X(xm) - 3.4, 0, 6.8, h);
  }

  // 中央虚线：一个 12m 周期里 4m 实线 + 8m 空隙
  const dashLen = h * (4 / SCENE.roadTileLength);
  ctx.fillStyle = 'rgba(236,214,166,0.92)';
  ctx.fillRect(X(0) - 4, 0, 8, dashLen);

  // 整体磨损（覆盖车道线，降低“新刷”感）
  for (let i = 0; i < 1600; i++) {
    const x = rng() * w;
    const y = rng() * h;
    ctx.fillStyle = rng() > 0.5
      ? `rgba(255,240,225,${0.015 + rng() * 0.03})`
      : `rgba(0,0,0,${0.02 + rng() * 0.05})`;
    const s = 0.8 + rng() * 2.4;
    ctx.fillRect(x, y, s, s);
  }

  const texture = finalizeTexture(canvas, {
    anisotropy,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.RepeatWrapping,
  });
  return texture;
}

/* ------------------------------------------------------------------ */
/* 路桩（白色桩体 + 黑色顶带 + 琥珀反光片）                             */
/* ------------------------------------------------------------------ */

export function createDelineatorTexture(anisotropy = 2) {
  const { canvas, ctx } = makeCanvas(64, 128);
  const rng = createRng(4401);
  ctx.fillStyle = '#e9e3d6';
  ctx.fillRect(0, 0, 64, 128);
  // 轻微脏污
  ctx.fillStyle = 'rgba(110,95,80,0.18)';
  for (let i = 0; i < 60; i++) {
    ctx.fillRect(rng() * 64, rng() * 128, 2, 3);
  }
  // 顶部黑带
  ctx.fillStyle = '#26232c';
  ctx.fillRect(0, 0, 64, 24);
  // 琥珀反光片
  ctx.fillStyle = '#ff9a3c';
  ctx.fillRect(16, 38, 32, 24);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(16, 38, 32, 5);
  // 底部暗带
  ctx.fillStyle = 'rgba(35,32,40,0.75)';
  ctx.fillRect(0, 108, 64, 20);
  return finalizeTexture(canvas, {
    anisotropy,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
}

/* ------------------------------------------------------------------ */
/* 草地（可平铺）                                                      */
/* ------------------------------------------------------------------ */

export function createGrassTexture(anisotropy = 4) {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = createRng(77123);
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, 0, size, size);

  const palette = ['#4a5a31', '#5d6d3c', '#6d7a45', '#7d7a4a', '#3f4d2c', '#8a8050'];
  const blob = (x, y, r, color, alpha) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        const cx = x + dx;
        const cy = y + dy;
        if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  };

  for (let i = 0; i < 80; i++) {
    blob(rng() * size, rng() * size, 20 + rng() * 90, palette[Math.floor(rng() * palette.length)], 0.32);
  }

  // 草叶短笔触
  for (let i = 0; i < 2400; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 2 + rng() * 6;
    const tilt = (rng() - 0.5) * 2.2;
    ctx.strokeStyle = rng() > 0.45
      ? `rgba(165,175,105,${0.18 + rng() * 0.25})`
      : `rgba(35,48,25,${0.18 + rng() * 0.25})`;
    ctx.lineWidth = 0.8 + rng() * 1.1;
    for (const dx of [0, -size, size]) {
      for (const dy of [0, -size, size]) {
        const cx = x + dx;
        const cy = y + dy;
        if (cx < -8 || cx > size + 8 || cy < -8 || cy > size + 8) continue;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + tilt * len * 0.5, cy - len);
        ctx.stroke();
      }
    }
  }

  return finalizeTexture(canvas, { anisotropy });
}

/* ------------------------------------------------------------------ */
/* 悬崖岩石（水平层理 + 裂缝；纵向随距离滚动）                          */
/* ------------------------------------------------------------------ */

export function createRockTexture(anisotropy = 4) {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const rng = createRng(55119);
  ctx.fillStyle = PALETTE.rock;
  ctx.fillRect(0, 0, size, size);

  // 明暗岩层（画布 y 方向不断平铺；沿 z 滚动）
  const strata = ['#8c7064', '#6d5850', '#9a7d6c', '#57464e', '#7e6459', '#a58a74'];
  for (let i = 0; i < 46; i++) {
    const y = rng() * size;
    const thick = 2 + rng() * 16;
    const alpha = 0.10 + rng() * 0.16;
    ctx.fillStyle = strata[Math.floor(rng() * strata.length)];
    ctx.globalAlpha = alpha;
    for (const dy of [-size, 0, size]) {
      const cy = y + dy;
      if (cy + thick < 0 || cy - 10 > size) continue;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      for (let x = 0; x <= size; x += 32) {
        ctx.lineTo(x, cy + Math.sin((x + i * 37) * 0.02) * 5);
      }
      ctx.lineTo(size, cy + thick);
      for (let x = size; x >= 0; x -= 32) {
        ctx.lineTo(x, cy + thick + Math.sin((x + i * 37) * 0.02) * 5);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // 纵向裂缝
  ctx.strokeStyle = 'rgba(18,12,16,0.35)';
  ctx.lineWidth = 1.2;
  for (let c = 0; c < 26; c++) {
    let x = rng() * size;
    const startY = rng() * size;
    let y = startY;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 10; k++) {
      x += (rng() - 0.5) * 12;
      y += 6 + rng() * 18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    // 跨越上下边界时补一段，保持平铺
    if (startY + 100 > size) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rng() - 0.5) * 8, 40);
      ctx.stroke();
    }
  }

  // 细颗粒 / 高光
  for (let i = 0; i < 4200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.5
      ? `rgba(255,225,200,${0.03 + rng() * 0.07})`
      : `rgba(12,8,14,${0.05 + rng() * 0.1})`;
    const s = 0.8 + rng() * 2.2;
    ctx.fillRect(x, y, s, s);
  }

  return finalizeTexture(canvas, {
    anisotropy,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.RepeatWrapping,
  });
}

/* ------------------------------------------------------------------ */
/* 云带（alpha 通道为云形，RGB 亮度区分云腹；颜色由天空 Shader 染色）     */
/* ------------------------------------------------------------------ */

function softEllipse(ctx, width, x, y, rx, ry, alpha, luma = 255) {
  if (ry <= 0 || rx <= 0) return;
  for (const dx of [-width, 0, width]) {
    const cx = x + dx;
    if (cx + rx < 0 || cx - rx > width) continue;
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(${luma},${luma},${luma},${alpha})`);
    g.addColorStop(0.55, `rgba(${luma},${luma},${luma},${alpha * 0.5})`);
    g.addColorStop(1, `rgba(${luma},${luma},${luma},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawCloudBand(ctx, width, height, rng, band) {
  for (let i = 0; i < band.count; i++) {
    const cx = ((i + rng() * 0.68) / band.count) * width;
    const cy = band.y * height + (rng() - 0.5) * band.spread * height;
    const clusterW = width * band.width * (0.72 + rng() * 0.56);
    const puffs = 7 + Math.floor(rng() * 5);
    for (let p = 0; p < puffs; p++) {
      const t = (p + 0.5) / puffs - 0.5;
      const px = cx + t * clusterW + (rng() - 0.5) * clusterW * 0.1;
      const arc = Math.sin((t + 0.5) * Math.PI);
      const py = cy - arc * band.thick * height * 0.35 + (rng() - 0.5) * band.thick * height * 0.6;
      const rx = clusterW * (0.13 + rng() * 0.15);
      const ry = Math.max(3, band.thick * height * (0.65 + rng() * 0.7) * (0.6 + arc * 0.6));
      // 云腹（偏暗，着色器里只会更暗一点）
      softEllipse(ctx, width, px, py + ry * 0.42, rx, ry * 0.9, band.alpha * 0.72, 156);
      // 云体（亮）
      softEllipse(ctx, width, px, py, rx * 0.94, ry, band.alpha, 255);
    }
  }
}

/**
 * @param {{width?:number,height?:number,variant?:'stratus'|'wisps',anisotropy?:number}} options
 */
export function createCloudTexture({
  width = 2048,
  height = 512,
  variant = 'stratus',
  anisotropy = 4,
} = {}) {
  const { canvas, ctx } = makeCanvas(width, height);
  const rng = createRng(variant === 'stratus' ? 4177 : 8951);
  ctx.clearRect(0, 0, width, height);

  if (variant === 'stratus') {
    // 实机反馈：首版云团太密，叠成一整片“奶油薄纱”，看不到云带。
    // 现在减少每层团数、收窄团宽、抬高单团 alpha，留出天空的紫蓝间隙。
    // 云带整体下移一点：竖屏默认机位的可见天空只有约 0~13° 仰角，
    // 原来最上面两条云在 15~16° 容易被裁掉；下移后 4°~13° 内能稳定看到 3 条。
    const bands = [
      { y: 0.46, spread: 0.04, count: 4, width: 0.14, thick: 0.018, alpha: 0.18 },
      { y: 0.58, spread: 0.045, count: 5, width: 0.14, thick: 0.022, alpha: 0.23 },
      { y: 0.69, spread: 0.05, count: 5, width: 0.15, thick: 0.026, alpha: 0.26 },
      { y: 0.80, spread: 0.04, count: 6, width: 0.12, thick: 0.028, alpha: 0.22 },
    ];
    for (const band of bands) drawCloudBand(ctx, width, height, rng, band);
  } else {
    // 高层薄云：更细、更长、更稀疏
    const bands = [
      { y: 0.30, spread: 0.035, count: 3, width: 0.26, thick: 0.011, alpha: 0.14 },
      { y: 0.45, spread: 0.04, count: 3, width: 0.28, thick: 0.012, alpha: 0.16 },
      { y: 0.59, spread: 0.04, count: 3, width: 0.26, thick: 0.013, alpha: 0.12 },
    ];
    for (const band of bands) drawCloudBand(ctx, width, height, rng, band);
  }

  // 靠近海平线（画布底部）的云逐渐消失，避免云贴到海面
  ctx.globalCompositeOperation = 'destination-out';
  const fade = ctx.createLinearGradient(0, height * 0.86, 0, height);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,0.92)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, height * 0.86, width, height * 0.14);
  ctx.globalCompositeOperation = 'source-over';

  return finalizeTexture(canvas, {
    anisotropy,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
}

/* ------------------------------------------------------------------ */
/* 径向光晕（路灯 / 灯塔 / 光尘共用）                                   */
/* ------------------------------------------------------------------ */

export function createGlowTexture(size = 128, anisotropy = 1) {
  const { canvas, ctx } = makeCanvas(size, size);
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.16, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.38, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.68, 'rgba(255,255,255,0.12)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = finalizeTexture(canvas, {
    anisotropy,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
  return texture;
}

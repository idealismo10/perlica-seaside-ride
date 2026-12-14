/**
 * sky.js — 夕阳渐变天空 + 太阳圆盘/光晕 + 两层 CanvasTexture 云带。
 *
 * 性能：
 *   - 天空是 1 个背面球 + 1 个 ShaderMaterial；太阳、光晕、晚霞全部在片元里。
 *   - 云是 2 个开口圆筒（2048×512 / 1024×256 贴图），不是体积云/后处理。
 *   - 两者都把投影后的 z 强制压到远裁剪面、不写深度，避免主相机 far 不够时被切掉。
 */

import {
  BackSide,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import { PALETTE, SCENE } from './constants.js';
import { createCloudTexture } from './textures.js';

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;

  void main() {
    vDir = normalize(position);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    // 始终贴在远裁剪面上；配合 depthTest:false 保证天空一定在最后面。
    gl_Position.z = gl_Position.w;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizonWarm;
  uniform vec3 uHorizonCool;
  uniform vec3 uSunColor;
  uniform vec3 uSunGlow;
  uniform vec3 uFogColor;
  uniform float uSunSize;

  varying vec3 vDir;

  void main() {
    vec3 dir = normalize(vDir);
    float h = max(dir.y, 0.0);

    // 太阳方位（水平面内的夹角余弦），用于让晚霞集中朝向落日一侧
    vec2 fdir = dir.xz;
    vec2 sunFlat = uSunDir.xz;
    float flen = length(fdir);
    float slen = length(sunFlat);
    vec2 fdirN = flen > 0.0001 ? fdir / flen : vec2(0.0, -1.0);
    vec2 sunN = slen > 0.0001 ? sunFlat / slen : vec2(0.0, -1.0);
    float az = clamp(dot(fdirN, sunN), -1.0, 1.0);
    float sunward = smoothstep(-0.25, 1.0, az);

    vec3 horizon = mix(uHorizonCool, uHorizonWarm, sunward);
    // 竖屏默认机位能看到的仰角只有 0~14°：把紫/蓝过渡压到低空，
    // 否则紫色要等到 20°+ 才出现，画面里就只剩一片被晒白的暖色。
    vec3 col = mix(horizon, uMid, smoothstep(0.0, 0.16, h));
    col = mix(col, uZenith, smoothstep(0.10, 0.42, h));

    // 只有最贴近海平线的一窄条混入雾色（55%），避免整片地平线变成奶油粉
    float haze = 1.0 - smoothstep(0.0, 0.035, h);
    col = mix(col, uFogColor, haze * 0.55);

    // 落日方向贴地的暖色辉光（实机反馈：原来 0.42 过强，压到 0.16）
    float glow = pow(max(az, 0.0), 6.0) * (1.0 - smoothstep(0.0, 0.26, h));
    col += uSunGlow * glow * 0.16;

    // 落日光晕（多级指数；整体比首版弱约 4~5 倍，避免圆盘周围糊成白块）
    float sd = clamp(dot(dir, uSunDir), 0.0, 1.0);
    col += uSunColor * (pow(sd, 16.0) * 0.055 + pow(sd, 100.0) * 0.10 + pow(sd, 1200.0) * 0.22);

    // 太阳圆盘（约 1.4° 半径）；亮度从 5.5 降到 1.9，保持暖黄而不是纯白
    float cosR = cos(uSunSize);
    float disc = smoothstep(cosR, cosR + 0.0002, sd);
    col = mix(col, uSunColor * 1.9, disc);

    // 轻微抖动，减轻渐变色带
    float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    col += vec3(dither);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const CLOUD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_Position.z = gl_Position.w;
  }
`;

const CLOUD_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uShadowColor;
  uniform vec3 uLitColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uOpacity;
  uniform float uBrightness;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vec4 texel = texture2D(uMap, vUv);
    if (texel.a < 0.004) discard;

    vec3 hdir = normalize(vec3(vWorldPos.x, 0.0, vWorldPos.z));
    vec3 sdir = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
    float sunAz = clamp(dot(hdir, sdir), 0.0, 1.0);
    float lit = pow(sunAz, 2.0);

    vec3 col = mix(uShadowColor, uLitColor, lit);
    // 同时参考纹理 alpha，避免某些 GPU 上半透明 Canvas 的 RGB 被预乘后偏暗。
    // 提高对比（暗部更暗、云芯更亮）而不是整体抬亮：云带更清楚但不回退成奶油白。
    col *= uBrightness * (0.38 + max(texel.r, texel.a) * 0.90);
    col += uSunColor * pow(sunAz, 8.0) * texel.a * 0.18;

    gl_FragColor = vec4(col, texel.a * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function makeCloudLayer({
  radius,
  height,
  centerY,
  texture,
  renderOrder,
  opacity,
  sunDir,
}) {
  const geometry = new CylinderGeometry(radius, radius, height, 64, 1, true);
  const material = new ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uShadowColor: { value: new Color(PALETTE.cloudShadow) },
      uLitColor: { value: new Color(PALETTE.cloudLit) },
      uSunColor: { value: new Color(PALETTE.cloudGlow) },
      uSunDir: { value: sunDir },
      uOpacity: { value: opacity },
      uBrightness: { value: 1.0 },
    },
    vertexShader: CLOUD_VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: BackSide,
    fog: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.y = centerY;
  mesh.renderOrder = renderOrder;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * @param {{anisotropy?:number, sunDirection?:import('three').Vector3, fogColor?:string|Color}} options
 * @returns {{group: Group, update: Function, setQuality: Function}}
 */
export function buildSky({ anisotropy = 4, sunDirection, fogColor = SCENE.fog.color } = {}) {
  const group = new Group();
  group.name = 'Sky';

  const sunDir = sunDirection ? sunDirection.clone().normalize() : null;
  if (!sunDir) throw new Error('buildSky: sunDirection is required');

  const fogCol = fogColor instanceof Color ? fogColor : new Color(fogColor);

  const skyMaterial = new ShaderMaterial({
    uniforms: {
      uSunDir: { value: sunDir },
      uZenith: { value: new Color(PALETTE.skyZenith) },
      uMid: { value: new Color(PALETTE.skyMid) },
      uHorizonWarm: { value: new Color(PALETTE.skyHorizonWarm) },
      uHorizonCool: { value: new Color(PALETTE.skyHorizonCool) },
      uSunColor: { value: new Color(PALETTE.sunCore) },
      uSunGlow: { value: new Color(PALETTE.sunGlow) },
      uFogColor: { value: fogCol.clone() },
      uSunSize: { value: 0.024 },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });

  const skyDome = new Mesh(new SphereGeometry(400, 32, 18), skyMaterial);
  skyDome.name = 'SkyDome';
  skyDome.renderOrder = -1000;
  skyDome.frustumCulled = false;
  skyDome.matrixAutoUpdate = false;
  group.add(skyDome);

  // 主云带（2048×512）
  const mainTexture = createCloudTexture({
    width: 2048,
    height: 512,
    variant: 'stratus',
    anisotropy,
  });
  const mainClouds = makeCloudLayer({
    radius: 460,
    height: 222,
    centerY: 101,
    texture: mainTexture,
    renderOrder: -900,
    opacity: 0.66,
    sunDir,
  });
  mainClouds.name = 'CloudLayerMain';
  group.add(mainClouds);

  // 高层薄云（1024×256）
  const highTexture = createCloudTexture({
    width: 1024,
    height: 256,
    variant: 'wisps',
    anisotropy: Math.min(anisotropy, 2),
  });
  const highClouds = makeCloudLayer({
    radius: 432,
    height: 214,
    centerY: 97,
    texture: highTexture,
    renderOrder: -890,
    opacity: 0.5,
    sunDir,
  });
  highClouds.name = 'CloudLayerHigh';
  group.add(highClouds);

  function update({ ambientTime = 0 } = {}) {
    // 高空云缓慢漂移（约 8~15 分钟转一圈，避免喧宾夺主）
    mainClouds.rotation.y = ambientTime * 0.0024;
    highClouds.rotation.y = -ambientTime * 0.0032 + 0.7;
  }

  function setQuality(quality) {
    // 低画质：去掉一层半透明大面片，减少 alpha 填充
    highClouds.visible = quality !== 'low';
  }

  /** 与主场景的指数雾保持同步（天空只关心颜色）。 */
  function setFog(color) {
    skyMaterial.uniforms.uFogColor.value.copy(color);
  }

  update({ ambientTime: 0 });

  return { group, update, setQuality, setFog };
}

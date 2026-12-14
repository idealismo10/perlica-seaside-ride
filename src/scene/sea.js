/**
 * sea.js — 动态海面（1 个 ShaderMaterial 平面）。
 *
 * 包含：
 *   - 顶点波浪 + 片元法线扰动（近岸强、远处弱）
 *   - 菲涅尔天空反射、太阳高光、朝落日方向的暖色反光带
 *   - 近岸泡沫 / 浪花带 / 崖脚白沫
 *   - 与场景一致的指数雾（手动混合，保证与其它材质观感统一）
 *
 * 海面 y = SCENE.seaLevel = -4；仅覆盖 -X 侧，岸线约在 x = SCENE.shoreX。
 * 海面本身不随 distance 滚动（是“大环境”），波浪用 ambientTime 动画。
 * 自定义 ShaderMaterial 在末尾做了 tone mapping + 输出色彩空间转换。
 */

import {
  Color,
  FrontSide,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { PALETTE, SCENE } from './constants.js';

const SEA_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uWaveAmp;

  varying vec3 vWorldPos;

  void main() {
    vec3 p = position;
    float t = uTime;
    float nearShore = smoothstep(-140.0, -12.0, p.x);
    float amp = mix(0.06, 1.0, nearShore) * uWaveAmp;

    float w1 = sin(p.x * 0.16 + p.z * 0.10 + t * 0.9);
    float w2 = sin(p.z * 0.23 - t * 0.7 + p.x * 0.05);
    float w3 = sin((p.x + p.z) * 0.35 + t * 1.3);
    p.y += (w1 * 0.55 + w2 * 0.35 + w3 * 0.18) * amp * 0.35;

    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SEA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uDetail;
  uniform float uWaveAmp;
  uniform float uShoreX;
  uniform float uFogDensity;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uPathColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uFoamColor;
  uniform vec3 uFogColor;

  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec3 wp = vWorldPos;
    float t = uTime;
    float camDist = length(wp - cameraPosition);

    // 与顶点位移一致的大波法线（解析导数）
    float nearShore = smoothstep(-140.0, -12.0, wp.x);
    float amp = mix(0.06, 1.0, nearShore) * uWaveAmp * 0.35;
    float c1 = cos(wp.x * 0.16 + wp.z * 0.10 + t * 0.9);
    float c2 = cos(wp.z * 0.23 - t * 0.7 + wp.x * 0.05);
    float c3 = cos((wp.x + wp.z) * 0.35 + t * 1.3);
    float gx = amp * (0.16 * 0.55 * c1 + 0.05 * 0.35 * c2 + 0.35 * 0.18 * c3);
    float gz = amp * (0.10 * 0.55 * c1 + 0.23 * 0.35 * c2 + 0.35 * 0.18 * c3);

    // 细碎波纹（远处衰减；low 档跳过这两次噪声采样）
    float rippleFade = clamp(1.0 - camDist * 0.0035, 0.15, 1.0) * uDetail;
    vec2 nuv = wp.xz;
    float n1 = 0.5;
    float n2 = 0.5;
    if (uDetail > 0.5) {
      n1 = vnoise(nuv * 1.7 + vec2(t * 0.33, t * 0.21));
      n2 = vnoise(nuv * 1.9 + vec2(-t * 0.27, t * 0.29) + 13.7);
      gx += (n1 - 0.5) * 0.32 * rippleFade;
      gz += (n2 - 0.5) * 0.32 * rippleFade;
    }

    vec3 N = normalize(vec3(-gx, 1.0, -gz));
    vec3 V = normalize(cameraPosition - wp);
    float ndv = max(dot(N, V), 0.0);
    // 降低菲涅尔上限：最坏也只反射 65% 天空，避免整片海变亮粉
    float fres = 0.035 + 0.62 * pow(1.0 - ndv, 5.0);

    // 太阳与视线在水平面上的方位关系（用于晚霞色调和反光带）
    vec2 flatToFrag = wp.xz - cameraPosition.xz;
    float fragLen = length(flatToFrag);
    vec2 sunXZ = normalize(uSunDir.xz);
    vec2 fragDir = fragLen > 0.0001 ? flatToFrag / fragLen : sunXZ;
    float azMatch = dot(fragDir, sunXZ);

    vec3 base = mix(uDeepColor, uShallowColor, smoothstep(-90.0, -9.0, wp.x) * 0.55);
    vec3 R = reflect(-V, N);
    // 反射天空：整体偏青蓝，只有朝落日方位、且接近海平线时才带珊瑚暖色
    float azimuthWarm = smoothstep(-0.5, 1.0, azMatch);
    vec3 skyRefl = mix(
      uShallowColor * 0.8,
      uHorizonColor,
      smoothstep(0.0, 0.38, R.y) * (0.35 + 0.65 * azimuthWarm)
    );
    vec3 col = mix(base, skyRefl, clamp(fres, 0.0, 1.0));

    // 太阳高光（收敛：首版 2.2 的亮斑会形成一片白粉色碎闪）
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 0.0);
    float spec = pow(nh, 160.0) * 0.65 + pow(nh, 24.0) * 0.05;
    col += uSunColor * spec;

    // 朝落日方向的暖色反光带：收窄 + 换成暖橙 + 降强度
    float sunPath = smoothstep(0.994, 0.99995, azMatch);
    float sparkle = 0.55;
    if (uDetail > 0.5) {
      // 复用波纹噪声，省掉一次独立的闪点噪声采样（移动端片元成本大头）
      sparkle = smoothstep(0.42, 0.86, n1 * 0.65 + n2 * 0.35);
    }
    // 便宜的横向波纹（low 档也保留，避免反光带变成死板的矩形）
    float streak = 0.72 + 0.28 * sin(wp.z * 1.6 + wp.x * 0.35 + t * 1.1);
    float pathFadeIn = smoothstep(3.0, 14.0, camDist);
    col += uPathColor * sunPath * (0.30 + 0.70 * sparkle) * streak * pathFadeIn * 0.85;

    // 近岸泡沫与崖脚白沫
    float shoreMask = smoothstep(uShoreX - 9.0, uShoreX + 1.0, wp.x);
    float tide = sin(wp.x * 1.8 + t * 0.85 + sin(wp.z * 0.25 + t * 0.4) * 1.4);
    float bands = smoothstep(0.52, 0.94, tide * 0.5 + 0.5);
    float waterline = smoothstep(uShoreX - 1.8, uShoreX - 0.2, wp.x);
    float foam = shoreMask * bands * 0.55 + waterline * 0.45;
    if (uDetail > 0.5) {
      // 同样复用上面的两次噪声（不再额外采样），只是取不同的组合
      float fnoise = clamp(0.5 + (n1 - 0.5) * 0.95 + (n2 - 0.5) * 0.5, 0.0, 1.0);
      float wnoise = clamp(n2 * 0.6 + n1 * 0.4, 0.0, 1.0);
      foam = shoreMask * bands * (0.35 + 0.5 * fnoise);
      foam += waterline * (0.5 + 0.5 * wnoise) * 0.7;
    }
    foam = clamp(foam, 0.0, 1.0);
    col = mix(col, uFoamColor, foam * 0.8);

    // 指数雾（与 scene.fog 的手动近似一致）
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
    col = mix(col, uFogColor, fogFactor);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * @param {{sunDirection?:Vector3, fogColor?:string|Color, fogDensity?:number}} options
 * @returns {{group: Group, update: Function, setQuality: Function}}
 */
export function buildSea({ sunDirection, fogColor = SCENE.fog.color, fogDensity = SCENE.fog.density } = {}) {
  const group = new Group();
  group.name = 'Sea';

  const sunDir = (sunDirection || new Vector3(-0.72, 0.11, -0.68)).clone().normalize();
  const fogCol = fogColor instanceof Color ? fogColor : new Color(fogColor);

  const width = SCENE.seaXMax - SCENE.seaXMin;
  const depth = SCENE.seaZMax - SCENE.seaZMin;
  // 顶点只用来看大浪起伏，细节法线在片元里算；80×64 对手机更友好
  const geometry = new PlaneGeometry(width, depth, 80, 64);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(
    (SCENE.seaXMin + SCENE.seaXMax) / 2,
    SCENE.seaLevel,
    (SCENE.seaZMin + SCENE.seaZMax) / 2,
  );

  const uniforms = {
    uTime: { value: 0 },
    uDetail: { value: 1.0 },
    uWaveAmp: { value: 1.0 },
    uShoreX: { value: SCENE.shoreX },
    uFogDensity: { value: fogDensity },
    uSunDir: { value: sunDir },
    uSunColor: { value: new Color(PALETTE.seaHighlight) },
    uPathColor: { value: new Color(PALETTE.seaPath) },
    uDeepColor: { value: new Color(PALETTE.seaDeep) },
    uShallowColor: { value: new Color(PALETTE.seaShallow) },
    uHorizonColor: { value: new Color(PALETTE.seaHorizon) },
    uFoamColor: { value: new Color(PALETTE.seaFoam) },
    uFogColor: { value: fogCol.clone() },
  };

  const material = new ShaderMaterial({
    uniforms,
    vertexShader: SEA_VERTEX,
    fragmentShader: SEA_FRAGMENT,
    side: FrontSide,
    fog: false,
  });

  const mesh = new Mesh(geometry, material);
  mesh.name = 'SeaSurface';
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  group.add(mesh);

  // 海面片元只做 2 次 value-noise（复用给波纹/闪点/泡沫）；low <= 0.5 时 0 次
  const detailByQuality = { high: 1.0, medium: 0.7, low: 0.35 };

  function update({ ambientTime = 0 } = {}) {
    uniforms.uTime.value = ambientTime;
  }

  function setQuality(quality) {
    uniforms.uDetail.value = detailByQuality[quality] ?? detailByQuality.high;
  }

  /** 与主场景的指数雾保持同步（颜色 + 密度）。 */
  function setFog(color, density) {
    uniforms.uFogColor.value.copy(color);
    if (Number.isFinite(density)) uniforms.uFogDensity.value = density;
  }

  return { group, update, setQuality, setFog };
}

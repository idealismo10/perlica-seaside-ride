# src/scene — 程序化海边夕阳环境

无外部图片 / 字体 / CDN；所有贴图都是运行时生成的 `CanvasTexture`（或直接用 Shader）。
three@0.175.0。

> **开发期单独预览**：启动主场景的 dev server 后打开
> `http://127.0.0.1:5173/src/scene/preview.html`（`?quality=low|medium|high&distance=120`），
> 里面有默认机位、OrbitControls、一个占位骑手/自行车和 draw call / fps HUD。
> 这个 HTML 仅供开发目视检查，不进入最终 `vite build` 产物；正式页面仍由 lead 的
> `index.html + src/main.js` 接入。
>
> **验收状态**：首帧已在手机 Edge 实机看过（截图
> `_screens/scene_clean1.jpg` / `scene_debug1.jpg`），随后按实机反馈调了天空/云/海/光束的
> 亮度与质感（见下一节）。本会话 shell 仍不可用，调整后**尚未再次实机复看，也没有跑
> `node --check`**。请复看 preview 或成品，若仍有报错/过曝，把现象或 console.error 发我。

## 接入

```js
import { createEnvironment } from './scene/environment.js';

const env = createEnvironment(renderer, scene);
// 主循环（distance 为已行驶米数）：
env.update(dt, elapsedSeconds, distanceMeters, speedMps, paused);
// 可选：
env.setQuality('high' | 'medium' | 'low');
// 卸载：
env.dispose();
```

`createEnvironment` 会：

- 把环境 `group` 加到 `scene`，并设置 `scene.fog = FogExp2(#a06b82, 0.0025)`；
- 若 `renderer.shadowMap.enabled` 为 false，设为 true（不覆盖 `shadowMap.type`）；
- 在返回对象中给出 `group / update / sunDirection / sunLight / setQuality / dispose`
  （另有 `fog / getQuality` 方便调试）。

建议主场景设置（环境不强制）：

```js
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9 ~ 1.05;
```

## 实机首帧后的调色（为什么现在是这些数值）

首帧在手机上整体过曝成“奶油白”，这一版针对性地做了：

- **天空**：地平线混雾从 82% 降到 55%；橙→紫→蓝的过渡压到 0~14° 仰角内（原来要 20°+ 才出现，
  竖屏根本看不到）；太阳圆盘亮度 5.5 → 1.9、光晕约降 4~5 倍；主云带/高层云的透明度降到
  0.60 / 0.46（第二轮再略增到 0.66 / 0.50），云团数减少、单团提高对比，留出天空的紫蓝间隙。
- **海**：深蓝/青底色、菲涅尔上限 0.65、太阳高光与反光带都改用暖橙并降强度；反光带更窄、
  用便宜的正弦横向波纹打散；近岸泡沫颜色压灰。
- **灯塔**：光束远端半径 6.8m → 2.2m、长度 74m → 60m，亮度系数 1.8 → 0.8、透明度 ~0.42 → ~0.14，
  颜色改成暖橙；光晕 Sprite 也缩小/减弱。
- **雾**：颜色从奶油粉 `#d69a8c` 换成尘土紫 `#a06b82`，密度 0.0028 → 0.0025——远海/工业剪影不再泛白粉。
- **灯光强度未改**（太阳 3.0 / hemi 0.9 / 冷补 0.6 / 暖补 0.55），角色偏粉橙由主场景补冷光解决。

## 实机第二轮（60 fps / errors 0）后的修复

- **路灯光晕亮斑 bug（真正根因已定位）**：`haloGeometry` 的 position 原来用
  `new Float32BufferAttribute(haloArray, 3)` 创建；three 的 `Float32BufferAttribute`
  会把传入数组再 `new Float32Array(...)` **复制一份**。之后 `applyScroll()` 里写的是
  原 `haloArray`，GPU 上的 attribute 永远是初始的 0 —— 10 个光晕点全部停在
  **(0,0,0)**（角色脚下/路面中央），而不是各路灯灯头（y=6.9）上；这就是那个固定的
  橙色半圆光斑。修复：改用 `new BufferAttribute(haloArray, 3)` 直接包住同一个
  `Float32Array`（`BufferAttribute` 对 typed array 不复制），光晕点随路灯正确移动。
  - 同时保留上一轮加的防护（不影响正常距离）：专用 `ShaderMaterial`，
    `depth < 2m`（含相机后方）推出裁剪空间、`2.5~9m` 线性淡出、
    点像素尺寸按 `uSize * (drawingBufferHeight/2) / depth` 计算并 clamp 到 84px、
    `uHalfHeight` 每帧从 `renderer.getDrawingBufferSize()` 同步；
  - 加色混合 + 光晕贴图不变，路灯杆/灯头/灯泡本体（InstancedMesh）未动；
  - `buildRoad` 接受可选 `renderer`（`createEnvironment` 已自动传入），不传时有
    900px 高的兜底；
  - 主场景里之前临时设置的 `StreetLampHalos.visible = false` 可以移除了。
- **云带略增强（不回退亮度）**：主云/高层云透明度 0.60/0.46 → 0.66/0.50；云片元
  `0.38 + 0.90 * max(r,a)` 提高明暗对比；云贴图单团 alpha 约 +15%；云影更深
  (`#35254e`)、受光面略暖 (`#ffa06c`)；并把云带在贴图里下移（仰角约 4°~13°），
  落在默认竖屏机位的可见天空里。整体明度基本不变，只是云带更清楚。
- 其余（太阳/海/灯塔光束/灯光强度/构图）保持第二轮的状态。

> **推荐 exposure**：ACES 下建议 `toneMappingExposure` 0.9–1.05。首帧如果仍发白，先把曝光
> 降到 0.9 左右，不要靠提高太阳强度；`sunLight.intensity` 建议保持在 2.6–3.2。
>
> **角色补光建议**（主场景）：
> - 镜头侧（+X/+Z）加一盏冷补光 `#7f93e0` / 强度 0.5–0.9，把粉橙肤色拉回中性/偏冷；
> - 若皮肤仍太橙，可把环境 `warmFill` 从 0.55 降到 0.25–0.35（`env.warmFill` 可取到），
>   或把 `scene.environment` 的环境贴图强度调低；不建议再加强太阳。
> - 脸部若过暗，用 `env.hemisphereLight.intensity` 微调（0.8–1.0），比加曝光安全。

## 坐标与构图

- Y 上；车头 / 前进方向 **+Z**；角色左侧 **+X**；海在 **-X**，陆地在 **+X**。
- 路面 y=0；沥青 x∈[-3.5, 3.5]，含 1m 路肩的走廊 x∈[-4.5, 4.5]；
  海面 y=-4；礁石岸线约 x=-8.8。
- 太阳方向 `(-0.70, 0.11, -0.70)` 归一化（任务建议 `(-0.72,0.11,-0.68)`，方位角向画面中心
  收了约 1.5° 以适配窄竖屏），低空（约 6.3°）；主光在 -X/-Z 侧，
  默认机位看到的是暖色侧逆光 + 轮廓光。
- 默认机位 `position(2.6,1.6,3.6) / target(0,1.0,0.2) / fov 45` 下：
  - 角色在画面中央，太阳在角色**左侧**低空（约 7.8°），灯塔在**右侧**（约 7°）略高于人物；
  - 海与落日反光带在画面左半，护栏 / 路肩 / 路灯沿海岸线延伸，草地山坡在右缘；
  - 海面一直延伸到远处，**相机 far 请 >= 600（推荐 1200+）**，否则海面会被远裁剪。
- 天空球与云筒把裁剪空间 z 强制压到远裁剪面，不受 far 影响（但海面仍需要 far 足够）。

## 包含的元素

| 元素 | 文件 | draw call（大致） |
|---|---|---|
| 渐变天空 + 太阳圆盘 / 光晕 | `sky.js` | 1 |
| 两层 Canvas 云带（2048×512, 1024×256） | `sky.js` / `textures.js` | 2 |
| 动态海面（波浪、菲涅尔、太阳反光带、近岸泡沫） | `sea.js` | 1 |
| 沥青路面 + 车道线（随 distance 滚动） | `road.js` | 1 |
| 海侧护栏（梁 + 90 根立柱实例） | `road.js` | 2 |
| 海侧路桩（34 个实例，贴图） | `road.js` | 1 |
| 路灯（10 根，合并几何实例 + 发光灯头实例 + 光晕 Points） | `road.js` | 3 |
| 悬崖剖面（岩石贴图随 distance 滚动） | `coast.js` | 1 |
| 礁石（34 个实例，循环） | `coast.js` | 1 |
| 陆侧草坡（草贴图滚动） | `coast.js` | 1 |
| 灌木（26 个实例）/ 针叶树（14 个实例） | `coast.js` | 1 + 1 |
| 两层远山剪影 | `coast.js` | 2 |
| 工业远岸剪影（烟囱 / 冷却塔 / 储罐 / 龙门吊，合并） | `coast.js` | 1 |
| 岬角 + 灯塔（合并塔身 + 自发光灯室）+ 光晕 Sprite + 双光束 | `lighthouse.js` | 4 |
| 飞鸟（6 只实例） | `ambience.js` | 1 |
| 暖色光尘（44 个 Points） | `ambience.js` | 1 |

合计约 26–28 个 draw call；没有后处理、没有实时反射、没有点光源/聚光灯，
只有 1 个方向光投影 + 3 个无阴影灯光。

## update 语义

- `distance`（米）：路面贴图 offset、护栏梁/立柱、路桩、路灯、光晕、礁石、灌木、树木
  只随它移动。暂停（distance 不变）时自动静止。
- `time` 仅作为上下文传下去；环境内部使用累积的 `ambientTime` 驱动
  海波、云漂移、灯塔光束、飞鸟、光尘。
- `paused=true` 时 `ambientTime` 以 0.35 倍速继续，环境保持轻微生命感；
  若想完全静止可让主场景暂停时不调用 `update`。
- `dt` 被限制在 [0, 0.1] 秒，切后台回来不会跳到奇怪相位。
- 实例矩阵只在 distance 变化时重算：静止/暂停时这部分开销接近零。

## 画质

`setQuality('high' | 'medium' | 'low')`（别名 ultra/mobile/performance 等）：

- low：隐藏高层薄云、光尘；海面 shader 跳过全部 value-noise（只留大波法线 + 便宜的 sine 反光带
  + 简化泡沫），海面几何始终 80×64；灯塔光束/光晕最暗；贴图各向异性 ≤4。
- medium：全效果但贴图各向异性 ≤4；海面 2 次 value-noise；云两层 + 光尘都开。
- high：全效果，各向异性可到 8（桌面）。
- 默认：触屏或 maxTextureSize < 8192 时 medium，否则 high。
- 画质不改变贴图分辨率 / 阴影贴图尺寸（始终保持 1024），以免运行时重建资源。
- low 的降载点：-1 个全屏半透明云层、-1 个 Points、海面片元 2 次噪声 → 0 次。建议对比时固定
  dpr（1.0 vs 1.5）一起测。

## 性能注意点

- 贴图总量：云 2048×512 + 1024×256，路面 512×1024，草地/岩石 512×512，
  光晕 128×128，路桩 64×128；全部 sRGB、带 mipmap，初始化时一次性生成。
- 只有一个阴影贴图（太阳 1024²，Ortho ±8m，near 20 / far 160）。
  环境网格全部 `castShadow=false`、`receiveShadow=true`；
  **只有自行车 / 角色应 castShadow**（由主场景设置）。
- 阴影方向光 `sunLight` 已设置 `castShadow=true` 和 ±8m shadow camera；
  若主场景自己调整角范围，建议保持在 ±5–8m。
- 自定义 shader：天空 / 云 / 海 / 灯塔光束 / 路灯光晕都包含
  `#include <tonemapping_fragment>` 与 `#include <colorspace_fragment>`；
  云、光束、光晕使用 additive/半透明，用 `renderOrder` 排好顺序。
- 云 / 天空把 clip z 压到远裁剪面，且天空 `depthTest:false`，
  所以天空永远在背后；云在透明通道用深度测试被前景物体正确遮挡。
- 透明叠加层只有：云（2 层，大面片但 alpha 稀疏）、光束、光晕 Points、光尘。
  移动端如遇填充率瓶颈，先设 low（关掉一层云 + 光尘 + 海面噪声）。
- 海面片元成本（2026-12 实机反馈后）：大波法线 3 个 cos + 2 次 value-noise（复用给波纹、闪光、
  泡沫）+ 若干 sine；low 只保留大波 + sine。海面顶点波浪用 80×64 网格（原 112×96）。
- 实机首帧参考：32 fps / calls 75 / tri 148k / dpr1.5 / medium（Android Edge）。其中本模块约
  26 个 draw call、约 2 万三角面；75 calls 的大头是角色/自行车。若仍要降 calls，可把云降到 1 层
  （low）或从角色侧合并材质，环境这边继续合并的收益已经很小。

## 已知风险 / 注意事项

1. **首帧已在实机看过**（导出的截图 `_screens/scene_clean1.jpg`），这一版是按实机反馈调完
   调色/亮度/光束/性能后的版本，**调整后尚未再次实机复看**。若还有过曝/过暗，优先调
   `toneMappingExposure`，再微调 `sky.js` 的 glow/halo 与 `sea.js` 的 path 系数。
2. 云贴图使用大量径向渐变，初始化可能耗时几百毫秒（一次性）。
3. 默认机位是“从车前左侧回看”，所以太阳在画面左、灯塔在右、道路向右后方退去；
   如需“向前看”的构图请自行移动相机，环境无需改动。
4. 环境拥有 `scene.fog`；`dispose()` 恢复原 fog，但不会恢复 renderer 的
   tonemapping / colorSpace / shadowMap 设置。若想改雾，直接改 `env.fog.color` /
   `env.fog.density`（或 `scene.fog` 同一个对象）；`update()` 会把颜色/密度同步给
   天空与海面的自定义 shader。不要把 `scene.fog` 换成非 `env.fog` 的另一个对象，
   否则只有标准材质会跟随，海/天空的自定义雾会不同步；也不要换成线性 Fog。
5. `sunDirection` 返回值视为只读（修改它不会同步到已经创建的 shader uniform）。
6. 背景的工业远岸剪影位于海对岸（-X/-Z 远处），是为了让默认机位也能看到
   工业剪影；若不喜欢可删掉 `coast.js` 中 `IndustrialSkyline` 那一段。
7. 太阳光强度 / 补光强度按实机反馈保持不动（3.0 / 0.9 / 0.6 / 0.55）。主场景若调
   `toneMappingExposure`，整体亮度会一起变化；建议范围 0.9–1.05。
8. `dispose()` 后再次调用 `update` 不会崩溃（parts 已清空），但不应再使用该环境。

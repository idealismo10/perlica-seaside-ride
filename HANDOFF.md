# 佩丽卡 · 海风骑行 — 交接文档（最终版）

> 更新时间：2026-12-14 23:26（Asia/Shanghai）
> 状态：**本地成品完成并通过手机 Edge 实机验证；源码已推送 GitHub / Gitee 私有仓库；GitHub Pages 尚未启用（等待用户确认公开授权）。**
> 本文件旧版（上一对话的建模阶段记录）仍在 git 历史中可查。

## 0. 一句话现状

项目已完成：现有佩丽卡 PMX 骑上程序化自行车，在程序化海边夕阳场景里骑行；具备拖拽旋转、双指缩放、暂停/继续、速度调节、重置视角、关于弹窗；Android Edge 竖屏实测 60 fps、75 draw calls、约 13.7 万三角面、0 console error。构建产物在 `dist/`（index.html + model/）。GitHub/Gitee 私有仓库均已推送 main 和 gh-pages 分支。**还需要用户明确同意公开模型授权后，才能把 GitHub 仓库转为 public 并启用 GitHub Pages。**

## 1. 链接与位置

- 本地工程：`/root/workspace/perlica-seaside-ride`
- GitHub（私有）：`https://github.com/idealismo10/perlica-seaside-ride`
- Gitee（私有）：`https://gitee.com/idealismo10/perlica-seaside-ride`
- GitHub Pages（启用后的地址，尚未启用）：`https://idealismo10.github.io/perlica-seaside-ride/`
- 构建产物：`/root/workspace/perlica-seaside-ride/dist/`（约 6.0 MB；index.html 约 846 KB）
- 成品交付件（已生成）：`/sdcard/Download/DSH-Go/`
  - `佩丽卡海风骑行-成品-v1.0.0.zip`（3.1 MB，dist + README）
  - `佩丽卡海风骑行-壁纸.png`（1.1 MB，无 UI Canvas 导出）
  - `佩丽卡海风骑行-交接文档.md`
  - `佩丽卡海风骑行-源码-v1.0.0.tar.gz`
  - `SHA256SUMS.txt`
- 模型源：`/sdcard/Download/【明日方舟：终末地】佩丽卡_by_茶叶味香皂_….zip`；解包在 `/root/workspace/research/perlica-model/`（research/ 不入库）。
- 参考图：`/root/workspace/_perlica-research/ref/` 与 `_screens/ref/`（不入库；用户提供的游戏截图也未入库）。
- 旧建模 lab / 程序化角色：已移到 `/root/workspace/perlica-seaside-ride-legacy/`（不进成品仓库）。

## 2. 已实现与验证

### 验证记录（Android Edge，竖屏）
- 页面：`http://127.0.0.1:5173/`（开发）与 `http://127.0.0.1:4180/perlica-seaside-ride/`（生产 dist 子路径测试）
- 60 fps / 75 draw calls / 13.7 万三角面 / DPR 1.5 / environment medium / errors 0
- 角色 PMX 载入约 0.7 秒；模型资源约 5.2 MB（PMX 4.5 MB + 7 张 WebP 约 0.6 MB）
- 正式交互验证：暂停→恢复（状态与图标切换）、关于弹窗、重置视角（相机回到默认机位）
- 速度滑杆：标准 `<input type=range>`，监听 input 更新目标速度；加减速平滑（由于手机截图工具坐标偏差，未完成自动化点按验证，页面交互无报错）
- 生产构建在 `/perlica-seaside-ride/` 子路径下正常加载模型、贴图，路径正确
- 截图：`_screens/canvas_shot.png`（无 UI，720×1272），`docs/preview.jpg` 已入 README；`_screens/phone_final_raw.png` 含 DSH 屏幕共享条，未用于文档。

### 关键修复
- **配色**：黑丝袜（丝袜材质压暗）、暖浅金发色、白外套/银色车架用冷补光平衡；太阳光 2.7、hemi 0.7（颜色 `#e8dbe4`）、cool 1.0、warm 0.25、exposure 0.98；去掉 MMD 自带 emissive 的过曝。
- **裙摆**：对以 `上半身2` 为父级的外套下摆/内裙/裙边/丝带根骨做反向补偿（保留 12% 跟随），裙摆不再随躯干前倾后翘；同时把骑姿从 26° 收紧到约 17° 并抬高/后掠车把（grips 1.14/0.22）。
- **光晕 bug**：`StreetLampHalos` 的真相是 `Float32BufferAttribute` 复制了数组，GPU 上 10 个点一直在 (0,0,0)，形成脚下橙色光斑。场景方改用 `BufferAttribute` 直接包住同一 Float32Array，并保留自定义点 shader 的近相机淡出/像素上限。main 中临时隐藏已移除。
- **UI**：暂停/播放图标 specificity 修正；关于弹窗、版本 ReadMe 链接；移动端深色玻璃布局。
- **云层**：透明度 0.66/0.50、提高明暗对比、下移到 4–13° 仰角。
- 技术细节见根 README。

## 3. 模型与版权（关键）

- 模型作者：**茶叶味香皂**；IP：明日方舟：终末地 / 鹰角网络。
- 原作者 ReadMe 原文在 `public/model/ReadMe.txt`：仅个人展示交流；**禁止二次配布、禁止商用、禁止拆件改编其他模型**；允许完善物理/权重/表情/改色/适度改衣装。
- 用户表示版权由他处理。**但公开 GitHub 仓库或 Pages 属于再分发，必须由用户再次明确确认授权。**
- 当前仓库为私有；当前 README 明确标注私有与授权提醒。若用户确认可以公开，需要把 README 顶部“当前私有开发状态”的提醒改为公开版（保留署名与原作者 ReadMe）。
- 非官方同人作品，与鹰角网络无关。

## 4. 凭据与推送方式（不要外泄）

- 用户提供的令牌已按用户要求留存：
  - `/root/.config/dsh/git-tokens.env`（600，GITHUB_TOKEN / GITEE_TOKEN）
  - `/root/.dsh/git-tokens.env`（600，备份）
- 令牌曾出现在对话中，建议用完轮换；不要把内容写进仓库/日志/消息。
- GitHub HTTPS git 连接在本机不稳定；已生成并添加 SSH key：
  - `/root/.ssh/dsh_github`（私钥，600）+ `.pub`（已添加到 GitHub）
  - 本仓库 local config：`core.sshCommand = ssh -i /root/.ssh/dsh_github -o IdentitiesOnly=yes -o HostName=ssh.github.com -p 443`
  - GitHub remote：`git@github.com:idealismo10/perlica-seaside-ride.git`
- Gitee remote：`https://gitee.com/idealismo10/perlica-seaside-ride.git`；使用 `GIT_ASKPASS=/root/.config/dsh/askpass/gitee.sh`。
- 仓库均私有。GitHub 账号是免费计划，**私有仓库不能使用 GitHub Pages**（需要公开，或付费计划）。
- 推送：
  - `git push github main` / `git push gitee main`
  - gh-pages 分支由 `/tmp/perlica-ghpages` 临时仓库推送（内容来自 `dist/`）；后续更新要重新构建并推送该分支。
- GitHub API 可用；`idealismo10.github.io` 的 IPv4 可达性取决于解析到的 Fastly IP（有些 IP 从 proot 超时）；上线后优先用手机浏览器/网络核验。

## 5. 待办（按顺序）

1. **向用户确认**：是否已获得模型公开授权；是否同意把 GitHub 仓库转为 public 并启用 GitHub Pages；Gitee 仓库是否也公开（或只保持私有上传）。
2. 用户确认后：
   - 修改 README 顶部公开状态说明（保留署名授权）；
   - GitHub API `PATCH /repos/idealismo10/perlica-seaside-ride` body `{"private": false}`；
   - 启用 Pages：`PUT /repos/idealismo10/perlica-seaside-ride/pages` body `{"source":{"branch":"gh-pages","path":"/"}}`；如 API 返回需 Pages 权限/账号问题再处理；
   - 可用 GitHub API 查询 `GET /repos/.../pages` 与 build 状态；用手机 Edge 访问 `https://idealismo10.github.io/perlica-seaside-ride/` 验证页面与模型加载；
   - 如 GitHub 仓库公开，`gh-pages` 分支与 main 的模型资产也会公开；确认授权是前提；
   - Gitee Pages 是否启用取决于账号实名与网页端（通常不能只用 API）；至少保留 Gitee 仓库上传。
3. 生成/校验最终交付件到 `/sdcard/Download/DSH-Go/` 并核对 SHA256。
4. 用户最终审核后收尾；如要改动，请在 `main` 修改 → `npm run build` → 更新 gh-pages → 推送。

## 6. 关键命令 / 调试参数

```bash
cd /root/workspace/perlica-seaside-ride
npm run dev -- --port 5173     # 需要时启动；本次使用的开发服务已停止后应重启
npm run build                  # dist/
npm run preview -- --port 4173
```

- 生产页面必须通过 HTTP 静态服务器打开（`file://` 下浏览器会阻止模型 fetch）；部署到 Pages 或任意静态服务器即可。
- 开发参数：`?debug=1`、`?ui=0`、`?fixed=1`、`?cam=face|close|front|side|top`、`?dpr=1`、`?quality=low`、`?shadow=0`、`?nochar=1`、`?nobike=1`、`?noenv=1`、`?hide=<object name>`、`?shot=1`（debug 专用，导出无 UI 画布 PNG）。
- 手机操控记录：DSH Go 手机工具可用；一次“上次任务中断”状态需用户在手机操控页确认后才能继续；原生 `screencap` 会带 DSH 屏幕共享条；`mcp__phone__screen` 截图带无障碍标号，都不适合直接做 README 图；无 UI Canvas 导出（`?shot=1` → Edge 下载 `perlica-wallpaper.png`）是最干净的成品图方式。
- Vite 开发服务器本次用后台任务启动过；如会话结束，后台进程可能已结束，重新 `npm run dev` 即可。

## 7. 已知限制 / 可后续优化
- 自行车为单速城市车，未建模手刹/刹把（手刹不是用户硬性要求）；可选补 V 刹。
- 自行车金属件依赖场景光照，未使用 HDR 环境贴图；车架主要在暖夕阳下显色。
- 红色/白色灯塔光束较细，默认机位不一定明显；旋转光束仍在。
- 远处路灯杆偶尔会从镜头前方经过，短暂遮挡灯塔（属动态场景自然经过；默认加载瞬间通常没有）。
- 角色没有物理模拟的头发/布料；发丝和外套用程序化轻微风动；裙摆为补偿姿态而非物理。
- 模型为二次元 toon 渲染，与官方 PBR 视频效果不同；目标是可识别 + 电影感场景。
- 手机内存/性能：DPR 1.5、medium、1024 阴影贴图、无后处理；低帧率自动降级；建议 4 核以上手机。
- Gitee Pages 当前未启用；GitHub Pages 待授权；线上最终 URL 仍需最终核验。
- 模型版权不在本工程内解决；公开/商用前必须遵守作者 ReadMe。

## 8. 快速核对清单（13 条原始需求）

1. 佩丽卡角色：现有 PMX（不是程序化角色）✅
2. 自行车：双轮/车架/车把/车座/曲柄/脚踏/轮辐/链条/牙盘/飞轮 ✅
3. 坐在车座、双手扶把、双脚踩左右脚踏 ✅（骨盆/坐垫约束 + 手臂 IK + 腿 IK）
4. 腿、脚踏、曲柄、车轮协调 ✅（distance/R、传动比 2.7、左右相位 π）
5. 左右腿/曲柄严格 180° ✅
6. 车轮转速与前进速度匹配 ✅
7. 身体随踩踏轻微起伏且不离开车座 ✅（仅脊柱以上 bob）
8. 海边公路、灯塔、海面、天空、云朵、夕阳 ✅
9. 拖拽旋转 ✅；键盘/双指缩放 ✅；暂停/继续 ✅；速度调节（滑杆；代码路径已实现，手机自动化点击未完整验证）⚠️
10. 外部现有角色模型由用户处理版权 ✅（当前私有，公开前待确认）
11. 现代浏览器可直接运行完整 HTML + assets ✅（构建 dist；模型资源为本地静态文件）
12. 部署 GitHub Pages ⏸（待公开授权）；上传 GitHub/Gitee ✅（私有仓库）
13. 手机为主、兼顾 PC ✅（移动端优先、DPR/画质自适应、键盘快捷键）

## 9. 新对话继续提示词（如再交接）

```text
请阅读 /root/workspace/perlica-seaside-ride/HANDOFF.md 和 README.md。
本地成品、构建与私有 GitHub/Gitee 仓库均已完成；GitHub Pages 仍待用户确认模型公开授权。
请先确认授权/公开仓库与 Pages 的意愿，再按 HANDOFF §5 启用 Pages 并手机核验线上页面；
最后生成 /sdcard/Download/DSH-Go/ 交付件与 SHA256SUMS。
```

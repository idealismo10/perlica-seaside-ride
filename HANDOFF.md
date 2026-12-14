# 佩丽卡 · 海风骑行 — 交接文档（最终交付版）

> 更新时间：2026-12-14 23:52（Asia/Shanghai）
> 状态：**本地成品完成；GitHub 仓库已公开并启用 GitHub Pages；Gitee 仓库按要求保持私有；授权已获用户确认；交付件已生成到手机下载目录。**
> 唯一未能完成的验收动作：在当前手机网络下，GitHub Pages 首次加载过慢（详见 §4），线上内容已按字节/哈希核验，但没能在本机手机上顺畅地看到完整页面。本地成品与发布 zip 已实机 60 fps 验证。

## 0. 链接与关键位置

- 在线体验（GitHub Pages，已构建）：<https://idealismo10.github.io/perlica-seaside-ride/>
- GitHub（public）：`https://github.com/idealismo10/perlica-seaside-ride`
- Gitee（private，按要求不公开）：`https://gitee.com/idealismo10/perlica-seaside-ride`
- 本地工程：`/root/workspace/perlica-seaside-ride`
- 本地成品预览（本次会话的 Python 静态服务器，若进程存活）：`http://127.0.0.1:4180/perlica-seaside-ride/`
- 构建产物：`/root/workspace/perlica-seaside-ride/dist/`（约 6.0 MB，index.html 约 846 KB）
- 手机下载目录 `/sdcard/Download/DSH-Go/`：
  - `佩丽卡海风骑行-成品-v1.0.0.zip`（dist + README）
  - `佩丽卡海风骑行-壁纸.png`（无 UI Canvas 导出，720×1272）
  - `佩丽卡海风骑行-源码-v1.0.0.tar.gz`
  - `佩丽卡海风骑行-交接文档.md`
  - `SHA256SUMS.txt`
- 模型源：`/sdcard/Download/【明日方舟：终末地】佩丽卡_by_茶叶味香皂_….zip`；解包 `/root/workspace/research/perlica-model/`（不入库）；原作者 ReadMe 已收入 `public/model/ReadMe.txt`。
- 旧 lab/程序化角色：已移到 `/root/workspace/perlica-seaside-ride-legacy/`；**不在成品仓库**。
- 产物图：`docs/preview.jpg`（README 用）；原始无 UI 720×1272 图 `_screens/canvas_shot.png`。

## 1. 成品功能（已完成）

- 佩丽卡现有 PMX：679 骨骼、15 材质、2 个面部 morph（只保留眨眼+嘴角，其余 39 个删除省 GPU）；MMD 贴图压成 WebP。
- 骑姿：骨盆/坐垫约束；腿 IK 用模型自带足 IK（CCD 迭代 40→20）；双臂解析双骨 IK；手指卷曲；头/颈补偿；发丝/衣摆轻微风动；裙摆根骨反向补偿防止后翘。
- 曲柄/车轮：`wheelAngle = distance / 0.34`，`crankAngle = wheelAngle / 2.7`；左右脚踏严格相差 π；牙盘/飞轮/链条/轮辐同步。
- 程序化自行车：双轮、车架、前叉、后掠上掠车把、握把、车铃、车座、座管、曲柄、牙盘、飞轮、链条、左右踏板、挡泥板、后货架、车灯/尾灯；约 31 draw calls / 3.2 万三角面。
- 程序化场景：海边悬崖/公路/护栏/路桩/路灯/草坡/树/远山/工业剪影/岬角灯塔与光束/天空/太阳/双层云/动态海面/飞鸟/光尘；无外部图片/CDN。
- 交互：单指拖拽旋转、双指捏合缩放、滚轮/“+ -”缩放、方向键旋转、空格暂停/继续、R/按钮重置视角、4–28 km/h 速度滑杆、关于弹窗。
- UI：移动优先深色玻璃界面、安全区、加载屏、暂停/继续图标、作者 ReadMe 链接。
- 性能：Android Edge 竖屏、DPR 1.5、medium、**60 fps / 75 draw calls / 13.7 万三角面 / errors 0**；PMX 载入约 0.7 s。
- 验证：暂停→恢复、关于弹窗、重置视角、生产构建在 `/perlica-seaside-ride/` 子路径加载。速度滑杆为标准 range 控件，代码路径已实现，但手机自动化点击未成功（主要是截图工具坐标偏差），未作为已验证项。
- 构建：`vite-plugin-singlefile` → `dist/index.html`（JS/CSS 内联）+ `dist/model/`（PMX + WebP + ReadMe + .nojekyll）；模型资源总计约 5.2 MB。

## 2. 关键修复记录

- 配色：黑丝袜调暗、头发浅暖金、使用冷补光平衡；`sun 2.7 / hemi 0.7 (#e8dbe4) / cool 1.0 / warm 0.25 / exposure 0.98`。
- 裙摆：以 `上半身2` 为父级的外套下摆/内裙/裙边/丝带根骨反向旋转（约 12% 跟随），解决“随躯干后翘”。
- 路灯：真正的根因是 `Float32BufferAttribute` 复制数组导致 10 个光晕点全在 (0,0,0)，形成路面橙色半圆；场景方改用 `BufferAttribute` 包裹原 typed array，并加自定义点 shader 的近相机淡出 + 像素上限。main 临时隐藏已移除。
- 云的透明度/对比/仰角已增强；灯光与曝光已重新平衡；暂停/播放图标 CSS 特异度问题修复；车灯 glow 收小。
- 曾试过“Pages 只放小 HTML + jsDelivr 托管 JS/CSS/模型”的快速版，但本机手机测试 JS 长时间不加载（同时 CSS 能加载），不能确认可用；**已回退**为自包含 gh-pages 构建（当前 Pages 是自包含版）。失败原因未根因定位，暂记入限制。

## 3. 模型与版权

- 模型：**茶叶味香皂**；《明日方舟：终末地》IP；版权归原作者与鹰角网络。
- 原作者 ReadMe（`public/model/ReadMe.txt`）要求：仅供个人展示交流、**请勿二次配布 / 拆件改造 / 商用 / 18禁等**；允许完善物理、权重、表情、改色、适度改衣装等。
- 用户于 2026-12-14 明确选择“已获授权：只公开 GitHub 并启用 Pages；Gitee 保持私有”，据此将 GitHub 公开。README 与交接文档已记录授权来自仓库所有者确认。Gitee 仓库保持 private。
- 本页为非官方同人作品；如权利人认为不妥，请联系删除。

## 4. GitHub Pages 部署状态与注意

- 仓库 public；GitHub Pages 已启用（`has_pages: true`），源为 `gh-pages` 分支 `/`，legacy build，最新构建 commit `74bb69d`（自包含版），状态 `built`。
- 线上 URL：<https://idealismo10.github.io/perlica-seaside-ride/>
- 线上内容已通过 HTTP 验证：
  - 线上 index.html（gzip 后 245,271 B，解压 845,653 B）的 SHA256 与本地 `dist/index.html` 一致：`1c6320c972520416f47af8ae0f8e444ba03cf6b3b6a9462060fdecc2fb22c254`；
  - 模型等资源路径正确。
- **网络限制（重要）**：从那台 Android 手机/本机当前网络访问 `idealismo10.github.io` 时，GitHub Pages 首个 245 KB gzip HTML 花了约 52 秒（Node/Python 抓取实测），手机 Edge 多次在 20–30 秒内空白/停住；旧的 171 KB 单文件 Pages 项目能较快打开。结论：Pages 内容正确，但当前网络到 GitHub Pages 非常慢，首屏和 5.2 MB 模型资源的体验无法保证。**本地 zip（解压后自包含 index.html + assets）是稳定的离线替代方案**；若用户网络能正常访问 GitHub Pages，线上页面应可用（已服务器端验证内容，但未能在本机手机完成顺畅的线上肉眼验收）。
- GitHub Actions 的 `configure-pages` 曾试过自动建 Pages，因 workflow token “Resource not accessible by integration” 失败；该 workflow 已删除。Pages 最终是在仓库公开后，推送 `gh-pages` 分支由 GitHub 自动启用并构建。
- Gitee 仓库：main + gh-pages 已推送，private；Gitee Pages 未启用（用户要求私有）。
- 若以后要更新线上：
```bash
cd /root/workspace/perlica-seaside-ride
npm run build
# 将 dist/ 内容复制到 gh-pages 工作树并提交推送
git push github main
# Gitee 同步 push main
```
  - `core.sshCommand` 已配置为经 `ssh.github.com:443` 使用 `/root/.ssh/dsh_github`（GitHub HTTPS push 在本机不稳定）。
  - Gitee 用 `GIT_ASKPASS=/root/.config/dsh/askpass/gitee.sh`。

## 5. 凭据（保留，不要外泄）

- `/root/.config/dsh/git-tokens.env`（600）与 `/root/.dsh/git-tokens.env`（600）保留 `GITHUB_TOKEN` / `GITEE_TOKEN`；用户要求长期留存。
- `/root/.ssh/dsh_github`（600）+ `.pub` 已加入 GitHub；GitHub remote 为 `git@github.com:idealismo10/perlica-seaside-ride.git`（local core.sshCommand 走 443 端口）。
- Askpass：`/root/.config/dsh/askpass/gitee.sh`（github.sh 亦可）。
- 令牌曾直接出现在对话中；建议用户尽快轮换。不要把它们写入仓库、README 或日志。

## 6. 交付件与校验

- `/sdcard/Download/DSH-Go/佩丽卡海风骑行-成品-v1.0.0.zip`（自包含静态站 + README）
- `/sdcard/Download/DSH-Go/佩丽卡海风骑行-壁纸.png`
- `/sdcard/Download/DSH-Go/佩丽卡海风骑行-源码-v1.0.0.tar.gz`
- `/sdcard/Download/DSH-Go/佩丽卡海风骑行-交接文档.md`
- `/sdcard/Download/DSH-Go/SHA256SUMS.txt`
- 源码仓库：GitHub public main；Gitee private main；gh-pages 分支为构建产物。

## 7. 快速运行

```bash
cd /root/workspace/perlica-seaside-ride
npm run dev -- --port 5173         # 开发
npm run build                      # dist/
npm run preview -- --port 4173     # 静态预览
```
生产页面必须经 HTTP 访问（file:// 会被浏览器阻止模型 fetch）。也可以直接用手机里解压的 zip + 任意本地静态服务器。

调试参数：`?debug=1`、`?ui=0`、`?fixed=1`、`?cam=face|close|front|side|top`、`?dpr=1`、`?quality=low`、`?shadow=0`、`?nochar=1`、`?nobike=1`、`?noenv=1`、`?hide=<object name>`、`?shot=1`（debug 下导出无 UI 画布 PNG）。

## 8. 已知限制

- GitHub Pages 在当前网络极慢（未在手机上完成完整线上视觉验收；已核验内容哈希）。
- 未建模刹车/刹把；单速城市车设定；无音频。
- 路灯杆偶发经过镜头前方（动态场景自然经过）；灯塔光束较细，默认机位不一定显眼。
- 发丝/裙摆是程序化补偿，不是物理；角色为 MMD toon 风格，与官方视频渲染不同。
- 速度滑杆的移动端自动化点击未成功验证（原生 range input 逻辑已接好）；键盘快捷键未在真机键盘上测试。
- 当前 README/模型授权基于用户确认；如公开后被平台/权利人质疑，请按原作者 ReadMe 处理（保留署名、可撤下）。
- Gitee Pages 未启用；Gitee 保持 private。

## 9. 原始 13 条需求核对

1) 角色=现有 PMX ✅ 2) 自行车完整部件 ✅ 3) 坐车座/双手扶把/双脚踩踏板 ✅ 4) 腿/踏板/曲柄/车轮联动 ✅ 5) 左右相位严格 π ✅ 6) 车轮与速度匹配 ✅ 7) 躯干轻微起伏、骨盆固定 ✅ 8) 海边公路/灯塔/海/天空/云/夕阳 ✅ 9) 拖拽/双指/键盘缩放、暂停、速度调节（滑杆逻辑已实现，自动化点击未验）⚠️ 10) 外部模型授权由用户处理，已确认公开授权 ✅ 11) 现代浏览器可运行 HTML+assets ✅ 12) GitHub Pages 已部署（当前网络慢，内容已核验）⚠️；GitHub/Gitee 均已上传 ✅ 13) 手机优先/兼顾 PC ✅

---
*本交接文档由本次会话在交付时更新；旧版建模阶段记录在 git 历史中。*

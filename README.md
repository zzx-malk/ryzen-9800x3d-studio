# AMD Ryzen 7 9800X3D · 三维交互展示

**在线体验：<https://zzx-malk.github.io/ryzen-9800x3d-studio/>**
（打开就能拖，不用装任何东西。摄像头手势需要 Chrome / Edge 和摄像头权限）

[![拆解视图](docs/preview-exploded.png)](https://zzx-malk.github.io/ryzen-9800x3d-studio/)

单个 HTML 文件的 Three.js 展示页：three.js 已经内联，双击就能看，没有构建依赖、没有后端。
三种展示模式、八向标准视角、逐层拆解动画，还能用摄像头手势转动物体。

| | |
|---|---|
| 模式 | 实物写实 / 产品展示 / 技术拆解 |
| 视角 | 顶 · 底 · 前 · 后 · 左 · 右 · 45° · 复位 |
| 拆解 | 底部滑块 0–100%，可停在任意进度；技术拆解模式下点部件看说明 |
| 手势 | MediaPipe Hands：掌心平移旋转，双手拉开拆解 |
| 体积 | `index.html` 783 KB（含 three.js r128）；手势模型 24 MB，只有点「手势」时才会加载 |
| 自测 | `?selftest=1`，不依赖摄像头的合成关键点回归 |

## 打开方式

**在线** —— 直接打开上面的 Pages 链接，手势模型从仓库里的 `vendor/` 加载。

**方式 A：双击 `index.html`**（最快）
- 3D、材质、灯光、拆解、视角全部可用，完全离线。
- 摄像头手势仍可用，但浏览器不允许 `file://` 页面 fetch 本地文件，模型会走在线 CDN（首次约 5 MB）。

**方式 B：本地静态服务器（手势模型走本地，完全离线）**
双击 `start.cmd`，会用 PowerShell 起一个 `http://127.0.0.1:8765/` 的静态服务并打开浏览器。
只要 `vendor/mediapipe/` 在，手势模型就优先从本地加载，不访问网络。

> 浏览器不允许 `file://` 页面用 fetch 读取同目录文件，所以「完全离线的手势」必须走 http；
> 这是浏览器安全策略，不是页面缺陷。

## 操作

| 操作 | 鼠标 / 触摸 | 摄像头手势 |
|---|---|---|
| 旋转 | 左键拖拽 / 单指拖拽 | 单手（非捏合）平移手掌 |
| 平移 | 右键拖拽 / 双指拖动 | 拇指与食指捏合后移动 |
| 缩放 | 滚轮 / 双指捏合 | 单手捏合张合，或双手张开改变间距 |
| 拆解 / 组装 | 底部「拆解」滑块 | 双手间距（旧版联动；当前版本拆解请用滑块） |
| 标准视角 | 底栏 顶 / 底 / 前 / 后 / 左 / 右 / 45° | — |
| 复位 | 「复位」或 `R` | — |
| 自动旋转 | 「旋转」 | — |
| 设置 | 「设置」 | — |

快捷键：`1/2/3` 切换实物写实 / 产品展示 / 技术拆解，`G` 开关手势，`T` 正交俯视，
`F` 正前方，`R` 复位，`Shift+D` 开发者面板，`Esc` 关闭面板。

**技术拆解模式**：右侧出现六层结构列表与部件说明，点模型或列表选中部件，
其余部件会压暗；拖动滑块实时拆解，可停在任意进度。

> **手势模块说明（v10）**：手势由原版 `ryzen-9800x3d-exploded.html` 的模块**逐字搬入**，
> 构建时从原文件提取，不是重写的。页面只提供 `window.RYZEN_RIG` 适配层把它接到新相机上。
> 原模块在加载时依赖 `#gestureBtn` 这个 id，缺了会静默 return（面板点不开就是这个原因）。
> 自研手势模块仍在文件里但被 `__LEGACY_GESTURE__` 短路，不参与运行。
> 唯一的例外是模型加载顺序：原模块只认 CDN，构建时补了一段探测——走 http(s) 且
> `vendor/mediapipe/` 可用时先加载本地模型，否则回退到 CDN（`file://` 下保持纯 CDN）。

## 目录结构

```
index.html                  交付页面：单文件、可直接双击打开（783 KB）
gesture-check.html          手势引擎诊断页（排查摄像头 / 模型加载问题时用）
start.cmd                   起本地静态服务（手势离线）
serve.ps1                   PowerShell 静态服务器实现
vendor/mediapipe/           MediaPipe Hands 0.4.1675469240，10 个文件，约 24 MB
docs/                       预览图
src/index.html              页面骨架与样式（构建输入）
src/js/00-core.js           配置、数学、One Euro 滤波
src/js/10-textures.js       矢量字标、激光蚀刻贴图、PCB 贴图、摄影棚环境
src/js/20-geometry.js       全部几何（基板 / 焊盘 / 顶盖 / 裸片）
src/js/30-materials.js      PBR 材质与灯光预设
src/js/40-camera.js         轨道相机、标准视角、正交俯视、极点处理
src/js/50-scene.js          装配、拆解、拾取、标注
src/js/60-gesture.js        手势五层架构（输入/识别/状态机/意图/控制，当前未启用）
src/js/70-ui.js             模式、图层面板、设置、开发者面板
src/js/80-main.js           启动、渲染循环、自适应分辨率、截图模式
src/js/90-test.js           无摄像头手势回归测试
src/js/95-legacy-rig.js     原版手势模块的相机适配层（RYZEN_RIG）
src/js/96-two-hand-explode.js  双手张合触发拆解
build.py                    把 src/ 拼成单文件 index.html
licenses/Apache-2.0.txt     MediaPipe 的许可证全文
```

## 构建

```powershell
python build.py
```

`build.py` 会按文件名顺序拼接 `src/js/*.js`，同时从原版页面 `ryzen-9800x3d-exploded.html`
里提取内联的 three.js（r128）和「原版手势模块」，输出 `out/ryzen-9800x3d-studio.html`。
构建是确定性的：同一份源码加上同一份原版页面，两次构建的产物逐字节相同；
仓库里的 `index.html` 就是它的输出（复制到根目录并删掉 `out/`）。

> 原版页面**没有放进本仓库**（它是本项目的前身，660 KB）。要重新构建，把它放到下面任一位置：
> `RYZEN_ORIG` 环境变量指向的路径、`upstream/ryzen-9800x3d-exploded.html`、
> 或与本项目同级的目录。只想要成品的话不用构建，`index.html` 已经是最新的。

## 自测

- 手势 / 相机回归：`index.html?selftest=1`，结果直接覆盖在页面上，也会写入标题
  `SELFTEST n/12`。**不依赖摄像头**，通过 `RYZEN.Gesture.feed(landmarks, tMs)` 注入合成关键点。
- 手势加载诊断：`gesture-check.html`，单独看模型能不能加载、关键点有没有进来。
- 视觉回归截图：
  - `?shot=top&bg=white&mode=real` 1600×1600 正交俯视
  - `?shot=front` / `?shot=right` / `?shot=iso` / `?shot=explode-50` / `?shot=explode-100`
  - `?shot=text` / `?shot=pads` / `?shot=corner` 局部特写
  - 可加 `&bg=dark`、`&mode=studio|tech|real`

## 已知限制

- 内部裸片堆叠（CCD / IOD / 3D V-Cache / TIM）依据公开资料建模，属于**结构示意**，
  不是从实物剖面反推的精确尺寸；顶盖、基板、焊盘、丝印按参考照片标定。
- 摄像头手势需要浏览器安全上下文和摄像头；`file://` 下模型走 CDN，要完全离线请用 `start.cmd` 走 http。
- Safari 未验证；推荐 Chrome / Edge 110+。
- 手势校准需要真实摄像头，本仓库只跑过合成关键点回归，**未做真人摄像头实机验证**。
- 首次点「手势」要下载约 24 MB 模型（Pages 或本地 `vendor/` 都是这个量级），之后浏览器会缓存。

## 许可证与声明

本项目代码以 [MIT](LICENSE) 发布。内置的 three.js（MIT）和 MediaPipe Hands（Apache-2.0）
版权归各自作者所有，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，
MediaPipe 的许可证全文在 [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt)。

AMD、Ryzen、3D V-Cache 是 Advanced Micro Devices, Inc. 的商标。
本项目是对该产品的粉丝向三维再创作，与 AMD 没有任何隶属或背书关系。

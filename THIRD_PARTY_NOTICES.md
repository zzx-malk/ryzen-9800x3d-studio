# 第三方组件声明

本仓库除自带代码（见 `LICENSE`，MIT）外，还内联或分发了下列第三方组件。
它们各自保留原有许可证，不受本仓库 MIT 许可证覆盖。

## 1. three.js r128

- 位置：`index.html` 中内联（构建时从原版页面提取，`THREE.REVISION` 为 128）
- 许可证：MIT
- 版权：Copyright © 2010-2021 three.js authors
- 主页：<https://threejs.org>

```
The MIT License

Copyright © 2010-2021 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 2. MediaPipe Hands

- 位置：`vendor/mediapipe/`（10 个文件，约 24 MB），未放在这里的部署会回退到 npm CDN
- 版本：`@mediapipe/hands@0.4.1675469240`
- 许可证：Apache License 2.0，全文见 [`licenses/Apache-2.0.txt`](licenses/Apache-2.0.txt)
- 版权：Copyright 2020 The MediaPipe Authors / Google LLC
- 主页：<https://github.com/google-ai-edge/mediapipe>

`vendor/mediapipe/` 中的文件与 npm 上同一版本的产物逐字节一致，未做任何修改。
如果分发本项目的页面，请一并保留 `licenses/Apache-2.0.txt` 和本文件。

## 3. 商标与素材

- AMD、Ryzen、3D V-Cache 是 Advanced Micro Devices, Inc. 的商标或注册商标。
  本项目是对该产品的**粉丝向三维再创作**，与 AMD 没有任何隶属或背书关系。
- 页面中的 AMD / RYZEN 字标是用 Canvas 矢量路径绘制的示意图形，没有内嵌厂商的字体或图片文件。
- 顶盖、基板、焊盘、丝印按公开的产品照片标定；内部裸片堆叠（CCD / IOD / 3D V-Cache / 焊透层）
  依据公开资料建模，属于**结构示意**，不是从实物剖面反推的精确尺寸，不能用于工程用途。

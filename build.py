"""把 src/ 下的模块拼成单文件 HTML。
three.js 与「原版手势模块」都从原文件提取，保证与原版行为一致。"""
import os, pathlib, re, sys

BASE = pathlib.Path(__file__).parent
SRC = BASE / 'src'
OUT = BASE / 'out'

# 原版 ryzen-9800x3d-exploded.html 不随仓库分发（它是本项目的前身）。
# 构建时按下面的顺序找它，任选一种方式放好即可：
#   1. 环境变量 RYZEN_ORIG 指向该文件
#   2. ./upstream/ryzen-9800x3d-exploded.html
#   3. 与本项目同级目录下的 ryzen-9800x3d-exploded.html
ORIG_CANDIDATES = [
    pathlib.Path(os.environ['RYZEN_ORIG']) if os.environ.get('RYZEN_ORIG') else None,
    BASE / 'upstream' / 'ryzen-9800x3d-exploded.html',
    BASE.parent / 'ryzen-9800x3d-exploded.html',
]


def find_orig():
    for cand in ORIG_CANDIDATES:
        if cand and cand.is_file():
            return cand
    raise SystemExit(
        '找不到原版 ryzen-9800x3d-exploded.html，无法重建 index.html。\n'
        '请把它放到下面任一位置后重试：\n'
        + '\n'.join('  - %s' % c for c in ORIG_CANDIDATES if c))


def main():
    html = (SRC / 'index.html').read_text(encoding='utf-8')
    orig = find_orig().read_text(encoding='utf-8')

    # 1) three.js（内联 UMD）
    i = orig.index('<script>/**')
    j = orig.index('</script>', i) + len('</script>')
    three = orig[i:j]
    if 'THREE' not in three:
        raise SystemExit('three.js 提取失败')

    # 2) 原版手势模块（整段，含它自己的 CDN 加载 / 取帧 / 状态机 / 面板逻辑）
    marker = '/* 摄像头手势控制'
    k = orig.index(marker)
    s = orig.rindex('<script>', 0, k)
    e = orig.index('</script>', k) + len('</script>')
    legacy = orig[s:e]
    if 'MediaPipe Hands' not in legacy or 'RYZEN_RIG' not in legacy:
        raise SystemExit('原版手势模块提取失败')

    # 3) 只注入两处钩子，其余逐字保留：
    #    a. 每帧结果里调用双手拆解模块（它自己判断姿势）
    #    b. 双手缩放之前先问一下：当前是不是“双手张开拆解”姿势
    call = "if (slots[0].present && mode !== 'none') applyGesture();"
    if legacy.count(call) != 1:
        raise SystemExit('钩子注入点 1 未找到')
    legacy = legacy.replace(
        call,
        "if (window.__TWO_HAND_EXPLODE__) window.__TWO_HAND_EXPLODE__.update(results, { mode: mode });\n    " + call,
    )

    zoom = "rig.zoomBy(Math.pow(1 / r, ZOOM_EXP_TWO));"
    if legacy.count(zoom) != 1:
        raise SystemExit('钩子注入点 2 未找到')
    legacy = legacy.replace(
        zoom,
        "if (!(window.__TWO_HAND_EXPLODE__ && window.__TWO_HAND_EXPLODE__.active)) " + zoom,
    )

    # 4) 停用捏合手势：阈值归零 → decideMode 里的 pinch 分支永远不成立
    for old, new, tag in [
        ("const PINCH_IN = 0.46;", "const PINCH_IN = 0;", '捏合进入阈值'),
        ("const PINCH_OUT = 0.62;", "const PINCH_OUT = 0;", '捏合松开阈值'),
    ]:
        if legacy.count(old) != 1:
            raise SystemExit('捏合阈值未找到：' + tag)
        legacy = legacy.replace(old, new)

    # 5) 面板文案跟着换（找不到就跳过，不影响功能）
    for old, new in [
        ("idle: '张开手掌或捏合'", "idle: '张开手掌'"),
        ("rotate: '手掌移动 · 旋转'", "rotate: '移动旋转 · 前后推拉缩放'"),
        ("two: '双手 · 缩放 / 平移'", "two: '拉开拆解 · 靠拢组装 · 握拳复位'"),
        ("pinch: '捏合 · 缩放 / 拖动'", "pinch: '捏合（已停用）'"),
    ]:
        if old in legacy:
            legacy = legacy.replace(old, new)

    # 6) 识别节流：原版每个视频帧都 send，一秒能跑 30 次推理，
    #    每次十几毫秒全占主线程 → 渲染掉帧、帧率抖。改成按时间间隔送（默认 20fps）。
    pump_cond = "if (video.readyState >= 2 && !busy && hands && video.currentTime !== lastVideoTime) {"
    if legacy.count(pump_cond) != 1:
        raise SystemExit('取帧条件未找到')
    legacy = legacy.replace(
        pump_cond,
        "if (video.readyState >= 2 && !busy && hands && video.currentTime !== lastVideoTime &&\n"
        "          (!window.__GSL__ || performance.now() - window.__GSL__ >= (window.__GFPS_INTERVAL__ || 50))) {",
    )

    pump_stamp = "        lastVideoTime = video.currentTime;\n        busy = true;"
    if legacy.count(pump_stamp) != 1:
        raise SystemExit('取帧时间戳注入点未找到')
    legacy = legacy.replace(
        pump_stamp,
        "        lastVideoTime = video.currentTime;\n        window.__GSL__ = performance.now();\n        busy = true;",
    )

    # 7) 让设置里的“兼容模式（轻量模型）”真正生效（原版这里硬编码 1）
    if legacy.count("modelComplexity: 1,") != 1:
        raise SystemExit('modelComplexity 未找到')
    legacy = legacy.replace(
        "modelComplexity: 1,",
        "modelComplexity: (window.__GCOMPLEX__ === 0 ? 0 : 1),",
    )

    # 8) 本地优先：走 http(s) 时先试 vendor/mediapipe/，取不到再退回 CDN。
    #    原版模块只会读 CDN，本地 vendor/ 一直没被用到；这里补上探测。
    #    （vendor/ 里的 10 个文件与 npm 上 0.4.1675469240 逐字节一致，可以放心替换。）
    #    file:// 下浏览器不允许 fetch 本地文件，保持纯 CDN 行为不变。
    loader_old = """  async function ensureHandsScript() {
    if (typeof window.Hands === 'function') return;
    let lastErr = null;
    for (let i = 0; i < CDNS.length; i++) {
      try {
        await loadScript(CDNS[i] + 'hands.js', 12000);
        if (typeof window.Hands === 'function') { mpBase = CDNS[i]; return; }
      } catch (e) { lastErr = e; }
    }"""
    loader_new = """  async function ensureHandsScript() {
    if (typeof window.Hands === 'function') return;
    let order = CDNS;
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      try {
        if ((await fetch('vendor/mediapipe/hands.binarypb', { cache: 'no-store' })).ok) {
          order = ['vendor/mediapipe/'].concat(CDNS);
        }
      } catch (e) { /* 没有本地资源就只用 CDN */ }
    }
    let lastErr = null;
    for (let i = 0; i < order.length; i++) {
      try {
        await loadScript(order[i] + 'hands.js', 12000);
        if (typeof window.Hands === 'function') { mpBase = order[i]; return; }
      } catch (e) { lastErr = e; }
    }"""
    if legacy.count(loader_old) != 1:
        raise SystemExit('手势加载器未找到')
    legacy = legacy.replace(loader_old, loader_new)

    parts = []
    for f in sorted((SRC / 'js').glob('*.js')):
        code = f.read_text(encoding='utf-8')
        parts.append('<script>\n/* ---- %s ---- */\n%s\n</script>' % (f.name, code))

    out = (html
           .replace('<!--THREE-->', three)
           .replace('<!--APP-->', '\n'.join(parts) + '\n<!-- 原版手势模块（逐字搬入） -->\n' + legacy))
    OUT.mkdir(exist_ok=True)
    dest = OUT / 'ryzen-9800x3d-studio.html'
    dest.write_text(out, encoding='utf-8')
    print('built %s  %.0f KB  (%d 自研模块 + 原版手势模块)' % (dest, dest.stat().st_size / 1024, len(parts)))


if __name__ == '__main__':
    main()

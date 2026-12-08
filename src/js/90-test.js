/* =========================================================================
 * 90 · test — 无摄像头的手势回归测试（?selftest=1）
 *   所有用例共用一条单调时钟，避免状态机里绝对时间戳互相污染。
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN, CFG = RYZEN.CFG, G = RYZEN.Gesture, Cam = RYZEN.Cam, Scene = RYZEN.Scene;
  var T = RYZEN.Test = {};
  var ASPECT = 4 / 3;
  var NOW = 0;

  /* 21 个关键点模板（镜像后的 u/v 空间，v 向下） */
  var BASE = [
    [0.667, 0.720],
    [0.630, 0.660], [0.600, 0.630], [0.560, 0.600], [0.520, 0.575],
    [0.600, 0.580], [0.597, 0.520], [0.592, 0.470], [0.588, 0.425],
    [0.667, 0.560], [0.667, 0.490], [0.667, 0.435], [0.667, 0.385],
    [0.733, 0.570], [0.737, 0.505], [0.741, 0.450], [0.745, 0.400],
    [0.790, 0.600], [0.800, 0.550], [0.810, 0.505], [0.820, 0.470]
  ];
  var FINGERS = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];

  function hand(u, v, opt) {
    opt = opt || {};
    var p = BASE.map(function (q) { return [q[0], q[1]]; });
    var scale = opt.scale || 1;

    if (opt.pinch) {
      p[1] = [0.632, 0.662];
      p[2] = [0.618, 0.600];
      p[3] = [0.600, 0.500];
      p[4] = [0.590, 0.443];
    }
    if (opt.fist) {
      /* 真实握拳是「指尖折回掌心」：指节按不同比例收，指尖要比 PIP 更靠近腕部 */
      var CURL = [0.90, 0.60, 0.32];
      FINGERS.forEach(function (f) {
        var w = p[0];
        for (var i = 1; i < 4; i++) {
          var k = CURL[i - 1];
          p[f[i]][0] = w[0] + (p[f[i]][0] - w[0]) * k;
          p[f[i]][1] = w[1] + (p[f[i]][1] - w[1]) * k;
        }
      });
    }

    var out = [];
    for (var k = 0; k < 21; k++) {
      var du = (p[k][0] - 0.667) * scale;
      var dv = (p[k][1] - 0.720) * scale;
      var uu = u + du, vv = v + dv;
      out.push({ x: 1 - uu / ASPECT, y: vv, z: 0 });
    }
    return out;
  }

  function reset() {
    G.resetTest();
    Cam.setView('def', true);
    Cam.theta = CFG.cam.theta; Cam.phi = CFG.cam.phi; Cam.radius = CFG.cam.radius;
    Cam.want.theta = CFG.cam.theta; Cam.want.phi = CFG.cam.phi; Cam.want.radius = CFG.cam.radius;
    Cam.want.x = 0; Cam.want.y = 0.7; Cam.want.z = 0;
    Cam.target.set(0, 0.7, 0);
    Cam.userZoom = 1;
    Cam.ortho = false; Cam.camera = Cam.persp;
    Scene.setExplode(0, false);
    Scene.explode = 0;
    Scene.applyExplode();
    Scene.selected = null;
  }

  function runCase(name, fn) {
    var r;
    try { r = fn(); } catch (e) { r = { pass: false, detail: '异常 ' + e.message }; }
    T.results.push({ name: name, pass: !!r.pass, detail: r.detail || '' });
  }

  var tSeed = 12345;
  function jit(amp) {
    tSeed = (tSeed * 16807) % 2147483647;
    return (tSeed / 2147483647 - 0.5) * 2 * amp;
  }

  T.results = [];
  T.run = function () {
    T.results = [];
    NOW = 0;

    /* 01 静止抖动 */
    runCase('静止抖动不漂移', function () {
      reset();
      var th0 = Cam.want.theta;
      for (var i = 0; i < 100; i++) {
        NOW += 33;
        G.feed([hand(0.66 + jit(0.0012), 0.55 + jit(0.0012), {})], NOW);
      }
      var deg = Math.abs(Cam.want.theta - th0) * 57.3;
      return { pass: deg < 2.5, detail: '100 帧漂移 ' + deg.toFixed(2) + '°（阈值 2.5°）' };
    });

    /* 02 单手旋转 */
    runCase('单手旋转', function () {
      reset();
      for (var i = 0; i < 8; i++) { NOW += 33; G.feed([hand(0.66, 0.55, { fist: true })], NOW); }
      var th1 = Cam.want.theta;
      for (var k = 1; k <= 15; k++) { NOW += 33; G.feed([hand(0.66 + k * 0.012, 0.55, { fist: true })], NOW); }
      var d = Math.abs(Cam.want.theta - th1);
      return { pass: d > 0.12 && d < 0.40, detail: '旋转 ' + (d * 57.3).toFixed(1) + '°（期望 7-23°）' };
    });

    /* 03 捏合平移独立 */
    runCase('捏合平移独立于缩放/拆解', function () {
      reset();
      for (var i = 0; i < 8; i++) { NOW += 33; G.feed([hand(0.66, 0.55, { pinch: true })], NOW); }
      var r0 = Cam.want.radius, e0 = Scene.explodeTarget, th0 = Cam.want.theta;
      for (var k = 1; k <= 10; k++) { NOW += 33; G.feed([hand(0.66 + k * 0.01, 0.55, { pinch: true })], NOW); }
      var moved = Math.abs(Cam.want.x) + Math.abs(Cam.want.z);
      var ok = moved > 1 && Math.abs(Cam.want.radius - r0) < 0.01 && Math.abs(Scene.explodeTarget - e0) < 0.01 && Math.abs(Cam.want.theta - th0) < 0.01;
      return { pass: ok, detail: '平移 ' + moved.toFixed(1) + 'mm，缩放 Δ' + (Cam.want.radius - r0).toFixed(2) + '，拆解 Δ' + (Scene.explodeTarget - e0).toFixed(2) };
    });

    /* 04 双手缩放 */
    runCase('双手缩放不改拆解', function () {
      reset();
      for (var i = 0; i < 10; i++) {
        NOW += 33;
        G.feed([hand(0.45, 0.55, { pinch: true }), hand(0.75, 0.55, { pinch: true })], NOW);
      }
      var r0 = Cam.want.radius, e0 = Scene.explodeTarget;
      for (var k = 1; k <= 10; k++) {
        NOW += 33;
        var half = 0.15 + k * 0.008;
        G.feed([hand(0.60 - half, 0.55, { pinch: true }), hand(0.60 + half, 0.55, { pinch: true })], NOW);
      }
      var ratio = Cam.want.radius / r0;
      return { pass: ratio < 0.9 && ratio > 0.5 && Math.abs(Scene.explodeTarget - e0) < 0.01, detail: '半径 ×' + ratio.toFixed(2) + '，拆解 Δ' + (Scene.explodeTarget - e0).toFixed(2) };
    });

    /* 05 双手拆解 */
    runCase('双手拆解不改缩放', function () {
      reset();
      for (var i = 0; i < 10; i++) { NOW += 33; G.feed([hand(0.45, 0.55, {}), hand(0.75, 0.55, {})], NOW); }
      var r0 = Cam.want.radius, e0 = Scene.explodeTarget;
      for (var k = 1; k <= 12; k++) {
        NOW += 33;
        var half = 0.15 + k * 0.008;
        G.feed([hand(0.60 - half, 0.55, {}), hand(0.60 + half, 0.55, {})], NOW);
      }
      var grow = Scene.explodeTarget - e0;
      return { pass: grow > 0.12 && Math.abs(Cam.want.radius - r0) < 0.02, detail: '拆解 +' + grow.toFixed(2) + '，缩放 Δ' + (Cam.want.radius - r0).toFixed(3) };
    });

    /* 06 边界反向 */
    runCase('拆解到 100% 后反向立即生效', function () {
      reset();
      Scene.setExplode(1);
      for (var i = 0; i < 10; i++) { NOW += 33; G.feed([hand(0.30, 0.55, {}), hand(0.90, 0.55, {})], NOW); }
      var e1 = Scene.explodeTarget;
      for (var k = 1; k <= 6; k++) {
        NOW += 33;
        G.feed([hand(0.30 + k * 0.012, 0.55, {}), hand(0.90 - k * 0.012, 0.55, {})], NOW);
      }
      return { pass: e1 >= 0.995 && Scene.explodeTarget < 0.98, detail: '饱和 ' + e1.toFixed(2) + ' → 反向 ' + Scene.explodeTarget.toFixed(2) };
    });

    /* 07 丢帧保持 */
    runCase('短时丢帧保持不跳变', function () {
      reset();
      for (var i = 0; i < 8; i++) { NOW += 33; G.feed([hand(0.66, 0.55, {})], NOW); }
      var th0 = Cam.want.theta;
      NOW += 33; G.feed([], NOW);
      NOW += 33; G.feed([], NOW);
      var held = G.state.mode;
      for (var k = 0; k < 6; k++) { NOW += 33; G.feed([hand(0.66, 0.55, {})], NOW); }
      var jump = Math.abs(Cam.want.theta - th0);
      return { pass: held === 'hold' && jump < 0.05, detail: '丢帧状态 ' + held + '，重捕获跳变 ' + (jump * 57.3).toFixed(2) + '°' };
    });

    /* 08 第二只手误入 */
    runCase('第二只手误入不误触发拆解', function () {
      reset();
      for (var i = 0; i < 8; i++) { NOW += 33; G.feed([hand(0.66, 0.55, {})], NOW); }
      var m0 = G.state.mode;
      for (var k = 0; k < 10; k++) {
        NOW += 33;
        G.feed([hand(0.62, 0.55, {}), hand(0.92, 0.62, { fist: true })], NOW);
      }
      var m1 = G.state.mode;
      return { pass: m0 === 'orbit' && m1 !== 'explode' && m1 !== 'zoom', detail: m0 + ' → ' + m1 };
    });

    /* 09 快速切换 */
    runCase('快速捏合/张开不抖动', function () {
      reset();
      var changes = 0, last = G.state.mode;
      for (var i = 0; i < 30; i++) {
        NOW += 33;
        G.feed([hand(0.66, 0.55, i % 2 ? { pinch: true } : {})], NOW);
        if (G.state.mode !== last) { changes++; last = G.state.mode; }
      }
      return { pass: changes <= 4, detail: '30 帧内模式切换 ' + changes + ' 次' };
    });

    /* 10 帧率一致性 */
    runCase('不同帧率手感一致', function () {
      function sweep(dt, steps) {
        reset();
        for (var i = 0; i < 8; i++) { NOW += dt; G.feed([hand(0.60, 0.55, {})], NOW); }
        var a = Cam.want.theta;
        for (var k = 1; k <= steps; k++) { NOW += dt; G.feed([hand(0.60 + 0.18 * k / steps, 0.55, {})], NOW); }
        return Math.abs(Cam.want.theta - a);
      }
      var a = sweep(16, 20), b = sweep(40, 8);
      var diff = Math.abs(a - b) / Math.max(0.001, a);
      return { pass: diff < 0.2, detail: '16ms: ' + (a * 57.3).toFixed(1) + '° / 40ms: ' + (b * 57.3).toFixed(1) + '°，差 ' + (diff * 100).toFixed(0) + '%' };
    });

    /* 11 正交俯视 */
    runCase('正上方视角角度精确', function () {
      reset();
      Cam.setView('top', true);
      Cam.update(0.016);
      var ok = Math.abs(Cam.phi) < 1e-6 && Cam.ortho === true;
      var dir = Cam.orthoCam.position.clone().sub(Cam.target).normalize();
      return { pass: ok && dir.y > 0.999, detail: 'phi=' + Cam.phi.toFixed(4) + ' ortho=' + Cam.ortho + ' dirY=' + dir.y.toFixed(3) };
    });

    /* 12 复位精度 */
    runCase('拆解 100% 后组装回到原位', function () {
      reset();
      Scene.setExplode(1);
      Scene.explode = 1;
      Scene.applyExplode();
      Scene.setExplode(0);
      Scene.explode = 0;
      Scene.applyExplode();
      var p = Scene.byId.ihs.group.position;
      var d = Math.hypot(p.x - 0, p.y - 0.02, p.z - 0);
      return { pass: d < 1e-6, detail: '顶盖复位误差 ' + d.toExponential(1) + 'mm' };
    });

    var pass = T.results.filter(function (r) { return r.pass; }).length;
    var lines = ['手势 / 相机回归测试  ' + pass + '/' + T.results.length + ' 通过', ''];
    T.results.forEach(function (r, i) {
      lines.push((r.pass ? 'PASS  ' : 'FAIL  ') + ('0' + (i + 1)).slice(-2) + '  ' + r.name + '   ' + r.detail);
    });
    var text = lines.join('\n');
    var el = document.getElementById('selftest');
    if (el) { el.textContent = text; el.classList.add('on'); }
    try { document.title = 'SELFTEST ' + pass + '/' + T.results.length; } catch (e) {}
    console.log(text);
    T.summary = { pass: pass, total: T.results.length, text: text };
  };
})(window);

/* =========================================================================
 * 96 · two-hand-explode
 *   在原版手势模块的“双手模式”上加一个姿势分支：
 *     · 两只手都张开（≥3 指伸直）→ 间距拉开 = 拆解，靠拢 = 组装
 *     · 两只手都捏合            → 仍走原版的双手缩放
 *   原版模块只在两处被构建脚本注入：调用本钩子、以及双手缩放前判一下 active。
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN;
  var TIPS = [8, 12, 16, 20], PIPS = [6, 10, 14, 18];

  function handInfo(lms, aspect) {
    var P = new Array(21);
    for (var i = 0; i < 21; i++) P[i] = { x: (1 - lms[i].x) * aspect, y: lms[i].y };
    var palm = Math.max(1e-4, Math.hypot(P[0].x - P[9].x, P[0].y - P[9].y));
    var ext = 0;
    for (var k = 0; k < 4; k++) {
      var td = Math.hypot(P[TIPS[k]].x - P[0].x, P[TIPS[k]].y - P[0].y);
      var pd = Math.hypot(P[PIPS[k]].x - P[0].x, P[PIPS[k]].y - P[0].y);
      if (td > pd * 1.05) ext++;
    }
    var u = (P[0].x + P[5].x + P[9].x + P[13].x + P[17].x) / 5;
    var v = (P[0].y + P[5].y + P[9].y + P[13].y + P[17].y) / 5;
    return { u: u, v: v, ext: ext, palm: palm };
  }

  var prev = 0;
  var announced = false;
  var stillSince = 0;
  var frozen = false;
  var braking = false;
  var lastPalm = 0;          /* 单手深度缩放：上一帧的掌长 */
  var depthAnnounced = false;
  var fistSince = 0;         /* 合拳开始时间 */
  var resetDone = false;     /* 本次合拳是否已经触发过复位 */

  /* 把镜头缩放钉死在当前值：目标 = 当前，缓动立刻结束，不再有任何惯性 */
  function freezeZoom() {
    var Cam = RYZEN.Cam;
    if (!Cam) return;
    Cam.want.radius = Cam.radius;
    Cam.userZoom = Cam.radius / RYZEN.CFG.cam.radius;
  }

  function toast(msg, ms) {
    if (RYZEN.UI && RYZEN.UI.toast) RYZEN.UI.toast(msg, ms || 2600);
  }

  /* 合拳复位：拆解归零 + 视角回默认 + 取消选中 / 自动旋转 */
  function doReset() {
    var S = RYZEN.Scene, Cam = RYZEN.Cam;
    if (S) { S.setExplode(0); S.select(null); }
    if (Cam) {
      Cam.setSpin(false);
      Cam.userZoom = 1;
      Cam.reset();
    }
    var spinBtn = document.getElementById('spin');
    if (spinBtn) spinBtn.classList.remove('on');
    var vbs = document.querySelectorAll('#views .vb');
    for (var i = 0; i < vbs.length; i++) vbs[i].classList.remove('on');
    toast('合拳复位：视角与拆解已归零', 2400);
  }

  function announce() {
    if (announced) return;
    announced = true;
    toast('双手张开：拉开 = 拆解，靠拢 = 组装；握拳 0.8 秒 = 复位', 3800);
  }

  var api = {
    active: false,
    /* 由原版模块的 processResults 每帧调用 */
    update: function (results, ctx) {
      var list = (results && results.multiHandLandmarks) || [];
      var video = document.getElementById('gvideo');
      var aspect = (video && video.videoWidth && video.videoHeight)
        ? video.videoWidth / video.videoHeight : (4 / 3);

      var info0 = list.length > 0 ? handInfo(list[0], aspect) : null;
      var info1 = list.length > 1 ? handInfo(list[1], aspect) : null;

      /* ---- 合拳复位：任一只手合拳并保持 0.8 秒 ----
         期间屏蔽其它手势并钉住缩放，避免复位过程中镜头还在动。 */
      var allFists = info0 && info0.ext <= 1 && (!info1 || info1.ext <= 1);
      if (allFists) {
        var nowMs = Date.now();
        if (!fistSince) fistSince = nowMs;
        if (!resetDone && nowMs - fistSince > 800) {
          resetDone = true;
          doReset();
        }
        api.active = true;
        freezeZoom();
        lastPalm = 0; prev = 0; stillSince = 0; frozen = false;
        return;
      }
      fistSince = 0;
      resetDone = false;

      /* ---- 单手深度缩放：张开的手远离摄像头 = 缩小，靠近 = 放大 ----
         用掌长（腕 0 → 中指根 9）当距离代理：远了投影变短，近了变长。 */
      if (list.length === 1 && ctx && ctx.mode === 'rotate') {
        var one = info0;
        if (one.ext >= 3) {
          if (!lastPalm) {
            lastPalm = one.palm;
          } else {
            var pr = one.palm / lastPalm;
            if (Math.abs(pr - 1) > 0.025) {
              /* pr < 1 = 手变远 → 半径变大（缩小）；pr > 1 = 靠近 → 放大 */
              RYZEN.Cam.zoomBy(Math.pow(lastPalm / one.palm, 1.1));
              lastPalm = one.palm;
              if (!depthAnnounced) {
                depthAnnounced = true;
                toast('张开手掌前后推拉：远离 = 缩小，靠近 = 放大', 3200);
              }
            }
          }
        } else {
          lastPalm = 0;   /* 半握时不参与深度缩放 */
        }
      } else {
        lastPalm = 0;
      }

      if (!ctx || ctx.mode !== 'two' || list.length < 2 || !info1) {
        api.active = false; prev = 0; stillSince = 0; frozen = false; braking = false; return;
      }
      var a = info0;
      var b = info1;

      /* 双手握拳已在上面处理（复位）；这里只剩“一支拳 + 一只张开”的混合姿势 */
      braking = false;

      /* 只有“两只手都张开”才是拆解姿势；任一只手捏着就走原版的缩放 */
      if (a.ext < 3 || b.ext < 3) {
        api.active = false; prev = 0; stillSince = 0; frozen = false; return;
      }

      api.active = true;
      var d = Math.hypot(a.u - b.u, a.v - b.v);
      if (!prev) { prev = d; announce(); return; }

      var delta = d - prev;
      if (Math.abs(delta) > 0.0015) {
        RYZEN.Scene.setExplode(RYZEN.Scene.explodeTarget + delta * 2.2);
        prev = d;
        stillSince = 0;
        frozen = false;
      } else if (!frozen) {
        /* 手停住 150ms：顺手把残余的缩放缓动也吃掉，画面立刻定住 */
        if (!stillSince) stillSince = Date.now();
        else if (Date.now() - stillSince > 150) { freezeZoom(); frozen = true; }
      }
    },
    /* 自检用：手动喂两个手的位置 */
    _debug: { handInfo: handInfo, freeze: freezeZoom }
  };
  global.__TWO_HAND_EXPLODE__ = api;

  /* ---------------- 自检：?twohandtest=1 ----------------
     不需要摄像头，直接喂合成关键点，检查“分离→拆解、靠拢→组装”。 */
  function mkHand(u, v, fist, scale) {
    var s = scale || 1;
    var pts = [[u, v]];
    /* 拇指 4 点 */
    pts.push([u - 0.06, v - 0.02], [u - 0.08, v - 0.04], [u - 0.10, v - 0.06], [u - 0.12, v - 0.08]);
    /* 食指 / 中指 / 无名 / 小指，各 4 点 */
    var xs = [-0.055, -0.018, 0.018, 0.055];
    for (var f = 0; f < 4; f++) {
      var x = u + xs[f];
      if (fist) pts.push([x, v - 0.06], [x, v - 0.05], [x, v - 0.03], [x, v - 0.02]);
      else pts.push([x, v - 0.06], [x, v - 0.10], [x, v - 0.14], [x, v - 0.18]);
    }
    return pts.map(function (p) {
      var uu = u + (p[0] - u) * s;
      var vv = v + (p[1] - v) * s;
      return { x: 1 - uu / (4 / 3), y: vv, z: 0 };
    });
  }

  /* 合拳复位自检：握拳保持 0.8 秒后，拆解归零并开始回默认视角的过渡 */
  if (/fisttest/.test(location.search)) {
    setTimeout(function () {
      try {
        RYZEN.Scene.setExplode(0.6);
        RYZEN.Cam.want.radius = RYZEN.CFG.cam.radius * 1.6;
        var fist = mkHand(0.60, 0.55, true, 1.0);
        api.update({ multiHandLandmarks: [fist] }, { mode: 'rotate' });
        setTimeout(function () {
          api.update({ multiHandLandmarks: [fist] }, { mode: 'rotate' });
          var ok = RYZEN.Scene.explodeTarget === 0 && !!RYZEN.Cam.transition;
          document.title = 'FIST ' + (ok ? 'OK' : 'FAIL') +
            ' ex=' + RYZEN.Scene.explodeTarget + ' trans=' + (RYZEN.Cam.transition ? 1 : 0);
        }, 950);
      } catch (e) {
        document.title = 'FIST ERR ' + e.message;
      }
    }, 900);
  }

  /* 深度缩放自检：手变远（掌长变小）→ 半径变大；靠近 → 半径变小 */
  if (/depthtest/.test(location.search)) {
    setTimeout(function () {
      try {
        var Cam = RYZEN.Cam, CFG = RYZEN.CFG;
        Cam.want.radius = CFG.cam.radius;
        Cam.radius = CFG.cam.radius;
        Cam.userZoom = 1;
        api.update({ multiHandLandmarks: [mkHand(0.60, 0.55, false, 1.0)] }, { mode: 'rotate' });
        var r0 = Cam.want.radius;
        api.update({ multiHandLandmarks: [mkHand(0.60, 0.55, false, 0.70)] }, { mode: 'rotate' });
        var far = Cam.want.radius;
        api.update({ multiHandLandmarks: [mkHand(0.60, 0.55, false, 1.25)] }, { mode: 'rotate' });
        var near = Cam.want.radius;
        var pass = far > r0 * 1.05 && near < far * 0.9;
        document.title = 'DEPTH ' + (pass ? 'OK' : 'FAIL') +
          ' r0=' + r0.toFixed(1) + ' far=' + far.toFixed(1) + ' near=' + near.toFixed(1);
      } catch (e) {
        document.title = 'DEPTH ERR ' + e.message;
      }
    }, 900);
  }

  if (/twohandtest/.test(location.search)) {
    setTimeout(function () {
      try {
        RYZEN.Scene.setExplode(0, false);
        api.update({ multiHandLandmarks: [mkHand(0.40, 0.55), mkHand(0.80, 0.55)] }, { mode: 'two' });
        api.update({ multiHandLandmarks: [mkHand(0.34, 0.55), mkHand(0.86, 0.55)] }, { mode: 'two' });
        var up = RYZEN.Scene.explodeTarget;
        api.update({ multiHandLandmarks: [mkHand(0.46, 0.55), mkHand(0.74, 0.55)] }, { mode: 'two' });
        var down = RYZEN.Scene.explodeTarget;

        /* 握拳刹车：先制造一个“还在缩放”的目标，再喂双拳 */
        RYZEN.Cam.radius = 118;
        RYZEN.Cam.want.radius = 200;
        api.update({ multiHandLandmarks: [mkHand(0.45, 0.55, true), mkHand(0.75, 0.55, true)] }, { mode: 'two' });
        var braked = Math.abs(RYZEN.Cam.want.radius - RYZEN.Cam.radius) < 0.01;

        var pass = up > 0.1 && down < up - 0.05 && braked;
        document.title = 'TWO ' + (pass ? 'OK' : 'FAIL') +
          ' up=' + up.toFixed(2) + ' down=' + down.toFixed(2) + ' brake=' + (braked ? 1 : 0);
      } catch (e) {
        document.title = 'TWO ERR ' + e.message;
      }
    }, 900);
  }
})(window);

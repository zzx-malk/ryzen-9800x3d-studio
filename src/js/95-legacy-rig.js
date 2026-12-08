/* =========================================================================
 * 95 · legacy-rig — 给原版手势模块提供相机接口
 *   原版 ryzen-9800x3d-exploded.html 里的手势 IIFE 依赖 window.RYZEN_RIG，
 *   这里把它的 orbit/pan/zoom 映射到本项目的相机上，其余保持原样。
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN;
  if (!RYZEN || !RYZEN.Cam) return;
  var Cam = RYZEN.Cam, Scene = RYZEN.Scene, CFG = RYZEN.CFG;

  global.__LEGACY_GESTURE__ = true;
  /* 原版手势模块的运行时参数：识别间隔（默认 20fps）与模型复杂度 */
  global.__GFPS_INTERVAL__ = (CFG.gesture && CFG.gesture.hiFps) ? 33 : 50;
  global.__GCOMPLEX__ = (CFG.gesture && CFG.gesture.complexity === 0) ? 0 : 1;
  try { document.body.dataset.legacy = '1'; } catch (e) {}
  var hideStat = function () {
    var el = document.querySelector('.gfoot.gstat');
    if (el) el.style.display = 'none';
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hideStat);
  else setTimeout(hideStat, 0);

  function vh() { return global.innerHeight || 900; }

  global.RYZEN_RIG = {
    /* 原版：theta -= du * innerHeight * 0.0062；本页 orbitNorm 内部乘 2.35 */
    orbit: function (du, dv) {
      var k = vh() * 0.0062 / 2.35;
      Cam.orbitNorm(du * k, dv * k);
    },
    zoomBy: function (f) { Cam.zoomBy(f); },
    zoomTo: function (v) {
      if (!(v > 0)) return;
      Cam.userZoom = v;
      Cam.setZoom(CFG.cam.radius * v);
    },
    getZoom: function () { return Cam.userZoom; },
    panBy: function (du, dv) { Cam.panNorm(du, dv); },
    resetPan: function () {
      Cam.want.x = 0; Cam.want.z = 0;
      Cam.want.y = 0.7 + (Scene ? Scene.explode * 14 : 0);
    },
    status: function () { return Cam.state(); }
  };

  setTimeout(function () {
    try {
      var cv = document.getElementById('gcanvas');
      document.body.dataset.guard = [
        window.RYZEN_RIG ? 1 : 0,
        document.getElementById('gesture') ? 1 : 0,
        document.getElementById('gvideo') ? 1 : 0,
        cv ? 1 : 0,
        cv && cv.getContext ? 1 : 0,
        document.getElementById('gestureBtn') ? 1 : 0
      ].join('');
    } catch (e) {}
  }, 1500);

  /* 页面右上角的设置里那句“开启摄像头手势”也要走原版按钮 */
  RYZEN.legacyGestureToggle = function () {
    var b = document.getElementById('gestureBtn');
    if (b) b.click();
  };
})(window);

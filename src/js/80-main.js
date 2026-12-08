/* =========================================================================
 * 80 · main — 启动、渲染循环、自适应分辨率、截图模式
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN, CFG = RYZEN.CFG, U = RYZEN.U;
  var App = RYZEN.App = { fps: 60, frameMs: 16, ready: false };

  function fail(msg) {
    var loader = document.getElementById('loader');
    var err = document.getElementById('loaderErr');
    if (loader) { loader.classList.remove('hide'); loader.classList.add('failed'); }
    if (err) err.textContent = msg;
  }

  function quality() {
    var dpr = window.devicePixelRatio || 1;
    if (window.innerWidth < 760 || dpr > 2.2) return 'low';
    return 'high';
  }

  App.init = function () {
    var canvas = document.getElementById('stage');
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance'
      });
    } catch (e) {
      fail('当前环境不支持 WebGL，无法渲染三维模型。请使用 Chrome / Edge 打开，或检查显卡驱动。');
      return;
    }

    App.renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = CFG.light.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    var scene = new THREE.Scene();
    App.scene = scene;

    var bench = U.now();

    /* 配置（先读本地偏好，再生成材质） */
    if (RYZEN.UI) RYZEN.UI.loadCfg();

    RYZEN.MAT.buildTextures(quality());
    var M = RYZEN.MAT.build();
    App.M = M;

    RYZEN.Lighting.build(renderer, scene);
    RYZEN.Cam.init(renderer, canvas);
    RYZEN.Scene.build(renderer, scene);

    if (RYZEN.Gesture) RYZEN.Gesture.init();
    if (RYZEN.UI) {
      RYZEN.UI.buildLayers();
      RYZEN.UI.bind();
      RYZEN.UI.refreshSelection();
      RYZEN.UI.refreshExplode(0);
      var saved = 'studio';
      try { saved = localStorage.getItem('ryzen.mode') || 'studio'; } catch (e) {}
      RYZEN.UI.setMode(saved, true);
      RYZEN.UI.setGestureBtn(false);
    }

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    App.ready = true;
    try {
      document.title = 'AMD Ryzen 7 9800X3D · ' + RYZEN.VERSION;
      var verEl = document.getElementById('ver');
      if (verEl) verEl.textContent = RYZEN.VERSION;
    } catch (e) {}
    App.buildMs = U.now() - bench;

    var loader = document.getElementById('loader');
    if (loader) {
      setTimeout(function () { loader.classList.add('hide'); }, 120);
      setTimeout(function () { loader.style.display = 'none'; }, 900);
    }

    /* 截图 / 自测模式 */
    applyShot();

    App.last = U.now();
    requestAnimationFrame(loop);
  };

  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    App.renderer.setSize(w, h);
    RYZEN.Cam.resize();
  }

  /* 自适应 DPR：低帧降采样，高帧缓慢恢复。
     手势面板开着时不做切换——那类掉帧是主线程被推理占住，降分辨率救不回来，
     而 setPixelRatio 会重建绘制缓冲，反而制造一次卡顿。 */
  var perf = { t: 0, frames: 0, lo: 0, hi: 0, cool: 0 };
  function gesturing() {
    var p = document.getElementById('gesture');
    return !!(p && p.classList.contains('on'));
  }
  function adapt(dt) {
    perf.t += dt;
    perf.frames++;
    if (perf.t < 2) return;
    var fps = perf.frames / perf.t;
    perf.t = 0; perf.frames = 0;
    if (gesturing()) return;
    if (perf.cool > 0) { perf.cool -= 2; return; }
    var r = App.renderer;
    var dpr = r.getPixelRatio();
    var maxDpr = Math.min(2, window.devicePixelRatio || 1);
    if (fps < 45) { perf.lo++; perf.hi = 0; }
    else if (fps > 58) { perf.hi++; perf.lo = 0; }
    else { perf.lo = 0; perf.hi = 0; }
    if (perf.lo >= 2 && dpr > 1.0) {
      r.setPixelRatio(Math.max(1, dpr - 0.25));
      onResize();
      perf.lo = 0;
      perf.cool = 6;           /* 降档后 6 秒内不再动，避免来回抖 */
    } else if (perf.hi >= 4 && dpr < maxDpr) {
      r.setPixelRatio(Math.min(maxDpr, dpr + 0.25));
      onResize();
      perf.hi = 0;
      perf.cool = 10;
    }
  }

  var smooth = 16;
  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.05, Math.max(0.001, (now - App.last) / 1000));
    App.last = now;
    smooth = smooth * 0.92 + (dt * 1000) * 0.08;
    App.frameMs = smooth;
    App.fps = 1000 / Math.max(0.1, smooth);

    RYZEN.Cam.update(dt);
    RYZEN.Scene.update(dt);
    RYZEN.Lighting.update(dt);

    App.renderer.render(App.scene, RYZEN.Cam.camera);
    adapt(dt);
    if (!App._infoDone && /info=1/.test(location.search)) {
      App._infoDone = true;
      var inf = App.renderer.info;
      document.title = 'INFO calls=' + inf.render.calls +
        ' tris=' + inf.render.triangles +
        ' geo=' + inf.memory.geometries +
        ' tex=' + inf.memory.textures +
        ' progs=' + (inf.programs ? inf.programs.length : '?');
    }
  }

  /* ---------------- 重建（Dev 面板改几何） ---------------- */
  App.rebuild = function (full) {
    if (full) {
      RYZEN.MAT.buildTextures(quality());
    }
    if (RYZEN.Scene.root) {
      App.scene.remove(RYZEN.Scene.root);
      RYZEN.Scene.root.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
      });
      Array.prototype.slice.call(document.querySelectorAll('.badge')).forEach(function (b) { b.remove(); });
    }
    RYZEN.MAT.build();
    RYZEN.Scene.selected = null;
    RYZEN.Scene.build(App.renderer, App.scene);
    RYZEN.Scene.explode = RYZEN.Scene.explodeTarget;
    RYZEN.Scene.applyExplode();
    if (RYZEN.UI) {
      RYZEN.UI.buildLayers();
      RYZEN.UI.refreshSelection();
    }
  };

  /* ---------------- 截图模式 ---------------- */
  function applyShot() {
    var q = new URLSearchParams(location.search);
    var shot = q.get('shot');
    if (!shot) return;
    document.body.classList.add('shot');
    document.body.dataset.bg = q.get('bg') || 'light';
    if (RYZEN.Lighting.ground) RYZEN.Lighting.ground.visible = false;
    var sm = q.get('mode');
    if (sm && RYZEN.UI) RYZEN.UI.setMode(sm, true);
    var s = shot.split('-');
    var name = s[0];
    var views = { top: 'top', bottom: 'bottom', front: 'front', back: 'back', left: 'left', right: 'right', iso: 'iso' };
    if (views[name]) {
      RYZEN.Cam.setView(views[name], true);
      RYZEN.Cam.update(0.016);
    }
    if (name === 'explode') {
      var pct = parseFloat(s[1] || '100') / 100;
      RYZEN.Scene.setExplode(pct, false);
      RYZEN.Scene.explode = pct;
      RYZEN.Scene.applyExplode();
      RYZEN.Cam.setView('iso', true);
      RYZEN.Cam.want.radius = 150;
      RYZEN.Cam.radius = 150;
      RYZEN.Cam.want.phi = 0.70;
      RYZEN.Cam.phi = 0.70;
      RYZEN.Cam.want.y = 0.7 + pct * 14;
      RYZEN.Cam.target.y = 0.7 + pct * 14;
      RYZEN.Cam.update(0.016);
    }
    if (name === 'text') {
      RYZEN.Cam.setView('top', true);
      RYZEN.Cam.orthoHeight = 13;
      RYZEN.Cam.want.y = 3.4;
      RYZEN.Cam.target.y = 3.4;
      RYZEN.Cam.resize();
      RYZEN.Cam.update(0.016);
    }
    if (name === 'pads') {
      RYZEN.Cam.setView('top', true);
      RYZEN.Cam.orthoHeight = 16;
      RYZEN.Cam.target.set(-16.7, 1.5, 7.6);
      RYZEN.Cam.want.x = -16.7; RYZEN.Cam.want.z = 7.6; RYZEN.Cam.want.y = 1.5;
      RYZEN.Cam.resize();
      RYZEN.Cam.update(0.016);
    }
    if (name === 'corner') {
      RYZEN.Cam.setView('top', true);
      RYZEN.Cam.orthoHeight = 15;
      RYZEN.Cam.target.set(-13.5, 2, -13.5);
      RYZEN.Cam.want.x = -13.5; RYZEN.Cam.want.z = -13.5; RYZEN.Cam.want.y = 2;
      RYZEN.Cam.resize();
      RYZEN.Cam.update(0.016);
    }
    if (name === 'side') {
      RYZEN.Cam.setView('right', true);
      RYZEN.Cam.update(0.016);
    }
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    if (!window.THREE) { fail('Three.js 未能加载。'); return; }
    try {
      App.init();
    } catch (e) {
      console.error(e);
      fail('初始化失败：' + (e && e.message ? e.message : e));
    }
    if (/selftest/.test(location.search) && RYZEN.Test) {
      setTimeout(function () { RYZEN.Test.run(); }, 400);
    }
    if (/gesture=1/.test(location.search)) {
      setTimeout(function () {
        if (window.__LEGACY_GESTURE__) {
          var b = document.getElementById('gestureBtn');
          if (b) b.click();
          try { document.body.dataset.clicked = '1'; } catch (e) {}
        } else if (RYZEN.Gesture) {
          RYZEN.Gesture.start();
        }
      }, 700);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);

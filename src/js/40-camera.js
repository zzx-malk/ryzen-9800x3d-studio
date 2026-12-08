/* =========================================================================
 * 40 · camera — 球面轨道 + 标准视角 + 正交俯视 + 极点处理
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN, CFG = RYZEN.CFG, U = RYZEN.U;

  var Cam = RYZEN.Cam = {
    theta: CFG.cam.theta,
    phi: CFG.cam.phi,
    radius: CFG.cam.radius,
    target: new THREE.Vector3(0, 0.7, 0),
    want: { theta: CFG.cam.theta, phi: CFG.cam.phi, radius: CFG.cam.radius, x: 0, y: 0.7, z: 0 },
    ortho: false,
    orthoHeight: 58,
    spin: false,
    dragging: false,
    transition: null,
    userZoom: 1
  };

  var pointerMap = {};
  var pinchPrev = { d: 0, x: 0, y: 0 };

  Cam.init = function (renderer, canvas) {
    Cam.renderer = renderer;
    Cam.persp = new THREE.PerspectiveCamera(CFG.cam.fov, 1, 0.5, 1200);
    Cam.orthoCam = new THREE.OrthographicCamera(-30, 30, 30, -30, 1, 900);
    Cam.camera = Cam.persp;
    Cam.canvas = canvas;
    Cam.bind();
    Cam.resize();
  };

  Cam.resize = function () {
    var w = window.innerWidth, h = window.innerHeight;
    var aspect = w / Math.max(1, h);
    Cam.aspect = aspect;
    Cam.persp.aspect = aspect;
    Cam.persp.updateProjectionMatrix();
    var hh = Cam.orthoHeight / 2;
    Cam.orthoCam.left = -hh * aspect;
    Cam.orthoCam.right = hh * aspect;
    Cam.orthoCam.top = hh;
    Cam.orthoCam.bottom = -hh;
    Cam.orthoCam.updateProjectionMatrix();
  };

  /* 正交 ↔ 透视 换算，保证切换时不跳 */
  function perspRadiusForOrtho(h) {
    return h / (2 * Math.tan(CFG.cam.fov * Math.PI / 360));
  }

  Cam.enterOrtho = function () {
    if (Cam.ortho) return;
    Cam.orthoHeight = 2 * Cam.radius * Math.tan(CFG.cam.fov * Math.PI / 360);
    Cam.ortho = true;
    Cam.camera = Cam.orthoCam;
    Cam.resize();
  };

  Cam.exitOrtho = function () {
    if (!Cam.ortho) return;
    Cam.radius = perspRadiusForOrtho(Cam.orthoHeight);
    Cam.want.radius = Cam.radius;
    Cam.ortho = false;
    Cam.camera = Cam.persp;
  };

  /* ---------------- 交互 ---------------- */
  Cam.bind = function () {
    var el = Cam.canvas;

    el.addEventListener('pointerdown', function (e) {
      el.setPointerCapture(e.pointerId);
      pointerMap[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pointerMap).length === 1) pinchPrev = { d: 0, x: 0, y: 0 };
      Cam.dragging = true;
      Cam.transition = null;
      if (Cam.ortho) {
        /* 在正交俯视里开始拖动 → 切回透视，尺寸对齐 */
        Cam.exitOrtho();
      }
      el.classList.add('dragging');
    });

    el.addEventListener('pointermove', function (e) {
      var p = pointerMap[e.pointerId];
      if (!p) return;
      var ids = Object.keys(pointerMap);
      if (ids.length >= 2) {
        p.x = e.clientX; p.y = e.clientY;
        var a = pointerMap[ids[0]], b = pointerMap[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        if (pinchPrev.d > 0) {
          if (d > 4 && pinchPrev.d > 4) Cam.zoomBy(pinchPrev.d / d);
          Cam.panPixels(mx - pinchPrev.x, my - pinchPrev.y);
        }
        pinchPrev = { d: d, x: mx, y: my };
        return;
      }
      var dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (dx || dy) {
        Cam.orbitPixels(dx, dy);
        p.moved = (p.moved || 0) + Math.abs(dx) + Math.abs(dy);
      }
    });

    function up(e) {
      var p = pointerMap[e.pointerId];
      delete pointerMap[e.pointerId];
      if (Object.keys(pointerMap).length === 0) {
        Cam.dragging = false;
        pinchPrev = { d: 0, x: 0, y: 0 };
        el.classList.remove('dragging');
      }
      if (p && (p.moved || 0) < 6 && typeof Cam.onPick === 'function') {
        Cam.onPick(e.clientX, e.clientY);
      }
    }
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', function (e) {
      delete pointerMap[e.pointerId];
      if (Object.keys(pointerMap).length === 0) {
        Cam.dragging = false;
        pinchPrev = { d: 0, x: 0, y: 0 };
        el.classList.remove('dragging');
      }
    });

    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      Cam.transition = null;
      Cam.zoomBy(Math.exp(e.deltaY * 0.0011));
    }, { passive: false });

    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };

  Cam.orbitPixels = function (dx, dy) {
    Cam.spin = false;
    Cam.transition = null;
    Cam.want.theta -= dx * 0.0060;
    Cam.want.phi = U.clamp(Cam.want.phi - dy * 0.0052, 0.02, Math.PI - 0.02);
  };

  /* 手势用：du/dv 以画面高度归一化 */
  Cam.orbitNorm = function (du, dv) {
    Cam.spin = false;
    Cam.transition = null;
    Cam.want.theta -= du * 2.35;
    Cam.want.phi = U.clamp(Cam.want.phi - dv * 2.35, 0.02, Math.PI - 0.02);
  };

  Cam.panPixels = function (dx, dy) {
    var h = window.innerHeight || 900;
    var scale = 2 * Cam.radius * Math.tan(CFG.cam.fov * Math.PI / 360) / h;
    Cam.panWorld(-dx * scale, dy * scale);
  };

  Cam.panWorld = function (du, dv) {
    var th = Cam.want.theta;
    var rx = Math.cos(th), rz = -Math.sin(th);
    Cam.want.x = U.clamp(Cam.want.x - rx * du, -52, 52);
    Cam.want.z = U.clamp(Cam.want.z - rz * du, -52, 52);
    Cam.want.y = U.clamp(Cam.want.y + dv, -12, 46);
  };

  /* 手势平移：du/dv 归一化画面高度 */
  Cam.panNorm = function (du, dv) {
    var h = 2 * Cam.radius * Math.tan(CFG.cam.fov * Math.PI / 360);
    Cam.panWorld(-du * h, dv * h);
  };

  Cam.zoomBy = function (f) {
    if (!(f > 0) || !isFinite(f)) return;
    if (Cam.ortho) {
      Cam.orthoHeight = U.clamp(Cam.orthoHeight * f, 26, 190);
      Cam.resize();
      Cam.userZoom = CFG.cam.radius / perspRadiusForOrtho(Cam.orthoHeight);
    } else {
      Cam.transition = null;
      Cam.want.radius = U.clamp(Cam.want.radius * f, CFG.cam.minRadius, CFG.cam.maxRadius);
      Cam.userZoom = Cam.want.radius / CFG.cam.radius;
    }
  };

  Cam.setZoom = function (r) {
    Cam.want.radius = U.clamp(r, CFG.cam.minRadius, CFG.cam.maxRadius);
  };

  /* ---------------- 标准视角 ---------------- */
  var VIEWS = {
    top:    { theta: Math.PI / 2, phi: 0, ortho: true, up: [0, 0, -1], radius: 104 },
    bottom: { theta: Math.PI / 2, phi: Math.PI, ortho: true, up: [0, 0, 1], radius: 104 },
    front:  { theta: Math.PI / 2, phi: Math.PI / 2, up: [0, 1, 0], radius: 96 },
    back:   { theta: -Math.PI / 2, phi: Math.PI / 2, up: [0, 1, 0], radius: 96 },
    left:   { theta: Math.PI, phi: Math.PI / 2, up: [0, 1, 0], radius: 96 },
    right:  { theta: 0, phi: Math.PI / 2, up: [0, 1, 0], radius: 96 },
    iso:    { theta: 0.72, phi: 0.95, up: [0, 1, 0], radius: 122 },
    def:    { theta: CFG.cam.theta, phi: CFG.cam.phi, up: [0, 1, 0], radius: CFG.cam.radius }
  };

  Cam.setView = function (name, instant) {
    var v = VIEWS[name] || VIEWS.def;
    Cam.transition = null;
    Cam.exitOrtho();
    var ty = 0.7 + (RYZEN.Scene ? RYZEN.Scene.explode * 14 : 0);
    var to = {
      theta: Cam.nearestAngle(Cam.want.theta, v.theta),
      phi: v.phi,
      radius: U.clamp(CFG.cam.radius * Cam.userZoom * (v.radius / CFG.cam.radius), CFG.cam.minRadius, CFG.cam.maxRadius),
      x: 0, y: ty, z: 0,
      up: v.up,
      ortho: !!v.ortho
    };
    if (name === 'top' || name === 'bottom') to.radius = 104 * U.clamp(Cam.userZoom, 0.62, 1.5);
    if (instant) {
      Cam.theta = to.theta; Cam.phi = to.phi; Cam.radius = to.radius;
      Cam.want.theta = to.theta; Cam.want.phi = to.phi; Cam.want.radius = to.radius;
      Cam.want.x = to.x; Cam.want.y = to.y; Cam.want.z = to.z;
      Cam.target.set(to.x, to.y, to.z);
      Cam.setUp(to.up);
      if (to.ortho) Cam.enterOrtho();
      Cam.update(0.016, true);
      return;
    }
    Cam.transition = {
      t: 0, dur: 0.62,
      from: { theta: Cam.theta, phi: Cam.phi, radius: Cam.radius, x: Cam.target.x, y: Cam.target.y, z: Cam.target.z },
      to: to
    };
  };

  Cam.nearestAngle = function (from, to) {
    var d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return from + d;
  };

  Cam.setUp = function (arr) {
    Cam.up = new THREE.Vector3(arr[0], arr[1], arr[2]);
    if (Cam.persp) Cam.persp.up.copy(Cam.up);
    if (Cam.orthoCam) Cam.orthoCam.up.copy(Cam.up);
  };

  Cam.reset = function () {
    Cam.userZoom = 1;
    Cam.spin = false;
    Cam.setView('def');
  };

  Cam.setSpin = function (b) {
    Cam.spin = !!b;
    if (b) Cam.transition = null;
  };

  /* ---------------- 每帧 ---------------- */
  Cam.update = function (dt, force) {
    if (Cam.transition) {
      var tr = Cam.transition;
      tr.t = Math.min(1, tr.t + dt / tr.dur);
      var k = U.easeInOut(tr.t);
      Cam.theta = U.lerp(tr.from.theta, tr.to.theta, k);
      Cam.phi = U.lerp(tr.from.phi, tr.to.phi, k);
      Cam.radius = U.lerp(tr.from.radius, tr.to.radius, k);
      Cam.target.set(
        U.lerp(tr.from.x, tr.to.x, k),
        U.lerp(tr.from.y, tr.to.y, k),
        U.lerp(tr.from.z, tr.to.z, k)
      );
      if (tr.to.up) Cam.setUp(tr.to.up);
      if (tr.t >= 1) {
        Cam.want.theta = Cam.theta; Cam.want.phi = Cam.phi;
        Cam.want.radius = Cam.radius;
        Cam.want.x = Cam.target.x; Cam.want.y = Cam.target.y; Cam.want.z = Cam.target.z;
        if (tr.to.ortho) Cam.enterOrtho();
        Cam.transition = null;
      }
    } else {
      if (Cam.spin && !Cam.dragging) Cam.want.theta += 0.22 * dt;
      var tau = Math.max(0.02, CFG.cam.damping);
      Cam.theta = U.damp(Cam.theta, Cam.want.theta, tau, dt);
      Cam.phi = U.damp(Cam.phi, Cam.want.phi, tau, dt);
      /* 缩放用更短的跟随时间：手一停，画面在 ~50ms 内定住，不再滑一段 */
      Cam.radius = U.damp(Cam.radius, Cam.want.radius, Math.min(tau, CFG.cam.zoomDamping || tau), dt);
      Cam.target.x = U.damp(Cam.target.x, Cam.want.x, tau, dt);
      Cam.target.y = U.damp(Cam.target.y, Cam.want.y, tau, dt);
      Cam.target.z = U.damp(Cam.target.z, Cam.want.z, tau, dt);
    }

    var sphi = Math.sin(Cam.phi);
    var camPos = new THREE.Vector3(
      Cam.target.x + Cam.radius * sphi * Math.cos(Cam.theta),
      Cam.target.y + Cam.radius * Math.cos(Cam.phi),
      Cam.target.z + Cam.radius * sphi * Math.sin(Cam.theta)
    );

    if (Cam.ortho) {
      var dir = camPos.clone().sub(Cam.target).normalize();
      var p = Cam.target.clone().add(dir.multiplyScalar(320));
      Cam.orthoCam.position.copy(p);
      Cam.orthoCam.lookAt(Cam.target);
      var hh = Cam.orthoHeight / 2;
      var aspect = Cam.aspect || 1;
      if (Math.abs(Cam.orthoCam.top - hh) > 1e-4 || Math.abs((Cam.orthoCam.right / hh) - aspect) > 1e-4) {
        Cam.orthoCam.left = -hh * aspect;
        Cam.orthoCam.right = hh * aspect;
        Cam.orthoCam.top = hh;
        Cam.orthoCam.bottom = -hh;
        Cam.orthoCam.updateProjectionMatrix();
      }
    } else {
      Cam.persp.position.copy(camPos);
      Cam.persp.lookAt(Cam.target);
    }
  };

  Cam.state = function () {
    return { theta: Cam.theta, phi: Cam.phi, radius: Cam.radius, ortho: Cam.ortho, orthoHeight: Cam.orthoHeight };
  };
})(window);

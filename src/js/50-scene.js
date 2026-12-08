/* =========================================================================
 * 50 · scene — 装配、拆解、拾取、标注
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN, CFG = RYZEN.CFG, U = RYZEN.U, Cam = RYZEN.Cam;
  var Scene = RYZEN.Scene = {};

  Scene.explode = 0;
  Scene.explodeTarget = 0;
  Scene.selected = null;
  Scene.parts = [];
  Scene.byId = {};
  Scene.badges = {};
  Scene.demo = null;

  Scene.build = function (renderer, scene) {
    Scene.renderer = renderer;
    Scene.three = scene;

    var model = RYZEN.Geo.build(RYZEN.MAT.M);
    Scene.root = model.root;
    scene.add(model.root);
    Scene.parts = model.parts.slice().sort(function (a, b) { return a.no < b.no ? -1 : 1; });

    var ray = new THREE.Raycaster();
    Scene.ray = ray;

    Scene.parts.forEach(function (p) {
      Scene.byId[p.id] = p;
      p.mats = p.mats.filter(function (m, i, arr) { return m && arr.indexOf(m) === i; });
      p.mats.forEach(function (m) {
        if (!m.userData.baseColor) {
          m.userData.baseColor = m.color.clone();
          m.userData.baseEnv = m.envMapIntensity;
        }
      });
      p.group.traverse(function (o) {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = false;
          o.userData.partId = p.id;
        }
      });
      /* 标注点 */
      var el = document.createElement('button');
      el.className = 'badge';
      el.type = 'button';
      el.textContent = p.no;
      el.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      el.addEventListener('click', function (e) { e.stopPropagation(); Scene.select(p.id); });
      document.body.appendChild(el);
      Scene.badges[p.id] = el;
    });

    Cam.onPick = Scene.pick;
    Scene.applyHighlight();
  };

  Scene.pick = function (cx, cy) {
    var cam = Cam.camera;
    var rect = Scene.renderer.domElement.getBoundingClientRect();
    var ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    Scene.ray.setFromCamera(ndc, cam);
    var hits = Scene.ray.intersectObjects(Scene.root.children, true);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      while (o && !o.userData.partId) o = o.parent;
      if (o && o.userData.partId) {
        Scene.select(Scene.selected === o.userData.partId ? null : o.userData.partId);
        return;
      }
    }
    Scene.select(null);
  };

  Scene.select = function (id) {
    Scene.selected = id;
    Scene.applyHighlight();
    if (RYZEN.UI) RYZEN.UI.refreshSelection();
  };

  Scene.applyHighlight = function () {
    var sel = Scene.selected;
    Scene.parts.forEach(function (p) {
      var dim = sel && sel !== p.id;
      var isSel = sel === p.id;
      p.mats.forEach(function (m) {
        var base = m.userData.baseColor;
        if (!base) return;
        if (dim) {
          m.color.copy(base).multiplyScalar(0.30);
          m.envMapIntensity = (m.userData.baseEnv || 1) * 0.35;
        } else {
          m.color.copy(base);
          m.envMapIntensity = m.userData.baseEnv === undefined ? 1 : m.userData.baseEnv;
        }
        if (m.emissive) {
          if (isSel) {
            m.emissive.setHex(0xF26522).convertSRGBToLinear();
            m.emissiveIntensity = 0.05;
          } else {
            m.emissive.setHex(0x000000);
            m.emissiveIntensity = 0;
          }
        }
      });
    });
  };

  /* ---------------- 拆解 ---------------- */
  Scene.setExplode = function (v, animate) {
    Scene.explodeTarget = U.clamp(v, 0, 1);
    if (animate === false) {
      Scene.explode = Scene.explodeTarget;
      Scene.applyExplode();
    }
    if (RYZEN.UI) RYZEN.UI.refreshExplode(Scene.explodeTarget);
  };

  Scene.applyExplode = function () {
    var ex = Scene.explode;
    for (var i = 0; i < Scene.parts.length; i++) {
      var p = Scene.parts[i];
      p.group.position.set(
        p.home.x + ex * p.ex.x,
        p.home.y + ex * p.ex.y,
        p.home.z + ex * p.ex.z
      );
    }
  };

  Scene.autoDemo = function (on) {
    if (on) {
      Scene.demo = { phase: 'out', t: 0 };
    } else {
      Scene.demo = null;
    }
  };

  Scene.update = function (dt) {
    /* 拆解动画：每次由 ex 直接算位置，保证回到 0 时精确复位 */
    if (Scene.explode !== Scene.explodeTarget) {
      var prev = Scene.explode;
      Scene.explode = U.damp(Scene.explode, Scene.explodeTarget, 0.16, dt);
      if (Math.abs(Scene.explode - Scene.explodeTarget) < 0.0004) Scene.explode = Scene.explodeTarget;
      Scene.applyExplode();
      var d = Scene.explode - prev;
      if (Math.abs(d) > 1e-7) {
        /* 只平移注视点，不改变用户设定的缩放距离 */
        Cam.want.y = U.clamp(Cam.want.y + d * 14, -12, 52);
        Cam.want.phi = U.clamp(Cam.want.phi - d * 0.55, 0.08, Math.PI - 0.08);
      }
      Scene.layoutBadges();
      if (RYZEN.UI) RYZEN.UI.refreshExplode(Scene.explode);
    }

    /* 自动演示 */
    if (Scene.demo) {
      Scene.demo.t += dt;
      if (Scene.demo.phase === 'out' && Scene.demo.t > 0.4) { Scene.setExplode(1); Scene.demo.phase = 'hold'; Scene.demo.t = 0; }
      else if (Scene.demo.phase === 'hold' && Scene.demo.t > 2.6) { Scene.setExplode(0); Scene.demo.phase = 'in'; Scene.demo.t = 0; }
      else if (Scene.demo.phase === 'in' && Scene.demo.t > 2.8) { Scene.demo.phase = 'out'; Scene.demo.t = 0; }
    }

    Scene.layoutBadges();
  };

  var v3 = new THREE.Vector3();
  Scene.layoutBadges = function () {
    var ex = Scene.explode;
    var show = RYZEN.UI && RYZEN.UI.mode === 'tech' && ex > 0.06;
    var cam = Cam.camera;
    var w = window.innerWidth, h = window.innerHeight;
    for (var i = 0; i < Scene.parts.length; i++) {
      var p = Scene.parts[i];
      var el = Scene.badges[p.id];
      if (!show) { el.style.opacity = '0'; el.style.pointerEvents = 'none'; continue; }
      v3.set(p.group.position.x, p.group.position.y + p.h * 0.55 + (p.id === 'ihs' ? 0 : 0), p.group.position.z);
      v3.project(cam);
      el.style.opacity = Math.min(1, (ex - 0.06) * 5).toFixed(2);
      el.style.pointerEvents = 'auto';
      el.style.transform = 'translate(' + ((v3.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-v3.y * 0.5 + 0.5) * h).toFixed(1) + 'px) translate(-50%,-50%)';
    }
  };

  /* ---------------- 透明度（透视观察） ---------------- */
  Scene.setXray = function (on) {
    var p = Scene.byId.ihs;
    if (!p) return;
    p.mats.forEach(function (m) {
      m.transparent = !!on;
      m.opacity = on ? 0.32 : 1;
      m.depthWrite = !on;
      m.needsUpdate = true;
    });
  };
})(window);

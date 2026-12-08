/* =========================================================================
 * 30 · materials + lighting — PBR 材质体系与摄影棚光照
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN, CFG = RYZEN.CFG, U = RYZEN.U, T = RYZEN.Textures;

  var MAT = { textures: null, etch: null, pcbTex: null, envs: {} };
  RYZEN.MAT = MAT;

  MAT.buildTextures = function (quality) {
    var hi = quality !== 'low';
    var etchSize = hi ? 2048 : 1024;
    var normalSize = hi ? 1024 : 512;
    MAT.etch = T.buildEtch(etchSize, normalSize);
    MAT.pcbTex = T.buildPCB(hi ? 1024 : 512);
    MAT.textures = { etchSize: etchSize, normalSize: normalSize, pcb: hi ? 1024 : 512 };
  };

  function applyEtchUV() {
    var span = CFG.geo.lidCor * 2;
    [MAT.etch.map, MAT.etch.roughnessMap, MAT.etch.normalMap].forEach(function (t) {
      t.repeat.set(1 / span, 1 / span);
      t.offset.set(0.5, 0.5);
      t.needsUpdate = true;
    });
  }

  MAT.build = function () {
    var m = CFG.mat;
    applyEtchUV();

    var M = {};

    /* ---- 基板 ---- */
    M.pcb = new THREE.MeshPhysicalMaterial({
      color: U.col(m.substrate), map: MAT.pcbTex.map, normalMap: MAT.pcbTex.normalMap,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughness: m.subRough, metalness: 0.0,
      clearcoat: 0.22, clearcoatRoughness: 0.6,
      envMapIntensity: 0.55
    });
    M.pcbSide = new THREE.MeshStandardMaterial({ color: U.col(0x1b3a35), roughness: 0.72, metalness: 0.05, envMapIntensity: 0.35 });
    M.pcbCore = new THREE.MeshStandardMaterial({ color: U.col(0x44564f), roughness: 0.66, metalness: 0.1, envMapIntensity: 0.35 });
    M.pcbRim = new THREE.MeshStandardMaterial({ color: U.col(0x0a1f1d), roughness: 0.6, metalness: 0.15, envMapIntensity: 0.35 });
    M.pcbPocket = new THREE.MeshStandardMaterial({ color: U.col(0x0d2624), roughness: 0.66, metalness: 0.05, envMapIntensity: 0.3 });

    /* ---- 镀金 ---- */
    M.pad = new THREE.MeshStandardMaterial({
      color: U.col(m.pad), roughness: m.padRough, metalness: 1.0, envMapIntensity: 0.95
    });
    M.padRing = new THREE.MeshStandardMaterial({ color: U.col(m.ring), roughness: 0.5, metalness: 1.0, envMapIntensity: 0.85 });
    M.gold = new THREE.MeshStandardMaterial({ color: U.col(0xc7a25c), roughness: 0.42, metalness: 1.0, envMapIntensity: 1.0 });
    M.goldInner = new THREE.MeshStandardMaterial({ color: U.col(0xb8955a), roughness: 0.45, metalness: 1.0, envMapIntensity: 0.9, side: THREE.DoubleSide });

    /* ---- 裸片 ---- */
    M.cache = new THREE.MeshPhysicalMaterial({ color: U.col(0x5c4630), roughness: 0.28, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.18, envMapIntensity: 1.0 });
    M.ccd = new THREE.MeshPhysicalMaterial({ color: U.col(0x3b4652), roughness: 0.22, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.16, envMapIntensity: 1.0 });
    M.iod = new THREE.MeshPhysicalMaterial({ color: U.col(0x2e3644), roughness: 0.26, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.2, envMapIntensity: 0.95 });
    M.solder = new THREE.MeshStandardMaterial({ color: U.col(0xc0c5cb), roughness: 0.16, metalness: 1.0, envMapIntensity: 1.1 });

    /* ---- 顶盖：顶面用蚀刻贴图，侧壁用干净金属（同一套参数，受光连续） ---- */
    var nickel = U.col(m.nickel);
    M.ihs = new THREE.MeshPhysicalMaterial({
      color: nickel,
      map: MAT.etch.map,
      roughnessMap: MAT.etch.roughnessMap,
      normalMap: MAT.etch.normalMap,
      normalScale: new THREE.Vector2(m.brush, m.brush),
      roughness: m.nickelRough,
      metalness: 1.0,
      envMapIntensity: 0.95
    });
    /* 支耳/边键顶面：不贴蚀刻图，用同参数的干净金属。
       否则 UV 超出 [0,1] 被 clamp 成单一法线，整块顶面会镜面反白。 */
    M.ihsPlain = new THREE.MeshStandardMaterial({
      color: nickel, roughness: m.nickelRough * 0.70, metalness: 1.0, envMapIntensity: 0.95
    });
    M.ihsSide = new THREE.MeshStandardMaterial({
      color: nickel, roughness: m.nickelRough * 0.60, metalness: 1.0, envMapIntensity: 1.0
    });

    MAT.M = M;
    return M;
  };

  /* ---------------- 光照 ---------------- */
  var L = RYZEN.Lighting = { mode: 'studio', tween: null, envs: {} };

  L.build = function (renderer, scene) {
    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    ['real', 'dark'].forEach(function (k) {
      var tex = T.buildEnv(k === 'real' ? 'real' : 'studio');
      L.envs[k] = pmrem.fromEquirectangular(tex).texture;
      tex.dispose();
    });
    pmrem.dispose();

    scene.environment = L.envs.dark;

    var key = new THREE.DirectionalLight(0xffffff, CFG.light.key);
    key.position.set(-38, 58, 34);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -42;
    key.shadow.camera.right = 42;
    key.shadow.camera.top = 42;
    key.shadow.camera.bottom = -42;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 220;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;

    var fill = new THREE.DirectionalLight(0xdce8ff, CFG.light.fill);
    fill.position.set(46, 18, 40);

    var rim = new THREE.DirectionalLight(0xeaf2ff, CFG.light.rim);
    rim.position.set(8, 34, -52);

    var amb = new THREE.AmbientLight(0x1c2026, 0.55);

    scene.add(key, fill, rim, amb);

    L.key = key; L.fill = fill; L.rim = rim; L.amb = amb;

    /* 接触阴影：透明 ShadowMaterial，与 CSS 背景自然叠加 */
    var ground = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600),
      new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.30 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.54;
    ground.receiveShadow = true;
    scene.add(ground);
    L.ground = ground;

    L.setMode('studio', true);
  };

  var PRESET = {
    real:   { env: 'real', envInt: 0.78, key: 1.55, fill: 0.35, rim: 0.20, amb: 0.55, exposure: 0.88, shadow: 0.30 },
    studio: { env: 'dark', envInt: 1.00, key: 2.10, fill: 0.35, rim: 0.50, amb: 0.55, exposure: 1.02, shadow: 0.30 },
    tech:   { env: 'dark', envInt: 0.78, key: 1.55, fill: 0.28, rim: 0.65, amb: 0.45, exposure: 0.96, shadow: 0.24 }
  };

  L.setMode = function (name, instant) {
    var p = PRESET[name] || PRESET.studio;
    var scene = RYZEN.App && RYZEN.App.scene;
    if (!scene) return;
    scene.environment = L.envs[p.env];
    var target = {
      envInt: p.envInt, key: p.key, fill: p.fill, rim: p.rim, amb: p.amb,
      exposure: p.exposure, shadow: p.shadow
    };
    if (instant) {
      L.apply(target);
      L.tween = null;
    } else {
      L.tween = { from: L.current ? JSON.parse(JSON.stringify(L.current)) : target, to: target, t: 0 };
    }
    L.mode = name;
  };

  L.apply = function (v) {
    var scene = RYZEN.App.scene, renderer = RYZEN.App.renderer;
    if (!scene || !renderer) return;
    L.key.intensity = v.key;
    L.fill.intensity = v.fill;
    L.rim.intensity = v.rim;
    L.amb.intensity = v.amb;
    renderer.toneMappingExposure = v.exposure;
    L.ground.material.opacity = v.shadow;
    var M = RYZEN.MAT.M;
    if (M) {
      M.ihs.envMapIntensity = v.envInt;
      M.ihsSide.envMapIntensity = v.envInt * 1.05;
      M.pad.envMapIntensity = v.envInt * 1.15;
      M.pcb.envMapIntensity = v.envInt * 0.75;
    }
    L.current = v;
  };

  L.update = function (dt) {
    if (!L.tween) return;
    var tw = L.tween;
    tw.t = Math.min(1, tw.t + dt / 0.45);
    var k = U.easeInOut(tw.t);
    var o = {};
    Object.keys(tw.to).forEach(function (key) {
      o[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * k;
    });
    L.apply(o);
    if (tw.t >= 1) L.tween = null;
  };
})(window);

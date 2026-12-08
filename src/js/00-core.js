/* =========================================================================
 * 00 · core — 常量、配置、数学工具、滤镜
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN = global.RYZEN || {};

  /* ---------- 可调参数（Dev 面板直接绑定到这里） ---------- */
  var CFG = {
    geo: {
      /* 基板 */
      substrate: 40.0,
      subRadius: 2.6,
      subNotch: 1.25,
      notchTopX: -2.3,
      notchBotX: -0.55,
      subThick: 1.5,
      subBevel: 0.10,
      /* 顶盖：底板略低于支耳，形成真实台阶 */
      lidBody: 14.20,     /* 板面半宽 → 28.4mm */
      lidArm: 12.25,      /* 支耳沿边的起点 */
      lidCor: 18.72,      /* 支耳外沿 */
      lidKey: 1.70,       /* 边键半宽 */
      lidKeyOut: 18.42,   /* 边键外沿 */
      plateH: 2.83,       /* 板面高度 */
      lidH: 2.95,         /* 支耳/边键高度 */
      plateBevel: 0.08,
      capBevel: 0.07,
      keyIn: 0.30,        /* 边键向板内插深，避免共面 */
      /* 焊盘 */
      padBigW: 0.70, padBigH: 0.95,
      padSmW: 0.28, padSmH: 0.55,
      padRing: 0.10,
      padPitchX: 1.15, padPitchY: 1.05,
      padThick: 0.030,
      /* 内部芯片 */
      ccdW: 10.6, ccdH: 9.2,
      iodW: 13.0, iodH: 11.2,
      cacheW: 10.0, cacheH: 8.6
    },
    mat: {
      nickel: 0xd9d7d2,
      nickelRough: 0.52,
      brush: 0.12,          /* 拉丝法线强度 */
      substrate: 0x0f2b29,
      subRough: 0.52,
      pad: 0xc9a468,
      padRough: 0.33,
      ring: 0x8e7649
    },
    light: {
      key: 2.1,
      fill: 0.35,
      rim: 0.45,
      env: 1.0,
      exposure: 1.02,
      shadow: 0.30
    },
    cam: {
      fov: 30,
      radius: 118,
      minRadius: 62,
      maxRadius: 280,
      theta: 0.78,
      phi: 1.13,
      damping: 0.12,
      zoomDamping: 0.05
    },
    explode: {
      gap: 7.0,
      speed: 4.2          /* 每秒进度 */
    },
    gesture: {
      orbitGain: 1.0,
      panGain: 1.0,
      zoomGain: 1.0,
      explodeGain: 1.0,
      invertX: false,
      invertY: false,
      hand: 'right',
      deadzone: 0.0024,
      pinchIn: 0.32,
      pinchOut: 0.44,
      confirmSingle: 110,   /* ms */
      confirmDouble: 190,
      releaseMs: 90,
      cooldown: 140,
      lostHold: 180,
      minHandGap: 0.15,
      stillLock: 150,
      oneEuroMin: 1.6,
      oneEuroBeta: 0.02,
      showPreview: true,
      showSkeleton: true,
      showConfidence: true,
      minDetect: 0.55,
      minTrack: 0.55,
      complexity: 1,
      hiFps: false
    },
    quality: 'auto'
  };

  RYZEN.VERSION = 'v15';
  RYZEN.CFG = CFG;
  RYZEN.DEFAULT_CFG = JSON.parse(JSON.stringify(CFG));

  /* ---------- 数学 ---------- */
  var U = {
    clamp: function (v, a, b) { return v < a ? a : (v > b ? b : v); },
    lerp: function (a, b, t) { return a + (b - a) * t; },
    /* 与帧率无关的指数收敛：alpha = 1 - exp(-dt/tau) */
    damp: function (a, b, tau, dt) {
      if (!(tau > 0.0001)) return b;
      return a + (b - a) * (1 - Math.exp(-dt / tau));
    },
    smoothstep: function (t) { t = U.clamp(t, 0, 1); return t * t * (3 - 2 * t); },
    easeInOut: function (t) { t = U.clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    /* sRGB hex → 线性颜色（r128 无色彩管理，需要手动转） */
    col: function (hex) { return new THREE.Color(hex).convertSRGBToLinear(); },
    now: function () { return (global.performance && performance.now) ? performance.now() : Date.now(); },
    /* 数值格式化 */
    fmt: function (v, d) { return (Math.round(v * Math.pow(10, d || 0)) / Math.pow(10, d || 0)).toFixed(d || 0); }
  };
  RYZEN.U = U;

  /* ---------- One Euro Filter：静止稳、快动灵 ---------- */
  function LowPass(alpha) { this.a = alpha; this.y = null; }
  LowPass.prototype.filter = function (x, alpha) {
    this.a = alpha;
    if (this.y === null) { this.y = x; return x; }
    this.y = alpha * x + (1 - alpha) * this.y;
    return this.y;
  };

  function OneEuro(minCutoff, beta, dCutoff) {
    this.minCutoff = minCutoff || 1.0;
    this.beta = beta || 0.0;
    this.dCutoff = dCutoff || 1.0;
    this.xf = new LowPass(1);
    this.dxf = new LowPass(1);
    this.tPrev = 0;
    this.xPrev = 0;
  }
  OneEuro.prototype.reset = function () { this.xf.y = null; this.dxf.y = null; this.tPrev = 0; };
  OneEuro.prototype.alpha = function (cutoff, dt) {
    var tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  };
  OneEuro.prototype.filter = function (x, tSeconds) {
    var dt = tSeconds - this.tPrev;
    if (dt <= 0 || dt > 1) { this.xf.y = null; this.dxf.y = null; dt = 0.016; }
    this.tPrev = tSeconds;
    if (this.xf.y === null) { this.xf.y = x; this.dxf.y = 0; this.xPrev = x; return x; }
    var dx = (x - this.xPrev) / dt;
    var edx = this.dxf.filter(dx, this.alpha(this.dCutoff, dt));
    var cutoff = this.minCutoff + this.beta * Math.abs(edx);
    var y = this.xf.filter(x, this.alpha(cutoff, dt));
    this.xPrev = x;
    return y;
  };
  RYZEN.OneEuro = OneEuro;

  /* ---------- 简易配置读写 ---------- */
  RYZEN.get = function (path) {
    var p = path.split('.'), o = CFG;
    for (var i = 0; i < p.length; i++) o = o[p[i]];
    return o;
  };
  RYZEN.set = function (path, value) {
    var p = path.split('.'), o = CFG;
    for (var i = 0; i < p.length - 1; i++) o = o[p[i]];
    o[p[p.length - 1]] = value;
  };
  RYZEN.resetCfg = function () {
    var d = JSON.parse(JSON.stringify(RYZEN.DEFAULT_CFG));
    Object.keys(d).forEach(function (k) { CFG[k] = d[k]; });
  };
})(window);

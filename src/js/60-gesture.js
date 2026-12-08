/* =========================================================================
 * 60 · gesture — 五层结构：输入 → 识别 → 状态机 → 意图 → 控制
 *   摄像头只负责产生「手部特征」，所有相机/模型改动都经过意图层，
 *   各通道解耦，边界值不累积，时间基准一律用毫秒或 dt。
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN, CFG = RYZEN.CFG, U = RYZEN.U;

  var G = RYZEN.Gesture = {};

  var CDNS = [
    { url: 'vendor/mediapipe/', local: true },
    { url: 'https://unpkg.com/@mediapipe/hands@0.4.1675469240/' },
    { url: 'https://fastly.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/' },
    { url: 'https://gcore.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/' },
    { url: 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/' }
  ];

  var EDGES = [
    [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]
  ];
  var TIP = [8, 12, 16, 20], PIP = [6, 10, 14, 18];

  var S = {
    enabled: false,
    starting: false,
    gen: 0,
    on: false,
    busy: false,
    busyAt: 0,
    lastSendAt: 0,
    stuck: 0,
    pendingClose: null,
    hands: null,
    stream: null,
    video: null,
    canvas: null,
    ctx: null,
    raf: 0,
    pumpGen: 0,
    lastVideoTime: -1,
    sendFails: 0,
    gotResult: false,
    watchdog: 0,
    source: '',
    mode: 'idle',
    candidate: 'idle',
    candSince: 0,
    cooldownUntil: 0,
    lastSeen: 0,
    lostNotified: false,
    slots: [slot(), slot()],
    prev: { u: 0, v: 0, pinch: 0.5, dist: 0.4, mx: 0, my: 0 },
    hasPrev: false,
    calib: null,
    fps: 0,
    frames: 0,
    stats: { sent: 0, results: 0, hands: 0, last: 0 },
    fpsT: 0,
    lastModeChange: 0,
    modeSince: 0
  };

  function slot() {
    return {
      present: false, init: false, u: 0, v: 0, pinch: 0.5, ext: 0,
      fu: new RYZEN.OneEuro(1.6, 0.02), fv: new RYZEN.OneEuro(1.6, 0.02), fp: new RYZEN.OneEuro(2.2, 0.01)
    };
  }

  G.state = S;
  G.available = true;

  /* ---------------- 输入层 ---------------- */
  G.init = function () {
    S.video = document.getElementById('gvideo');
    S.canvas = document.getElementById('gcanvas');
    S.ctx = S.canvas ? S.canvas.getContext('2d') : null;
    S.panel = document.getElementById('gesture');
    S.loadEl = document.getElementById('gload');
    S.loadText = document.getElementById('gloadtext');
    S.modeEl = document.getElementById('gmode');
    S.zoomEl = document.getElementById('gzoom');
    S.gstatEl = document.getElementById('gstats');
    S.gsrcEl = document.getElementById('gsrc');
  };

  function setLoading(text, err) {
    if (!S.loadEl) return;
    S.loadEl.classList.remove('hide');
    S.loadEl.classList.toggle('err', !!err);
    S.loadText.textContent = text;
  }
  function hideLoading() { if (S.loadEl) S.loadEl.classList.add('hide'); }
  G.hideLoading = hideLoading;

  function setMode(m, now) {
    if (S.mode === m) return;
    S.mode = m;
    S.modeSince = now;
    S.lastModeChange = now;
    if (S.modeEl) S.modeEl.textContent = labelFor(m);
    if (S.panel) S.panel.classList.toggle('live', S.on && m !== 'idle' && m !== 'lost');
  }

  function labelFor(m) {
    return ({
      idle: '未识别到手势',
      hold: '短暂丢失 · 保持',
      lost: '已丢失',
      orbit: '旋转中',
      pan: '平移中',
      zoom: '缩放中',
      explode: '拆解中',
      assemble: '组装中'
    })[m] || m;
  }
  G.labelFor = labelFor;

  /* ---------------- 识别层 ---------------- */
  function analyze(lms, aspect, now) {
    if (!lms || lms.length < 21) return null;
    var P = new Array(21);
    for (var i = 0; i < 21; i++) {
      P[i] = { x: (1 - lms[i].x) * aspect, y: lms[i].y };
    }
    var px = (P[0].x + P[5].x + P[9].x + P[13].x + P[17].x) / 5;
    var py = (P[0].y + P[5].y + P[9].y + P[13].y + P[17].y) / 5;
    var palm = Math.max(1e-4, Math.hypot(P[0].x - P[9].x, P[0].y - P[9].y));
    var pinch = Math.hypot(P[4].x - P[8].x, P[4].y - P[8].y) / palm;
    var ext = 0;
    for (var k = 0; k < 4; k++) {
      var td = Math.hypot(P[TIP[k]].x - P[0].x, P[TIP[k]].y - P[0].y);
      var pd = Math.hypot(P[PIP[k]].x - P[0].x, P[PIP[k]].y - P[0].y);
      if (td > pd * 1.05) ext++;
    }
    return { u: px, v: py, pinch: pinch, ext: ext, palm: palm };
  }

  function updateSlot(sl, f, tSec) {
    if (!sl.init) {
      sl.fu.reset(); sl.fv.reset(); sl.fp.reset();
      sl.u = f.u; sl.v = f.v; sl.pinch = f.pinch;
      sl.init = true;
    } else {
      sl.u = sl.fu.filter(f.u, tSec);
      sl.v = sl.fv.filter(f.v, tSec);
      sl.pinch = sl.fp.filter(f.pinch, tSec);
    }
    sl.present = true;
    sl.ext = f.ext;
    sl.palm = f.palm;
    sl.rawPinch = f.pinch;
  }

  function resetSlots() {
    S.slots.forEach(function (s) { s.present = false; s.init = false; });
    S.slots[0].fu.reset(); S.slots[0].fv.reset(); S.slots[0].fp.reset();
    S.slots[1].fu.reset(); S.slots[1].fv.reset(); S.slots[1].fp.reset();
  }

  function anchors() {
    var a = S.slots[0], b = S.slots[1];
    S.prev.u = a.u; S.prev.v = a.v;
    S.prev.pinch = a.pinch;
    S.prev.mx = (a.u + (b.present ? b.u : a.u)) / 2;
    S.prev.my = (a.v + (b.present ? b.v : a.v)) / 2;
    S.prev.dist = b.present ? Math.hypot(a.u - b.u, a.v - b.v) : 0.4;
    S.hasPrev = true;
  }

  function bothPinched() {
    var a = S.slots[0], b = S.slots[1];
    if (!a.present || !b.present) return false;
    var thr = (S.mode === 'zoom') ? CFG.gesture.pinchOut : CFG.gesture.pinchIn;
    return a.pinch < thr && b.pinch < thr;
  }

  function bothOpen() {
    var a = S.slots[0], b = S.slots[1];
    return a.present && b.present && a.ext >= 3 && b.ext >= 3;
  }

  /* ---------------- 状态机 ---------------- */
  function desiredMode(now) {
    var a = S.slots[0], b = S.slots[1];
    if (!a.present) return 'idle';
    if (b.present) {
      var gap = Math.hypot(a.u - b.u, a.v - b.v);
      if (gap < CFG.gesture.minHandGap) return 'idle';
      if (bothPinched()) return 'zoom';
      if (bothOpen()) {
        var d = gap;
        if (S.prev.dist > 0 && Math.abs(d - S.prev.dist) > 0.002) {
          return d > S.prev.dist ? 'explode' : 'assemble';
        }
        return (S.mode === 'assemble') ? 'assemble' : 'explode';
      }
      return 'idle';
    }
    var pinching = (S.mode === 'pan') ? (a.pinch < CFG.gesture.pinchOut) : (a.pinch < CFG.gesture.pinchIn);
    if (pinching) return 'pan';
    return 'orbit';
  }

  function confirmTime(m) {
    return (m === 'zoom' || m === 'explode' || m === 'assemble') ? CFG.gesture.confirmDouble : CFG.gesture.confirmSingle;
  }

  function commit(m, now) {
    var prev = S.mode;
    S.mode = m;
    S.candidate = m;
    S.candSince = now;
    S.cooldownUntil = now + CFG.gesture.cooldown;
    S.modeSince = now;
    S.lastModeChange = now;
    anchors();
    if (S.modeEl) S.modeEl.textContent = labelFor(m);
    if (S.panel) S.panel.classList.toggle('live', S.on && m !== 'idle' && m !== 'lost');
    if (RYZEN.UI) RYZEN.UI.onGestureMode && RYZEN.UI.onGestureMode(m, prev);
  }

  function stepMachine(now, dt) {
    var a = S.slots[0];
    if (!a.present) {
      if (S.mode !== 'idle' && S.mode !== 'lost') {
        if (now - S.lastSeen > CFG.gesture.lostHold) {
          setMode('lost', now);
          setMode('idle', now);
          if (S.modeEl) S.modeEl.textContent = labelFor('idle');
        } else {
          setMode('hold', now);
        }
      }
      return;
    }

    var want = desiredMode(now);
    /* 拆解/组装同族，可直接互换，不额外等待 */
    var family = (S.mode === 'explode' || S.mode === 'assemble');
    var wantFamily = (want === 'explode' || want === 'assemble');
    if (family && wantFamily && want !== S.mode) {
      commit(want, now);
    }

    if (want !== S.mode) {
      if (want !== S.candidate) {
        S.candidate = want;
        S.candSince = now;
      } else if (now - S.candSince >= confirmTime(want) && now >= S.cooldownUntil) {
        commit(want, now);
      }
    } else {
      S.candidate = want;
      S.candSince = now;
    }

    /* 手数变化 / 重新捕获：重置基准，避免跳跃 */
    if (!S.hasPrev) anchors();
  }

  /* ---------------- 意图层 ---------------- */
  function applyIntent(now, dt) {
    var a = S.slots[0], b = S.slots[1];
    if (!a.present || S.mode === 'idle' || S.mode === 'hold' || S.mode === 'lost') return;

    var g = CFG.gesture;
    var invertX = g.invertX ? -1 : 1;
    var invertY = g.invertY ? -1 : 1;

    if (S.mode === 'orbit') {
      var du = (a.u - S.prev.u) * invertX;
      var dv = (a.v - S.prev.v) * invertY;
      /* 死区：小于阈值不动作，也不丢累积量（prev 不前进） */
      if (Math.abs(du) + Math.abs(dv) > g.deadzone) {
        RYZEN.Cam.orbitNorm(du * 0.55 * g.orbitGain, dv * 0.55 * g.orbitGain);
        S.prev.u = a.u; S.prev.v = a.v;
      }
    } else if (S.mode === 'pan') {
      var pu = (a.u - S.prev.u) * invertX;
      var pv = (a.v - S.prev.v) * invertY;
      if (Math.abs(pu) + Math.abs(pv) > g.deadzone) {
        RYZEN.Cam.panNorm(pu * 0.85 * g.panGain, pv * 0.85 * g.panGain);
        S.prev.u = a.u; S.prev.v = a.v;
      }
    } else if (S.mode === 'zoom') {
      var d = Math.hypot(a.u - b.u, a.v - b.v);
      if (S.prev.dist > 0.02 && d > 0.02) {
        var r = d / S.prev.dist;
        if (Math.abs(r - 1) > 0.006) {
          RYZEN.Cam.zoomBy(Math.pow(1 / r, 1.0 * g.zoomGain));
          S.prev.dist = d;
        }
      }
    } else if (S.mode === 'explode' || S.mode === 'assemble') {
      var dd = Math.hypot(a.u - b.u, a.v - b.v);
      if (S.prev.dist > 0) {
        var delta = dd - S.prev.dist;
        if (Math.abs(delta) > 0.0015) {
          var next = RYZEN.Scene.explodeTarget + delta * 2.4 * g.explodeGain;
          RYZEN.Scene.setExplode(next);
          S.prev.dist = dd;
        }
      }
      /* 双手中点平移，和缩放/拆解共用同一状态但不改缩放 */
      var mx = (a.u + b.u) / 2, my = (a.v + b.v) / 2;
      var mdu = (mx - S.prev.mx) * invertX, mdv = (my - S.prev.my) * invertY;
      if (Math.abs(mdu) + Math.abs(mdv) > g.deadzone) {
        RYZEN.Cam.panNorm(mdu * 0.7 * g.panGain, mdv * 0.7 * g.panGain);
        S.prev.mx = mx; S.prev.my = my;
      }
    }
  }

  /* ---------------- 每帧结果 ---------------- */
  function processFrame(list, now) {
    if (!S.enabled && !S.testMode) return;
    var aspect = (S.video && S.video.videoWidth && S.video.videoHeight) ? (S.video.videoWidth / S.video.videoHeight) : (4 / 3);
    var tSec = now / 1000;

    var found = [];
    for (var i = 0; i < list.length && i < 2; i++) {
      var f = analyze(list[i], aspect, now);
      if (f) found.push(f);
    }
    found.sort(function (p, q) { return p.u - q.u; });

    var prevCount = (S.slots[0].present ? 1 : 0) + (S.slots[1].present ? 1 : 0);
    if (found.length !== prevCount) {
      resetSlots();
      S.hasPrev = false;
    }

    if (found.length > 0) {
      updateSlot(S.slots[0], found[0], tSec);
      S.lastSeen = now;
    }
    if (found.length > 1) updateSlot(S.slots[1], found[1], tSec);
    else { S.slots[1].present = false; S.slots[1].init = false; }

    if (!S.hasPrev && S.slots[0].present) anchors();

    stepMachine(now, 1 / 30);
    if (S.mode !== 'hold') applyIntent(now, 1 / 30);

    /* 校准采样 */
    if (S.calib && S.slots[0].present) {
      S.calib.samples.push(S.slots[0].pinch);
      if (now - S.calib.t0 > 3000) finishCalibration();
    }

    drawOverlay(list, aspect);
    updateHud(now);
    S.frames++;
    if (now - S.fpsT > 1000) {
      S.fps = S.frames * 1000 / (now - S.fpsT);
      S.frames = 0;
      S.fpsT = now;
    }
  }
  G.processFrame = processFrame;

  function updateHud(now) {
    if (S.zoomEl && RYZEN.Cam) S.zoomEl.textContent = Math.round(100 / RYZEN.Cam.userZoom) + '%';
    if (!S.panel) return;
    var n = (S.slots[0].present ? 1 : 0) + (S.slots[1].present ? 1 : 0);
    S.panel.classList.toggle('live', S.on && S.mode !== 'idle');
    S.panel.classList.toggle('has-hand', n > 0);
    /* 区分「模型没看到手」和「看到了但动作还没判定」——这是两类完全不同的问题 */
    if (S.modeEl) {
      if (n === 0 && (S.mode === 'idle' || S.mode === 'lost')) S.modeEl.textContent = '未检测到手';
      else if (n > 0 && S.mode === 'idle') S.modeEl.textContent = (n > 1 ? '双手' : '手已识别') + ' · 判定中…';
    }
    if (S.gstatEl) {
      var txt;
      var stalled = S.stats.results > 0 && S.stats.last && (U.now() - S.stats.last > 2000);
      if (!S.on) txt = '待启动';
      else if (S.stats.results === 0) txt = '推理中… 送' + S.stats.sent;
      else if (stalled) txt = '推理停滞 · 送' + S.stats.sent + '/回' + S.stats.results;
      else txt = Math.round(S.fps || 0) + ' fps · 手' + n + ' · 送' + S.stats.sent + '/回' + S.stats.results;
      S.gstatEl.textContent = txt;
    }
    if (S.gsrcEl && S.sourceText) S.gsrcEl.textContent = S.sourceText;
  }

  /* ---------------- 叠加层 ---------------- */
  function syncAspect() {
    var v = S.video;
    if (!v || !v.videoWidth) return;
    var a = v.videoWidth / v.videoHeight;
    if (Math.abs(a - S.lastAspect) < 0.01) return;
    S.lastAspect = a;
    var st = document.querySelector('#gesture .gstage');
    if (st) st.style.aspectRatio = v.videoWidth + ' / ' + v.videoHeight;
    S.canvas.width = Math.max(2, Math.round(360 * a));
    S.canvas.height = 360;
  }

  function drawOverlay(list, aspect) {
    if (!S.ctx) return;
    syncAspect();
    var w = S.canvas.width, h = S.canvas.height;
    S.ctx.clearRect(0, 0, w, h);
    if (!CFG.gesture.showSkeleton || !list || !list.length) return;
    for (var k = 0; k < list.length && k < 2; k++) {
      var lms = list[k];
      if (!lms || lms.length < 21) continue;
      S.ctx.strokeStyle = 'rgba(242,101,34,.8)';
      S.ctx.lineWidth = 2.2;
      S.ctx.lineCap = 'round';
      S.ctx.beginPath();
      for (var i = 0; i < EDGES.length; i++) {
        var p = lms[EDGES[i][0]], q = lms[EDGES[i][1]];
        S.ctx.moveTo((1 - p.x) * w, p.y * h);
        S.ctx.lineTo((1 - q.x) * w, q.y * h);
      }
      S.ctx.stroke();
      S.ctx.fillStyle = 'rgba(255,255,255,.75)';
      for (var j = 0; j < 21; j++) {
        var lm = lms[j];
        S.ctx.beginPath();
        S.ctx.arc((1 - lm.x) * w, lm.y * h, j === 4 || j === 8 ? 3 : 1.6, 0, Math.PI * 2);
        S.ctx.fill();
      }
    }
  }

  /* ---------------- 摄像头 / MediaPipe ---------------- */
  function loadScript(src, timeout) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        try { s.remove(); } catch (e) {}
        reject(new Error('timeout'));
      }, timeout || 12000);
      s.src = src;
      s.crossOrigin = 'anonymous';
      s.async = true;
      s.onload = function () { if (done) return; done = true; clearTimeout(timer); resolve(); };
      s.onerror = function () { if (done) return; done = true; clearTimeout(timer); reject(new Error('error')); };
      document.head.appendChild(s);
    });
  }

  function friendly(e) {
    var fileHint = location.protocol === 'file:'
      ? '（当前是 file:// 打开：离线手势请双击 start.cmd 用本地服务）'
      : '';
    if (!e) return '手势控制启动失败。';
    if (e.name === 'NotAllowedError' || e.name === 'SecurityError') return '摄像头权限被拒绝：点地址栏相机图标允许，再点重试。' + fileHint;
    if (e.name === 'NotFoundError' || e.name === 'DevicesNotFoundError') return '没有找到可用摄像头，插上摄像头或检查系统隐私设置。';
    if (e.name === 'NotReadableError' || e.name === 'TrackStartError') return '摄像头被其他程序占用，先关闭会议 / 相机软件。';
    if (e.name === 'TimeoutError' || e.message === 'CAM_TIMEOUT') return '摄像头授权超时：点地址栏的相机图标允许，或检查 Windows 设置 → 隐私 → 相机；然后点重试。' + fileHint;
    if (e.message === 'UNSUPPORTED') return '当前环境不支持摄像头，请用 Chrome / Edge，并通过 http:// 打开。';
    if (e.message === 'WASM_WARMUP_TIMEOUT') return '推理引擎预热超时（25 秒）：WASM 或模型没有加载成功。' + fileHint + ' 可以点重试，或开启「兼容模式（轻量模型）」。';
    if (e.message === 'CDN_FAILED') return '手势模型下载失败：这条功能需要联网或本地 vendor 目录。' + fileHint;
    return '启动失败：' + (e.message || e.name || e) + fileHint;
  }

  async function ensureHands() {
    if (typeof window.Hands === 'function') return S.source || 'cached';
    var isFile = location.protocol === 'file:';
    var lastErr = null;
    for (var i = 0; i < CDNS.length; i++) {
      var c = CDNS[i];
      if (c.local && isFile) continue;
      try {
        setLoading('正在加载手势模型…');
        await loadScript(c.url + 'hands.js', 12000);
        if (typeof window.Hands === 'function') {
          S.source = c.local ? 'local' : 'cdn';
          S.base = c.url;
          return S.source;
        }
      } catch (e) { lastErr = e; }
    }
    var err = new Error('CDN_FAILED');
    err.cause = lastErr;
    throw err;
  }

  /* 取帧循环 —— 与原版 ryzen-9800x3d-exploded.html 的实现保持一致（原版已实测可用）：
     · 每帧直接 await hands.send({image: video})
     · currentTime 不变就不重复送
     · 同一时刻只允许一个 send（busy 锁）
     差异仅在失败处理上做了更明确的提示，不影响正常路径。 */
  function pump() {
    S.raf = 0;
    var myGen = ++S.pumpGen;

    async function loop() {
      if (!S.on || myGen !== S.pumpGen) return;

      if (S.video && S.video.readyState >= 2 && !S.busy && S.hands && S.video.currentTime !== S.lastVideoTime) {
        var mySend = ++S.busyId;
        S.lastVideoTime = S.video.currentTime;
        S.stats.sent++;
        S.busy = true;
        try {
          await S.hands.send({ image: S.video });
          S.sendFails = 0;
        } catch (err) {
          S.sendFails++;
          console.warn('[gesture] send failed', err);
          if (S.sendFails >= 4) {
            if (mySend === S.busyId) S.busy = false;
            var msg = String((err && err.message) || err || 'unknown');
            var wasm = /wasm|WebAssembly|compile|abort|memory|instantiate|RuntimeError/i.test(msg);
            fail(wasm
              ? '推理引擎（WASM）异常：' + msg.slice(0, 80) +
                (location.protocol === 'file:' ? '。当前是 file://，请双击 start.cmd 用本地模型重试。' : '。可重试，或改用 start.cmd 的本地模型。')
              : '手势推理失败：' + msg.slice(0, 80) + '。检查网络后再点重试。');
            return;
          }
        } finally {
          if (mySend === S.busyId) S.busy = false;
          finishPendingClose();
        }
      }

      if (S.on && myGen === S.pumpGen) S.raf = requestAnimationFrame(loop);
    }
    loop();
  }

  function finishPendingClose() {
    var pc = S.pendingClose;
    if (!pc) return;
    S.pendingClose = null;
    try { pc.hands.close(); } catch (e) {}
    if (S.video && S.video.srcObject === pc.stream) {
      try { S.video.pause(); } catch (e) {}
      S.video.srcObject = null;
    }
  }

  function release() {
    S.on = false;
    S.pumpGen++;
    if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
    if (S.watchdog) { clearTimeout(S.watchdog); S.watchdog = 0; }
    if (S.stream) {
      S.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
      S.stream = null;
    }
    var old = S.hands;
    S.hands = null;
    if (S.busy && old && !S.pendingClose) {
      S.pendingClose = { hands: old, stream: S.video.srcObject };
    } else {
      if (old) { try { old.close(); } catch (e) {} }
      if (!S.pendingClose && S.video) {
        try { S.video.pause(); } catch (e) {}
        S.video.srcObject = null;
      }
    }
    S.lastVideoTime = -1;
    S.lastSendAt = 0;
    S.busy = false;
    S.sendFails = 0;
    S.gotResult = false;
    resetSlots();
    S.hasPrev = false;
    S.mode = 'idle';
    S.candidate = 'idle';
    if (S.panel) S.panel.classList.remove('live');
    if (S.ctx) S.ctx.clearRect(0, 0, S.canvas.width, S.canvas.height);
  }

  async function boot(my) {
    setLoading('正在请求摄像头权限…');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('UNSUPPORTED');
    /* 权限弹窗没人点、或被系统静默挂起时，不能无限等 */
    var req = navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' }
    });
    S.stream = await new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        var err = new Error('CAM_TIMEOUT');
        err.name = 'TimeoutError';
        reject(err);
        /* 如果用户稍后又允许了，把流关掉，避免指示灯常亮 */
        req.then(function (s) { s.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); }).catch(function () {});
      }, 20000);
      req.then(function (s) {
        if (done) { s.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); return; }
        done = true; clearTimeout(timer); resolve(s);
      }, function (e) {
        if (done) return;
        done = true; clearTimeout(timer); reject(e);
      });
    });
    if (my !== S.gen) { release(); return; }
    S.video.srcObject = S.stream;
    try { await S.video.play(); } catch (e) {}
    if (my !== S.gen) { release(); return; }

    var src = await ensureHands();
    if (my !== S.gen) { release(); return; }

    setLoading('正在初始化手势模型…');
    S.hands = new window.Hands({ locateFile: function (f) { return S.base + f; } });
    S.hands.setOptions({
      maxNumHands: 2,
      modelComplexity: (CFG.gesture.complexity === 0 ? 0 : 1),
      minDetectionConfidence: CFG.gesture.minDetect || 0.55,
      minTrackingConfidence: CFG.gesture.minTrack || 0.55
    });
    S.hands.onResults(function (r) {
      if (!S.on) return;
      try {
      if (!S.gotResult) {
        S.gotResult = true;
        hideLoading();
        if (S.watchdog) { clearTimeout(S.watchdog); S.watchdog = 0; }
        if (RYZEN.UI) RYZEN.UI.toast(src === 'local' ? '手势模型：本地' : (src === 'cached' ? '手势模型：已加载' : '手势模型：在线 CDN'));
      }
      S.stats.results++;
      var lm = (r && r.multiHandLandmarks) || [];
      S.stats.hands = lm.length;
      S.stats.last = U.now();
      processFrame(lm, U.now());
      } catch (e) {
        /* 回调里抛异常会把 MediaPipe 的 promise 挂死，必须吞掉并记录 */
        console.error('[gesture] onResults', e);
      }
    });

    S.sourceText = (src === 'local' ? '本地模型' : (src === 'cached' ? '已缓存模型' : '在线模型')) + ' · ' + (RYZEN.VERSION || '');

    /* 与原版 ryzen-9800x3d-exploded.html 完全一致的启动顺序：
       先置 on、再进 rAF 取帧循环，由循环自己 await 第一帧（首次会加载模型）。
       不做额外预热、不并发、不改送帧对象。 */
    S.on = true;
    S.enabled = true;
    pump();
    S.watchdog = setTimeout(function () {
      if (!S.on || S.gotResult) return;
      fail('手势模型初始化超时。本地模型需要 http 环境；在线模型请检查网络。');
    }, 75000);
  }

  G.start = async function () {
    try { G.init(); } catch (e) { console.error('[gesture] init', e); if (RYZEN.UI) RYZEN.UI.toast('手势初始化失败：' + e.message); return; }
    if (!S.panel) {
      console.error('[gesture] #gesture 面板不存在，页面可能未完整加载');
      if (RYZEN.UI) RYZEN.UI.toast('手势面板未找到，请刷新页面', 4000);
      return;
    }
    if (S.on || S.starting) return;
    var my = ++S.gen;
    S.starting = true;
    S.panel.classList.add('on');
    S.panel.setAttribute('aria-hidden', 'false');
    if (RYZEN.UI) {
      RYZEN.UI.setGestureBtn(true);
      RYZEN.UI.toast('正在请求摄像头权限…', 2600);
    }
    try {
      await boot(my);
    } catch (e) {
      if (my !== S.gen) return;
      console.error('[gesture]', e);
      fail(friendly(e));
    } finally {
      if (my === S.gen) S.starting = false;
    }
  };

  /* 诊断：把当前状态吐出来，便于排查"点了没反应" */
  G.why = function () {
    return {
      hasPanel: !!S.panel,
      hasVideo: !!S.video,
      hasCanvas: !!S.canvas,
      secure: (typeof window.isSecureContext === 'boolean') ? window.isSecureContext : null,
      hasMediaDevices: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
      protocol: location.protocol,
      on: S.on, starting: S.starting, enabled: S.enabled,
      mode: S.mode, source: S.source || '(未加载)',
      gotResult: S.gotResult
    };
  };

  function fail(msg) {
    release();
    S.enabled = false;
    S.starting = false;
    if (S.panel) { S.panel.classList.add('on'); S.panel.setAttribute('aria-hidden', 'false'); }
    setLoading(msg, true);
    if (RYZEN.UI) {
      RYZEN.UI.setGestureBtn(false);
      RYZEN.UI.toast(msg, 5200);
    }
  }
  G.fail = fail;

  G.stop = function () {
    S.gen++;
    S.starting = false;
    S.enabled = false;
    release();
    if (S.panel) { S.panel.classList.remove('on'); S.panel.setAttribute('aria-hidden', 'true'); }
    if (RYZEN.UI) RYZEN.UI.setGestureBtn(false);
  };

  G.toggle = function () { if (S.on || S.starting) { G.stop(); return Promise.resolve(); } return G.start(); };

  G.setPreview = function (on) {
    CFG.gesture.showPreview = on;
    if (S.panel) S.panel.style.display = on ? '' : 'none';
  };

  G.stats = function () {
    return { sent: S.stats.sent, results: S.stats.results, hands: S.stats.hands,
      sinceResultMs: S.stats.last ? Math.round(U.now() - S.stats.last) : -1,
      fps: Math.round(S.fps || 0), mode: S.mode, source: S.sourceText || S.source || '(未加载)',
      version: RYZEN.VERSION, paused: S.video ? S.video.paused : null, readyState: S.video ? S.video.readyState : -1,
      videoTime: S.video ? +S.video.currentTime.toFixed(2) : -1, busy: S.busy };
  };

  G.drawOverlayNow = function (list) {
    drawOverlay(list || [], 4 / 3);
  };

  /* ---------------- 校准 ---------------- */
  G.calibrate = function () {
    S.calib = { t0: U.now(), samples: [] };
    return true;
  };

  function finishCalibration() {
    var arr = S.calib.samples.slice().sort(function (a, b) { return a - b; });
    S.calib = null;
    if (arr.length < 20) {
      if (RYZEN.UI) RYZEN.UI.toast('校准样本不足，保持原阈值');
      return;
    }
    var p15 = arr[Math.floor(arr.length * 0.15)];
    var p85 = arr[Math.floor(arr.length * 0.85)];
    CFG.gesture.pinchIn = Math.max(0.18, Math.min(0.40, p15 + 0.05));
    CFG.gesture.pinchOut = Math.max(CFG.gesture.pinchIn + 0.06, Math.min(0.60, p85 * 0.9));
    if (RYZEN.UI) {
      RYZEN.UI.toast('校准完成：捏合 ' + CFG.gesture.pinchIn.toFixed(2) + ' / 松开 ' + CFG.gesture.pinchOut.toFixed(2));
      RYZEN.UI.saveCfg();
    }
  }

  /* ---------------- 离线测试接口 ---------------- */
  G.testMode = false;
  G.feed = function (hands, tMs) {
    S.testMode = true;
    S.enabled = true;
    S.on = true;
    processFrame(hands || [], typeof tMs === 'number' ? tMs : U.now());
  };
  G.resetTest = function () {
    S.testMode = false;
    S.on = false;
    S.enabled = false;
    release();
    S.hasPrev = false;
    S.mode = 'idle';
    S.candidate = 'idle';
    S.candSince = 0;
    S.cooldownUntil = 0;
    S.lastSeen = 0;
    S.modeSince = 0;
  };

  /* 页面隐藏时暂停推理，恢复时继续 —— 摄像头指示灯仍然保留，但不再跑模型 */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
    } else if (S.on && !S.raf) {
      pump();
    }
  });
})(window);

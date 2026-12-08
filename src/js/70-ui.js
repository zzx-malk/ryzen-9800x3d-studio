/* =========================================================================
 * 70 · ui — 模式、图层、设置面板、开发者面板、快捷键
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN, CFG = RYZEN.CFG, U = RYZEN.U;
  var UI = RYZEN.UI = { mode: 'studio', devOpen: false, settingsOpen: false };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  UI.toast = function (msg, ms) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(UI._toastT);
    UI._toastT = setTimeout(function () { el.classList.remove('on'); }, ms || 2200);
  };

  UI.setGestureBtn = function (on) {
    var b = $('#gestureBtn');
    if (b) b.classList.toggle('on', !!on);
  };

  /* ---------------- 模式 ---------------- */
  UI.setMode = function (mode, instant) {
    UI.mode = mode;
    document.body.dataset.mode = mode;
    $$('#modes button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === mode); });
    RYZEN.Lighting.setMode(mode, instant);
    $('#panel').classList.toggle('on', mode === 'tech');
    if (mode === 'tech' && !UI._techSeen) {
      UI._techSeen = true;
      if (RYZEN.Scene.explodeTarget < 0.2) RYZEN.Scene.setExplode(0.42);
    }
    if (mode !== 'tech') {
      RYZEN.Scene.select(null);
    }
    try { localStorage.setItem('ryzen.mode', mode); } catch (e) {}
  };

  /* ---------------- 图层 ---------------- */
  UI.buildLayers = function () {
    var list = $('#layers');
    list.innerHTML = '';
    RYZEN.Scene.parts.forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'layer';
      b.type = 'button';
      b.dataset.id = p.id;
      b.innerHTML = '<span class="no">' + p.no + '</span><span class="tx"><b>' + p.name + '</b><i>' + p.en + '</i></span>';
      b.addEventListener('click', function () { RYZEN.Scene.select(RYZEN.Scene.selected === p.id ? null : p.id); });
      list.appendChild(b);
    });
  };

  UI.refreshSelection = function () {
    var sel = RYZEN.Scene.selected;
    $$('#layers .layer').forEach(function (el) { el.classList.toggle('on', el.dataset.id === sel); });
    var p = sel ? RYZEN.Scene.byId[sel] : null;
    $('#infoName').textContent = p ? p.name : '点击任意部件';
    $('#infoEn').textContent = p ? p.en : 'STRUCTURE';
    $('#infoSpec').textContent = p ? p.spec :
      '共六层。拖动拆解滑块把芯片层层分开，点选任一层查看它在整颗处理器里的作用。顶盖与基板依据实物照片建模；内部裸片堆叠为公开资料示意。';
  };

  UI.refreshExplode = function (v) {
    var pct = Math.round(v * 100);
    var sl = $('#explode');
    if (document.activeElement !== sl) sl.value = String(pct);
    sl.style.setProperty('--p', pct + '%');
    $('#explodeVal').textContent = pct + '%';
  };

  /* ---------------- 控件工厂 ---------------- */
  function rangeField(label, get, set, min, max, step, fmt) {
    var wrap = document.createElement('div');
    wrap.className = 'field';
    var span = document.createElement('span');
    span.textContent = label;
    var val = document.createElement('span');
    val.className = 'val';
    var inp = document.createElement('input');
    inp.type = 'range';
    inp.min = min; inp.max = max; inp.step = step;
    inp.value = get();
    val.textContent = fmt ? fmt(get()) : get();
    inp.addEventListener('input', function () {
      var v = parseFloat(inp.value);
      set(v);
      val.textContent = fmt ? fmt(v) : v;
      inp.style.setProperty('--p', ((v - min) / (max - min) * 100) + '%');
    });
    inp.style.setProperty('--p', ((get() - min) / (max - min) * 100) + '%');
    wrap.appendChild(span);
    wrap.appendChild(inp);
    wrap.appendChild(val);
    return wrap;
  }

  function toggleField(label, get, set) {
    var wrap = document.createElement('div');
    wrap.className = 'field';
    var span = document.createElement('span');
    span.textContent = label;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'switch' + (get() ? ' on' : '');
    b.setAttribute('aria-label', label);
    b.addEventListener('click', function () {
      var v = !b.classList.contains('on');
      b.classList.toggle('on', v);
      set(v);
    });
    wrap.appendChild(span);
    wrap.appendChild(b);
    return wrap;
  }

  function buttonField(label, fn, primary) {
    var wrap = document.createElement('div');
    wrap.className = 'field';
    var span = document.createElement('span');
    span.textContent = label;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn' + (primary ? ' on' : '');
    b.textContent = label;
    span.textContent = '';
    b.addEventListener('click', fn);
    wrap.appendChild(b);
    return wrap;
  }

  function section(title) {
    var d = document.createElement('div');
    d.className = 'sec';
    var t = document.createElement('div');
    t.className = 'sec-t';
    t.textContent = title;
    d.appendChild(t);
    return d;
  }

  /* ---------------- 设置 ---------------- */
  UI.buildSettings = function () {
    var body = $('#settingsBody');
    body.innerHTML = '';

    var s1 = section('展示模式');
    var seg = document.createElement('div');
    seg.className = 'segrow';
    ['real', 'studio', 'tech'].forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn' + (UI.mode === m ? ' on' : '');
      b.textContent = ({ real: '实物写实', studio: '产品展示', tech: '技术拆解' })[m];
      b.addEventListener('click', function () { UI.setMode(m); UI.buildSettings(); });
      seg.appendChild(b);
    });
    seg.style.display = 'flex';
    seg.style.gap = '6px';
    s1.appendChild(seg);
    body.appendChild(s1);

    var s2 = section('手势');
    s2.appendChild(toggleField('开启摄像头手势', function () {
      var p = document.getElementById('gesture');
      return !!(p && p.classList.contains('on'));
    }, function (v) {
      if (window.__LEGACY_GESTURE__) { RYZEN.legacyGestureToggle(); return; }
      if (v) RYZEN.Gesture.start(); else RYZEN.Gesture.stop();
    }));
    s2.appendChild(toggleField('手势高帧率（30fps 识别，更跟手但更吃 CPU）', function () {
      return !!CFG.gesture.hiFps;
    }, function (v) {
      CFG.gesture.hiFps = !!v;
      window.__GFPS_INTERVAL__ = v ? 33 : 50;
      UI.saveCfg();
      UI.toast(v ? '识别 30fps：更跟手，帧率可能略降' : '识别 20fps：渲染更稳', 2400);
    }));
    s2.appendChild(toggleField('兼容模式（轻量模型）', function () { return CFG.gesture.complexity === 0; }, function (v) {
      CFG.gesture.complexity = v ? 0 : 1;
      window.__GCOMPLEX__ = v ? 0 : 1;
      UI.saveCfg();
      var p = document.getElementById('gesture');
      if (p && p.classList.contains('on')) { RYZEN.legacyGestureToggle(); setTimeout(function () { RYZEN.legacyGestureToggle(); }, 350); }
      UI.toast(v ? '已切到轻量模型，重新开启手势生效' : '已切回完整模型', 2600);
    }));
    var gnote = document.createElement('div');
    gnote.style.cssText = 'font-size:11px;line-height:1.6;color:rgba(255,255,255,.42);margin-top:2px';
    gnote.textContent = '手势由原版模块驱动：张开手移动＝旋转，前后推拉＝缩放，双手张开＝拆解，握拳 0.8 秒＝复位。';
    s2.appendChild(gnote);
    body.appendChild(s2);

    var s3 = section('相机');
    s3.appendChild(rangeField('缓动', function () { return CFG.cam.damping; }, function (v) { CFG.cam.damping = v; }, 0.04, 0.35, 0.01, function (v) { return v.toFixed(2); }));
    s3.appendChild(toggleField('自动旋转', function () { return RYZEN.Cam.spin; }, function (v) { RYZEN.Cam.setSpin(v); $('#btnSpin').classList.toggle('on', v); }));
    var rl = document.createElement('div');
    rl.className = 'field';
    var b1 = document.createElement('button');
    b1.className = 'btn'; b1.type = 'button'; b1.textContent = '复位视角';
    b1.addEventListener('click', function () { RYZEN.Cam.reset(); });
    var b2 = document.createElement('button');
    b2.className = 'btn'; b2.type = 'button'; b2.textContent = '一键组装';
    b2.addEventListener('click', function () { RYZEN.Scene.setExplode(0); });
    rl.appendChild(b1); rl.appendChild(b2);
    s3.appendChild(rl);
    body.appendChild(s3);

    var s4 = section('开发者');
    body.appendChild(toggleField('开发者面板', function () { return UI.devOpen; }, function (v) { UI.dev(v); }));
  };

  /* ---------------- 开发者面板 ---------------- */
  var DEV_TABS = [
    { id: 'geo', name: '几何' },
    { id: 'mat', name: '材质' },
    { id: 'light', name: '光照' },
    { id: 'gesture', name: '手势' },
    { id: 'perf', name: '性能' }
  ];
  UI.devTab = 'geo';

  UI.buildDev = function () {
    var tabs = $('#devTabs');
    tabs.innerHTML = '';
    DEV_TABS.forEach(function (t) {
      var b = document.createElement('button');
      b.className = 'tab' + (UI.devTab === t.id ? ' on' : '');
      b.type = 'button';
      b.textContent = t.name;
      b.addEventListener('click', function () { UI.devTab = t.id; UI.buildDev(); });
      tabs.appendChild(b);
    });

    var body = $('#devBody');
    body.innerHTML = '';

    if (UI.devTab === 'geo') {
      var s = section('顶盖');
      s.appendChild(rangeField('板面半宽', function () { return CFG.geo.lidBody; }, function (v) { CFG.geo.lidBody = v; UI.scheduleRebuild(); }, 13.2, 15.2, 0.05, function (v) { return (v * 2).toFixed(1) + 'mm'; }));
      s.appendChild(rangeField('边键半宽', function () { return CFG.geo.lidKey; }, function (v) { CFG.geo.lidKey = v; UI.scheduleRebuild(); }, 1.2, 2.4, 0.05, function (v) { return (v * 2).toFixed(1) + 'mm'; }));
      s.appendChild(rangeField('板面高度', function () { return CFG.geo.plateH; }, function (v) { CFG.geo.plateH = Math.min(v, CFG.geo.lidH - 0.04); UI.scheduleRebuild(); }, 2.6, 2.95, 0.01, function (v) { return v.toFixed(2) + 'mm'; }));
      s.appendChild(rangeField('支耳高度', function () { return CFG.geo.lidH; }, function (v) { CFG.geo.lidH = v; CFG.geo.plateH = Math.min(CFG.geo.plateH, v - 0.04); UI.scheduleRebuild(); }, 2.7, 3.2, 0.01, function (v) { return v.toFixed(2) + 'mm'; }));
      s.appendChild(rangeField('倒角', function () { return CFG.geo.capBevel; }, function (v) { CFG.geo.capBevel = v; UI.scheduleRebuild(); }, 0.05, 0.3, 0.01, function (v) { return v.toFixed(2) + 'mm'; }));
      body.appendChild(s);

      var s2 = section('焊盘');
      s2.appendChild(rangeField('大焊盘宽', function () { return CFG.geo.padBigW; }, function (v) { CFG.geo.padBigW = v; UI.scheduleRebuild(); }, 0.4, 1.0, 0.01, function (v) { return v.toFixed(2) + 'mm'; }));
      s2.appendChild(rangeField('大焊盘高', function () { return CFG.geo.padBigH; }, function (v) { CFG.geo.padBigH = v; UI.scheduleRebuild(); }, 0.5, 1.4, 0.01, function (v) { return v.toFixed(2) + 'mm'; }));
      s2.appendChild(rangeField('列距', function () { return CFG.geo.padPitchX; }, function (v) { CFG.geo.padPitchX = v; UI.scheduleRebuild(); }, 0.9, 1.4, 0.01, function (v) { return v.toFixed(2) + 'mm'; }));
      s2.appendChild(rangeField('行距', function () { return CFG.geo.padPitchY; }, function (v) { CFG.geo.padPitchY = v; UI.scheduleRebuild(); }, 0.85, 1.3, 0.01, function (v) { return v.toFixed(2) + 'mm'; }));
      body.appendChild(s2);

      var s3 = section('拆解');
      s3.appendChild(rangeField('拆解进度', function () { return RYZEN.Scene.explodeTarget * 100; }, function (v) { RYZEN.Scene.setExplode(v / 100); }, 0, 100, 1, function (v) { return Math.round(v) + '%'; }));
      s3.appendChild(toggleField('自动演示', function () { return !!RYZEN.Scene.demo; }, function (v) { RYZEN.Scene.autoDemo(v); }));
      body.appendChild(s3);
    }

    if (UI.devTab === 'mat') {
      var s = section('金属');
      s.appendChild(rangeField('粗糙度', function () { return CFG.mat.nickelRough; }, function (v) { CFG.mat.nickelRough = v; RYZEN.MAT.M.ihs.roughness = v; RYZEN.MAT.M.ihsSide.roughness = v * 0.82; }, 0.2, 0.55, 0.01, function (v) { return v.toFixed(2); }));
      s.appendChild(rangeField('拉丝强度', function () { return CFG.mat.brush; }, function (v) { CFG.mat.brush = v; RYZEN.MAT.M.ihs.normalScale.set(v, v); }, 0.1, 1.4, 0.01, function (v) { return v.toFixed(2); }));
      s.appendChild(rangeField('金属色亮度', function () { return CFG.mat.nickel; }, function (v) { CFG.mat.nickel = v; RYZEN.MAT.M.ihs.color.copy(U.col(v)); RYZEN.MAT.M.ihsSide.color.copy(U.col(v)); }, 0xbbbbbb, 0xeeeeee, 0x010101, function (v) { return '#' + v.toString(16); }));
      body.appendChild(s);

      var s2 = section('基板');
      s2.appendChild(rangeField('基板粗糙度', function () { return CFG.mat.subRough; }, function (v) { CFG.mat.subRough = v; RYZEN.MAT.M.pcb.roughness = v; }, 0.3, 0.8, 0.01, function (v) { return v.toFixed(2); }));
      s2.appendChild(rangeField('基板颜色', function () { return CFG.mat.substrate; }, function (v) { CFG.mat.substrate = v; RYZEN.MAT.M.pcb.color.copy(U.col(v)); }, 0x0a2422, 0x2a504a, 0x010101, function (v) { return '#' + v.toString(16); }));
      body.appendChild(s2);

      var s3 = section('焊盘');
      s3.appendChild(rangeField('焊盘粗糙度', function () { return CFG.mat.padRough; }, function (v) { CFG.mat.padRough = v; RYZEN.MAT.M.pad.roughness = v; }, 0.2, 0.55, 0.01, function (v) { return v.toFixed(2); }));
      s3.appendChild(rangeField('焊盘颜色', function () { return CFG.mat.pad; }, function (v) { CFG.mat.pad = v; RYZEN.MAT.M.pad.color.copy(U.col(v)); }, 0xb89a66, 0xf2ddb4, 0x010101, function (v) { return '#' + v.toString(16); }));
      body.appendChild(s3);
    }

    if (UI.devTab === 'light') {
      var s = section('灯光');
      s.appendChild(rangeField('主光', function () { return CFG.light.key; }, function (v) { CFG.light.key = v; RYZEN.Lighting.key.intensity = v; }, 0, 5, 0.05, function (v) { return v.toFixed(2); }));
      s.appendChild(rangeField('辅光', function () { return CFG.light.fill; }, function (v) { CFG.light.fill = v; RYZEN.Lighting.fill.intensity = v; }, 0, 2, 0.02, function (v) { return v.toFixed(2); }));
      s.appendChild(rangeField('轮廓光', function () { return CFG.light.rim; }, function (v) { CFG.light.rim = v; RYZEN.Lighting.rim.intensity = v; }, 0, 2, 0.02, function (v) { return v.toFixed(2); }));
      s.appendChild(rangeField('环境反射', function () { return CFG.light.env; }, function (v) { CFG.light.env = v; RYZEN.MAT.M.ihs.envMapIntensity = v; RYZEN.MAT.M.ihsSide.envMapIntensity = v * 1.05; RYZEN.MAT.M.pad.envMapIntensity = v * 1.15; }, 0, 2.5, 0.02, function (v) { return v.toFixed(2); }));
      s.appendChild(rangeField('曝光', function () { return CFG.light.exposure; }, function (v) { CFG.light.exposure = v; RYZEN.App.renderer.toneMappingExposure = v; }, 0.6, 1.6, 0.01, function (v) { return v.toFixed(2); }));
      s.appendChild(rangeField('接触阴影', function () { return CFG.light.shadow; }, function (v) { CFG.light.shadow = v; RYZEN.Lighting.ground.material.opacity = v; }, 0, 0.8, 0.01, function (v) { return v.toFixed(2); }));
      body.appendChild(s);

      var s2 = section('影棚');
      ['real', 'studio', 'tech'].forEach(function (m) {
        var b = document.createElement('button');
        b.className = 'btn';
        b.type = 'button';
        b.textContent = ({ real: '实物写实', studio: '产品展示', tech: '技术拆解' })[m];
        b.style.marginRight = '6px';
        b.addEventListener('click', function () { UI.setMode(m); });
        s2.appendChild(b);
      });
      body.appendChild(s2);
    }

    if (UI.devTab === 'gesture') {
      var s = section('状态');
      var st = document.createElement('div');
      st.id = 'gestStats';
      st.style.fontSize = '11px';
      st.style.lineHeight = '1.9';
      st.style.color = 'var(--dim)';
      st.style.whiteSpace = 'pre-wrap';
      s.appendChild(st);
      body.appendChild(s);

      var s2 = section('阈值');
      s2.appendChild(rangeField('捏合进入', function () { return CFG.gesture.pinchIn; }, function (v) { CFG.gesture.pinchIn = v; }, 0.12, 0.55, 0.01, function (v) { return v.toFixed(2); }));
      s2.appendChild(rangeField('捏合松开', function () { return CFG.gesture.pinchOut; }, function (v) { CFG.gesture.pinchOut = v; }, 0.2, 0.7, 0.01, function (v) { return v.toFixed(2); }));
      s2.appendChild(rangeField('死区', function () { return CFG.gesture.deadzone; }, function (v) { CFG.gesture.deadzone = v; }, 0.0004, 0.01, 0.0002, function (v) { return v.toFixed(4); }));
      s2.appendChild(rangeField('单手确认', function () { return CFG.gesture.confirmSingle; }, function (v) { CFG.gesture.confirmSingle = v; }, 40, 400, 10, function (v) { return Math.round(v) + 'ms'; }));
      s2.appendChild(rangeField('双手确认', function () { return CFG.gesture.confirmDouble; }, function (v) { CFG.gesture.confirmDouble = v; }, 60, 600, 10, function (v) { return Math.round(v) + 'ms'; }));
      s2.appendChild(rangeField('丢失保持', function () { return CFG.gesture.lostHold; }, function (v) { CFG.gesture.lostHold = v; }, 60, 500, 10, function (v) { return Math.round(v) + 'ms'; }));
      body.appendChild(s2);

      var s3 = section('工具');
      var row = document.createElement('div');
      row.className = 'field';
      var b1 = document.createElement('button');
      b1.className = 'btn'; b1.textContent = '打开手势';
      b1.addEventListener('click', function () { RYZEN.Gesture.start(); });
      var b2 = document.createElement('button');
      b2.className = 'btn'; b2.textContent = '关闭';
      b2.addEventListener('click', function () { RYZEN.Gesture.stop(); });
      row.appendChild(b1); row.appendChild(b2);
      s3.appendChild(row);
      body.appendChild(s3);
    }

    if (UI.devTab === 'perf') {
      var s = section('实时');
      var d = document.createElement('div');
      d.id = 'stats';
      d.textContent = '采集中…';
      s.appendChild(d);
      body.appendChild(s);

      var tools = section('配置');
      var row = document.createElement('div');
      row.className = 'field';
      var ex = document.createElement('button');
      ex.className = 'btn'; ex.textContent = '导出 JSON';
      ex.addEventListener('click', UI.exportCfg);
      var im = document.createElement('button');
      im.className = 'btn'; im.textContent = '导入 JSON';
      im.addEventListener('click', function () { $('#cfgFile').click(); });
      var rs = document.createElement('button');
      rs.className = 'btn'; rs.textContent = '恢复默认';
      rs.addEventListener('click', function () {
        RYZEN.resetCfg();
        UI.toast('已恢复默认参数，刷新页面生效');
      });
      row.appendChild(ex); row.appendChild(im); row.appendChild(rs);
      tools.appendChild(row);
      body.appendChild(tools);
    }
  };

  UI.exportCfg = function () {
    var data = JSON.stringify(CFG, null, 2);
    var blob = new Blob([data], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ryzen-9800x3d-config.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  };

  UI.importCfg = function (file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var obj = JSON.parse(fr.result);
        Object.keys(obj).forEach(function (k) {
          if (CFG[k] && typeof CFG[k] === 'object') Object.assign(CFG[k], obj[k]);
          else CFG[k] = obj[k];
        });
        UI.toast('配置已导入，正在重建');
        RYZEN.App.rebuild(true);
        UI.buildDev();
      } catch (e) { UI.toast('JSON 解析失败'); }
    };
    fr.readAsText(file);
  };

  UI.scheduleRebuild = function () {
    clearTimeout(UI._rbT);
    UI._rbT = setTimeout(function () { RYZEN.App.rebuild(false); }, 220);
  };

  UI.saveCfg = function () {
    try {
      localStorage.setItem('ryzen.cfg', JSON.stringify({
        gesture: CFG.gesture, cam: { damping: CFG.cam.damping }, mat: CFG.mat, light: CFG.light
      }));
    } catch (e) {}
  };

  UI.loadCfg = function () {
    try {
      var raw = localStorage.getItem('ryzen.cfg');
      if (!raw) return;
      var o = JSON.parse(raw);
      ['gesture', 'mat', 'light'].forEach(function (k) { if (o[k]) Object.assign(CFG[k], o[k]); });
      if (o.cam && o.cam.damping) CFG.cam.damping = o.cam.damping;
    } catch (e) {}
  };

  UI.dev = function (on) {
    UI.devOpen = !!on;
    $('#dev').classList.toggle('on', UI.devOpen);
    if (UI.devOpen) UI.buildDev();
  };

  /* ---------------- 绑定 ---------------- */
  UI.bind = function () {
    $$('#modes button').forEach(function (b) {
      b.addEventListener('click', function () { UI.setMode(b.dataset.mode); });
    });

    var sl = $('#explode');
    sl.addEventListener('input', function () {
      var v = parseFloat(sl.value) / 100;
      RYZEN.Scene.setExplode(v);
      sl.style.setProperty('--p', sl.value + '%');
      $('#explodeVal').textContent = Math.round(v * 100) + '%';
    });

    $$('#views .vb', document).forEach(function (b) {
      b.addEventListener('click', function () {
        RYZEN.Cam.setView(b.dataset.view);
        $$('#views .vb').forEach(function (x) { x.classList.toggle('on', x === b); });
      });
    });

    $('#btnReset').addEventListener('click', function () {
      RYZEN.Scene.setExplode(0);
      RYZEN.Scene.select(null);
      RYZEN.Cam.userZoom = 1;
      RYZEN.Cam.reset();
      $('#btnSpin').classList.remove('on');
      $$('#views .vb').forEach(function (x) { x.classList.remove('on'); });
    });

    $('#btnSpin').addEventListener('click', function () {
      RYZEN.Cam.setSpin(!RYZEN.Cam.spin);
      $('#btnSpin').classList.toggle('on', RYZEN.Cam.spin);
    });

    $('#gestureBtn').addEventListener('click', function () {
      if (window.__LEGACY_GESTURE__) return; /* 原版模块自己绑定 */
      try {
        if (!RYZEN.Gesture) {
          UI.toast('手势模块未加载：请检查控制台报错或刷新页面', 5000);
          return;
        }
        var p = RYZEN.Gesture.toggle();
        if (p && p.catch) p.catch(function (err) { UI.toast('手势启动异常：' + (err && err.message ? err.message : err), 5000); });
      } catch (err) {
        console.error('[gesture click]', err);
        UI.toast('手势启动异常：' + (err && err.message ? err.message : err), 5000);
      }
    });

    var gretry = document.getElementById('gretry');
    if (gretry && !window.__LEGACY_GESTURE__) {
      gretry.addEventListener('click', function (e) {
        e.stopPropagation();
        RYZEN.Gesture.stop();
        setTimeout(function () { RYZEN.Gesture.start(); }, 60);
      });
    }

    $('#btnSettings').addEventListener('click', function () {
      UI.settingsOpen = !UI.settingsOpen;
      $('#settings').classList.toggle('on', UI.settingsOpen);
      if (UI.settingsOpen) { UI.buildSettings(); UI.dev(false); }
    });
    $('#btnCloseSettings').addEventListener('click', function () {
      UI.settingsOpen = false; $('#settings').classList.remove('on');
    });
    $('#btnCloseDev').addEventListener('click', function () { UI.dev(false); });

    var gc = $('#gclose');
    if (gc && !window.__LEGACY_GESTURE__) gc.addEventListener('click', function () { RYZEN.Gesture.stop(); });

    var gv = $('#gvideo');
    if (gv) gv.addEventListener('click', function () { RYZEN.Gesture.stop(); });

    $('#cfgFile').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) UI.importCfg(e.target.files[0]);
      e.target.value = '';
    });

    window.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
      var k = e.key.toLowerCase();
      if (window.__LEGACY_GESTURE__ && k === 'g') return; /* 原版模块处理 G */
      if (k === 'g') { RYZEN.Gesture.toggle(); e.preventDefault(); }
      else if (k === '1') UI.setMode('real');
      else if (k === '2') UI.setMode('studio');
      else if (k === '3') UI.setMode('tech');
      else if (k === 'r') { RYZEN.Cam.reset(); RYZEN.Scene.setExplode(0); RYZEN.Scene.select(null); }
      else if (k === 't') { RYZEN.Cam.setView('top'); }
      else if (k === 'f') { RYZEN.Cam.setView('front'); }
      else if (k === 'd' && e.shiftKey) { UI.dev(!UI.devOpen); }
      else if (k === 'escape') { UI.dev(false); UI.settingsOpen = false; $('#settings').classList.remove('on'); }
    });

    /* 性能统计 */
    setInterval(function () {
      var el = document.getElementById('stats');
      var gs = document.getElementById('gestStats');
      var r = RYZEN.App.renderer;
      if (el && UI.devOpen) {
        var info = r.info;
        el.innerHTML = [
          'FPS          <b>' + RYZEN.App.fps.toFixed(1) + '</b>',
          '帧时间       <b>' + (RYZEN.App.frameMs).toFixed(1) + ' ms</b>',
          'Draw calls   <b>' + info.render.calls + '</b>',
          '三角面       <b>' + (info.render.triangles / 1000).toFixed(1) + ' k</b>',
          '几何体       <b>' + info.memory.geometries + '</b>',
          '纹理         <b>' + info.memory.textures + '</b>',
          'DPR          <b>' + r.getPixelRatio().toFixed(2) + '</b>',
          '手势模块     <b>' + (window.__LEGACY_GESTURE__
            ? '原版 · ' + (window.__GFPS_INTERVAL__ || 50) + 'ms/帧 · ' + (window.__GCOMPLEX__ === 0 ? '轻量' : '完整')
            : '自研') + '</b>'
        ].join('\n');
      }
      if (gs && UI.devOpen) {
        var S = RYZEN.Gesture.state;
        gs.textContent = [
          '模式        ' + S.mode,
          '候选        ' + S.candidate,
          '手部        ' + (S.slots[0].present ? 1 : 0) + (S.slots[1].present ? 1 : 1),
          '捏合        ' + (S.slots[0].present ? S.slots[0].pinch.toFixed(2) : '-'),
          '伸展        ' + (S.slots[0].present ? S.slots[0].ext : '-'),
          '推理 FPS    ' + (S.fps || 0).toFixed(1),
          '缩放        ' + (100 / RYZEN.Cam.userZoom).toFixed(0) + '%',
          '拆解        ' + (RYZEN.Scene.explode * 100).toFixed(0) + '%'
        ].join('\n');
      }
    }, 500);
  };
})(window);

/* =========================================================================
 * 10 · textures — 矢量字标、激光蚀刻贴图、PCB 贴图、摄影棚环境
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN;
  var T = RYZEN.Textures = {};

  var LID_MM = 37.44;             /* 顶盖整块外形尺寸：贴图铺满整块顶盖，支耳不再被 clamp */

  /* ---------------- 矢量字标 ----------------
     cap = 1，基线 y = 0，笔画方头直角切口，接近 AMD 工业字标。 */
  var GLYPHS = {
    A: { w: 0.80, segs: [[[0.05, 0], [0.40, 1], [0.75, 0]], [[0.17, 0.36], [0.63, 0.36]]] },
    M: { w: 0.98, segs: [[[0.07, 0], [0.07, 1], [0.49, 0.30], [0.91, 1], [0.91, 0]]] },
    D: { w: 0.82, segs: [[[0.10, 0], [0.10, 1], [0.30, 1], [0.44, 0.97], [0.54, 0.89], [0.60, 0.75], [0.62, 0.50],
                           [0.60, 0.25], [0.54, 0.11], [0.44, 0.03], [0.30, 0], [0.10, 0]]] },
    R: { w: 0.86, segs: [[[0.10, 0], [0.10, 1]], [[0.10, 0.94], [0.42, 0.94], [0.53, 0.88], [0.57, 0.78], [0.57, 0.64], [0.53, 0.54], [0.42, 0.50], [0.10, 0.50]],
                          [[0.36, 0.50], [0.80, 0]]] },
    Y: { w: 0.82, segs: [[[0.06, 1], [0.41, 0.52], [0.76, 1]], [[0.41, 0.52], [0.41, 0]]] },
    Z: { w: 0.78, segs: [[[0.06, 1], [0.72, 1], [0.06, 0], [0.72, 0]]] },
    E: { w: 0.70, segs: [[[0.09, 1], [0.64, 1]], [[0.09, 0], [0.09, 1]], [[0.09, 0], [0.64, 0]], [[0.09, 0.52], [0.56, 0.52]]] },
    N: { w: 0.84, segs: [[[0.09, 0], [0.09, 1], [0.75, 0], [0.75, 1]]] },
    ' ': { w: 0.34, segs: [] }
  };

  function glyphWidth(text, tracking) {
    var w = 0;
    for (var i = 0; i < text.length; i++) w += (GLYPHS[text[i]] ? GLYPHS[text[i]].w : 0.5) + tracking;
    return w - tracking;
  }

  function strokeGlyphs(g, text, x, baseline, cap, weight, tracking, color) {
    g.save();
    g.translate(x, baseline);
    g.scale(cap, -cap);
    g.strokeStyle = color;
    g.lineWidth = weight;
    g.lineCap = 'butt';
    g.lineJoin = 'miter';
    g.miterLimit = 8;
    var cx = 0;
    for (var i = 0; i < text.length; i++) {
      var gl = GLYPHS[text[i]];
      if (!gl) { cx += 0.5 + tracking; continue; }
      for (var s = 0; s < gl.segs.length; s++) {
        var seg = gl.segs[s];
        g.beginPath();
        g.moveTo(cx + seg[0][0], seg[0][1]);
        for (var p = 1; p < seg.length; p++) g.lineTo(cx + seg[p][0], seg[p][1]);
        g.stroke();
      }
      cx += gl.w + tracking;
    }
    g.restore();
  }

  /* AMD 箭头：带尾部缺口的实心箭头 */
  function amdArrow(g, x, baseline, h, color) {
    var w = h * 1.18;
    g.save();
    g.translate(x, baseline);
    g.scale(w, -h);
    g.beginPath();
    g.moveTo(0.02, 0.02);
    g.lineTo(0.56, 0.02);
    g.lineTo(0.98, 0.50);
    g.lineTo(0.56, 0.98);
    g.lineTo(0.02, 0.98);
    g.lineTo(0.40, 0.50);
    g.closePath();
    g.fillStyle = color;
    g.fill();
    g.restore();
    return w;
  }

  /* 版式（mm，板面中心为原点，+y 朝上），来自实物照片测量 */
  var LAYOUT = {
    x0: -11.30,
    amdBase: 6.67, amdCap: 2.90, amdWidth: 12.2, amdTrack: 0.123, amdGap: 0.20,
    ryzenBase: 2.19, ryzenCap: 3.31, ryzenWidth: 19.8, ryzenTrack: 0.495,
    modelBase: -1.65, modelCap: 1.24, modelWidth: 20.2,
    modelText: 'AMD Ryzen 7 9800X3D'
  };

  function drawModelLine(g, size, color) {
    var pxPerMM = size / LID_MM;
    var x = size / 2 + LAYOUT.x0 * pxPerMM;
    var y = size / 2 - LAYOUT.modelBase * pxPerMM;
    var fs = (LAYOUT.modelCap * pxPerMM) / 0.716;
    var text = LAYOUT.modelText;
    g.save();
    g.font = 'italic 500 ' + fs.toFixed(1) + 'px "Segoe UI","Helvetica Neue",Arial,sans-serif';
    g.textBaseline = 'alphabetic';
    var widths = [], total = 0;
    for (var i = 0; i < text.length; i++) {
      var w = g.measureText(text[i]).width;
      widths.push(w); total += w;
    }
    var target = LAYOUT.modelWidth * pxPerMM;
    var spacing = (target - total) / Math.max(1, text.length - 1);
    g.fillStyle = color;
    var cx = x;
    for (var k = 0; k < text.length; k++) {
      g.fillText(text[k], cx, y);
      cx += widths[k] + spacing;
    }
    g.restore();
  }

  function drawWording(g, size, color) {
    var pxPerMM = size / LID_MM;
    var cx = size / 2;
    var toX = function (mm) { return cx + mm * pxPerMM; };
    var toY = function (mm) { return size / 2 - mm * pxPerMM; };

    var amdCap = LAYOUT.amdCap * pxPerMM;
    var wGlyphUnits = glyphWidth('AMD', LAYOUT.amdTrack);
    strokeGlyphs(g, 'AMD', toX(LAYOUT.x0), toY(LAYOUT.amdBase), amdCap, 0.185, LAYOUT.amdTrack, color);
    amdArrow(g, toX(LAYOUT.x0) + wGlyphUnits * amdCap + LAYOUT.amdGap * amdCap, toY(LAYOUT.amdBase), amdCap, color);

    strokeGlyphs(g, 'RYZEN', toX(LAYOUT.x0), toY(LAYOUT.ryzenBase), LAYOUT.ryzenCap * pxPerMM, 0.150, LAYOUT.ryzenTrack, color);

    drawModelLine(g, size, color);

    /* 顶盖内缩分界线：板面内约 0.9mm 的一圈细刻线（照片里那道接缝） */
    var h = (14.2 - 0.9) * pxPerMM;
    var rr = 2.9 * pxPerMM;
    var mid = size / 2;
    g.save();
    g.strokeStyle = 'rgba(255,255,255,.42)';
    g.lineWidth = Math.max(1.2, 0.07 * pxPerMM);
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(cx - h + rr, mid - h);
    g.lineTo(cx + h - rr, mid - h);
    g.arc(cx + h - rr, mid - h + rr, rr, -Math.PI / 2, 0);
    g.lineTo(cx + h, mid + h - rr);
    g.arc(cx + h - rr, mid + h - rr, rr, 0, Math.PI / 2);
    g.lineTo(cx - h + rr, mid + h);
    g.arc(cx - h + rr, mid + h - rr, rr, Math.PI / 2, Math.PI);
    g.lineTo(cx - h, mid - h + rr);
    g.arc(cx - h + rr, mid - h + rr, rr, Math.PI, Math.PI * 1.5);
    g.stroke();
    g.restore();
  }

  function canvasSize(n, m) {
    var c = document.createElement('canvas');
    c.width = n; c.height = m || n;
    return c;
  }

  /* 沿 x 变化、沿 y 不变的纵向拉丝剖面 */
  function brushProfile(n, seed, soft) {
    var a = new Float32Array(n);
    var s = seed || 7;
    var rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    var v = 0;
    for (var i = 0; i < n; i++) {
      v = v * 0.86 + (rnd() - 0.5) * 0.14;
      a[i] = v;
    }
    var passes = soft || 2;
    for (var p = 0; p < passes; p++) {
      var b = new Float32Array(n);
      for (var k = 0; k < n; k++) b[k] = (a[(k - 1 + n) % n] + a[k] * 2 + a[(k + 1) % n]) * 0.25;
      a = b;
    }
    var m = 0;
    for (var j = 0; j < n; j++) m = Math.max(m, Math.abs(a[j]));
    for (var q = 0; q < n; q++) a[q] /= (m || 1);
    return a;
  }

  T.buildEtch = function (size, normalSize) {
    size = size || 2048;
    normalSize = normalSize || 1024;

    /* 掩膜：透明底 + 白字（后续用 source-in 上色，黑色底会把贴图刷黑） */
    var mask = canvasSize(size);
    var mg = mask.getContext('2d');
    mg.clearRect(0, 0, size, size);
    drawWording(mg, size, '#fff');

    /* albedo：中和的金属底 + 极细拉丝，没有烘焙光斑 */
    var alb = canvasSize(size);
    var ag = alb.getContext('2d');
    ag.fillStyle = '#f4f3f0';
    ag.fillRect(0, 0, size, size);
    var prof = brushProfile(2048, 11, 3);
    for (var i = 0; i < size; i++) {
      var v = prof[(i * (2048 / size)) | 0];
      ag.fillStyle = v > 0 ? 'rgba(255,255,255,' + (v * 0.030).toFixed(3) + ')'
                           : 'rgba(50,54,60,' + (-v * 0.026).toFixed(3) + ')';
      ag.fillRect(i, 0, 1, size);
    }
    var tint = canvasSize(size);
    var tg = tint.getContext('2d');
    tg.drawImage(mask, 0, 0);
    tg.globalCompositeOperation = 'source-in';
    tg.fillStyle = '#79766f';
    tg.fillRect(0, 0, size, size);
    ag.drawImage(tint, 0, 0);

    /* roughness：底 0.70，刻蚀处 0.95（材质 roughness 再乘一次，得到约 0.36 / 0.50） */
    var rgh = canvasSize(size);
    var rg = rgh.getContext('2d');
    rg.fillStyle = '#b3b3b3';
    rg.fillRect(0, 0, size, size);
    for (var rr = 0; rr < size; rr++) {
      var vv = prof[(rr * (2048 / size)) | 0];
      rg.fillStyle = vv > 0 ? 'rgba(255,255,255,' + (vv * 0.09).toFixed(3) + ')' : 'rgba(0,0,0,' + (-vv * 0.07).toFixed(3) + ')';
      rg.fillRect(rr, 0, 1, size);
    }
    var rTint = canvasSize(size);
    var rt = rTint.getContext('2d');
    rt.drawImage(mask, 0, 0);
    rt.globalCompositeOperation = 'source-in';
    rt.fillStyle = '#f2f2f2';
    rt.fillRect(0, 0, size, size);
    rg.drawImage(rTint, 0, 0);

    /* normal：刻蚀边缘 + 拉丝，一张图 */
    var nm = canvasSize(normalSize);
    var ng = nm.getContext('2d');
    ng.fillStyle = '#000';
    ng.fillRect(0, 0, normalSize, normalSize);
    ng.filter = 'blur(' + Math.max(1, normalSize / 640) + 'px)';
    ng.drawImage(mask, 0, 0, normalSize, normalSize);
    ng.filter = 'none';
    var src = ng.getImageData(0, 0, normalSize, normalSize).data;
    var out = ng.createImageData(normalSize, normalSize);
    var dst = out.data;
    var h = new Float32Array(normalSize * normalSize);
    for (var p = 0; p < h.length; p++) h[p] = src[p * 4] / 255;
    var strength = 1.15;
    var nProf = brushProfile(1024, 23, 4);
    for (var y = 0; y < normalSize; y++) {
      var pr = nProf[(y * 1024 / normalSize) | 0] * 0.01;
      for (var x = 0; x < normalSize; x++) {
        var idx = y * normalSize + x;
        var dx = h[idx + (x < normalSize - 1 ? 1 : 0)] - h[idx - (x > 0 ? 1 : 0)];
        var dy = h[idx - (y > 0 ? normalSize : 0)] - h[idx + (y < normalSize - 1 ? normalSize : 0)];
        var nx = -dx * strength + nProf[x] * 0.055;
        var ny = -dy * strength + pr;
        var nz = 1.0;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        var o = idx * 4;
        dst[o] = ((nx / len) * 0.5 + 0.5) * 255;
        dst[o + 1] = ((ny / len) * 0.5 + 0.5) * 255;
        dst[o + 2] = ((nz / len) * 0.5 + 0.5) * 255;
        dst[o + 3] = 255;
      }
    }
    ng.putImageData(out, 0, 0);

    var mk = function (cv, srgb) {
      var t = new THREE.CanvasTexture(cv);
      t.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    };
    return {
      map: mk(alb, true),
      roughnessMap: mk(rgh, false),
      normalMap: mk(nm, false),
      pxPerMM: size / LID_MM
    };
  };

  /* ---------------- PCB ---------------- */
  T.buildPCB = function (size) {
    size = size || 1024;
    var cv = canvasSize(size);
    var g = cv.getContext('2d');
    g.fillStyle = '#e2e2e2';
    g.fillRect(0, 0, size, size);

    var s = 991;
    var rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (var i = 0; i < 46; i++) {
      var x = rnd() * size, y = rnd() * size, r = 40 + rnd() * 190;
      var grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, rnd() > 0.45 ? 'rgba(18,28,28,.12)' : 'rgba(255,255,255,.09)');
      grad.addColorStop(1, 'rgba(128,128,128,0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (var d = 0; d < 26000; d++) {
      var a = 0.015 + rnd() * 0.045;
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(8,14,14,' + a + ')';
      g.fillRect(rnd() * size, rnd() * size, 1, 1);
    }
    for (var k = 0; k < 36; k++) {
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.beginPath();
      g.arc(rnd() * size, rnd() * size, 0.6 + rnd() * 1.2, 0, Math.PI * 2);
      g.fill();
    }

    var ns = 512;
    var nm = canvasSize(ns);
    var ng = nm.getContext('2d');
    var nd = ng.createImageData(ns, ns);
    var p1 = brushProfile(ns, 31, 3), p2 = brushProfile(ns, 47, 2);
    for (var yy = 0; yy < ns; yy++) {
      for (var xx = 0; xx < ns; xx++) {
        var o = (yy * ns + xx) * 4;
        nd.data[o] = (p1[xx] * 0.5 + 0.5) * 255;
        nd.data[o + 1] = (p2[(xx + yy * 2) % ns] * 0.5 + 0.5) * 255;
        nd.data[o + 2] = 255;
        nd.data[o + 3] = 255;
      }
    }
    ng.putImageData(nd, 0, 0);

    var t1 = new THREE.CanvasTexture(cv);
    t1.encoding = THREE.sRGBEncoding;
    t1.wrapS = t1.wrapT = THREE.RepeatWrapping;
    t1.anisotropy = 4;

    var t2 = new THREE.CanvasTexture(nm);
    t2.encoding = THREE.LinearEncoding;
    t2.wrapS = t2.wrapT = THREE.RepeatWrapping;
    t2.repeat.set(3, 3);
    return { map: t1, normalMap: t2 };
  };

  /* ---------------- 摄影棚环境 ----------------
     页面背景可以是暗的，但环境贴图必须是亮的——金属顶盖在俯视/斜视时
     主要反射的是水平线附近的环境，这一圈太暗，整块镍面就会发黑。 */
  T.buildEnv = function (kind) {
    var w = 1024, h = 512;
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var g = cv.getContext('2d');
    var bright = kind === 'real';

    var sky = g.createLinearGradient(0, 0, 0, h);
    if (bright) {
      sky.addColorStop(0.0, '#ffffff');
      sky.addColorStop(0.26, '#fdfdfc');
      sky.addColorStop(0.46, '#f0efeb');
      sky.addColorStop(0.52, '#d9d7d2');
      sky.addColorStop(0.68, '#b7b5b0');
      sky.addColorStop(1.0, '#8e8c88');
    } else {
      sky.addColorStop(0.0, '#f3f5f7');
      sky.addColorStop(0.22, '#dfe3e8');
      sky.addColorStop(0.42, '#b3b9c1');
      sky.addColorStop(0.50, '#7c828a');
      sky.addColorStop(0.58, '#3d4147');
      sky.addColorStop(0.72, '#23262a');
      sky.addColorStop(1.0, '#141619');
    }
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    /* 主柔光箱：左上方大面积 */
    g.save();
    g.filter = 'blur(30px)';
    var box = g.createLinearGradient(0, 0, 0, h * 0.46);
    box.addColorStop(0, '#ffffff');
    box.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = box;
    g.fillRect(w * 0.06, h * 0.01, w * 0.40, h * 0.40);
    g.restore();

    /* 右侧灯条 */
    g.save();
    g.filter = 'blur(18px)';
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.fillRect(w * 0.70, h * 0.02, w * 0.06, h * 0.52);
    g.restore();

    /* 水平线附近的环形补光：决定金属顶面的亮度 */
    g.save();
    g.filter = 'blur(40px)';
    var ring = g.createLinearGradient(0, h * 0.44, 0, h * 0.60);
    ring.addColorStop(0, 'rgba(255,255,255,0)');
    ring.addColorStop(0.5, bright ? 'rgba(255,255,255,.85)' : 'rgba(226,232,240,.55)');
    ring.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = ring;
    g.fillRect(0, h * 0.42, w, h * 0.20);
    g.restore();

    /* 地面反光 */
    g.save();
    g.filter = 'blur(40px)';
    g.fillStyle = bright ? 'rgba(255,255,255,.55)' : 'rgba(150,158,168,.35)';
    g.fillRect(0, h * 0.70, w, h * 0.24);
    g.restore();

    var t = new THREE.CanvasTexture(cv);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.encoding = THREE.sRGBEncoding;
    return t;
  };

  /* ---------------- 几何工具 ---------------- */
  T.roundRectShape = function (w, h, r) {
    var s = new THREE.Shape();
    var x = -w / 2, y = -h / 2;
    var rr = Math.min(r, w / 2, h / 2);
    s.moveTo(x + rr, y);
    s.lineTo(x + w - rr, y);
    s.quadraticCurveTo(x + w, y, x + w, y + rr);
    s.lineTo(x + w, y + h - rr);
    s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    s.lineTo(x + rr, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - rr);
    s.lineTo(x, y + rr);
    s.quadraticCurveTo(x, y, x + rr, y);
    return s;
  };

  T.LID_MM = LID_MM;
  T.LAYOUT = LAYOUT;
  T.strokeGlyphs = strokeGlyphs;
  T.amdArrow = amdArrow;
})(window);

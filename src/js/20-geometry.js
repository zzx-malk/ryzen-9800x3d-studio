/* =========================================================================
 * 20 · geometry — 以实物尺寸建模（单位 1 = 1mm，Y 轴朝上）
 *   · 顶盖 = 平板(2.83) + 四角 L 形支耳/四边键(2.95)，同一材质连续受光
 *   · 焊盘 = 4 组「大 + 小」竖长圆角焊盘，含金属环与阻焊开窗
 * ========================================================================= */
(function (global) {
  'use strict';
  var RYZEN = global.RYZEN, CFG = RYZEN.CFG, U = RYZEN.U, T = RYZEN.Textures;

  function rrect(w, h, r) {
    var s = new THREE.Shape();
    var x = -w / 2, y = -h / 2, rr = Math.min(r, w / 2, h / 2);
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
  }

  /* 多段线倒角（凸角/凹角通用） */
  function roundPoly(pts, radii, segs) {
    var out = [], n = pts.length, S = segs || 5;
    for (var i = 0; i < n; i++) {
      var p = pts[i], pv = pts[(i - 1 + n) % n], nx = pts[(i + 1) % n];
      var ax = p[0] - pv[0], ay = p[1] - pv[1], al = Math.hypot(ax, ay) || 1;
      ax /= al; ay /= al;
      var bx = nx[0] - p[0], by = nx[1] - p[1], bl = Math.hypot(bx, by) || 1;
      bx /= bl; by /= bl;
      var r = radii[i] === undefined ? 0 : radii[i];
      r = Math.min(r, al * 0.48, bl * 0.48);
      if (r < 0.004) { out.push(new THREE.Vector2(p[0], p[1])); continue; }
      var sx = p[0] - ax * r, sy = p[1] - ay * r;
      var ex = p[0] + bx * r, ey = p[1] + by * r;
      for (var k = 0; k <= S; k++) {
        var t = k / S, it = 1 - t;
        out.push(new THREE.Vector2(it * it * sx + 2 * it * t * p[0] + t * t * ex,
                                   it * it * sy + 2 * it * t * p[1] + t * t * ey));
      }
    }
    return out;
  }

  function shapeFromPts(pts) {
    var s = new THREE.Shape();
    s.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) s.lineTo(pts[i].x, pts[i].y);
    s.closePath();
    return s;
  }

  function rot2(x, y, k) {
    for (var i = 0; i < k; i++) { var t = x; x = y; y = -t; }
    return [x, y];
  }

  /* 水平板：底面 y=0，总高 H，上下面都有倒角 */
  function extrude(shape, H, bevel, segs) {
    var b = Math.min(bevel || 0, H * 0.34);
    var g = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(H - 2 * b, 0.002),
      bevelEnabled: b > 0.0005,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: segs || 1,
      curveSegments: 20,
      steps: 1
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, b, 0);
    g.computeVertexNormals();
    return g;
  }

  /* ---------------- 基板 ---------------- */
  var SUB_W = 20, SUB_R = 2.6, SUB_NOTCH = 1.25;

  function substrateShape(expand) {
    var e = expand || 0;
    var w = SUB_W + e, r = SUB_R + e, n = SUB_NOTCH - e;
    var nt = CFG.geo.notchTopX, nb = CFG.geo.notchBotX;
    var s = new THREE.Shape();
    s.moveTo(-w + r, -w);
    s.lineTo(nb - n, -w);
    s.absarc(nb, -w, n, Math.PI, 0, true);
    s.lineTo(w - r, -w);
    s.absarc(w - r, -w + r, r, -Math.PI / 2, 0, false);
    s.lineTo(w, w - r);
    s.absarc(w - r, w - r, r, 0, Math.PI / 2, false);
    s.lineTo(nt + n, w);
    s.absarc(nt, w, n, 0, Math.PI, true);
    s.lineTo(-w + r, w);
    s.absarc(-w + r, w - r, r, Math.PI / 2, Math.PI, false);
    s.lineTo(-w, -w + r);
    s.absarc(-w + r, -w + r, r, Math.PI, Math.PI * 1.5, false);
    return s;
  }

  /* ---------------- 顶盖 ----------------
     一整块连续的金属：中央板面 + 四条边中点的键 + 四角的厚支耳，
     全部由同一条外轮廓挤压出来，因此顶面是完整平面，不存在“贴上去的凸台”。 */
  function lidOutlineShape() {
    var T = CFG.geo.lidCor;      /* 18.72 支耳外沿 */
    var B = CFG.geo.lidBody;     /* 14.20 板面半宽 */
    var A = CFG.geo.lidArm - 0.05; /* 12.20 支耳沿边的起点 */
    var K = CFG.geo.lidKey;      /* 1.70 键半宽 */
    var O = CFG.geo.lidKeyOut;   /* 18.42 键外沿 */

    var P = [
      [T, -T], [T, -A], [B, -A], [B, -K], [O, -K], [O, K], [B, K], [B, A], [T, A],
      [T, T], [A, T], [A, B], [K, B], [K, O], [-K, O], [-K, B], [-A, B], [-A, T],
      [-T, T], [-T, A], [-B, A], [-B, K], [-O, K], [-O, -K], [-B, -K], [-B, -A],
      [-T, -A], [-T, -T], [-A, -T], [-A, -B], [-K, -B], [-K, -O], [K, -O], [K, -B], [A, -B], [A, -T]
    ];
    var R = [
      2.9, 0.35, 0.35, 0.35, 0.55, 0.55, 0.35, 0.35, 0.35,
      2.9, 0.55, 0.35, 0.55, 0.45, 0.45, 0.55, 0.35, 0.55,
      2.9, 0.35, 0.35, 0.35, 0.55, 0.55, 0.35, 0.35, 0.35,
      2.9, 0.55, 0.35, 0.55, 0.45, 0.45, 0.55, 0.35, 0.55
    ];
    return shapeFromPts(roundPoly(P, R, 5));
  }

  /* ---------------- 构建 ---------------- */
  RYZEN.Geo = {
    build: function (M) {
      var G = CFG.geo;
      var parts = [];
      var root = new THREE.Group();

      function part(def) {
        parts.push(def);
        root.add(def.group);
        return def;
      }

      /* ===== 06 基板 ===== */
      var substrate = new THREE.Group();
      var TOP = G.subThick;

      var body = new THREE.Mesh(extrude(substrateShape(0), TOP, G.subBevel, 1), [M.pcb, M.pcbSide]);
      body.position.y = 0;
      substrate.add(body);

      /* 侧壁夹层：一圈很薄的深色玻纤线，压掉塑料托盘感 */
      var core = new THREE.Mesh(extrude(substrateShape(0.03), 0.16, 0), M.pcbCore);
      core.position.y = TOP * 0.45;
      substrate.add(core);

      /* 板面外沿压边（深色，0.35） */
      var rimShape = substrateShape(0);
      rimShape.holes.push(substrateShape(-0.38));
      var rim = new THREE.Mesh(extrude(rimShape, 0.008, 0), M.pcbRim);
      rim.position.y = TOP - 0.004;
      substrate.add(rim);

      /* 缺口镀金内壁 */
      (function () {
        var mat = M.goldInner;
        var geo = new THREE.CylinderGeometry(SUB_NOTCH + 0.05, SUB_NOTCH - 0.02, TOP, 26, 1, true, 0, Math.PI);
        var a = new THREE.Mesh(geo, mat);
        a.rotation.y = -Math.PI / 2;
        a.position.set(G.notchTopX, TOP / 2, -SUB_W);
        substrate.add(a);
        var b = new THREE.Mesh(geo, mat);
        b.rotation.y = Math.PI / 2;
        b.position.set(G.notchBotX, TOP / 2, SUB_W);
        substrate.add(b);
      })();

      /* 背面 LGA（俯视看不到，翻过来才可见） */
      (function () {
        var list = [], span = 15.4, pitch = 0.8;
        var steps = Math.floor((span * 2) / pitch);
        for (var i = 0; i <= steps; i++) {
          for (var j = 0; j <= steps; j++) {
            var x = -span + i * pitch, z = -span + j * pitch;
            if (Math.abs(z) < 0.65) continue;
            list.push([x, z]);
          }
        }
        var im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.50, 0.16, 0.50), M.gold, list.length);
        var m4 = new THREE.Matrix4();
        for (var k = 0; k < list.length; k++) {
          m4.makeTranslation(list[k][0], -0.075, list[k][1]);
          im.setMatrixAt(k, m4);
        }
        im.instanceMatrix.needsUpdate = true;
        substrate.add(im);
      })();

      /* ===== 焊盘 ===== */
      (function () {
        var bigGeo = extrude(T.roundRectShape(G.padBigW, G.padBigH, 0.12), G.padThick, 0.008, 1);
        var smGeo = extrude(T.roundRectShape(G.padSmW, G.padSmH, 0.07), G.padThick, 0.006, 1);
        var ringBigGeo = (function () {
          var s = T.roundRectShape(G.padBigW + G.padRing * 2, G.padBigH + G.padRing * 2, 0.16);
          s.holes.push(T.roundRectShape(G.padBigW + 0.02, G.padBigH + 0.02, 0.12));
          return extrude(s, 0.012, 0);
        })();
        var ringSmGeo = (function () {
          var s = T.roundRectShape(G.padSmW + G.padRing * 2, G.padSmH + G.padRing * 2, 0.1);
          s.holes.push(T.roundRectShape(G.padSmW + 0.02, G.padSmH + 0.02, 0.07));
          return extrude(s, 0.012, 0);
        })();

        var clusters = [
          [-16.70, -7.60], [-16.70, 7.60], [16.70, -7.60], [16.70, 7.60],
          [-5.60, -16.55], [5.60, -16.55]
        ];
        var bigs = [], sms = [], rings = [];
        var pitchX = G.padPitchX, pitchY = G.padPitchY;

        clusters.forEach(function (c) {
          /* 阻焊开窗：比焊盘阵列略大，颜色比板面稍深 */
          var openW = 4 * pitchX + 0.25, openH = 4 * pitchY + 0.25;
          var open = new THREE.Mesh(new THREE.PlaneGeometry(openW, openH), M.pcbPocket);
          open.rotation.x = -Math.PI / 2;
          open.position.set(c[0], TOP + 0.004, -c[1]);
          substrate.add(open);

          for (var gx = 0; gx < 4; gx++) {
            for (var gy = 0; gy < 4; gy++) {
              var bx = c[0] + (gx - 1.5) * pitchX - 0.22;
              var by = c[1] + (gy - 1.5) * pitchY;
              var sx = bx + G.padBigW / 2 + 0.14 + G.padSmW / 2;
              bigs.push([bx, by]);
              sms.push([sx, by]);
              rings.push([bx, by, 0]);
              rings.push([sx, by, 1]);
            }
          }
        });

        function inst(geo, mat, arr, y, sx, sz) {
          var im = new THREE.InstancedMesh(geo, mat, arr.length);
          var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
          for (var i = 0; i < arr.length; i++) {
            p.set(arr[i][0], y, -arr[i][1]);
            m4.compose(p, q, s);
            im.setMatrixAt(i, m4);
          }
          im.instanceMatrix.needsUpdate = true;
          return im;
        }

        substrate.add(inst(ringBigGeo, M.padRing, rings.filter(function (r) { return r[2] === 0; }), TOP + 0.006));
        substrate.add(inst(ringSmGeo, M.padRing, rings.filter(function (r) { return r[2] === 1; }), TOP + 0.006));
        substrate.add(inst(bigGeo, M.pad, bigs, TOP + 0.010));
        substrate.add(inst(smGeo, M.pad, sms, TOP + 0.010));
      })();

      /* 左上角金三角（pin1） */
      (function () {
        var s = new THREE.Shape();
        s.moveTo(-19.45, 19.45);
        s.lineTo(-15.85, 19.45);
        s.lineTo(-19.45, 15.85);
        s.closePath();
        var m = new THREE.Mesh(extrude(s, 0.012, 0.004, 1), M.goldInner);
        m.position.y = TOP + 0.002;
        substrate.add(m);
      })();

      part({
        id: 'substrate', no: '06', name: 'LGA 1718 基板', en: 'ORGANIC SUBSTRATE',
        spec: '40 × 40mm 有机基板，1718 个镀金触点。正面缺口环带上左右各两组、下边两组镀金焊盘，上边只留对位缺口；左上角为对位金三角。',
        group: substrate, home: { x: 0, y: -TOP, z: 0 }, h: TOP,
        ex: { x: 0, y: 0, z: 0 },
        mats: [M.pcb, M.pcbSide, M.pcbCore, M.pcbRim, M.pcbPocket, M.gold, M.goldInner, M.pad, M.padRing]
      });

      /* ===== 04 3D V-Cache ===== */
      var cache = new THREE.Group();
      cache.add(new THREE.Mesh(extrude(rrect(G.cacheW, G.cacheH, 0.18), 0.55, 0.05, 1), M.cache));
      part({
        id: 'cache', no: '04', name: '3D V-Cache', en: '64MB SRAM',
        spec: '台积电 SoIC 混合键合，64MB SRAM 直接键合在 CCD 下方。这是 9800X3D 相对 7800X3D 最关键的改动：缓存移到计算核心下面，散热路径不再被缓存挡住。',
        group: cache, home: { x: -6.6, y: 0, z: 0 }, h: 0.55,
        ex: { x: 0, y: 8.0, z: 0 },
        mats: [M.cache]
      });

      /* ===== 03 CCD ===== */
      var ccd = new THREE.Group();
      ccd.add(new THREE.Mesh(extrude(rrect(G.ccdW, G.ccdH, 0.22), 0.90, 0.06, 1), M.ccd));
      part({
        id: 'ccd', no: '03', name: 'CCD · 计算核心', en: 'ZEN 5 COMPUTE DIE',
        spec: '台积电 N4 工艺。8 核 16 线程，最高加速 5.2GHz，L2 8×1MB，L3 32MB。缓存下移后 CCD 背面直接贴着顶盖，这也是这代 X3D 能维持高频率的原因。',
        group: ccd, home: { x: -6.6, y: 0.55, z: 0 }, h: 0.9,
        ex: { x: 0, y: 14.0, z: 0 },
        mats: [M.ccd]
      });

      /* ===== 05 IOD ===== */
      var iod = new THREE.Group();
      iod.add(new THREE.Mesh(extrude(rrect(G.iodW, G.iodH, 0.25), 0.85, 0.06, 1), M.iod));
      part({
        id: 'iod', no: '05', name: 'IOD · 输入输出核心', en: 'I/O DIE',
        spec: '台积电 N6 工艺。双通道 DDR5、28 条 PCIe 5.0 通道、2 CU 核显。通过 Infinity Fabric 与 CCD 互连。',
        group: iod, home: { x: 6.4, y: 0, z: 0 }, h: 0.85,
        ex: { x: 0, y: 8.0, z: 0 },
        mats: [M.iod]
      });

      /* ===== 02 钎焊层 ===== */
      var tim = new THREE.Group();
      tim.add(new THREE.Mesh(extrude(rrect(25.6, 11.8, 0.45), 0.22, 0.02, 1), M.solder));
      part({
        id: 'tim', no: '02', name: '钎焊层', en: 'SOLDER TIM',
        spec: '铟基钎焊料，取代硅脂。9800X3D 的顶盖能做得更薄，正是因为中间不再额外叠一层 64MB 缓存。',
        group: tim, home: { x: 0.4, y: 1.45, z: 0 }, h: 0.22,
        ex: { x: 0, y: 22.0, z: -7 },
        mats: [M.solder]
      });

      /* ===== 01 顶盖 ===== */
      var ihs = new THREE.Group();
      var lid = new THREE.Mesh(extrude(lidOutlineShape(), G.lidH, 0.18, 2), [M.ihs, M.ihsSide]);
      lid.name = 'plate';
      ihs.add(lid);

      part({
        id: 'ihs', no: '01', name: '顶盖 · IHS', en: 'INTEGRATED HEAT SPREADER',
        spec: '镀镍铜质散热盖，28.4 × 28.4 × 2.95mm。四角为 L 形厚支耳、四条边中点各一条小键，顶面比板面高 0.12mm——就是照片里那道细接缝。',
        group: ihs, home: { x: 0, y: 0.02, z: 0 }, h: G.lidH,
        ex: { x: 0, y: 30.0, z: -12 },
        mats: [M.ihs, M.ihsPlain, M.ihsSide]
      });

      /* 归位 */
      parts.forEach(function (p) {
        p.group.position.set(p.home.x, p.home.y, p.home.z);
        p.group.traverse(function (o) { o.userData.partId = p.id; });
      });

      return { root: root, parts: parts };
    }
  };
})(window);

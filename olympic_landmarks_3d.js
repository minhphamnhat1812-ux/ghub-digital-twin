/**
 * Vinhomes Olympic — Procedural Three.js 3D Stadiums, Landmarks, Trees & Fountains
 * Faithful port of G-Hub GeoStage (gh-models) for MapLibre Custom Layer
 */
(function (global) {
  'use strict';

  function createFacadeTex(variant) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 64);
    if (variant === 'warm') {
      grad.addColorStop(0, '#5a636e');
      grad.addColorStop(1, '#363d47');
    } else {
      grad.addColorStop(0, '#34495a');
      grad.addColorStop(1, '#5a6f7c');
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#c8d4de';
    g.fillRect(0, 0, 4, 64);
    g.fillStyle = 'rgba(220,232,242,0.55)';
    g.fillRect(0, 0, 64, 3);
    g.fillStyle = 'rgba(255,214,150,0.32)';
    g.fillRect(4, 38, 60, 22);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function ovalMetrics(r, h) {
    const Rr = r * 1.035;
    const px = (2 * Rr) / 1024;
    const hw = 80 * px, hl = 130 * px;
    const hole = { hw: 150 * px, hl: 210 * px };
    const bowl = {
      n: 2.6,
      a0: hw + 9,
      b0: hl + 9,
      a1: Math.min(hole.hw * 2.15, r * 0.9),
      b1: Math.min(hole.hl * 2, r * 0.92),
      z0: 3,
      z1: h * 0.8
    };
    const zAt = t => bowl.z0 + (bowl.z1 - bowl.z0) * (0.25 * t + 0.75 * Math.pow(t, 1.45));
    const sOf = (x, y) => {
      let lo = 0, hi = 1;
      for (let i = 0; i < 18; i++) {
        const m = (lo + hi) * 0.5;
        const a = bowl.a0 + (bowl.a1 - bowl.a0) * m;
        const b = bowl.b0 + (bowl.b1 - bowl.b0) * m;
        if (Math.pow(Math.abs(x) / a, bowl.n) + Math.pow(Math.abs(y) / b, bowl.n) > 1) lo = m;
        else hi = m;
      }
      return hi;
    };
    return { Rr, hole, hw, hl, zp: 1, bowl, zAt, sOf };
  }

  function buildPitchAndBowl(r, h, roofZAt) {
    const m = ovalMetrics(r, h);
    const { bowl } = m;
    const grp = new THREE.Group();
    const pos = [], col = [];
    const c = new THREE.Color();
    const pushQuad = (pts, hex) => {
      c.set(hex);
      for (const idx of [0, 1, 2, 0, 2, 3]) {
        pos.push(pts[idx][0], pts[idx][1], pts[idx][2]);
        col.push(c.r, c.g, c.b);
      }
    };
    const ptAt = (ang, t, z) => {
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const a = bowl.a0 + (bowl.a1 - bowl.a0) * t;
      const b = bowl.b0 + (bowl.b1 - bowl.b0) * t;
      return [
        a * Math.sign(ca) * Math.pow(Math.abs(ca), 2 / bowl.n),
        b * Math.sign(sa) * Math.pow(Math.abs(sa), 2 / bowl.n),
        z
      ];
    };
    const isConcourse = tIdx => tIdx === 11 || tIdx === 22;
    const SEG = 192;
    for (let tIdx = 0; tIdx < 33; tIdx++) {
      const t0 = tIdx / 33, t1 = (tIdx + 1) / 33;
      const z0 = m.zAt(t0), z1 = m.zAt(t1);
      for (let sIdx = 0; sIdx < SEG; sIdx++) {
        const a0 = (sIdx / SEG) * Math.PI * 2;
        const a1 = ((sIdx + 1) / SEG) * Math.PI * 2;
        const aisle = (sIdx + (tIdx > 11 && tIdx < 22 ? 4 : 0)) % 8 === 0;
        const seatHex = isConcourse(tIdx) ? '#5b1d1f' : aisle ? '#efe3cf' : (tIdx % 2 ? '#d8262c' : '#e63a36');
        const riserHex = aisle ? '#cdbfa8' : isConcourse(tIdx + 1) ? '#3f1213' : '#9d1a1f';
        pushQuad([ptAt(a0, t0, z0), ptAt(a1, t0, z0), ptAt(a1, t1, z0), ptAt(a0, t1, z0)], seatHex);
        pushQuad([ptAt(a0, t1, z0), ptAt(a1, t1, z0), ptAt(a1, t1, z1), ptAt(a0, t1, z1)], riserHex);
      }
    }
    for (let sIdx = 0; sIdx < SEG; sIdx++) {
      const a0 = (sIdx / SEG) * Math.PI * 2;
      const a1 = ((sIdx + 1) / SEG) * Math.PI * 2;
      const p0 = ptAt(a0, 1, bowl.z1), p1 = ptAt(a1, 1, bowl.z1);
      pushQuad([p0, p1, [p1[0], p1[1], roofZAt(p1[0], p1[1]) - 0.5], [p0[0], p0[1], roofZAt(p0[0], p0[1]) - 0.5]], '#4a3a2a');
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    grp.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));

    // Striped FIFA Grass Pitch
    const pc = document.createElement('canvas');
    pc.width = 512; pc.height = 832;
    const pg = pc.getContext('2d');
    for (let i = 0; i < 12; i++) {
      pg.fillStyle = i % 2 ? '#3f8f3a' : '#4aa043';
      pg.fillRect(0, i * (pc.height / 12), pc.width, pc.height / 12 + 1);
    }
    pg.strokeStyle = 'rgba(255,255,255,0.92)';
    pg.lineWidth = 4;
    const pw = pc.width - 28, ph = pc.height - 28;
    pg.strokeRect(14, 14, pw, ph);
    pg.beginPath(); pg.moveTo(14, pc.height / 2); pg.lineTo(14 + pw, pc.height / 2); pg.stroke();
    pg.beginPath(); pg.arc(pc.width / 2, pc.height / 2, ph * 0.087, 0, Math.PI * 2); pg.stroke();
    for (const sgn of [-1, 1]) {
      const y0 = sgn < 0 ? 14 : 14 + ph;
      pg.strokeRect(pc.width / 2 - pw * 0.295, sgn < 0 ? y0 : y0 - ph * 0.157, pw * 0.59, ph * 0.157);
      pg.strokeRect(pc.width / 2 - pw * 0.135, sgn < 0 ? y0 : y0 - ph * 0.052, pw * 0.27, ph * 0.052);
    }
    const pTex = new THREE.CanvasTexture(pc);
    pTex.colorSpace = THREE.SRGBColorSpace;
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(2 * m.hw, 2 * m.hl), new THREE.MeshLambertMaterial({ map: pTex, side: THREE.DoubleSide }));
    pitch.position.z = m.zp + 0.1;
    grp.add(pitch);
    return grp;
  }

  function buildDrumStadium(spec) {
    const r = spec.r || 165.3;
    const h = spec.h || 82;
    const gates = spec.gates || [33, 123, 213, 303];
    const main = spec.main ?? 123;
    const grp = new THREE.Group();

    const flare = t => (t < 0.08 ? 0.975 : t < 0.6 ? 0.97 : 0.97 + 0.065 * Math.pow((t - 0.6) / 0.4, 1.6));
    const lathePts = Array.from({ length: 41 }, (_, i) => new THREE.Vector2(r * flare(i / 40), h * (i / 40)));

    // Dong Son Bronze Wall Texture
    const c = document.createElement('canvas');
    c.width = 512; c.height = 1024;
    const g = c.getContext('2d');
    const band = (a, b) => [1024 * (1 - b), 1024 * (b - a)];
    const mg = g.createLinearGradient(0, 0, 0, 1024);
    mg.addColorStop(0, '#e8c788'); mg.addColorStop(0.4, '#c89452'); mg.addColorStop(1, '#a87038');
    g.fillStyle = mg; g.fillRect(0, 0, 512, 1024);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = 'rgba(60,35,15,0.48)'; g.fillRect(i * 42.7, 50, 12, 890);
      g.fillStyle = 'rgba(255,236,190,0.38)'; g.fillRect(i * 42.7 + 14, 50, 5, 890);
    }
    const [cy, ch] = band(0.64, 0.95);
    const cg = g.createLinearGradient(0, cy, 0, cy + ch);
    cg.addColorStop(0, '#f3e2bc'); cg.addColorStop(1, '#c9a46a');
    g.fillStyle = cg; g.fillRect(0, cy, 512, ch);
    g.fillStyle = 'rgba(255,255,255,0.24)';
    for (let i = 0; i < 8; i++) g.fillRect(i * 64 + 6, cy, 20, ch);
    const [fy, fh] = band(0.55, 0.63);
    g.fillStyle = '#4a2f17'; g.fillRect(0, fy, 512, fh);
    g.strokeStyle = '#d9b06a'; g.lineWidth = 5;
    g.beginPath();
    for (let i = 0; i <= 16; i++) g.lineTo(i * 32, i % 2 ? fy + 12 : fy + 34);
    g.stroke();
    for (let i = 0; i < 8; i++) {
      g.beginPath(); g.arc(32 + i * 64, fy + fh * 0.65, fh * 0.2, 0, Math.PI * 2); g.stroke();
    }
    const [ly, lh] = band(0, 0.1);
    g.fillStyle = '#e2c189'; g.fillRect(0, ly, 512, lh);
    for (let i = 0; i < 4; i++) {
      const x = i * 128 + 10;
      g.fillStyle = '#2b2118';
      g.beginPath(); g.moveTo(x, ly + lh); g.lineTo(x + 54, ly + lh * 0.12); g.lineTo(x + 108, ly + lh); g.fill();
    }
    const wallTex = new THREE.CanvasTexture(c);
    wallTex.colorSpace = THREE.SRGBColorSpace;
    wallTex.wrapS = THREE.RepeatWrapping;
    wallTex.repeat.set(Math.round((2 * Math.PI * r) / 27), 1);
    grp.add(new THREE.Mesh(new THREE.LatheGeometry(lathePts, 144).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ map: wallTex, side: THREE.DoubleSide })));

    // Instanced Exterior Louvers
    const n0 = 0.6;
    const ribTs = Array.from({ length: 11 }, (_, i) => n0 + ((0.985 - n0) * i) / 10);
    const ribShape = new THREE.Shape([
      ...ribTs.map(t => new THREE.Vector2(r * flare(t) - 0.2, h * t)),
      ...ribTs.slice().reverse().map(t => new THREE.Vector2(r * flare(t) + 1.6, h * t))
    ]);
    const ribGeo = new THREE.ExtrudeGeometry(ribShape, { depth: 0.45, bevelEnabled: false }).translate(0, 0, -0.225).rotateX(Math.PI / 2);
    const ribCount = Math.round((2 * Math.PI * r) / 3.8);
    const ribs = new THREE.InstancedMesh(ribGeo, new THREE.MeshLambertMaterial({ color: 0xb07a3c }), ribCount);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < ribCount; i++) ribs.setMatrixAt(i, m4.makeRotationZ((i * 2 * Math.PI) / ribCount));
    ribs.instanceMatrix.needsUpdate = true;
    grp.add(ribs);

    // 4 Entrance Gate Pylons
    const deg = Math.PI / 180, arcW = 40 / r;
    const gateMat = new THREE.MeshLambertMaterial({ color: 0x4a2f17, side: THREE.DoubleSide });
    for (const gd of gates) {
      const cyl = new THREE.CylinderGeometry(r * 0.972 + 0.8, r * 0.972 + 0.8, h * 0.47, 12, 1, true, (gd + 90) * deg - arcW / 2, arcW);
      cyl.rotateX(Math.PI / 2).translate(0, 0, h * 0.335);
      grp.add(new THREE.Mesh(cyl, gateMat));
    }

    // Main Entrance Ramp & Reflecting Pool
    if (main != null) {
      const rad = main * deg, cs = Math.cos(rad), sn = Math.sin(rad);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(70, Math.hypot(36, h * 0.1), 1.4), new THREE.MeshLambertMaterial({ color: 0xf1ebd9 }));
      ramp.rotation.order = 'ZXY';
      ramp.rotation.z = rad - Math.PI / 2;
      ramp.rotation.x = -Math.atan2(h * 0.1, 36);
      const rp = r * 0.975 + 18;
      ramp.position.set(cs * rp, sn * rp, h * 0.05);
      grp.add(ramp);

      const poolAt = spec.poolAt ?? (r + r * 0.57);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 48).scale(30, 16, 1).rotateZ(rad).translate(cs * poolAt, sn * poolAt, 0.5), new THREE.MeshLambertMaterial({ color: 0x5aa8d6, side: THREE.DoubleSide }));
      grp.add(pool);
    }

    // Sun-Ray Roof with Central Superellipse Oculus
    const rc = document.createElement('canvas');
    rc.width = rc.height = 1024;
    const rg = rc.getContext('2d');
    const rGrad = rg.createRadialGradient(410, 360, 40, 512, 512, 512);
    rGrad.addColorStop(0, '#f2d79c'); rGrad.addColorStop(0.55, '#ddb36a'); rGrad.addColorStop(0.92, '#c08a3e'); rGrad.addColorStop(1, '#f1e0b8');
    rg.fillStyle = rGrad;
    rg.beginPath(); rg.arc(512, 512, 512, 0, Math.PI * 2); rg.fill();
    rg.strokeStyle = 'rgba(255,240,205,0.24)'; rg.lineWidth = 2;
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      rg.beginPath(); rg.moveTo(512 + Math.cos(a) * 200, 512 + Math.sin(a) * 200);
      rg.lineTo(512 + Math.cos(a) * 500, 512 + Math.sin(a) * 500); rg.stroke();
    }
    const roofTex = new THREE.CanvasTexture(rc);
    roofTex.colorSpace = THREE.SRGBColorSpace;
    const kR = r * flare(1), domeH = h * 0.09;
    const roofZAt = (x, y) => h + domeH * (1 - (x * x + y * y) / (kR * kR));
    const { hole } = ovalMetrics(r, h);
    const angs = [];
    for (let i = 0; i < 144; i++) angs.push((i / 144) * Math.PI * 2);
    const corner = Math.atan2(hole.hl, hole.hw);
    angs.push(corner, Math.PI - corner, Math.PI + corner, Math.PI * 2 - corner);
    angs.sort((a, b) => a - b);
    const rPos = [], rUv = [], rIdx = [];
    for (const a of angs) {
      const ca = Math.cos(a), sa = Math.sin(a);
      const rIn = Math.min(hole.hw / Math.max(1e-6, Math.abs(ca)), hole.hl / Math.max(1e-6, Math.abs(sa)));
      for (let j = 0; j <= 12; j++) {
        const rad = rIn + (kR - rIn) * (j / 12);
        const x = ca * rad, y = sa * rad;
        rPos.push(x, y, roofZAt(x, y));
        rUv.push((x + kR) / (2 * kR), (y + kR) / (2 * kR));
      }
    }
    for (let i = 0; i < angs.length; i++) {
      for (let j = 0; j < 12; j++) {
        const a = i * 13 + j, b = ((i + 1) % angs.length) * 13 + j;
        rIdx.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
    rGeo.setIndex(rIdx);
    rGeo.computeVertexNormals();
    grp.add(new THREE.Mesh(rGeo, new THREE.MeshLambertMaterial({ map: roofTex, side: THREE.DoubleSide })));

    grp.add(buildPitchAndBowl(r, h, roofZAt));

    // Curved "VINFAST / TRỐNG ĐỒNG" Roof Banners
    const bc = document.createElement('canvas');
    bc.width = 1024; bc.height = 230;
    const bg = bc.getContext('2d');
    bg.textAlign = 'center'; bg.textBaseline = 'middle'; bg.lineJoin = 'round';
    const drawLbl = (txt, y, sz) => {
      bg.font = `900 ${sz}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      bg.lineWidth = sz * 0.16; bg.strokeStyle = 'rgba(70,32,10,0.9)'; bg.strokeText(txt, 512, y);
      bg.fillStyle = '#ffffff'; bg.fillText(txt, 512, y);
    };
    drawLbl('VINFAST', 60, 95); drawLbl('TRỐNG ĐỒNG', 165, 100);
    const bTex = new THREE.CanvasTexture(bc);
    bTex.colorSpace = THREE.SRGBColorSpace;
    const bw = hole.hw * 3.1, bh = (230 / 1024) * bw, by = (hole.hl + kR) * 0.5 + 2;
    const bMat = new THREE.MeshBasicMaterial({ map: bTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 });
    for (const sgn of [1, -1]) {
      const plane = new THREE.PlaneGeometry(bw, bh, 36, 6);
      if (sgn > 0) plane.rotateZ(Math.PI);
      plane.translate(0, sgn * by, 0);
      const pa = plane.getAttribute('position');
      for (let i = 0; i < pa.count; i++) pa.setZ(i, roofZAt(pa.getX(i), pa.getY(i)) + 0.6);
      grp.add(new THREE.Mesh(plane, bMat));
    }

    // Twin Scoreboard Roof Panels
    const pxS = (kR * 2) / 1024;
    const sbMat = new THREE.MeshLambertMaterial({ color: 0xe9c983 });
    for (const sgn of [-1, 1]) {
      const sb = new THREE.Mesh(new THREE.BoxGeometry(150 * pxS * 0.95, 480 * pxS, 2.5), sbMat);
      sb.position.set(sgn * (150 * pxS + 75 * pxS + 2), 0, h + domeH * 0.75 + 1.6);
      sb.rotation.y = sgn * 0.05;
      grp.add(sb);
    }

    return grp;
  }

  function buildBowlStadium(spec) {
    const r = spec.r || 112, rIn = spec.rIn || 55, h = spec.h || 34;
    const grp = new THREE.Group();
    const dc = document.createElement('canvas');
    dc.width = 256; dc.height = 128;
    const dg = dc.getContext('2d');
    dg.fillStyle = '#f3f4f2'; dg.fillRect(0, 0, 256, 128);
    dg.fillStyle = '#2d3a4a';
    for (let x = 0; x < 8; x++) for (let y = 0; y < 4; y++) {
      const cx = x * 32 + (y % 2) * 16, cy = 16 + y * 30;
      dg.beginPath(); dg.moveTo(cx, cy - 10); dg.lineTo(cx + 9, cy); dg.lineTo(cx, cy + 10); dg.lineTo(cx - 9, cy); dg.fill();
    }
    const wallTex = new THREE.CanvasTexture(dc);
    wallTex.colorSpace = THREE.SRGBColorSpace;
    wallTex.wrapS = THREE.RepeatWrapping;
    wallTex.repeat.set(Math.round((2 * Math.PI * r) / 30), 1);

    grp.add(new THREE.Mesh(
      new THREE.LatheGeometry([new THREE.Vector2(r * 0.97, 0), new THREE.Vector2(r, h * 0.8), new THREE.Vector2(r * 0.985, h)], 72).rotateX(Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: wallTex, side: THREE.DoubleSide })
    ));

    // Stepped Blue Bowl
    const bc = document.createElement('canvas');
    bc.width = 512; bc.height = 64;
    const bg = bc.getContext('2d');
    for (let i = 0; i < 32; i++) { bg.fillStyle = i % 2 ? '#5fb3ec' : '#4ea4e2'; bg.fillRect(0, i * 2, 512, 2); }
    bg.fillStyle = '#d6e6f2'; bg.fillRect(0, 30, 512, 3);
    const bTex = new THREE.CanvasTexture(bc);
    bTex.colorSpace = THREE.SRGBColorSpace;
    grp.add(new THREE.Mesh(
      new THREE.LatheGeometry([new THREE.Vector2(rIn + 2, 1.5), new THREE.Vector2(r * 0.985, h)], 72).rotateX(Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: bTex, side: THREE.DoubleSide })
    ));

    // Track & Pitch
    const track = new THREE.Mesh(new THREE.CircleGeometry(rIn + 2, 48), new THREE.MeshLambertMaterial({ color: 0xdc8252, side: THREE.DoubleSide }));
    track.position.z = 0.8;
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(rIn * 1.05, rIn * 1.45), new THREE.MeshLambertMaterial({ color: 0x4f9f3f, side: THREE.DoubleSide }));
    pitch.position.z = 1.05;
    grp.add(track, pitch);

    // Twin Canopy Roofs
    const cMat = new THREE.MeshLambertMaterial({ color: 0xf7f8f6, side: THREE.DoubleSide });
    const pMat = new THREE.MeshLambertMaterial({ color: 0xd9dce1 });
    const cw = r * 0.3, cl = r * 0.77;
    for (const sgn of [-1, 1]) {
      const can = new THREE.Mesh(new THREE.BoxGeometry(cw, cl, 0.9), cMat);
      can.position.set(sgn * (r * 0.985 - cw / 2 + 2), 0, h * 1.1);
      can.rotation.y = -sgn * 0.1;
      grp.add(can);
      for (let i = -2; i <= 2; i++) {
        const mast = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, h * 0.16), pMat);
        mast.position.set(r * 0.985 * sgn, (i * cl) / 4.6, h * 1.04);
        grp.add(mast);
      }
    }
    grp.scale.set(1, 1.29, 1);
    return grp;
  }

  function buildEggOrShell(spec, isEgg) {
    const r = spec.r || 65, h = spec.h || 28, baseH = h * 0.16;
    const grp = new THREE.Group();
    const facTex = createFacadeTex('cool');
    facTex.repeat.set(Math.round((2 * Math.PI * r) / 8), 1);

    const domeGeo = new THREE.SphereGeometry(r, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
    const wallGeo = new THREE.CylinderGeometry(r * 0.96, r * 0.96, baseH, 48, 1, true).rotateX(Math.PI / 2).translate(0, 0, baseH / 2);
    if (isEgg) {
      const deform = (geo, zScale, zOff) => {
        const p = geo.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const yf = p.getY(i) / r;
          p.setX(i, p.getX(i) * (1 - 0.28 * Math.max(0, yf)));
          p.setY(i, p.getY(i) * 1.22);
          p.setZ(i, p.getZ(i) * zScale + zOff);
        }
        geo.computeVertexNormals();
      };
      deform(domeGeo, (h - baseH) / r, baseH);
      deform(wallGeo, 1, 0);
      grp.add(new THREE.Mesh(domeGeo, new THREE.MeshLambertMaterial({ color: 0xeef3f7, side: THREE.DoubleSide })));
      grp.add(new THREE.Mesh(wallGeo, new THREE.MeshLambertMaterial({ map: facTex, side: THREE.DoubleSide })));
      if (spec.ribs) {
        const spine = new THREE.SphereGeometry(r, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
        const sp = spine.getAttribute('position');
        for (let i = 0; i < sp.count; i++) {
          sp.setX(i, sp.getX(i) * 0.17);
          sp.setY(i, sp.getY(i) * 1.12);
          sp.setZ(i, sp.getZ(i) * ((h - baseH) / r) * 1.03 + baseH + 0.8);
        }
        spine.computeVertexNormals();
        grp.add(new THREE.Mesh(spine, new THREE.MeshLambertMaterial({ color: 0x3d86c6, side: THREE.DoubleSide })));
      }
    } else {
      domeGeo.scale(1.12, 0.92, (h - baseH) / r).translate(0, 0, baseH);
      grp.add(new THREE.Mesh(domeGeo, new THREE.MeshLambertMaterial({ color: 0xeef3f7, side: THREE.DoubleSide })));
      grp.add(new THREE.Mesh(wallGeo, new THREE.MeshLambertMaterial({ map: facTex, side: THREE.DoubleSide })));
    }
    if (spec.a) grp.rotation.z = (spec.a * Math.PI) / 180;
    return grp;
  }

  function buildTerrace(spec) {
    const w = spec.w || 165, d = spec.d || 85, h = spec.h || 32;
    const grp = new THREE.Group();
    const facTex = createFacadeTex('cool');
    const greenMat = new THREE.MeshLambertMaterial({ color: 0x6fa64f });
    const roofMat = new THREE.MeshLambertMaterial({ color: 0xeef2f0 });
    for (let i = 0; i < 4; i++) {
      const lw = w * (1 - i * 0.18), ld = d * (1 - i * 0.14), lh = h / 4;
      const ft = facTex.clone();
      ft.needsUpdate = true;
      ft.repeat.set(Math.max(1, Math.round(lw / 6)), 1);
      const wallM = new THREE.MeshLambertMaterial({ map: ft });
      const box = new THREE.Mesh(new THREE.BoxGeometry(lw, ld, lh), [wallM, wallM, wallM, wallM, i === 3 ? roofMat : greenMat, roofMat]);
      box.position.set(-i * w * 0.06, i * d * 0.04, lh * 0.5 + i * lh);
      grp.add(box);
    }
    if (spec.a) grp.rotation.z = (spec.a * Math.PI) / 180;
    return grp;
  }

  function buildTennisArch(spec) {
    const r = spec.r || 37.8, h = spec.h || 20, rIn = r * 0.42;
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(
      new THREE.LatheGeometry([
        new THREE.Vector2(rIn, 0.5), new THREE.Vector2(r * 0.98, 0.5),
        new THREE.Vector2(r, h * 0.55 * 0.82), new THREE.Vector2(r * 0.97, h * 0.55),
        new THREE.Vector2(rIn + (r - rIn) * 0.35, h * 0.55 * 0.9), new THREE.Vector2(rIn + 2, 3), new THREE.Vector2(rIn, 0.5)
      ], 48).rotateX(Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0xf2f0eb, side: THREE.DoubleSide })
    ));
    const court = new THREE.Mesh(new THREE.PlaneGeometry(rIn * 1.15, rIn * 0.75), new THREE.MeshLambertMaterial({ color: 0x3f9b5a, side: THREE.DoubleSide }));
    court.position.z = 0.8;
    grp.add(court);
    const canMat = new THREE.MeshLambertMaterial({ color: 0xf8f9f6, side: THREE.DoubleSide });
    for (const sgn of [1, -1]) {
      const sh = new THREE.Mesh(new THREE.SphereGeometry(r * 0.9, 24, 8, 0, Math.PI, 0, Math.PI / 5).scale(1, 0.55, 0.4), canMat);
      sh.rotation.z = sgn > 0 ? 0 : Math.PI;
      sh.position.set(0, sgn * r * 0.18, h * 0.45);
      grp.add(sh);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(r * 1.05, 1.6, 8, 40, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 4), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    arch.scale.set(1, 1, (h * 1.6) / (r * 1.05));
    grp.add(arch);
    return grp;
  }

  function buildCourtBox(spec) {
    const w = spec.w || 94.5, d = spec.d || 75.6, h = spec.h || 16, bh = h * 0.55;
    const grp = new THREE.Group();
    const facTex = createFacadeTex('cool');
    facTex.repeat.set(Math.max(1, Math.round(w / 6)), 2);
    const wallM = new THREE.MeshLambertMaterial({ map: facTex });
    const greenM = new THREE.MeshLambertMaterial({ color: 0x35b550 });
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(w, d, bh).translate(0, 0, bh / 2), [wallM, wallM, wallM, wallM, greenM, greenM]));
    const clay = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.5, d * 0.6), new THREE.MeshLambertMaterial({ color: 0xe88c6a, side: THREE.DoubleSide }));
    clay.position.z = bh + 0.3;
    grp.add(clay);
    const frame = new THREE.Shape([new THREE.Vector2(-w / 2, -d / 2), new THREE.Vector2(w / 2, -d / 2), new THREE.Vector2(w / 2, d / 2), new THREE.Vector2(-w / 2, d / 2)]);
    frame.holes.push(new THREE.Path([new THREE.Vector2(-w * 0.46, -d * 0.45), new THREE.Vector2(-w * 0.46, d * 0.45), new THREE.Vector2(w * 0.46, d * 0.45), new THREE.Vector2(w * 0.46, -d * 0.45)]));
    grp.add(new THREE.Mesh(new THREE.ShapeGeometry(frame).translate(0, 0, bh + 0.6), new THREE.MeshLambertMaterial({ color: 0xf4f7f6, side: THREE.DoubleSide })));
    if (spec.a) grp.rotation.z = (spec.a * Math.PI) / 180;
    return grp;
  }

  function buildMoonOrStand(spec, originMetersFn) {
    const grp = new THREE.Group();
    if (spec.type === 'moon' && Array.isArray(spec.ring)) {
      const pts = spec.ring.map(p => originMetersFn(p));
      const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
      if (Array.isArray(spec.inner)) {
        shape.holes.push(new THREE.Path(spec.inner.map(p => new THREE.Vector2(p[0], p[1]))));
      }
      const geo = new THREE.ExtrudeGeometry(shape, { depth: spec.h || 26, bevelEnabled: false });
      grp.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xecf3f8, side: THREE.DoubleSide })));
      return grp;
    }
    const r = spec.r || 100, r2 = spec.r2 || 141, h = spec.h || 18;
    const a0 = ((spec.a0 ?? 216) * Math.PI) / 180, a1 = ((spec.a1 ?? 398) * Math.PI) / 180;
    const span = a1 - a0;
    const pts = [new THREE.Vector2(r, 0.5), new THREE.Vector2(r2, 0.5), new THREE.Vector2(r2, h), new THREE.Vector2(r, h * 0.28), new THREE.Vector2(r, 0.5)];
    const geo = new THREE.LatheGeometry(pts, 40, a0 + Math.PI / 2, span).rotateX(Math.PI / 2);
    grp.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xe8edf2, side: THREE.DoubleSide })));
    return grp;
  }

  function createOlympic3DLayer(map, options) {
    if (!window.THREE || !window.maplibregl) return null;
    const landmarks = options.landmarks || [];
    const trees = options.trees || [];
    const fountains = options.fountains || [];
    const originLngLat = [105.83145, 20.846348];

    let renderer, scene, camera, mc, mScale;
    let fountainJets = [];
    const startTime = performance.now();

    const toMeters = lngLat => {
      const p = maplibregl.MercatorCoordinate.fromLngLat(lngLat, 0);
      return [(p.x - mc.x) / mScale, (mc.y - p.y) / mScale];
    };

    const layer = {
      id: options.id || 'gh-olympic-models',
      type: 'custom',
      renderingMode: '3d',
      onAdd(m, gl) {
        scene = new THREE.Scene();
        camera = new THREE.Camera();
        mc = maplibregl.MercatorCoordinate.fromLngLat(originLngLat, 0);
        mScale = mc.meterInMercatorCoordinateUnits();

        scene.add(new THREE.HemisphereLight(0xffffff, 0x7b8798, 1.15));
        const sun = new THREE.DirectionalLight(0xfff6e8, 0.95);
        sun.position.set(220, -280, 460);
        scene.add(sun);

        // 1. Hero Stadiums & Sports Complex Landmarks
        for (const lm of landmarks) {
          if (!lm || !lm.type || lm.type === 'foot') continue;
          let obj = null;
          if (lm.type === 'drum') obj = buildDrumStadium(lm);
          else if (lm.type === 'bowl') obj = buildBowlStadium(lm);
          else if (lm.type === 'shell') obj = buildEggOrShell(lm, false);
          else if (lm.type === 'egg') obj = buildEggOrShell(lm, true);
          else if (lm.type === 'terrace') obj = buildTerrace(lm);
          else if (lm.type === 'tennisarch') obj = buildTennisArch(lm);
          else if (lm.type === 'courtbox') obj = buildCourtBox(lm);
          else if (lm.type === 'moon' || lm.type === 'crescent' || lm.type === 'stand') obj = buildMoonOrStand(lm, toMeters);

          if (obj && lm.c && lm.type !== 'moon') {
            const [mx, my] = toMeters(lm.c);
            obj.position.set(mx, my, 0);
          }
          if (obj) scene.add(obj);
        }

        // 2. Animated Fountains around Trong Dong Stadium
        if (fountains.length) {
          const jetMat = new THREE.MeshBasicMaterial({ color: 0xe0f4ff, transparent: true, opacity: 0.78 });
          const ringMat = new THREE.MeshBasicMaterial({ color: 0x3ba4f6, side: THREE.DoubleSide });
          for (const ft of fountains) {
            if (!ft.at) continue;
            const [fx, fy] = toMeters(ft.at);
            const r = ft.r || 15;
            const basin = new THREE.Mesh(new THREE.CircleGeometry(r, 32), ringMat);
            basin.position.set(fx, fy, 0.35);
            scene.add(basin);
            const jet = new THREE.Mesh(new THREE.ConeGeometry(r * 0.25, 11, 14, 1, true).rotateX(Math.PI / 2), jetMat);
            jet.position.set(fx, fy, 5.5);
            scene.add(jet);
            fountainJets.push(jet);
          }
        }

        // 3. Instanced 3D Trees (Fast GPU Batching, capped for smooth 60 FPS)
        if (trees.length) {
          const step = Math.max(1, Math.floor(trees.length / 5500));
          const count = Math.ceil(trees.length / step);
          const trunkGeo = new THREE.CylinderGeometry(0.45, 0.65, 3.2, 6).rotateX(Math.PI / 2).translate(0, 0, 1.6);
          const crownGeo = new THREE.IcosahedronGeometry(3.2, 0).scale(1, 1, 1.25).translate(0, 0, 4.9);
          const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x6f513b }), count);
          const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ color: 0x5c9b46 }), count);
          const mat4 = new THREE.Matrix4();
          const col = new THREE.Color();
          let idx = 0;
          for (let i = 0; i < trees.length && idx < count; i += step) {
            const pt = Array.isArray(trees[i]) ? trees[i] : trees[i].at;
            if (!pt) continue;
            const [tx, ty] = toMeters(pt);
            const sc = 0.75 + ((idx * 37) % 10) * 0.06;
            mat4.makeScale(sc, sc, sc).setPosition(tx, ty, 0);
            trunks.setMatrixAt(idx, mat4);
            crowns.setMatrixAt(idx, mat4);
            col.setHSL(0.28 + ((idx % 7) * 0.01), 0.45, 0.40 + ((idx % 5) * 0.03));
            crowns.setColorAt(idx, col);
            idx++;
          }
          trunks.count = crowns.count = idx;
          trunks.instanceMatrix.needsUpdate = true;
          crowns.instanceMatrix.needsUpdate = true;
          if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
          trunks.frustumCulled = crowns.frustumCulled = false;
          scene.add(trunks, crowns);
        }

        renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
        renderer.autoClear = false;
      },
      render(gl, arg) {
        if (!renderer || !scene || !camera) return;
        const matArr = (arg && arg.defaultProjectionData && arg.defaultProjectionData.mainMatrix) || arg;
        if (!matArr) return;
        const t = (performance.now() - startTime) * 0.001;
        for (let i = 0; i < fountainJets.length; i++) {
          const s = 0.85 + 0.2 * Math.sin(t * 4.2 + i * 1.4);
          fountainJets[i].scale.set(1, 1, s);
        }
        const proj = new THREE.Matrix4().fromArray(matArr);
        const world = new THREE.Matrix4().makeTranslation(mc.x, mc.y, mc.z).scale(new THREE.Vector3(mScale, -mScale, mScale));
        camera.projectionMatrix = proj.multiply(world);
        renderer.resetState();
        renderer.clearDepth();
        renderer.render(scene, camera);
      },
      onRemove() {
        if (window.GHUB_RUNTIME?.disposeThree) window.GHUB_RUNTIME.disposeThree(renderer, [scene]);
        else renderer?.dispose();
        renderer = null;
      }
    };
    return layer;
  }

  global.OlympicLandmarks3D = { createOlympic3DLayer };
})(window);

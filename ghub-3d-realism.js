/**
 * G-Hub 3D Digital Twin Realism Engine
 * Unified module providing photorealistic high-rise facades (Tn shader + 3D mullions/crowns +
 * context fx blocks + lakes + trees), low-rise 3D mansard/GLB houses + road curbs/zebra/pools,
 * Sky/Fog atmospheric horizon, and OpenMapTiles OSM masking across all 20 maps.
 */
(function (root) {
  'use strict';

  const isHttp = typeof location !== 'undefined' && location.protocol.startsWith('http');

  function resolveUrl(u) {
    if (!u || typeof u !== 'string') return '';
    if (u.includes('hanoi-season-garden/gmap/facade-atlas.jpg')) return window.GHUB_ASSET?.('hsg_facade_atlas.jpg') || 'hsg_facade_atlas.jpg';
    if (u.includes('hanoi-season-garden/gmap/roof-bloom.jpg')) return window.GHUB_ASSET?.('hsg_roof_bloom.jpg') || 'hsg_roof_bloom.jpg';
    if (u.includes('lumiere-essence-peak/gmap/fx-body.jpg')) return window.GHUB_ASSET?.('lep_fx_body.jpg') || 'lep_fx_body.jpg';
    if (u.includes('lumiere-essence-peak/gmap/tmb.jpg')) return window.GHUB_ASSET?.('lep_tmb.jpg') || 'lep_tmb.jpg';
    if (isHttp) {
      if (/^https?:\/\/server\.g-hub\.vn\//i.test(u)) {
        return u.replace(/^https?:\/\/server\.g-hub\.vn\//i, '/ghub-tile/');
      }
      if (u.startsWith('/landing-assets/')) return '/ghub-tile' + u;
      if (u.startsWith('/showroom/')) return '/ghub-site' + u;
    } else {
      if (u.startsWith('/landing-assets/')) return 'https://server.g-hub.vn' + u;
      if (u.startsWith('/showroom/')) return 'https://g-hub.vn' + u;
    }
    return window.GHUB_ASSET?.(u) || u;
  }

  function mercatorTools(centerLngLat) {
    const mc0 = maplibregl.MercatorCoordinate.fromLngLat(centerLngLat, 0);
    const scale = mc0.meterInMercatorCoordinateUnits();
    return {
      mc0,
      scale,
      toM(lngLat) {
        const p = maplibregl.MercatorCoordinate.fromLngLat(lngLat, 0);
        return [(p.x - mc0.x) / scale, (mc0.y - p.y) / scale];
      }
    };
  }

  function signedArea2D(ring) {
    let s = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return s * 0.5;
  }

  function pointInRing(pt, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / ((yj - yi) || 1e-12) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  // Soft G-Hub Sky / Fog atmosphere + warm directional sunlight
  function applyGhubAtmosphere(map, opts = {}) {
    if (!map) return;
    try {
      if (typeof map.setSky === 'function') {
        map.setSky({
          'sky-color': opts.skyColor || 'rgba(135, 184, 232, 0.25)',
          'horizon-color': opts.horizonColor || 'rgba(226, 238, 248, 0.95)',
          'fog-color': opts.fogColor || '#e6eff8',
          'sky-horizon-blend': 0.45,
          'horizon-fog-blend': 0.72,
          'fog-ground-blend': 0.86,
          'atmosphere-blend': 0.08
        });
      }
    } catch (_) {}
    try {
      if (typeof map.setLight === 'function') {
        map.setLight({
          anchor: 'map',
          color: opts.lightColor || '#fff6e8',
          intensity: opts.lightIntensity ?? 0.36,
          position: opts.lightPosition || [1.25, 205, 36]
        });
      }
    } catch (_) {}
  }

  // Mask out overlapping OSM 3D base buildings inside project polygon
  function applyHideOsm(map, hideOsm) {
    if (!map || !hideOsm) return;
    let ring = Array.isArray(hideOsm) ? hideOsm : (hideOsm.ring || hideOsm.polygon || null);
    if (!Array.isArray(ring) || ring.length < 3) return;
    const f = ring[0], l = ring[ring.length - 1];
    if (f[0] !== l[0] || f[1] !== l[1]) ring = [...ring, [...f]];
    const maskPoly = { type: 'Polygon', coordinates: [ring] };
    try {
      const style = map.getStyle();
      for (const lyr of (style?.layers || [])) {
        if (lyr.source === 'openmaptiles' && (lyr.id === 'building' || lyr.id === 'building-3d')) {
          const orig = lyr.filter ? ['all', lyr.filter, ['!', ['within', maskPoly]]] : ['!', ['within', maskPoly]];
          try { map.setFilter(lyr.id, orig); } catch (_) {}
        }
      }
    } catch (_) {}
  }

  // Lightweight glTF 2.0 binary (.glb) parser -> THREE.Group
  async function parseGlbToGroup(arrayBuffer) {
    const THREE = window.THREE;
    if (!THREE || !arrayBuffer || arrayBuffer.byteLength < 20) return null;
    const dv = new DataView(arrayBuffer);
    if (dv.getUint32(0, true) !== 0x46546C67) return null; // 'glTF'

    let offset = 12;
    let gltf = null;
    let binBuf = null;
    while (offset < arrayBuffer.byteLength) {
      const chunkLen = dv.getUint32(offset, true);
      const chunkType = dv.getUint32(offset + 4, true);
      const start = offset + 8;
      if (chunkType === 0x4E4F534A) { // 'JSON'
        gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(arrayBuffer, start, chunkLen)));
      } else if (chunkType === 0x004E4942) { // 'BIN'
        binBuf = arrayBuffer.slice(start, start + chunkLen);
      }
      offset = start + chunkLen;
    }
    if (!gltf || !binBuf) return null;

    const COMP_MAP = {
      5120: Int8Array, 5121: Uint8Array, 5122: Int16Array,
      5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array
    };
    const COMP_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

    const getAccessor = (idx) => {
      const acc = gltf.accessors?.[idx];
      if (!acc) return null;
      const bv = gltf.bufferViews?.[acc.bufferView];
      if (!bv) return null;
      const Typed = COMP_MAP[acc.componentType];
      const nComp = COMP_COUNT[acc.type] || 1;
      const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
      const len = acc.count * nComp;
      const stride = bv.byteStride || (Typed.BYTES_PER_ELEMENT * nComp);
      if (stride === Typed.BYTES_PER_ELEMENT * nComp) {
        return { array: new Typed(binBuf, byteOffset, len), itemSize: nComp };
      }
      const out = new Typed(len);
      const view = new DataView(binBuf);
      for (let i = 0; i < acc.count; i++) {
        const base = byteOffset + i * stride;
        for (let k = 0; k < nComp; k++) {
          const p = base + k * Typed.BYTES_PER_ELEMENT;
          out[i * nComp + k] = acc.componentType === 5126 ? view.getFloat32(p, true)
            : acc.componentType === 5123 ? view.getUint16(p, true)
            : acc.componentType === 5125 ? view.getUint32(p, true) : view.getUint8(p);
        }
      }
      return { array: out, itemSize: nComp };
    };

    const textures = [];
    if (Array.isArray(gltf.images)) {
      for (const imgDef of gltf.images) {
        if (imgDef.bufferView == null) { textures.push(null); continue; }
        const bv = gltf.bufferViews[imgDef.bufferView];
        const blob = new Blob([new Uint8Array(binBuf, bv.byteOffset || 0, bv.byteLength)], { type: imgDef.mimeType || 'image/webp' });
        try {
          const bmp = await createImageBitmap(blob);
          const tex = new THREE.CanvasTexture(bmp);
          tex.flipY = false;
          if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
          else if ('encoding' in tex && THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
          tex.anisotropy = 8;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = true;
          tex.needsUpdate = true;
          textures.push(tex);
        } catch (_) {
          textures.push(null);
        }
      }
    }

    const materials = (gltf.materials || [{}]).map(m => {
      const pbr = m.pbrMetallicRoughness || {};
      const texIdx = pbr.baseColorTexture?.index;
      const texDef = texIdx != null ? gltf.textures?.[texIdx] : null;
      const srcIdx = texDef
        ? (texDef.source ?? texDef.extensions?.EXT_texture_webp?.source ?? texDef.extensions?.KHR_texture_basisu?.source ?? null)
        : null;
      const map = srcIdx != null ? textures[srcIdx] : null;
      const f = pbr.baseColorFactor || (map ? [1, 1, 1, 1] : [0.92, 0.89, 0.84, 1]);
      return new THREE.MeshLambertMaterial({
        color: new THREE.Color(f[0], f[1], f[2]),
        map: map || null,
        side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide
      });
    });

    const group = new THREE.Group();
    let maxZ = 0;
    for (const node of (gltf.nodes || [])) {
      if (node.mesh == null) continue;
      const meshDef = gltf.meshes?.[node.mesh];
      if (!meshDef) continue;
      for (const prim of (meshDef.primitives || [])) {
        const pos = getAccessor(prim.attributes?.POSITION);
        if (!pos) continue;
        const posAcc = gltf.accessors?.[prim.attributes.POSITION];
        if (posAcc?.max?.[2] > maxZ) maxZ = posAcc.max[2];
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(pos.array), 3));
        const nrm = getAccessor(prim.attributes?.NORMAL);
        if (nrm) geo.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from(nrm.array), 3));
        const uv = getAccessor(prim.attributes?.TEXCOORD_0);
        if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(Float32Array.from(uv.array), 2));
        if (prim.indices != null) {
          const idxAcc = getAccessor(prim.indices);
          if (idxAcc) geo.setIndex(Array.from(idxAcc.array));
        }
        if (!nrm) geo.computeVertexNormals();
        const mat = materials[prim.material ?? 0] || materials[0];
        const mesh = new THREE.Mesh(geo, mat);
        if (Array.isArray(node.translation)) mesh.position.set(node.translation[0], node.translation[1], node.translation[2]);
        if (Array.isArray(node.rotation)) mesh.quaternion.set(node.rotation[0], node.rotation[1], node.rotation[2], node.rotation[3]);
        if (Array.isArray(node.scale)) mesh.scale.set(node.scale[0], node.scale[1], node.scale[2]);
        group.add(mesh);
      }
    }
    group.userData.maxZ = maxZ;
    return group.children.length ? group : null;
  }

  // Exact G-Hub Tn() Shaders (Glass Reflection + Parallax Balcony Recess + Roof Cap)
  const FACADE_VERT = `
    attribute float aVis;
    attribute float aS;
    attribute float aF;
    attribute vec2 aN;
    attribute vec2 aE;
    attribute float aT;
    attribute float aH;
    varying vec3 vPos;
    varying float vVis;
    varying float vS;
    varying float vF;
    varying vec2 vN;
    varying vec2 vE;
    varying float vT;
    varying float vH;
    void main() {
      vPos = position;
      vVis = aVis;
      vS = aS;
      vF = aF;
      vN = aN;
      vE = aE;
      vT = aT;
      vH = aH;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const FACADE_FRAG = `
    precision highp float;
    uniform sampler2D uTex;
    uniform vec4 uP0;
    uniform vec4 uP1;
    uniform vec4 uP2;
    uniform vec2 uSize;
    uniform vec2 uA;
    uniform vec2 uDir;
    uniform vec4 uTile;
    uniform vec3 uPod;
    uniform vec2 uZs;
    uniform vec2 uHi;
    uniform float uMaxF;
    uniform vec2 uRise;
    uniform vec3 uEye;
    uniform float uGloss;
    uniform float uRecess;
    varying vec3 vPos;
    varying float vVis;
    varying float vS;
    varying float vF;
    varying vec2 vN;
    varying vec2 vE;
    varying float vT;
    varying float vH;

    vec3 colAt(vec3 P3, float sv) {
      vec3 X = P3;
      if (vVis < 0.5) {
        float t = mod(sv, 2.0 * uTile.y);
        float s = uTile.x + (t < uTile.y ? t : 2.0 * uTile.y - t);
        float z = P3.z < uPod.z
          ? uPod.x + mod(P3.z, max(uPod.y, 0.1)) * uZs.y
          : uTile.z + mod(max(0.0, P3.z - uPod.z), max(uTile.w, 0.1)) * uZs.x;
        X = vec3(uA + uDir * s, z);
      }
      vec4 h = vec4(X, 1.0);
      float w = dot(uP2, h);
      vec2 px = vec2(dot(uP0, h), dot(uP1, h)) / (abs(w) < 1e-6 ? 1.0 : w);
      vec2 uv = vec2(px.x / uSize.x, 1.0 - px.y / uSize.y);
      return texture2D(uTex, clamp(uv, 0.001, 0.999)).rgb;
    }

    void main() {
      if (vF > uMaxF || vPos.z > uRise.x) discard;
      float shade = 0.76 + 0.24 * max(dot(vN, normalize(vec2(0.55, -0.8))), 0.0);
      vec3 c = colAt(vPos, vS) * shade;

      if (uRecess > 0.0) {
        float lum0 = dot(c, vec3(0.299, 0.587, 0.114));
        float gold0 = smoothstep(0.03, 0.12, c.r - c.b);
        float deep = (1.0 - gold0) * (1.0 - smoothstep(0.42, 0.66, lum0));
        if (deep > 0.02) {
          vec3 N = normalize(vec3(vN, 0.0));
          vec3 V = normalize(uEye - vPos);
          float vn = max(dot(V, N), 0.35);
          float k = uRecess / vn;
          float ds = -dot(V.xy, vE) * k;
          float dz = -V.z * k;
          vec3 cd = colAt(vPos + vec3(vE * ds, dz), vS + ds) * shade;
          float tt = clamp(vT + dz / max(vH, 1.0), 0.0, 1.0);
          float sh = 1.0 - 0.5 * smoothstep(0.5, 0.98, tt) - 0.25 * (1.0 - smoothstep(0.0, 0.08, tt));
          c = mix(c, cd * sh * mix(0.8, 1.0, vn), deep);
        }
      }

      if (uGloss > 0.0) {
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        float gold = smoothstep(0.03, 0.12, c.r - c.b);
        float glass = (1.0 - gold) * (1.0 - smoothstep(0.52, 0.76, lum));
        vec3 N = normalize(vec3(vN, 0.0));
        vec3 V = normalize(uEye - vPos);
        float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fres = 0.14 + 0.86 * pow(1.0 - ndv, 3.6);
        vec3 R = reflect(-V, N);
        float up = clamp(R.z * 0.5 + 0.5, 0.0, 1.0);
        vec3 sky = mix(vec3(0.65, 0.81, 0.96), vec3(0.22, 0.48, 0.84), smoothstep(0.42, 1.0, up));
        vec3 L = normalize(vec3(-0.55, -0.45, 0.34));
        float sp = pow(max(dot(R, L), 0.0), 48.0);
        vec3 refl = sky + vec3(1.0, 0.84, 0.54) * (sp * 1.45);
        c = mix(c, refl * (0.35 + 1.15 * lum), glass * clamp(0.18 + fres, 0.0, 0.62) * uGloss);
      }

      if (vF >= uHi.x && vF <= uHi.y) {
        c = mix(c, vec3(1.0, 0.42, 0.1), 0.52);
      }
      gl_FragColor = vec4(c, uRise.y);
    }
  `;

  const ROOF_VERT = `
    attribute float aF;
    varying vec2 vXY;
    varying float vF;
    void main() {
      vXY = position.xy;
      vF = aF;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const ROOF_FRAG = `
    precision highp float;
    uniform sampler2D uTex;
    uniform vec3 uAu;
    uniform vec3 uAv;
    uniform vec2 uSize;
    uniform vec2 uHi;
    uniform float uRoofMax;
    varying vec2 vXY;
    varying float vF;
    void main() {
      if (vF > uRoofMax) discard;
      vec3 h = vec3(vXY, 1.0);
      vec2 uv = vec2(dot(uAu, h) / uSize.x, 1.0 - dot(uAv, h) / uSize.y);
      vec3 c = (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0)
        ? texture2D(uTex, uv).rgb
        : vec3(0.84, 0.82, 0.78);
      if (vF >= uHi.x && vF <= uHi.y) c = mix(c, vec3(1.0, 0.42, 0.1), 0.52);
      gl_FragColor = vec4(c, 1.0);
    }
  `;

  // Scatter GPU-instanced 3D natural layered botanical trees cleanly
  function addInstancedTreesToScene(scene, positionsM, baseZ = 0, tint = [0.96, 1.0, 0.88], opts = {}) {
    const THREE = window.THREE;
    if (!THREE || !positionsM || !positionsM.length) return;
    const cap = Math.min(positionsM.length, opts.cap || 5200);
    const step = Math.max(1, Math.floor(positionsM.length / cap));
    const count = Math.ceil(positionsM.length / step);

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.30, 2.2, 5).rotateX(Math.PI / 2).translate(0, 0, 1.1);
    const baseCrown = new THREE.IcosahedronGeometry(1.95, 1).scale(1.06, 1.06, 0.88).translate(0, 0, 3.05);
    const topCrown = new THREE.IcosahedronGeometry(1.38, 1).scale(1.0, 1.0, 1.02).translate(0.16, -0.10, 4.1);

    // Combine lower + upper foliage crown into one geometry with gentle sunlight top gradient
    const mergeTwoGeos = (g1, g2) => {
      const a1 = g1.toNonIndexed ? g1.toNonIndexed() : g1;
      const a2 = g2.toNonIndexed ? g2.toNonIndexed() : g2;
      const p1 = a1.getAttribute('position').array;
      const p2 = a2.getAttribute('position').array;
      const n1 = a1.getAttribute('normal').array;
      const n2 = a2.getAttribute('normal').array;
      const pos = new Float32Array(p1.length + p2.length);
      const nrm = new Float32Array(n1.length + n2.length);
      const col = new Float32Array(p1.length + p2.length);
      pos.set(p1, 0); pos.set(p2, p1.length);
      nrm.set(n1, 0); nrm.set(n2, n1.length);
      for (let i = 0; i < pos.length; i += 3) {
        const z = pos[i + 2];
        const shade = Math.max(0.64, Math.min(1.08, 0.62 + (z - 1.4) / 4.2));
        col[i] = 0.88 * shade;
        col[i + 1] = 0.96 * shade;
        col[i + 2] = 0.84 * shade;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    };

    const crownGeo = mergeTwoGeos(baseCrown, topCrown);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x6b5039 }), count);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), count);

    const mat4 = new THREE.Matrix4();
    const col = new THREE.Color();
    const isBlossom = !!opts.blossom;
    const bloomPal = [[0.95, 0.56, 0.66], [0.96, 0.78, 0.34], [0.94, 0.44, 0.52], [0.98, 0.84, 0.52]];
    let idx = 0;
    for (let i = 0; i < positionsM.length && idx < count; i += step) {
      const [x, y, customZ, customS] = positionsM[i];
      const sc = (customS || 0.78) * (0.82 + ((idx * 37) % 7) * 0.05);
      const z = (customZ != null ? customZ : baseZ);
      mat4.makeRotationZ(((idx * 1.618) % 1) * Math.PI * 2).scale(new THREE.Vector3(sc, sc, sc)).setPosition(x, y, z);
      trunks.setMatrixAt(idx, mat4);
      crowns.setMatrixAt(idx, mat4);
      const shade = 0.84 + ((idx * 17) % 5) * 0.05;
      if (isBlossom) {
        const bp = bloomPal[idx % bloomPal.length];
        col.setRGB(bp[0] * shade, bp[1] * shade, bp[2] * shade);
      } else {
        col.setRGB(
          (0.36 + (idx % 4) * 0.035) * shade * tint[0],
          (0.58 + (idx % 5) * 0.038) * shade * tint[1],
          (0.28 + (idx % 3) * 0.028) * shade * tint[2]
        );
      }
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

  // Instanced slender tropical palm trees (e.g., Global Gate, coastal resorts)
  function addInstancedPalmsToScene(scene, positionsM, baseZ = 0) {
    const THREE = window.THREE;
    if (!THREE || !positionsM || !positionsM.length) return;
    const cap = Math.min(positionsM.length, 1600);
    const step = Math.max(1, Math.floor(positionsM.length / cap));
    const count = Math.ceil(positionsM.length / step);

    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.24, 5.4, 5).rotateX(Math.PI / 2).translate(0, 0, 2.7);
    // 6-frond radial palm star crown merged into one crisp BufferGeometry
    const frondPos = [];
    for (let f = 0; f < 6; f++) {
      const ang = (f / 6) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const px = -sa * 0.42, py = ca * 0.42;
      const base = [0, 0, 5.3];
      const midL = [ca * 1.45 + px, sa * 1.45 + py, 5.65];
      const midR = [ca * 1.45 - px, sa * 1.45 - py, 5.65];
      const tip = [ca * 2.75, sa * 2.75, 4.75];
      frondPos.push(...base, ...midL, ...tip, ...base, ...tip, ...midR);
    }
    const frondGeo = new THREE.BufferGeometry();
    frondGeo.setAttribute('position', new THREE.Float32BufferAttribute(frondPos, 3));
    frondGeo.computeVertexNormals();

    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x856d55 }), count);
    const fronds = new THREE.InstancedMesh(frondGeo, new THREE.MeshLambertMaterial({ color: 0x4f8a3c, side: THREE.DoubleSide }), count);
    const mat4 = new THREE.Matrix4();
    let idx = 0;
    for (let i = 0; i < positionsM.length && idx < count; i += step) {
      const [x, y, customZ, customS] = positionsM[i];
      const sc = (customS || 0.85) * (0.85 + (idx % 5) * 0.06);
      mat4.makeRotationZ(((idx * 1.37) % 1) * Math.PI * 2).scale(new THREE.Vector3(sc, sc, sc)).setPosition(x, y, customZ != null ? customZ : baseZ);
      trunks.setMatrixAt(idx, mat4);
      fronds.setMatrixAt(idx, mat4);
      idx++;
    }
    trunks.count = fronds.count = idx;
    trunks.instanceMatrix.needsUpdate = fronds.instanceMatrix.needsUpdate = true;
    trunks.frustumCulled = fronds.frustumCulled = false;
    scene.add(trunks, fronds);
  }

  // Instanced architectural boulevard streetlamps (geo.lamps)
  function addInstancedLampsToScene(scene, lampsM) {
    const THREE = window.THREE;
    if (!THREE || !lampsM || !lampsM.length) return;
    const cap = Math.min(lampsM.length, 1000);
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 5.8, 5).rotateX(Math.PI / 2).translate(0, 0, 2.9);
    const globeGeo = new THREE.SphereGeometry(0.32, 6, 5).translate(0, 0, 5.95);
    const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshLambertMaterial({ color: 0x373c44 }), cap);
    const globes = new THREE.InstancedMesh(globeGeo, new THREE.MeshBasicMaterial({ color: 0xfff3cc }), cap);
    const mat4 = new THREE.Matrix4();
    for (let i = 0; i < cap; i++) {
      const [x, y, yaw] = lampsM[i];
      mat4.makeRotationZ(yaw || 0).setPosition(x, y, 0);
      poles.setMatrixAt(i, mat4);
      globes.setMatrixAt(i, mat4);
    }
    poles.instanceMatrix.needsUpdate = globes.instanceMatrix.needsUpdate = true;
    poles.frustumCulled = globes.frustumCulled = false;
    scene.add(poles, globes);
  }

  // Sculpted double-curved elliptical wave landmark (Blue Waves Theatre — Vinhomes Green Paradise)
  function addSculptedWaveLandmark(scene, lm, toM) {
    const THREE = window.THREE;
    if (!THREE || !lm || !Array.isArray(lm.c)) return;
    const [cx, cy] = toM(lm.c);
    const W = Number(lm.w) || 340, D = Number(lm.d) || 160, H = Number(lm.h) || 40;
    const yaw = ((Number(lm.a) || 0) * Math.PI) / 180;
    const group = new THREE.Group();
    group.position.set(cx, cy, 0);
    group.rotation.z = yaw;

    // Glazed elliptical turquoise atrium core
    const coreGeo = new THREE.CylinderGeometry(0.41, 0.44, 1, 40).rotateX(Math.PI / 2).scale(W, D, H * 0.54).translate(0, 0, H * 0.27);
    const coreMesh = new THREE.Mesh(coreGeo, new THREE.MeshLambertMaterial({ color: 0x3b8ca8, transparent: true, opacity: 0.9 }));
    group.add(coreMesh);

    // Parametric elliptical undulating wave canopy tapering cleanly to perimeter piers (zero flat rectangular corners)
    const segR = 14, segT = 48;
    const pos = [0, 0, H * 0.96];
    const idx = [];
    for (let ir = 1; ir <= segR; ir++) {
      const r = ir / segR;
      for (let it = 0; it < segT; it++) {
        const th = (it / segT) * Math.PI * 2;
        const x = Math.cos(th) * r * (W * 0.52);
        const y = Math.sin(th) * r * (D * 0.52);
        const dome = Math.cos(r * Math.PI * 0.5);
        const crest = 0.22 * Math.sin(Math.cos(th) * r * Math.PI * 2.5) * dome + 0.14 * Math.cos(th * 3) * Math.sin(r * Math.PI);
        const archRim = Math.pow(Math.max(0, Math.sin(th * 2)), 2) * (r > 0.72 ? (r - 0.72) * 0.35 : 0);
        const z = Math.max(0.5, H * (0.12 + dome * 0.84 + crest + archRim));
        pos.push(x, y, z);
      }
    }
    // Center fan
    for (let it = 0; it < segT; it++) {
      idx.push(0, 1 + it, 1 + ((it + 1) % segT));
    }
    // Radial rings
    for (let ir = 1; ir < segR; ir++) {
      const r0 = 1 + (ir - 1) * segT;
      const r1 = 1 + ir * segT;
      for (let it = 0; it < segT; it++) {
        const next = (it + 1) % segT;
        idx.push(r0 + it, r1 + it, r1 + next, r0 + it, r1 + next, r0 + next);
      }
    }
    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    roofGeo.setIndex(idx);
    roofGeo.computeVertexNormals();
    const roofMesh = new THREE.Mesh(roofGeo, new THREE.MeshLambertMaterial({ color: 0xf8f6f0, side: THREE.DoubleSide }));
    group.add(roofMesh);
    group.frustumCulled = false;
    scene.add(group);
  }

  // Procedural crisp frosted-glass architectural context texture for surrounding blocks
  function buildContextBlockTexture(THREE) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#e7e2d9';
    ctx.fillRect(0, 0, 256, 256);
    const floors = 8, fh = 256 / floors;
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      ctx.fillStyle = '#d3cdc2';
      ctx.fillRect(0, y, 256, 4);
      const gr = ctx.createLinearGradient(0, y + 5, 0, y + fh - 3);
      gr.addColorStop(0, '#9eb2c4');
      gr.addColorStop(1, '#bccad6');
      ctx.fillStyle = gr;
      ctx.fillRect(0, y + 6, 256, fh - 10);
      ctx.fillStyle = '#e5e0d7';
      for (let x = 0; x < 256; x += 32) {
        ctx.fillRect(x, y + 4, 4, fh - 6);
      }
    }
    const tx = new THREE.CanvasTexture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.anisotropy = 8;
    tx.minFilter = THREE.LinearMipmapLinearFilter;
    return setTexSrgb(THREE, tx);
  }

  // Procedural seamless sunlit rippling lake surface texture (zero tiling seams)
  function buildWaterSurfaceTexture(THREE) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#2d8ca8';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 110; i++) {
      const x = (i * 73) % 256, y = (i * 41) % 256, w = 22 + (i % 18);
      ctx.fillStyle = i % 2 ? 'rgba(215,244,255,0.18)' : 'rgba(18,74,94,0.12)';
      ctx.fillRect(x, y, w, 2);
      if (x + w > 256) ctx.fillRect(x - 256, y, w, 2);
    }
    const tx = new THREE.CanvasTexture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.anisotropy = 8;
    tx.minFilter = THREE.LinearMipmapLinearFilter;
    return setTexSrgb(THREE, tx);
  }

  // Add 3D architectural fins, floor slab trims, podium canopies & sky-crowns from facade.model
  function addTowerArchitecturalDetails(scene, tInfo, getOutlineM) {
    const THREE = window.THREE;
    const model = tInfo.facade?.model;
    if (!THREE || !model || !Array.isArray(tInfo.floors)) return;

    const colors = model.colors || {};
    const frameMatrices = [];
    const slabMatrices = [];
    const trayMatrices = [];
    const greenMatrices = [];

    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const zAxis = new THREE.Vector3(0, 0, 1);
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();

    const pushBox = (arr, mx, my, mz, yaw, wx, dy, hz) => {
      pos.set(mx, my, mz);
      q.setFromAxisAngle(zAxis, yaw);
      scl.set(Math.max(0.05, wx), Math.max(0.05, dy), Math.max(0.05, hz));
      m4.compose(pos, q, scl);
      arr.push(m4.clone());
    };

    const floors = tInfo.floors;
    const zones = model.zones || [];

    floors.forEach((fl, fIdx) => {
      const ring = getOutlineM(fl.plan);
      if (!ring || ring.length < 3) return;
      const sign = signedArea2D(ring) > 0 ? 1 : -1;
      const z0 = Number(fl.base) || 0;
      const fh = Number(fl.h) || 3.4;
      const isTopCrown = fIdx >= floors.length - 2;

      const matchingZone = zones.find(z =>
        (!z.plans || z.plans.includes(fl.plan)) &&
        (!z.floors || (fl.f >= z.floors[0] && fl.f <= z.floors[1]))
      );
      const isShop = matchingZone?.kind === 'shop';
      const slabCfg = matchingZone?.slab || model.slab || { h: 0.22, d: 0.35 };
      const finCfg = matchingZone?.fin || model.fin || { w: 0.24, d: 0.45 };

      let sAcc = 0;
      for (let i = 0; i < ring.length; i++) {
        const p0 = ring[i], p1 = ring[(i + 1) % ring.length];
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
        const len = Math.hypot(dx, dy);
        if (len < 0.8) { sAcc += len; continue; }
        const ux = dx / len, uy = dy / len;
        const nx = sign * uy, ny = -sign * ux;
        const yaw = Math.atan2(uy, ux);
        const mx = (p0[0] + p1[0]) * 0.5;
        const my = (p0[1] + p1[1]) * 0.5;

        // Horizontal slab trim / crown frame at floor top
        const dSlab = isTopCrown ? Math.max(0.65, slabCfg.d * 1.8) : (slabCfg.d || 0.32);
        const hSlab = isTopCrown ? 0.55 : (slabCfg.h || 0.2);
        pushBox(slabMatrices, mx + nx * (0.22 + dSlab * 0.4), my + ny * (0.22 + dSlab * 0.4), z0 + fh - hSlab * 0.5, yaw, len + 0.3, dSlab, hSlab);

        // Podium awning / canopy
        if (isShop && matchingZone?.canopy && fl.f === matchingZone.floors?.[0] && len > 2.5) {
          const cd = matchingZone.canopy.d || 1.8;
          const ch = matchingZone.canopy.h || 0.4;
          pushBox(slabMatrices, mx + nx * (0.22 + cd * 0.5), my + ny * (0.22 + cd * 0.5), z0 + fh - 0.25, yaw, len * 0.92, cd, ch);
        }

        // Vertical architectural mullions / gold or white fins
        const bay = isTopCrown ? 3.2 : Math.max(2.6, Math.min(4.8, (matchingZone?.ranges?.[0]?.bay || 3.4)));
        const nFins = Math.min(18, Math.floor(len / bay));
        for (let fi = 0; fi <= nFins && frameMatrices.length < 7500; fi++) {
          const tFrac = nFins === 0 ? 0.5 : fi / nFins;
          const fx = p0[0] + dx * tFrac + nx * (0.24 + (finCfg.d || 0.45) * 0.5);
          const fy = p0[1] + dy * tFrac + ny * (0.24 + (finCfg.d || 0.45) * 0.5);
          const extraTop = isTopCrown ? 1.8 : 0;
          pushBox(frameMatrices, fx, fy, z0 + (fh + extraTop) * 0.5, yaw, finCfg.w || 0.24, finCfg.d || 0.45, fh + extraTop);
        }

        // Balcony planter trays & greenery if zone specifies greenRandom
        const greenP = matchingZone?.ranges?.[0]?.greenRandom || 0;
        if (greenP > 0 && len > 2.4 && greenMatrices.length < 1800) {
          const td = matchingZone.ranges[0].trayD || 0.85;
          if (((i + fIdx * 7) % 10) / 10 < greenP) {
            pushBox(trayMatrices, mx + nx * (0.22 + td * 0.45), my + ny * (0.22 + td * 0.45), z0 + 0.35, yaw, len * 0.72, td, 0.5);
            const shrubs = Math.min(5, Math.max(1, Math.floor(len / 2.2)));
            for (let g = 0; g < shrubs; g++) {
              const gt = (g + 0.5) / shrubs;
              pushBox(greenMatrices, p0[0] + dx * gt + nx * (0.22 + td * 0.45), p0[1] + dy * gt + ny * (0.22 + td * 0.45), z0 + 0.85, yaw, 0.9, 0.85, 0.75);
            }
          }
        }
        sAcc += len;
      }
    });

    const addInst = (arr, geo, colorHex, temperWarm = false) => {
      if (!arr.length) return;
      const col = new THREE.Color(colorHex || '#c49a52');
      if (temperWarm && col.r > 0.72 && col.b < 0.34) {
        col.lerp(new THREE.Color('#c8a782'), 0.34);
      }
      const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: col }), arr.length);
      arr.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      scene.add(im);
    };

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    addInst(frameMatrices, unitBox, colors.frame || '#c49a52', true);
    addInst(slabMatrices, unitBox, colors.slab || colors.frameL || '#a79e92', true);
    addInst(trayMatrices, unitBox, colors.tray || '#e2e8f0');
    addInst(greenMatrices, new THREE.DodecahedronGeometry(0.65, 0), '#56943c');
  }

  // Build single G-Hub high-rise tower facade mesh + roof + 3D architectural fins
  function buildTowerObject(towerKey, tInfo, loader, triggerRepaint) {
    const THREE = window.THREE;
    const n = tInfo.facade;
    if (!THREE || !n || !n.P || !n.tile || !Array.isArray(tInfo.floors) || !tInfo.outlines) return null;

    const { mc0, scale, toM } = mercatorTools(tInfo.center);
    const cache = new Map();
    const getOutlineM = (k) => {
      if (!cache.has(k)) cache.set(k, (tInfo.outlines[k] || []).map(toM));
      return cache.get(k);
    };

    const pos = [], vis = [], sArr = [], fArr = [], nArr = [], eArr = [], tArr = [], hArr = [], idxArr = [];
    const offset = 0.22;

    for (const fl of tInfo.floors) {
      const ring = getOutlineM(fl.plan);
      if (!ring || ring.length < 3) continue;
      const sign = signedArea2D(ring) > 0 ? 1 : -1;
      const visArr = (n.visible && n.visible[fl.plan]) || [];
      const sFrom = (n.tile.sFrom && n.tile.sFrom[fl.plan]) || 0;
      let T = 0;

      for (let idx = 0; idx < ring.length; idx++) {
        const rIdx = (idx + sFrom) % ring.length;
        const a = ring[rIdx], b = ring[(rIdx + 1) % ring.length];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        if (len < 0.3) continue;
        const nx = sign * dy / len, ny = -sign * dx / len;
        const z0 = Number(fl.base) || 0, fh = Number(fl.h) || 3.4, z1 = z0 + fh;
        const vStart = pos.length / 3;
        const ext = 0.16 / len;
        const pStart = [a[0] - dx * ext, a[1] - dy * ext];
        const pEnd = [b[0] + dx * ext, b[1] + dy * ext];

        for (const [pt, zVal, tFlag] of [[pStart, z0, 0], [pEnd, z0, 0], [pEnd, z1, 1], [pStart, z1, 1]]) {
          pos.push(pt[0] + nx * offset, pt[1] + ny * offset, zVal);
          vis.push(visArr[rIdx] ? 1 : 0);
          fArr.push(fl.f);
          nArr.push(nx, ny);
          eArr.push(dx / len, dy / len);
          tArr.push(tFlag);
          hArr.push(fh);
        }
        const oe = 0.16;
        sArr.push(T - oe, T + len + oe, T + len + oe, T - oe);
        T += len;
        idxArr.push(vStart, vStart + 1, vStart + 2, vStart, vStart + 2, vStart + 3);
      }
    }

    if (!pos.length) return null;
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wallGeo.setAttribute('aVis', new THREE.Float32BufferAttribute(vis, 1));
    wallGeo.setAttribute('aS', new THREE.Float32BufferAttribute(sArr, 1));
    wallGeo.setAttribute('aF', new THREE.Float32BufferAttribute(fArr, 1));
    wallGeo.setAttribute('aN', new THREE.Float32BufferAttribute(nArr, 2));
    wallGeo.setAttribute('aE', new THREE.Float32BufferAttribute(eArr, 2));
    wallGeo.setAttribute('aT', new THREE.Float32BufferAttribute(tArr, 1));
    wallGeo.setAttribute('aH', new THREE.Float32BufferAttribute(hArr, 1));
    wallGeo.setIndex(idxArr);

    const podFloor = tInfo.floors.find(fl => fl.f === (n.tile.podF ?? 6));
    const podZ = podFloor ? podFloor.base : (n.tile.podH || 0);
    const P = n.P;
    const uniforms = {
      uTex: { value: null },
      uP0: { value: new THREE.Vector4(...P[0]) },
      uP1: { value: new THREE.Vector4(...P[1]) },
      uP2: { value: new THREE.Vector4(...P[2]) },
      uSize: { value: new THREE.Vector2(n.size[0], n.size[1]) },
      uA: { value: new THREE.Vector2(n.tile.a?.[0] || 0, n.tile.a?.[1] || 0) },
      uDir: { value: new THREE.Vector2(n.tile.dir?.[0] ?? 1, n.tile.dir?.[1] ?? 0) },
      uTile: { value: new THREE.Vector4(n.tile.s0 || 0, n.tile.w || 20, n.tile.z0 || 0, n.tile.h || 10) },
      uPod: { value: new THREE.Vector3(n.tile.podZ0 || 0, n.tile.podH || 10, podZ) },
      uZs: { value: new THREE.Vector2(...(n.tile.zs || [1, 1])) },
      uHi: { value: new THREE.Vector2(-1, -2) },
      uMaxF: { value: 999 },
      uRise: { value: new THREE.Vector2(1e9, 1.0) },
      uEye: { value: new THREE.Vector3() },
      uGloss: { value: 1.0 },
      uRecess: { value: n.recess ?? 0.9 }
    };

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xf6f9ff, 0x8d8272, 1.3));
    const sun = new THREE.DirectionalLight(0xffeed4, 1.25);
    sun.position.set(-140, -110, 220);
    scene.add(sun);

    const wallMesh = new THREE.Mesh(wallGeo, new THREE.ShaderMaterial({
      vertexShader: FACADE_VERT, fragmentShader: FACADE_FRAG, uniforms, side: THREE.DoubleSide
    }));
    wallMesh.frustumCulled = false;
    scene.add(wallMesh);

    // Add 3D architectural fins, slabs, podium glass & gold crowns
    addTowerArchitecturalDetails(scene, tInfo, getOutlineM);

    // Roof cap mesh(es)
    const roofList = Array.isArray(n.roofs) ? n.roofs : (n.roof ? [n.roof] : []);
    for (const rCfg of roofList) {
      if (!rCfg?.A || !rCfg.size || !rCfg.image) continue;
      const rPos = [], rFl = [], rIdx = [];
      tInfo.floors.forEach((fl, idx) => {
        if (rCfg.f != null && fl.f !== rCfg.f) return;
        const nextFl = tInfo.floors[idx + 1];
        const ring = getOutlineM(fl.plan);
        if (!ring || ring.length < 3) return;
        if (rCfg.f == null && nextFl && nextFl.plan === fl.plan) return;
        const tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), []);
        const b = rPos.length / 3;
        for (const [x, y] of ring) {
          rPos.push(x, y, Number(fl.base) + Number(fl.h) + 0.14);
          rFl.push(fl.f);
        }
        for (const tri of tris) rIdx.push(b + tri[0], b + tri[1], b + tri[2]);
      });
      if (rPos.length) {
        const rg = new THREE.BufferGeometry();
        rg.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
        rg.setAttribute('aF', new THREE.Float32BufferAttribute(rFl, 1));
        rg.setIndex(rIdx);
        const rUni = {
          uTex: { value: buildContextBlockTexture(THREE) },
          uAu: { value: new THREE.Vector3(...rCfg.A[0]) },
          uAv: { value: new THREE.Vector3(...rCfg.A[1]) },
          uSize: { value: new THREE.Vector2(rCfg.size[0], rCfg.size[1]) },
          uHi: uniforms.uHi,
          uRoofMax: uniforms.uMaxF
        };
        const rMesh = new THREE.Mesh(rg, new THREE.ShaderMaterial({ vertexShader: ROOF_VERT, fragmentShader: ROOF_FRAG, uniforms: rUni, side: THREE.DoubleSide }));
        rMesh.frustumCulled = false;
        scene.add(rMesh);
        loader.load(resolveUrl(rCfg.image), tex => {
          tex.minFilter = THREE.LinearFilter;
          tex.anisotropy = 4;
          rUni.uTex.value = tex;
          triggerRepaint();
        });
      }
      if (Array.isArray(rCfg.trees) && rCfg.trees.length) {
        const zRoof = rCfg.treeZ || ((tInfo.floors.find(f => f.f === rCfg.f)?.base || tInfo.height || 60) + 1);
        addInstancedTreesToScene(scene, rCfg.trees.map(pt => [...toM(pt), zRoof, 0.55]), zRoof);
      }
    }

    uniforms.uTex.value = buildContextBlockTexture(THREE);
    let facadeLoaded = true;
    loader.load(resolveUrl(n.image), tex => {
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = 8;
      uniforms.uTex.value = tex;
      facadeLoaded = true;
      triggerRepaint();
    });

    return {
      key: towerKey,
      mc: mc0,
      mScale: scale,
      scene,
      camera: new THREE.Camera(),
      uniforms,
      isReady: () => facadeLoaded
    };
  }

  // Create complete high-rise CustomLayer (main facade + sibling fx blocks + lake + park trees)
  function createTowerRealismLayer({ id = 'gh-t3-facade', t3d, onFacadeReady } = {}) {
    if (!t3d || !window.THREE) return null;
    const THREE = window.THREE;
    const entries = t3d.multi ? Object.entries(t3d.multi) : [['MAIN', t3d]];
    const firstCenter = entries[0]?.[1]?.center || t3d.center;
    if (!firstCenter) return null;

    let mapRef = null;
    let renderer = null;
    let visibleFlag = true;
    const towerObjs = [];
    let envObj = null;
    let readyNotified = false;
    const tmpVec4 = new THREE.Vector4();
    const tmpMat4 = new THREE.Matrix4();

    const buildEnvExtras = (loader, triggerRepaint) => {
      const { mc0, scale, toM } = mercatorTools(firstCenter);
      const scene = new THREE.Scene();
      scene.add(new THREE.AmbientLight(0xffffff, 0.48));
      scene.add(new THREE.HemisphereLight(0xf2f7ff, 0x8f877a, 0.56));
      const sun = new THREE.DirectionalLight(0xfff1dc, 0.72);
      sun.position.set(-140, -110, 220);
      scene.add(sun);

      const excludeRingsM = [];
      for (const [, info] of entries) {
        const firstOutline = Object.values(info.outlines || {})[0];
        if (firstOutline) excludeRingsM.push(firstOutline.map(toM));
      }

      // Context sibling blocks with real .fx facade textures OR architectural frosted floor-band texture
      let sharedCtxTex = null;
      if (Array.isArray(t3d.blocks)) {
        for (const blk of t3d.blocks) {
          if (!Array.isArray(blk.ring) || blk.ring.length < 3) continue;
          const rM = blk.ring.map(toM);
          excludeRingsM.push(rM);
          const h = Number(blk.h) || 22;

          const pos = [], uv = [], idx = [];
          const pxPerM = blk.fx?.pxPerM || 20;
          const texW = blk.fx?.img ? ((blk.fx?.size?.[0] || 240) / pxPerM) : 22;
          const texH = blk.fx?.img ? ((blk.fx?.size?.[1] || 600) / pxPerM) : 28;

          for (let i = 0; i < rM.length; i++) {
            const a = rM[i], b = rM[(i + 1) % rM.length];
            const dx = b[0] - a[0], dy = b[1] - a[1];
            const len = Math.hypot(dx, dy);
            if (len < 0.3) continue;
            const v0 = pos.length / 3;
            pos.push(a[0], a[1], 0, b[0], b[1], 0, b[0], b[1], h, a[0], a[1], h);
            const uSpan = len / Math.max(4, texW);
            const vSpan = h / Math.max(4, texH);
            uv.push(0, 0, uSpan, 0, uSpan, vSpan, 0, vSpan);
            idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
          }

          if (pos.length) {
            const wallGeo = new THREE.BufferGeometry();
            wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
            wallGeo.setIndex(idx);
            wallGeo.computeVertexNormals();
            if (!blk.fx?.img && !sharedCtxTex) sharedCtxTex = buildContextBlockTexture(THREE);
            const wallMat = new THREE.MeshLambertMaterial({
              color: blk.fx?.img ? 0xffffff : 0xf4f0ea,
              map: blk.fx?.img ? null : sharedCtxTex,
              side: THREE.DoubleSide
            });
            const wallMesh = new THREE.Mesh(wallGeo, wallMat);
            wallMesh.frustumCulled = false;
            scene.add(wallMesh);
            if (blk.fx?.img) {
              loader.load(resolveUrl(blk.fx.img), tex => {
                tex.wrapS = THREE.RepeatWrapping;
                tex.wrapT = THREE.ClampToEdgeWrapping;
                tex.anisotropy = 8;
                tex.minFilter = THREE.LinearMipmapLinearFilter;
                setTexSrgb(THREE, tex);
                wallMat.map = tex;
                wallMat.needsUpdate = true;
                triggerRepaint();
              });
            }
          }

          // Block roof cap
          const tris = THREE.ShapeUtils.triangulateShape(rM.map(([x, y]) => new THREE.Vector2(x, y)), []);
          if (tris.length) {
            const rp = [], ri = [];
            for (const [x, y] of rM) rp.push(x, y, h + 0.1);
            for (const tri of tris) ri.push(tri[0], tri[1], tri[2]);
            const rg = new THREE.BufferGeometry();
            rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
            rg.setIndex(ri);
            rg.computeVertexNormals();
            const rm = new THREE.MeshLambertMaterial({ color: blk.fx?.roof?.image ? 0xd9e1d6 : 0xc8c2b8, side: THREE.DoubleSide });
            const roofMesh = new THREE.Mesh(rg, rm);
            roofMesh.frustumCulled = false;
            scene.add(roofMesh);
          }
        }
      }

      // Lake water surface (shimmering translucent aquamarine preserving ground features)
      if (Array.isArray(t3d.lake) && t3d.lake.length >= 3) {
        const lM = t3d.lake.map(toM);
        excludeRingsM.push(lM);
        const tris = THREE.ShapeUtils.triangulateShape(lM.map(([x, y]) => new THREE.Vector2(x, y)), []);
        if (tris.length) {
          const lp = [], luv = [], li = [];
          for (const [x, y] of lM) {
            lp.push(x, y, 0.08);
            luv.push(x / 36, y / 36);
          }
          for (const tri of tris) li.push(tri[0], tri[1], tri[2]);
          const lg = new THREE.BufferGeometry();
          lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
          lg.setAttribute('uv', new THREE.Float32BufferAttribute(luv, 2));
          lg.setIndex(li);
          const waterTex = buildWaterSurfaceTexture(THREE);
          const lm = new THREE.MeshBasicMaterial({ map: waterTex, transparent: true, opacity: 0.64, side: THREE.DoubleSide });
          const lakeMesh = new THREE.Mesh(lg, lm);
          lakeMesh.frustumCulled = false;
          scene.add(lakeMesh);
        }
      }

      // Park & Perimeter 3D Trees around ground bounds (strictly outside buildings)
      const grounds = Array.isArray(t3d.ground) ? t3d.ground : [];
      if (grounds.length && (t3d.treeImages?.length || t3d.blocks?.length || t3d.amenities)) {
        const cPts = grounds.flatMap(g => g.corners || []).map(toM);
        if (cPts.length >= 4) {
          const xs = cPts.map(p => p[0]), ys = cPts.map(p => p[1]);
          const minX = Math.min(...xs), maxX = Math.max(...xs);
          const minY = Math.min(...ys), maxY = Math.max(...ys);
          const padX = Math.max(8, (maxX - minX) * 0.16);
          const padY = Math.max(8, (maxY - minY) * 0.16);
          const x0 = minX + padX, x1 = maxX - padX;
          const y0 = minY + padY, y1 = maxY - padY;
          const treePos = [];
          const gridStep = Math.max(11, Math.min(18, (x1 - x0) / 14));
          let seed = 1337;
          const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
          if (x1 > x0 && y1 > y0) {
            for (let gx = x0; gx <= x1; gx += gridStep) {
              for (let gy = y0; gy <= y1; gy += gridStep) {
                const px = gx + (rnd() - 0.5) * gridStep * 0.65;
                const py = gy + (rnd() - 0.5) * gridStep * 0.65;
                if (excludeRingsM.some(r => pointInRing([px, py], r))) continue;
                if (rnd() > 0.52) treePos.push([px, py, 0, 0.72 + rnd() * 0.42]);
              }
            }
          }
          if (treePos.length) addInstancedTreesToScene(scene, treePos, 0);
        }
      }

      return { mc: mc0, mScale: scale, scene, camera: new THREE.Camera() };
    };

    return {
      id,
      type: 'custom',
      renderingMode: '3d',
      onAdd(map, gl) {
        mapRef = map;
        const loader = new THREE.TextureLoader();
        loader.setCrossOrigin('anonymous');
        const trigger = () => {
          if (!readyNotified && towerObjs.some(o => o.isReady())) {
            readyNotified = true;
            if (typeof onFacadeReady === 'function') onFacadeReady();
          }
          map.triggerRepaint();
        };

        for (const [k, info] of entries) {
          const obj = buildTowerObject(k, info, loader, trigger);
          if (obj) towerObjs.push(obj);
        }
        envObj = buildEnvExtras(loader, trigger);

        renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
        renderer.autoClear = false;
        trigger();
      },
      render(gl, arg) {
        if (!renderer || !visibleFlag) return;
        const matArr = (arg && arg.defaultProjectionData && arg.defaultProjectionData.mainMatrix) || arg;
        if (!matArr) return;
        const mainProj = new THREE.Matrix4().fromArray(matArr);
        renderer.resetState();
        renderer.clearDepth();

        if (envObj) {
          const w = new THREE.Matrix4().makeTranslation(envObj.mc.x, envObj.mc.y, envObj.mc.z)
            .scale(new THREE.Vector3(envObj.mScale, -envObj.mScale, envObj.mScale));
          envObj.camera.projectionMatrix.copy(mainProj).multiply(w);
          renderer.render(envObj.scene, envObj.camera);
        }

        for (const obj of towerObjs) {
          if (!obj.uniforms.uTex.value) continue;
          const world = new THREE.Matrix4().makeTranslation(obj.mc.x, obj.mc.y, obj.mc.z)
            .scale(new THREE.Vector3(obj.mScale, -obj.mScale, obj.mScale));
          obj.camera.projectionMatrix.copy(mainProj).multiply(world);
          tmpVec4.set(0, 0, 1, 0).applyMatrix4(tmpMat4.copy(obj.camera.projectionMatrix).invert());
          if (Math.abs(tmpVec4.w) > 1e-12) {
            obj.uniforms.uEye.value.set(tmpVec4.x / tmpVec4.w, tmpVec4.y / tmpVec4.w, tmpVec4.z / tmpVec4.w);
          }
          renderer.render(obj.scene, obj.camera);
        }
      },
      onRemove() {
        const scenes = [...towerObjs.map(o => o.scene), envObj?.scene].filter(Boolean);
        if (window.GHUB_RUNTIME?.disposeThree) window.GHUB_RUNTIME.disposeThree(renderer, scenes);
        else renderer?.dispose();
        towerObjs.length = 0;
        envObj = null;
        renderer = null;
      },
      setVisible(v) { visibleFlag = !!v; if (mapRef) mapRef.triggerRepaint(); },
      setSelectedFloor(floorNum) {
        const f = Number(floorNum);
        for (const obj of towerObjs) {
          obj.uniforms.uHi.value.set(Number.isFinite(f) ? f - 0.1 : -1, Number.isFinite(f) ? f + 0.1 : -2);
        }
        if (mapRef) mapRef.triggerRepaint();
      },
      setCutFloor(floorNum) {
        const f = Number(floorNum);
        const active = Number.isFinite(f) && f > 0;
        for (const obj of towerObjs) {
          obj.uniforms.uMaxF.value = active ? f + 0.05 : 999;
        }
        if (mapRef) mapRef.triggerRepaint();
      }
    };
  }

  function setTexSrgb(THREE, tex) {
    if (!tex) return tex;
    if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    else if ('encoding' in tex && THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function buildZUpHouseWallGeo(THREE, allSidesFacade) {
    const pos = [], nrm = [], uv = [];
    const pushQuad = (a, b, c, d, nx, ny, nz) => {
      const pts = [a, b, c, a, c, d];
      const uvs = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
      for (let i = 0; i < 6; i++) {
        pos.push(pts[i][0], pts[i][1], pts[i][2]);
        nrm.push(nx, ny, nz);
        uv.push(uvs[i][0], uvs[i][1]);
      }
    };
    // Front (-Y) and Back (+Y) faces (materialIndex 0 = main facade)
    pushQuad([-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, -0.5, 1], [-0.5, -0.5, 1], 0, -1, 0);
    pushQuad([0.5, 0.5, 0], [-0.5, 0.5, 0], [-0.5, 0.5, 1], [0.5, 0.5, 1], 0, 1, 0);
    // Left (-X) and Right (+X) side faces (materialIndex 0 if detached villa, else 1 = party stucco)
    pushQuad([-0.5, 0.5, 0], [-0.5, -0.5, 0], [-0.5, -0.5, 1], [-0.5, 0.5, 1], -1, 0, 0);
    pushQuad([0.5, -0.5, 0], [0.5, 0.5, 0], [0.5, 0.5, 1], [0.5, -0.5, 1], 1, 0, 0);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (allSidesFacade) {
      geo.addGroup(0, 24, 0);
    } else {
      geo.addGroup(0, 12, 0);
      geo.addGroup(12, 12, 1);
    }
    return geo;
  }

  function buildMansardRoofGeo(THREE) {
    const verts = [
      [-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0],
      [-0.36, -0.36, 0.8], [0.36, -0.36, 0.8], [0.36, 0.36, 0.8], [-0.36, 0.36, 0.8],
      [-0.288, -0.288, 1], [0.288, -0.288, 1], [0.288, 0.288, 1], [-0.288, 0.288, 1]
    ];
    const quads = [
      [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
      [4, 5, 9, 8], [5, 6, 10, 9], [6, 7, 11, 10], [7, 4, 8, 11],
      [8, 9, 10, 11]
    ];
    const pos = [], uv = [];
    for (const [a, b, c, d] of quads) {
      for (const idx of [a, b, c, a, c, d]) {
        const v = verts[idx];
        pos.push(v[0], v[1], v[2]);
        uv.push((v[0] + v[1] + 1) * 2, v[2] * 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    return geo;
  }

  function buildGableRoofGeo(THREE) {
    const c0 = [-0.5, -0.5, 0], c1 = [0.5, -0.5, 0], c2 = [0.5, 0.5, 0], c3 = [-0.5, 0.5, 0];
    const r0 = [0, -0.28, 1], r1 = [0, 0.28, 1];
    const tris = [c0, c1, r0, c1, c2, r1, c1, r1, r0, c2, c3, r1, c3, c0, r0, c3, r0, r1];
    const pos = new Float32Array(tris.length * 3);
    const uv = new Float32Array(tris.length * 2);
    for (let i = 0; i < tris.length; i++) {
      const pt = tris[i];
      pos[i * 3] = pt[0]; pos[i * 3 + 1] = pt[1]; pos[i * 3 + 2] = pt[2];
      uv[i * 2] = (pt[0] + 0.5) * 3;
      uv[i * 2 + 1] = (pt[1] + 0.5) * 3 + pt[2] * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    return geo;
  }

  function drawArchWindow(ctx, x, y, w, h, fillGlass, frameCol, lw) {
    const r = w * 0.5;
    const path = (pad) => {
      ctx.beginPath();
      ctx.moveTo(x - pad, y + h + pad);
      ctx.lineTo(x - pad, y + r);
      ctx.arc(x + r, y + r, r + pad, Math.PI, 0);
      ctx.lineTo(x + w + pad, y + h + pad);
      ctx.closePath();
    };
    ctx.fillStyle = frameCol;
    path(lw);
    ctx.fill();
    ctx.fillStyle = fillGlass;
    path(0);
    ctx.fill();
    ctx.fillStyle = frameCol;
    ctx.fillRect(x + r - 1.5, y + r * 0.4, 3, h - r * 0.4);
    ctx.fillRect(x, y + r, w, 3);
  }

  function buildGhubFacadeTexture(THREE, kind, arch, floors) {
    const flCount = Math.max(2, Math.min(6, Number(floors) || (kind === 'lk' ? 4 : 3)));
    const W = 512;
    const drawGlassPane = (ctx, x, y, w, h, tintTop, tintBot, warmCurtain) => {
      const gr = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
      gr.addColorStop(0, tintTop);
      gr.addColorStop(1, tintBot);
      ctx.fillStyle = gr;
      ctx.fillRect(x, y, w, h);
      // Soft diagonal sky specular highlight
      ctx.fillStyle = 'rgba(225,240,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 2);
      ctx.lineTo(x + w * 0.48, y + 2);
      ctx.lineTo(x + w * 0.16, y + h - 2);
      ctx.lineTo(x + 2, y + h - 2);
      ctx.closePath();
      ctx.fill();
      if (warmCurtain) {
        ctx.fillStyle = 'rgba(248,220,168,0.22)';
        ctx.fillRect(x + w * 0.56, y + 3, w * 0.4, h - 6);
      }
    };
    const finishTex = (cv) => {
      const tx = new THREE.CanvasTexture(cv);
      tx.anisotropy = 8;
      tx.minFilter = THREE.LinearMipmapLinearFilter;
      tx.magFilter = THREE.LinearFilter;
      tx.generateMipmaps = true;
      return setTexSrgb(THREE, tx);
    };

    if (arch === 'kpl' || arch === 'kps') {
      const hs = [arch === 'kpl' ? 3.9 : 4.1, ...Array.from({ length: Math.max(0, flCount - 1) }, () => 3.4)];
      const pxM = 224 / 3.4;
      const H = Math.round(hs.reduce((a, b) => a + b, 0) * pxM);
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      const glow = (gx, gy, gw, gh) => {
        const gr = ctx.createLinearGradient(0, gy, 0, gy + gh);
        gr.addColorStop(0, '#f8dfa8'); gr.addColorStop(1, '#c98f4c');
        ctx.fillStyle = gr; ctx.fillRect(gx, gy, gw, gh);
        ctx.fillStyle = 'rgba(255,255,255,0.26)';
        ctx.fillRect(gx + gw * 0.06, gy + gh * 0.05, gw * 0.14, gh * 0.85);
      };
      const glassBay = (gx, gy, gw, gh, fr, cols = 3) => {
        ctx.fillStyle = fr; ctx.fillRect(gx - 5, gy - 5, gw + 10, gh + 10);
        drawGlassPane(ctx, gx, gy, gw, gh, '#486075', '#688296', true);
        ctx.fillStyle = fr;
        for (let k = 1; k < cols; k++) ctx.fillRect(gx + gw * k / cols - 2, gy, 4, gh);
        ctx.fillRect(gx, gy + gh * 0.62, gw, 3);
      };
      const woodFin = (wx, wy, ww, wh) => {
        ctx.fillStyle = '#6f5238'; ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = '#ba8e5f';
        for (let k = wx + 3; k < wx + ww - 3; k += 12) ctx.fillRect(k, wy, 7, wh);
      };
      let y = H;
      for (let f = 0; f < hs.length; f++) {
        const fh = hs[f] * pxM;
        y -= fh;
        if (arch === 'kps') {
          ctx.fillStyle = f < 2 ? '#8f8b84' : '#45484d';
          ctx.fillRect(0, y, W, fh);
          if (f === 0) {
            glow(W * 0.06, y + fh * 0.3, W * 0.88, fh * 0.7);
            ctx.fillStyle = '#26282b'; ctx.fillRect(W * 0.06, y + fh * 0.12, W * 0.88, fh * 0.16);
            ctx.fillStyle = '#e9e4da'; ctx.fillRect(W * 0.36, y + fh * 0.17, W * 0.28, fh * 0.06);
          } else if (f === 1) {
            glow(W * 0.06, y + fh * 0.08, W * 0.88, fh * 0.84);
            ctx.fillStyle = '#4a4c50';
            for (const xFrac of [0.27, 0.5, 0.73]) ctx.fillRect(W * xFrac - 3, y + fh * 0.08, 6, fh * 0.84);
          } else {
            ctx.fillStyle = '#f3f2ee'; ctx.fillRect(W * 0.04, y + fh * 0.04, W * 0.72, fh * 0.92);
            ctx.fillStyle = '#45484d'; ctx.fillRect(W * 0.1, y + fh * 0.1, W * 0.6, fh * 0.86);
            glassBay(W * 0.12, y + fh * 0.14, W * 0.56, fh * 0.78, '#2b2d30', 4);
            ctx.fillStyle = 'rgba(210,234,248,0.52)'; ctx.fillRect(W * 0.1, y + fh * 0.64, W * 0.6, fh * 0.28);
            woodFin(W * 0.8, y, W * 0.16, fh);
          }
          continue;
        }
        if (f === 0) {
          ctx.fillStyle = '#5f574f'; ctx.fillRect(0, y, W, fh);
          glow(W * 0.12, y + fh * 0.12, W * 0.76, fh * 0.88);
          ctx.fillStyle = '#c99b78'; ctx.fillRect(0, y, W, fh * 0.07);
          continue;
        }
        ctx.fillStyle = f === 1 ? '#8c7e6e' : '#ece4d6';
        ctx.fillRect(0, y, W, fh);
        glassBay(W * 0.1, y + fh * 0.12, W * 0.62, fh * 0.8, '#222427', 3);
        woodFin(W * 0.8, y + fh * 0.04, W * 0.15, fh * 0.92);
      }
      return finishTex(cv);
    }

    const style = (arch === 'mod' || arch === 'gry') ? 'mod'
      : (arch === 'ny' || arch === 'mht') ? 'ny'
      : (arch === 'gum' || arch === 'eu') ? 'gum'
      : (arch === 'med' ? 'med' : (arch === 'cls' || arch === 'man' ? 'cls' : 'std'));
    const pxF = kind === 'lk' ? 224 : 232;
    const H = flCount * pxF;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const wallBg = style === 'ny' ? '#b37a5a'
      : style === 'gum' ? '#e9d6b5'
      : style === 'med' ? '#f5ede0'
      : style === 'cls' ? '#faf7f1'
      : style === 'mod' ? '#eff0f2'
      : (kind === 'lk' ? '#f3ede2' : '#f7f3ec');
    ctx.fillStyle = wallBg;
    ctx.fillRect(0, 0, W, H);
    const fh = H / flCount;

    if (style === 'ny') {
      // New York / Manhattan warm brick & black steel loft elevation
      ctx.fillStyle = 'rgba(72,38,24,0.14)';
      for (let ry = 0; ry < H; ry += 14) ctx.fillRect(0, ry, W, 2);
      const bays = kind === 'lk' ? 2 : 3;
      const bayW = W / bays;
      for (let f = 0; f < flCount; f++) {
        const y = H - (f + 1) * fh;
        if (f === 0) {
          ctx.fillStyle = '#474340'; ctx.fillRect(0, y, W, fh);
          ctx.fillStyle = '#d4cabd'; ctx.fillRect(0, y, W, 14);
          const gr = ctx.createLinearGradient(0, y + 24, 0, y + fh);
          gr.addColorStop(0, '#f5d59c'); gr.addColorStop(1, '#b67d3d');
          ctx.fillStyle = gr; ctx.fillRect(28, y + 26, W - 56, fh - 34);
          ctx.fillStyle = '#252629';
          for (let px = 28; px <= W - 28; px += (W - 56) / 3) ctx.fillRect(px - 4, y + 24, 8, fh - 30);
          ctx.fillRect(24, y + 22, W - 48, 12);
          continue;
        }
        ctx.fillStyle = '#dfd5c6'; ctx.fillRect(0, y + fh - 12, W, 12);
        ctx.fillStyle = 'rgba(40,24,18,0.28)'; ctx.fillRect(0, y + fh, W, 5);
        for (let b = 0; b < bays; b++) {
          const wx = b * bayW + bayW * 0.16, ww = bayW * 0.68, wy = y + fh * 0.14, wh = fh * 0.68;
          ctx.fillStyle = '#24272c'; ctx.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
          drawGlassPane(ctx, wx, wy, ww, wh, '#2e3e4d', '#495f72', f % 2 === 1);
          ctx.fillStyle = '#24272c';
          ctx.fillRect(wx + ww * 0.5 - 2.5, wy, 5, wh);
          ctx.fillRect(wx, wy + wh * 0.36, ww, 4);
          ctx.fillRect(wx, wy + wh * 0.68, ww, 4);
          ctx.fillStyle = '#d8cbb8'; ctx.fillRect(wx - 10, wy + wh + 6, ww + 20, 8);
        }
      }
      ctx.fillStyle = '#33363b'; ctx.fillRect(0, 0, W, 24);
      ctx.fillStyle = '#dfd4c4'; ctx.fillRect(0, 24, W, 6);
      return finishTex(cv);
    }

    if (style === 'std') {
      for (let f = 0; f < flCount; f++) {
        const y = H - (f + 1) * fh;
        ctx.fillStyle = '#d9cfbf'; ctx.fillRect(0, y + fh - 10, W, 10);
        ctx.fillStyle = 'rgba(90,78,64,0.22)'; ctx.fillRect(0, y + fh, W, 5);
        if (f === 0) {
          ctx.fillStyle = '#e5dac7'; ctx.fillRect(0, y, W, fh);
          ctx.fillStyle = '#5b4636'; ctx.fillRect(W * 0.1, y + fh * 0.2, W * 0.32, fh * 0.76);
          drawGlassPane(ctx, W * 0.48, y + fh * 0.2, W * 0.42, fh * 0.64, '#364a5b', '#4d6578', true);
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6;
          ctx.strokeRect(W * 0.48, y + fh * 0.2, W * 0.42, fh * 0.64);
          continue;
        }
        const nWin = kind === 'lk' ? 2 : 3;
        const stepW = W / nWin;
        for (let b = 0; b < nWin; b++) {
          const rx = b * stepW + stepW * 0.16, rw = stepW * 0.68;
          ctx.fillStyle = '#ffffff'; ctx.fillRect(rx - 8, y + fh * 0.12 - 8, rw + 16, fh * 0.62 + 16);
          drawGlassPane(ctx, rx, y + fh * 0.12, rw, fh * 0.62, '#344656', '#50677a', b % 2 === 0);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(rx + rw * 0.5 - 3, y + fh * 0.12, 6, fh * 0.62);
          ctx.fillRect(rx, y + fh * 0.42, rw, 5);
          ctx.fillStyle = '#e8e2d8'; ctx.fillRect(rx - 14, y + fh * 0.68, rw + 28, fh * 0.08);
          ctx.strokeStyle = '#6c665e'; ctx.lineWidth = 3;
          for (let bx = rx - 12; bx < rx + rw + 14; bx += 14) {
            ctx.beginPath(); ctx.moveTo(bx, y + fh * 0.66); ctx.lineTo(bx, y + fh * 0.78); ctx.stroke();
          }
        }
      }
      return finishTex(cv);
    }

    const bays = kind === 'lk' ? (style === 'mod' ? 1 : 2) : (style === 'mod' ? 2 : 3);
    const bayW = W / bays;
    for (let f = 0; f < flCount; f++) {
      const y = H - (f + 1) * fh;
      if (style === 'mod') {
        ctx.fillStyle = '#6a7079'; ctx.fillRect(0, y + fh - 14, W, 14);
        ctx.fillStyle = 'rgba(20,28,36,0.28)'; ctx.fillRect(0, y + fh, W, 6);
        for (let b = 0; b < bays; b++) {
          const gx = b * bayW + bayW * 0.08, gw = bayW * (bays === 1 ? 0.64 : 0.84);
          ctx.fillStyle = '#28323c'; ctx.fillRect(gx - 4, y + fh * 0.08, gw + 8, fh * 0.8);
          drawGlassPane(ctx, gx, y + fh * 0.1, gw, fh * 0.76, '#2b3e4f', '#4b667d', f === 0 || (f + b) % 2 === 0);
          ctx.fillStyle = '#5c646e';
          for (let mx = gx + gw / 3; mx < gx + gw - 4; mx += gw / 3) ctx.fillRect(mx - 2, y + fh * 0.1, 4, fh * 0.76);
        }
        if (bays === 1) {
          ctx.fillStyle = '#9c6c46';
          for (let wx = W * 0.75; wx < W * 0.96; wx += 14) ctx.fillRect(wx, y + fh * 0.06, 8, fh * 0.86);
        }
        if (f > 0) {
          ctx.fillStyle = 'rgba(204,228,244,0.45)'; ctx.fillRect(W * 0.04, y + fh * 0.62, W * 0.92, fh * 0.24);
          ctx.fillStyle = '#539441'; ctx.fillRect(0, y + fh * 0.84, W, fh * 0.08);
          ctx.fillStyle = '#74b857';
          for (let px = 8; px < W; px += 22) ctx.fillRect(px, y + fh * 0.8, 13, fh * 0.06);
        }
        continue;
      }

      const isMed = style === 'med';
      const isGum = style === 'gum';
      if (f === 0) {
        // Rusticated stone plinth base
        ctx.fillStyle = isGum ? '#d7be96' : isMed ? '#e4d5bc' : '#ebe4d8';
        ctx.fillRect(0, y, W, fh);
        ctx.fillStyle = 'rgba(110,95,78,0.16)';
        for (let sy = y + 18; sy < y + fh; sy += 24) ctx.fillRect(0, sy, W, 2);
      }
      // Floor cornice belt + subtle cast shadow below
      ctx.fillStyle = isGum ? '#c9ae84' : isMed ? '#d8c8ae' : '#f4f0e8';
      ctx.fillRect(0, y + fh - (isMed ? 12 : 16), W, isMed ? 12 : 16);
      ctx.fillStyle = 'rgba(95,85,72,0.28)';
      ctx.fillRect(0, y + fh - (isMed ? 15 : 19), W, 4);

      const glassCol = isMed ? '#3483a3' : isGum ? '#3f5666' : '#354555';
      const frameCol = isMed ? '#f7f1e7' : isGum ? '#f9f2e4' : '#fdfbf8';
      for (let b = 0; b < bays; b++) {
        const aw = bayW * (f === 0 ? 0.64 : 0.52);
        const ax = b * bayW + (bayW - aw) * 0.5;
        const ah = fh * (f === 0 ? 0.76 : 0.64);
        drawArchWindow(ctx, ax, y + fh * (f === 0 ? 0.16 : 0.12), aw, ah, glassCol, frameCol, f === 0 ? 11 : 8);
        // Subtle sunlit glass reflection inside arch
        ctx.fillStyle = 'rgba(225,244,255,0.22)';
        ctx.fillRect(ax + aw * 0.12, y + fh * 0.3, aw * 0.24, ah * 0.52);
        if (f === 0) {
          ctx.fillStyle = 'rgba(250,218,154,0.28)';
          ctx.fillRect(ax + 4, y + fh * 0.42, aw - 8, ah * 0.46);
        }
        if (f > 0) {
          const by = y + fh * 0.66;
          ctx.fillStyle = isMed ? 'rgba(38,52,62,0.88)' : '#f2ede4';
          ctx.fillRect(ax - 14, by, aw + 28, 5);
          for (let rx = ax - 10; rx < ax + aw + 12; rx += isMed ? 10 : 14) {
            ctx.fillRect(rx, by, isMed ? 3 : 6, fh * 0.14);
          }
          ctx.fillStyle = isMed ? '#cab79b' : '#ebe4d8';
          ctx.fillRect(ax - 18, by + fh * 0.13, aw + 36, 9);
          ctx.fillStyle = 'rgba(80,70,58,0.26)';
          ctx.fillRect(ax - 16, by + fh * 0.13 + 9, aw + 32, 5);
        }
      }
    }
    if (style === 'cls' || style === 'gum') {
      ctx.fillStyle = '#fdfbf7'; ctx.fillRect(0, 0, W, 24);
      ctx.fillStyle = 'rgba(110,100,85,0.38)'; ctx.fillRect(0, 24, W, 6);
    }
    return finishTex(cv);
  }

  function buildGhubRoofTexture(THREE, roofHex, isMansard) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const ctx = cv.getContext('2d');
    const base = new THREE.Color(roofHex || (isMansard ? '#565c66' : '#9c4c34'));
    const shadeHex = f => '#' + base.clone().multiplyScalar(f).getHexString();
    ctx.fillStyle = '#' + base.getHexString();
    ctx.fillRect(0, 0, 256, 256);
    if (isMansard) {
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 ? shadeHex(0.86) : shadeHex(1.12);
        ctx.fillRect(0, i * 16, 256, 3);
        for (let c = 0; c < 12; c++) {
          ctx.fillStyle = 'rgba(20,24,32,0.22)';
          ctx.fillRect((c * 24 + (i % 2) * 12) % 256, i * 16, 2, 16);
        }
      }
      // Crisp European dormer windows along mansard slope
      for (let d = 0; d < 4; d++) {
        const dx = 16 + d * 64;
        ctx.fillStyle = 'rgba(18,22,28,0.35)'; ctx.fillRect(dx - 3, 78, 38, 66);
        ctx.fillStyle = '#f5f2eb'; ctx.fillRect(dx, 74, 32, 62);
        ctx.fillStyle = '#2f3d4d'; ctx.fillRect(dx + 5, 82, 22, 46);
        ctx.fillStyle = 'rgba(200,228,248,0.28)'; ctx.fillRect(dx + 7, 84, 8, 36);
        ctx.fillStyle = '#f5f2eb'; ctx.fillRect(dx + 15, 82, 3, 46); ctx.fillRect(dx + 5, 102, 22, 3);
      }
    } else {
      // Sunlit Spanish / Mediterranean scalloped barrel clay tiles
      for (let r = 0; r < 12; r++) {
        const ry = r * 22;
        const gr = ctx.createLinearGradient(0, ry, 0, ry + 22);
        gr.addColorStop(0, shadeHex(1.14));
        gr.addColorStop(0.65, '#' + base.getHexString());
        gr.addColorStop(1, shadeHex(0.76));
        ctx.fillStyle = gr;
        ctx.fillRect(0, ry, 256, 22);
        for (let c = 0; c < 14; c++) {
          const cx = (c * 20 + (r % 2) * 10) % 256;
          ctx.fillStyle = 'rgba(42,18,10,0.34)';
          ctx.fillRect(cx, ry, 3, 22);
          ctx.fillStyle = 'rgba(255,220,190,0.14)';
          ctx.fillRect(cx + 4, ry + 2, 5, 16);
        }
      }
    }
    const tx = new THREE.CanvasTexture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.anisotropy = 8;
    tx.minFilter = THREE.LinearMipmapLinearFilter;
    tx.magFilter = THREE.LinearFilter;
    tx.generateMipmaps = true;
    return setTexSrgb(THREE, tx);
  }

  function inferLotArchStyle(code, props, zoneList) {
    const zText = String(props?.zone || '').toLowerCase();
    const kText = String(props?.kind || '').toLowerCase();
    const codeU = String(code || '').toUpperCase();
    const isBT = props?.bt != null ? !!props.bt : (/BT|DL|SL|V/i.test(codeU) || /biệt thự|song lập|đơn lập|tam lập|tứ lập/i.test(kText));
    const kind = isBT ? 'bt' : 'lk';
    const isFlat = /shophouse|tmdv|mod|gry/i.test(zText + ' ' + kText);
    if (props?.arch) {
      const a = props.arch;
      return {
        kind: isBT ? 'bt' : 'lk',
        arch: a,
        roofStyle: (a === 'mod' || a === 'gry' || a === 'ny' || a === 'mht') ? 'flat' : (a === 'med' ? 'gable' : 'mansard'),
        roofColor: props.roofColor || (a === 'med' ? '#a64d32' : a === 'gum' ? '#6d4b3c' : (a === 'mod' || a === 'gry' || a === 'ny') ? '#4a505a' : '#535964')
      };
    }
    // Vinhomes The Gallery (Little Ginza / Little Gum / Little Soho) explicit lot prefix mapping
    if (/\.GUM|LGU|GUM/.test(codeU)) {
      return { kind: 'lk', arch: 'gum', roofStyle: 'mansard', roofColor: '#6b4d3e' };
    }
    if (/\.SOH|LSO|SOH|MHT|NY/.test(codeU)) {
      return { kind: 'lk', arch: 'ny', roofStyle: 'flat', roofColor: '#3f4248' };
    }
    if (/\.GIN|LGI|GIN/.test(codeU)) {
      return { kind: 'lk', arch: 'mod', roofStyle: 'flat', roofColor: '#4c525c' };
    }
    let arch = 'cls';
    let roofColor = '#545a65';
    let roofStyle = 'mansard';
    const allHint = (zText + ' ' + kText + ' ' + codeU).toLowerCase();
    if (/địa trung hải|vịnh mây|san hô|phú quý|châu âu|biển|marina|tropical|mặt trời|tài lộc|nhiệt đới/.test(allHint)) {
      arch = 'med'; roofStyle = 'gable'; roofColor = '#a64d32';
    } else if (/new york|manhattan|soho/.test(allHint)) {
      arch = 'ny'; roofStyle = 'flat'; roofColor = '#43464c';
    } else if (/gum nga|đông âu/.test(allHint)) {
      arch = 'gum'; roofStyle = 'mansard'; roofColor = '#6b4d3e';
    } else if (/thời đại|hiện đại|thịnh vượng|ngọc|ginza|shophouse|tmdv/.test(allHint) || isFlat) {
      arch = 'mod'; roofStyle = 'flat'; roofColor = '#4a505a';
    } else if (/tinh hoa|đông dương|bạch vân|cát tường|ánh sao|thiên hà|golf|biệt thự|song lập|đơn lập/.test(allHint)) {
      arch = 'cls'; roofStyle = 'mansard'; roofColor = '#4f5561';
    }
    if (!props?.zone && Array.isArray(zoneList) && zoneList.length && props?._lngLat) {
      const [ln, lt] = props._lngLat;
      const mz = zoneList.find(z => z.bbox && ln >= z.bbox[0] && ln <= z.bbox[2] && lt >= z.bbox[1] && lt <= z.bbox[3]);
      if (mz) {
        const zn = String(mz.name || mz.key || '').toLowerCase();
        if (/little gum/.test(zn)) { arch = 'gum'; roofStyle = 'mansard'; roofColor = '#6b4d3e'; }
        else if (/little soho/.test(zn)) { arch = 'ny'; roofStyle = 'flat'; roofColor = '#43464c'; }
        else if (/little ginza/.test(zn)) { arch = 'mod'; roofStyle = 'flat'; roofColor = '#4a505a'; }
        else if (/mặt trời|phú quý|tài lộc|vịnh mây|san hô|nhiệt đới|biển/.test(zn)) {
          arch = 'med'; roofStyle = 'gable'; roofColor = '#a64d32';
        } else if (/thịnh vượng|thời đại|ánh sao/.test(zn)) {
          arch = 'mod'; roofStyle = 'flat'; roofColor = '#4a505a';
        }
      }
    }
    return { kind, arch, roofStyle, roofColor };
  }

  // Create complete low-rise 3D architectural layer (Multi-style GLB + Canvas2D G-Hub Facades/Roofs + Vector Trees)
  function createLowRiseRealismLayer({ id = 'gh-lr-models', geo, center } = {}) {
    if (!geo || !window.THREE) return null;
    const THREE = window.THREE;
    const refCenter = center || (geo.bbox ? [(geo.bbox[0] + geo.bbox[2]) * 0.5, (geo.bbox[1] + geo.bbox[3]) * 0.5] : [105.85, 21.02]);

    let mapRef = null;
    let renderer = null;
    let visibleFlag = true;
    const { mc0, scale, toM } = mercatorTools(refCenter);
    const scene = new THREE.Scene();
    const camera = new THREE.Camera();

    const lit = geo.lighting || {};
    scene.add(new THREE.AmbientLight(0xffffff, 0.56));
    scene.add(new THREE.HemisphereLight(new THREE.Color(lit.sky || '#eef5ff'), new THREE.Color('#9c9284'), 0.54));
    const sun = new THREE.DirectionalLight(new THREE.Color(lit.sunColor || '#fff2dd'), 0.78);
    const sv = Array.isArray(lit.sun) ? lit.sun : [-0.72, -0.42, 0.56];
    sun.position.set(sv[0] * 300, sv[1] * 300, Math.abs(sv[2]) * 380);
    scene.add(sun);

    const resolveHouseGlbDef = (kind, arch) => {
      const hg = geo.houseGlb;
      if (!hg) return null;
      const k = kind === 'sh' ? 'sh' : (kind === 'dl' ? 'dl' : (kind === 'lkb' ? 'lkb' : (kind === 'bt' ? 'bt' : 'lk')));
      if (arch && hg.styles?.[arch]) {
        return hg.styles[arch][k] || hg.styles[arch][kind] || hg.styles[arch].lk || hg.styles[arch].bt || null;
      }
      return hg[arch] || hg[k] || (hg.sh && hg.shArches?.includes(arch) ? hg.sh : null) || hg.lk || null;
    };

    // Collect normalized house instances from geo.houses OR geo.lotFeatures OR geo.lots3d
    const items = [];
    const extractPolyHouse = (code, ring, props = {}) => {
      if (!Array.isArray(ring) || ring.length < 3) return;
      const pts = ring.map(toM);
      let bestLen = 0, ux = 1, uy = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        if (len > bestLen) { bestLen = len; ux = dx / len; uy = dy / len; }
      }
      const vx = -uy, vy = ux;
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (const [x, y] of pts) {
        const u = x * ux + y * uy, v = x * vx + y * vy;
        if (u < minU) minU = u; if (u > maxU) maxU = u;
        if (v < minV) minV = v; if (v > maxV) maxV = v;
      }
      const spanU = maxU - minU, spanV = maxV - minV;
      const midU = (minU + maxU) * 0.5, midV = (minV + maxV) * 0.5;
      const cx = midU * ux + midV * vx, cy = midU * uy + midV * vy;
      const uIsDepth = spanU >= spanV;
      const inferred = inferLotArchStyle(code, { ...props, _lngLat: ring[0] }, geo.zones);
      const isVilla = (props.kindRaw || inferred.kind) === 'bt' || (props.kindRaw || inferred.kind) === 'dl';
      let w = Math.max(4.4, (uIsDepth ? spanV : spanU) * (isVilla ? 0.72 : 0.90));
      let d = Math.max(6.2, (uIsDepth ? spanU : spanV) * (isVilla ? 0.68 : 0.76));
      let yaw = uIsDepth ? Math.atan2(vy, vx) : Math.atan2(uy, ux);
      // Orient facade toward exact street frontage if geo.lotFront[code] or props.frontDeg is available
      const lf = geo.lotFront?.[code];
      if (Array.isArray(lf) && lf.length >= 4) {
        const pA = toM([lf[0], lf[1]]), pB = toM([lf[2], lf[3]]);
        const fdx = pB[0] - pA[0], fdy = pB[1] - pA[1];
        if (Math.hypot(fdx, fdy) > 0.05) {
          // Front face normal in buildZUpHouseWallGeo is -Y, so rotate local -Y to match (fdx, fdy)
          const frontYaw = Math.atan2(fdy, fdx) + Math.PI * 0.5;
          const diff = Math.abs(Math.atan2(Math.sin(frontYaw - yaw), Math.cos(frontYaw - yaw)));
          if (diff > Math.PI * 0.25 && diff < Math.PI * 0.75) {
            const tmp = w; w = d; d = tmp;
          }
          yaw = frontYaw;
        }
      } else if (Number.isFinite(props.frontDeg)) {
        const rad = ((90 - props.frontDeg) * Math.PI) / 180;
        yaw = rad + Math.PI * 0.5;
      }
      const rawH = Number(props.h);
      const h = rawH ? (isVilla ? Math.min(rawH, 12.6) : rawH) : (isVilla ? 11.4 : 14.4);
      items.push({
        mx: cx, my: cy, w: Math.min(18, w), d: Math.min(22, d), yaw, h,
        zone: props.zone || '',
        kind: props.kindRaw || inferred.kind,
        arch: props.arch || inferred.arch,
        roofStyle: props.roofStyle || inferred.roofStyle,
        roofColor: props.roofColor || inferred.roofColor,
        floors: Number(props.floors) || Math.max(2, Math.min(5, Math.round(h / 3.4)))
      });
    };

    if (Array.isArray(geo.houses) && geo.houses.length) {
      const shSet = new Set(geo.houseGlb?.shArches || ['kps', 'hts', 'tsb', 'tsd', 'sh']);
      for (const h of geo.houses) {
        const [, lng, lat, w, d, yaw, ht, kind, rCol, arch, floors] = h;
        const [mx, my] = toM([lng, lat]);
        const isFlat = kind === 'sh' || shSet.has(arch) || arch === 'mod' || arch === 'gry' || geo.housePalette?.[arch]?.style === 'flat' || geo.housePalette?.[kind]?.style === 'flat';
        const roofStyle = isFlat ? 'flat' : (arch === 'med' ? 'gable' : 'mansard');
        const hVal = Number(ht) || (isFlat ? 15.5 : 13.5);
        items.push({
          mx, my, w: Number(w) || 5.5, d: Number(d) || 12, yaw: Number(yaw) || 0, h: hVal,
          kind: kind || 'lk', arch: arch || '', roofStyle,
          roofColor: rCol || geo.housePalette?.[arch]?.roof || geo.housePalette?.[kind]?.roof || (arch === 'med' ? '#a64d32' : '#565c66'),
          floors: Number(floors) || Math.max(2, Math.min(5, Math.round(hVal / 3.4)))
        });
      }
    } else if (Array.isArray(geo.lotFeatures) && geo.lotFeatures.length) {
      for (const feat of geo.lotFeatures) {
        const ring = feat.geometry?.type === 'Polygon' ? feat.geometry.coordinates?.[0] : feat.geometry?.coordinates?.[0]?.[0];
        const p = feat.properties || {};
        extractPolyHouse(p.code || feat.id || '', ring, p);
      }
    } else if (geo.lots3d && typeof geo.lots3d === 'object' && !Array.isArray(geo.lots3d)) {
      for (const [code, ring] of Object.entries(geo.lots3d)) {
        extractPolyHouse(code, ring, {});
      }
    }

    // Build shared architectural G-Hub procedural meshes bucketed by style/floors/roof
    const procWallAttachedGeo = buildZUpHouseWallGeo(THREE, false);
    const procWallDetachedGeo = buildZUpHouseWallGeo(THREE, true);
    const procMansardGeo = buildMansardRoofGeo(THREE);
    const procGableGeo = buildGableRoofGeo(THREE);
    const procFlatRoofGeo = new THREE.BoxGeometry(1.03, 1.03, 0.14).translate(0, 0, 0.93);
    const sideStuccoCache = new Map();
    const getSideMat = (arch) => {
      const col = (arch === 'mod' || arch === 'gry') ? '#555b63'
        : (arch === 'ny' || arch === 'mht') ? '#9e6c50'
        : (arch === 'gum' || arch === 'eu') ? '#dfc9a6'
        : arch === 'med' ? '#e8dac4' : '#ede5d7';
      if (!sideStuccoCache.has(col)) sideStuccoCache.set(col, new THREE.MeshLambertMaterial({ color: new THREE.Color(col) }));
      return sideStuccoCache.get(col);
    };
    const wallTexCache = new Map();
    const roofTexCache = new Map();

    const buckets = new Map();
    const glbKeyOf = (it) => {
      if (!geo.houseGlb) return '';
      const def = resolveHouseGlbDef(it.kind, it.arch);
      if (!def) return '';
      return `${it.kind}@${it.arch}`;
    };

    for (const it of items) {
      it._glbKey = glbKeyOf(it);
      const bKey = `${it.kind}|${it.arch}|${it.floors}|${it.roofStyle}|${it.roofColor}|${it._glbKey}`;
      if (!buckets.has(bKey)) buckets.set(bKey, { meta: it, list: [] });
      buckets.get(bKey).list.push(it);
    }

    const m4 = new THREE.Matrix4(), m4Zero = new THREE.Matrix4().makeScale(0, 0, 0), q = new THREE.Quaternion(), zAx = new THREE.Vector3(0, 0, 1);
    const pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const procMeshesByGlbKey = new Map();
    const bucketMeshes = [];

    for (const [, b] of buckets.entries()) {
      const { meta, list } = b;
      const isDetached = meta.kind === 'bt' || meta.kind === 'dl';
      const wKey = `${meta.kind}|${meta.arch}|${meta.floors}`;
      if (!wallTexCache.has(wKey)) {
        wallTexCache.set(wKey, new THREE.MeshLambertMaterial({ map: buildGhubFacadeTexture(THREE, meta.kind, meta.arch, meta.floors) }));
      }
      const facadeMat = wallTexCache.get(wKey);
      const wallMats = isDetached ? facadeMat : [facadeMat, getSideMat(meta.arch)];
      const wallMesh = new THREE.InstancedMesh(isDetached ? procWallDetachedGeo : procWallAttachedGeo, wallMats, list.length);

      const isFlat = meta.roofStyle === 'flat';
      const isMansard = meta.roofStyle === 'mansard';
      const rKey = `${meta.roofStyle}|${meta.roofColor}`;
      if (!roofTexCache.has(rKey)) {
        roofTexCache.set(rKey, isFlat
          ? new THREE.MeshLambertMaterial({ color: new THREE.Color(meta.roofColor || '#525864') })
          : new THREE.MeshLambertMaterial({ map: buildGhubRoofTexture(THREE, meta.roofColor, isMansard), side: THREE.DoubleSide }));
      }
      const roofGeo = isFlat ? procFlatRoofGeo : (isMansard ? procMansardGeo : procGableGeo);
      const roofMesh = new THREE.InstancedMesh(roofGeo, roofTexCache.get(rKey), list.length);

      list.forEach((it, idx) => {
        q.setFromAxisAngle(zAx, it.yaw);
        pos.set(it.mx, it.my, 0);
        const eaveH = isFlat ? it.h * 0.90 : it.h * 0.78;
        scl.set(it.w, it.d, eaveH);
        m4.compose(pos, q, scl);
        wallMesh.setMatrixAt(idx, m4);

        if (isFlat) {
          scl.set(it.w, it.d, it.h);
          m4.compose(pos, q, scl);
        } else {
          pos.set(it.mx, it.my, eaveH);
          scl.set(it.w * (isMansard ? 1.03 : 1.08), it.d * (isMansard ? 1.03 : 1.06), it.h - eaveH);
          m4.compose(pos, q, scl);
        }
        roofMesh.setMatrixAt(idx, m4);
      });

      [wallMesh, roofMesh].forEach(im => {
        im.instanceMatrix.needsUpdate = true;
        im.frustumCulled = false;
        scene.add(im);
      });
      bucketMeshes.push({ wallMesh, roofMesh, isFlat, isMansard, list });
      if (meta._glbKey) {
        if (!procMeshesByGlbKey.has(meta._glbKey)) procMeshesByGlbKey.set(meta._glbKey, []);
        procMeshesByGlbKey.get(meta._glbKey).push(wallMesh, roofMesh);
      }
    }

    // Render static yard/spot/list/palm/flower 3D trees, streetlamps & sculpted architectural landmarks
    const treeTint = lit.treeTint || [0.96, 1.0, 0.88];
    if (Array.isArray(geo.trees?.yard) && geo.trees.yard.length) {
      addInstancedTreesToScene(scene, geo.trees.yard.map(pt => [...toM(pt), 0, 0.65]), 0, treeTint);
    }
    if (Array.isArray(geo.trees?.spots) && geo.trees.spots.length) {
      addInstancedTreesToScene(scene, geo.trees.spots.map(pt => [...toM(pt), 0, 0.72]), 0, treeTint);
    }
    if (Array.isArray(geo.trees?.list) && geo.trees.list.length) {
      addInstancedTreesToScene(scene, geo.trees.list.map(pt => [...toM(pt), 0, 0.78]), 0, treeTint, { cap: 6200 });
    }
    if (Array.isArray(geo.trees?.palms) && geo.trees.palms.length) {
      addInstancedPalmsToScene(scene, geo.trees.palms.map(pt => [...toM(pt), 0, 0.86]), 0);
    }
    if (Array.isArray(geo.trees?.flowers) && geo.trees.flowers.length) {
      addInstancedTreesToScene(scene, geo.trees.flowers.map(pt => [...toM(pt), 0, 0.64]), 0, [1, 1, 1], { blossom: true, cap: 1600 });
    }
    if (Array.isArray(geo.lamps) && geo.lamps.length) {
      addInstancedLampsToScene(scene, geo.lamps.map(l => [...toM([l[0], l[1]]), l[2] || 0]));
    }
    if (Array.isArray(geo.landmarks) && geo.landmarks.length) {
      for (const lm of geo.landmarks) {
        if (lm && lm.type === 'waves') addSculptedWaveLandmark(scene, lm, toM);
      }
    }

    return {
      id,
      type: 'custom',
      renderingMode: '3d',
      onAdd(map, gl) {
        mapRef = map;
        renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
        renderer.autoClear = false;

        if (geo.trees?.url) {
          fetch(resolveUrl(geo.trees.url))
            .then(r => r.ok ? r.json() : null)
            .then(arr => {
              if (Array.isArray(arr) && arr.length) {
                addInstancedTreesToScene(scene, arr.map(pt => [...toM(pt), 0, 0.75]), 0, lit.treeTint || [0.92, 0.96, 0.84]);
                map.triggerRepaint();
              }
            })
            .catch(() => {});
        }

        // Load real GLB architectural templates (supporting multi-style houseGlb.styles + LOD for huge maps)
        if (geo.houseGlb && items.length) {
          const preferLod = items.length >= 4000;
          const byTemplate = new Map();
          for (const it of items) {
            if (!it._glbKey) continue;
            if (!byTemplate.has(it._glbKey)) byTemplate.set(it._glbKey, []);
            byTemplate.get(it._glbKey).push(it);
          }
          const urlGrpCache = new Map();
          const fetchGlb = (url) => {
            if (!urlGrpCache.has(url)) {
              urlGrpCache.set(url, fetch(resolveUrl(url)).then(r => r.ok ? r.arrayBuffer() : null).then(ab => ab ? parseGlbToGroup(ab) : null).catch(() => null));
            }
            return urlGrpCache.get(url);
          };
          const keys = [...byTemplate.keys()];
          const runBatch = async () => {
            const conc = 6;
            let cursor = 0;
            const workers = Array.from({ length: Math.min(conc, keys.length) }, async () => {
              while (cursor < keys.length) {
                const tk = keys[cursor++];
                const [k, arch] = tk.split('@');
                const def = resolveHouseGlbDef(k, arch);
                if (!def) continue;
                const glbUrl = (preferLod && def.lod) ? def.lod : def.url;
                if (!glbUrl) continue;
                let grp = await fetchGlb(glbUrl);
                if (!grp && glbUrl !== def.url && def.url) grp = await fetchGlb(def.url);
                if (!grp) continue;
                const list = byTemplate.get(tk);
                const baseW = def.w || 5, baseD = def.d || 12, baseH = def.eave || grp.userData.maxZ || 12;
                let spawned = false;
                for (const child of grp.children) {
                  let mat = child.material;
                  if (mat && mat.isMeshStandardMaterial) {
                    mat = mat.clone();
                    mat.metalness = Math.min(mat.metalness || 0, 0.08);
                    mat.roughness = Math.max(mat.roughness || 0.75, 0.75);
                  }
                  if (def.roofColor && mat && /^roof/i.test(mat.name || '') && !mat.map) {
                    if (mat === child.material) mat = mat.clone();
                    mat.color = new THREE.Color(def.roofColor);
                  }
                  const inst = new THREE.InstancedMesh(child.geometry.clone(), mat, list.length);
                  list.forEach((it, idx) => {
                    pos.set(it.mx, it.my, 0);
                    q.setFromAxisAngle(zAx, it.yaw);
                    scl.set(it.w / baseW, it.d / baseD, it.h / baseH);
                    m4.compose(pos, q, scl);
                    inst.setMatrixAt(idx, m4);
                  });
                  inst.instanceMatrix.needsUpdate = true;
                  inst.frustumCulled = false;
                  scene.add(inst);
                  spawned = true;
                }
                if (spawned && procMeshesByGlbKey.has(tk)) {
                  for (const pm of procMeshesByGlbKey.get(tk)) pm.visible = false;
                  map.triggerRepaint();
                }
              }
            });
            await Promise.all(workers);
          };
          runBatch().catch(() => {});
        }
      },
      render(gl, arg) {
        if (!renderer || !visibleFlag) return;
        const matArr = (arg && arg.defaultProjectionData && arg.defaultProjectionData.mainMatrix) || arg;
        if (!matArr) return;
        const proj = new THREE.Matrix4().fromArray(matArr);
        const world = new THREE.Matrix4().makeTranslation(mc0.x, mc0.y, mc0.z).scale(new THREE.Vector3(scale, -scale, scale));
        camera.projectionMatrix.copy(proj).multiply(world);
        renderer.resetState();
        renderer.clearDepth();
        renderer.render(scene, camera);
      },
      onRemove() {
        if (window.GHUB_RUNTIME?.disposeThree) window.GHUB_RUNTIME.disposeThree(renderer, [scene]);
        else renderer?.dispose();
        renderer = null;
      },
      setZoneFilter(zoneKey) {
        const filterAll = !zoneKey || zoneKey === 'ALL';
        for (const bm of bucketMeshes) {
          bm.list.forEach((it, idx) => {
            if (!filterAll && it.zone && it.zone !== zoneKey) {
              bm.wallMesh.setMatrixAt(idx, m4Zero);
              bm.roofMesh.setMatrixAt(idx, m4Zero);
              return;
            }
            q.setFromAxisAngle(zAx, it.yaw);
            pos.set(it.mx, it.my, 0);
            const eaveH = bm.isFlat ? it.h * 0.90 : it.h * 0.78;
            scl.set(it.w, it.d, eaveH);
            m4.compose(pos, q, scl);
            bm.wallMesh.setMatrixAt(idx, m4);
            if (bm.isFlat) {
              scl.set(it.w, it.d, it.h);
              m4.compose(pos, q, scl);
            } else {
              pos.set(it.mx, it.my, eaveH);
              scl.set(it.w * (bm.isMansard ? 1.03 : 1.08), it.d * (bm.isMansard ? 1.03 : 1.06), it.h - eaveH);
              m4.compose(pos, q, scl);
            }
            bm.roofMesh.setMatrixAt(idx, m4);
          });
          bm.wallMesh.instanceMatrix.needsUpdate = true;
          bm.roofMesh.instanceMatrix.needsUpdate = true;
        }
        if (mapRef) mapRef.triggerRepaint();
      },
      setVisible(v) { visibleFlag = !!v; if (mapRef) mapRef.triggerRepaint(); }
    };
  }

  // Mount layered asphalt carriageways, sidewalks, zebra crossings & pools on a MapLibre map
  function mountLowRiseSurfaceDetails(map, geo, beforeLayerId) {
    if (!map || !geo) return;
    const gr = geo.ground || {};
    if (geo.trafficUrl && !map.getSource('sr-roads-src')) {
      fetch(resolveUrl(geo.trafficUrl))
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (!data || !Array.isArray(data.l)) return;
          const features = data.l.map((coords, i) => ({
            type: 'Feature',
            properties: { w: (data.w && data.w[i]) || 12 },
            geometry: { type: 'LineString', coordinates: coords }
          }));
          if (!map.getSource('sr-roads-src')) {
            map.addSource('sr-roads-src', { type: 'geojson', data: { type: 'FeatureCollection', features } });
            map.addLayer({
              id: 'sr-roads-walk', type: 'line', source: 'sr-roads-src', minzoom: 13.5,
              paint: { 'line-color': gr.walk || '#c4b8a6', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 4, 18, 34] }
            }, beforeLayerId);
            map.addLayer({
              id: 'sr-roads-carr', type: 'line', source: 'sr-roads-src', minzoom: 13.5,
              paint: { 'line-color': gr.carr || '#6b6663', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 2.5, 18, 22] }
            }, beforeLayerId);
            map.addLayer({
              id: 'sr-roads-dash', type: 'line', source: 'sr-roads-src', minzoom: 15.5,
              paint: { 'line-color': '#f8fafc', 'line-width': 1.2, 'line-dasharray': [4, 4], 'line-opacity': 0.7 }
            }, beforeLayerId);
          }
        })
        .catch(() => {});
    }
    if (gr.zebraUrl && !map.getSource('sr-zebra-src')) {
      fetch(resolveUrl(gr.zebraUrl))
        .then(r => r.ok ? r.json() : null)
        .then(gj => {
          if (!gj) return;
          map.addSource('sr-zebra-src', { type: 'geojson', data: gj });
          map.addLayer({
            id: 'sr-zebra-layer', type: 'line', source: 'sr-zebra-src', minzoom: 16.2,
            paint: { 'line-color': '#ffffff', 'line-width': 3.2, 'line-dasharray': [0.5, 0.5], 'line-opacity': 0.85 }
          }, beforeLayerId);
        })
        .catch(() => {});
    }
    if (Array.isArray(geo.pools) && geo.pools.length && !map.getSource('sr-pools-src')) {
      const poolFeats = geo.pools
        .filter(r => Array.isArray(r) && r.length >= 3)
        .map((r, i) => {
          const closed = (r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) ? r : [...r, r[0]];
          return { type: 'Feature', id: i, geometry: { type: 'Polygon', coordinates: [closed] }, properties: {} };
        });
      if (poolFeats.length) {
        map.addSource('sr-pools-src', { type: 'geojson', data: { type: 'FeatureCollection', features: poolFeats } });
        map.addLayer({
          id: 'sr-pools-fill', type: 'fill', source: 'sr-pools-src',
          paint: { 'fill-color': '#2b869e', 'fill-opacity': 0.88 }
        }, beforeLayerId);
        map.addLayer({
          id: 'sr-pools-rim', type: 'line', source: 'sr-pools-src',
          paint: { 'line-color': '#ded7ca', 'line-width': 1.5, 'line-opacity': 0.85 }
        }, beforeLayerId);
      }
    }
    if (Array.isArray(geo.streams) && geo.streams.length) {
      geo.streams.forEach((st, idx) => {
        if (!st || !st.img || !Array.isArray(st.corners) || st.corners.length < 4) return;
        const sid = `sr-stream-src-${idx}`;
        if (map.getSource(sid)) return;
        try {
          map.addSource(sid, { type: 'image', url: resolveUrl(st.img), coordinates: st.corners.slice(0, 4) });
          map.addLayer({
            id: `sr-stream-layer-${idx}`, type: 'raster', source: sid,
            paint: { 'raster-opacity': 0.92, 'raster-fade-duration': 0 }
          }, beforeLayerId);
        } catch (_) {}
      });
    }
    if (Array.isArray(geo.planLines) && geo.planLines.length && !map.getSource('sr-planlines-src')) {
      const plFeats = geo.planLines
        .filter(pl => Array.isArray(pl?.coords) && pl.coords.length >= 2)
        .map((pl, idx) => ({
          type: 'Feature',
          id: idx,
          properties: {
            name: pl.name || '',
            color: pl.color || (pl.status === 'building' ? '#f97316' : '#0284c7'),
            w: Number(pl.width) || 2
          },
          geometry: { type: 'LineString', coordinates: pl.coords }
        }));
      if (plFeats.length) {
        map.addSource('sr-planlines-src', { type: 'geojson', data: { type: 'FeatureCollection', features: plFeats } });
        map.addLayer({
          id: 'sr-planlines-glow', type: 'line', source: 'sr-planlines-src',
          paint: { 'line-color': ['get', 'color'], 'line-width': ['*', ['get', 'w'], 3.2], 'line-opacity': 0.24, 'line-blur': 3 }
        }, beforeLayerId);
        map.addLayer({
          id: 'sr-planlines-dash', type: 'line', source: 'sr-planlines-src',
          paint: { 'line-color': ['get', 'color'], 'line-width': ['*', ['get', 'w'], 1.4], 'line-dasharray': [4, 2.5], 'line-opacity': 0.9 }
        }, beforeLayerId);
        map.addLayer({
          id: 'sr-planlines-lbl', type: 'symbol', source: 'sr-planlines-src',
          layout: {
            'symbol-placement': 'line',
            'text-field': ['get', 'name'],
            'text-size': 11.5,
            'text-max-angle': 30,
            'text-allow-overlap': false
          },
          paint: { 'text-color': '#1e293b', 'text-halo-color': '#ffffff', 'text-halo-width': 2 }
        });
      }
    }
    if (Array.isArray(geo.roadLabels) && geo.roadLabels.length && !map.getSource('sr-roadlbl-src')) {
      const rlFeats = geo.roadLabels
        .filter(r => Array.isArray(r) && r.length >= 4)
        .map((r, i) => ({
          type: 'Feature',
          id: i,
          properties: { text: String(r[3]), rot: Number(r[2]) || 0 },
          geometry: { type: 'Point', coordinates: [Number(r[0]), Number(r[1])] }
        }));
      if (rlFeats.length) {
        map.addSource('sr-roadlbl-src', { type: 'geojson', data: { type: 'FeatureCollection', features: rlFeats } });
        map.addLayer({
          id: 'sr-roadlbl-layer', type: 'symbol', source: 'sr-roadlbl-src', minzoom: 15,
          layout: {
            'text-field': ['get', 'text'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 15, 10, 17.5, 13],
            'text-rotate': ['get', 'rot'],
            'text-rotation-alignment': 'map',
            'text-pitch-alignment': 'map',
            'text-allow-overlap': false
          },
          paint: {
            'text-color': geo.roadLabelWhite ? '#ffffff' : '#1e293b',
            'text-halo-color': geo.roadLabelWhite ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.92)',
            'text-halo-width': 1.8
          }
        });
      }
    }
  }

  // Load clean OpenFreeMap Positron vector base & merge project custom overlay layers
  async function loadPositronBaseStyle(overlayStyle) {
    try {
      const r = await fetch('https://tiles.openfreemap.org/styles/positron');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const base = await r.json();
      const baseLayers = (base.layers || []).filter(l => !(l.type === 'fill-extrusion' && l.source === 'openmaptiles'));
      return {
        ...base,
        sources: { ...(base.sources || {}), ...(overlayStyle?.sources || {}) },
        layers: [
          ...baseLayers,
          ...((overlayStyle?.layers || []).filter(l => l.id !== 'bg-sky-ground' && l.id !== 'positron-layer'))
        ]
      };
    } catch (_) {
      return overlayStyle;
    }
  }

  root.Ghub3DRealism = {
    resolveUrl,
    applyGhubAtmosphere,
    applyHideOsm,
    loadPositronBaseStyle,
    createTowerRealismLayer,
    createLowRiseRealismLayer,
    mountLowRiseSurfaceDetails
  };
})(typeof window !== 'undefined' ? window : globalThis);

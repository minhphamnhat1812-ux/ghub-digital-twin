/**
 * The Parkland - Imperia Ocean City (ported from Masteri Grand Coast engine) — Photorealistic Three.js + MapLibre 3D Engine (v2.0 Exact G-Hub Reference Port)
 * Implements:
 *  1. createWaveParkLayer ('gh-t3-wavepark') — Exact Jt() port: wavepark-mask.png shader, 30m 3D Royal Mountain with summit colonnades, 9 animated waterfalls
 *  2. createFacadeLayer ('gh-t3-facade') — Exact Tn() port for all 7 towers (L1..Z3): projective matrix P, mirror-tiled facade-l.jpg/facade-z.jpg, parallax recessed balconies (uRecess), Fresnel sky-reflecting glass (uGloss), end-wall panels, and roof-atlas.jpg caps
 *  3. createFloorPlateLayer ('gh-t3-plate') — Exact sn() port: 4-corner floating floorplan cutout (plan-*-cut.webp) + 3D textured unit lift
 *  4. buildUnitWallFrames, buildUnitViewCone, computeBalconyCamera
 */
(function () {
    'use strict';

    // Normalize PARKLAND_DATA top-level convenience aliases
    if (window.PARKLAND_DATA && window.PARKLAND_DATA.config && window.PARKLAND_DATA.geojsons) {
        const d = window.PARKLAND_DATA;
        d.towerStats = d.towerStats || d.config.towerStats;
        d.textures = d.textures || d.config.textures;
        d.groundDataUrl = d.groundDataUrl || (d.config.ground && d.config.ground.dataUrl);
        d.groundCoords = d.groundCoords || (d.config.ground && d.config.ground.coordinates);
        d.config.waveTower = d.config.waveTower || d.config.tower2d;
        d.allFloorsGeo = d.allFloorsGeo || d.geojsons.floors;
        d.towerFloors = d.towerFloors || d.geojsons.floorsByTower;
        d.towerUnits = d.towerUnits || d.geojsons.unitsByTower;
        d.contextGeo = d.contextGeo || d.geojsons.others;
        d.trafficGeo = d.trafficGeo || d.geojsons.roads;
    }

    let lastMainMatrix = null;

    function getProjectionMatrixArray(arg) {
        if (!arg) return null;
        if (arg.defaultProjectionData && arg.defaultProjectionData.mainMatrix) {
            lastMainMatrix = arg.defaultProjectionData.mainMatrix;
            return lastMainMatrix;
        }
        lastMainMatrix = arg;
        return arg;
    }

    function project3D(map, lngLat, zMeters = 0) {
        if (!map || !lngLat) return null;
        if (lastMainMatrix) {
            const r = maplibregl.MercatorCoordinate.fromLngLat(lngLat, zMeters);
            const m = lastMainMatrix;
            const a = m[0] * r.x + m[4] * r.y + m[8] * r.z + m[12];
            const o = m[1] * r.x + m[5] * r.y + m[9] * r.z + m[13];
            const s = m[3] * r.x + m[7] * r.y + m[11] * r.z + m[15];
            if (s <= 0) return null;
            const canvas = map.getCanvas();
            return {
                x: (a / s + 1) * 0.5 * canvas.clientWidth,
                y: (1 - o / s) * 0.5 * canvas.clientHeight
            };
        }
        return map.project(lngLat);
    }

    function distMeters(a, b) {
        const k = Math.cos(a[1] * Math.PI / 180);
        return Math.hypot((b[0] - a[0]) * k, b[1] - a[1]) * 111320;
    }

    function bearingDeg(a, b) {
        const k = Math.cos(a[1] * Math.PI / 180);
        return (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) * 180 / Math.PI + 360) % 360;
    }

    function offsetLngLat(pt, brgDeg, dMeters) {
        const rad = brgDeg * Math.PI / 180;
        const latScale = 111320;
        const lonScale = 111320 * Math.cos(pt[1] * Math.PI / 180);
        return [
            pt[0] + Math.sin(rad) * dMeters / lonScale,
            pt[1] + Math.cos(rad) * dMeters / latScale
        ];
    }

    function signedArea2D(ring) {
        let s = 0;
        for (let i = 0; i < ring.length; i++) {
            const a = ring[i], b = ring[(i + 1) % ring.length];
            s += a[0] * b[1] - b[0] * a[1];
        }
        return s * 0.5;
    }

    function insetRingMeters(ring, insetM) {
        if (!ring || ring.length < 4) return ring;
        const n = ring.length - 1;
        const lat0 = ring[0][1];
        const k = Math.cos(lat0 * Math.PI / 180);
        const pts = [];
        for (let i = 0; i < n; i++) {
            pts.push([ring[i][0] * k * 111320, ring[i][1] * 111320]);
        }
        let area = 0;
        for (let i = 0; i < n; i++) {
            const p = pts[i], q = pts[(i + 1) % n];
            area += p[0] * q[1] - q[0] * p[1];
        }
        const sign = area >= 0 ? 1 : -1;
        const out = [];
        for (let i = 0; i < n; i++) {
            const prev = pts[(i - 1 + n) % n];
            const curr = pts[i];
            const next = pts[(i + 1) % n];
            const e1x = curr[0] - prev[0], e1y = curr[1] - prev[1];
            const l1 = Math.hypot(e1x, e1y) || 1;
            const n1x = -sign * e1y / l1, n1y = sign * e1x / l1;

            const e2x = next[0] - curr[0], e2y = next[1] - curr[1];
            const l2 = Math.hypot(e2x, e2y) || 1;
            const n2x = -sign * e2y / l2, n2y = sign * e2x / l2;

            let bx = n1x + n2x, by = n1y + n1y;
            by = n1y + n2y;
            const bl = Math.hypot(bx, by);
            if (bl < 1e-4) {
                bx = n1x; by = n1y;
            } else {
                bx /= bl; by /= bl;
            }
            const cosHalf = Math.max(0.35, bx * n1x + by * n1y);
            const shift = insetM / cosHalf;
            const nx = curr[0] + bx * shift;
            const ny = curr[1] + by * shift;
            out.push([nx / (k * 111320), ny / 111320]);
        }
        out.push(out[0].slice());
        return out;
    }

    function buildUnitWallFrames(unitFeatures, wallThicknessM = 0.24) {
        const frameFeatures = [];
        for (const f of unitFeatures) {
            const ring = f.geometry && f.geometry.coordinates && f.geometry.coordinates[0];
            if (!ring || ring.length < 4) continue;
            const inner = insetRingMeters(ring, wallThicknessM);
            frameFeatures.push({
                type: 'Feature',
                properties: {
                    uIdx: f.properties.uIdx,
                    axis: f.properties.axis,
                    f: f.properties.f,
                    tower: f.properties.tower,
                    base: f.properties.base,
                    top: f.properties.top
                },
                geometry: {
                    type: 'Polygon',
                    coordinates: [ring, inner.slice().reverse()]
                }
            });
        }
        return { type: 'FeatureCollection', features: frameFeatures };
    }

    function buildUnitViewCone(unitFeature, radiusM = 95, halfAngleDeg = 32) {
        const empty = { type: 'FeatureCollection', features: [] };
        if (!unitFeature || !unitFeature.properties) return empty;
        const p = unitFeature.properties;
        const center = Array.isArray(p.center) ? p.center : JSON.parse(p.center || 'null');
        if (!center) return empty;
        const brg = Number(p.bearing || 102);
        const z = Number(p.base || 10) + Number(p.h || 3.2) * 0.5;
        const origin = offsetLngLat(center, brg, 3.5);
        const bands = [
            [0.00, 0.25, 0.36],
            [0.25, 0.55, 0.24],
            [0.55, 0.82, 0.14],
            [0.82, 1.00, 0.07]
        ];
        const steps = 16;
        const arc = (f) => {
            const pts = [];
            for (let i = 0; i <= steps; i++) {
                const a = brg - halfAngleDeg + (i / steps) * halfAngleDeg * 2;
                pts.push(offsetLngLat(origin, a, radiusM * f));
            }
            return pts;
        };
        const features = bands.map(([r0, r1, op]) => {
            const outer = arc(r1);
            const inner = r0 === 0 ? [origin] : arc(r0).reverse();
            return {
                type: 'Feature',
                properties: { op, base: z, top: z + 0.45 },
                geometry: {
                    type: 'Polygon',
                    coordinates: [[...inner, ...outer, inner[0]]]
                }
            };
        });
        return { type: 'FeatureCollection', features };
    }

    function pointInPolygon2D(pt, ring) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [xi, yi] = ring[i], [xj, yj] = ring[j];
            if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) {
                inside = !inside;
            }
        }
        return inside;
    }

    function computeBalconyCamera(unitFeature, towerCenter) {
        if (!unitFeature || !unitFeature.properties) return null;
        const p = unitFeature.properties;
        const ring = typeof p.ring0 === 'string' ? JSON.parse(p.ring0) : (unitFeature.geometry && unitFeature.geometry.coordinates[0]);
        const c = Array.isArray(p.center) ? p.center : JSON.parse(p.center || 'null');
        if (!ring || !c) return null;

        // Use exact balcony face bearing from G-Hub config (p.bearing), stepping outward until past the balcony railing
        const bestBrg = Number(p.bearing ?? 245);
        let r = 0;
        while (r < 40 && pointInPolygon2D(offsetLngLat(c, bestBrg, r), ring)) {
            r += 0.5;
        }
        const eyeLngLat = offsetLngLat(c, bestBrg, r + 1.8);
        const eyeZ = Number(p.base || 12) + 1.6;
        return {
            lngLat: eyeLngLat,
            altitude: eyeZ,
            bearing: bestBrg,
            pitchDown: 12 // 12 degrees downward tilt from horizontal (78 deg MapLibre pitch)
        };
    }

    // =========================================================================
    // 1. EXACT G-HUB WAVEPARK 3D LAYER (Jt port)
    // =========================================================================
    const WP_WATER_VERT = `
        attribute vec2 aM;
        varying vec2 vUv;
        varying vec2 vM;
        void main() {
            vUv = uv;
            vM = aM;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `;

    const WP_WATER_FRAG = `
        precision highp float;
        uniform sampler2D uMask;
        uniform float uT;
        uniform vec2 uTexel;
        varying vec2 vUv;
        varying vec2 vM;
        float edgeOf(float c, int k) {
            vec2 o = uTexel * 4.0;
            vec4 m1 = texture2D(uMask, vUv + vec2(o.x, 0.0));
            vec4 m2 = texture2D(uMask, vUv - vec2(o.x, 0.0));
            vec4 m3 = texture2D(uMask, vUv + vec2(0.0, o.y));
            vec4 m4 = texture2D(uMask, vUv - vec2(0.0, o.y));
            return k == 0 ? min(min(m1.r, m2.r), min(m3.r, m4.r)) : min(min(m1.g, m2.g), min(m3.g, m4.g));
        }
        float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), u.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.03 + 3.1) * 0.28 + vn(p * 4.07 - 1.7) * 0.17; }
        void main() {
            vec4 m = texture2D(uMask, vUv);
            float lag = m.r;
            float pool = m.g;
            float a = max(lag, pool);
            if (a < 0.1) discard;
            vec2 p = vM;
            float rip = fbm(p * 0.22 + vec2(uT * 0.05, uT * 0.03)) - fbm(p * 0.31 - vec2(uT * 0.04, -uT * 0.06));
            float sp = fbm(p * 0.9 + vec2(uT * 0.21, -uT * 0.17)) * fbm(p * 1.3 - vec2(uT * 0.15, uT * 0.12));
            float glint = smoothstep(0.42, 0.62, sp) * 0.5;
            vec3 col;
            if (pool >= lag) {
                float d = m.b * 255.0 * 1.67;
                float ph = (d + (fbm(p * 0.08) - 0.5) * 6.0) * 0.32 - uT * 1.5;
                float swell = sin(ph);
                float crest = smoothstep(0.93, 1.0, swell) * (0.6 + 0.4 * fbm(p * 0.5 + uT * 0.2));
                float edge = edgeOf(pool, 1);
                float shallow = smoothstep(0.95, 0.25, edge);
                vec3 deep = vec3(0.02, 0.38, 0.78);
                vec3 mid = vec3(0.09, 0.62, 0.86);
                vec3 sh = vec3(0.45, 0.86, 0.9);
                col = mix(mix(deep, mid, clamp(d / 60.0, 0.0, 1.0)), sh, shallow);
                col *= 0.92 + 0.08 * swell;
                col = mix(col, vec3(0.93, 0.98, 1.0), crest * 0.55);
                float wash = shallow * (0.55 + 0.45 * sin(ph + 1.2)) * (0.6 + 0.4 * sin(p.x * 3.1 + p.y * 2.3 + uT * 2.0));
                col = mix(col, vec3(0.98), clamp(wash, 0.0, 0.85));
                col = col * (0.96 + 0.1 * rip) + vec3(glint * 0.6);
            } else {
                float edge = edgeOf(lag, 0);
                float shore = smoothstep(0.9, 0.2, edge);
                vec3 deep = vec3(0.05, 0.42, 0.5);
                vec3 sh = vec3(0.32, 0.72, 0.72);
                col = mix(deep, sh, shore * 0.8) * (0.95 + 0.12 * rip) + vec3(glint);
                col = mix(col, vec3(0.95), shore * 0.35 * (0.5 + 0.5 * sin(uT * 1.6 + p.x * 1.3)));
            }
            gl_FragColor = vec4(col, clamp(a * 1.1, 0.0, 1.0));
        }
    `;

    const WP_FALL_VERT = `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `;

    const WP_FALL_FRAG = `
        precision highp float;
        uniform float uT;
        varying vec2 vUv;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
            float u = vUv.x;
            float v = vUv.y;
            float fu = u * 90.0;
            float lane = floor(fu);
            float lf = fract(fu);
            float sp = 0.9 + h(vec2(lane, 1.0)) * 0.9;
            float s = fract(v * 1.4 + uT * sp + h(vec2(lane, 7.0)));
            float streak = smoothstep(0.0, 0.5, s) * smoothstep(1.0, 0.7, s) * (0.6 + 0.4 * sin(lf * 3.14159));
            float side = smoothstep(0.0, 0.15, u) * smoothstep(1.0, 0.85, u);
            float mist = smoothstep(0.25, 0.0, v);
            vec3 col = mix(vec3(0.74, 0.9, 0.98), vec3(1.0), clamp(streak + mist, 0.0, 1.0));
            float a = side * clamp(0.55 + 0.4 * streak + mist * 0.4, 0.0, 0.95) * smoothstep(1.0, 0.95, v);
            gl_FragColor = vec4(col, a);
        }
    `;

    function noise2D(x, y) {
        const h = (ix, iy) => {
            const v = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453;
            return v - Math.floor(v);
        };
        const ix = Math.floor(x), iy = Math.floor(y);
        const fx = x - ix, fy = y - iy;
        const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
        const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
        return (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * 2 - 1;
    }

    function fbm2D(x, y) {
        return noise2D(x, y) * 0.55 + noise2D(x * 2.1, y * 2.1) * 0.28 + noise2D(x * 4.3, y * 4.3) * 0.17;
    }

    function createWaveParkLayer(wpCfg, textures) {
        if (!wpCfg || !wpCfg.mask || !wpCfg.mask.corners || !window.THREE) return null;
        const THREE = window.THREE;
        const origin = wpCfg.mask.corners[0];
        const mc = maplibregl.MercatorCoordinate.fromLngLat(origin, 0);
        const mScale = mc.meterInMercatorCoordinateUnits();
        const toM = (pt) => {
            const c = maplibregl.MercatorCoordinate.fromLngLat(pt, 0);
            return [(c.x - mc.x) / mScale, -(c.y - mc.y) / mScale];
        };

        const Vt = 0.34;
        let mapRef = null;
        let renderer = null;
        let scene = null;
        let camera = null;
        const uT = { value: 0 };
        const splashRings = [];
        const startTime = performance.now();

        return {
            id: 'gh-t3-wavepark',
            onRemove() {
                window.GHUB_RUNTIME?.disposeThree(renderer, [scene]);
                renderer = null;
                mapRef = null;
            },
            type: 'custom',
            renderingMode: '3d',
            onAdd(map, gl) {
                mapRef = map;
                scene = new THREE.Scene();
                camera = new THREE.Camera();

                scene.add(new THREE.HemisphereLight(0xffffff, 0x7a6a55, 1.55));
                const dirLight = new THREE.DirectionalLight(0xfff4e0, 1.7);
                dirLight.position.set(-0.5, -0.7, 0.9);
                scene.add(dirLight);

                // 1. WavePark Water & Lagoon Quad
                const cornersM = wpCfg.mask.corners.map(toM);
                const waterGeo = new THREE.BufferGeometry();
                waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(cornersM.flatMap(([x, y]) => [x, y, Vt]), 3));
                waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
                waterGeo.setAttribute('aM', new THREE.Float32BufferAttribute(cornersM.flatMap(([x, y]) => [x, y]), 2));
                waterGeo.setIndex([0, 1, 2, 0, 2, 3]);

                const waterUniforms = {
                    uMask: { value: null },
                    uT: uT,
                    uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) }
                };
                const waterMesh = new THREE.Mesh(waterGeo, new THREE.ShaderMaterial({
                    vertexShader: WP_WATER_VERT,
                    fragmentShader: WP_WATER_FRAG,
                    uniforms: waterUniforms,
                    transparent: true,
                    depthWrite: false,
                    side: THREE.DoubleSide
                }));
                waterMesh.frustumCulled = false;
                waterMesh.visible = false;
                waterMesh.renderOrder = -1;
                scene.add(waterMesh);

                const loader = new THREE.TextureLoader();
                loader.setCrossOrigin('anonymous');
                const maskUrl = (textures && textures.waveparkMask) || wpCfg.mask.img;
                loader.load(maskUrl, (tex) => {
                    tex.colorSpace = '';
                    const img = tex.image;
                    if (img && img.width && img.height) {
                        waterUniforms.uTexel.value.set(1 / img.width, 1 / img.height);
                    }
                    waterUniforms.uMask.value = tex;
                    waterMesh.visible = true;
                    map.triggerRepaint();
                });

                // 2. Inner Resort Pools (between towers)
                if (Array.isArray(wpCfg.innerPools)) {
                    const innerMat = new THREE.MeshBasicMaterial({
                        color: 0x22b8cf,
                        transparent: true,
                        opacity: 0.86,
                        side: THREE.DoubleSide,
                        depthWrite: false
                    });
                    for (const ring of wpCfg.innerPools) {
                        const pts = ring.map(toM);
                        if (pts.length < 3) continue;
                        const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
                        const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), innerMat);
                        mesh.position.z = 0.42;
                        mesh.frustumCulled = false;
                        scene.add(mesh);
                    }
                }

                // 3. Exact 30m 3D Royal Mountain + Summit Colonnades + 9 Animated Waterfalls
                if (wpCfg.rock && wpCfg.rock.ring) {
                    const l = wpCfg.rock.ring.map(toM);
                    const inPoly = (x, y) => {
                        let inside = false;
                        for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
                            const [xi, yi] = l[i], [xj, yj] = l[j];
                            if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
                        }
                        return inside;
                    };
                    const distEdge = (x, y) => {
                        let minD = Infinity;
                        for (let i = 0; i < l.length; i++) {
                            const a = l[i], b = l[(i + 1) % l.length];
                            const dx = b[0] - a[0], dy = b[1] - a[1];
                            const len2 = dx * dx + dy * dy;
                            const t = len2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2)) : 0;
                            minD = Math.min(minD, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
                        }
                        return minD;
                    };

                    const xs = l.map(p => p[0]), ys = l.map(p => p[1]);
                    const minX = Math.min(...xs) - 2, minY = Math.min(...ys) - 2;
                    const step = 1.2;
                    const gw = Math.ceil((Math.max(...xs) + 2 - minX) / step) + 1;
                    const gh = Math.ceil((Math.max(...ys) + 2 - minY) / step) + 1;
                    const distArr = new Float32Array(gw * gh);
                    const maskArr = new Uint8Array(gw * gh);
                    let maxDist = 1;

                    for (let iy = 0; iy < gh; iy++) {
                        for (let ix = 0; ix < gw; ix++) {
                            const x = minX + ix * step, y = minY + iy * step;
                            const idx = iy * gw + ix;
                            if (inPoly(x, y)) {
                                maskArr[idx] = 1;
                                distArr[idx] = distEdge(x, y);
                                maxDist = Math.max(maxDist, distArr[idx]);
                            }
                        }
                    }

                    const S = wpCfg.rock.h || 30;
                    const heightFn = (x, y, d) => {
                        if (d <= 0) return Vt;
                        const r = Math.min(1, d / (maxDist * 0.85));
                        let h = S * Math.pow(r, 0.5) * (0.74 + 0.26 * (fbm2D(x * 0.07, y * 0.07) * 0.5 + 0.5));
                        h += 1.6 * fbm2D(x * 0.35, y * 0.35) + 0.6 * fbm2D(x * 1.2, y * 1.2);
                        h *= Math.min(1, d / 0.9);
                        return Math.max(Vt, h);
                    };

                    const hGrid = new Float32Array(gw * gh);
                    for (let iy = 0; iy < gh; iy++) {
                        for (let ix = 0; ix < gw; ix++) {
                            const idx = iy * gw + ix;
                            hGrid[idx] = maskArr[idx] ? heightFn(minX + ix * step, minY + iy * step, distArr[idx]) : Vt;
                        }
                    }

                    const sampleH = (x, y) => {
                        const ix = Math.round((x - minX) / step), iy = Math.round((y - minY) / step);
                        return (ix < 0 || iy < 0 || ix >= gw || iy >= gh) ? Vt : hGrid[iy * gw + ix];
                    };

                    const pos = [], col = [], indices = [];
                    const vIdx = new Int32Array(gw * gh).fill(-1);
                    for (let iy = 0; iy < gh; iy++) {
                        for (let ix = 0; ix < gw; ix++) {
                            const idx = iy * gw + ix;
                            let active = maskArr[idx] === 1;
                            if (!active) {
                                for (let dy = -1; dy <= 1 && !active; dy++) {
                                    for (let dx = -1; dx <= 1 && !active; dx++) {
                                        const ny = iy + dy, nx = ix + dx;
                                        if (ny >= 0 && ny < gh && nx >= 0 && nx < gw && maskArr[ny * gw + nx] === 1) active = true;
                                    }
                                }
                            }
                            if (!active) continue;
                            const x = minX + ix * step + noise2D(ix * 3.1, iy * 1.7) * 0.25;
                            const y = minY + iy * step + noise2D(ix * 1.3, iy * 2.9) * 0.25;
                            const z = hGrid[idx];
                            vIdx[idx] = pos.length / 3;
                            pos.push(x, y, z);

                            const d = fbm2D(x * 0.5, y * 0.5);
                            const f = Math.min(1, z / S);
                            let cr = 0.42 + 0.16 * f + 0.07 * d;
                            let cg = 0.38 + 0.14 * f + 0.06 * d;
                            let cb = 0.33 + 0.10 * f + 0.05 * d;
                            const moss = fbm2D(x * 0.13 + 7, y * 0.13 - 3);
                            if (moss > 0.25 && z > 2 && z < S * 0.8) {
                                const m = Math.min(1, (moss - 0.25) * 2.5);
                                cr = cr * (1 - m) + 0.30 * m;
                                cg = cg * (1 - m) + 0.43 * m;
                                cb = cb * (1 - m) + 0.22 * m;
                            }
                            col.push(cr, cg, cb);
                        }
                    }

                    for (let iy = 0; iy < gh - 1; iy++) {
                        for (let ix = 0; ix < gw - 1; ix++) {
                            const i0 = vIdx[iy * gw + ix], i1 = vIdx[iy * gw + ix + 1];
                            const i2 = vIdx[(iy + 1) * gw + ix + 1], i3 = vIdx[(iy + 1) * gw + ix];
                            if (i0 >= 0 && i1 >= 0 && i2 >= 0 && i3 >= 0) {
                                indices.push(i0, i1, i2, i0, i2, i3);
                            }
                        }
                    }

                    const rockGeo = new THREE.BufferGeometry();
                    rockGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
                    rockGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
                    rockGeo.setIndex(indices);
                    rockGeo.computeVertexNormals();
                    const rockMesh = new THREE.Mesh(rockGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
                    rockMesh.frustumCulled = false;
                    scene.add(rockMesh);

                    // Waterfalls
                    const E = l.reduce((s, p) => s + p[0], 0) / l.length;
                    const D = l.reduce((s, p) => s + p[1], 0) / l.length;
                    const fallMat = new THREE.ShaderMaterial({
                        vertexShader: WP_FALL_VERT,
                        fragmentShader: WP_FALL_FRAG,
                        uniforms: { uT: uT },
                        transparent: true,
                        depthWrite: false,
                        side: THREE.DoubleSide
                    });
                    const splashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });

                    const falls = (wpCfg.falls || []).map(f => {
                        const a = toM(f.a), b = toM(f.b);
                        const m = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
                        const dist = Math.hypot(m[0] - E, m[1] - D) || 1;
                        const inward = [(E - m[0]) / dist, (D - m[1]) / dist];
                        return { a, b, m, inward, top: sampleH(m[0] + inward[0] * 3, m[1] + inward[1] * 3) };
                    }).filter(f => f.top > 6).sort((a, b) => b.top - a.top).slice(0, 9);

                    for (const f of falls) {
                        const t = 0.35;
                        const n = [f.a[0] - f.inward[0] * t, f.a[1] - f.inward[1] * t];
                        const r = [f.b[0] - f.inward[0] * t, f.b[1] - f.inward[1] * t];
                        const zTop = f.top * 0.94;
                        const fGeo = new THREE.BufferGeometry();
                        fGeo.setAttribute('position', new THREE.Float32BufferAttribute([
                            n[0], n[1], Vt, r[0], r[1], Vt, r[0], r[1], zTop, n[0], n[1], zTop
                        ], 3));
                        fGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
                        fGeo.setIndex([0, 1, 2, 0, 2, 3]);
                        const fMesh = new THREE.Mesh(fGeo, fallMat);
                        fMesh.frustumCulled = false;
                        scene.add(fMesh);

                        const w = Math.hypot(r[0] - n[0], r[1] - n[1]);
                        const splash = new THREE.Mesh(new THREE.CircleGeometry(1, 24), splashMat);
                        splash.scale.set(w * 0.6, 1.6, 1);
                        splash.rotation.z = Math.atan2(r[1] - n[1], r[0] - n[0]);
                        splash.position.set(f.m[0] - f.inward[0] * 1.8, f.m[1] - f.inward[1] * 1.8, 0.38);
                        splash.frustumCulled = false;
                        scene.add(splash);
                        splashRings.push(splash);
                    }
                }

                renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
                renderer.autoClear = false;
            },
            render(gl, matrix) {
                if (!renderer || !scene || !camera) return;
                const matArr = getProjectionMatrixArray(matrix);
                if (!matArr) return;
                const elapsed = (performance.now() - startTime) * 0.001;
                uT.value = elapsed;
                splashRings.forEach((s, idx) => {
                    s.scale.y = 1.6 * (1 + 0.12 * Math.sin(elapsed * 3 + idx));
                });
                const proj = new THREE.Matrix4().fromArray(matArr);
                const world = new THREE.Matrix4().makeTranslation(mc.x, mc.y, mc.z).scale(new THREE.Vector3(mScale, -mScale, mScale));
                camera.projectionMatrix = proj.multiply(world);
                renderer.resetState();
                renderer.render(scene, camera);
                if (mapRef) mapRef.triggerRepaint();
            }
        };
    }

    // =========================================================================
    // 2. EXACT G-HUB 3D TOWER FACADE LAYER (Tn port for all 7 towers)
    // =========================================================================
    const EXACT_FACADE_VERT = `
        attribute float aVis;
        attribute float aS;
        attribute float aF;
        attribute vec2 aN;
        attribute vec2 aE;
        attribute float aT;
        attribute float aH;
        attribute vec3 aEnd;
        attribute vec4 aPUV;
        attribute vec4 aPWH;
        attribute float aSL;
        attribute vec4 aPA;
        varying vec3 vEnd;
        varying vec4 vPA;
        varying vec4 vPUV;
        varying vec4 vPWH;
        varying float vSL;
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
            vE = aE;
            vT = aT;
            vH = aH;
            vEnd = aEnd;
            vPUV = aPUV;
            vPWH = aPWH;
            vSL = aSL;
            vPA = aPA;
            vVis = aVis;
            vS = aS;
            vF = aF;
            vN = aN;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `;

    const EXACT_FACADE_FRAG = `
        precision highp float;
        uniform sampler2D uTex;
        uniform sampler2D uPTex;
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
        varying vec3 vEnd;
        varying vec4 vPUV;
        varying vec4 vPWH;
        varying vec4 vPA;
        varying float vSL;
        varying vec3 vPos;
        varying float vVis;
        varying float vS;
        varying float vF;
        varying vec2 vN;
        varying vec2 vE;
        varying float vT;
        varying float vH;

        vec3 colAt(vec3 P3, float sv, float sl) {
            vec3 X = P3;
            if (vVis < 0.5) {
                float t = mod(sv, 2.0 * uTile.y);
                float s = uTile.x + (t < uTile.y ? t : 2.0 * uTile.y - t);
                float z = P3.z < uPod.z
                    ? uPod.x + mod(P3.z, uPod.y) * uZs.y
                    : uTile.z + mod(P3.z - uPod.z, uTile.w) * uZs.x;
                X = vec3(uA + uDir * s, z);
            }
            vec4 h = vec4(X, 1.0);
            float w = dot(uP2, h);
            vec2 px = vec2(dot(uP0, h), dot(uP1, h)) / w;
            vec2 uv = vec2(px.x / uSize.x, 1.0 - px.y / uSize.y);
            return texture2D(uTex, clamp(uv, 0.001, 0.999)).rgb;
        }

        void main() {
            if (vF > uMaxF || vPos.z > uRise.x) discard;
            float shade = vVis < 0.5 ? 0.72 + 0.28 * max(dot(vN, normalize(vec2(0.55, -0.8))), 0.0) : 1.0;
            vec3 c = colAt(vPos, vS, vSL) * shade;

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
                    vec3 cd = colAt(vPos + vec3(vE * ds, dz), vS + ds, vSL + ds) * shade;
                    float tt = clamp(vT + dz / max(vH, 1.0), 0.0, 1.0);
                    float sh = 1.0 - 0.5 * smoothstep(0.5, 0.98, tt) - 0.25 * (1.0 - smoothstep(0.0, 0.08, tt));
                    sh *= mix(0.8, 1.0, vn);
                    c = mix(c, cd * sh, deep);
                }
            }

            if (uGloss > 0.0) {
                float lum = dot(c, vec3(0.299, 0.587, 0.114));
                float gold = smoothstep(0.03, 0.12, c.r - c.b);
                float glass = (1.0 - gold) * (1.0 - smoothstep(0.5, 0.75, lum));
                vec3 N = normalize(vec3(vN, 0.0));
                vec3 V = normalize(uEye - vPos);
                float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
                float fres = 0.12 + 0.88 * pow(1.0 - ndv, 4.0);
                vec3 R = reflect(-V, N);
                float up = clamp(R.z * 0.5 + 0.5, 0.0, 1.0);
                vec3 sky = mix(vec3(0.62, 0.78, 0.94), vec3(0.2, 0.45, 0.8), smoothstep(0.45, 1.0, up));
                vec2 q = R.xy / max(0.25, R.z + 0.6) * 3.0;
                float cl = 0.5 + 0.25 * sin(q.x * 2.3 + sin(q.y * 1.7)) + 0.25 * sin(q.y * 3.1 + q.x * 0.8);
                sky = mix(sky, vec3(0.97), smoothstep(0.62, 0.95, cl) * 0.55 * smoothstep(0.4, 0.7, up));
                vec3 L = normalize(vec3(-0.55, -0.45, 0.32));
                float sp = pow(max(dot(R, L), 0.0), 60.0);
                float glow = pow(max(dot(R, L), 0.0), 6.0);
                vec3 refl = sky + vec3(1.0, 0.82, 0.5) * (sp * 1.6 + glow * 0.35);
                refl *= mix(0.55, 1.0, smoothstep(6.0, 60.0, vPos.z));
                c = mix(c, refl * (0.3 + 1.2 * lum), glass * clamp(0.18 + fres, 0.0, 0.62) * uGloss);
                c += glass * vec3(1.0, 0.9, 0.7) * sp * 0.5 * uGloss;
            }

            if (vF >= uHi.x && vF <= uHi.y) {
                c = mix(c, vec3(1.0, 0.55, 0.15), 0.45);
            }
            gl_FragColor = vec4(c, uRise.y);
        }
    `;

    const EXACT_ROOF_VERT = `
        attribute float aF;
        varying vec2 vXY;
        varying float vF;
        varying float vZ;
        void main() {
            vXY = position.xy;
            vF = aF;
            vZ = position.z;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `;

    const EXACT_ROOF_FRAG = `
        precision highp float;
        uniform sampler2D uTex;
        uniform vec3 uAu;
        uniform vec3 uAv;
        uniform vec2 uSize;
        uniform vec2 uHi;
        uniform float uRoofMax;
        uniform vec2 uRise;
        varying vec2 vXY;
        varying float vF;
        varying float vZ;
        void main() {
            if (vF > uRoofMax || vZ > uRise.x) discard;
            vec3 h = vec3(vXY, 1.0);
            vec2 uv = vec2(dot(uAu, h) / uSize.x, 1.0 - dot(uAv, h) / uSize.y);
            vec3 c = texture2D(uTex, uv).rgb;
            if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) c = vec3(0.86, 0.84, 0.80);
            if (vF >= uHi.x && vF <= uHi.y) c = mix(c, vec3(1.0, 0.55, 0.15), 0.45);
            gl_FragColor = vec4(c, uRise.y);
        }
    `;

    function buildSingleTowerFacade(towerKey, tInfo, textures, loader, triggerRepaint) {
        const THREE = window.THREE;
        const n = tInfo.facade;
        if (!n) return null;

        const r = maplibregl.MercatorCoordinate.fromLngLat(tInfo.center, 0);
        const iScale = r.meterInMercatorCoordinateUnits();
        const toM = (pt) => {
            const c = maplibregl.MercatorCoordinate.fromLngLat(pt, 0);
            return [(c.x - r.x) / iScale, -(c.y - r.y) / iScale];
        };

        const outlineCache = new Map();
        const getOutlineM = (planKey) => {
            if (!outlineCache.has(planKey)) {
                outlineCache.set(planKey, (tInfo.outlines[planKey] || []).map(toM));
            }
            return outlineCache.get(planKey);
        };

        const c = [], l = [], u = [], d = [], f = [], p = [], m = [], h = [], g = [], _ = [], v = [], y = [], b = [], C = [];
        const w = 0.22; // Outward offset from floor polygon

        for (const fl of tInfo.floors) {
            const ring = getOutlineM(fl.plan);
            if (!ring || ring.length < 3) continue;
            let area2 = 0;
            for (let idx = 0; idx < ring.length; idx++) {
                const p0 = ring[idx], p1 = ring[(idx + 1) % ring.length];
                area2 += p0[0] * p1[1] - p1[0] * p0[1];
            }
            const sign = area2 > 0 ? 1 : -1;
            const visArr = (n.visible && n.visible[fl.plan]) || [];
            let T = 0;
            const sFrom = (n.tile && n.tile.sFrom && n.tile.sFrom[fl.plan]) || 0;

            for (let idx = 0; idx < ring.length; idx++) {
                const rIdx = (idx + sFrom) % ring.length;
                const sPt = ring[rIdx], DPt = ring[(rIdx + 1) % ring.length];
                const dx = DPt[0] - sPt[0], dy = DPt[1] - sPt[1];
                const len = Math.hypot(dx, dy);
                if (len < 0.3) continue;
                const nx = sign * dy / len, ny = -sign * dx / len;
                const z0 = fl.base, z1 = fl.base + fl.h;
                const vStart = c.length / 3;
                const ext = 0.16 / len;
                const ie = [sPt[0] - dx * ext, sPt[1] - dy * ext];
                const ae = [DPt[0] + dx * ext, DPt[1] + dy * ext];

                for (const [pt, zVal] of [[ie, z0], [ae, z0], [ae, z1], [ie, z1]]) {
                    c.push(pt[0] + nx * w, pt[1] + ny * w, zVal);
                    l.push(visArr[rIdx] ? 1 : 0);
                    d.push(fl.f);
                    f.push(nx, ny);
                    p.push(dx / len, dy / len);
                    m.push(zVal === z0 ? 0 : 1);
                    h.push(fl.h);
                    g.push(0, pt === ie ? -0.16 : len + w + 0.01, len);
                    _.push(0, 0, 0, 0);
                    v.push(0, 1, 0, 0);
                    y.push(pt === ie ? -0.16 : len + w + 0.01);
                    b.push(0, 0, 0, 0);
                }
                const oe = 0.16;
                u.push(T - oe, T + len + oe, T + len + oe, T - oe);
                T += len;
                C.push(vStart, vStart + 1, vStart + 2, vStart, vStart + 2, vStart + 3);
            }
        }

        const wallGeo = new THREE.BufferGeometry();
        wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(c, 3));
        wallGeo.setAttribute('aVis', new THREE.Float32BufferAttribute(l, 1));
        wallGeo.setAttribute('aS', new THREE.Float32BufferAttribute(u, 1));
        wallGeo.setAttribute('aF', new THREE.Float32BufferAttribute(d, 1));
        wallGeo.setAttribute('aN', new THREE.Float32BufferAttribute(f, 2));
        wallGeo.setAttribute('aE', new THREE.Float32BufferAttribute(p, 2));
        wallGeo.setAttribute('aT', new THREE.Float32BufferAttribute(m, 1));
        wallGeo.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1));
        wallGeo.setAttribute('aEnd', new THREE.Float32BufferAttribute(g, 3));
        wallGeo.setAttribute('aPUV', new THREE.Float32BufferAttribute(_, 4));
        wallGeo.setAttribute('aPWH', new THREE.Float32BufferAttribute(v, 4));
        wallGeo.setAttribute('aSL', new THREE.Float32BufferAttribute(y, 1));
        wallGeo.setAttribute('aPA', new THREE.Float32BufferAttribute(b, 4));
        wallGeo.setIndex(C);

        const E = n.P;
        const podFloor = tInfo.floors.find(fl => fl.f === (n.tile.podF ?? 6));
        const D = podFloor ? podFloor.base : 0;

        const uniforms = {
            uTex: { value: null },
            uPTex: { value: null },
            uP0: { value: new THREE.Vector4(...E[0]) },
            uP1: { value: new THREE.Vector4(...E[1]) },
            uP2: { value: new THREE.Vector4(...E[2]) },
            uSize: { value: new THREE.Vector2(n.size[0], n.size[1]) },
            uA: { value: new THREE.Vector2(n.tile.a[0], n.tile.a[1]) },
            uDir: { value: new THREE.Vector2(n.tile.dir[0], n.tile.dir[1]) },
            uTile: { value: new THREE.Vector4(n.tile.s0, n.tile.w, n.tile.z0, n.tile.h) },
            uPod: { value: new THREE.Vector3(n.tile.podZ0, n.tile.podH, D) },
            uZs: { value: new THREE.Vector2(...(n.tile.zs || [1, 1])) },
            uHi: { value: new THREE.Vector2(-1, -2) },
            uMaxF: { value: 999 },
            uRise: { value: new THREE.Vector2(1e9, 1) },
            uEye: { value: new THREE.Vector3() },
            uGloss: { value: 1.0 },
            uRecess: { value: n.recess ?? 1.0 }
        };

        const wallMat = new THREE.ShaderMaterial({
            vertexShader: EXACT_FACADE_VERT,
            fragmentShader: EXACT_FACADE_FRAG,
            uniforms: uniforms,
            side: THREE.DoubleSide
        });
        const wallMesh = new THREE.Mesh(wallGeo, wallMat);
        wallMesh.frustumCulled = false;

        const scene = new THREE.Scene();
        scene.add(wallMesh);

        // Roof Cap
        const roofCfg = n.roof;
        const roofUniforms = {
            uTex: { value: null },
            uAu: { value: new THREE.Vector3(...(roofCfg ? roofCfg.A[0] : [0, 0, 0])) },
            uAv: { value: new THREE.Vector3(...(roofCfg ? roofCfg.A[1] : [0, 0, 0])) },
            uSize: { value: new THREE.Vector2(roofCfg ? roofCfg.size[0] : 1, roofCfg ? roofCfg.size[1] : 1) },
            uHi: uniforms.uHi,
            uRoofMax: { value: 999 },
            uRise: uniforms.uRise
        };

        if (roofCfg) {
            const rPos = [], rFl = [], rIdx = [];
            tInfo.floors.forEach((fl, idx) => {
                const nextFl = tInfo.floors[idx + 1];
                const ring = getOutlineM(fl.plan);
                if (nextFl && (nextFl.plan === fl.plan || Math.abs(signedArea2D(getOutlineM(nextFl.plan)) - signedArea2D(ring)) < 2)) return;
                const vec2s = ring.map(([x, y]) => new THREE.Vector2(x, y));
                const tris = THREE.ShapeUtils.triangulateShape(vec2s, []);
                const baseIdx = rPos.length / 3;
                for (const [x, y] of ring) {
                    rPos.push(x, y, fl.base + fl.h + 0.12);
                    rFl.push(fl.f);
                }
                for (const tri of tris) {
                    rIdx.push(baseIdx + tri[0], baseIdx + tri[1], baseIdx + tri[2]);
                }
            });
            const roofGeo = new THREE.BufferGeometry();
            roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
            roofGeo.setAttribute('aF', new THREE.Float32BufferAttribute(rFl, 1));
            roofGeo.setIndex(rIdx);
            const roofMesh = new THREE.Mesh(roofGeo, new THREE.ShaderMaterial({
                vertexShader: EXACT_ROOF_VERT,
                fragmentShader: EXACT_ROOF_FRAG,
                uniforms: roofUniforms,
                side: THREE.DoubleSide
            }));
            roofMesh.frustumCulled = false;
            scene.add(roofMesh);

            const roofUrl = (textures && textures.roofLocal) || roofCfg.image;
            const onRoof = (tex) => {
                tex.colorSpace = '';
                tex.minFilter = THREE.LinearFilter;
                tex.anisotropy = 8;
                roofUniforms.uTex.value = tex;
                triggerRepaint();
            };
            loader.load(roofUrl, onRoof, undefined, () => {
                if (roofUrl !== roofCfg.image) loader.load(roofCfg.image, onRoof);
            });
        }

        // The Parkland garden clusters: Spring (P1,P2,P3,P5) / Forest (P6,P8) / Prime (M1,M2,M3)
        let facadeUrl = n.image;
        if (textures) {
            if (/^P[1235]$/.test(towerKey)) facadeUrl = textures.fxSpring || n.image;
            else if (/^P[68]$/.test(towerKey)) facadeUrl = textures.fxForest || n.image;
            else if (/^M/.test(towerKey)) facadeUrl = textures.fxPrime || n.image;
        }
        loader.load(facadeUrl, (tex) => {
            tex.colorSpace = '';
            tex.minFilter = THREE.LinearFilter;
            tex.anisotropy = 8;
            uniforms.uTex.value = tex;
            triggerRepaint();
        });

        return {
            key: towerKey,
            mc: r,
            mScale: iScale,
            scene,
            camera: new THREE.Camera(),
            uniforms,
            roofUniforms
        };
    }

    function createFacadeLayer(multiCfg, facadeCfg, textures) {
        if (!multiCfg || !window.THREE) return null;
        const THREE = window.THREE;
        let mapRef = null;
        let renderer = null;
        const towerObjs = {};
        let visibleFlag = true;
        const tmpVec4 = new THREE.Vector4();
        const tmpMat4 = new THREE.Matrix4();

        return {
            id: 'gh-t3-facade',
            type: 'custom',
            renderingMode: '3d',
            onRemove() {
                window.GHUB_RUNTIME?.disposeThree(renderer, Object.values(towerObjs).map(obj => obj.scene));
                renderer = null;
                mapRef = null;
            },
            onAdd(map, gl) {
                mapRef = map;
                const loader = new THREE.TextureLoader();
                loader.setCrossOrigin('anonymous');

                for (const [key, tInfo] of Object.entries(multiCfg)) {
                    const obj = buildSingleTowerFacade(key, tInfo, textures, loader, () => map.triggerRepaint());
                    if (obj) towerObjs[key] = obj;
                }

                renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
                renderer.autoClear = false;
            },
            render(gl, matrix) {
                if (!renderer || !visibleFlag) return;
                const matArr = getProjectionMatrixArray(matrix);
                if (!matArr) return;
                const mainProj = new THREE.Matrix4().fromArray(matArr);

                renderer.resetState();
                for (const obj of Object.values(towerObjs)) {
                    if (!obj.uniforms.uTex.value) continue;
                    const world = new THREE.Matrix4()
                        .makeTranslation(obj.mc.x, obj.mc.y, obj.mc.z)
                        .scale(new THREE.Vector3(obj.mScale, -obj.mScale, obj.mScale));
                    obj.camera.projectionMatrix.copy(mainProj).multiply(world);

                    tmpVec4.set(0, 0, 1, 0).applyMatrix4(tmpMat4.copy(obj.camera.projectionMatrix).invert());
                    if (Math.abs(tmpVec4.w) > 1e-12) {
                        obj.uniforms.uEye.value.set(tmpVec4.x / tmpVec4.w, tmpVec4.y / tmpVec4.w, tmpVec4.z / tmpVec4.w);
                    }
                    renderer.render(obj.scene, obj.camera);
                }
            },
            setVisible(v) {
                visibleFlag = !!v;
                if (mapRef) mapRef.triggerRepaint();
            },
            isVisible() {
                return visibleFlag;
            },
            setSelectedTower(selectedKey) {
                for (const [k, obj] of Object.entries(towerObjs)) {
                    obj.uniforms.uRise.value.y = (!selectedKey || k === selectedKey) ? 1.0 : 0.65;
                }
                if (mapRef) mapRef.triggerRepaint();
            },
            setMaxFloor(towerKey, maxFloorNum) {
                for (const [k, obj] of Object.entries(towerObjs)) {
                    if (maxFloorNum != null) {
                        obj.uniforms.uMaxF.value = maxFloorNum;
                        obj.roofUniforms.uRoofMax.value = maxFloorNum - 1;
                    } else {
                        obj.uniforms.uMaxF.value = 999;
                        obj.roofUniforms.uRoofMax.value = 999;
                    }
                }
                if (mapRef) mapRef.triggerRepaint();
            },
            setHoverGroup(towerKey, groupIdx) {
                const ranges = {
                    0: [26, 27],
                    1: [24, 25],
                    2: [13, 23],
                    3: [3, 12],
                    4: [1, 2]
                };
                const r = groupIdx != null ? ranges[groupIdx] : null;
                for (const [k, obj] of Object.entries(towerObjs)) {
                    if (r && (!towerKey || k === towerKey)) {
                        obj.uniforms.uHi.value.set(r[0], r[1]);
                    } else {
                        obj.uniforms.uHi.value.set(-1, -2);
                    }
                }
                if (mapRef) mapRef.triggerRepaint();
            }
        };
    }

    // =========================================================================
    // 3. EXACT G-HUB 3D FLOATING FLOORPLATE CUTOUT LAYER (sn port)
    // =========================================================================
    function createFloorPlateLayer(originLngLat) {
        if (!window.THREE) return null;
        const THREE = window.THREE;
        const mc = maplibregl.MercatorCoordinate.fromLngLat(originLngLat, 0);
        const mScale = mc.meterInMercatorCoordinateUnits();
        const toM = (pt) => {
            const c = maplibregl.MercatorCoordinate.fromLngLat(pt, 0);
            return [(c.x - mc.x) / mScale, -(c.y - mc.y) / mScale];
        };

        let mapRef = null;
        let renderer = null;
        let scene = null;
        let camera = null;
        let plateGeo = null;
        let plateMat = null;
        let plateMesh = null;
        const texCache = new Map();
        let loader = null;

        return {
            id: 'gh-t3-plate',
            type: 'custom',
            renderingMode: '3d',
            onAdd(map, gl) {
                mapRef = map;
                scene = new THREE.Scene();
                camera = new THREE.Camera();
                loader = new THREE.TextureLoader();
                loader.setCrossOrigin('anonymous');

                plateGeo = new THREE.BufferGeometry();
                plateGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3));
                plateGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
                plateGeo.setIndex([0, 1, 2, 0, 2, 3]);

                plateMat = new THREE.MeshBasicMaterial({
                    transparent: true,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                    polygonOffset: true,
                    polygonOffsetFactor: -2,
                    polygonOffsetUnits: -4
                });
                plateMesh = new THREE.Mesh(plateGeo, plateMat);
                plateMesh.frustumCulled = false;
                plateMesh.visible = false;
                scene.add(plateMesh);

                renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
                renderer.autoClear = false;
            },
            setPlate(plateCfg, zElevation) {
                if (!plateGeo || !plateMat || !plateMesh) return;
                const url = plateCfg && (plateCfg.img || plateCfg.url);
                const corners = plateCfg && plateCfg.corners;
                if (!url || !corners || corners.length < 4) {
                    plateMesh.visible = false;
                    if (mapRef) mapRef.triggerRepaint();
                    return;
                }

                const posAttr = plateGeo.getAttribute('position');
                corners.slice(0, 4).forEach((pt, idx) => {
                    const [x, y] = toM(pt);
                    posAttr.setXYZ(idx, x, y, zElevation + 0.12);
                });
                posAttr.needsUpdate = true;

                const applyTex = (tex) => {
                    plateMat.map = tex;
                    plateMat.needsUpdate = true;
                    plateMesh.visible = true;
                    if (mapRef) mapRef.triggerRepaint();
                };

                if (texCache.has(url)) {
                    applyTex(texCache.get(url));
                } else {
                    loader.load(url, (tex) => {
                        tex.colorSpace = THREE.SRGBColorSpace;
                        tex.anisotropy = 8;
                        texCache.set(url, tex);
                        applyTex(tex);
                    });
                }
            },
            render(gl, matrix) {
                if (!renderer || !scene || !camera || !plateMesh || !plateMesh.visible) return;
                const matArr = getProjectionMatrixArray(matrix);
                if (!matArr) return;
                const proj = new THREE.Matrix4().fromArray(matArr);
                const world = new THREE.Matrix4().makeTranslation(mc.x, mc.y, mc.z).scale(new THREE.Vector3(mScale, -mScale, mScale));
                camera.projectionMatrix = proj.multiply(world);
                renderer.resetState();
                renderer.render(scene, camera);
            }
        };
    }

    // Export to global namespace
    window.Parkland3DEngine = {
        distMeters,
        bearingDeg,
        offsetLngLat,
        project3D,
        buildUnitWallFrames,
        buildUnitViewCone,
        computeBalconyCamera,
        createWaveParkLayer,
        createFacadeLayer,
        createFloorPlateLayer
    };
})();

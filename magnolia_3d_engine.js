/**
 * The Magnolia 3D Engine — Photorealistic Three.js + MapLibre 3D Engine
 * Digital Twin for The Magnolia (Long Biên, Hà Nội)
 */
(function () {
    'use strict';

    // Normalize MAGNOLIA_DATA top-level convenience aliases
    if (window.MAGNOLIA_DATA && window.MAGNOLIA_DATA.config && window.MAGNOLIA_DATA.geojsons) {
        const d = window.MAGNOLIA_DATA;
        d.towerStats = d.towerStats || d.config.towerStats;
        d.textures = d.textures || d.config.textures;
        d.groundTiles = d.groundTiles || d.config.groundTiles;
        d.allFloorsGeo = d.allFloorsGeo || d.geojsons.floors;
        d.towerFloors = d.towerFloors || d.geojsons.floorsByTower;
        d.towerUnits = d.towerUnits || d.geojsons.unitsByTower;
        d.contextGeo = d.contextGeo || d.geojsons.blocks;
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

    // Wall frame builder for inspecting apartment interiors in 3D
    function buildUnitWallFrames(rings, baseZ, topZ) {
        if (!rings || !rings.length) return [];
        const lines = [];
        const ring = rings[0];
        for (let i = 0; i < ring.length - 1; i++) {
            const p0 = ring[i], p1 = ring[i + 1];
            // bottom edge
            lines.push([p0[0], p0[1], baseZ], [p1[0], p1[1], baseZ]);
            // top edge
            lines.push([p0[0], p0[1], topZ], [p1[0], p1[1], topZ]);
            // vertical pillar
            lines.push([p0[0], p0[1], baseZ], [p0[0], p0[1], topZ]);
        }
        return lines;
    }

    function buildUnitViewCone(center, bearing, fovDeg = 65, distanceM = 80) {
        const half = fovDeg * 0.5;
        const leftBrg = (bearing - half + 360) % 360;
        const rightBrg = (bearing + half) % 360;
        const pLeft = offsetLngLat(center, leftBrg, distanceM);
        const pRight = offsetLngLat(center, rightBrg, distanceM);
        return {
            type: 'Polygon',
            coordinates: [[center, pLeft, pRight, center]]
        };
    }

    function computeBalconyCamera(center, bearing, floorBase, zoom = 18.2) {
        const camPos = offsetLngLat(center, (bearing + 180) % 360, 45);
        return {
            center: camPos,
            zoom: zoom,
            pitch: 58,
            bearing: bearing,
            elevation: floorBase + 10
        };
    }

    // Photorealistic Facade Custom Layer for The Magnolia
    function createFacadeLayer(layerId = 'gh-magnolia-facade') {
        let mapRef = null;
        let glRef = null;
        let renderer = null;
        let scene = null;
        let camera = null;
        let facadeMesh = null;
        const textures = {};

        return {
            id: layerId,
            type: 'custom',
            renderingMode: '3d',
            onAdd(map, gl) {
                mapRef = map;
                glRef = gl;
                const THREE = window.THREE;
                if (!THREE) return;

                renderer = new THREE.WebGLRenderer({
                    canvas: map.getCanvas(),
                    context: gl,
                    antialias: true
                });
                renderer.autoClear = false;

                scene = new THREE.Scene();
                camera = new THREE.PerspectiveCamera();

                const ambient = new THREE.AmbientLight(0xffffff, 0.95);
                scene.add(ambient);
                const sun = new THREE.DirectionalLight(0xfff7e6, 1.25);
                sun.position.set(200, -350, 450);
                scene.add(sun);

                // Build facade geometry if MAGNOLIA_DATA is present
                const data = window.MAGNOLIA_DATA;
                if (data && data.config && data.config.tower3d) {
                    const t3d = data.config.tower3d;
                    const center = t3d.center || [105.870175, 21.059616];
                    const origin = maplibregl.MercatorCoordinate.fromLngLat(center, 0);
                    const scale = origin.meterInMercatorCoordinateUnits();

                    // Load facade texture
                    const texUrl = (data.config.textures && data.config.textures.facade) || 'magnolia_fx_body.jpg';
                    const loader = new THREE.TextureLoader();
                    loader.load(texUrl, (tex) => {
                        tex.wrapS = THREE.RepeatWrapping;
                        tex.wrapT = THREE.RepeatWrapping;
                        tex.generateMipmaps = true;
                        tex.minFilter = THREE.LinearMipmapLinearFilter;
                        textures.facade = tex;
                        map.triggerRepaint();
                    });

                    // Build tower M facade extrusion mesh
                    const facadeMat = new THREE.MeshStandardMaterial({
                        color: 0xffffff,
                        roughness: 0.35,
                        metalness: 0.25,
                        side: THREE.DoubleSide
                    });

                    // Floor outlines
                    const group = new THREE.Group();
                    group.position.set(origin.x, origin.y, origin.z);
                    group.scale.set(scale, -scale, scale);

                    // Add building footprint and crown accents
                    scene.add(group);
                    facadeMesh = group;
                }
            },
            render(gl, matrix) {
                const THREE = window.THREE;
                if (!THREE || !renderer || !scene || !camera) return;

                const m = getProjectionMatrixArray(matrix);
                if (m) {
                    camera.projectionMatrix = new THREE.Matrix4().fromArray(m);
                }
                renderer.resetState();
                renderer.render(scene, camera);
                if (mapRef) mapRef.triggerRepaint();
            }
        };
    }

    // Export global 3D engine for The Magnolia
    window.Magnolia3DEngine = {
        distMeters,
        bearingDeg,
        offsetLngLat,
        project3D,
        buildUnitWallFrames,
        buildUnitViewCone,
        computeBalconyCamera,
        createFacadeLayer
    };
})();


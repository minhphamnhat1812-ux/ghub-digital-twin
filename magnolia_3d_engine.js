/**
 * The Magnolia — MapLibre 3D projection and apartment geometry helpers.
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

    // Observe the actual elevation projection without an extra renderer or repaint loop.
    function createProjectionLayer(layerId = 'magnolia-projection') {
        return {
            id: layerId, type: 'custom', renderingMode: '3d',
            onAdd() { lastMainMatrix = null; },
            render(gl, matrix) { getProjectionMatrixArray(matrix); },
            onRemove() { lastMainMatrix = null; }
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
        createProjectionLayer
    };
})();


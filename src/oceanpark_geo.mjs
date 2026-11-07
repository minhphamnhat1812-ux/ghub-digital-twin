import * as THREE from 'three';
import calibration from './oceanpark_calibration.json';
const [a, b, c, d, e, f] = calibration.pageToMercator;
export function pageToLngLat([x, y]) {
  const mx = a * x + b * y + c, my = d * x + e * y + f;
  return [mx * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180 / Math.PI];
}
export function createGeographicView({ scene, ground, batches, tiles, onSelect, onMove, onError }) {
  const map = new window.maplibregl.Map({
    container: 'geoHost', center: [105.9547, 20.9945], zoom: 15.1, pitch: 40, bearing: 0,
    maxZoom: 21, minZoom: 13, attributionControl: true,
    style: { version: 8, sources: { satellite: { type: 'raster', tileSize: 256,
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      attribution: 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community', maxzoom: 19 } },
      layers: [{ id: 'satellite', type: 'raster', source: 'satellite' }] }
  });
  const camera = new THREE.Camera();
  const scale = window.maplibregl.MercatorCoordinate.fromLngLat([105.9547, 20.9945]).meterInMercatorCoordinateUnits();
  const [width, height] = calibration.pageSize;
  const transform = new THREE.Matrix4().set(a, 0, b, c + a * width / 2 + b * height / 2,
    d, 0, e, f + d * width / 2 + e * height / 2,
    0, scale * calibration.heightMetersPerPageUnit, 0, 0,
    0, 0, 0, 1);
  let renderer, ready = false, active = false;
  const fit = () => map.fitBounds([[105.9435, 20.986], [105.965, 21.0025]], { padding: { top: 55, bottom: 110, left: 35, right: 45 }, pitch: 35, bearing: 0, duration: 0 });
  map.on('load', () => {
    fit();
    map.addLayer({ id: 'oceanpark-model', type: 'custom', renderingMode: '3d',
      onAdd(map, gl) { renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl }); renderer.autoClear = false; },
      render(gl, matrix) {
        if (!active) return;
        camera.projectionMatrix.fromArray(matrix).multiply(transform);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        const groundVisible = ground.visible;
        const visibleTiles = [...tiles.values()].filter(tile => tile.visible);
        ground.visible = false;
        visibleTiles.forEach(tile => { tile.visible = false; });
        renderer.resetState();
        renderer.render(scene, camera);
        ground.visible = groundVisible;
        visibleTiles.forEach(tile => { tile.visible = true; });
      }
    });
    ready = true;
    onMove();
  });
  map.on('move', onMove);
  map.on('error', () => onError());
  map.on('click', event => {
    if (!active || !ready || !document.getElementById('showGeoLots').checked) return;
    const x = event.point.x / map.getCanvas().clientWidth * 2 - 1;
    const y = 1 - event.point.y / map.getCanvas().clientHeight * 2;
    const inverse = camera.projectionMatrixInverse;
    const start = new THREE.Vector3(x, y, -1).applyMatrix4(inverse);
    const end = new THREE.Vector3(x, y, 1).applyMatrix4(inverse);
    const ray = new THREE.Raycaster(start, end.sub(start).normalize());
    const hit = ray.intersectObjects(batches.filter(mesh => mesh.visible), false)[0];
    if (hit) onSelect(hit.object.geometry.attributes.footprint.getX(hit.face.a));
  });
  return {
    map, get ready() { return ready; }, calibration,
    activate(value) { active = value; if (value) { map.resize(); map.triggerRepaint(); } },
    repaint() { map.triggerRepaint(); },
    focus(point, zoom) { map.easeTo({ center: pageToLngLat(point), zoom: Math.min(20, 15 + Math.log2(zoom)), duration: 400 }); },
    reset() { map.easeTo({ center: [105.9547, 20.9945], zoom: 15.1, pitch: 40, bearing: 0, duration: 400 }); },
    project(point, elevation = 0) {
      if (elevation && ready) {
        const p = new THREE.Vector3(point[0] - width / 2, elevation, point[1] - height / 2).applyMatrix4(camera.projectionMatrix);
        return { x: (p.x + 1) / 2 * map.getCanvas().clientWidth, y: (1 - p.y) / 2 * map.getCanvas().clientHeight };
      }
      const p = map.project(pageToLngLat(point)); return { x: p.x, y: p.y };
    },
    tileVisible(tile) {
      const corners = [[tile.x, tile.y], [tile.x + tile.width, tile.y], [tile.x, tile.y + tile.height], [tile.x + tile.width, tile.y + tile.height]].map(p => map.project(pageToLngLat(p)));
      return Math.max(...corners.map(p => p.x)) > -50 && Math.min(...corners.map(p => p.x)) < map.getCanvas().clientWidth + 50 && Math.max(...corners.map(p => p.y)) > -50 && Math.min(...corners.map(p => p.y)) < map.getCanvas().clientHeight + 50;
    }
  };
}

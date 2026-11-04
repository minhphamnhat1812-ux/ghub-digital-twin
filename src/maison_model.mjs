import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import metadata from '../maison_metadata.json' with { type: 'json' };
import { floorLayout, layoutKey } from './maison_layouts.mjs';

export function localToLngLat([x, , z], config = metadata.config) {
  const angle = config.heading * Math.PI / 180;
  const east = x * Math.cos(angle) + z * Math.sin(angle);
  const north = x * Math.sin(angle) - z * Math.cos(angle);
  return [config.center[0] + east / (111319.49079327358 * Math.cos(config.center[1] * Math.PI / 180)), config.center[1] + north / 111319.49079327358];
}
export const normalizeCode = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const units = metadata.units.map(unit => ({
  ...unit, f: unit.floor, unitType: unit.type, unitTypeLabel: metadata.catalog[unit.type]?.name_vi || unit.type,
  areaNet: unit.nfa_m2, areaGross: unit.gfa_m2, status: 'contact', priceFullVAT: 0,
  floors: [unit.floor, ...(metadata.floorReferences || []).filter(r => r.parentCode === unit.code).map(r => r.floor)],
  aliases: (metadata.floorReferences || []).filter(r => r.parentCode === unit.code).map(r => r.legacyCode),
  base: (unit.floor - 1) * metadata.config.floorHeight,
  top: Math.max(unit.floor, ...(metadata.floorReferences || []).filter(r => r.parentCode === unit.code).map(r => r.floor)) * metadata.config.floorHeight,
  center: localToLngLat(metadata.config.towers[unit.tower].local)
}));
export const data = {
  ...metadata, units,
  towerUnits: Object.fromEntries(['M', 'P'].map(tower => [tower, { type: 'FeatureCollection', features: units.filter(u => u.tower === tower).map(properties => ({ type: 'Feature', geometry: null, properties })) }])),
  towerStats: Object.fromEntries(Object.entries(metadata.config.towers).map(([tower, spec]) => [tower, { center: localToLngLat(spec.local), height: metadata.config.floorHeight * metadata.config.floors, stockCount: spec.total }]))
};
export function filterUnits({ tower = 'all', floor = 'all', query = '', type = 'all' } = {}) {
  const key = normalizeCode(query);
  return units.filter(u => (tower === 'all' || u.tower === tower) && (floor === 'all' || u.floors.includes(Number(floor))) && (type === 'all' || u.type === type) && (!key || [u.code, ...u.aliases].some(code => normalizeCode(code).includes(key))));
}
export const getUnit = code => units.find(unit => [unit.code, ...unit.aliases].some(value => normalizeCode(value) === normalizeCode(code)));
export const getFloorLayout = (tower, floor) => floorLayout(tower, floor, units);
export const floorRange = unit => unit.floors.length > 1 ? `${unit.floors[0]}–${unit.floors.at(-1)}` : String(unit.floor).padStart(2, '0');
export function formatPrice(unit) {
  let prices = unit.prices || {};
  try { if (typeof prices === 'string') prices = JSON.parse(prices); } catch { prices = {}; }
  const price = Number(prices.price_tts ?? prices.giaTTS ?? unit.priceFullVAT ?? 0);
  return price > 0 ? (price / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 3 }) + ' tỷ VNĐ' : 'Liên hệ';
}

const buffers = new Map();
function loadBuffer(url) {
  if (!buffers.has(url)) buffers.set(url, fetch(url).then(response => {
    if (!response.ok) throw new Error(`Không tải được mô hình (${response.status}).`);
    return response.arrayBuffer();
  }).catch(error => { buffers.delete(url); throw error; }));
  return buffers.get(url);
}
function disposeObject(scene) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  scene?.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material) continue;
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  for (const resource of [...geometries, ...materials, ...textures]) resource.dispose();
}

// The static source has 1,634 meshes and 24 materials. Batch by material, retaining
// real geometry and dimensions while reducing draw calls; keep picking on geometry.
export function batchModel(source, { splitContext = false } = {}) {
  source.updateMatrixWorld(true);
  const buckets = new Map();
  let meshes = 0;
  source.traverse(mesh => {
    if (!mesh.isMesh) return;
    meshes++;
    const sourceMaterial = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    mesh.geometry.computeBoundingBox();
    const position = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld).getCenter(new THREE.Vector3());
    const context = splitContext && (/Site_Ground/.test(mesh.name) || Math.abs(position.x) > 30 || Math.abs(position.z) > 75);
    const bucketKey = sourceMaterial.uuid + (context ? ':context' : ':site');
    if (Array.isArray(mesh.material) && mesh.material.length > 1) throw new Error('Mô hình cần chuẩn hóa vật liệu trước khi ghép.');
    if (!buckets.has(bucketKey)) {
      const material = new THREE.MeshStandardMaterial({
        color: sourceMaterial.color, roughness: Math.max(.3, sourceMaterial.roughness), metalness: Math.min(.55, sourceMaterial.metalness),
        emissive: sourceMaterial.emissive, emissiveIntensity: Math.min(1.3, sourceMaterial.emissiveIntensity || 0),
        side: THREE.DoubleSide,
        transparent: !!sourceMaterial.transparent || sourceMaterial.transmission > 0,
        opacity: sourceMaterial.transmission > 0 ? .5 : sourceMaterial.opacity,
        depthWrite: !(sourceMaterial.transmission > 0)
      });
      buckets.set(bucketKey, { material, geometries: [], context });
    }
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal'].includes(name)) geometry.deleteAttribute(name);
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    buckets.get(bucketKey).geometries.push(flat);
  });
  const group = new THREE.Group();
  for (const { material, geometries, context } of buckets.values()) {
    const geometry = mergeGeometries(geometries, false);
    if (!geometry) throw new Error('Không thể tối ưu hình học mô hình.');
    for (const part of geometries) part.dispose();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.context = context;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return { group, sourceMeshes: meshes, batches: group.children.length };
}

export function createLayer({ id = 'maison-model', config = data.config, onReady = () => {}, onError = () => {} } = {}) {
  let map, renderer, scene, camera, model, active = false, projection = null, placement;
  let selected = null, clipped = false, visible = true;
  let contextVisible = false;
  const raycaster = new THREE.Raycaster();
  const stats = { ready: false, sourceMeshes: 0, batches: 0, assetBytes: 0, center: [...config.center], heading: config.heading };
  const highlight = new THREE.Group();
  const clippingPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 200);
  function updateSelection() {
    disposeObject(highlight);
    highlight.clear();
    if (selected) {
      const sign = selected.tower === 'M' ? 1 : -1;
      const y = selected.floor * config.floorHeight + .25;
      for (const [x, z, width, depth] of [[-8, sign * 23.5, 22, 21], [9, sign * 18, 15.5, 14]]) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, .25, depth), new THREE.MeshBasicMaterial({ color: '#f7cc82', transparent: true, opacity: .6, depthTest: true, depthWrite: false }));
        mesh.position.set(x, y, z);
        highlight.add(mesh);
      }
    }
    if (renderer) {
      clippingPlane.constant = selected ? selected.floor * config.floorHeight + .55 : 200;
      renderer.clippingPlanes = selected && clipped ? [clippingPlane] : [];
    }
    map?.triggerRepaint();
  }
  const layer = {
    id, type: 'custom', renderingMode: '3d',
    onAdd(mapInstance, gl) {
      map = mapInstance;
      active = true;
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera();
      scene.add(new THREE.HemisphereLight(0xfff5df, 0x456270, 2));
      const sun = new THREE.DirectionalLight(0xfff2d9, 3);
      sun.position.set(-90, 160, 110);
      scene.add(sun);
      const fill = new THREE.DirectionalLight(0xe3efff, 1.8);
      fill.position.set(80, 70, -100);
      scene.add(fill, highlight);
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.3;
      const origin = window.maplibregl.MercatorCoordinate.fromLngLat(config.center, 0);
      const scale = origin.meterInMercatorCoordinateUnits();
      placement = new THREE.Matrix4().makeTranslation(origin.x, origin.y, origin.z)
        .scale(new THREE.Vector3(scale, -scale, scale))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
        .multiply(new THREE.Matrix4().makeRotationY(config.heading * Math.PI / 180));
      loadBuffer(config.modelUrl).then(buffer => new GLTFLoader().parseAsync(buffer, '')).then(gltf => {
        if (!active) { disposeObject(gltf.scene); return; }
        const result = batchModel(gltf.scene, { splitContext: true });
        disposeObject(gltf.scene);
        model = result.group;
        model.children.forEach(mesh => { mesh.visible = !mesh.userData.context || contextVisible; });
        scene.add(model);
        const bounds = new THREE.Box3().setFromObject(model);
        Object.assign(stats, { ready: true, sourceMeshes: result.sourceMeshes, batches: result.batches, visibleBatches: model.children.filter(mesh => mesh.visible).length, bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() } });
        updateSelection();
        onReady({ ...stats });
      }).catch(error => { if (active) onError(error); });
      loadBuffer(config.modelUrl).then(buffer => { stats.assetBytes = buffer.byteLength; }).catch(() => {});
    },
    render(gl, argument) {
      if (!renderer || !active || !visible) return;
      const matrix = argument?.defaultProjectionData?.mainMatrix || argument;
      if (!matrix || matrix.length !== 16) return;
      projection = new THREE.Matrix4().fromArray(matrix).multiply(placement);
      camera.projectionMatrix.copy(projection);
      camera.projectionMatrixInverse.copy(projection).invert();
      renderer.resetState();
      renderer.render(scene, camera);
    },
    onRemove() {
      active = false;
      stats.ready = false;
      disposeObject(scene);
      renderer?.dispose();
      model = renderer = scene = camera = null;
      projection = null;
    },
    selectFloor(tower, floor, cutaway = true) {
      if (!config.towers[tower] || !Number.isInteger(Number(floor)) || floor < 1 || floor > config.floors) throw new Error('Tòa hoặc tầng không hợp lệ.');
      selected = { tower, floor: Number(floor) };
      clipped = cutaway;
      updateSelection();
    },
    showAll() { selected = null; clipped = false; updateSelection(); },
    setCutaway(value) { clipped = !!value; updateSelection(); },
    setVisible(value) { visible = !!value; map?.triggerRepaint(); },
    setContext(value) { contextVisible = !!value; model?.children.forEach(mesh => { mesh.visible = !mesh.userData.context || contextVisible; }); stats.visibleBatches = model?.children.filter(mesh => mesh.visible).length || 0; map?.triggerRepaint(); },
    getStats() { return { ...stats, selected, clipped }; },
    project(local) {
      if (!projection) return null;
      const vector = new THREE.Vector4(...local, 1).applyMatrix4(projection);
      if (vector.w <= 0) return null;
      return { x: (vector.x / vector.w + 1) * map.getCanvas().clientWidth / 2, y: (1 - vector.y / vector.w) * map.getCanvas().clientHeight / 2 };
    },
    pick(point) {
      if (!projection || !model || !visible) return null;
      const x = point.x / map.getCanvas().clientWidth * 2 - 1, y = 1 - point.y / map.getCanvas().clientHeight * 2;
      const inverse = projection.clone().invert();
      const near = new THREE.Vector3(x, y, -1).applyMatrix4(inverse);
      const far = new THREE.Vector3(x, y, 1).applyMatrix4(inverse);
      raycaster.set(near, far.sub(near).normalize());
      const hits = raycaster.intersectObject(model, true);
      for (const hit of hits) {
        const p = hit.point;
        if (p.x < -20 || p.x > 18 || Math.abs(p.z) < 8 || Math.abs(p.z) > 35 || p.y < 7 || (clipped && selected && p.y > selected.floor * config.floorHeight + .55)) continue;
        return { tower: p.z > 0 ? 'M' : 'P', floor: Math.max(2, Math.min(config.floors, Math.round(p.y / config.floorHeight))) };
      }
      return null;
    }
  };
  return layer;
}

if (typeof window !== 'undefined') {
  window.MAISON_DATA = data;
  window.MaisonModel = { createLayer, filterUnits, normalizeCode, formatPrice, localToLngLat, getUnit, getFloorLayout, floorRange, layoutKey };
}

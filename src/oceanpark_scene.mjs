import { createGeographicView } from './oceanpark_geo.mjs';
import { clipToTile } from './oceanpark_geometry.mjs';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const data = window.OCEANPARK_DATA;
const element = id => document.getElementById(id);
const width = data.source.width;
const height = data.source.height;
const stage = element('stage');
const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const number = value => value.toLocaleString('vi-VN');
const state = {
  mode: '3d',
  tab: 'zones',
  zone: 'all',
  categories: new Set(Object.keys(data.categories)),
  selection: null,
  ready: false,
  heightScale: 1
};
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 25000);
camera.position.set(0, 5000, 3500);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, innerWidth < 700 ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
element('canvasHost').appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = .14;
controls.minZoom = .6;
controls.maxZoom = 32;
controls.maxPolarAngle = Math.PI * .46;
controls.minPolarAngle = .001;
controls.screenSpacePanning = false;
controls.target.set(0, 0, 0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x203638, 2.1));
const sun = new THREE.DirectionalLight(0xfff2dc, 2.2);
sun.position.set(-1500, 4000, 1800);
scene.add(sun);

const textureLoader = new THREE.TextureLoader();
const groundMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(width, height).rotateX(-Math.PI / 2), groundMaterial);
ground.position.y = -.2;
scene.add(ground);
const buildings = new THREE.Group();
scene.add(buildings);
const batches = [];
const roofs = [];
let overviewTexture = null;
let geographic = null;
const tileLayers = new Map();
const requestedTiles = new Set();
const failedTiles = new Set();
const pins = [];
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const projected = new THREE.Vector3();
let frame = null;
let outline = null;
let pendingTiles = 0;
let dragStart = null;

function position(point, elevation = 0) {
  return new THREE.Vector3(point[0] - width / 2, elevation, point[1] - height / 2);
}

function requestRender() {
  if (frame === null) frame = requestAnimationFrame(render);
}

function render() {
  frame = null;
  controls.update();
  if (state.mode === 'geo') geographic?.repaint();
  else renderer.render(scene, camera);
  updatePins();
  loadVisibleDetails();
}

function resize() {
  const bounds = stage.getBoundingClientRect();
  const aspect = bounds.width / Math.max(1, bounds.height);
  const viewHeight = Math.max(height * 1.08, width * 1.08 / aspect);
  camera.left = -viewHeight * aspect / 2;
  camera.right = viewHeight * aspect / 2;
  camera.top = viewHeight / 2;
  camera.bottom = -viewHeight / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(bounds.width, bounds.height);
  geographic?.map.resize();
  requestRender();
}

function buildGeometry() {
  const groups = new Map();
  const roofGroups = new Map();
  for (const footprint of data.footprints) {
    const shape = new THREE.Shape();
    footprint.points.forEach(([x, y], index) => {
      if (index === 0) shape.moveTo(x - width / 2, height / 2 - y);
      else shape.lineTo(x - width / 2, height / 2 - y);
    });
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 18, bevelEnabled: false, steps: 1 });
    geometry.rotateX(-Math.PI / 2);
    const indices = new Float32Array(geometry.attributes.position.count).fill(footprint.id);
    geometry.setAttribute('footprint', new THREE.BufferAttribute(indices, 1));
    // Clip each roof at image tile boundaries so labels crossing a seam stay aligned.
    for (const tile of data.tiles) {
      const points = clipToTile(footprint.points, tile);
      if (points.length < 3) continue;
      const roofShape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x - width / 2, height / 2 - y)));
      const roofGeometry = new THREE.ShapeGeometry(roofShape).rotateX(-Math.PI / 2).translate(0, 18.04, 0);
      const positions = roofGeometry.attributes.position;
      const overviewUV = [], detailUV = [];
      for (let index = 0; index < positions.count; index++) {
        const x = positions.getX(index) + width / 2;
        const y = positions.getZ(index) + height / 2;
        overviewUV.push(x / width, 1 - y / height);
        detailUV.push((x - tile.x) / tile.width, 1 - (y - tile.y) / tile.height);
      }
      roofGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(overviewUV, 2));
      roofGeometry.setAttribute('detailUV', new THREE.Float32BufferAttribute(detailUV, 2));
      roofGeometry.setAttribute('overviewUV', new THREE.Float32BufferAttribute(overviewUV, 2));
      const roofKey = footprint.zone + ':' + footprint.kind + ':' + tile.image;
      if (!roofGroups.has(roofKey)) roofGroups.set(roofKey, { tile, footprint, geometries: [] });
      roofGroups.get(roofKey).geometries.push(roofGeometry);
    }
    const key = footprint.zone + ':' + footprint.kind;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(geometry);
  }
  for (const [key, geometries] of groups) {
    const [zone, kind] = key.split(':');
    const color = new THREE.Color(data.categories[kind].color);
    const material = new THREE.MeshStandardMaterial({ color, roughness: .85, metalness: 0 });
    const geometry = mergeGeometries(geometries);
    geometries.forEach(item => item.dispose());
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData = { zone, kind };
    buildings.add(mesh);
    batches.push(mesh);
  }
  for (const { tile, footprint, geometries } of roofGroups.values()) {
    const geometry = mergeGeometries(geometries);
    geometries.forEach(item => item.dispose());
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    mesh.userData = { zone: footprint.zone, kind: footprint.kind, tile: tile.image };
    buildings.add(mesh);
    roofs.push(mesh);
  }
}

function setRoofTexture(image, texture) {
  for (const roof of roofs) {
    if (image && roof.userData.tile !== image) continue;
    roof.material.map = texture || overviewTexture;
    roof.geometry.setAttribute('uv', roof.geometry.getAttribute(texture ? 'detailUV' : 'overviewUV'));
    roof.material.needsUpdate = true;
  }
}


function refreshVisibility() {
  buildings.visible = state.mode !== '2d' && (state.mode !== 'geo' || element('showGeoLots').checked);
  if (outline) outline.visible = state.mode !== 'geo' || element('showGeoLots').checked;
  for (const mesh of [...batches, ...roofs]) {
    mesh.visible = state.categories.has(mesh.userData.kind) && (state.zone === 'all' || mesh.userData.zone === state.zone);
  }
  requestRender();
}

function showSelection(title, description, point, label, kind) {
  state.selection = { point, kind };
  element('selectionTitle').textContent = title;
  element('selectionDescription').textContent = description;
  element('selectionEyebrow').textContent = label;
  element('readSource').hidden = !point;
  element('selectionCard').hidden = false;
  closeMobilePanel();
  requestRender();
}

function focus(point, zoom) {
  if (!point) return;
  if (state.mode === 'geo') { geographic?.focus(point, zoom); return; }
  const target = position(point);
  const offset = target.clone().sub(controls.target);
  controls.target.copy(target);
  camera.position.add(offset);
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
  requestRender();
}

function chooseZone(zone) {
  state.zone = zone.id;
  refreshVisibility();
  focus(zone.point, 2.9);
  showSelection(zone.name, `${number(zone.areaHa)} ha · ${number(zone.homes)} căn theo danh mục phân khu trong PDF.`, zone.point, 'PHÂN KHU THẤP TẦNG', 'zone');
  renderList();
}

function chooseAmenity(amenity) {
  if (amenity.point) focus(amenity.point, 4);
  showSelection(amenity.name, amenity.description || 'Tiện ích được ghi trong danh mục của tổng mặt bằng.', amenity.point, 'TIỆN ÍCH ' + amenity.id, 'amenity');
  pins.forEach(pin => pin.element.classList.toggle('active', pin.amenity.id === amenity.id));
}

function chooseFootprint(footprint) {
  if (outline) {
    scene.remove(outline);
    outline.geometry.dispose();
    outline.material.dispose();
  }
  const points = [...footprint.points, footprint.points[0]].map(point => position(point, 19));
  outline = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0xffe4b3, depthTest: false }));
  outline.renderOrder = 10;
  scene.add(outline);
  outline.position.y = state.mode !== '2d' ? 19 * (state.heightScale - 1) : -18.6;
  const zone = data.zones.find(item => item.id === footprint.zone);
  showSelection(data.categories[footprint.kind].name, `${zone?.name || 'Khu được đánh dấu trên mặt bằng'}. Mã lô, diện tích và ranh lô giữ nguyên từ bản vẽ. Phóng gần hoặc mở 2D để đọc rõ; chưa có danh mục mã căn đã đối soát.`, footprint.center, 'KHỐI THEO MẶT BẰNG PDF', 'footprint');
}

function setMode(mode) {
  state.mode = mode;
  const isGeo = mode === 'geo';
  element('canvasHost').hidden = isGeo;
  element('geoHost').hidden = !isGeo;
  element('geoOptions').hidden = !isGeo;
  if (isGeo && !geographic) {
    if (!window.maplibregl) { setMode('3d'); element('detailStatus').textContent = 'Chưa tải được bản đồ vệ tinh. Bạn vẫn có thể xem bản vẽ.'; return; }
    geographic = createGeographicView({ scene, ground, batches, tiles: tileLayers,
      onSelect: id => chooseFootprint(data.footprints[id]), onMove: requestRender,
      onError: () => { if (state.mode === 'geo') element('geoNotice').textContent = 'Ảnh vệ tinh chưa tải đủ. Kiểm tra kết nối hoặc xem Bản vẽ 2D.'; }
    });
  }
  geographic?.activate(isGeo);
  controls.enabled = !isGeo;
  element('viewGeo').classList.toggle('active', isGeo);
  element('viewGeo').setAttribute('aria-pressed', String(isGeo));
  failedTiles.clear();
  const target = controls.target.clone();
  camera.position.copy(target).add(mode === '2d' ? new THREE.Vector3(0, 6000, .01) : new THREE.Vector3(0, 5000, 3500));
  controls.enableRotate = mode === '3d';
  controls.mouseButtons.LEFT = mode === '2d' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  controls.touches.ONE = mode === '2d' ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  element('view3d').classList.toggle('active', mode === '3d');
  element('view2d').classList.toggle('active', mode === '2d');
  element('view3d').setAttribute('aria-pressed', String(mode === '3d'));
  element('view2d').setAttribute('aria-pressed', String(mode === '2d'));
  element('categoryFilters').querySelectorAll('input').forEach(input => { input.disabled = mode === '2d'; });
  element('heightScale').disabled = mode === '2d';
  element('sceneCaption').textContent = isGeo ? 'Ảnh vệ tinh · Vị trí lô tham khảo' : mode === '2d' ? 'Bản vẽ nguồn · Phóng gần để đọc mã lô' : 'Mặt bằng tổng thể · Khối 3D mô phỏng';
  element('gestureHint').textContent = isGeo ? 'Kéo để di chuyển · Chuột phải để xoay' : mode === '2d' ? 'Kéo để dịch chuyển · Cuộn hoặc chụm để phóng to' : 'Kéo để xoay · Cuộn hoặc chụm để phóng to';
  for (const tile of tileLayers.values()) tile.visible = mode === '2d';
  if (outline) outline.position.y = mode !== '2d' ? 19 * (state.heightScale - 1) : -18.6;
  refreshVisibility();
}

function reset() {
  state.zone = 'all';
  if (state.mode === 'geo') geographic?.reset();
  state.selection = null;
  if (outline) { scene.remove(outline); outline.geometry.dispose(); outline.material.dispose(); outline = null; }
  element('selectionCard').hidden = true;
  controls.target.set(0, 0, 0);
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  setMode(state.mode);
  renderList();
  closeMobilePanel();
}

function renderList() {
  const query = normalize(element('placeSearch').value.trim());
  const entries = state.tab === 'zones' ? data.zones : data.amenities;
  const shown = entries.filter(item => normalize(item.name + ' ' + (item.description || '') + ' ' + item.id).includes(query));
  const list = element('placeList');
  list.replaceChildren();
  for (const item of shown) {
    const button = document.createElement('button');
    button.className = 'place-row';
    button.classList.toggle('active', state.tab === 'zones' && state.zone === item.id);
    const index = document.createElement('span');
    index.className = 'place-index';
    index.textContent = state.tab === 'zones' ? '◈' : item.id;
    const copy = document.createElement('span');
    copy.className = 'place-copy';
    const title = document.createElement('strong');
    title.textContent = item.name;
    const sub = document.createElement('small');
    sub.textContent = state.tab === 'zones' ? `${number(item.areaHa)} ha · ${number(item.homes)} căn` : item.description || 'Tiện ích theo tổng mặt bằng';
    const arrow = document.createElement('span');
    arrow.textContent = '↗';
    copy.append(title, sub);
    button.append(index, copy, arrow);
    button.onclick = () => state.tab === 'zones' ? chooseZone(item) : chooseAmenity(item);
    list.appendChild(button);
  }
  element('emptySearch').hidden = shown.length > 0;
}

function makePins() {
  for (const amenity of data.amenities.filter(item => item.point)) {
    const pin = document.createElement('button');
    pin.className = 'map-pin';
    pin.textContent = amenity.id;
    pin.title = amenity.name;
    pin.setAttribute('aria-label', amenity.name);
    pin.onclick = () => chooseAmenity(amenity);
    element('mapPins').appendChild(pin);
    pins.push({ element: pin, amenity });
  }
}

function updatePins() {
  const placed = [];
  for (const pin of pins) {
    projected.copy(position(pin.amenity.point, 1)).project(camera);
    if (state.mode === 'geo' && geographic) {
      const pixel = geographic.project(pin.amenity.point);
      projected.set(pixel.x / stage.clientWidth * 2 - 1, 1 - pixel.y / stage.clientHeight * 2, 0);
    }
    const x = (projected.x + 1) / 2 * stage.clientWidth;
    const y = (1 - projected.y) / 2 * stage.clientHeight;
    const visible = element('showPins').checked && Math.abs(projected.x) < .96 && Math.abs(projected.y) < .94 && Math.abs(projected.z) < 1 && placed.every(p => Math.hypot(x - p.x, y - p.y) > 32);
    pin.element.hidden = !visible;
    if (visible) {
      pin.element.style.left = x + 'px';
      pin.element.style.top = y + 'px';
      placed.push({ x, y });
    }
  }
}

function tileIsVisible(tile) {
  if (state.mode === 'geo') return geographic?.tileVisible(tile);
  const corners = [[tile.x, tile.y], [tile.x + tile.width, tile.y], [tile.x, tile.y + tile.height], [tile.x + tile.width, tile.y + tile.height]];
  const points = corners.map(point => position(point).project(camera));
  return Math.max(...points.map(p => p.x)) > -1.1 && Math.min(...points.map(p => p.x)) < 1.1 && Math.max(...points.map(p => p.y)) > -1.1 && Math.min(...points.map(p => p.y)) < 1.1;
}

function loadVisibleDetails() {
  if (state.mode === 'geo' ? !geographic?.ready || geographic.map.getZoom() < 16 : camera.zoom < 3) {
    element('detailStatus').textContent = '';
    return;
  }
  const visible = data.tiles.filter(tileIsVisible);
  visible.sort((a, b) => position([a.x + a.width / 2, a.y + a.height / 2]).distanceToSquared(controls.target) - position([b.x + b.width / 2, b.y + b.height / 2]).distanceToSquared(controls.target));
  visible.splice(9);
  const candidates = visible.filter(tile => !requestedTiles.has(tile.image) && !failedTiles.has(tile.image));
  for (const tile of candidates.slice(0, Math.max(0, 3 - pendingTiles))) {
    pendingTiles++;
    requestedTiles.add(tile.image);
    textureLoader.load(tile.image, texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(tile.width, tile.height).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: texture, polygonOffset: true, polygonOffsetFactor: -1 }));
      mesh.position.copy(position([tile.x + tile.width / 2, tile.y + tile.height / 2], 0));
      mesh.visible = state.mode === '2d';
      tileLayers.set(tile.image, mesh);
      setRoofTexture(tile.image, texture);
      scene.add(mesh);
      pendingTiles--;
      trimTileCache(visible.map(item => item.image));
      requestRender();
    }, undefined, () => {
      pendingTiles--;
      requestedTiles.delete(tile.image);
      failedTiles.add(tile.image);
      element('detailStatus').textContent = 'Một phần ảnh chi tiết chưa tải được';
      requestRender();
    });
  }
  if (!failedTiles.size) element('detailStatus').textContent = pendingTiles ? 'Đang tải ảnh chi tiết…' : 'Bản vẽ độ nét cao';
}

function trimTileCache(visible) {
  for (const [image, mesh] of tileLayers) {
    if (tileLayers.size <= 10) break;
    if (visible.includes(image)) continue;
    scene.remove(mesh);
    mesh.geometry.dispose();
    setRoofTexture(image, null);
    mesh.material.map.dispose();
    mesh.material.dispose();
    tileLayers.delete(image);
    requestedTiles.delete(image);
  }
}

function closeMobilePanel() {
  element('workspace').classList.remove('panel-open');
  element('mobilePanelToggle').setAttribute('aria-expanded', 'false');
}

function bindControls() {
  controls.addEventListener('change', requestRender);
  controls.addEventListener('start', () => failedTiles.clear());
  window.addEventListener('online', () => { failedTiles.clear(); requestRender(); });
  element('viewGeo').onclick = () => setMode('geo');
  element('showGeoLots').onchange = event => { buildings.visible = event.target.checked; if (outline) outline.visible = event.target.checked; requestRender(); };
  element('view3d').onclick = () => setMode('3d');
  element('view2d').onclick = () => setMode('2d');
  element('resetView').onclick = reset;
  element('zoomIn').onclick = () => { if (state.mode === 'geo') { geographic?.map.zoomIn(); return; } camera.zoom = Math.min(32, camera.zoom * 1.5); camera.updateProjectionMatrix(); requestRender(); };
  element('zoomOut').onclick = () => { if (state.mode === 'geo') { geographic?.map.zoomOut(); return; } camera.zoom = Math.max(.6, camera.zoom / 1.5); camera.updateProjectionMatrix(); requestRender(); };
  element('northView').onclick = () => state.mode === 'geo' ? geographic?.map.easeTo({ bearing: 0, pitch: 45 }) : setMode(state.mode);
  element('fullscreen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  element('showPins').onchange = requestRender;
  element('heightScale').oninput = event => {
    state.heightScale = Number(event.target.value) / 100;
    buildings.scale.y = state.heightScale;
    if (outline && state.mode !== '2d') outline.position.y = 19 * (state.heightScale - 1);
    element('heightValue').textContent = event.target.value + '%';
    requestRender();
  };
  element('readSource').onclick = () => {
    const selected = state.selection;
    if (!selected?.point) return;
    setMode('2d');
    focus(selected.point, selected.kind === 'footprint' ? 22 : 5);
    element('selectionCard').hidden = true;
  };
  element('closeSelection').onclick = () => { element('selectionCard').hidden = true; };
  element('mobilePanelToggle').onclick = () => {
    const open = element('workspace').classList.toggle('panel-open');
    element('mobilePanelToggle').setAttribute('aria-expanded', String(open));
  };
  element('placeSearch').oninput = renderList;
  for (const tab of ['zones', 'amenities']) {
    element(tab + 'Tab').onclick = () => {
      state.tab = tab;
      element('zonesTab').classList.toggle('active', tab === 'zones');
      element('amenitiesTab').classList.toggle('active', tab === 'amenities');
      element('zonesTab').setAttribute('aria-selected', String(tab === 'zones'));
      element('amenitiesTab').setAttribute('aria-selected', String(tab === 'amenities'));
      renderList();
    };
  }
  for (const [kind, info] of Object.entries(data.categories)) {
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    checkbox.onchange = () => { if (checkbox.checked) state.categories.add(kind); else state.categories.delete(kind); refreshVisibility(); };
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = info.color;
    label.append(checkbox, swatch, document.createTextNode(info.name));
    element('categoryFilters').appendChild(label);
  }
  renderer.domElement.addEventListener('pointerdown', event => { dragStart = { x: event.clientX, y: event.clientY }; });
  renderer.domElement.addEventListener('pointerup', event => {
    if (!dragStart || Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y) > 6) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    if (state.mode === '2d') {
      const hit = raycaster.intersectObject(ground, false)[0];
      if (!hit) return;
      const point = [hit.point.x + width / 2, hit.point.z + height / 2];
      const footprint = data.footprints.find(item => containsPoint(point, item.points));
      if (footprint) chooseFootprint(footprint);
      return;
    }
    const hit = raycaster.intersectObjects(batches.filter(mesh => mesh.visible), false)[0];
    if (hit) {
      const id = hit.object.geometry.attributes.footprint.getX(hit.face.a);
      chooseFootprint(data.footprints[id]);
    }
  });
}

function containsPoint([x, y], points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

async function start() {
  try {
    element('geometryCount').textContent = number(data.footprints.length);
    buildGeometry();
    bindControls();
    makePins();
    renderList();
    new ResizeObserver(resize).observe(stage);
    resize();
    const texture = await textureLoader.loadAsync(data.image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    overviewTexture = texture;
    setRoofTexture(null, null);
    // Details may have arrived before the overview. Keep their sharper roof textures.
    for (const [image, mesh] of tileLayers) setRoofTexture(image, mesh.material.map);
    groundMaterial.map = texture;
    groundMaterial.needsUpdate = true;
    state.ready = true;
    if (new URLSearchParams(location.search).get('view') !== 'plan') setMode('geo');
    element('loading').hidden = true;
    requestRender();
  } catch {
    element('loadingText').textContent = 'Chưa mở được mặt bằng. Kiểm tra kết nối rồi thử lại.';
    element('retryLoad').hidden = false;
    element('retryLoad').onclick = () => location.reload();
  }
}

window.OCEANPARK_VIEWER = {
  getState: () => ({ ...state, categories: [...state.categories], zoom: camera.zoom, loadedTiles: tileLayers.size, drawCalls: renderer.info.render.calls, texturedRoofs: roofs.filter(roof => roof.material.map).length, geographicReady: !!geographic?.ready, geographicCenter: geographic?.map.getCenter(), calibrationRmseMeters: geographic?.calibration.rmseMeters }),
  getCamera: () => camera,
  getGeographicMap: () => geographic?.map,
  focus,
  setMode,
  chooseFootprint: id => chooseFootprint(data.footprints[id]),
  project: point => {
    if (state.mode === 'geo' && geographic) { const pixel = geographic.project(point, 19 * state.heightScale); const rect = stage.getBoundingClientRect(); return { x: rect.left + pixel.x, y: rect.top + pixel.y }; }
    const projectedPoint = position(point, 19).project(camera);
    const rect = renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (projectedPoint.x + 1) / 2 * rect.width, y: rect.top + (1 - projectedPoint.y) / 2 * rect.height };
  }
};
start();

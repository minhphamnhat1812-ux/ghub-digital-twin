/**
 * Vinhomes Olympic - Spatial Masterplan Web App
 * Exact 100% Visual Replica of G-Hub Masterplan (mat_bang_kdt_the_thao_quoc_te.png)
 */

document.addEventListener('DOMContentLoaded', () => {
  let data = window.PROJECT_DATA || {};

  const overlays = { golf: '/san-golf.webp', sports: '/phoi-canh-the-thao.webp' };
  let config = data.showroomConfig || {};
  let geoConfig = config.geo || {};
  let zonesData = geoConfig.zones || [];
  let kindsData = (config.blocks && config.blocks.kinds) || [];
  let activeSources = data.activeMapGeoJSONSources || {};
  function bindOlympicData() {
    if (!window.PROJECT_DATA) throw new Error('Chưa tải được dữ liệu Olympic.');
    data = window.PROJECT_DATA;
    config = data.showroomConfig || {};
    geoConfig = config.geo || {};
    zonesData = geoConfig.zones || [];
    kindsData = config.blocks?.kinds || [];
    activeSources = data.activeMapGeoJSONSources || {};
  }

  // Exact camera matching original G-Hub masterplan viewport:
  // center: 105.837065, 20.87004 | zoom: 12.64 | pitch: 65 | bearing: 0
  const initialCamera = {
    center: [105.837065, 20.87004],
    zoom: 12.64,
    bearing: 0,
    pitch: 65
  };

  // Base map styles (Default: Positron)
  const BASE_STYLES = {
    positron: 'https://tiles.openfreemap.org/styles/positron',
    dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
    satellite: {
      version: 8,
      glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
      sources: {
        'esri-satellite': {
          type: 'raster',
          tiles: [
            'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
          ],
          tileSize: 256
        }
      },
      layers: [
        {
          id: 'esri-satellite-layer',
          type: 'raster',
          source: 'esri-satellite',
          minzoom: 0,
          maxzoom: 19
        }
      ]
    }
  };

  let currentStyleKey = 'positron';
  let is3D = true;
  let isOrbiting = false;
  let orbitAnimationId = null;
  let activeKindFilter = null;
  let projectMarkers = [];

  // Project Switcher State
  let currentProject = null;
  let hsgSelectedTower = 'L1';
  let hsgSelectedUnitType = 'all';
  let hsgSelectedFloor = null;
  let hsgMarkers = [];
  let hoveredFloorId = null;
  let selectedFloorId = null;

  // Lumiere Essence Peak State
  let lepSelectedTower = 'Y2'; // 'Y2' | 'Y3'
  let lepSelectedUnitType = 'all';
  let lepSelectedFloor = null;
  let lepMarkers = [];
  let hoveredLepFloorId = null;
  let selectedLepFloorId = null;

  // Masteri Grand Coast & Realism 3D Custom Layers State
  let mgcMarkers = [];
  let mgcFacadeLayer = null;
  let mgcWaveParkLayer = null;
  let hsgFacadeLayer = null;
  let lepFacadeLayer = null;
  let vgpHouseLayer = null;
  let vggHouseLayer = null;
  let alluviaHouseLayer = null;
  let kingparkHouseLayer = null;
  let hvbHouseLayer = null;
  let vhhlHouseLayer = null;

  // The Magnolia State
  let magnoliaMarkers = [];
  let maisonLayer = null;

  // The Parkland State
  let parklandMarkers = [];
  let parklandFacadeLayer = null;

  const HSG_CAMERA = {
    center: [105.81092, 20.9947],
    zoom: 16.65,
    pitch: 62,
    bearing: 144
  };

  const LEP_CAMERA = {
    center: [105.858608, 21.095554],
    zoom: 16.8,
    pitch: 68,
    bearing: 198
  };

  const MGC_CAMERA = {
    center: [105.9845, 20.9502],
    zoom: 16.5,
    pitch: 58,
    bearing: -25
  };

  
  // The CityOn & Alluvia State
  let cityonMarkers = [];
  let cityonFacadeLayer = null;
  let alluviaMarkers = [];

  const CITYON_CAMERA = {
    center: [105.979495, 20.960859],
    zoom: 17.2,
    pitch: 58,
    bearing: 32
  };

  
  let vggMarkers = [];
  
  let vgpMarkers = [];
  const VGP_CAMERA = {
    center: [106.9350, 10.3850],
    zoom: 13.7,
    pitch: 52,
    bearing: -12
  };

  const VGP_LAYER_IDS = [
    'vgp-ground-layer',
    'vgp-tiles-layer',
    'vgp-wards-line',
    'vgp-zone-fill',
    'vgp-zone-line',
    'vgp-blocks-3d',
    'vgp-lots-2d-fill',
    'vgp-lots-2d-line',
    'vgp-trees-shadow',
    'vgp-trees-crown',
    'vgp-lots-extrusion',
    'vgp-houses-3d',
    'vgp-road-lbl-layer',
    'vgp-lot-roof-labels'
  ];

  const VGG_CAMERA = {
    center: [105.8617, 21.0951],
    zoom: 15.0,
    pitch: 52,
    bearing: -12
  };

  const VGG_LAYER_IDS = [
    'vgg-ground-layer',
    'vgg-tiles-layer',
    'vgg-wards-line',
    'vgg-zone-fill',
    'vgg-zone-line',
    'vgg-lots-2d-fill',
    'vgg-lots-2d-line',
    'vgg-trees-shadow',
    'vgg-trees-crown',
    'vgg-lots-extrusion',
    'vgg-houses-3d',
    'vgg-road-lbl-layer',
    'vgg-lot-roof-labels'
  ];

  const ALLUVIA_CAMERA = {
    center: [105.9188, 20.9422],
    zoom: 16.0,
    pitch: 52,
    bearing: -12
  };

  const CITYON_LAYER_IDS = [
    'cityon-ground',
    'cityon-school-ground',
    'cityon-portal-floors',
    'gh-cityon-facade'
  ];

  const ALLUVIA_LAYER_IDS = [
    'alluvia-ground-layer',
    'alluvia-under-layer',
    'alluvia-tiles-layer',
    'alluvia-zone-fill',
    'alluvia-zone-line',
    'alluvia-landmarks-3d',
    'alluvia-lots-2d-fill',
    'alluvia-lots-2d-line',
    'alluvia-trees-shadow',
    'alluvia-trees-crown',
    'alluvia-lots-extrusion',
    'alluvia-houses-3d',
    'alluvia-lot-roof-labels'
  ];

  const MAGNOLIA_CAMERA = {
    center: [105.87022, 21.05935],
    zoom: 17.3,
    pitch: 55,
    bearing: 20
  };

  const MAGNOLIA_REGIONAL_CAMERA = {
    center: [105.65850, 21.19565],
    zoom: 11.39,
    pitch: 45,
    bearing: 180
  };

  const MAGNOLIA_LAYER_IDS = [
    'magnolia-ground-wide-0',
    'magnolia-ground-wide-1',
    'magnolia-blocks-layer',
    'magnolia-lake-layer',
    'magnolia-roads-layer',
    'magnolia-portal-floors',
    'magnolia-portal-units'
  ];

  // King Park State
  let kingparkMarkers = [];
  let projectInventory;
  const KINGPARK_CAMERA = {
    center: [106.0605, 21.2112],
    zoom: 15.8,
    pitch: 52,
    bearing: -15
  };
  const KINGPARK_LAYER_IDS = [
    'kingpark-ground-layer',
    'kingpark-zone-fill',
    'kingpark-zone-line',
    'kingpark-landmarks-3d',
    'kingpark-lots-2d-fill',
    'kingpark-lots-2d-line',
    'kingpark-lots-extrusion',
    'kingpark-houses-3d',
    'kingpark-lot-roof-labels'
  ];

  // Hải Vân Bay State
  let hvbMarkers = [];
  const HVB_CAMERA = {
    center: [108.117, 16.145],
    zoom: 14.8,
    pitch: 52,
    bearing: 25
  };
  const HVB_LAYER_IDS = [
    'hvb-ground-layer',
    'hvb-zone-fill',
    'hvb-zone-line',
    'hvb-landmarks-3d',
    'hvb-lots-2d-fill',
    'hvb-lots-2d-line',
    'hvb-lots-extrusion',
    'hvb-houses-3d',
    'hvb-lot-roof-labels'
  ];

  // Global Gate Hạ Long State
  let vhhlMarkers = [];
  const VHHL_CAMERA = {
    center: [106.94658, 20.95882],
    zoom: 14.5,
    pitch: 50,
    bearing: -10
  };
  const VHHL_LAYER_IDS = [
    'vhhl-ground-layer',
    'vhhl-zone-fill',
    'vhhl-zone-line',
    'vhhl-landmarks-3d',
    'vhhl-lots-2d-fill',
    'vhhl-lots-2d-line',
    'vhhl-lots-extrusion',
    'vhhl-houses-3d',
    'vhhl-lot-roof-labels'
  ];

  const PARKLAND_CAMERA = {
    center: [105.9806, 20.9391],
    zoom: 16.4,
    pitch: 58,
    bearing: 35
  };

  const VINHOMES_LAYER_IDS = [
    'gh-render-0',
    'gh-render-1',
    'vh-internal-roads-casing',
    'vh-internal-roads-inner',
    'gh-plan-lines-case',
    'gh-plan-lines-body',
    'gh-plan-lines-median',
    'gh-wards-line',
    'gh-wards-label',
    'gh-zone-glow',
    'gh-zone-line',
    'gh-zone-fill',
    'gh-zone-label',
    'gh-blk-flat',
    'gh-blk-line',
    'gh-3d-highrise-wall',
    'gh-3d-highrise-roof',
    'gh-3d-houses-wall',
    'gh-3d-houses-roof',
    'gh-olympic-models'
  ];

  const HSG_LAYER_IDS = [
    't3-ground-0',
    't3-ground-1',
    't3-ground-2',
    't3-ground-3',
    't3-sib',
    't3-soon',
    't3-qh',
    't3-floors',
    't3-fins',
    't3-am-3d',
    't3-am-glass',
    'gh-hsg-facade'
  ];

  const LEP_LAYER_IDS = [
    'lep-ground',
    'lep-roads',
    'lep-floors-y2',
    'lep-floors-y3',
    'lep-crown-y2',
    'lep-crown-y3',
    'gh-lep-facade',
    'lep-amenities-circle',
    'lep-amenities-label'
  ];

  const MGC_LAYER_IDS = [
    'mgc-portal-ground',
    'mgc-portal-context',
    'mgc-portal-traffic',
    'mgc-portal-floors',
    'gh-t3-wavepark',
    'gh-t3-facade'
  ];

  const PARKLAND_LAYER_IDS = [
    'parkland-ground-00',
    'parkland-ground-01',
    'parkland-ground-10',
    'parkland-ground-11',
    'parkland-portal-floors',
    'gh-pk-facade'
  ];

  // Start the homepage at the project selected in its HTML.
  const startupProject = document.getElementById('projectSelect')?.value || 'vinhomes';
  const startupCamera = startupProject === 'vhhl' ? VHHL_CAMERA : initialCamera;
  // Initialize MapLibre Map with Positron Style
  const map = new maplibregl.Map({
    container: 'map',
    style: BASE_STYLES.positron,
    center: startupCamera.center,
    zoom: startupCamera.zoom,
    bearing: startupCamera.bearing,
    pitch: startupCamera.pitch,
    antialias: true,
    attributionControl: false
  });

  const startupFallback = setTimeout(() => {
    if (styleReady || map.isStyleLoaded()) return;
    currentStyleKey = 'fallback';
    map.setStyle({ version: 8, glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf', sources: {}, layers: [{ id: 'fallback-background', type: 'background', paint: { 'background-color': '#e5edf1' } }] });
    showToast('Nền bản đồ chưa phản hồi. Đang hiển thị sa bàn dự án.');
  }, 8000);
  map.once('load', () => clearTimeout(startupFallback));
  window.MAP_INSTANCE = map;

  // Build GeoJSON features for 13,866 road segments
  function buildRoadsGeoJSON() {
    const roads = data.roadsData || {};
    if (!roads.l || !Array.isArray(roads.l)) {
      return { type: 'FeatureCollection', features: [] };
    }
    const features = [];
    const len = roads.l.length;
    for (let i = 0; i < len; i++) {
      const line = roads.l[i];
      const width = (roads.w && roads.w[i]) || 8;
      if (line && line.length >= 2) {
        features.push({
          type: 'Feature',
          properties: { width },
          geometry: {
            type: 'LineString',
            coordinates: line
          }
        });
      }
    }
    return { type: 'FeatureCollection', features };
  }

  // Setup exact visual layers
  function setupExactGHubLayers() {
    // 0. Enhance base map water & park colors for vibrant masterplan look
    if (map.getLayer('water')) {
      map.setPaintProperty('water', 'fill-color', '#4fa3e0');
    }
    if (map.getLayer('waterway')) {
      map.setPaintProperty('waterway', 'line-color', '#4fa3e0');
    }
    if (map.getLayer('park')) {
      map.setPaintProperty('park', 'fill-color', 'rgb(218, 233, 212)');
    }

    // 1. High-Res Architectural Render Overlays (Golf Course & Sports Arena)
    if (overlays.golf && !map.getSource('gh-render-0')) {
      map.addSource('gh-render-0', {
        type: 'image',
        url: overlays.golf,
        coordinates: [
          [105.828782, 20.843952],
          [105.852769, 20.843952],
          [105.852769, 20.825843],
          [105.828782, 20.825843]
        ]
      });
      map.addLayer({
        id: 'gh-render-0',
        type: 'raster',
        source: 'gh-render-0',
        paint: {
          'raster-fade-duration': 0,
          'raster-opacity': 1
        }
      });
    }

    if (overlays.sports && !map.getSource('gh-render-1')) {
      map.addSource('gh-render-1', {
        type: 'image',
        url: overlays.sports,
        coordinates: [
          [105.845217, 20.835981],
          [105.817418, 20.835867],
          [105.817337, 20.853352],
          [105.845136, 20.853466]
        ]
      });
      map.addLayer({
        id: 'gh-render-1',
        type: 'raster',
        source: 'gh-render-1',
        paint: {
          'raster-fade-duration': 0,
          'raster-opacity': 1
        }
      });
    }

    // 2. 13,866 Internal Masterplan Roads (Crisp Road Network Grid)
    const roadsGeo = buildRoadsGeoJSON();
    if (!map.getSource('vh-internal-roads')) {
      map.addSource('vh-internal-roads', {
        type: 'geojson',
        data: roadsGeo
      });
    }

    if (!map.getLayer('vh-internal-roads-casing')) {
      map.addLayer({
        id: 'vh-internal-roads-casing',
        type: 'line',
        source: 'vh-internal-roads',
        paint: {
          'line-color': '#b4b9c2',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            10, 1.2,
            12, 2.2,
            14, 4.2,
            16, 7.0
          ],
          'line-opacity': 0.85
        },
        layout: { 'line-join': 'round', 'line-cap': 'round' }
      });
    }

    if (!map.getLayer('vh-internal-roads-inner')) {
      map.addLayer({
        id: 'vh-internal-roads-inner',
        type: 'line',
        source: 'vh-internal-roads',
        paint: {
          'line-color': '#ffffff',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            10, 0.6,
            12, 1.4,
            14, 2.8,
            16, 5.0
          ],
          'line-opacity': 0.95
        },
        layout: { 'line-join': 'round', 'line-cap': 'round' }
      });
    }

    // 3. Arterial Planning Lines (Vành đai 4, Cầu Mễ Sở, Cao tốc)
    const planLinesData = activeSources['gh-plan-lines'] || { type: 'FeatureCollection', features: [] };
    if (!map.getSource('gh-plan-lines')) {
      map.addSource('gh-plan-lines', {
        type: 'geojson',
        data: planLinesData
      });
    }

    if (!map.getLayer('gh-plan-lines-case')) {
      map.addLayer({
        id: 'gh-plan-lines-case',
        type: 'line',
        source: 'gh-plan-lines',
        paint: {
          'line-color': '#6b7078',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            11, 2.8,
            13, 5.0,
            15, 8.5
          ],
          'line-opacity': 1
        },
        layout: { 'line-join': 'round', 'line-cap': 'round' }
      });
    }

    if (!map.getLayer('gh-plan-lines-body')) {
      map.addLayer({
        id: 'gh-plan-lines-body',
        type: 'line',
        source: 'gh-plan-lines',
        paint: {
          'line-color': '#ffffff',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            11, 1.8,
            13, 3.8,
            15, 6.8
          ],
          'line-opacity': 1
        },
        layout: { 'line-join': 'round', 'line-cap': 'round' }
      });
    }

    if (!map.getLayer('gh-plan-lines-median')) {
      map.addLayer({
        id: 'gh-plan-lines-median',
        type: 'line',
        source: 'gh-plan-lines',
        minzoom: 12,
        paint: {
          'line-color': '#8fa37a', // Green highway median strip
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            12, 0.8,
            14, 1.8,
            16, 3.2
          ]
        }
      });
    }

    // 4. Wards Boundaries (Orange dashed lines for project communes)
    const wardsGeoData = activeSources['gh-wards'] || data.wardsGeoJSON || { type: 'FeatureCollection', features: [] };
    if (!map.getSource('gh-wards')) {
      map.addSource('gh-wards', {
        type: 'geojson',
        data: wardsGeoData
      });
    }

    if (!map.getLayer('gh-wards-line')) {
      map.addLayer({
        id: 'gh-wards-line',
        type: 'line',
        source: 'gh-wards',
        paint: {
          'line-color': ['case', ['boolean', ['get', 'home'], false], '#ff5500', '#6e6e73'],
          'line-width': ['case', ['boolean', ['get', 'home'], false], 2.4, 1.2],
          'line-opacity': ['case', ['boolean', ['get', 'home'], false], 0.95, 0.55],
          'line-dasharray': [3, 2]
        },
        layout: { 'line-join': 'round' }
      });
    }

    // 5. Orange Italic Place Labels (Xã Thanh Oai, Xã Dân Hòa, Xã Thường Tín, Xã Thượng Phúc...)
    const wardsLblData = activeSources['gh-wards-lbl'] || { type: 'FeatureCollection', features: [] };
    if (!map.getSource('gh-wards-lbl')) {
      map.addSource('gh-wards-lbl', {
        type: 'geojson',
        data: wardsLblData
      });
    }

    if (!map.getLayer('gh-wards-label')) {
      map.addLayer({
        id: 'gh-wards-label',
        type: 'symbol',
        source: 'gh-wards-lbl',
        paint: {
          'text-color': ['case', ['boolean', ['get', 'home'], false], '#c2410c', '#48484a'],
          'text-halo-color': '#ffffff',
          'text-halo-width': 2.2
        },
        layout: {
          'text-field': ['get', 't'],
          'text-font': ['Noto Sans Italic'],
          'text-size': ['case', ['boolean', ['get', 'home'], false], 14.5, 12],
          'text-letter-spacing': 0.03,
          'text-allow-overlap': true,
          'text-ignore-placement': true
        }
      });
    }

    // 6. 4 Main Zones Boundaries & Neon Glow
    const zonesGeoData = activeSources['gh-zones'] || {
      type: 'FeatureCollection',
      features: zonesData.map(z => ({
        type: 'Feature',
        properties: { key: z.key, name: z.name, color: z.color, areaHa: z.areaHa, bbox: z.bbox },
        geometry: { type: 'MultiPolygon', coordinates: z.polygons }
      }))
    };

    if (!map.getSource('gh-zones')) {
      map.addSource('gh-zones', {
        type: 'geojson',
        data: zonesGeoData
      });
    }

    if (!map.getLayer('gh-zone-fill')) {
      map.addLayer({
        id: 'gh-zone-fill',
        type: 'fill',
        source: 'gh-zones',
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': 0.05
        }
      });
    }

    if (!map.getLayer('gh-zone-glow')) {
      map.addLayer({
        id: 'gh-zone-glow',
        type: 'line',
        source: 'gh-zones',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 8,
          'line-opacity': 0.22,
          'line-blur': 5
        },
        layout: { 'line-join': 'round' }
      });
    }

    if (!map.getLayer('gh-zone-line')) {
      map.addLayer({
        id: 'gh-zone-line',
        type: 'line',
        source: 'gh-zones',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 2.5
        },
        layout: { 'line-join': 'round', 'line-cap': 'round' }
      });
    }

    // 7. Setup 3D Buildings, Towers, and Subdivided Houses
    setup3DBuildings();

    // 8. Render Floating Project Pins (Badges)
    renderProjectPins();

    // 9. Setup Interactions
    setupInteractions();
  }

  // Setup 3D Buildings, Apartments, Townhouses & Villas
  function setup3DBuildings() {
    const blocks = window.OLYMPIC_BLOCKS || [];
    const generator = window.HouseGenerator;

    // 1. Configure Directional & Ambient Lighting for realistic 3D WebGL shading
    map.setLight({
      anchor: 'viewport',
      color: '#ffffff',
      intensity: 0.5,
      position: [1.2, 210, 35]
    });

    // 2. Add Flat Land-Use Ground Layer (Canals, Lakes, Parks, Gardens, Squares)
    const flatFeatures = [];
    blocks.forEach(([id, ki, zk, poly]) => {
      let color = '#dddbd4';
      if (ki === 1) color = '#3ba4f6'; // Bright vibrant water canals & lakes!
      else if (ki === 4 || ki === 10 || ki === 17) color = '#8fc46b'; // Fresh park greenery & lawns!
      else if (ki === 7) color = '#7bb45a'; // Landscaped garden greenery!
      else if (ki === 5) color = '#85b369';
      else if (ki === 8) color = '#e8e2d4'; // Villa parcel bases
      else if (ki === 12) color = '#eae5db'; // Townhouse parcel bases
      else if (ki === 9) color = '#c8cbc7'; // Walkways & paved plazas

      flatFeatures.push({
        type: 'Feature',
        properties: { id, ki, zk, color },
        geometry: { type: 'Polygon', coordinates: [poly] }
      });
    });

    if (!map.getSource('gh-blk-flat')) {
      map.addSource('gh-blk-flat', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: flatFeatures }
      });
      map.addLayer({
        id: 'gh-blk-flat',
        type: 'fill',
        source: 'gh-blk-flat',
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': 0.95
        }
      });
    }

    // 3. High-rise apartments & commercial towers across all zones (315 towers)
    const highriseFeatures = [];
    const highriseRoofFeatures = [];
    const highriseBlocks = blocks.filter(b => b[1] === 2 || b[1] === 3 || b[1] === 14 || b[1] === 15 || b[1] === 16);
    highriseBlocks.forEach(([id, ki, zk, poly]) => {
      let h = 85;
      let wallColor = '#f8f6f0';
      if (ki === 3) { h = 65; wallColor = '#f0ece3'; }
      else if (ki === 14 || ki === 15 || ki === 16) { h = 40; wallColor = '#eae6dd'; }

      highriseFeatures.push({
        type: 'Feature',
        properties: { id, h, wallColor },
        geometry: { type: 'Polygon', coordinates: [poly] }
      });

      highriseRoofFeatures.push({
        type: 'Feature',
        properties: { id, base: h, h: h + 1.5, roofColor: '#5a626d' },
        geometry: { type: 'Polygon', coordinates: [poly] }
      });
    });

    // 4. Subdivide residential blocks into 3D townhouses and villas
    const resBlocks = blocks.filter(b => b[1] === 12 || b[1] === 8);
    const targetLng = 105.82663;
    const targetLat = 20.83676;
    resBlocks.forEach(b => {
      const pt = b[3][0];
      b._dist = Math.hypot(pt[0] - targetLng, pt[1] - targetLat);
    });
    resBlocks.sort((a, b) => a._dist - b._dist);

    const houseWallFeatures = [];
    const houseRoofFeatures = [];
    const wallsPaletteLK = ['#f5efe6', '#eae2d4', '#e2d7c5', '#faf5ec'];
    const wallsPaletteBT = ['#efe3cf', '#e5dac5', '#ede1ce'];

    // Subdivide up to 2,000 dense residential blocks
    const processCount = Math.min(resBlocks.length, 2000);
    for (let i = 0; i < processCount; i++) {
      const [id, ki, zk, poly] = resBlocks[i];
      const isLK = ki === 12;
      const spec = isLK ? generator.specs.lk : generator.specs.bt;
      const houses = generator ? generator.dt(poly, spec) : [];
      const polys = (houses && houses.length > 0) ? houses : [poly];

      polys.forEach((hPoly, idx) => {
        const wallColor = isLK ? wallsPaletteLK[(id + idx) % wallsPaletteLK.length] : wallsPaletteBT[(id + idx) % wallsPaletteBT.length];
        const roofColor = isLK ? '#b24a32' : '#5e5c48'; // Terracotta red for LK, olive/moss slate for BT!

        houseWallFeatures.push({
          type: 'Feature',
          properties: { id: `${id}_${idx}`, h: isLK ? 16 : 12, wallColor },
          geometry: { type: 'Polygon', coordinates: [hPoly] }
        });
        houseRoofFeatures.push({
          type: 'Feature',
          properties: { id: `${id}_${idx}`, base: isLK ? 16 : 12, h: isLK ? 18.5 : 14.5, roofColor },
          geometry: { type: 'Polygon', coordinates: [hPoly] }
        });
      });
    }

    // 5. Add 3D Extrusion Sources & Layers
    if (!map.getSource('gh-3d-highrise')) {
      map.addSource('gh-3d-highrise', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: highriseFeatures }
      });
      map.addLayer({
        id: 'gh-3d-highrise-wall',
        type: 'fill-extrusion',
        source: 'gh-3d-highrise',
        paint: {
          'fill-extrusion-color': ['get', 'wallColor'],
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.98,
          'fill-extrusion-vertical-gradient': true
        }
      });
    }

    if (!map.getSource('gh-3d-highrise-roof-src')) {
      map.addSource('gh-3d-highrise-roof-src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: highriseRoofFeatures }
      });
      map.addLayer({
        id: 'gh-3d-highrise-roof',
        type: 'fill-extrusion',
        source: 'gh-3d-highrise-roof-src',
        paint: {
          'fill-extrusion-color': ['get', 'roofColor'],
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-opacity': 1
        }
      });
    }

    if (!map.getSource('gh-3d-houses-wall')) {
      map.addSource('gh-3d-houses-wall', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: houseWallFeatures }
      });
      map.addLayer({
        id: 'gh-3d-houses-wall',
        type: 'fill-extrusion',
        source: 'gh-3d-houses-wall',
        paint: {
          'fill-extrusion-color': ['get', 'wallColor'],
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.98,
          'fill-extrusion-vertical-gradient': true
        }
      });
    }

    if (!map.getSource('gh-3d-houses-roof')) {
      map.addSource('gh-3d-houses-roof', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: houseRoofFeatures }
      });
      map.addLayer({
        id: 'gh-3d-houses-roof',
        type: 'fill-extrusion',
        source: 'gh-3d-houses-roof',
        paint: {
          'fill-extrusion-color': ['get', 'roofColor'],
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-opacity': 1
        }
      });
    }

    if (window.OlympicLandmarks3D && typeof window.OlympicLandmarks3D.createOlympic3DLayer === 'function' && !map.getLayer('gh-olympic-models')) {
      const models = (geoConfig.landmarks || []).filter(l => l && l.type && l.type !== 'foot');
      const trees = geoConfig.trees || [];
      const fountains = geoConfig.fountains || [];
      if (models.length || trees.length || fountains.length) {
        const olympicLayer = window.OlympicLandmarks3D.createOlympic3DLayer(map, {
          id: 'gh-olympic-models',
          landmarks: models,
          trees,
          fountains
        });
        map.addLayer(olympicLayer);
      }
    }
  }

  // Setup Hanoi Seasons Garden 3D Masterplan Layers
  function setupHanoiSeasonsGardenLayers() {
    const hsgData = window.HSG_DATA;
    if (!hsgData) {
      console.warn('HSG_DATA chưa được nạp!');
      return;
    }

    const isVisible = currentProject === 'hsg' ? 'visible' : 'none';

    // 1. High-Res Ground Overlays (TMB ground, The Bloom garden, QH 231, Nguyễn Trãi front)
    if (hsgData.images) {
      for (const key in hsgData.images) {
        const img = hsgData.images[key];
        if (img && img.dataUrl && !map.getSource(key)) {
          map.addSource(key, {
            type: 'image',
            url: img.dataUrl,
            coordinates: img.coordinates
          });
          map.addLayer({
            id: key,
            type: 'raster',
            source: key,
            paint: {
              'raster-fade-duration': 0,
              'raster-opacity': key === 't3-ground-2' ? 0.35 : 1
            },
            layout: { visibility: isVisible }
          });
        }
      }
    }

    // 2. Extrusion Blocks (Tower L2, 8 Upcoming Towers, Schools, QH 231)
    if (hsgData.geojsons && hsgData.geojsons.blocks && !map.getSource('t3-blocks')) {
      map.addSource('t3-blocks', {
        type: 'geojson',
        data: hsgData.geojsons.blocks
      });

      // Tower L2 (145.8m architectural tower)
      map.addLayer({
        id: 't3-sib',
        type: 'fill-extrusion',
        source: 't3-blocks',
        filter: ['==', ['get', 'kind'], 'tower'],
        paint: {
          'fill-extrusion-base': 0,
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-color': '#efe7da',
          'fill-extrusion-opacity': 0.95,
          'fill-extrusion-vertical-gradient': true
        },
        layout: { visibility: isVisible }
      });

      // 8 Upcoming towers (133.5m) and schools (16m)
      map.addLayer({
        id: 't3-soon',
        type: 'fill-extrusion',
        source: 't3-blocks',
        filter: ['match', ['get', 'kind'], ['soon', 'school'], true, false],
        paint: {
          'fill-extrusion-base': 0,
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-color': ['match', ['get', 'kind'], 'school', '#b4cfa2', '#aab4c2'],
          'fill-extrusion-opacity': 0.45,
          'fill-extrusion-vertical-gradient': true
        },
        layout: { visibility: isVisible }
      });

      // QH 231 Buildings
      map.addLayer({
        id: 't3-qh',
        type: 'fill-extrusion',
        source: 't3-blocks',
        filter: ['==', ['get', 'kind'], 'qh'],
        paint: {
          'fill-extrusion-base': 0,
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-color': '#93b2de',
          'fill-extrusion-opacity': 0.35,
          'fill-extrusion-vertical-gradient': true
        },
        layout: { visibility: isVisible }
      });
    }

    // 3. Tower L1: 46 Floor Slabs (Interactive floor-by-floor extrusion)
    if (hsgData.geojsons && hsgData.geojsons.floors && !map.getSource('t3-floors')) {
      // Add numeric id to each feature for feature-state hovering
      const floorsGeo = JSON.parse(JSON.stringify(hsgData.geojsons.floors));
      if (floorsGeo.features) {
        floorsGeo.features.forEach((f, idx) => { f.id = idx; });
      }

      map.addSource('t3-floors', {
        type: 'geojson',
        data: floorsGeo
      });

      map.addLayer({
        id: 't3-floors',
        type: 'fill-extrusion',
        source: 't3-floors',
        paint: {
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-color': [
            'case',
            ['boolean', ['feature-state', 'hover'], false], '#f59e0b',
            ['boolean', ['feature-state', 'selected'], false], '#ea580c',
            ['==', ['get', 'full'], 1], '#d6d0c6',
            ['get', 'gc']
          ],
          'fill-extrusion-opacity': 0.96,
          'fill-extrusion-vertical-gradient': true
        },
        layout: { visibility: isVisible }
      });
    }

    // 4. Vertical Architectural Fins (5,626 green vertical fins)
    if (hsgData.geojsons && hsgData.geojsons.fins && !map.getSource('t3-fins')) {
      map.addSource('t3-fins', {
        type: 'geojson',
        data: hsgData.geojsons.fins
      });

      map.addLayer({
        id: 't3-fins',
        type: 'fill-extrusion',
        source: 't3-fins',
        paint: {
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-opacity': 1
        },
        layout: { visibility: isVisible }
      });
    }

    // 5. 3D Amenities & Landscape (Swimming Pools, Cabanas, Pavilions)
    if (hsgData.geojsons && hsgData.geojsons.am3d && !map.getSource('t3-am-3d')) {
      map.addSource('t3-am-3d', {
        type: 'geojson',
        data: hsgData.geojsons.am3d
      });

      map.addLayer({
        id: 't3-am-3d',
        type: 'fill-extrusion',
        source: 't3-am-3d',
        paint: {
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-color': [
            'case',
            ['boolean', ['feature-state', 'pick'], false], '#ea580c',
            ['get', 'color']
          ],
          'fill-extrusion-opacity': 0.97,
          'fill-extrusion-vertical-gradient': true
        },
        layout: { visibility: isVisible }
      });
    }

    // 6. Glass Canopies & Skylights
    if (hsgData.geojsons && hsgData.geojsons.amGlass && !map.getSource('t3-am-glass')) {
      map.addSource('t3-am-glass', {
        type: 'geojson',
        data: hsgData.geojsons.amGlass
      });

      map.addLayer({
        id: 't3-am-glass',
        type: 'fill-extrusion',
        source: 't3-am-glass',
        paint: {
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-opacity': 0.35
        },
        layout: { visibility: isVisible }
      });
    }

    if (window.Ghub3DRealism && window.THREE && hsgData.config?.tower3d && !map.getLayer('gh-hsg-facade')) {
      hsgFacadeLayer = window.Ghub3DRealism.createTowerRealismLayer({
        id: 'gh-hsg-facade',
        t3d: hsgData.config.tower3d,
        onFacadeReady: () => {
          try {
            if (map.getLayer('t3-floors')) map.setPaintProperty('t3-floors', 'fill-extrusion-opacity', 0.04);
            ['t3-sib', 't3-soon', 't3-qh', 't3-fins'].forEach(lid => {
              if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', 'none');
            });
          } catch (_) {}
        }
      });
      if (hsgFacadeLayer) {
        map.addLayer(hsgFacadeLayer);
        map.setLayoutProperty('gh-hsg-facade', 'visibility', isVisible);
        hsgFacadeLayer.setVisible(is3D && currentProject === 'hsg');
      }
    }

    // Floor Hover & Click Events on Tower L1
    map.on('mousemove', 't3-floors', (e) => {
      if (currentProject !== 'hsg') return;
      map.getCanvas().style.cursor = 'pointer';
      if (e.features && e.features.length) {
        if (hoveredFloorId !== null) {
          map.setFeatureState({ source: 't3-floors', id: hoveredFloorId }, { hover: false });
        }
        hoveredFloorId = e.features[0].id;
        map.setFeatureState({ source: 't3-floors', id: hoveredFloorId }, { hover: true });
      }
    });

    map.on('mouseleave', 't3-floors', () => {
      if (currentProject !== 'hsg') return;
      map.getCanvas().style.cursor = '';
      if (hoveredFloorId !== null) {
        map.setFeatureState({ source: 't3-floors', id: hoveredFloorId }, { hover: false });
        hoveredFloorId = null;
      }
    });

    map.on('click', 't3-floors', (e) => {
      if (currentProject !== 'hsg') return;
      if (e.features && e.features.length) {
        const fProps = e.features[0].properties;
        selectHsgFloor(fProps.f, e.features[0].id);
      }
    });

    map.on('click', 't3-sib', () => {
      if (currentProject !== 'hsg') return;
      selectHsgTower('L2');
    });
  }

  // Setup LUMIÈRE Essence Peak 3D Masterplan Layers
  function setupLumiereLayers() {
    const lepData = window.LEP_DATA;
    if (!lepData) {
      console.warn('LEP_DATA chưa được nạp!');
      return;
    }

    const isVisible = currentProject === 'lep' ? 'visible' : 'none';

    // 1. High-Res Ground Overlay (ground.webp)
    if (lepData.images && lepData.images.ground && !map.getSource('lep-ground')) {
      const g = lepData.images.ground;
      map.addSource('lep-ground', {
        type: 'image',
        url: g.dataUrl,
        coordinates: g.coordinates
      });
      map.addLayer({
        id: 'lep-ground',
        type: 'raster',
        source: 'lep-ground',
        paint: {
          'raster-fade-duration': 0,
          'raster-opacity': 1
        },
        layout: { visibility: isVisible }
      });
    }

    // 2. Traffic Lines around Global Gate
    if (lepData.geojsons && lepData.geojsons.roads && !map.getSource('lep-roads')) {
      map.addSource('lep-roads', {
        type: 'geojson',
        data: lepData.geojsons.roads
      });
      map.addLayer({
        id: 'lep-roads',
        type: 'line',
        source: 'lep-roads',
        paint: {
          'line-color': '#f8fafc',
          'line-width': 2.5,
          'line-dasharray': [3, 2],
          'line-opacity': 0.8
        },
        layout: { visibility: isVisible }
      });
    }

    // 3. Tower Peak I (Y2) Floors 3D Extrusion
    if (lepData.geojsons && lepData.geojsons.floorsY2 && !map.getSource('lep-floors-y2')) {
      map.addSource('lep-floors-y2', {
        type: 'geojson',
        data: lepData.geojsons.floorsY2
      });
      map.addLayer({
        id: 'lep-floors-y2',
        type: 'fill-extrusion',
        source: 'lep-floors-y2',
        paint: {
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-color': [
            'case',
            ['boolean', ['feature-state', 'hover'], false], '#f59e0b',
            ['boolean', ['feature-state', 'selected'], false], '#ea580c',
            ['==', ['get', 'f'], 13], '#06b6d4', // Tiện ích tầng 13 (Hồ bơi vô cực & Gym)
            '#f7f4ee'
          ],
          'fill-extrusion-opacity': 0.96,
          'fill-extrusion-vertical-gradient': true
        },
        layout: { visibility: isVisible }
      });
    }

    // 4. Tower Peak II (Y3) Floors 3D Extrusion
    if (lepData.geojsons && lepData.geojsons.floorsY3 && !map.getSource('lep-floors-y3')) {
      map.addSource('lep-floors-y3', {
        type: 'geojson',
        data: lepData.geojsons.floorsY3
      });
      map.addLayer({
        id: 'lep-floors-y3',
        type: 'fill-extrusion',
        source: 'lep-floors-y3',
        paint: {
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-color': [
            'case',
            ['boolean', ['feature-state', 'hover'], false], '#f59e0b',
            ['boolean', ['feature-state', 'selected'], false], '#ea580c',
            ['==', ['get', 'f'], 13], '#06b6d4', // Tiện ích tầng 13
            '#f7f4ee'
          ],
          'fill-extrusion-opacity': 0.96,
          'fill-extrusion-vertical-gradient': true
        },
        layout: { visibility: isVisible }
      });
    }

    // 5. Crown Champagne Gold for Peak I (Y2)
    if (lepData.geojsons && lepData.geojsons.crownY2 && !map.getSource('lep-crown-y2')) {
      map.addSource('lep-crown-y2', {
        type: 'geojson',
        data: lepData.geojsons.crownY2
      });
      map.addLayer({
        id: 'lep-crown-y2',
        type: 'fill-extrusion',
        source: 'lep-crown-y2',
        paint: {
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-color': '#c49a52',
          'fill-extrusion-opacity': 0.95
        },
        layout: { visibility: isVisible }
      });
    }

    // 6. Crown Champagne Gold for Peak II (Y3)
    if (lepData.geojsons && lepData.geojsons.crownY3 && !map.getSource('lep-crown-y3')) {
      map.addSource('lep-crown-y3', {
        type: 'geojson',
        data: lepData.geojsons.crownY3
      });
      map.addLayer({
        id: 'lep-crown-y3',
        type: 'fill-extrusion',
        source: 'lep-crown-y3',
        paint: {
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-color': '#c49a52',
          'fill-extrusion-opacity': 0.95
        },
        layout: { visibility: isVisible }
      });
    }

    if (window.Ghub3DRealism && window.THREE && lepData.config?.tower3d && !map.getLayer('gh-lep-facade')) {
      lepFacadeLayer = window.Ghub3DRealism.createTowerRealismLayer({
        id: 'gh-lep-facade',
        t3d: lepData.config.tower3d,
        onFacadeReady: () => {
          try {
            ['lep-floors-y2', 'lep-floors-y3'].forEach(lid => {
              if (map.getLayer(lid)) map.setPaintProperty(lid, 'fill-extrusion-opacity', 0.04);
            });
            ['lep-crown-y2', 'lep-crown-y3'].forEach(lid => {
              if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', 'none');
            });
          } catch (_) {}
        }
      });
      if (lepFacadeLayer) {
        map.addLayer(lepFacadeLayer);
        map.setLayoutProperty('gh-lep-facade', 'visibility', isVisible);
        lepFacadeLayer.setVisible(is3D && currentProject === 'lep');
      }
    }

    // 7. Amenities Points
    if (lepData.geojsons && lepData.geojsons.amenities && !map.getSource('lep-amenities')) {
      map.addSource('lep-amenities', {
        type: 'geojson',
        data: lepData.geojsons.amenities
      });
      map.addLayer({
        id: 'lep-amenities-circle',
        type: 'circle',
        source: 'lep-amenities',
        paint: {
          'circle-radius': 5,
          'circle-color': '#c49a52',
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff'
        },
        layout: { visibility: isVisible }
      });
      map.addLayer({
        id: 'lep-amenities-label',
        type: 'symbol',
        source: 'lep-amenities',
        paint: {
          'text-color': '#78350f',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.8
        },
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 11,
          'text-offset': [0, 1.2],
          'text-anchor': 'top',
          'text-allow-overlap': false,
          visibility: isVisible
        }
      });
    }

    // Floor Hover & Click Events on Tower Peak I (Y2)
    map.on('mousemove', 'lep-floors-y2', (e) => {
      if (currentProject !== 'lep') return;
      map.getCanvas().style.cursor = 'pointer';
      if (e.features && e.features.length) {
        if (hoveredLepFloorId !== null) {
          map.setFeatureState({ source: 'lep-floors-y2', id: hoveredLepFloorId }, { hover: false });
        }
        hoveredLepFloorId = e.features[0].id;
        map.setFeatureState({ source: 'lep-floors-y2', id: hoveredLepFloorId }, { hover: true });
      }
    });

    map.on('mouseleave', 'lep-floors-y2', () => {
      if (currentProject !== 'lep') return;
      map.getCanvas().style.cursor = '';
      if (hoveredLepFloorId !== null) {
        map.setFeatureState({ source: 'lep-floors-y2', id: hoveredLepFloorId }, { hover: false });
        hoveredLepFloorId = null;
      }
    });

    map.on('click', 'lep-floors-y2', (e) => {
      if (currentProject !== 'lep') return;
      if (e.features && e.features.length) {
        const fProps = e.features[0].properties;
        selectLepFloor(fProps.f, 'Y2', e.features[0].id);
      }
    });

    // Floor Hover & Click Events on Tower Peak II (Y3)
    map.on('mousemove', 'lep-floors-y3', (e) => {
      if (currentProject !== 'lep') return;
      map.getCanvas().style.cursor = 'pointer';
      if (e.features && e.features.length) {
        if (hoveredLepFloorId !== null) {
          map.setFeatureState({ source: 'lep-floors-y3', id: hoveredLepFloorId }, { hover: false });
        }
        hoveredLepFloorId = e.features[0].id;
        map.setFeatureState({ source: 'lep-floors-y3', id: hoveredLepFloorId }, { hover: true });
      }
    });

    map.on('mouseleave', 'lep-floors-y3', () => {
      if (currentProject !== 'lep') return;
      map.getCanvas().style.cursor = '';
      if (hoveredLepFloorId !== null) {
        map.setFeatureState({ source: 'lep-floors-y3', id: hoveredLepFloorId }, { hover: false });
        hoveredLepFloorId = null;
      }
    });

    map.on('click', 'lep-floors-y3', (e) => {
      if (currentProject !== 'lep') return;
      if (e.features && e.features.length) {
        const fProps = e.features[0].properties;
        selectLepFloor(fProps.f, 'Y3', e.features[0].id);
      }
    });

    map.on('click', 'lep-amenities-circle', (e) => {
      if (currentProject !== 'lep') return;
      if (e.features && e.features.length) {
        const p = e.features[0].properties;
        showInspector({
          type: 'Tiện ích độc bản',
          title: p.name || 'Tiện ích',
          area: 'LUMIÈRE Essence Peak',
          desc: `Điểm tiện ích chuẩn resort cao cấp dành riêng cho cư dân hai tháp Peak I và Peak II.`,
          bbox: null
        });
      }
    });
  }

  // Render Hanoi Seasons Garden 3D Floating Markers
  function renderHsgMarkers() {
    hsgMarkers.forEach(m => m.remove());
    hsgMarkers = [];

    const markersData = [
      {
        title: 'Tòa L1 · 46 Tầng (147 căn)',
        lngLat: [105.80975, 20.99535],
        type: 'roof',
        action: () => selectHsgTower('L1')
      },
      {
        title: 'Tòa L2 · 43 Tầng (370 căn)',
        lngLat: [105.8107, 20.99588],
        type: 'roof',
        action: () => selectHsgTower('L2')
      },
      {
        title: '🌸 Công viên The Bloom & Bể Bơi',
        lngLat: [105.8102, 20.9952],
        type: 'poi',
        action: () => {
          map.easeTo({ center: [105.8102, 20.9952], zoom: 18.2, pitch: 58, bearing: 140, duration: 1400 });
          showInspector({
            type: 'Tiện ích trung tâm',
            title: 'Công viên The Bloom',
            area: '1.2 ha vườn cảnh quan',
            desc: 'Quần thể công viên cảnh quan The Bloom với bể bơi ngoài trời chuẩn resort, cầu dạo bộ trên cao, giàn hoa pavilion và vườn nhiệt đới 4 mùa.',
            bbox: null
          });
        }
      },
      {
        title: '🚇 Ga Metro Thượng Đình · Nguyễn Trãi',
        lngLat: [105.8118, 20.9968],
        type: 'poi',
        action: () => {
          map.easeTo({ center: [105.8118, 20.9968], zoom: 17.5, pitch: 60, bearing: 60, duration: 1400 });
          showInspector({
            type: 'Giao thông kết nối',
            title: 'Ga Metro Thượng Đình',
            area: 'Tuyến đường sắt đô thị 2A Cát Linh - Hà Đông',
            desc: 'Vị trí đắc địa ngay mặt tiền 233-235 Nguyễn Trãi, kết nối trực tiếp với tuyến đường sắt đô thị trên cao và trục huyết mạch vành đai 2.5 - vành đai 3.',
            bbox: null
          });
        }
      }
    ];

    markersData.forEach(item => {
      const el = document.createElement('div');
      el.className = item.type === 'roof' ? 'hsg-roof-marker' : 'hsg-poi-marker';
      el.innerHTML = item.type === 'roof'
        ? `<span class="roof-badge-dot"></span><span>${item.title}</span>`
        : `<span>${item.title}</span>`;
      el.style.display = currentProject === 'hsg' ? 'flex' : 'none';
      el.onclick = item.action;

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat(item.lngLat)
        .addTo(map);

      hsgMarkers.push(marker);
    });
  }

  // Select Tower (L1 or L2)
  function selectHsgTower(towerKey) {
    hsgSelectedTower = towerKey;

    // Update tab UI
    document.querySelectorAll('.hsg-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-hsg-tower') === towerKey);
    });

    renderHsgFloorGrid();

    if (towerKey === 'L1') {
      map.easeTo({ center: [105.80975, 20.99535], zoom: 17.8, bearing: 130, pitch: 68, duration: 1400 });
      showInspector({
        type: 'Khối tháp căn hộ',
        title: 'Tòa L1 · Hanoi Seasons Garden',
        area: '46 Tầng · 147 Căn hộ khả dụng',
        desc: 'Khối tháp hình chữ L ôm trọn góc Tây Bắc, mái vòng cung dát vàng hướng ra trục đại lộ Nguyễn Trãi và tuyến Metro Thượng Đình. Tích hợp sảnh lounge cao cấp, 4 tầng khối đế tiện ích thương mại.',
        bbox: null
      });
    } else {
      map.easeTo({ center: [105.8107, 20.99588], zoom: 17.8, bearing: 165, pitch: 65, duration: 1400 });
      showInspector({
        type: 'Khối tháp căn hộ',
        title: 'Tòa L2 · Hanoi Seasons Garden',
        area: '43 Tầng · 370 Căn hộ khả dụng',
        desc: 'Khối tháp hình chữ L ôm trọn góc Đông Nam, tầm nhìn trực diện xuống quần thể công viên cảnh quan The Bloom và hồ bơi ngoài trời resort.',
        bbox: null
      });
    }
  }

  // Render Hanoi Seasons Garden Floor Grid in Side Panel
  function renderHsgFloorGrid() {
    const container = document.getElementById('hsgFloorGrid');
    if (!container) return;
    container.innerHTML = '';

    const stock = window.HSG_STOCK;
    const bCode = hsgSelectedTower === 'L1' ? 'HH-A' : 'HH-B';
    let towerUnits = [];
    if (stock && stock.projects && stock.projects[0]) {
      const tower = stock.projects[0].towers.find(t => t.name === bCode || t.key === bCode);
      if (tower && tower.units) {
        towerUnits = tower.units;
      }
    }

    // Filter by unit type
    if (hsgSelectedUnitType !== 'all') {
      towerUnits = towerUnits.filter(u => {
        const type = (u.unitType || '').toLowerCase();
        if (hsgSelectedUnitType === '1br') return type === '1br' || type.includes('studio');
        if (hsgSelectedUnitType === '1br+') return type.includes('1br+');
        if (hsgSelectedUnitType === '2br') return type === '2br';
        if (hsgSelectedUnitType === '2br+') return type.includes('2br+');
        if (hsgSelectedUnitType === '3br+') return type.includes('3br') || type.includes('4br');
        return true;
      });
    }

    const floorCounts = {};
    towerUnits.forEach(u => {
      const fl = parseInt(u.floorCode, 10);
      if (!isNaN(fl)) {
        floorCounts[fl] = (floorCounts[fl] || 0) + 1;
      }
    });

    const maxFloor = hsgSelectedTower === 'L1' ? 46 : 43;
    const minFloor = 4;

    for (let f = maxFloor; f >= minFloor; f--) {
      const count = floorCounts[f] || 0;
      const chip = document.createElement('div');
      chip.className = 'hsg-floor-chip' + (hsgSelectedFloor === f ? ' active' : '');
      chip.innerHTML = `
        <span class="fl-num">Tầng ${f}</span>
        <span class="fl-cnt">${count} căn</span>
      `;
      chip.onclick = () => selectHsgFloor(f);
      container.appendChild(chip);
    }
  }

  // Select Floor (Highlights floor on 3D Tower L1 and displays apartment units in Inspector)
  function selectHsgFloor(floorNum, featureId) {
    hsgSelectedFloor = floorNum;

    // Update chip styles
    document.querySelectorAll('.hsg-floor-chip').forEach(c => {
      const isThis = c.querySelector('.fl-num').textContent === `Tầng ${floorNum}`;
      c.classList.toggle('active', isThis);
    });

    // Highlight 3D slab on Tower L1
    if (map.getSource('t3-floors')) {
      if (selectedFloorId !== null) {
        map.setFeatureState({ source: 't3-floors', id: selectedFloorId }, { selected: false });
      }
      if (featureId !== undefined) {
        selectedFloorId = featureId;
        map.setFeatureState({ source: 't3-floors', id: selectedFloorId }, { selected: true });
      } else {
        const floorsData = window.HSG_DATA && window.HSG_DATA.geojsons && window.HSG_DATA.geojsons.floors;
        if (floorsData && floorsData.features) {
          const idx = floorsData.features.findIndex(feat => feat.properties.f === floorNum);
          if (idx !== -1) {
            selectedFloorId = idx;
            map.setFeatureState({ source: 't3-floors', id: selectedFloorId }, { selected: true });
          }
        }
      }
    }

    const floorAltitude = (floorNum * 3.15).toFixed(1);

    // Retrieve units for this floor
    const stock = window.HSG_STOCK;
    const bCode = hsgSelectedTower === 'L1' ? 'HH-A' : 'HH-B';
    let units = [];
    if (stock && stock.projects && stock.projects[0]) {
      const tower = stock.projects[0].towers.find(t => t.name === bCode);
      if (tower && tower.units) {
        units = tower.units.filter(u => parseInt(u.floorCode, 10) === floorNum);
      }
    }

    let unitsHtml = '';
    if (units.length > 0) {
      unitsHtml = units.map(u => {
        const listed = u.listedPrice ? (u.listedPrice / 1000000000).toFixed(2) + ' tỷ' : 'Liên hệ';
        const tts = (u.prices && u.prices.giaTTS) ? (u.prices.giaTTS / 1000000000).toFixed(2) + ' tỷ' : listed;
        return `
          <div class="hsg-unit-row">
            <div>
              <div class="u-code">${u.code} · ${u.unitType}</div>
              <div class="u-meta">Thông thủy: ${u.areaUseable || '--'} m² | Tim tường: ${u.areaCarpet || '--'} m²</div>
            </div>
            <div style="text-align: right;">
              <div class="u-price">${tts}</div>
              <div style="font-size: 10px; color: var(--text-muted); text-decoration: line-through;">${listed}</div>
            </div>
          </div>
        `;
      }).join('');
    } else {
      unitsHtml = '<p style="color: var(--text-muted); font-size: 12px; margin-top: 8px;">Không có căn trống đang phân phối trên tầng này.</p>';
    }

    showInspector({
      type: `${hsgSelectedTower === 'L1' ? 'Tòa L1' : 'Tòa L2'} · Cao độ ~${floorAltitude}m`,
      title: `Mặt Bằng Tầng ${floorNum}`,
      area: `${units.length} căn hộ khả dụng`,
      desc: `Mặt bằng bóc lớp 3D tầng ${floorNum} dự án Hanoi Seasons Garden (233 Nguyễn Trãi):<br><div style="margin-top: 8px; max-height: 220px; overflow-y: auto;">${unitsHtml}</div>`,
      bbox: null
    });

    const center = hsgSelectedTower === 'L1' ? [105.80975, 20.99535] : [105.8107, 20.99588];
    map.easeTo({ center, zoom: 17.8, pitch: 68, duration: 1200 });
  }

  // Switch Active Project (Vinhomes Olympic <-> Hanoi Seasons Garden <-> LUMIÈRE Essence Peak <-> Masteri Grand Coast)
  const projectFiles = {
    vinhomes: 'data.js',
    hsg: 'hsg_data.js', lep: 'lep_data.js', mgc: 'mgc_data.js',
    parkland: 'parkland_data.js', cityon: 'cityon_data.js',
    alluvia: 'alluvia_data.js', vgg: 'vgg_data.js', vgp: 'vgp_data.js', magnolia: 'magnolia_data.js', maison: 'maison_model.js', kingpark: 'kingpark_data.js', hvb: 'hvb_data.js', vhhl: 'vhhl_data.js'
  };
  const loadedProjects = new Set();
  const projectEngines = { mgc: 'mgc_3d_engine.js', parkland: 'parkland_3d_engine.js', cityon: 'cityon_3d_engine.js' };
  const threeUrl = 'https://unpkg.com/three@0.160.0/build/three.min.js';
  const pendingScripts = new Map();
  function loadPortalScript(src) {
    src = window.GHUB_ASSET?.(src) || src;
    if (!pendingScripts.has(src)) {
      const script = document.createElement('script');
      script.src = src;
      const ready = new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = () => {
          script.remove();
          pendingScripts.delete(src);
          reject(new Error('Không tải được dữ liệu dự án. Vui lòng thử lại.'));
        };
      });
      pendingScripts.set(src, ready);
      document.head.appendChild(script);
    }
    return pendingScripts.get(src);
  }
  let projectRequest = 0;
  let styleReady = false;
  let selectedUnitMarker = null;
  const extrusionHeights = new Map();
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const projectSetup = {
    vinhomes: [setupExactGHubLayers, renderProjectPins, populateLegend],
    hsg: [setupHanoiSeasonsGardenLayers, renderHsgMarkers],
    lep: [setupLumiereLayers, renderLepMarkers],
    mgc: [setupMasteriGrandCoastLayers, renderMgcMarkers],
    parkland: [setupParklandLayers, renderParklandMarkers],
    cityon: [setupCityOnLayers, renderCityOnMarkers],
    alluvia: [setupAlluviaLayers, renderAlluviaMarkers],
    vgg: [setupVggLayers, renderVggMarkers],
    vgp: [setupVgpLayers, renderVgpMarkers],
    magnolia: [setupMagnoliaLayers, renderMagnoliaMarkers],
    maison: [setupMaisonLayers],
    kingpark: [setupKingParkLayers, renderKingParkMarkers],
    hvb: [setupHvbLayers, renderHvbMarkers],
    vhhl: [setupVhhlLayers, renderVhhlMarkers]
  };
  const projectLayers = {
    vinhomes: VINHOMES_LAYER_IDS, hsg: HSG_LAYER_IDS, lep: LEP_LAYER_IDS,
    mgc: MGC_LAYER_IDS, parkland: PARKLAND_LAYER_IDS, cityon: CITYON_LAYER_IDS,
    alluvia: ALLUVIA_LAYER_IDS, vgg: VGG_LAYER_IDS, vgp: VGP_LAYER_IDS,
    magnolia: MAGNOLIA_LAYER_IDS, maison: ['maison-portal-model'], kingpark: KINGPARK_LAYER_IDS, hvb: HVB_LAYER_IDS, vhhl: VHHL_LAYER_IDS
  };
  function releaseInactiveLayers(active) {
    for (const [project, ids] of Object.entries(projectLayers)) {
      if (project === active) continue;
      const sources = new Set();
      for (const id of ids) {
        const layer = map.getLayer(id);
        if (!layer) continue;
        if (project === 'vinhomes') { map.setLayoutProperty(id, 'visibility', 'none'); continue; }
        if (layer.source) sources.add(layer.source);
        map.removeLayer(id);
      }
      for (const id of sources) if (map.getSource(id) && !map.getStyle().layers.some(l => l.source === id)) map.removeSource(id);
    }
  }
  function syncMapMode() {
    for (const layer of map.getStyle().layers) {
      if (layer.type === 'fill-extrusion') {
        if (!extrusionHeights.has(layer.id)) extrusionHeights.set(layer.id, { height: map.getPaintProperty(layer.id, 'fill-extrusion-height') ?? 0, base: map.getPaintProperty(layer.id, 'fill-extrusion-base') ?? 0 });
        const original = extrusionHeights.get(layer.id);
        map.setPaintProperty(layer.id, 'fill-extrusion-height', is3D ? original.height : 0);
        map.setPaintProperty(layer.id, 'fill-extrusion-base', is3D ? original.base : 0);
      }
      if (layer.type === 'symbol' && layer.id.startsWith('gh-') && (!layer.layout?.['text-font'] || layer.layout['text-font'].some(font => /Open Sans|Arial Unicode/.test(font)))) map.setLayoutProperty(layer.id, 'text-font', ['Noto Sans Regular']);
    }
    for (const [project, facade, checkbox] of [['mgc', mgcFacadeLayer, 'toggleMgcFacade'], ['parkland', parklandFacadeLayer, 'toggleParklandFacade'], ['cityon', cityonFacadeLayer, 'toggleCityOnFacade']]) {
      facade?.setVisible(is3D && currentProject === project && (document.getElementById(checkbox)?.checked ?? true));
    }
    for (const [project, layer] of [
      ['hsg', hsgFacadeLayer], ['lep', lepFacadeLayer], ['vgp', vgpHouseLayer], ['vgg', vggHouseLayer],
      ['alluvia', alluviaHouseLayer], ['kingpark', kingparkHouseLayer], ['hvb', hvbHouseLayer], ['vhhl', vhhlHouseLayer]
    ]) {
      layer?.setVisible?.(is3D && currentProject === project);
    }
    for (const [project, layer] of [['vgp', vgpHouseLayer], ['vgg', vggHouseLayer], ['alluvia', alluviaHouseLayer]]) {
      const showFlatTrees = !is3D || !layer;
      for (const suffix of ['-trees-shadow', '-trees-crown']) {
        const lid = project + suffix;
        if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', (currentProject === project && showFlatTrees) ? 'visible' : 'none');
      }
    }
    if (currentProject === 'hsg' && is3D && map.getLayer('gh-hsg-facade')) {
      for (const lid of ['t3-sib', 't3-soon', 't3-qh', 't3-fins']) if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', 'none');
    }
    if (currentProject === 'lep' && is3D && map.getLayer('gh-lep-facade')) {
      for (const lid of ['lep-crown-y2', 'lep-crown-y3']) if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', 'none');
    }
    if (currentProject === 'maison') maisonLayer?.setVisible(true);
    if (!is3D) map.setPitch(0);
    map.triggerRepaint();
  }
  async function switchProject(proj) {
    if (proj === 'oceanpark') {
      window.location.assign('vinhomes_ocean_park');
      return;
    }
    const request = ++projectRequest;
    if (proj === currentProject) return;
    if (proj !== 'vinhomes' && !projectFiles[proj]) return;
    if (!loadedProjects.has(proj)) {
      showToast('Đang tải dữ liệu dự án…');
      try {
        const engine = projectEngines[proj];
        if (proj === 'vinhomes') {
          await loadPortalScript('data.js');
          await loadPortalScript('blocks_data.js');
          await loadPortalScript('house_generator.js');
          await loadPortalScript('olympic_landmarks_3d.js');
          bindOlympicData();
        } else {
          await Promise.all([
            loadPortalScript(projectFiles[proj]),
            engine && (window.THREE ? Promise.resolve() : loadPortalScript(threeUrl)).then(() => loadPortalScript(engine))
          ]);
        }
        window.GHUB_DATA.normalizeAll();
        if (request !== projectRequest) return;
        if (!styleReady) await new Promise(resolve => map.once('style.load', resolve));
        if (request !== projectRequest) return;
        if (proj === 'mgc') initMgcControls();
        if (proj === 'parkland') initParklandControls();
        if (proj === 'cityon') initCityOnControls();
        if (proj === 'magnolia') initMagnoliaControls();
        if (proj === 'kingpark') initKingParkControls();
        if (proj === 'hvb') initHvbControls();
        if (proj === 'vhhl') initVhhlControls();
        loadedProjects.add(proj);
        window.dispatchEvent(new Event('ghub:project-loaded'));
      } catch (error) {
        if (request === projectRequest) {
          document.getElementById('projectSelect').value = currentProject;
          showToast(error.message);
        }
        return;
      }
    }
    if (currentProject && currentProject !== proj) inspectorCard?.classList.remove('active');
    currentProject = proj;
    selectedUnitMarker?.remove();
    selectedUnitMarker = null;
    const oldTooltip = document.getElementById('portalHoverTooltip');
    if (oldTooltip) oldTooltip.style.display = 'none';
    releaseInactiveLayers(proj);
    if (projectSetup[proj]) projectSetup[proj].forEach(initialize => initialize());
    for (const id of ['panelVinhomes', 'panelHSG', 'panelLEP', 'panelMGC', 'panelParkland', 'panelMagnolia', 'panelProject']) {
      const panel = document.getElementById(id);
      if (panel) panel.style.display = 'none';
    }
    document.querySelectorAll('.zone-nav-bar').forEach(nav => { nav.style.display = 'none'; });
    for (const [project, ids] of Object.entries(projectLayers)) if (project !== proj) ids.forEach(id => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
    });
    [projectMarkers, hsgMarkers, lepMarkers, mgcMarkers].forEach(markers => markers.forEach(m => { m.getElement().style.display = 'none'; }));

    const projectSelect = document.getElementById('projectSelect');
    if (projectSelect) projectSelect.value = proj;

    const brandLogo = document.getElementById('brandLogo');
    const brandSubtitle = document.getElementById('brandSubtitle');
    const navVinhomes = document.getElementById('navVinhomes');
    const navHSG = document.getElementById('navHSG');
    const navLEP = document.getElementById('navLEP');
    const navMGC = document.getElementById('navMGC');
    const navParkland = document.getElementById('navParkland');
    const panelVinhomes = document.getElementById('panelVinhomes');
    const panelHSG = document.getElementById('panelHSG');
    const panelLEP = document.getElementById('panelLEP');
    const panelMGC = document.getElementById('panelMGC');
    const panelParkland = document.getElementById('panelParkland');

    if (inspectorCard) inspectorCard.classList.remove('active');
    hsgSelectedFloor = null;
    lepSelectedFloor = null;

    if (selectedFloorId !== null && map.getSource('t3-floors')) {
      map.setFeatureState({ source: 't3-floors', id: selectedFloorId }, { selected: false });
      selectedFloorId = null;
    }
    if (selectedLepFloorId !== null) {
      if (map.getSource('lep-floors-y2')) map.setFeatureState({ source: 'lep-floors-y2', id: selectedLepFloorId }, { selected: false });
      if (map.getSource('lep-floors-y3')) map.setFeatureState({ source: 'lep-floors-y3', id: selectedLepFloorId }, { selected: false });
      selectedLepFloorId = null;
    }

    const setLayerListVis = (ids, vis) => {
      ids.forEach(id => {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
      });
    };

    // Hide Parkland, CityOn, Alluvia, VGG, VGP by default across all transitions
    if (navParkland) navParkland.style.display = 'none';
    if (panelParkland) panelParkland.style.display = 'none';
    ['navCityOn', 'navAlluvia', 'navVGG', 'navVGP', 'navMagnolia', 'navKingPark', 'navHVB', 'navVHHL'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    setLayerListVis(PARKLAND_LAYER_IDS, 'none');
    setLayerListVis(CITYON_LAYER_IDS, 'none');
    setLayerListVis(ALLUVIA_LAYER_IDS, 'none');
    setLayerListVis(VGG_LAYER_IDS, 'none');
    setLayerListVis(VGP_LAYER_IDS, 'none');
    setLayerListVis(MAGNOLIA_LAYER_IDS, 'none');
    setLayerListVis(KINGPARK_LAYER_IDS, 'none');
    setLayerListVis(HVB_LAYER_IDS, 'none');
    setLayerListVis(VHHL_LAYER_IDS, 'none');
    const panelMagnolia = document.getElementById('panelMagnolia'); if (panelMagnolia) panelMagnolia.style.display = 'none';
    magnoliaMarkers.forEach(m => { m.getElement().style.display = 'none'; });
    kingparkMarkers.forEach(m => { m.getElement().style.display = 'none'; });
    hvbMarkers.forEach(m => { m.getElement().style.display = 'none'; });
    vhhlMarkers.forEach(m => { m.getElement().style.display = 'none'; });
    parklandMarkers.forEach(m => { m.getElement().style.display = 'none'; });
    cityonMarkers.forEach(m => { m.getElement().style.display = 'none'; });
    alluviaMarkers.forEach(m => { m.getElement().style.display = 'none'; });
    vggMarkers.forEach(m => { m.getElement().style.display = 'none'; });
    vgpMarkers.forEach(m => { m.getElement().style.display = 'none'; });

    if (proj === 'vinhomes') {
      if (brandLogo) {
        brandLogo.textContent = 'V';
        brandLogo.classList.remove('hsg-mode', 'lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'Khu đô thị Thể thao Quốc tế Hà Nội · 4 Phân khu';
      }
      if (navVinhomes) navVinhomes.style.display = 'flex';
      if (navHSG) navHSG.style.display = 'none';
      if (navLEP) navLEP.style.display = 'none';
      if (navMGC) navMGC.style.display = 'none';
      if (panelVinhomes) panelVinhomes.style.display = 'block';
      if (panelHSG) panelHSG.style.display = 'none';
      if (panelLEP) panelLEP.style.display = 'none';
      if (panelMGC) panelMGC.style.display = 'none';

      setLayerListVis(VINHOMES_LAYER_IDS, 'visible');
      setLayerListVis(HSG_LAYER_IDS, 'none');
      setLayerListVis(LEP_LAYER_IDS, 'none');
      setLayerListVis(MGC_LAYER_IDS, 'none');

      projectMarkers.forEach(m => { m.getElement().style.display = 'flex'; });
      hsgMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      lepMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      mgcMarkers.forEach(m => { m.getElement().style.display = 'none'; });

      map.easeTo({
        center: initialCamera.center,
        zoom: initialCamera.zoom,
        bearing: initialCamera.bearing,
        pitch: initialCamera.pitch,
        duration: 2000
      });

      showToast('🌟 Đã chuyển sang: Vinhomes Olympic (10.418 ha)');
    } else if (proj === 'hsg') {
      if (brandLogo) {
        brandLogo.textContent = 'SG';
        brandLogo.classList.remove('lep-mode');
        brandLogo.classList.add('hsg-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'Hanoi Seasons Garden · 233-235 Nguyễn Trãi, Thanh Xuân';
      }
      if (navVinhomes) navVinhomes.style.display = 'none';
      if (navHSG) navHSG.style.display = 'flex';
      if (navLEP) navLEP.style.display = 'none';
      if (navMGC) navMGC.style.display = 'none';
      if (panelVinhomes) panelVinhomes.style.display = 'none';
      if (panelHSG) panelHSG.style.display = 'block';
      if (panelLEP) panelLEP.style.display = 'none';
      if (panelMGC) panelMGC.style.display = 'none';

      setLayerListVis(VINHOMES_LAYER_IDS, 'none');
      setLayerListVis(HSG_LAYER_IDS, 'visible');
      setLayerListVis(LEP_LAYER_IDS, 'none');
      setLayerListVis(MGC_LAYER_IDS, 'none');

      projectMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      hsgMarkers.forEach(m => { m.getElement().style.display = 'flex'; });
      lepMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      mgcMarkers.forEach(m => { m.getElement().style.display = 'none'; });

      map.easeTo({
        center: HSG_CAMERA.center,
        zoom: HSG_CAMERA.zoom,
        bearing: HSG_CAMERA.bearing,
        pitch: HSG_CAMERA.pitch,
        duration: 2000
      });

      renderHsgFloorGrid();
      showToast('🌿 Đã chuyển sang: Hanoi Seasons Garden (233-235 Nguyễn Trãi)');
    } else if (proj === 'lep') {
      if (brandLogo) {
        brandLogo.textContent = 'EP';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'LUMIÈRE Essence Peak · Vinhomes Global Gate, Cổ Loa, Đông Anh';
      }
      if (navVinhomes) navVinhomes.style.display = 'none';
      if (navHSG) navHSG.style.display = 'none';
      if (navLEP) navLEP.style.display = 'flex';
      if (navMGC) navMGC.style.display = 'none';
      if (panelVinhomes) panelVinhomes.style.display = 'none';
      if (panelHSG) panelHSG.style.display = 'none';
      if (panelLEP) panelLEP.style.display = 'block';
      if (panelMGC) panelMGC.style.display = 'none';

      setLayerListVis(VINHOMES_LAYER_IDS, 'none');
      setLayerListVis(HSG_LAYER_IDS, 'none');
      setLayerListVis(LEP_LAYER_IDS, 'visible');
      setLayerListVis(MGC_LAYER_IDS, 'none');

      projectMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      hsgMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      lepMarkers.forEach(m => { m.getElement().style.display = 'flex'; });
      mgcMarkers.forEach(m => { m.getElement().style.display = 'none'; });

      map.easeTo({
        center: LEP_CAMERA.center,
        zoom: LEP_CAMERA.zoom,
        bearing: LEP_CAMERA.bearing,
        pitch: LEP_CAMERA.pitch,
        duration: 2000
      });

      renderLepFloorGrid();
      showToast('👑 Đã chuyển sang: LUMIÈRE Essence Peak (Vinhomes Global Gate)');
    } else if (proj === 'mgc') {
      if (brandLogo) {
        brandLogo.textContent = 'GC';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'Masteri Grand Coast · Vinhomes Ocean Park 2 · 7 Tháp 3D & Biển Hồ 18ha';
      }
      if (navVinhomes) navVinhomes.style.display = 'none';
      if (navHSG) navHSG.style.display = 'none';
      if (navLEP) navLEP.style.display = 'none';
      if (navMGC) navMGC.style.display = 'flex';
      if (panelVinhomes) panelVinhomes.style.display = 'none';
      if (panelHSG) panelHSG.style.display = 'none';
      if (panelLEP) panelLEP.style.display = 'none';
      if (panelMGC) panelMGC.style.display = 'block';

      setLayerListVis(VINHOMES_LAYER_IDS, 'none');
      setLayerListVis(HSG_LAYER_IDS, 'none');
      setLayerListVis(LEP_LAYER_IDS, 'none');
      setLayerListVis(MGC_LAYER_IDS, 'visible');

      projectMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      hsgMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      lepMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      mgcMarkers.forEach(m => { m.getElement().style.display = 'flex'; });

      map.easeTo({
        center: MGC_CAMERA.center,
        zoom: MGC_CAMERA.zoom,
        bearing: MGC_CAMERA.bearing,
        pitch: MGC_CAMERA.pitch,
        duration: 2000
      });

      showToast('🌊 Đã chuyển sang: Masteri Grand Coast (7 Tháp 3D & Biển Hồ 18ha)');
    } else if (proj === 'parkland') {
      if (brandLogo) {
        brandLogo.textContent = 'PK';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'The Parkland · Imperia Ocean City · 9 Tháp 35 Tầng & Công Viên 3,6ha';
      }
      if (navVinhomes) navVinhomes.style.display = 'none';
      if (navHSG) navHSG.style.display = 'none';
      if (navLEP) navLEP.style.display = 'none';
      if (navMGC) navMGC.style.display = 'none';
      if (navParkland) navParkland.style.display = 'flex';
      if (panelVinhomes) panelVinhomes.style.display = 'none';
      if (panelHSG) panelHSG.style.display = 'none';
      if (panelLEP) panelLEP.style.display = 'none';
      if (panelMGC) panelMGC.style.display = 'none';
      if (panelParkland) panelParkland.style.display = 'block';

      setLayerListVis(VINHOMES_LAYER_IDS, 'none');
      setLayerListVis(HSG_LAYER_IDS, 'none');
      setLayerListVis(LEP_LAYER_IDS, 'none');
      setLayerListVis(MGC_LAYER_IDS, 'none');
      setLayerListVis(PARKLAND_LAYER_IDS, 'visible');

      projectMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      hsgMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      lepMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      mgcMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      parklandMarkers.forEach(m => { m.getElement().style.display = 'flex'; });

      map.easeTo({
        center: PARKLAND_CAMERA.center,
        zoom: PARKLAND_CAMERA.zoom,
        bearing: PARKLAND_CAMERA.bearing,
        pitch: PARKLAND_CAMERA.pitch,
        duration: 2000
      });

      showToast('🌳 Đã chuyển sang: The Parkland — Imperia Ocean City (9 Tháp 35 Tầng · 1.915 căn)');
    } else if (proj === 'cityon') {
      if (brandLogo) {
        brandLogo.textContent = 'CT';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'The CityOn · Imperia Ocean City · Tháp A2 35 Tầng & Trường Học';
      }
      if (navVinhomes) navVinhomes.style.display = 'none';
      if (navHSG) navHSG.style.display = 'none';
      if (navLEP) navLEP.style.display = 'none';
      if (navMGC) navMGC.style.display = 'none';
      if (navParkland) navParkland.style.display = 'none';
      const navCityOn = document.getElementById('navCityOn');
      const navAlluvia = document.getElementById('navAlluvia');
      if (navCityOn) navCityOn.style.display = 'flex';
      if (navAlluvia) navAlluvia.style.display = 'none';
      const navVGG_el = document.getElementById('navVGG'); if (navVGG_el) navVGG_el.style.display = 'none';
      const navVGP_el = document.getElementById('navVGP'); if (navVGP_el) navVGP_el.style.display = 'none';

      setLayerListVis(VINHOMES_LAYER_IDS, 'none');
      setLayerListVis(HSG_LAYER_IDS, 'none');
      setLayerListVis(LEP_LAYER_IDS, 'none');
      setLayerListVis(MGC_LAYER_IDS, 'none');
      setLayerListVis(PARKLAND_LAYER_IDS, 'none');
      setLayerListVis(ALLUVIA_LAYER_IDS, 'none');
      setLayerListVis(CITYON_LAYER_IDS, 'visible');

      projectMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      hsgMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      lepMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      mgcMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      parklandMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      alluviaMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      cityonMarkers.forEach(m => { m.getElement().style.display = 'flex'; });

      map.easeTo({
        center: CITYON_CAMERA.center,
        zoom: CITYON_CAMERA.zoom,
        bearing: CITYON_CAMERA.bearing,
        pitch: CITYON_CAMERA.pitch,
        duration: 2000
      });

      showToast('🏙️ Đã chuyển sang: The CityOn — Imperia Ocean City (Tháp A2 35 Tầng · 601 Căn Hộ)');
    } else if (proj === 'alluvia') {
      if (brandLogo) {
        brandLogo.textContent = 'AL';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'Alluvia City · Phân khu Alluvia Onsen (719 Lô Biệt Thự & Khoáng Nóng)';
      }
      if (navVinhomes) navVinhomes.style.display = 'none';
      if (navHSG) navHSG.style.display = 'none';
      if (navLEP) navLEP.style.display = 'none';
      if (navMGC) navMGC.style.display = 'none';
      if (navParkland) navParkland.style.display = 'none';
      const navCityOn = document.getElementById('navCityOn');
      const navAlluvia = document.getElementById('navAlluvia');
      if (navCityOn) navCityOn.style.display = 'none';
      if (navAlluvia) navAlluvia.style.display = 'flex';

      setLayerListVis(VINHOMES_LAYER_IDS, 'none');
      setLayerListVis(HSG_LAYER_IDS, 'none');
      setLayerListVis(LEP_LAYER_IDS, 'none');
      setLayerListVis(MGC_LAYER_IDS, 'none');
      setLayerListVis(PARKLAND_LAYER_IDS, 'none');
      setLayerListVis(CITYON_LAYER_IDS, 'none');
      setLayerListVis(ALLUVIA_LAYER_IDS, 'visible');

      projectMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      hsgMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      lepMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      mgcMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      parklandMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      cityonMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      alluviaMarkers.forEach(m => { m.getElement().style.display = 'flex'; });

      map.easeTo({
        center: ALLUVIA_CAMERA.center,
        zoom: ALLUVIA_CAMERA.zoom,
        bearing: ALLUVIA_CAMERA.bearing,
        pitch: ALLUVIA_CAMERA.pitch,
        duration: 2000
      });

      showToast('♨️ Đã chuyển sang: Alluvia City — Phân khu Alluvia Onsen (719 Lô Biệt Thự)');
    } else if (proj === 'vgg') {
      if (brandLogo) {
        brandLogo.textContent = 'GG';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'Vinhomes Global Gate · Cổ Loa, Đông Anh · 4.838 Lô & The Grand Expo 90ha';
      }
      if (navVinhomes) navVinhomes.style.display = 'none';
      if (navHSG) navHSG.style.display = 'none';
      if (navLEP) navLEP.style.display = 'none';
      if (navMGC) navMGC.style.display = 'none';
      if (navParkland) navParkland.style.display = 'none';
      const navCityOn = document.getElementById('navCityOn');
      const navAlluvia = document.getElementById('navAlluvia');
      const navVGG = document.getElementById('navVGG');
      if (navCityOn) navCityOn.style.display = 'none';
      if (navAlluvia) navAlluvia.style.display = 'none';
      const navVGG_el = document.getElementById('navVGG'); if (navVGG_el) navVGG_el.style.display = 'none';
      const navVGP_el = document.getElementById('navVGP'); if (navVGP_el) navVGP_el.style.display = 'none';
      if (navVGG) navVGG.style.display = 'flex';

      setLayerListVis(VINHOMES_LAYER_IDS, 'none');
      setLayerListVis(HSG_LAYER_IDS, 'none');
      setLayerListVis(LEP_LAYER_IDS, 'none');
      setLayerListVis(MGC_LAYER_IDS, 'none');
      setLayerListVis(PARKLAND_LAYER_IDS, 'none');
      setLayerListVis(CITYON_LAYER_IDS, 'none');
      setLayerListVis(ALLUVIA_LAYER_IDS, 'none');
      setLayerListVis(VGG_LAYER_IDS, 'visible');

      projectMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      hsgMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      lepMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      mgcMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      parklandMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      cityonMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      alluviaMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      vggMarkers.forEach(m => { m.getElement().style.display = 'flex'; });

      map.easeTo({
        center: VGG_CAMERA.center,
        zoom: VGG_CAMERA.zoom,
        bearing: VGG_CAMERA.bearing,
        pitch: VGG_CAMERA.pitch,
        duration: 2000
      });

      showToast('🌐 Đã chuyển sang: Vinhomes Global Gate (4.838 Lô & The Grand Expo 90ha)');
    } else if (proj === 'vgp') {
      if (brandLogo) {
        brandLogo.textContent = 'GP';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'Vinhomes Green Paradise · Cần Giờ, TP.HCM · 7.599 Lô & Tháp 108 Tầng (2.870 ha)';
      }
      if (navVinhomes) navVinhomes.style.display = 'none';
      if (navHSG) navHSG.style.display = 'none';
      if (navLEP) navLEP.style.display = 'none';
      if (navMGC) navMGC.style.display = 'none';
      if (navParkland) navParkland.style.display = 'none';
      const navCityOn = document.getElementById('navCityOn');
      const navAlluvia = document.getElementById('navAlluvia');
      const navVGG = document.getElementById('navVGG');
      const navVGP = document.getElementById('navVGP');
      if (navCityOn) navCityOn.style.display = 'none';
      if (navAlluvia) navAlluvia.style.display = 'none';
      if (navVGG) navVGG.style.display = 'none';
      if (navVGP) navVGP.style.display = 'flex';

      setLayerListVis(VINHOMES_LAYER_IDS, 'none');
      setLayerListVis(HSG_LAYER_IDS, 'none');
      setLayerListVis(LEP_LAYER_IDS, 'none');
      setLayerListVis(MGC_LAYER_IDS, 'none');
      setLayerListVis(PARKLAND_LAYER_IDS, 'none');
      setLayerListVis(CITYON_LAYER_IDS, 'none');
      setLayerListVis(ALLUVIA_LAYER_IDS, 'none');
      setLayerListVis(VGG_LAYER_IDS, 'none');
      setLayerListVis(VGP_LAYER_IDS, 'visible');

      projectMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      hsgMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      lepMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      mgcMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      parklandMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      cityonMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      alluviaMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      vggMarkers.forEach(m => { m.getElement().style.display = 'none'; });
      vgpMarkers.forEach(m => { m.getElement().style.display = 'flex'; });

      map.easeTo({
        center: VGP_CAMERA.center,
        zoom: VGP_CAMERA.zoom,
        bearing: VGP_CAMERA.bearing,
        pitch: VGP_CAMERA.pitch,
        duration: 2000
      });

      showToast('🌴 Đã chuyển sang: Vinhomes Green Paradise Cần Giờ (7.599 Lô & Tháp 108 Tầng)');
    } else if (proj === 'maison') {
      if (brandLogo) brandLogo.textContent = 'MP';
      if (brandSubtitle) brandSubtitle.textContent = 'Maison Privée · Ciputra · Hai tòa M & P · 490 căn hộ';
      map.easeTo({ ...window.MAISON_DATA.config.camera, offset: [0, 120], duration: 1200 });
      showToast('Maison Privée · Mô hình 3D tại Ciputra, Hà Nội');
    } else if (proj === 'magnolia') {
      if (brandLogo) {
        brandLogo.textContent = 'MG';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'The Magnolia · Tòa M 33 Tầng Ven Sông (514 Căn Hộ)';
      }
      const navMagnolia = document.getElementById('navMagnolia');
      if (navMagnolia) navMagnolia.style.display = 'flex';
      const panelMagnolia = document.getElementById('panelMagnolia');
      if (panelMagnolia) panelMagnolia.style.display = 'block';

      setLayerListVis(MAGNOLIA_LAYER_IDS, 'visible');
      magnoliaMarkers.forEach(m => { m.getElement().style.display = 'flex'; });

      map.easeTo({
        center: MAGNOLIA_CAMERA.center,
        zoom: MAGNOLIA_CAMERA.zoom,
        bearing: MAGNOLIA_CAMERA.bearing,
        pitch: MAGNOLIA_CAMERA.pitch,
        duration: 2000
      });

      showToast('🏙️ Đã chuyển sang: The Magnolia (Tòa M 33 Tầng Ven Sông · 514 Căn)');
    } else if (proj === 'kingpark') {
      if (brandLogo) {
        brandLogo.textContent = 'KP';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'Vinhomes King Park · TP Bắc Ninh · 1.210 Lô Thấp Tầng';
      }
      const navKP = document.getElementById('navKingPark');
      if (navKP) navKP.style.display = 'flex';
      navKP?.querySelectorAll('[data-kingpark-view]').forEach(button => {
        button.classList.toggle('active', button.dataset.kingparkView === 'all');
      });
      projectInventory?.setZone('');

      setLayerListVis(KINGPARK_LAYER_IDS, 'visible');
      kingparkMarkers.forEach(m => { m.getElement().style.display = 'flex'; });

      map.easeTo({
        center: KINGPARK_CAMERA.center,
        zoom: KINGPARK_CAMERA.zoom,
        bearing: KINGPARK_CAMERA.bearing,
        pitch: KINGPARK_CAMERA.pitch,
        duration: 2000
      });

      showToast('👑 Đã chuyển sang: Vinhomes King Park Bắc Ninh (1.210 Lô Thấp Tầng)');
    } else if (proj === 'hvb') {
      if (brandLogo) {
        brandLogo.textContent = 'VB';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'Vinhomes Hải Vân Bay · Làng Vân, Đà Nẵng · 5.582 Lô Thấp Tầng';
      }
      const navHvb = document.getElementById('navHVB');
      if (navHvb) navHvb.style.display = 'flex';

      setLayerListVis(HVB_LAYER_IDS, 'visible');
      hvbMarkers.forEach(m => { m.getElement().style.display = 'flex'; });

      map.easeTo({
        center: HVB_CAMERA.center,
        zoom: HVB_CAMERA.zoom,
        bearing: HVB_CAMERA.bearing,
        pitch: HVB_CAMERA.pitch,
        duration: 2000
      });

      showToast('🌊 Đã chuyển sang: Vinhomes Hải Vân Bay (5.582 Lô Thấp Tầng · Đà Nẵng)');
    } else if (proj === 'vhhl') {
      if (brandLogo) {
        brandLogo.textContent = 'HL';
        brandLogo.classList.remove('hsg-mode');
        brandLogo.classList.add('lep-mode');
      }
      if (brandSubtitle) {
        brandSubtitle.textContent = 'Vinhomes Global Gate Hạ Long · Vịnh Thiên Đường · 4.690 Lô Thấp Tầng';
      }
      const navVhhl = document.getElementById('navVHHL');
      if (navVhhl) navVhhl.style.display = 'flex';

      setLayerListVis(VHHL_LAYER_IDS, 'visible');
      vhhlMarkers.forEach(m => { m.getElement().style.display = 'flex'; });

      map.easeTo({
        center: VHHL_CAMERA.center,
        zoom: VHHL_CAMERA.zoom,
        bearing: VHHL_CAMERA.bearing,
        pitch: VHHL_CAMERA.pitch,
        duration: 2000
      });

      showToast('🏰 Đã chuyển sang: Vinhomes Global Gate Hạ Long (4.690 Lô · Quảng Ninh)');
    }
    const info = window.GHUB_DATA.projects[proj];
    const panel = document.getElementById('panelProject');
    if (panel && (info?.lots || proj === 'cityon' || proj === 'maison')) {
      const count = window.GHUB_DATA.getInventory(proj).length.toLocaleString('vi-VN');
      panel.innerHTML = `<div class="section-label">${escapeHtml(info.title)}</div><p>${count} mã căn/lô. Phóng gần để đọc mã trên bản đồ hoặc nhập mã vào ô tìm kiếm.</p><a class="glass-btn primary" href="${info.url}">Mở sa bàn & bảng hàng đầy đủ ↗</a>`;
      panel.style.display = 'block';
    }
    document.title = `${info?.title || 'Bản đồ dự án'} | Phạm Duy Lực`;
    syncMapMode();
    projectInventory?.setProject(proj);
    window.dispatchEvent(new Event('ghub:project-changed'));
  }

  // Initialize Hanoi Seasons Garden Event Listeners
  function initHsgControls() {
    const projectSelect = document.getElementById('projectSelect');
    if (projectSelect) {
      projectSelect.onchange = (e) => switchProject(e.target.value);
    }

    // HSG Nav Views
    document.querySelectorAll('#navHSG .zone-chip').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#navHSG .zone-chip').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');

        const view = btn.getAttribute('data-hsg-view');
        if (view === 'all') {
          map.easeTo({ center: HSG_CAMERA.center, zoom: HSG_CAMERA.zoom, bearing: HSG_CAMERA.bearing, pitch: HSG_CAMERA.pitch, duration: 1600 });
          showInspector({
            type: 'Quần thể dự án',
            title: 'Hanoi Seasons Garden',
            area: '8.28 ha · 10 Tòa tháp cao cấp',
            desc: 'Dự án tọa lạc tại 233-235 Nguyễn Trãi, Thanh Xuân, Hà Nội. Tích hợp 10 tòa tháp căn hộ, trung tâm thương mại cao cấp, công viên The Bloom và kết nối trực tiếp với ga Metro Thượng Đình.',
            bbox: null
          });
        } else if (view === 'l1') {
          selectHsgTower('L1');
        } else if (view === 'l2') {
          selectHsgTower('L2');
        } else if (view === 'bloom') {
          map.easeTo({ center: [105.8102, 20.9952], zoom: 18.2, pitch: 58, bearing: 140, duration: 1400 });
          showInspector({
            type: 'Tiện ích trung tâm',
            title: 'Công viên The Bloom',
            area: '1.2 ha vườn cảnh quan',
            desc: 'Quần thể công viên cảnh quan The Bloom với bể bơi ngoài trời chuẩn resort, cầu dạo bộ trên cao, giàn hoa pavilion và vườn nhiệt đới 4 mùa.',
            bbox: null
          });
        } else if (view === 'metro') {
          map.easeTo({ center: [105.8118, 20.9968], zoom: 17.5, pitch: 60, bearing: 60, duration: 1400 });
          showInspector({
            type: 'Giao thông kết nối',
            title: 'Ga Metro Thượng Đình',
            area: 'Tuyến đường sắt đô thị 2A Cát Linh - Hà Đông',
            desc: 'Vị trí đắc địa ngay mặt tiền 233-235 Nguyễn Trãi, kết nối trực tiếp với tuyến đường sắt đô thị trên cao.',
            bbox: null
          });
        }
      };
    });

    // HSG Tower Tab Switcher in Side Panel
    document.querySelectorAll('.hsg-tab-btn').forEach(btn => {
      btn.onclick = () => {
        const tower = btn.getAttribute('data-hsg-tower');
        selectHsgTower(tower);
      };
    });

    // HSG Unit Type Filters
    document.querySelectorAll('.hsg-filter-chip').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('.hsg-filter-chip').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        hsgSelectedUnitType = btn.getAttribute('data-unit-type');
        renderHsgFloorGrid();
      };
    });

    // HSG Layer Toggles
    const toggleHsgRasters = document.getElementById('toggleHsgRasters');
    if (toggleHsgRasters) {
      toggleHsgRasters.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        ['t3-ground-0', 't3-ground-1', 't3-ground-2', 't3-ground-3'].forEach(id => {
          if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
        });
      };
    }

    const toggleHsgL1 = document.getElementById('toggleHsgL1');
    if (toggleHsgL1) {
      toggleHsgL1.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        if (map.getLayer('t3-floors')) map.setLayoutProperty('t3-floors', 'visibility', vis);
      };
    }

    const toggleHsgL2 = document.getElementById('toggleHsgL2');
    if (toggleHsgL2) {
      toggleHsgL2.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        if (map.getLayer('t3-sib')) map.setLayoutProperty('t3-sib', 'visibility', vis);
      };
    }

    const toggleHsgFins = document.getElementById('toggleHsgFins');
    if (toggleHsgFins) {
      toggleHsgFins.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        if (map.getLayer('t3-fins')) map.setLayoutProperty('t3-fins', 'visibility', vis);
      };
    }

    const toggleHsgAmenities = document.getElementById('toggleHsgAmenities');
    if (toggleHsgAmenities) {
      toggleHsgAmenities.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        if (map.getLayer('t3-am-3d')) map.setLayoutProperty('t3-am-3d', 'visibility', vis);
        if (map.getLayer('t3-am-glass')) map.setLayoutProperty('t3-am-glass', 'visibility', vis);
      };
    }

    const toggleHsgSoon = document.getElementById('toggleHsgSoon');
    if (toggleHsgSoon) {
      toggleHsgSoon.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        if (map.getLayer('t3-soon')) map.setLayoutProperty('t3-soon', 'visibility', vis);
        if (map.getLayer('t3-qh')) map.setLayoutProperty('t3-qh', 'visibility', vis);
      };
    }
  }

  // Render LUMIÈRE Essence Peak 3D Floating Markers
  function renderLepMarkers() {
    lepMarkers.forEach(m => m.remove());
    lepMarkers = [];

    const markersData = [
      {
        title: 'Tháp Peak I · 43 Tầng (302 căn)',
        lngLat: [105.858608, 21.095554],
        type: 'roof',
        action: () => selectLepTower('Y2')
      },
      {
        title: 'Tháp Peak II · 42 Tầng (223 căn)',
        lngLat: [105.859369, 21.094719],
        type: 'roof',
        action: () => selectLepTower('Y3')
      },
      {
        title: '🏊 Hồ bơi bốn mùa & Gym tầng 13',
        lngLat: [105.8589, 21.0951],
        type: 'poi',
        action: () => {
          map.easeTo({ center: [105.8589, 21.0951], zoom: 18.2, pitch: 62, bearing: 195, duration: 1400 });
          showInspector({
            type: 'Tiện ích tầng cao',
            title: 'Hồ Bơi Vô Cực & Gym Tầng 13',
            area: 'Tầng 13 hai tháp căn hộ',
            desc: 'Quần thể hồ bơi bốn mùa trong nhà panorama view, phòng tập Gym & Yoga chuẩn quốc tế, sảnh thư giãn trên cao kết nối hai tháp Peak I & Peak II.',
            bbox: null
          });
        }
      },
      {
        title: '🌴 Bể bơi resort ngoài trời',
        lngLat: [105.85898, 21.09513],
        type: 'poi',
        action: () => {
          map.easeTo({ center: [105.85898, 21.09513], zoom: 18.5, pitch: 58, bearing: 145, duration: 1400 });
          showInspector({
            type: 'Tiện ích cảnh quan',
            title: 'Bể Bơi Resort & Vườn Nhiệt Đới',
            area: 'Cảnh quan nội khu 1.51 ha',
            desc: 'Khu hồ bơi phong cách resort đa tầng, vườn nghệ thuật cảnh quan, thềm tắm nắng pavilion và đường dạo bộ xanh mát.',
            bbox: null
          });
        }
      },
      {
        title: '🏛️ Grand Expo · Vinhomes Global Gate',
        lngLat: [105.8625, 21.0945],
        type: 'poi',
        action: () => {
          map.easeTo({ center: [105.8625, 21.0945], zoom: 15.6, pitch: 60, bearing: 240, duration: 1400 });
          showInspector({
            type: 'Hạ tầng quốc tế',
            title: 'Trung tâm Triển lãm Quốc gia (Grand Expo)',
            area: '90 ha · Vinhomes Global Gate',
            desc: 'Trung tâm Hội chợ Triển lãm Quốc gia quy mô Top 10 thế giới, kết nối tuyến metro số 4 và trục cầu Tứ Liên sang trung tâm Hà Nội.',
            bbox: null
          });
        }
      }
    ];

    markersData.forEach(item => {
      const el = document.createElement('div');
      el.className = item.type === 'roof' ? 'lep-roof-marker' : 'lep-poi-marker';
      el.innerHTML = item.type === 'roof'
        ? `<span class="roof-badge-dot"></span><span>${item.title}</span>`
        : `<span>${item.title}</span>`;
      el.style.display = currentProject === 'lep' ? 'flex' : 'none';
      el.onclick = item.action;

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat(item.lngLat)
        .addTo(map);

      lepMarkers.push(marker);
    });
  }

  // Select LEP Tower (Y2 or Y3)
  function selectLepTower(towerKey) {
    lepSelectedTower = towerKey;

    document.querySelectorAll('.lep-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-lep-tower') === towerKey);
    });

    renderLepFloorGrid();

    if (towerKey === 'Y2') {
      map.easeTo({ center: [105.858608, 21.095554], zoom: 17.6, bearing: 185, pitch: 65, duration: 1400 });
      showInspector({
        type: 'Khối tháp căn hộ',
        title: 'Tháp Peak I (Y2) · LUMIÈRE Essence Peak',
        area: '43 Tầng · 302 Căn hộ khả dụng',
        desc: 'Tháp căn hộ cao cấp Peak I với chiều cao 145.2m (152.7m đỉnh vương miện), mặt tiền hướng ra công viên hồ điều hòa và đại lộ Global Gate. Bố trí căn hộ từ Studio, 1PN đến 3PN & Duplex hạng sang.',
        bbox: null
      });
    } else {
      map.easeTo({ center: [105.859369, 21.094719], zoom: 17.6, bearing: 215, pitch: 65, duration: 1400 });
      showInspector({
        type: 'Khối tháp căn hộ',
        title: 'Tháp Peak II (Y3) · LUMIÈRE Essence Peak',
        area: '42 Tầng · 223 Căn hộ khả dụng',
        desc: 'Tháp căn hộ cao cấp Peak II với chiều cao 141.9m (149.4m đỉnh vương miện), sở hữu tầm nhìn trực diện xuống bể bơi resort nội khu và Trung tâm Triển lãm Quốc gia Grand Expo.',
        bbox: null
      });
    }
  }

  // Render LEP Floor Grid in Side Panel
  function renderLepFloorGrid() {
    const container = document.getElementById('lepFloorGrid');
    if (!container) return;
    container.innerHTML = '';

    const stock = window.LEP_DATA && window.LEP_DATA.stock;
    let towerUnits = [];
    if (stock && stock.projects && stock.projects[0]) {
      const tower = stock.projects[0].towers.find(t => t.name === lepSelectedTower);
      if (tower && tower.units) {
        towerUnits = tower.units;
      }
    }

    // Filter by unit type
    if (lepSelectedUnitType !== 'all') {
      towerUnits = towerUnits.filter(u => {
        const type = (u.unitType || '').toLowerCase();
        if (lepSelectedUnitType === 'studio') return type.includes('studio');
        if (lepSelectedUnitType === '1br') return type === '1br' || type.includes('1pn');
        if (lepSelectedUnitType === '1br+') return type.includes('1br+') || type.includes('1pn+');
        if (lepSelectedUnitType === '2br') return type === '2br' || type.includes('2pn');
        if (lepSelectedUnitType === '2br+') return type.includes('2br+') || type.includes('2pn+');
        if (lepSelectedUnitType === '3br') return type.includes('3br') || type.includes('3pn') || type.includes('4pn');
        if (lepSelectedUnitType === 'lift') return type.includes('lift') || (u.highlight && u.highlight.toLowerCase().includes('thang'));
        return true;
      });
    }

    const floorCounts = {};
    towerUnits.forEach(u => {
      const fl = parseInt(u.floorCode, 10);
      if (!isNaN(fl)) {
        floorCounts[fl] = (floorCounts[fl] || 0) + 1;
      }
    });

    const maxFloor = lepSelectedTower === 'Y2' ? 43 : 42;
    const minFloor = 1;

    for (let f = maxFloor; f >= minFloor; f--) {
      const count = floorCounts[f] || 0;
      const chip = document.createElement('div');
      chip.className = 'lep-floor-chip' + (lepSelectedFloor === f ? ' active' : '');
      const flLabel = f === 13 ? 'Tầng 13 (Tiện ích)' : `Tầng ${f}`;
      chip.innerHTML = `
        <span class="fl-num">${flLabel}</span>
        <span class="fl-cnt">${f === 13 ? 'Hồ bơi · Gym' : `${count} căn`}</span>
      `;
      chip.onclick = () => selectLepFloor(f, lepSelectedTower);
      container.appendChild(chip);
    }
  }

  // Select Floor for LEP
  function selectLepFloor(floorNum, towerKey, featureId) {
    if (towerKey && towerKey !== lepSelectedTower) {
      lepSelectedTower = towerKey;
      document.querySelectorAll('.lep-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-lep-tower') === towerKey);
      });
      renderLepFloorGrid();
    }

    lepSelectedFloor = floorNum;

    // Update chip styles
    document.querySelectorAll('.lep-floor-chip').forEach(c => {
      const numSpan = c.querySelector('.fl-num');
      const isThis = numSpan && (numSpan.textContent === `Tầng ${floorNum}` || (floorNum === 13 && numSpan.textContent.includes('13')));
      c.classList.toggle('active', !!isThis);
    });

    const srcId = lepSelectedTower === 'Y2' ? 'lep-floors-y2' : 'lep-floors-y3';
    if (map.getSource(srcId)) {
      if (selectedLepFloorId !== null) {
        map.setFeatureState({ source: srcId, id: selectedLepFloorId }, { selected: false });
      }
      if (featureId !== undefined) {
        selectedLepFloorId = featureId;
        map.setFeatureState({ source: srcId, id: selectedLepFloorId }, { selected: true });
      } else {
        const floorsGeo = lepSelectedTower === 'Y2'
          ? (window.LEP_DATA && window.LEP_DATA.geojsons && window.LEP_DATA.geojsons.floorsY2)
          : (window.LEP_DATA && window.LEP_DATA.geojsons && window.LEP_DATA.geojsons.floorsY3);
        if (floorsGeo && floorsGeo.features) {
          const matchFeat = floorsGeo.features.find(feat => feat.properties.f === floorNum);
          if (matchFeat) {
            selectedLepFloorId = matchFeat.id;
            map.setFeatureState({ source: srcId, id: selectedLepFloorId }, { selected: true });
          }
        }
      }
    }

    const altitude = (floorNum * 3.3).toFixed(1);

    // Retrieve units for this floor
    const stock = window.LEP_DATA && window.LEP_DATA.stock;
    let units = [];
    if (stock && stock.projects && stock.projects[0]) {
      const tower = stock.projects[0].towers.find(t => t.name === lepSelectedTower);
      if (tower && tower.units) {
        units = tower.units.filter(u => parseInt(u.floorCode, 10) === floorNum);
      }
    }

    let unitsHtml = '';
    if (floorNum === 13) {
      unitsHtml = `
        <div style="background: rgba(6, 182, 212, 0.1); border: 1px solid rgba(6, 182, 212, 0.3); border-radius: 8px; padding: 12px; margin-top: 8px;">
          <div style="font-weight: 700; color: #0e7490; font-size: 13px;">🏊 Quần Thể Tiện Ích Độc Quyền Tầng 13</div>
          <p style="font-size: 11.5px; color: var(--text-secondary); margin-top: 4px; line-height: 1.5;">
            Tầng 13 được thiết kế dành trọn cho tiện ích tầng cao: Bể bơi bốn mùa panorama vô cực, phòng tập Gym hiện đại, Yoga studio, sảnh Lounge thư giãn kết nối cư dân.
          </p>
        </div>
      `;
    } else if (units.length > 0) {
      unitsHtml = units.map(u => {
        let priceStr = 'Liên hệ';
        if (u.listedPrice && u.listedPrice > 0) {
          priceStr = (u.listedPrice / 1000000000).toFixed(2) + ' tỷ';
        } else if (u.priceFullVAT && u.priceFullVAT > 0) {
          priceStr = (u.priceFullVAT / 1000000000).toFixed(2) + ' tỷ';
        } else if (u.prices && u.prices.giaTTS && u.prices.giaTTS > 0) {
          priceStr = (u.prices.giaTTS / 1000000000).toFixed(2) + ' tỷ';
        }

        return `
          <div class="lep-unit-row">
            <div>
              <div class="u-code">${u.code} · ${u.unitType}</div>
              <div class="u-meta">Thông thủy: ${u.areaUseable || '--'} m² | Tim tường: ${u.areaCarpet || '--'} m²</div>
            </div>
            <div style="text-align: right;">
              <div class="u-price">${priceStr}</div>
              <div style="font-size: 10px; color: var(--text-muted);">${u.status === 'available' ? 'Đang mở bán' : 'Đặt chỗ'}</div>
            </div>
          </div>
        `;
      }).join('');
    } else {
      unitsHtml = '<p style="color: var(--text-muted); font-size: 12px; margin-top: 8px;">Không có căn trống đang phân phối trên tầng này.</p>';
    }

    showInspector({
      type: `${lepSelectedTower === 'Y2' ? 'Tháp Peak I (Y2)' : 'Tháp Peak II (Y3)'} · Cao độ ~${altitude}m`,
      title: `Mặt Bằng Tầng ${floorNum}`,
      area: floorNum === 13 ? 'Tầng Tiện Ích Cao Cấp' : `${units.length} căn hộ khả dụng`,
      desc: `Mặt bằng bóc lớp 3D tầng ${floorNum} dự án LUMIÈRE Essence Peak (Vinhomes Global Gate, Cổ Loa):<br><div style="margin-top: 8px; max-height: 220px; overflow-y: auto;">${unitsHtml}</div>`,
      bbox: null
    });

    const center = lepSelectedTower === 'Y2' ? [105.858608, 21.095554] : [105.859369, 21.094719];
    map.easeTo({ center, zoom: 17.8, pitch: 68, duration: 1200 });
  }

  // Initialize LUMIÈRE Essence Peak Event Listeners
  function initLepControls() {
    // LEP Nav Views
    document.querySelectorAll('#navLEP .zone-chip').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#navLEP .zone-chip').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');

        const view = btn.getAttribute('data-lep-view');
        if (view === 'all') {
          map.easeTo({ center: LEP_CAMERA.center, zoom: LEP_CAMERA.zoom, bearing: LEP_CAMERA.bearing, pitch: LEP_CAMERA.pitch, duration: 1600 });
          showInspector({
            type: 'Quần thể dự án',
            title: 'LUMIÈRE Essence Peak',
            area: '1.51 ha · 2 Tháp 45 Tầng · 525 Căn',
            desc: 'Dự án tọa lạc tại vị trí trái tim đại đô thị Vinhomes Global Gate (Cổ Loa, Đông Anh). Gồm 2 tòa tháp biểu tượng Peak I (Y2) và Peak II (Y3) với thiết kế vương miện dát vàng, quần thể tiện ích resort và tầm nhìn trực diện Grand Expo.',
            bbox: null
          });
        } else if (view === 'y2') {
          selectLepTower('Y2');
        } else if (view === 'y3') {
          selectLepTower('Y3');
        } else if (view === 'floor13') {
          selectLepFloor(13, 'Y2');
        } else if (view === 'pool') {
          map.easeTo({ center: [105.85898, 21.09513], zoom: 18.5, pitch: 58, bearing: 145, duration: 1400 });
          showInspector({
            type: 'Tiện ích cảnh quan',
            title: 'Bể Bơi Resort Ngoài Trời',
            area: 'Cảnh quan nội khu 1.51 ha',
            desc: 'Khu hồ bơi phong cách resort đa tầng, vườn nghệ thuật cảnh quan, thềm tắm nắng pavilion và đường dạo bộ xanh mát.',
            bbox: null
          });
        } else if (view === 'expo') {
          map.easeTo({ center: [105.8625, 21.0945], zoom: 15.6, pitch: 60, bearing: 240, duration: 1400 });
          showInspector({
            type: 'Hạ tầng quốc tế',
            title: 'Trung tâm Triển lãm Quốc gia (Grand Expo)',
            area: '90 ha · Vinhomes Global Gate',
            desc: 'Trung tâm Hội chợ Triển lãm Quốc gia quy mô Top 10 thế giới, kết nối tuyến metro số 4 và trục cầu Tứ Liên sang trung tâm Hà Nội.',
            bbox: null
          });
        }
      };
    });

    // LEP Tower Tab Switcher in Side Panel
    document.querySelectorAll('.lep-tab-btn').forEach(btn => {
      btn.onclick = () => {
        const tower = btn.getAttribute('data-lep-tower');
        selectLepTower(tower);
      };
    });

    // LEP Unit Type Filters
    document.querySelectorAll('.lep-filter-chip').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('.lep-filter-chip').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        lepSelectedUnitType = btn.getAttribute('data-unit-type');
        renderLepFloorGrid();
      };
    });

    // LEP Layer Toggles
    const toggleLepGround = document.getElementById('toggleLepGround');
    if (toggleLepGround) {
      toggleLepGround.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        if (map.getLayer('lep-ground')) map.setLayoutProperty('lep-ground', 'visibility', vis);
      };
    }

    const toggleLepY2 = document.getElementById('toggleLepY2');
    if (toggleLepY2) {
      toggleLepY2.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        if (map.getLayer('lep-floors-y2')) map.setLayoutProperty('lep-floors-y2', 'visibility', vis);
      };
    }

    const toggleLepY3 = document.getElementById('toggleLepY3');
    if (toggleLepY3) {
      toggleLepY3.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        if (map.getLayer('lep-floors-y3')) map.setLayoutProperty('lep-floors-y3', 'visibility', vis);
      };
    }

    const toggleLepCrown = document.getElementById('toggleLepCrown');
    if (toggleLepCrown) {
      toggleLepCrown.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        if (map.getLayer('lep-crown-y2')) map.setLayoutProperty('lep-crown-y2', 'visibility', vis);
        if (map.getLayer('lep-crown-y3')) map.setLayoutProperty('lep-crown-y3', 'visibility', vis);
      };
    }

    const toggleLepAmenities = document.getElementById('toggleLepAmenities');
    if (toggleLepAmenities) {
      toggleLepAmenities.onchange = (e) => {
        const vis = e.target.checked ? 'visible' : 'none';
        ['lep-amenities-circle', 'lep-amenities-label', 'lep-roads'].forEach(id => {
          if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
        });
      };
    }
  }

  // Render Nearby Projects Floating Badges (Like in the photo)
  function renderProjectPins() {
    projectMarkers.forEach(m => m.remove());
    projectMarkers = [];

    const pinSource = activeSources['gh-pin-proj'];
    let pins = [];
    if (pinSource && pinSource.features) {
      pins = pinSource.features.map(f => ({
        name: formatProjectName(f.properties.key),
        lngLat: f.geometry.coordinates
      }));
    } else {
      pins = [
        { name: 'Vinhomes Global Gate', lngLat: [105.86437, 21.0948] },
        { name: 'Vinhomes The Gallery', lngLat: [105.81931, 21.02586] },
        { name: 'Vinhomes Smart City', lngLat: [105.7445, 20.9982] },
        { name: 'Vinhomes Ocean Park 1', lngLat: [105.9425, 20.9950] },
        { name: 'Vinhomes Ocean Park 2', lngLat: [105.9750, 20.9350] },
        { name: 'Vinhomes Ocean Park 3', lngLat: [106.0020, 20.9450] },
        { name: 'Vinhomes Riverside', lngLat: [105.9080, 21.0470] },
        { name: 'Vinhomes Royal City', lngLat: [105.8170, 21.0025] },
        { name: 'Vinhomes Times City', lngLat: [105.8680, 20.9965] }
      ];
    }

    // Filter strictly: ONLY keep projects belonging to Vinhomes
    pins = pins.filter(pin => pin.name.toLowerCase().includes('vinhomes'));

    pins.forEach(pin => {
      const el = document.createElement('div');
      el.className = 'map-project-pin vinhomes-pin';
      el.innerHTML = `
        <span class="pin-dot"></span>
        <span class="pin-name">${pin.name}</span>
        <span class="pin-arrow">›</span>
      `;
      el.onclick = () => {
        map.easeTo({ center: pin.lngLat, zoom: 14, duration: 1200 });
        showInspector({
          type: 'Hệ Sinh Thái Vinhomes',
          title: pin.name,
          area: 'Đại đô thị Vinhomes',
          desc: `Dự án đại đô thị thuộc hệ sinh thái Vinhomes, kết nối đồng bộ hạ tầng giao thông liên vùng với Khu đô thị Thể thao Quốc tế Hà Nội.`,
          bbox: null
        });
      };

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat(pin.lngLat)
        .addTo(map);

      projectMarkers.push(marker);
    });
  }

  function formatProjectName(key) {
    if (!key) return 'Dự án liên kết';
    return key
      .split('-')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
      .replace('D Diamant Bleu', "D'. Diamant Bleu");
  }

  // Interactive Hover & Click Events
    function setupInteractions() {
    const tooltip = document.getElementById('portalHoverTooltip');
    const phtCode = document.getElementById('phtCode');
    const phtBadge = document.getElementById('phtBadge');
    const phtInfo = document.getElementById('phtInfo');
    const phtPrice = document.getElementById('phtPrice');

    function showTooltip(point, code, status, info, price) {
      if (!tooltip) return;
      if (phtCode) phtCode.textContent = code;
      const st = status || 'available';
      if (phtBadge) {
        phtBadge.className = 'pht-badge status-' + st;
        phtBadge.textContent = st === 'available' ? 'Đang mở bán' : (st === 'locked' ? 'Đang khóa' : (st === 'deposited' ? 'Đã cọc' : 'Đã bán'));
      }
      if (phtInfo) phtInfo.textContent = info;
      if (phtPrice) phtPrice.textContent = price || '';
      tooltip.style.display = 'flex';
      tooltip.style.left = point.x + 'px';
      tooltip.style.top = point.y + 'px';
    }

    function hideTooltip() {
      if (tooltip) tooltip.style.display = 'none';
      map.getCanvas().style.cursor = '';
    }

    // Olympic Master Planning Zones
    map.on('mousemove', 'gh-zone-fill', () => {
      map.getCanvas().style.cursor = 'pointer';
    });

    map.on('mouseleave', 'gh-zone-fill', () => {
      map.getCanvas().style.cursor = '';
    });

    map.on('click', 'gh-zone-fill', (e) => {
      if (!e.features || !e.features.length) return;
      const feat = e.features[0];
      const props = feat.properties;
      showInspector({
        type: 'Phân khu quy hoạch',
        title: props.name || 'Phân khu',
        area: props.areaHa ? `${props.areaHa.toLocaleString()} ha` : 'Đang cập nhật',
        color: props.color || '#ff5500',
        desc: `Phân khu thuộc tổng thể siêu dự án Khu đô thị Thể thao Quốc tế Hà Nội (10.418 ha).`,
        bbox: props.bbox ? JSON.parse(props.bbox) : null
      });
    });

    // Low-Rise and High-Rise Projects Lot/Unit Extrusion Layers
    const interactiveExtrusions = [
      {
        layer: 'kingpark-lots-extrusion',
        meta: () => window.KINGPARK_LOTS_META,
        type: 'Vinhomes King Park · Bắc Ninh',
        url: 'vinhomes_king_park.html',
        btnText: '👑 Mở Sa Bàn 3D King Park'
      },
      {
        layer: 'hvb-lots-extrusion',
        meta: () => window.HVB_LOTS_META,
        type: 'Vinhomes Hải Vân Bay · Đà Nẵng',
        url: 'vinhomes_hai_van_bay.html',
        btnText: '🌊 Mở Sa Bàn 3D Hải Vân Bay'
      },
      {
        layer: 'vhhl-lots-extrusion',
        meta: () => window.VHHL_LOTS_META,
        type: 'Vinhomes Global Gate Hạ Long · Quảng Ninh',
        url: 'vinhomes_global_gate_ha_long.html',
        btnText: '🏰 Mở Sa Bàn 3D Hạ Long'
      },
      {
        layer: 'vgp-lots-extrusion',
        meta: () => window.VGP_LOTS_META,
        type: 'Vinhomes Green Paradise · Cần Giờ',
        url: 'vinhomes_green_paradise.html',
        btnText: '🌴 Mở Sa Bàn 3D Cần Giờ'
      },
      {
        layer: 'vgg-lots-extrusion',
        meta: () => window.VGG_LOTS_META,
        type: 'Vinhomes Global Gate · Cổ Loa',
        url: 'vinhomes_global_gate.html',
        btnText: '🏛️ Mở Sa Bàn 3D Cổ Loa'
      },
      {
        layer: 'alluvia-lots-extrusion',
        meta: () => window.ALLUVIA_LOTS_META,
        type: 'Alluvia City · Hưng Yên',
        url: 'alluvia_city.html',
        btnText: '♨️ Mở Sa Bàn 3D Alluvia City'
      }
    ];

    interactiveExtrusions.forEach(item => {
      map.on('mousemove', item.layer, (e) => {
        if (!e.features || !e.features[0] || !e.features[0].properties) return;
        map.getCanvas().style.cursor = 'pointer';
        const p = e.features[0].properties;
        const meta = (item.meta && item.meta() && item.meta()[p.code]) || p;
        const code = meta.code || p.code || 'Lô';
        const st = meta.status || p.status || 'available';
        const info = `${meta.kind || p.kind || 'Biệt thự/Liền kề'} · ${meta.area || p.area || 0} m²`;
        const price = meta.price ? `Giá: ${meta.price} tỷ VNĐ` : 'Giá: Liên hệ';
        showTooltip(e.point, code, st, info, price);
      });

      map.on('mouseleave', item.layer, hideTooltip);

      map.on('click', item.layer, (e) => {
        if (!e.features || !e.features[0] || !e.features[0].properties) return;
        const p = e.features[0].properties;
        const meta = (item.meta && item.meta() && item.meta()[p.code]) || p;
        const code = meta.code || p.code;
        if (item.layer === 'kingpark-lots-extrusion' && projectInventory?.getLot(code)) {
          focusPortalUnit({ code, project: 'kingpark', properties: meta });
          return;
        }
        if (item.layer === 'kingpark-lots-extrusion') projectInventory?.select(null);
        const priceStr = meta.price ? `${meta.price} tỷ VNĐ` : 'Liên hệ';
        const stStr = meta.status === 'available' ? 'Đang mở bán' : (meta.status === 'locked' ? 'Đang khóa' : (meta.status === 'deposited' ? 'Đã cọc' : 'Đã bán'));
        showInspector({
          type: item.type,
          code, amount: Number(meta.price || 0) * 1e9, baseStatus: meta.status,
          title: `Mã Lô: ${code}`,
          area: `${meta.area || p.area || 0} m² · ${meta.kind || p.kind || 'Biệt thự'}`,
          desc: `Phân khu: <strong>${meta.zone || p.zone || 'Khu đô thị'}</strong><br>Trạng thái: <strong data-detail-status>${stStr}</strong><br><span data-detail-label>Giá tham khảo</span>: <strong data-detail-price>${priceStr}</strong><br><br><a href="${item.url}" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">${item.btnText}</a>`,
          bbox: null,
          center: meta.center,
          zoom: 18.2
        });
      });
    });

    // Magnolia Tower floors & units interactions
    const magLayers = ['magnolia-portal-floors', 'magnolia-portal-units'];
    magLayers.forEach(l => {
      map.on('mousemove', l, (e) => {
        if (!e.features || !e.features[0] || !e.features[0].properties) return;
        map.getCanvas().style.cursor = 'pointer';
        const p = e.features[0].properties;
        const code = p.code || ('Tầng ' + (p.f || p.floorNum || ''));
        const st = p.status || 'available';
        const info = `Căn hộ hạng sang · Tầng ${p.f || p.floorNum || ''} · ${p.areaNet || p.area || 68.5} m²`;
        let price = 'Giá: Liên hệ';
        try {
          const pr = typeof p.prices === 'string' ? JSON.parse(p.prices) : p.prices;
          if (pr && pr.price_tts) price = `Giá: ${(pr.price_tts / 1e9).toFixed(2)} tỷ VNĐ`;
        } catch {}
        showTooltip(e.point, code, st, info, price);
      });

      map.on('mouseleave', l, hideTooltip);

      map.on('click', l, (e) => {
        if (!e.features || !e.features[0] || !e.features[0].properties) return;
        const p = e.features[0].properties;
        const code = p.code || ('Tầng ' + (p.f || p.floorNum || ''));
        let price = 'Liên hệ';
        try {
          const pr = typeof p.prices === 'string' ? JSON.parse(p.prices) : p.prices;
          if (pr && pr.price_tts) price = `${(pr.price_tts / 1e9).toFixed(2)} tỷ VNĐ`;
        } catch {}
        showInspector({
          type: 'The Magnolia',
          code: p.code, baseStatus: p.status,
          title: `Căn Hộ ${code}`,
          area: `${p.areaNet || p.area || 68.5} m² · ${p.unitTypeLabel || p.unitType || 'Căn hộ'}`,
          desc: `Tòa tháp biểu tượng M ven sông Hồng & sông Đuống.<br>Tầng: <strong>${p.f || p.floorNum || ''}</strong><br><span data-detail-label>Giá VAT</span>: <strong data-detail-price>${price}</strong><br><br><a href="the_magnolia.html" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">🏙️ Mở Sa Bàn 3D The Magnolia</a>`,
          bbox: null,
          center: [105.87022, 21.05935],
          zoom: 18.2
        });
      });
    });
  }

  // Inspector card controller
  const inspectorCard = document.getElementById('inspectorCard');
  function showInspector(info) {
    if (!inspectorCard) return;
    document.getElementById('inspectorType').textContent = info.type;
    document.getElementById('inspectorTitle').textContent = info.title;
    document.getElementById('inspectorArea').textContent = info.area;
    document.getElementById('inspectorStatus').textContent = info.status || 'Xem chi tiết';
    document.getElementById('inspectorDesc').innerHTML = info.desc;

    inspectorCard.classList.add('active');
    window.ProjectInventory?.bindDetails(inspectorCard, info.code, {
      price: '[data-detail-price]', label: '[data-detail-label]',
      status: '#inspectorStatus, [data-detail-status]', amount: info.amount, baseStatus: info.baseStatus
    });

    const flyBtn = document.getElementById('inspectorFlyBtn');
    if (flyBtn) {
      flyBtn.onclick = () => {
        if (info.bbox) {
          map.fitBounds(info.bbox, { padding: 60, pitch: 55, duration: 1600 });
        } else if (info.center) {
          map.flyTo({ center: info.center, zoom: info.zoom || 18, pitch: info.pitch || 55, duration: 1400 });
        }
      };
    }
  }

  const closeInspectorBtn = document.getElementById('closeInspectorBtn');
  if (closeInspectorBtn) {
    closeInspectorBtn.onclick = () => {
      inspectorCard.classList.remove('active');
      projectInventory?.select(null);
      window.ProjectInventory?.bindDetails(null);
    };
  }

  // Masteri Grand Coast Portal Layers & Controls
  function setupMasteriGrandCoastLayers() {
    const MGC = window.MGC_DATA;
    const Engine = window.MGC3DEngine;
    if (!MGC) return;
    const vis = currentProject === 'mgc' ? 'visible' : 'none';

    if (!map.getSource('mgc-portal-ground-src')) {
      map.addSource('mgc-portal-ground-src', {
        type: 'image',
        url: MGC.groundDataUrl,
        coordinates: MGC.groundCoords
      });
    }
    if (!map.getLayer('mgc-portal-ground')) {
      map.addLayer({
        id: 'mgc-portal-ground',
        type: 'raster',
        source: 'mgc-portal-ground-src',
        layout: { visibility: vis },
        paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 0 }
      });
    }

    if (!map.getSource('mgc-portal-context-src')) {
      map.addSource('mgc-portal-context-src', {
        type: 'geojson',
        data: MGC.contextGeo || { type: 'FeatureCollection', features: [] }
      });
    }
    if (!map.getLayer('mgc-portal-context')) {
      map.addLayer({
        id: 'mgc-portal-context',
        type: 'fill-extrusion',
        source: 'mgc-portal-context-src',
        filter: ['==', ['get', 'kind'], 'bldg'],
        layout: { visibility: vis },
        paint: {
          'fill-extrusion-color': ['coalesce', ['get', 'c'], '#d8cfc2'],
          'fill-extrusion-height': ['coalesce', ['get', 'h'], 18],
          'fill-extrusion-base': ['coalesce', ['get', 'min_h'], 0],
          'fill-extrusion-opacity': 0.78
        }
      });
    }

    if (!map.getSource('mgc-portal-floors-src')) {
      map.addSource('mgc-portal-floors-src', {
        type: 'geojson',
        data: MGC.allFloorsGeo
      });
    }
    if (!map.getLayer('mgc-portal-floors')) {
      map.addLayer({
        id: 'mgc-portal-floors',
        type: 'fill-extrusion',
        source: 'mgc-portal-floors-src',
        layout: { visibility: vis },
        paint: {
          'fill-extrusion-color': ['get', 'gc'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-opacity': 0.94
        }
      });
    }

    if (Engine && MGC.config && MGC.config.tower3d) {
      const t3d = MGC.config.tower3d;
      if (!map.getLayer('gh-t3-wavepark')) {
        mgcWaveParkLayer = Engine.createWaveParkLayer(t3d.wavePark, MGC.textures);
        if (mgcWaveParkLayer) {
          map.addLayer(mgcWaveParkLayer, 'mgc-portal-floors');
          map.setLayoutProperty('gh-t3-wavepark', 'visibility', vis);
        }
      }
      if (!map.getLayer('gh-t3-facade')) {
        mgcFacadeLayer = Engine.createFacadeLayer(t3d.multi, t3d.facade, MGC.textures);
        if (mgcFacadeLayer) {
          map.addLayer(mgcFacadeLayer);
          map.setLayoutProperty('gh-t3-facade', 'visibility', vis);
        }
      }
    }
  }

  function renderMgcMarkers() {
    mgcMarkers.forEach(m => m.remove());
    mgcMarkers = [];
    const MGC = window.MGC_DATA;
    if (!MGC || !MGC.towerStats) return;

    for (const [key, st] of Object.entries(MGC.towerStats)) {
      if (!st.center) continue;
      const el = document.createElement('div');
      el.className = 'map-project-pin';
      el.style.display = currentProject === 'mgc' ? 'flex' : 'none';
      el.innerHTML = `
        <span class="pin-dot" style="background:#10b981;"></span>
        <span class="pin-name">Tòa ${key} (${st.availCount} căn)</span>
        <span class="pin-arrow">›</span>
      `;
      el.onclick = () => {
        map.easeTo({ center: st.center, zoom: 17.8, pitch: 62, bearing: st.homeBearing || -30, duration: 1200 });
        showInspector({
          type: 'Tháp căn hộ cao cấp · Masteri Grand Coast',
          title: `${st.name} (Mã ${st.code})`,
          area: `27 Tầng · ${st.availCount} căn đang mở bán`,
          desc: `${st.note || 'Tháp căn hộ tầm nhìn trực diện Biển hồ tạo sóng VinWonders Wave Park 18ha.'}<br><br><a href="masteri_grand_coast.html" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">🏙️ Mở Bóc Tách Tầng 3D & View Ban Công</a>`,
          bbox: null
        });
      };
      const marker = new maplibregl.Marker({ element: el }).setLngLat(st.center).addTo(map);
      mgcMarkers.push(marker);
    }
  }

  function initMgcControls() {
    const MGC = window.MGC_DATA;
    if (!MGC) return;

    document.querySelectorAll('#navMGC .zone-chip').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#navMGC .zone-chip').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        const v = btn.getAttribute('data-mgc-view');
        if (v === 'all') {
          map.easeTo({ center: MGC_CAMERA.center, zoom: MGC_CAMERA.zoom, pitch: MGC_CAMERA.pitch, bearing: MGC_CAMERA.bearing, duration: 1400 });
        } else if (v === 'wavepark') {
          map.easeTo({ center: [105.9873, 20.9502], zoom: 17.3, pitch: 64, bearing: 65, duration: 1400 });
        } else if (MGC.towerStats && MGC.towerStats[v]) {
          const st = MGC.towerStats[v];
          map.easeTo({ center: st.center, zoom: 17.8, pitch: 62, bearing: -35, duration: 1200 });
        }
      };
    });

    const grid = document.getElementById('mgcPortalFloorGrid');
    if (grid && MGC.towerStats) {
      grid.innerHTML = Object.entries(MGC.towerStats).map(([k, st]) => `
        <div class="lep-floor-chip" onclick="window.location.href='masteri_grand_coast.html'">
          <span class="fl-num">Tòa ${k} (27T)</span>
          <span class="fl-cnt">${st.availCount} căn trống</span>
        </div>
      `).join('');
    }

    const tFacade = document.getElementById('toggleMgcFacade');
    if (tFacade) {
      tFacade.onchange = (e) => {
        if (mgcFacadeLayer) mgcFacadeLayer.setVisible(e.target.checked);
      };
    }
    const tWave = document.getElementById('toggleMgcWavePark');
    if (tWave) {
      tWave.onchange = (e) => {
        if (map.getLayer('gh-t3-wavepark')) {
          map.setLayoutProperty('gh-t3-wavepark', 'visibility', e.target.checked ? 'visible' : 'none');
        }
      };
    }
    const tGround = document.getElementById('toggleMgcGround');
    if (tGround) {
      tGround.onchange = (e) => {
        if (map.getLayer('mgc-portal-ground')) {
          map.setLayoutProperty('mgc-portal-ground', 'visibility', e.target.checked ? 'visible' : 'none');
        }
      };
    }
  }

  // The Parkland Portal Layers & Controls
  function setupParklandLayers() {
    const PK = window.PARKLAND_DATA;
    const PkEngine = window.Parkland3DEngine;
    if (!PK) return;
    const vis = currentProject === 'parkland' ? 'visible' : 'none';

    for (const g of (PK.config && PK.config.groundTiles) || []) {
      const srcId = g.id + '-src';
      if (!map.getSource(srcId)) {
        map.addSource(srcId, {
          type: 'image',
          url: g.url,
          coordinates: g.coordinates
        });
      }
      if (!map.getLayer(g.id)) {
        map.addLayer({
          id: g.id,
          type: 'raster',
          source: srcId,
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 0 }
        });
      }
    }

    if (!map.getSource('parkland-portal-floors-src')) {
      map.addSource('parkland-portal-floors-src', {
        type: 'geojson',
        data: PK.allFloorsGeo
      });
    }
    if (!map.getLayer('parkland-portal-floors')) {
      map.addLayer({
        id: 'parkland-portal-floors',
        type: 'fill-extrusion',
        source: 'parkland-portal-floors-src',
        layout: { visibility: vis },
        paint: {
          'fill-extrusion-color': ['get', 'gc'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-opacity': 0.94
        }
      });
    }

    if (PkEngine && PK.config && PK.config.tower3d && !map.getLayer('gh-pk-facade')) {
      const t3d = PK.config.tower3d;
      parklandFacadeLayer = PkEngine.createFacadeLayer(t3d.multi, t3d.facade, PK.textures);
      if (parklandFacadeLayer) {
        parklandFacadeLayer.id = 'gh-pk-facade';
        map.addLayer(parklandFacadeLayer);
        map.setLayoutProperty('gh-pk-facade', 'visibility', vis);
      }
    }
  }

  
  // ==========================================
  // THE CITYON & ALLUVIA LAYERS & MARKERS
  // ==========================================
  function setupCityOnLayers() {
    const CT = window.CITYON_DATA;
    if (!CT) return;
    const vis = currentProject === 'cityon' ? 'visible' : 'none';

    // 1. Ground overlay
    if (!map.getSource('cityon-ground-src') && CT.textures && CT.textures.ground) {
      map.addSource('cityon-ground-src', {
        type: 'image',
        url: CT.textures.ground,
        coordinates: [
          [105.976865, 20.963285],
          [105.982125, 20.963285],
          [105.982125, 20.958433],
          [105.976865, 20.958433]
        ]
      });
      if (!map.getLayer('cityon-ground')) {
        map.addLayer({
          id: 'cityon-ground',
          type: 'raster',
          source: 'cityon-ground-src',
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.95 }
        });
      }
    }

    // 2. Floors GeoJSON
    if (!map.getSource('cityon-floors-src') && CT.allFloorsGeo) {
      map.addSource('cityon-floors-src', {
        type: 'geojson',
        data: CT.allFloorsGeo
      });
      if (!map.getLayer('cityon-portal-floors')) {
        map.addLayer({
          id: 'cityon-portal-floors',
          type: 'fill-extrusion',
          source: 'cityon-floors-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'gc'],
            'fill-extrusion-base': ['get', 'base'],
            'fill-extrusion-height': ['get', 'top'],
            'fill-extrusion-opacity': 0.94
          }
        });
      }
    }

    // 3. 3D Facade Shader
    if (window.CityonEngine && CT.config && CT.config.tower3d && !map.getLayer('gh-cityon-facade')) {
      const t3d = CT.config.tower3d;
      cityonFacadeLayer = window.CityonEngine.createFacadeLayer(t3d.multi, t3d.facade, CT.textures);
      if (cityonFacadeLayer) {
        cityonFacadeLayer.id = 'gh-cityon-facade';
        map.addLayer(cityonFacadeLayer);
        map.setLayoutProperty('gh-cityon-facade', 'visibility', vis);
      }
    }
  }

  function renderCityOnMarkers() {
    cityonMarkers.forEach(m => m.remove());
    cityonMarkers = [];
    const CT = window.CITYON_DATA;
    if (!CT || !CT.towerStats) return;

    for (const [key, st] of Object.entries(CT.towerStats)) {
      if (!st.center) continue;
      const el = document.createElement('div');
      el.className = 'map-project-pin';
      el.style.display = currentProject === 'cityon' ? 'flex' : 'none';
      el.innerHTML = `
        <span class="pin-dot" style="background:#f59e0b;"></span>
        <span class="pin-name">Tháp ${key} (35T · ${st.availCount || 601} căn)</span>
        <span class="pin-arrow">›</span>
      `;
      el.onclick = () => {
        map.easeTo({ center: st.center, zoom: 17.5, pitch: 60, bearing: 32, duration: 1200 });
        showInspector({
          type: 'The CityOn · Imperia Ocean City',
          title: `Tháp ${key} (35 Tầng · 601 Căn Hộ)`,
          area: 'Căn hộ công viên thông minh · Duplex & Penthouse',
          desc: 'Tọa lạc tâm điểm Ocean Park 1, liên kế trực tiếp cụm trường học liên cấp và công viên.<br><br><a href="the_cityon.html" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">🏙️ Mở Sa Bàn 3D Cắt Tầng & Bảng Hàng</a>',
          bbox: null
        });
      };
      const marker = new maplibregl.Marker({ element: el }).setLngLat(st.center).addTo(map);
      cityonMarkers.push(marker);
    }
  }

  
  // ==========================================
  // VINHOMES GLOBAL GATE LAYERS & MARKERS
  // ==========================================
  
  // ==========================================
  // VINHOMES GREEN PARADISE (CẦN GIỜ) LAYERS
  // ==========================================
  function setupVgpLayers() {
    const GP = window.VGP_CONFIG;
    if (!GP) return;
    const vis = currentProject === 'vgp' ? 'visible' : 'none';

    if (!map.getSource('vgp-ground-src') && GP.overlay) {
      map.addSource('vgp-ground-src', {
        type: 'image',
        url: GP.overlay.ground,
        coordinates: GP.overlay.corners
      });
      if (!map.getLayer('vgp-ground-layer')) {
        map.addLayer({
          id: 'vgp-ground-layer',
          type: 'raster',
          source: 'vgp-ground-src',
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.96 }
        });
      }
    }

    if (!map.getSource('vgp-tiles-src') && GP.overlay && GP.overlay.tiles) {
      map.addSource('vgp-tiles-src', {
        type: 'raster',
        tiles: [GP.overlay.tiles],
        tileSize: 256,
        minzoom: 13,
        maxzoom: 18
      });
      if (!map.getLayer('vgp-tiles-layer')) {
        map.addLayer({
          id: 'vgp-tiles-layer',
          type: 'raster',
          source: 'vgp-tiles-src',
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.95 }
        });
      }
    }

    if (!map.getSource('vgp-wards-src') && window.VGP_WARDS_GEOJSON) {
      map.addSource('vgp-wards-src', {
        type: 'geojson',
        data: window.VGP_WARDS_GEOJSON
      });
      if (!map.getLayer('vgp-wards-line')) {
        map.addLayer({
          id: 'vgp-wards-line',
          type: 'line',
          source: 'vgp-wards-src',
          layout: { visibility: vis },
          paint: { 'line-color': '#64748b', 'line-width': 1.2, 'line-dasharray': [4, 3] }
        });
      }
    }

    if (!map.getSource('vgp-zones-src') && window.VGP_ZONES_GEOJSON) {
      map.addSource('vgp-zones-src', {
        type: 'geojson',
        data: window.VGP_ZONES_GEOJSON
      });
      if (!map.getLayer('vgp-zone-fill')) {
        map.addLayer({
          id: 'vgp-zone-fill',
          type: 'fill',
          source: 'vgp-zones-src',
          layout: { visibility: vis },
          paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.06 }
        });
      }
      if (!map.getLayer('vgp-zone-line')) {
        map.addLayer({
          id: 'vgp-zone-line',
          type: 'line',
          source: 'vgp-zones-src',
          layout: { visibility: vis },
          paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [4, 2] }
        });
      }
    }

    if (!map.getSource('vgp-blocks-src') && window.VGP_BLOCKS_GEOJSON) {
      map.addSource('vgp-blocks-src', {
        type: 'geojson',
        data: window.VGP_BLOCKS_GEOJSON
      });
      if (!map.getLayer('vgp-blocks-3d')) {
        map.addLayer({
          id: 'vgp-blocks-3d',
          type: 'fill-extrusion',
          source: 'vgp-blocks-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'c'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': 0.92
          }
        });
      }
    }

    if (!map.getSource('vgp-lots-src') && window.VGP_LOTS_3D) {
      map.addSource('vgp-lots-src', {
        type: 'geojson',
        data: window.VGP_LOTS_3D
      });
      if (!map.getLayer('vgp-lots-extrusion')) {
        map.addLayer({
          id: 'vgp-lots-extrusion',
          type: 'fill-extrusion',
          source: 'vgp-lots-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': window.Ghub3DRealism && window.THREE ? 0.015 : 0.94
          }
        });
      }
      if (window.Ghub3DRealism && window.THREE && !map.getLayer('vgp-houses-3d')) {
        const vgpTrees = Array.isArray(window.VGP_TREES) ? window.VGP_TREES : [];
        vgpHouseLayer = window.Ghub3DRealism.createLowRiseRealismLayer({
          id: 'vgp-houses-3d',
          geo: {
            lotFeatures: window.VGP_LOTS_3D.features,
            zones: Object.entries(window.VGP_ZONES || {}).map(([k, v]) => ({ key: k, ...v })),
            trees: {
              list: vgpTrees.filter((_, i) => i % 4 === 0),
              palms: vgpTrees.filter((_, i) => i % 15 === 1),
              flowers: vgpTrees.filter((_, i) => i % 23 === 2)
            },
            landmarks: [
              { type: 'waves', name: 'Nhà hát Sóng Xanh – Blue Waves Theatre', c: [106.9355977, 10.3807848], h: 42, w: 395, d: 175, a: 33.3 }
            ]
          },
          center: GP.center
        });
        if (vgpHouseLayer) {
          map.addLayer(vgpHouseLayer);
          map.setLayoutProperty('vgp-houses-3d', 'visibility', vis);
          vgpHouseLayer.setVisible(is3D && vis === 'visible');
        }
      }
      if (window.addLot2DBoundaries && window.VGP_LOTS_2D) {
        window.addLot2DBoundaries(map, 'vgp', window.VGP_LOTS_2D, 'vgp-lots-extrusion', vis);
      }
      if (window.addLandscapeTreesLayer && window.VGP_TREES) {
        window.addLandscapeTreesLayer(map, 'vgp', window.VGP_TREES, 'vgp-lots-extrusion', (is3D && vgpHouseLayer) ? 'none' : vis);
      }
      if (window.addRoadLabelsLayer && window.VGP_ROAD_LABELS) {
        window.addRoadLabelsLayer(map, 'vgp', window.VGP_ROAD_LABELS, vis);
      }
      if (window.createLotRoofLabelsLayer && !map.getLayer('vgp-lot-roof-labels')) {
        const lyr = window.createLotRoofLabelsLayer('vgp-lot-roof-labels', GP.center, window.VGP_LOTS_3D.features, window.VGP_LOTS_META, () => is3D);
        map.addLayer(lyr);
        map.setLayoutProperty('vgp-lot-roof-labels', 'visibility', vis);
      }
    }
  }

    function renderVgpMarkers() {
    vgpMarkers.forEach(m => m.remove());
    vgpMarkers = [];

    // 1. Render 7 Official VR 360 Panorama Tour Pins
    const tourData = window.VGP_VIRTUAL_TOUR;
    if (tourData && tourData.scenes) {
      tourData.scenes.forEach(scene => {
        const el = document.createElement('div');
        el.className = 'map-vgp-vr-pin';
        el.style.display = currentProject === 'vgp' ? 'flex' : 'none';
        el.innerHTML = `<span class="vr-icon">🌀</span><span>360° VR · ${scene.title}</span>`;
        el.onclick = (e) => {
          e.stopPropagation();
          map.easeTo({
            center: scene.coords,
            zoom: scene.zoom || 16.5,
            pitch: scene.pitch || 55,
            bearing: -15,
            duration: 1500
          });
          openVgpTourModal(scene.id);
        };
        const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat(scene.coords)
          .addTo(map);
        vgpMarkers.push(marker);
      });
    }

    // 2. Render Project POI Pins
    const pois = window.VGP_POIS_GEOJSON ? window.VGP_POIS_GEOJSON.features : [];
    pois.slice(0, 12).forEach(p => {
      const el = document.createElement('div');
      el.className = 'map-project-pin';
      el.style.display = currentProject === 'vgp' ? 'flex' : 'none';
      const shortName = p.properties.name.split(':')[0].split('với')[0].trim();
      el.innerHTML = `
        <span class="pin-dot" style="background:#10b981;"></span>
        <span class="pin-name">${shortName}</span>
        <span class="pin-arrow">›</span>
      `;
      el.onclick = () => {
        map.easeTo({ center: p.geometry.coordinates, zoom: 15.8, pitch: 58, bearing: -10, duration: 1200 });
        showInspector({
          type: 'Vinhomes Green Paradise · Cần Giờ',
          title: shortName,
          area: 'Siêu đô thị lấn biển 2.870 ha · TP. Hồ Chí Minh',
          desc: `${p.properties.name}<br><br>
            <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">
              <button onclick="openVgpTourModal()" class="glass-btn primary" style="padding:5px 10px; font-size:11.5px;">🌀 Mở Sa Bàn Ảo 360°</button>
              <button onclick="openVgpTvcModal()" class="glass-btn" style="padding:5px 10px; font-size:11.5px; border-color:#ef4444; color:#fca5a5;">🎬 Xem TVC 4K</button>
              <a href="vinhomes_green_paradise.html" class="glass-btn" style="padding:5px 10px; font-size:11.5px; text-decoration:none; color:#6ee7b7;">🌴 Mở Showroom 3D</a>
            </div>`,
          bbox: null
        });
      };
      const marker = new maplibregl.Marker({ element: el }).setLngLat(p.geometry.coordinates).addTo(map);
      vgpMarkers.push(marker);
    });
  }

  // === VGP VIRTUAL TOUR & MODAL CONTROLLERS ===
  let vgpCurrentSceneId = 'scene_VHCG_Pano_01_tongthe';

  function openVgpTourModal(sceneId) {
    const tourData = window.VGP_VIRTUAL_TOUR;
    if (!tourData) return;
    const modal = document.getElementById('vgpModalTour');
    const iframe = document.getElementById('vgpTourIframe');
    const chipsBar = document.getElementById('vgpSceneChipsBar');
    const headerTitle = document.getElementById('vgpTourHeaderTitle');
    if (!modal || !iframe) return;

    if (sceneId) vgpCurrentSceneId = sceneId;
    const scenes = tourData.scenes || [];
    const activeScene = scenes.find(s => s.id === vgpCurrentSceneId) || scenes[0];

    if (headerTitle && activeScene) {
      headerTitle.textContent = `Sa Bàn Ảo 360° · ${activeScene.title}`;
    }

    // Render chips bar
    if (chipsBar) {
      chipsBar.innerHTML = '';
      scenes.forEach(sc => {
        const btn = document.createElement('button');
        btn.className = 'vgp-scene-chip' + (sc.id === vgpCurrentSceneId ? ' active' : '');
        btn.innerHTML = `<img src="${sc.thumb}" alt="${sc.title}" onerror="this.style.display='none'"><span>${sc.title}</span>`;
        btn.onclick = () => {
          vgpCurrentSceneId = sc.id;
          openVgpTourModal(sc.id);
        };
        chipsBar.appendChild(btn);
      });

      // Also add direct button for full official Vinhomes sa ban ao
      const btnFull = document.createElement('button');
      btnFull.className = 'vgp-scene-chip';
      btnFull.style.borderColor = '#06b6d4';
      btnFull.style.color = '#67e8f9';
      btnFull.innerHTML = `<span>🌐 Toàn Bộ Sa Bàn Ảo (vinhomes.vn)</span>`;
      btnFull.onclick = () => {
        if (headerTitle) headerTitle.textContent = 'Sa Bàn Ảo Chính Thức Vinhomes Green Paradise';
        iframe.src = tourData.sabanaoUrl;
        chipsBar.querySelectorAll('.vgp-scene-chip').forEach(b => b.classList.remove('active'));
        btnFull.classList.add('active');
      };
      chipsBar.appendChild(btnFull);
    }

    if (activeScene) {
      iframe.src = activeScene.url;
    } else {
      iframe.src = tourData.sabanaoUrl;
    }

    modal.classList.add('active');
  }

  function closeVgpTourModalDirect() {
    const modal = document.getElementById('vgpModalTour');
    const iframe = document.getElementById('vgpTourIframe');
    if (iframe) iframe.src = '';
    if (modal) modal.classList.remove('active');
  }

  function closeVgpTourModal(e) {
    if (e.target && e.target.id === 'vgpModalTour') {
      closeVgpTourModalDirect();
    }
  }

  function openVgpTvcModal() {
    const tourData = window.VGP_VIRTUAL_TOUR;
    const modal = document.getElementById('vgpModalTvc');
    const iframe = document.getElementById('vgpTvcIframe');
    if (!modal || !iframe || !tourData) return;
    iframe.src = tourData.videoTvc.embedUrl;
    modal.classList.add('active');
  }

  function closeVgpTvcModalDirect() {
    const modal = document.getElementById('vgpModalTvc');
    const iframe = document.getElementById('vgpTvcIframe');
    if (iframe) iframe.src = '';
    if (modal) modal.classList.remove('active');
  }

  function closeVgpTvcModal(e) {
    if (e.target && e.target.id === 'vgpModalTvc') {
      closeVgpTvcModalDirect();
    }
  }

  function openVgpVillaModal() {
    const tourData = window.VGP_VIRTUAL_TOUR;
    const modal = document.getElementById('vgpModalVilla');
    const grid = document.getElementById('vgpVillaGalleryGrid');
    if (!modal || !grid || !tourData) return;

    grid.innerHTML = '';
    (tourData.gallery || []).forEach(item => {
      const card = document.createElement('div');
      card.className = 'vgp-gallery-card';
      card.innerHTML = `
        <img class="vgp-gallery-img" src="${item.url}" alt="${item.title}">
        <div class="vgp-gallery-info">
          <span class="vgp-gallery-cat">${item.category}</span>
          <span class="vgp-gallery-name">${item.title}</span>
          <span class="vgp-gallery-desc">${item.desc}</span>
        </div>
      `;
      grid.appendChild(card);
    });

    (tourData.masterPlans || []).forEach(mp => {
      const card = document.createElement('div');
      card.className = 'vgp-gallery-card';
      card.style.gridColumn = '1 / -1';
      card.innerHTML = `
        <a href="${mp.url}" target="_blank" title="Bấm để xem ảnh gốc độ nét cao">
          <img class="vgp-gallery-img" style="height: 280px; object-fit: contain; background: #020617;" src="${mp.url}" alt="${mp.title}">
        </a>
        <div class="vgp-gallery-info">
          <span class="vgp-gallery-cat" style="color: #f59e0b;">Bản Đồ Quy Hoạch 1/500</span>
          <span class="vgp-gallery-name">${mp.title}</span>
          <span class="vgp-gallery-desc">${mp.subtitle || ''} · <a href="${mp.url}" target="_blank" style="color: #38bdf8;">Xem ảnh gốc kích thước lớn ↗</a></span>
        </div>
      `;
      grid.appendChild(card);
    });

    modal.classList.add('active');
  }

  function closeVgpVillaModalDirect() {
    const modal = document.getElementById('vgpModalVilla');
    if (modal) modal.classList.remove('active');
  }

  function closeVgpVillaModal(e) {
    if (e.target && e.target.id === 'vgpModalVilla') {
      closeVgpVillaModalDirect();
    }
  }

  // Export functions to window
  window.openVgpTourModal = openVgpTourModal;
  window.closeVgpTourModalDirect = closeVgpTourModalDirect;
  window.closeVgpTourModal = closeVgpTourModal;
  window.openVgpTvcModal = openVgpTvcModal;
  window.closeVgpTvcModalDirect = closeVgpTvcModalDirect;
  window.closeVgpTvcModal = closeVgpTvcModal;
  window.openVgpVillaModal = openVgpVillaModal;
  window.closeVgpVillaModalDirect = closeVgpVillaModalDirect;
  window.closeVgpVillaModal = closeVgpVillaModal;

  function initVgpControls() {
    const navVGP = document.getElementById('navVGP');
    if (!navVGP) return;
    navVGP.querySelectorAll('button[data-vgp-view]').forEach(btn => {
      btn.onclick = () => {
        navVGP.querySelectorAll('.zone-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const view = btn.dataset.vgpView;
        if (view === 'all') {
          map.easeTo({ center: VGP_CAMERA.center, zoom: VGP_CAMERA.zoom, pitch: VGP_CAMERA.pitch, bearing: VGP_CAMERA.bearing, duration: 1500 });
        } else if (view === 'vinh-tien') {
          map.easeTo({ center: [106.9250, 10.3880], zoom: 14.8, pitch: 55, bearing: -15, duration: 1500 });
        } else if (view === 'vinh-ngoc') {
          map.easeTo({ center: [106.9560, 10.3880], zoom: 14.8, pitch: 55, bearing: 15, duration: 1500 });
        } else if (view === 'tower108') {
          map.easeTo({ center: [106.9535, 10.3620], zoom: 15.6, pitch: 64, bearing: 45, duration: 1500 });
        } else if (view === 'lagoon') {
          map.easeTo({ center: [106.9434, 10.3801], zoom: 14.8, pitch: 55, bearing: 20, duration: 1500 });
        } else if (view === 'vinwonders') {
          map.easeTo({ center: [106.9152, 10.3780], zoom: 14.8, pitch: 55, bearing: -10, duration: 1500 });
        }
      };
    });
  }

  function setupVggLayers() {
    const VG = window.VGG_CONFIG;
    if (!VG) return;
    const vis = currentProject === 'vgg' ? 'visible' : 'none';

    // 1. Ground overlay
    if (!map.getSource('vgg-ground-src') && VG.overlay) {
      map.addSource('vgg-ground-src', {
        type: 'image',
        url: VG.overlay.ground,
        coordinates: VG.overlay.corners
      });
      if (!map.getLayer('vgg-ground-layer')) {
        map.addLayer({
          id: 'vgg-ground-layer',
          type: 'raster',
          source: 'vgg-ground-src',
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.95 }
        });
      }
    }

    // 2. Wards administrative lines
    if (!map.getSource('vgg-wards-src') && window.VGG_WARDS_GEOJSON) {
      map.addSource('vgg-wards-src', {
        type: 'geojson',
        data: window.VGG_WARDS_GEOJSON
      });
      if (!map.getLayer('vgg-wards-line')) {
        map.addLayer({
          id: 'vgg-wards-line',
          type: 'line',
          source: 'vgg-wards-src',
          layout: { visibility: vis },
          paint: { 'line-color': '#64748b', 'line-width': 1.2, 'line-dasharray': [4, 3] }
        });
      }
    }

    // 3. Zones
    if (!map.getSource('vgg-zones-src') && window.VGG_ZONES_GEOJSON) {
      map.addSource('vgg-zones-src', {
        type: 'geojson',
        data: window.VGG_ZONES_GEOJSON
      });
      if (!map.getLayer('vgg-zone-fill')) {
        map.addLayer({
          id: 'vgg-zone-fill',
          type: 'fill',
          source: 'vgg-zones-src',
          layout: { visibility: vis },
          paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.08 }
        });
      }
      if (!map.getLayer('vgg-zone-line')) {
        map.addLayer({
          id: 'vgg-zone-line',
          type: 'line',
          source: 'vgg-zones-src',
          layout: { visibility: vis },
          paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [4, 2] }
        });
      }
    }

    // 4. 3D Lots Extrusion
    if (!map.getSource('vgg-lots-src') && window.VGG_LOTS_3D) {
      map.addSource('vgg-lots-src', {
        type: 'geojson',
        data: window.VGG_LOTS_3D
      });
      if (!map.getLayer('vgg-lots-extrusion')) {
        map.addLayer({
          id: 'vgg-lots-extrusion',
          type: 'fill-extrusion',
          source: 'vgg-lots-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': window.Ghub3DRealism && window.THREE ? 0.015 : 0.94
          }
        });
      }
      if (window.Ghub3DRealism && window.THREE && !map.getLayer('vgg-houses-3d')) {
        const vggTrees = Array.isArray(window.VGG_TREES) ? window.VGG_TREES : [];
        vggHouseLayer = window.Ghub3DRealism.createLowRiseRealismLayer({
          id: 'vgg-houses-3d',
          geo: {
            lotFeatures: window.VGG_LOTS_3D.features,
            zones: Object.entries(window.VGG_ZONES || {}).map(([k, v]) => ({ key: k, ...v })),
            trees: {
              list: vggTrees.filter((_, i) => i % 11 !== 0),
              flowers: vggTrees.filter((_, i) => i % 11 === 0)
            }
          },
          center: VG.center
        });
        if (vggHouseLayer) {
          map.addLayer(vggHouseLayer);
          map.setLayoutProperty('vgg-houses-3d', 'visibility', vis);
          vggHouseLayer.setVisible(is3D && vis === 'visible');
        }
      }
      if (VG.overlay && VG.overlay.tiles && !map.getSource('vgg-tiles-src')) {
        map.addSource('vgg-tiles-src', {
          type: 'raster',
          tiles: [VG.overlay.tiles],
          tileSize: 128,
          minzoom: 15,
          maxzoom: 21,
          bounds: [105.8512229, 21.0863359, 105.877511, 21.103339]
        });
        map.addLayer({
          id: 'vgg-tiles-layer',
          type: 'raster',
          source: 'vgg-tiles-src',
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 0 }
        }, 'vgg-wards-line');
      }
      if (window.addLot2DBoundaries && window.VGG_LOTS_2D) {
        window.addLot2DBoundaries(map, 'vgg', window.VGG_LOTS_2D, 'vgg-lots-extrusion', vis);
      }
      if (window.addLandscapeTreesLayer && window.VGG_TREES) {
        window.addLandscapeTreesLayer(map, 'vgg', window.VGG_TREES, 'vgg-lots-extrusion', (is3D && vggHouseLayer) ? 'none' : vis);
      }
      if (window.addRoadLabelsLayer && window.VGG_ROAD_LABELS) {
        window.addRoadLabelsLayer(map, 'vgg', window.VGG_ROAD_LABELS, vis);
      }
      if (window.createLotRoofLabelsLayer && !map.getLayer('vgg-lot-roof-labels')) {
        const lyr = window.createLotRoofLabelsLayer('vgg-lot-roof-labels', VG.center, window.VGG_LOTS_3D.features, window.VGG_LOTS_META, () => is3D);
        map.addLayer(lyr);
        map.setLayoutProperty('vgg-lot-roof-labels', 'visibility', vis);
      }
    }
  }

  function renderVggMarkers() {
    vggMarkers.forEach(m => m.remove());
    vggMarkers = [];
    const pois = window.VGG_POIS_GEOJSON ? window.VGG_POIS_GEOJSON.features : [];
    pois.forEach(p => {
      const el = document.createElement('div');
      el.className = 'map-project-pin';
      el.style.display = currentProject === 'vgg' ? 'flex' : 'none';
      el.innerHTML = `
        <span class="pin-dot" style="background:#3b82f6;"></span>
        <span class="pin-name">${p.properties.name.split('(')[0].trim()}</span>
        <span class="pin-arrow">›</span>
      `;
      el.onclick = () => {
        map.easeTo({ center: p.geometry.coordinates, zoom: 16.8, pitch: 58, bearing: -15, duration: 1200 });
        showInspector({
          type: 'Vinhomes Global Gate · Cổ Loa',
          title: p.properties.name,
          area: 'Biểu tượng kinh tế, triển lãm & ngoại giao mới',
          desc: `${p.properties.desc}<br><br><a href="vinhomes_global_gate.html" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">🌐 Mở Sa Bàn 3D 4.838 Lô Biệt Thự</a>`,
          bbox: null
        });
      };
      const marker = new maplibregl.Marker({ element: el }).setLngLat(p.geometry.coordinates).addTo(map);
      vggMarkers.push(marker);
    });
  }

  function initVggControls() {
    const navVGG = document.getElementById('navVGG');
    if (!navVGG) return;
    navVGG.querySelectorAll('button[data-vgg-view]').forEach(btn => {
      btn.onclick = () => {
        navVGG.querySelectorAll('.zone-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const view = btn.dataset.vggView;
        if (view === 'all') {
          map.easeTo({ center: VGG_CAMERA.center, zoom: VGG_CAMERA.zoom, pitch: VGG_CAMERA.pitch, bearing: VGG_CAMERA.bearing, duration: 1500 });
        } else if (view === 'tinh-hoa') {
          map.easeTo({ center: [105.8560, 21.0920], zoom: 16.0, pitch: 55, bearing: -15, duration: 1500 });
        } else if (view === 'thinh-vuong') {
          map.easeTo({ center: [105.8625, 21.0965], zoom: 16.0, pitch: 52, bearing: -10, duration: 1500 });
        } else if (view === 'cat-tuong') {
          map.easeTo({ center: [105.8690, 21.0940], zoom: 16.0, pitch: 52, bearing: -5, duration: 1500 });
        } else if (view === 'expo') {
          map.easeTo({ center: [105.8675, 21.0995], zoom: 16.5, pitch: 60, bearing: -20, duration: 1500 });
        } else if (view === 'lake') {
          map.easeTo({ center: [105.8610, 21.0925], zoom: 16.5, pitch: 55, bearing: -10, duration: 1500 });
        }
      };
    });
  }

  function setupAlluviaLayers() {
    const AL = window.ALLUVIA_CONFIG;
    if (!AL) return;
    const vis = currentProject === 'alluvia' ? 'visible' : 'none';

    // 1. Ground overlay
    if (!map.getSource('alluvia-ground-src') && AL.overlay) {
      map.addSource('alluvia-ground-src', {
        type: 'image',
        url: AL.overlay.ground,
        coordinates: AL.overlay.corners
      });
      if (!map.getLayer('alluvia-ground-layer')) {
        map.addLayer({
          id: 'alluvia-ground-layer',
          type: 'raster',
          source: 'alluvia-ground-src',
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.95 }
        });
      }
    }

    // 2. Zones
    if (!map.getSource('alluvia-zones-src') && window.ALLUVIA_ZONES_GEOJSON) {
      map.addSource('alluvia-zones-src', {
        type: 'geojson',
        data: window.ALLUVIA_ZONES_GEOJSON
      });
      if (!map.getLayer('alluvia-zone-fill')) {
        map.addLayer({
          id: 'alluvia-zone-fill',
          type: 'fill',
          source: 'alluvia-zones-src',
          layout: { visibility: vis },
          paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.08 }
        });
      }
      if (!map.getLayer('alluvia-zone-line')) {
        map.addLayer({
          id: 'alluvia-zone-line',
          type: 'line',
          source: 'alluvia-zones-src',
          layout: { visibility: vis },
          paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [3, 2] }
        });
      }
    }

    // 3. 32 Landmarks 3D
    if (!map.getSource('alluvia-landmarks-src') && window.ALLUVIA_LANDMARKS_GEOJSON) {
      map.addSource('alluvia-landmarks-src', {
        type: 'geojson',
        data: window.ALLUVIA_LANDMARKS_GEOJSON
      });
      if (!map.getLayer('alluvia-landmarks-3d')) {
        map.addLayer({
          id: 'alluvia-landmarks-3d',
          type: 'fill-extrusion',
          source: 'alluvia-landmarks-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'c'],
            'fill-extrusion-base': ['get', 'b'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': 0.95
          }
        });
      }
    }

    // 4. 719 Lots 3D
    if (!map.getSource('alluvia-lots-src') && window.ALLUVIA_LOTS_3D) {
      map.addSource('alluvia-lots-src', {
        type: 'geojson',
        data: window.ALLUVIA_LOTS_3D
      });
      if (!map.getLayer('alluvia-lots-extrusion')) {
        map.addLayer({
          id: 'alluvia-lots-extrusion',
          type: 'fill-extrusion',
          source: 'alluvia-lots-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': window.Ghub3DRealism && window.THREE ? 0.015 : 0.94
          }
        });
      }
      if (window.Ghub3DRealism && window.THREE && !map.getLayer('alluvia-houses-3d')) {
        const allTrees = Array.isArray(window.ALLUVIA_TREES) ? window.ALLUVIA_TREES : [];
        alluviaHouseLayer = window.Ghub3DRealism.createLowRiseRealismLayer({
          id: 'alluvia-houses-3d',
          geo: {
            lotFeatures: window.ALLUVIA_LOTS_3D.features,
            zones: Object.entries(window.ALLUVIA_ZONES || {}).map(([k, v]) => ({ key: k, ...v })),
            trees: {
              list: allTrees.filter((_, i) => i % 9 !== 0),
              flowers: allTrees.filter((_, i) => i % 9 === 0)
            }
          },
          center: AL.center
        });
        if (alluviaHouseLayer) {
          map.addLayer(alluviaHouseLayer);
          map.setLayoutProperty('alluvia-houses-3d', 'visibility', vis);
          alluviaHouseLayer.setVisible(is3D && vis === 'visible');
        }
      }
      if (AL.overlay && AL.overlay.tiles && !map.getSource('alluvia-tiles-src')) {
        map.addSource('alluvia-tiles-src', {
          type: 'raster',
          tiles: [AL.overlay.tiles],
          tileSize: 128,
          minzoom: 15,
          maxzoom: 20,
          bounds: [105.9147733, 20.9376045, 105.9268819, 20.9467523]
        });
        map.addLayer({
          id: 'alluvia-tiles-layer',
          type: 'raster',
          source: 'alluvia-tiles-src',
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 0 }
        }, 'alluvia-zone-fill');
      }
      if (window.addLot2DBoundaries && window.ALLUVIA_LOTS_2D) {
        window.addLot2DBoundaries(map, 'alluvia', window.ALLUVIA_LOTS_2D, 'alluvia-lots-extrusion', vis);
      }
      if (window.addLandscapeTreesLayer && window.ALLUVIA_TREES) {
        window.addLandscapeTreesLayer(map, 'alluvia', window.ALLUVIA_TREES, 'alluvia-lots-extrusion', (is3D && alluviaHouseLayer) ? 'none' : vis);
      }
      if (window.createLotRoofLabelsLayer && !map.getLayer('alluvia-lot-roof-labels')) {
        const lyr = window.createLotRoofLabelsLayer('alluvia-lot-roof-labels', AL.center, window.ALLUVIA_LOTS_3D.features, window.ALLUVIA_LOTS_META, () => is3D);
        map.addLayer(lyr);
        map.setLayoutProperty('alluvia-lot-roof-labels', 'visibility', vis);
      }
    }
  }

  function renderAlluviaMarkers() {
    alluviaMarkers.forEach(m => m.remove());
    alluviaMarkers = [];
    const pois = window.ALLUVIA_POIS_GEOJSON ? window.ALLUVIA_POIS_GEOJSON.features : [];
    pois.forEach(p => {
      const el = document.createElement('div');
      el.className = 'map-project-pin';
      el.style.display = currentProject === 'alluvia' ? 'flex' : 'none';
      el.innerHTML = `
        <span class="pin-dot" style="background:#14b8a6;"></span>
        <span class="pin-name">${p.properties.name.split('·')[0].trim()}</span>
        <span class="pin-arrow">›</span>
      `;
      el.onclick = () => {
        map.easeTo({ center: p.geometry.coordinates, zoom: 17.5, pitch: 55, bearing: -15, duration: 1200 });
        showInspector({
          type: 'Alluvia City · Phân khu Alluvia Onsen',
          title: p.properties.name,
          area: 'Hệ sinh thái khoáng nóng & tiện ích thượng lưu',
          desc: 'Quần thể biệt thự khoáng nóng tự nhiên bên sông Hồng.<br><br><a href="alluvia_city.html" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">♨️ Mở Sa Bàn 3D 719 Lô Biệt Thự</a>',
          bbox: null
        });
      };
      const marker = new maplibregl.Marker({ element: el }).setLngLat(p.geometry.coordinates).addTo(map);
      alluviaMarkers.push(marker);
    });
  }

  function initCityOnControls() {
    const navCityOn = document.getElementById('navCityOn');
    if (!navCityOn) return;
    navCityOn.querySelectorAll('button[data-cityon-view]').forEach(btn => {
      btn.onclick = () => {
        navCityOn.querySelectorAll('.zone-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const view = btn.dataset.cityonView;
        if (view === 'all') {
          map.easeTo({ center: CITYON_CAMERA.center, zoom: CITYON_CAMERA.zoom, pitch: CITYON_CAMERA.pitch, bearing: CITYON_CAMERA.bearing, duration: 1500 });
        } else if (view === 'A2') {
          map.easeTo({ center: [105.979495, 20.960859], zoom: 18.0, pitch: 62, bearing: 35, duration: 1500 });
        } else if (view === 'school') {
          map.easeTo({ center: [105.9782, 20.9615], zoom: 17.8, pitch: 50, bearing: 15, duration: 1500 });
        } else if (view === 'plaza') {
          map.easeTo({ center: [105.9805, 20.9600], zoom: 17.8, pitch: 55, bearing: 45, duration: 1500 });
        }
      };
    });
  }

  function initAlluviaControls() {
    const navAlluvia = document.getElementById('navAlluvia');
    if (!navAlluvia) return;
    navAlluvia.querySelectorAll('button[data-alluvia-view]').forEach(btn => {
      btn.onclick = () => {
        navAlluvia.querySelectorAll('.zone-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const view = btn.dataset.alluviaView;
        if (view === 'all') {
          map.easeTo({ center: ALLUVIA_CAMERA.center, zoom: ALLUVIA_CAMERA.zoom, pitch: ALLUVIA_CAMERA.pitch, bearing: ALLUVIA_CAMERA.bearing, duration: 1500 });
        } else if (view === 'tk1') {
          map.easeTo({ center: [105.9172, 20.9412], zoom: 17.0, pitch: 55, bearing: -20, duration: 1500 });
        } else if (view === 'tk2') {
          map.easeTo({ center: [105.9225, 20.9430], zoom: 17.0, pitch: 52, bearing: -10, duration: 1500 });
        } else if (view === 'onsen-villas') {
          map.easeTo({ center: [105.9210, 20.9405], zoom: 17.2, pitch: 58, bearing: -15, duration: 1500 });
        } else if (view === 'tk5') {
          map.easeTo({ center: [105.9185, 20.9390], zoom: 17.0, pitch: 52, bearing: -5, duration: 1500 });
        } else if (view === 'hotel') {
          map.easeTo({ center: [105.9198, 20.9388], zoom: 17.8, pitch: 62, bearing: -25, duration: 1500 });
        }
      };
    });
  }

  function renderParklandMarkers() {
    parklandMarkers.forEach(m => m.remove());
    parklandMarkers = [];
    const PK = window.PARKLAND_DATA;
    if (!PK || !PK.towerStats) return;

    for (const [key, st] of Object.entries(PK.towerStats)) {
      if (!st.center) continue;
      const el = document.createElement('div');
      el.className = 'map-project-pin';
      el.style.display = currentProject === 'parkland' ? 'flex' : 'none';
      const dotColor = st.subdivisionCode === 'spring' ? '#10b981' : (st.subdivisionCode === 'forest' ? '#059669' : '#d97706');
      el.innerHTML = `
        <span class="pin-dot" style="background:${dotColor};"></span>
        <span class="pin-name">Tòa ${key} (${st.availCount} căn)</span>
        <span class="pin-arrow">›</span>
      `;
      el.onclick = () => {
        map.easeTo({ center: st.center, zoom: 17.7, pitch: 62, bearing: st.homeBearing || 35, duration: 1200 });
        showInspector({
          type: `${st.subdivision || 'The Parkland'} · Imperia Ocean City`,
          title: `${st.name} (Phân khu ${st.subdivision || ''})`,
          area: `35 Tầng · ${st.availCount} căn đang mở bán`,
          desc: `${st.note || 'Tháp căn hộ cao cấp tầm nhìn Công viên trung tâm 3,6ha.'}<br><br><a href="the_parkland.html" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">🏙️ Mở Bóc Tách Tầng 3D & View Ban Công</a>`,
          bbox: null
        });
      };
      const marker = new maplibregl.Marker({ element: el }).setLngLat(st.center).addTo(map);
      parklandMarkers.push(marker);
    }
  }

  function initParklandControls() {
    const PK = window.PARKLAND_DATA;
    if (!PK) return;

    document.querySelectorAll('#navParkland .zone-chip').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#navParkland .zone-chip').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        const v = btn.getAttribute('data-pk-view');
        if (v === 'all') {
          map.easeTo({ center: PARKLAND_CAMERA.center, zoom: PARKLAND_CAMERA.zoom, pitch: PARKLAND_CAMERA.pitch, bearing: PARKLAND_CAMERA.bearing, duration: 1400 });
        } else if (v === 'spring') {
          map.easeTo({ center: [105.98029, 20.94041], zoom: 17.4, pitch: 62, bearing: 35, duration: 1300 });
        } else if (v === 'forest') {
          map.easeTo({ center: [105.97937, 20.93851], zoom: 17.5, pitch: 62, bearing: 35, duration: 1300 });
        } else if (v === 'prime') {
          map.easeTo({ center: [105.98105, 20.93894], zoom: 17.4, pitch: 62, bearing: 35, duration: 1300 });
        } else if (v === 'park') {
          map.easeTo({ center: [105.98005, 20.93665], zoom: 17.4, pitch: 62, bearing: 35, duration: 1300 });
        } else if (PK.towerStats && PK.towerStats[v]) {
          const st = PK.towerStats[v];
          map.easeTo({ center: st.center, zoom: 17.8, pitch: 62, bearing: st.homeBearing || 35, duration: 1200 });
        }
      };
    });

    const grid = document.getElementById('parklandPortalFloorGrid');
    if (grid && PK.towerStats) {
      grid.innerHTML = Object.entries(PK.towerStats).map(([k, st]) => `
        <div class="lep-floor-chip" onclick="window.location.href='the_parkland.html'">
          <span class="fl-num">Tòa ${k} · ${st.subdivision || ''}</span>
          <span class="fl-cnt">${st.availCount} căn trống</span>
        </div>
      `).join('');
    }

    const tFacade = document.getElementById('toggleParklandFacade');
    if (tFacade) {
      tFacade.onchange = (e) => {
        if (parklandFacadeLayer) parklandFacadeLayer.setVisible(e.target.checked);
      };
    }
    const tGround = document.getElementById('toggleParklandGround');
    if (tGround) {
      tGround.onchange = (e) => {
        const v = e.target.checked ? 'visible' : 'none';
        ['parkland-ground-00', 'parkland-ground-01', 'parkland-ground-10', 'parkland-ground-11'].forEach(id => {
          if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
        });
      };
    }
  }

  function setupMaisonLayers() {
    if (!window.MaisonModel || map.getLayer('maison-portal-model')) return;
    maisonLayer = window.MaisonModel.createLayer({ id: 'maison-portal-model', onError: error => showToast(error.message) });
    map.addLayer(maisonLayer);
  }

  // Map Loaded
  map.on('load', () => {
    styleReady = true;
    window.Ghub3DRealism?.applyGhubAtmosphere?.(map);
    projectInventory = window.ProjectInventory.mount({
      project: currentProject || startupProject, map, toggle: document.getElementById('projectInventoryToggle'), is3D: () => is3D,
      detail: document.getElementById('inspectorCard'),
      focus(code) {
        const entry = window.GHUB_DATA.getInventory(currentProject).find(item => item.code === code);
        if (!entry) return false;
        focusPortalUnit(entry, currentProject !== 'kingpark');
      }
    });
    initHsgControls();
    initLepControls();
    initMgcControls();
    initParklandControls();
    initCityOnControls();
    initAlluviaControls();
    initVggControls();
    initVgpControls();
    initMagnoliaControls();
    initKingParkControls();
    initHvbControls();
    initVhhlControls();
    setupInteractions();
    syncMapMode();
    const firstProject = document.getElementById('projectSelect')?.value || startupProject;
    if (firstProject !== currentProject) switchProject(firstProject);
    else showToast('✨ Bản đồ không gian 3D sẵn sàng! Chọn dự án ở thanh tiêu đề.');
  });

  // Switch Base Style
  function switchBaseStyle(key) {
    if (key === currentStyleKey) return;
    currentStyleKey = key;
    styleReady = false;
    map.once('style.load', () => {
      styleReady = true;
      window.Ghub3DRealism?.applyGhubAtmosphere?.(map);
      const selected = currentProject;
      currentProject = null;
      switchProject(selected);
      showToast(`Đã đổi sang nền: ${key.toUpperCase()}`);
    });
    map.setStyle(BASE_STYLES[key], { diff: false });
  }

  const baseStyleSelect = document.getElementById('baseStyleSelect');
  if (baseStyleSelect) {
    baseStyleSelect.value = 'positron';
    baseStyleSelect.onchange = (e) => {
      switchBaseStyle(e.target.value);
    };
  }

  // Populate Legend Grid
  function populateLegend() {
    const legendGrid = document.getElementById('legendGrid');
    if (!legendGrid) return;
    legendGrid.innerHTML = '';

    kindsData.forEach(k => {
      const item = document.createElement('div');
      item.className = 'legend-item';
      item.innerHTML = `
        <span class="legend-color" style="background-color: ${k.color}"></span>
        <span class="legend-name" title="${k.name}">${k.name}</span>
      `;
      item.onclick = () => {
        toggleKindFilter(k.name, item);
      };
      legendGrid.appendChild(item);
    });
  }

  // Filter Land Use Kind
  function toggleKindFilter(kindName, el) {
    if (activeKindFilter === kindName) {
      activeKindFilter = null;
      document.querySelectorAll('.legend-item').forEach(i => i.classList.remove('dimmed'));
      map.setPaintProperty('gh-zone-fill', 'fill-opacity', 0.05);
      showToast('Đã xóa bộ lọc cơ cấu đất');
    } else {
      activeKindFilter = kindName;
      document.querySelectorAll('.legend-item').forEach(i => {
        if (i !== el) i.classList.add('dimmed');
        else i.classList.remove('dimmed');
      });
      map.setPaintProperty('gh-zone-fill', 'fill-opacity', 0.18);
      showToast(`Đang lọc: ${kindName}`);
    }
  }

  // Zone Ribbon Bar Buttons
  document.querySelectorAll('.zone-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.zone-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');

      const zoneKey = chip.getAttribute('data-zone');
      if (zoneKey === 'all') {
        map.easeTo({
          center: initialCamera.center,
          zoom: initialCamera.zoom,
          bearing: initialCamera.bearing,
          pitch: initialCamera.pitch,
          duration: 1800
        });
        showToast('Toàn cảnh mặt bằng 4 phân khu (10.418 ha)');
      } else {
        const zoneObj = zonesData.find(z => z.key === zoneKey);
        if (zoneObj) {
          if (zoneKey === 'b') {
            map.easeTo({
              center: [105.8175, 20.8265],
              zoom: 14.8,
              pitch: 63,
              bearing: 42,
              duration: 1800
            });
            showToast('Phân khu B (4.212 ha) - Phối cảnh 3D đại đô thị thể thao');
          } else if (zoneObj.bbox) {
            map.fitBounds(zoneObj.bbox, { padding: 60, pitch: 55, bearing: -5, duration: 1600 });
          }
          showInspector({
            type: 'Phân khu',
            title: zoneObj.name,
            area: `${zoneObj.areaHa.toLocaleString()} ha`,
            color: zoneObj.color,
            desc: `Quy mô ${zoneObj.areaHa} ha với vị trí chiến lược thuộc đại đô thị thể thao quốc tế.`,
            bbox: zoneObj.bbox
          });
        }
      }
    });
  });

  // Camera HUD Controls
  const btnTilt3D = document.getElementById('btnTilt3D');
  if (btnTilt3D) {
    btnTilt3D.onclick = () => {
      is3D = !is3D;
      syncMapMode();
      const targetPitch = is3D ? 65 : 0;
      map.easeTo({ pitch: targetPitch, duration: 1000 });
      btnTilt3D.classList.toggle('active', is3D);
      btnTilt3D.querySelector('.label').textContent = is3D ? '3D' : '2D';
      showToast(is3D ? 'Góc nhìn nghiêng 3D (Pitch 65°)' : 'Góc nhìn thẳng 2D (Pitch 0°)');
    };
  }

  const btnOrbit = document.getElementById('btnOrbit');
  if (btnOrbit) {
    btnOrbit.onclick = () => {
      isOrbiting = !isOrbiting;
      btnOrbit.classList.toggle('active', isOrbiting);
      if (isOrbiting) {
        startOrbit();
        showToast('Bật chế độ xoay toàn cảnh 360°');
      } else {
        stopOrbit();
        showToast('Tắt xoay 360°');
      }
    };
  }

  function startOrbit() {
    function animate() {
      if (!isOrbiting) return;
      const currentBearing = map.getBearing();
      map.setBearing(currentBearing + 0.25);
      orbitAnimationId = requestAnimationFrame(animate);
    }
    animate();
  }

  function stopOrbit() {
    if (orbitAnimationId) cancelAnimationFrame(orbitAnimationId);
  }

  const btnResetNorth = document.getElementById('btnResetNorth');
  if (btnResetNorth) {
    btnResetNorth.onclick = () => {
      map.easeTo({ bearing: 0, duration: 800 });
      showToast('Đã quay về hướng Bắc');
    };
  }

  const btnZoomIn = document.getElementById('btnZoomIn');
  if (btnZoomIn) {
    btnZoomIn.onclick = () => map.zoomIn({ duration: 400 });
  }

  const btnZoomOut = document.getElementById('btnZoomOut');
  if (btnZoomOut) {
    btnZoomOut.onclick = () => map.zoomOut({ duration: 400 });
  }

  // Layer Toggles
  const toggleZones = document.getElementById('toggleZones');
  if (toggleZones) {
    toggleZones.onchange = (e) => {
      const vis = e.target.checked ? 'visible' : 'none';
      if (map.getLayer('gh-zone-line')) map.setLayoutProperty('gh-zone-line', 'visibility', vis);
      if (map.getLayer('gh-zone-glow')) map.setLayoutProperty('gh-zone-glow', 'visibility', vis);
      if (map.getLayer('gh-zone-fill')) map.setLayoutProperty('gh-zone-fill', 'visibility', vis);
    };
  }

  const toggleWards = document.getElementById('toggleWards');
  if (toggleWards) {
    toggleWards.onchange = (e) => {
      const vis = e.target.checked ? 'visible' : 'none';
      if (map.getLayer('gh-wards-line')) map.setLayoutProperty('gh-wards-line', 'visibility', vis);
      if (map.getLayer('gh-wards-label')) map.setLayoutProperty('gh-wards-label', 'visibility', vis);
    };
  }

  const toggleRoads = document.getElementById('toggleRoads');
  if (toggleRoads) {
    toggleRoads.onchange = (e) => {
      const vis = e.target.checked ? 'visible' : 'none';
      if (map.getLayer('vh-internal-roads-casing')) map.setLayoutProperty('vh-internal-roads-casing', 'visibility', vis);
      if (map.getLayer('vh-internal-roads-inner')) map.setLayoutProperty('vh-internal-roads-inner', 'visibility', vis);
    };
  }

  const togglePlanLines = document.getElementById('togglePlanLines');
  if (togglePlanLines) {
    togglePlanLines.onchange = (e) => {
      const vis = e.target.checked ? 'visible' : 'none';
      if (map.getLayer('gh-plan-lines-case')) map.setLayoutProperty('gh-plan-lines-case', 'visibility', vis);
      if (map.getLayer('gh-plan-lines-body')) map.setLayoutProperty('gh-plan-lines-body', 'visibility', vis);
      if (map.getLayer('gh-plan-lines-median')) map.setLayoutProperty('gh-plan-lines-median', 'visibility', vis);
    };
  }

  const toggle3DLandmarks = document.getElementById('toggle3DLandmarks');
  if (toggle3DLandmarks) {
    toggle3DLandmarks.onchange = (e) => {
      const vis = e.target.checked ? 'visible' : 'none';
      if (map.getLayer('gh-render-0')) map.setLayoutProperty('gh-render-0', 'visibility', vis);
      if (map.getLayer('gh-render-1')) map.setLayoutProperty('gh-render-1', 'visibility', vis);
      if (map.getLayer('gh-olympic-models')) map.setLayoutProperty('gh-olympic-models', 'visibility', vis);
    };
  }

  const toggle3DHouses = document.getElementById('toggle3DHouses');
  if (toggle3DHouses) {
    toggle3DHouses.onchange = (e) => {
      const vis = e.target.checked ? 'visible' : 'none';
      ['gh-blk-flat', 'gh-3d-highrise-wall', 'gh-3d-highrise-roof', 'gh-3d-houses-wall', 'gh-3d-houses-roof'].forEach(id => {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
      });
      showToast(e.target.checked ? 'Đã bật lớp Nhà 3D & Chung cư Olympic' : 'Đã ẩn lớp Nhà 3D');
    };
  }

  const toggleVinhomesPins = document.getElementById('toggleVinhomesPins');
  if (toggleVinhomesPins) {
    toggleVinhomesPins.onchange = (e) => {
      const show = e.target.checked;
      projectMarkers.forEach(m => {
        m.getElement().style.display = show ? 'flex' : 'none';
      });
      showToast(show ? 'Đã hiển thị các đại đô thị Vinhomes' : 'Đã ẩn ghim đại đô thị Vinhomes');
    };
  }

  async function focusPortalUnit(entry, moveCamera = true) {
    if (currentProject !== entry.project) await switchProject(entry.project);
    if (currentProject !== entry.project) return;
    const p = entry.properties;
    const info = window.GHUB_DATA.projects[entry.project];
    projectInventory?.select(entry.code);
    if (entry.project === 'maison') maisonLayer?.selectFloor(p.tower, p.f, true);
    if (entry.project === 'hsg') {
      selectHsgTower(p.buildingCode === 'HH-A' ? 'L1' : 'L2');
      selectHsgFloor(Number.parseInt(p.floorCode, 10));
    } else if (entry.project === 'lep') {
      selectLepTower(p.buildingCode);
      selectLepFloor(Number.parseInt(p.floorCode, 10), p.buildingCode);
    }
    let center = p.center;
    if (!center && entry.geometry?.coordinates?.[0]?.length) {
      const ring = entry.geometry.coordinates[0];
      center = ring.reduce((sum, point) => [sum[0] + point[0] / ring.length, sum[1] + point[1] / ring.length], [0, 0]);
    }
    if (!center && entry.project === 'lep') {
      const ring = window.LEP_DATA.geojsons?.['floors' + p.buildingCode]?.features[0]?.geometry.coordinates[0];
      if (ring?.length) center = ring.reduce((sum, point) => [sum[0] + point[0] / ring.length, sum[1] + point[1] / ring.length], [0, 0]);
    }
    if (!center) center = entry.project === 'hsg' ? (p.buildingCode === 'HH-A' ? [105.80975, 20.99535] : [105.8107, 20.99588]) : map.getCenter().toArray();
    let prices = {};
    try { prices = typeof p.prices === 'string' ? JSON.parse(p.prices) : p.prices || {}; } catch {}
    const amount = info.lots ? Number(p.price) * 1e9 : Number(prices.price_tts || prices.giaTTS || p.priceFullVAT || p.listedPrice || 0);
    const price = amount > 0 ? `${(amount / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 3 })} tỷ VNĐ` : 'Liên hệ';
    const status = { available: 'Đang mở bán', sold: 'Đã bán', locked: 'Đang khóa', deposited: 'Đã cọc', none: 'Chưa có trong bảng hàng' }[p.cmsStatus || p.status] || 'Liên hệ';
    showInspector({ type: info.title, code: entry.code, amount, baseStatus: p.cmsStatus || p.status, title: `Mã ${info.lots ? 'lô' : 'căn'}: ${entry.code}`,
      area: `${p.area || p.areaNet || p.areaUseable || '—'} m² · ${p.kind || p.unitTypeLabel || p.unitType || 'Căn hộ'}`,
      desc: `${p.f || p.floorCode ? `Tầng: <strong>${escapeHtml(p.f || p.floorCode)}</strong><br>` : ''}Trạng thái: <strong data-detail-status>${status}</strong><br><span data-detail-label>Giá tham khảo</span>: <strong data-detail-price>${price}</strong>${info.url ? `<br><br><a class="glass-btn primary" href="${info.url}">Mở sa bàn & bảng hàng ↗</a>` : ''}`,
      status, center, zoom: info.lots ? 20 : 18.8, pitch: is3D ? (info.lots ? 20 : 55) : 0 });
    selectedUnitMarker?.remove();
    const label = document.createElement('div');
    label.className = 'selected-unit-code';
    label.textContent = entry.code;
    // Project the label at the roof/floor elevation, so it cannot appear on the next lot in a tilted view.
    const height = Number(p.top || p.height || p.h || 0);
    const coordinate = maplibregl.MercatorCoordinate.fromLngLat(center, height);
    const anchorId = 'gh-selected-unit-anchor';
    label.style.position = 'absolute';
    label.style.zIndex = '5';
    label.style.transform = 'translate(-50%, -100%)';
    map.getContainer().appendChild(label);
    map.addLayer({
      id: anchorId, type: 'custom', renderingMode: '3d',
      render(gl, projection) {
        const matrix = projection?.defaultProjectionData?.mainMatrix || projection;
        if (!matrix) return;
        const z = is3D ? coordinate.z : 0;
        const w = matrix[3] * coordinate.x + matrix[7] * coordinate.y + matrix[11] * z + matrix[15];
        label.style.display = w > 0 ? 'block' : 'none';
        if (w <= 0) return;
        const x = matrix[0] * coordinate.x + matrix[4] * coordinate.y + matrix[8] * z + matrix[12];
        const y = matrix[1] * coordinate.x + matrix[5] * coordinate.y + matrix[9] * z + matrix[13];
        const canvas = map.getCanvas();
        label.style.left = `${(x / w + 1) * canvas.clientWidth / 2}px`;
        label.style.top = `${(1 - y / w) * canvas.clientHeight / 2}px`;
      },
      onRemove() { label.remove(); }
    });
    selectedUnitMarker = { remove() { if (map.getLayer(anchorId)) map.removeLayer(anchorId); label.remove(); } };
    if (moveCamera) map.flyTo({ center, zoom: entry.project === 'maison' ? 18.2 : info.lots ? 20 : 18.8, pitch: is3D ? (info.lots ? 20 : 55) : 0, offset: entry.project === 'maison' ? [0, 130] : [0, 0], duration: 1000 });
  }

  // Search every loaded inventory, including the final entries; current project wins ties.
  const searchInput = document.getElementById('searchInput');
  const searchResults = document.getElementById('searchResults');
  if (searchInput && searchResults) {
    searchInput.addEventListener('input', (e) => {
      const val = e.target.value.trim().toLowerCase();
      if (!val) {
        searchResults.classList.remove('active');
        searchResults.innerHTML = '';
        return;
      }

      const results = [];
      for (const entry of window.GHUB_DATA.searchInventory(val, currentProject)) {
        const info = window.GHUB_DATA.projects[entry.project];
        const p = entry.properties;
        results.push({ title: `${info.lots ? 'Lô' : 'Căn'} ${entry.code}`, sub: `${info.title} · ${p.area || p.areaNet || p.areaUseable || '—'} m²`, action: () => focusPortalUnit(entry) });
      }
      const normalizedQuery = window.GHUB_DATA.normalizeCode(val);
      for (const [project, info] of Object.entries(window.GHUB_DATA.projects)) {
        if (window.GHUB_DATA.normalizeCode(info.title).includes(normalizedQuery)) results.push({ title: info.title, sub: 'Mở bản đồ dự án', action: () => switchProject(project) });
      }

      // Hanoi Seasons Garden entities
      if ('hanoi seasons garden'.includes(val) || 'seasons'.includes(val) || 'nguyen trai'.includes(val)) {
        results.push({
          title: 'Hanoi Seasons Garden (8.28 ha)',
          sub: '233-235 Nguyễn Trãi · 10 Tòa Tháp',
          action: () => switchProject('hsg')
        });
      }
      if ('tòa l1'.includes(val) || 'l1'.includes(val) || 'hh-a'.includes(val)) {
        results.push({
          title: 'Tòa L1 · Hanoi Seasons Garden',
          sub: '46 Tầng · 147 căn hộ khả dụng',
          action: async () => {
            if (currentProject !== 'hsg') await switchProject('hsg');
            selectHsgTower('L1');
          }
        });
      }
      if ('tòa l2'.includes(val) || 'l2'.includes(val) || 'hh-b'.includes(val)) {
        results.push({
          title: 'Tòa L2 · Hanoi Seasons Garden',
          sub: '43 Tầng · 370 căn hộ khả dụng',
          action: async () => {
            if (currentProject !== 'hsg') await switchProject('hsg');
            selectHsgTower('L2');
          }
        });
      }
      if ('the bloom'.includes(val) || 'vườn'.includes(val) || 'bể bơi'.includes(val)) {
        results.push({
          title: 'Công viên The Bloom & Bể Bơi',
          sub: 'Tiện ích trung tâm · Hanoi Seasons Garden',
          action: async () => {
            if (currentProject !== 'hsg') await switchProject('hsg');
            map.easeTo({ center: [105.8102, 20.9952], zoom: 18.2, pitch: 58, bearing: 140, duration: 1400 });
          }
        });
      }

      // LUMIÈRE Essence Peak Entities & Units
      if ('lumière essence peak'.includes(val) || 'lumiere'.includes(val) || 'essence peak'.includes(val) || 'global gate'.includes(val) || 'cổ loa'.includes(val)) {
        results.push({
          title: 'LUMIÈRE Essence Peak',
          sub: 'Vinhomes Global Gate · 2 Tháp 45 Tầng · 525 Căn',
          action: () => switchProject('lep')
        });
      }
      if ('tháp peak i'.includes(val) || 'peak i'.includes(val) || 'y2'.includes(val)) {
        results.push({
          title: 'Tháp Peak I (Y2) · LUMIÈRE Essence Peak',
          sub: '43 Tầng · 302 căn hộ hạng sang',
          action: async () => {
            if (currentProject !== 'lep') await switchProject('lep');
            selectLepTower('Y2');
          }
        });
      }
      if ('tháp peak ii'.includes(val) || 'peak ii'.includes(val) || 'y3'.includes(val)) {
        results.push({
          title: 'Tháp Peak II (Y3) · LUMIÈRE Essence Peak',
          sub: '42 Tầng · 223 căn hộ hạng sang',
          action: async () => {
            if (currentProject !== 'lep') await switchProject('lep');
            selectLepTower('Y3');
          }
        });
      }
      if ('hồ bơi tầng 13'.includes(val) || 'tiện ích tầng 13'.includes(val) || 'bể bơi vô cực'.includes(val)) {
        results.push({
          title: 'Hồ bơi bốn mùa & Gym tầng 13',
          sub: 'Tiện ích độc bản · LUMIÈRE Essence Peak',
          action: async () => {
            if (currentProject !== 'lep') await switchProject('lep');
            selectLepFloor(13, 'Y2');
          }
        });
      }

      // Vinhomes Olympic entities
      zonesData.forEach(z => {
        if (z.name.toLowerCase().includes(val)) {
          results.push({
            title: z.name,
            sub: `Phân khu (${z.areaHa} ha)`,
            action: () => {
              if (currentProject !== 'vinhomes') switchProject('vinhomes');
              if (z.bbox) map.fitBounds(z.bbox, { padding: 60, duration: 1500 });
            }
          });
        }
      });

      const wards = (data.wardsGeoJSON && data.wardsGeoJSON.features) || [];
      wards.slice(0, 30).forEach(w => {
        const name = (w.properties && w.properties.name) || '';
        if (name.toLowerCase().includes(val)) {
          results.push({
            title: `Phường ${name}`,
            sub: w.properties.province || 'Hà Nội',
            action: () => {
              if (currentProject !== 'vinhomes') switchProject('vinhomes');
            }
          });
        }
      });

      if (results.length > 0) {
        searchResults.innerHTML = results.slice(0, 8).map((r, i) => `
          <div class="search-item" data-index="${i}">
            <div class="search-item-title">${escapeHtml(r.title)}</div>
            <div class="search-item-sub">${escapeHtml(r.sub)}</div>
          </div>
        `).join('');
        searchResults.classList.add('active');

        searchResults.querySelectorAll('.search-item').forEach(el => {
          el.onclick = () => {
            const idx = parseInt(el.getAttribute('data-index'), 10);
            if (results[idx] && results[idx].action) {
              results[idx].action();
            }
            searchResults.classList.remove('active');
            searchInput.value = '';
          };
        });
      } else {
        searchResults.classList.remove('active');
        searchResults.innerHTML = '';
      }
    });

    document.addEventListener('click', (e) => {
      if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
        searchResults.classList.remove('active');
      }
    });
    searchInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); searchResults.querySelector('.search-item')?.click(); }
      if (event.key === 'Escape') searchResults.classList.remove('active');
    });
  }

  // Export Screenshot Feature (WebGl buffer hook)
  const btnExportScreenshot = document.getElementById('btnExportScreenshot');
  if (btnExportScreenshot) {
    btnExportScreenshot.onclick = () => {
      showToast('⏳ Đang render ảnh độ phân giải cao...');
      map.once('render', () => {
        const canvas = map.getCanvas();
        const link = document.createElement('a');
        let filename = 'mat_bang_kdt_the_thao_quoc_te.png';
        if (currentProject === 'hsg') filename = 'mat_bang_hanoi_seasons_garden_3d.png';
        else if (currentProject === 'lep') filename = 'mat_bang_lumiere_essence_peak_3d.png';
        link.download = filename;
        link.href = canvas.toDataURL('image/png');
        link.click();
        showToast('✅ Đã tải xuống ảnh mặt bằng!');
      });
      map.triggerRepaint();
    };
  }

  // Toggle UI Clean Mode
  const btnToggleUI = document.getElementById('btnToggleUI');
  const btnShowUI = document.getElementById('btnShowUI');

  function toggleUI(show) {
    const isHidden = typeof show === 'boolean' ? !show : !document.body.classList.contains('ui-hidden');
    if (isHidden) {
      document.body.classList.add('ui-hidden');
      showToast('👁️ Đã ẩn thanh công cụ. Nhấn H hoặc nút góc phải để hiện lại.');
    } else {
      document.body.classList.remove('ui-hidden');
      showToast('👁️ Đã hiển thị lại giao diện.');
    }
  }

  if (btnToggleUI) btnToggleUI.onclick = () => toggleUI(false);
  if (btnShowUI) btnShowUI.onclick = () => toggleUI(true);

  window.addEventListener('keydown', (e) => {
    // Ignore when typing in input
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) {
      return;
    }
    if (e.key === 'h' || e.key === 'H') {
      toggleUI();
    } else if (e.key === 'Escape' && document.body.classList.contains('ui-hidden')) {
      toggleUI(true);
    }
  });

  // Toast Notification
  function showToast(msg) {
    let toast = document.getElementById('toastMsg');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toastMsg';
      toast.className = 'toast-msg';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => {
      toast.classList.remove('show');
    }, 2800);
  }


  /* =====================================================================
     THE MAGNOLIA — 3D TOWER & GROUND INTEGRATION
     ===================================================================== */
  function setupMagnoliaLayers() {
    const MAG = window.MAGNOLIA_DATA;
    if (!MAG) return;
    const vis = currentProject === 'magnolia' ? 'visible' : 'none';

    // 1. Ground overlays (2 wide tiles)
    if (MAG.config && MAG.config.groundTiles) {
      MAG.config.groundTiles.forEach(tile => {
        const srcId = tile.id + '-src';
        if (!map.getSource(srcId)) {
          map.addSource(srcId, {
            type: 'image',
            url: tile.url,
            coordinates: tile.coordinates
          });
        }
        if (!map.getLayer(tile.id)) {
          map.addLayer({
            id: tile.id,
            type: 'raster',
            source: srcId,
            layout: { visibility: vis },
            paint: { 'raster-opacity': 0.95 }
          });
        }
      });
    }

    // 2. Lake
    if (!map.getSource('magnolia-lake-src') && MAG.geojsons && MAG.geojsons.lake) {
      map.addSource('magnolia-lake-src', {
        type: 'geojson',
        data: MAG.geojsons.lake
      });
      if (!map.getLayer('magnolia-lake-layer')) {
        map.addLayer({
          id: 'magnolia-lake-layer',
          type: 'fill',
          source: 'magnolia-lake-src',
          layout: { visibility: vis },
          paint: { 'fill-color': '#0ea5e9', 'fill-opacity': 0.6 }
        });
      }
    }

    // 3. Roads
    if (!map.getSource('magnolia-roads-src') && MAG.geojsons && MAG.geojsons.roads) {
      map.addSource('magnolia-roads-src', {
        type: 'geojson',
        data: MAG.geojsons.roads
      });
      if (!map.getLayer('magnolia-roads-layer')) {
        map.addLayer({
          id: 'magnolia-roads-layer',
          type: 'line',
          source: 'magnolia-roads-src',
          layout: { visibility: vis },
          paint: { 'line-color': '#cbd5e1', 'line-width': 3 }
        });
      }
    }

    // 4. Blocks (Context buildings)
    if (!map.getSource('magnolia-blocks-src') && MAG.geojsons && MAG.geojsons.blocks) {
      map.addSource('magnolia-blocks-src', {
        type: 'geojson',
        data: MAG.geojsons.blocks
      });
      if (!map.getLayer('magnolia-blocks-layer')) {
        map.addLayer({
          id: 'magnolia-blocks-layer',
          type: 'fill-extrusion',
          source: 'magnolia-blocks-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['coalesce', ['get', 'c'], ['get', 'color'], '#d8cfc2'],
            'fill-extrusion-height': ['coalesce', ['get', 'h'], ['get', 'height'], 18],
            'fill-extrusion-base': 0,
            'fill-extrusion-opacity': 0.85
          }
        });
      }
    }

    // 5. Floors 3D
    if (!map.getSource('magnolia-floors-src') && MAG.allFloorsGeo) {
      map.addSource('magnolia-floors-src', {
        type: 'geojson',
        data: MAG.allFloorsGeo
      });
      if (!map.getLayer('magnolia-portal-floors')) {
        map.addLayer({
          id: 'magnolia-portal-floors',
          type: 'fill-extrusion',
          source: 'magnolia-floors-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': [
              'case',
              ['>=', ['get', 'f'], 32], '#f59e0b',
              ['>=', ['get', 'f'], 28], '#3b82f6',
              ['>=', ['get', 'f'], 6], '#10b981',
              '#8b5cf6'
            ],
            'fill-extrusion-base': ['get', 'base'],
            'fill-extrusion-height': ['get', 'top'],
            'fill-extrusion-opacity': 0.92
          }
        });
      }
    }
  }

  function renderMagnoliaMarkers() {
    magnoliaMarkers.forEach(m => m.remove());
    magnoliaMarkers = [];
    const MAG = window.MAGNOLIA_DATA;
    if (!MAG) return;

    const el = document.createElement('div');
    el.className = 'map-project-pin';
    el.style.display = currentProject === 'magnolia' ? 'flex' : 'none';
    el.innerHTML = `
      <span class="pin-dot" style="background:#e5b869;"></span>
      <span class="pin-name">The Magnolia · Tòa M (514 Căn)</span>
      <span class="pin-arrow">›</span>
    `;
    el.onclick = () => {
      map.easeTo({ center: [105.87022, 21.05935], zoom: 17.5, pitch: 58, bearing: 25, duration: 1200 });
      showInspector({
        type: 'The Magnolia',
        title: 'Tòa M — Căn Hộ Hạng Sang Ven Sông (33 Tầng)',
        area: '514 Căn Hộ · Tầm nhìn sông Hồng & sông Đuống',
        desc: 'Tòa tháp biểu tượng 33 tầng sở hữu Sky Villa, Duplex & Căn hộ hạng sang.<br><br><a href="the_magnolia.html" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">🏙️ Mở Sa Bàn 3D The Magnolia</a>',
        bbox: null
      });
    };
    const marker = new maplibregl.Marker({ element: el }).setLngLat([105.87022, 21.05935]).addTo(map);
    magnoliaMarkers.push(marker);
  }

  function initMagnoliaControls() {
    const navMagnolia = document.getElementById('navMagnolia');
    if (!navMagnolia) return;
    navMagnolia.querySelectorAll('button[data-magnolia-view]').forEach(btn => {
      btn.onclick = () => {
        navMagnolia.querySelectorAll('.zone-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const view = btn.dataset.magnoliaView;
        if (view === 'all') {
          map.easeTo({ center: MAGNOLIA_CAMERA.center, zoom: MAGNOLIA_CAMERA.zoom, pitch: MAGNOLIA_CAMERA.pitch, bearing: MAGNOLIA_CAMERA.bearing, duration: 1500 });
        } else if (view === 'region') {
          map.easeTo({ center: MAGNOLIA_REGIONAL_CAMERA.center, zoom: MAGNOLIA_REGIONAL_CAMERA.zoom, pitch: MAGNOLIA_REGIONAL_CAMERA.pitch, bearing: MAGNOLIA_REGIONAL_CAMERA.bearing, duration: 2000 });
        } else if (view === 'peak') {
          map.easeTo({ center: [105.87022, 21.05935], zoom: 18.2, pitch: 65, bearing: 30, duration: 1500 });
        } else if (view === 'elite') {
          map.easeTo({ center: [105.87022, 21.05935], zoom: 17.8, pitch: 55, bearing: 20, duration: 1500 });
        }
      };
    });
  }

  /* =====================================================================
     VINHOMES KING PARK — LOW-RISE 3D
     ===================================================================== */
  function setupKingParkLayers() {
    const KP = window.KINGPARK_CONFIG;
    if (!KP) return;
    const vis = currentProject === 'kingpark' ? 'visible' : 'none';

    // 1. Ground overlay
    if (!map.getSource('kingpark-ground-src') && KP.overlay) {
      map.addSource('kingpark-ground-src', {
        type: 'image',
        url: KP.overlay.ground,
        coordinates: KP.overlay.corners
      });
      if (!map.getLayer('kingpark-ground-layer')) {
        map.addLayer({
          id: 'kingpark-ground-layer',
          type: 'raster',
          source: 'kingpark-ground-src',
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.95 }
        });
      }
    }

    // 2. Zones
    if (!map.getSource('kingpark-zones-src') && window.KINGPARK_ZONES_GEOJSON) {
      map.addSource('kingpark-zones-src', {
        type: 'geojson',
        data: window.KINGPARK_ZONES_GEOJSON
      });
      if (!map.getLayer('kingpark-zone-fill')) {
        map.addLayer({
          id: 'kingpark-zone-fill',
          type: 'fill',
          source: 'kingpark-zones-src',
          layout: { visibility: vis },
          paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.08 }
        });
      }
      if (!map.getLayer('kingpark-zone-line')) {
        map.addLayer({
          id: 'kingpark-zone-line',
          type: 'line',
          source: 'kingpark-zones-src',
          layout: { visibility: vis },
          paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [3, 2] }
        });
      }
    }

    // 3. Landmarks 3D
    if (!map.getSource('kingpark-landmarks-src') && window.KINGPARK_LANDMARKS_GEOJSON) {
      map.addSource('kingpark-landmarks-src', {
        type: 'geojson',
        data: window.KINGPARK_LANDMARKS_GEOJSON
      });
      if (!map.getLayer('kingpark-landmarks-3d')) {
        map.addLayer({
          id: 'kingpark-landmarks-3d',
          type: 'fill-extrusion',
          source: 'kingpark-landmarks-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'c'],
            'fill-extrusion-base': ['get', 'b'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': 0.95
          }
        });
      }
    }

    // 4. Lots 3D Extrusion
    if (!map.getSource('kingpark-lots-src') && window.KINGPARK_LOTS_3D) {
      map.addSource('kingpark-lots-src', {
        type: 'geojson',
        data: window.KINGPARK_LOTS_3D
      });
      if (!map.getLayer('kingpark-lots-extrusion')) {
        map.addLayer({
          id: 'kingpark-lots-extrusion',
          type: 'fill-extrusion',
          source: 'kingpark-lots-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': window.Ghub3DRealism && window.THREE ? 0.015 : 0.94
          }
        });
      }
      if (window.Ghub3DRealism && window.THREE && !map.getLayer('kingpark-houses-3d')) {
        kingparkHouseLayer = window.Ghub3DRealism.createLowRiseRealismLayer({
          id: 'kingpark-houses-3d',
          geo: {
            lotFeatures: window.KINGPARK_LOTS_3D.features,
            zones: Object.entries(window.KINGPARK_ZONES || {}).map(([k, v]) => ({ key: k, ...v }))
          },
          center: KP.center
        });
        if (kingparkHouseLayer) {
          map.addLayer(kingparkHouseLayer);
          map.setLayoutProperty('kingpark-houses-3d', 'visibility', vis);
          kingparkHouseLayer.setVisible(is3D && vis === 'visible');
        }
      }
      if (window.addLot2DBoundaries && window.KINGPARK_LOTS_2D) {
        window.addLot2DBoundaries(map, 'kingpark', window.KINGPARK_LOTS_2D, 'kingpark-lots-extrusion', vis);
      }
      if (window.createLotRoofLabelsLayer && !map.getLayer('kingpark-lot-roof-labels')) {
        const lyr = window.createLotRoofLabelsLayer('kingpark-lot-roof-labels', KP.center, window.KINGPARK_LOTS_3D.features, window.KINGPARK_LOTS_META, () => is3D);
        map.addLayer(lyr);
        map.setLayoutProperty('kingpark-lot-roof-labels', 'visibility', vis);
      }
    }
  }

  function renderKingParkMarkers() {
    kingparkMarkers.forEach(m => m.remove());
    kingparkMarkers = [];

    const pins = [
      { name: 'Phân khu Thời Đại', pos: [106.05667, 21.21108], color: '#e8075a' },
      { name: 'Phân khu Hưng Thịnh', pos: [106.06234, 21.21116], color: '#2563eb' },
      { name: 'Vinhomes King Park (1.210 Lô)', pos: [106.0605, 21.2112], color: '#f59e0b' }
    ];

    pins.forEach(p => {
      const el = document.createElement('div');
      el.className = 'map-project-pin';
      el.style.display = currentProject === 'kingpark' ? 'flex' : 'none';
      el.innerHTML = `
        <span class="pin-dot" style="background:${p.color};"></span>
        <span class="pin-name">${p.name}</span>
        <span class="pin-arrow">›</span>
      `;
      el.onclick = () => {
        map.easeTo({ center: p.pos, zoom: 17.2, pitch: 55, bearing: -15, duration: 1200 });
        showInspector({
          type: 'Vinhomes King Park · Bắc Ninh',
          title: p.name,
          area: '1.210 Lô Biệt Thự & Liền Kề',
          desc: 'Khu đô thị mới hiện đại Tây Bắc TP Bắc Ninh.<br><br><a href="vinhomes_king_park.html" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">👑 Mở Sa Bàn 3D King Park</a>',
          bbox: null
        });
      };
      const marker = new maplibregl.Marker({ element: el }).setLngLat(p.pos).addTo(map);
      kingparkMarkers.push(marker);
    });
  }

  function initKingParkControls() {
    const navKP = document.getElementById('navKingPark');
    if (!navKP) return;
    navKP.querySelectorAll('button[data-kingpark-view]').forEach(btn => {
      btn.onclick = () => {
        navKP.querySelectorAll('.zone-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const view = btn.dataset.kingparkView;
        projectInventory?.setZone(view === 'all' ? '' : view);
        if (view === 'all') {
          map.easeTo({ center: KINGPARK_CAMERA.center, zoom: KINGPARK_CAMERA.zoom, pitch: KINGPARK_CAMERA.pitch, bearing: KINGPARK_CAMERA.bearing, duration: 1500 });
        } else if (view === 'thoi-dai') {
          map.easeTo({ center: [106.05667, 21.21108], zoom: 17.0, pitch: 55, bearing: -15, duration: 1500 });
        } else if (view === 'hung-thinh') {
          map.easeTo({ center: [106.06234, 21.21116], zoom: 17.0, pitch: 55, bearing: -15, duration: 1500 });
        }
      };
    });
  }

  /* =====================================================================
     VINHOMES HẢI VÂN BAY — LOW-RISE 3D
     ===================================================================== */
  function setupHvbLayers() {
    const HVB = window.HVB_CONFIG;
    if (!HVB) return;
    const vis = currentProject === 'hvb' ? 'visible' : 'none';

    // 1. Ground overlay
    if (!map.getSource('hvb-ground-src') && HVB.overlay) {
      map.addSource('hvb-ground-src', {
        type: 'image',
        url: HVB.overlay.ground,
        coordinates: HVB.overlay.corners
      });
      if (!map.getLayer('hvb-ground-layer')) {
        map.addLayer({
          id: 'hvb-ground-layer',
          type: 'raster',
          source: 'hvb-ground-src',
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.95 }
        });
      }
    }

    // 2. Zones
    if (!map.getSource('hvb-zones-src') && window.HVB_ZONES_GEOJSON) {
      map.addSource('hvb-zones-src', {
        type: 'geojson',
        data: window.HVB_ZONES_GEOJSON
      });
      if (!map.getLayer('hvb-zone-fill')) {
        map.addLayer({
          id: 'hvb-zone-fill',
          type: 'fill',
          source: 'hvb-zones-src',
          layout: { visibility: vis },
          paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.08 }
        });
      }
      if (!map.getLayer('hvb-zone-line')) {
        map.addLayer({
          id: 'hvb-zone-line',
          type: 'line',
          source: 'hvb-zones-src',
          layout: { visibility: vis },
          paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [3, 2] }
        });
      }
    }

    // 3. Landmarks 3D
    if (!map.getSource('hvb-landmarks-src') && window.HVB_LANDMARKS_GEOJSON) {
      map.addSource('hvb-landmarks-src', {
        type: 'geojson',
        data: window.HVB_LANDMARKS_GEOJSON
      });
      if (!map.getLayer('hvb-landmarks-3d')) {
        map.addLayer({
          id: 'hvb-landmarks-3d',
          type: 'fill-extrusion',
          source: 'hvb-landmarks-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'c'],
            'fill-extrusion-base': ['get', 'b'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': 0.95
          }
        });
      }
    }

    // 4. Lots 3D Extrusion
    if (!map.getSource('hvb-lots-src') && window.HVB_LOTS_3D) {
      map.addSource('hvb-lots-src', {
        type: 'geojson',
        data: window.HVB_LOTS_3D
      });
      if (!map.getLayer('hvb-lots-extrusion')) {
        map.addLayer({
          id: 'hvb-lots-extrusion',
          type: 'fill-extrusion',
          source: 'hvb-lots-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': window.Ghub3DRealism && window.THREE ? 0.015 : 0.94
          }
        });
      }
      if (window.Ghub3DRealism && window.THREE && !map.getLayer('hvb-houses-3d')) {
        hvbHouseLayer = window.Ghub3DRealism.createLowRiseRealismLayer({
          id: 'hvb-houses-3d',
          geo: {
            lotFeatures: window.HVB_LOTS_3D.features,
            zones: Object.entries(window.HVB_ZONES || {}).map(([k, v]) => ({ key: k, ...v }))
          },
          center: HVB.center
        });
        if (hvbHouseLayer) {
          map.addLayer(hvbHouseLayer);
          map.setLayoutProperty('hvb-houses-3d', 'visibility', vis);
          hvbHouseLayer.setVisible(is3D && vis === 'visible');
        }
      }
      if (window.addLot2DBoundaries && window.HVB_LOTS_2D) {
        window.addLot2DBoundaries(map, 'hvb', window.HVB_LOTS_2D, 'hvb-lots-extrusion', vis);
      }
      if (window.createLotRoofLabelsLayer && !map.getLayer('hvb-lot-roof-labels')) {
        const lyr = window.createLotRoofLabelsLayer('hvb-lot-roof-labels', HVB.center, window.HVB_LOTS_3D.features, window.HVB_LOTS_META, () => is3D);
        map.addLayer(lyr);
        map.setLayoutProperty('hvb-lot-roof-labels', 'visibility', vis);
      }
    }
  }

  function renderHvbMarkers() {
    hvbMarkers.forEach(m => m.remove());
    hvbMarkers = [];

    const pins = [
      { name: 'Khu 1 · Bạch Vân', pos: [108.11053, 16.15035], color: '#3b82f6' },
      { name: 'Khu 2 · Vịnh Mây', pos: [108.13559, 16.14622], color: '#10b981' },
      { name: 'Khu 3 · Đảo Ngọc', pos: [108.14312, 16.16622], color: '#f59e0b' },
      { name: 'Vinhomes Hải Vân Bay (5.582 Lô)', pos: [108.117, 16.145], color: '#0ea5e9' }
    ];

    pins.forEach(p => {
      const el = document.createElement('div');
      el.className = 'map-project-pin';
      el.style.display = currentProject === 'hvb' ? 'flex' : 'none';
      el.innerHTML = `
        <span class="pin-dot" style="background:${p.color};"></span>
        <span class="pin-name">${p.name}</span>
        <span class="pin-arrow">›</span>
      `;
      el.onclick = () => {
        map.easeTo({ center: p.pos, zoom: 16.5, pitch: 55, bearing: 25, duration: 1200 });
        showInspector({
          type: 'Vinhomes Hải Vân Bay · Đà Nẵng',
          title: p.name,
          area: '5.582 Lô Thấp Tầng Ven Biển',
          desc: 'Quần thể nghỉ dưỡng sinh thái đẳng cấp quốc tế Làng Vân.<br><br><a href="vinhomes_hai_van_bay.html" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">🌊 Mở Sa Bàn 3D Hải Vân Bay</a>',
          bbox: null
        });
      };
      const marker = new maplibregl.Marker({ element: el }).setLngLat(p.pos).addTo(map);
      hvbMarkers.push(marker);
    });
  }

  function initHvbControls() {
    const navHvb = document.getElementById('navHVB');
    if (!navHvb) return;
    navHvb.querySelectorAll('button[data-hvb-view]').forEach(btn => {
      btn.onclick = () => {
        navHvb.querySelectorAll('.zone-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const view = btn.dataset.hvbView;
        if (view === 'all') {
          map.easeTo({ center: HVB_CAMERA.center, zoom: HVB_CAMERA.zoom, pitch: HVB_CAMERA.pitch, bearing: HVB_CAMERA.bearing, duration: 1500 });
        } else if (view === 'bach-van') {
          map.easeTo({ center: [108.11053, 16.15035], zoom: 16.0, pitch: 55, bearing: 20, duration: 1500 });
        } else if (view === 'vinh-may') {
          map.easeTo({ center: [108.13559, 16.14622], zoom: 16.0, pitch: 55, bearing: 30, duration: 1500 });
        } else if (view === 'dao-ngoc') {
          map.easeTo({ center: [108.14312, 16.16622], zoom: 16.0, pitch: 55, bearing: 25, duration: 1500 });
        }
      };
    });
  }

  /* =====================================================================
     VINHOMES GLOBAL GATE HẠ LONG — LOW-RISE 3D
     ===================================================================== */
  function setupVhhlLayers() {
    const VH = window.VHHL_CONFIG;
    if (!VH) return;
    const vis = currentProject === 'vhhl' ? 'visible' : 'none';

    // 1. Ground overlay
    if (!map.getSource('vhhl-ground-src') && VH.overlay) {
      map.addSource('vhhl-ground-src', {
        type: 'image',
        url: VH.overlay.ground,
        coordinates: VH.overlay.corners
      });
      if (!map.getLayer('vhhl-ground-layer')) {
        map.addLayer({
          id: 'vhhl-ground-layer',
          type: 'raster',
          source: 'vhhl-ground-src',
          layout: { visibility: vis },
          paint: { 'raster-opacity': 0.95 }
        });
      }
    }

    // 2. Zones
    if (!map.getSource('vhhl-zones-src') && window.VHHL_ZONES_GEOJSON) {
      map.addSource('vhhl-zones-src', {
        type: 'geojson',
        data: window.VHHL_ZONES_GEOJSON
      });
      if (!map.getLayer('vhhl-zone-fill')) {
        map.addLayer({
          id: 'vhhl-zone-fill',
          type: 'fill',
          source: 'vhhl-zones-src',
          layout: { visibility: vis },
          paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.08 }
        });
      }
      if (!map.getLayer('vhhl-zone-line')) {
        map.addLayer({
          id: 'vhhl-zone-line',
          type: 'line',
          source: 'vhhl-zones-src',
          layout: { visibility: vis },
          paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [3, 2] }
        });
      }
    }

    // 3. Landmarks 3D
    if (!map.getSource('vhhl-landmarks-src') && window.VHHL_LANDMARKS_GEOJSON) {
      map.addSource('vhhl-landmarks-src', {
        type: 'geojson',
        data: window.VHHL_LANDMARKS_GEOJSON
      });
      if (!map.getLayer('vhhl-landmarks-3d')) {
        map.addLayer({
          id: 'vhhl-landmarks-3d',
          type: 'fill-extrusion',
          source: 'vhhl-landmarks-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'c'],
            'fill-extrusion-base': ['get', 'b'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': 0.95
          }
        });
      }
    }

    // 4. Lots 3D Extrusion
    if (!map.getSource('vhhl-lots-src') && window.VHHL_LOTS_3D) {
      map.addSource('vhhl-lots-src', {
        type: 'geojson',
        data: window.VHHL_LOTS_3D
      });
      if (!map.getLayer('vhhl-lots-extrusion')) {
        map.addLayer({
          id: 'vhhl-lots-extrusion',
          type: 'fill-extrusion',
          source: 'vhhl-lots-src',
          layout: { visibility: vis },
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-height': ['get', 'h'],
            'fill-extrusion-opacity': window.Ghub3DRealism && window.THREE ? 0.015 : 0.94
          }
        });
      }
      if (window.Ghub3DRealism && window.THREE && !map.getLayer('vhhl-houses-3d')) {
        vhhlHouseLayer = window.Ghub3DRealism.createLowRiseRealismLayer({
          id: 'vhhl-houses-3d',
          geo: {
            lotFeatures: window.VHHL_LOTS_3D.features,
            zones: Object.entries(window.VHHL_ZONES || {}).map(([k, v]) => ({ key: k, ...v }))
          },
          center: VH.center
        });
        if (vhhlHouseLayer) {
          map.addLayer(vhhlHouseLayer);
          map.setLayoutProperty('vhhl-houses-3d', 'visibility', vis);
          vhhlHouseLayer.setVisible(is3D && vis === 'visible');
        }
      }
      if (window.addLot2DBoundaries && window.VHHL_LOTS_2D) {
        window.addLot2DBoundaries(map, 'vhhl', window.VHHL_LOTS_2D, 'vhhl-lots-extrusion', vis);
      }
      if (window.createLotRoofLabelsLayer && !map.getLayer('vhhl-lot-roof-labels')) {
        const lyr = window.createLotRoofLabelsLayer('vhhl-lot-roof-labels', VH.center, window.VHHL_LOTS_3D.features, window.VHHL_LOTS_META, () => is3D);
        map.addLayer(lyr);
        map.setLayoutProperty('vhhl-lot-roof-labels', 'visibility', vis);
      }
    }
  }

  function renderVhhlMarkers() {
    vhhlMarkers.forEach(m => m.remove());
    vhhlMarkers = [];

    const pins = [
      { name: 'Vịnh Bình Minh', pos: [106.96997, 20.9493], color: '#ec4899' },
      { name: 'Thiên Đường Nhiệt Đới', pos: [106.92113, 20.96779], color: '#14b8a6' },
      { name: 'Đảo Kỳ Quan', pos: [106.94199, 20.91668], color: '#8b5cf6' },
      { name: 'Vinhomes GG Hạ Long (4.690 Lô)', pos: [106.94658, 20.95882], color: '#3b82f6' }
    ];

    pins.forEach(p => {
      const el = document.createElement('div');
      el.className = 'map-project-pin';
      el.style.display = currentProject === 'vhhl' ? 'flex' : 'none';
      el.innerHTML = `
        <span class="pin-dot" style="background:${p.color};"></span>
        <span class="pin-name">${p.name}</span>
        <span class="pin-arrow">›</span>
      `;
      el.onclick = () => {
        map.easeTo({ center: p.pos, zoom: 16.5, pitch: 55, bearing: -10, duration: 1200 });
        showInspector({
          type: 'Vinhomes Global Gate Hạ Long · Quảng Ninh',
          title: p.name,
          area: '4.690 Lô Thấp Tầng · Vịnh Thiên Đường',
          desc: 'Quần thể đô thị nghỉ dưỡng sinh thái bên kỳ quan thế giới Vịnh Hạ Long.<br><br><a href="vinhomes_global_gate_ha_long.html" class="glass-btn primary" style="display:inline-flex; margin-top:6px; text-decoration:none;">🏰 Mở Sa Bàn 3D Hạ Long</a>',
          bbox: null
        });
      };
      const marker = new maplibregl.Marker({ element: el }).setLngLat(p.pos).addTo(map);
      vhhlMarkers.push(marker);
    });
  }

  function initVhhlControls() {
    const navVhhl = document.getElementById('navVHHL');
    if (!navVhhl) return;
    navVhhl.querySelectorAll('button[data-vhhl-view]').forEach(btn => {
      btn.onclick = () => {
        navVhhl.querySelectorAll('.zone-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const view = btn.dataset.vhhlView;
        if (view === 'all') {
          map.easeTo({ center: VHHL_CAMERA.center, zoom: VHHL_CAMERA.zoom, pitch: VHHL_CAMERA.pitch, bearing: VHHL_CAMERA.bearing, duration: 1500 });
        } else if (view === 'vinh-binh-minh') {
          map.easeTo({ center: [106.96997, 20.9493], zoom: 16.0, pitch: 55, bearing: -10, duration: 1500 });
        } else if (view === 'thien-duong') {
          map.easeTo({ center: [106.92113, 20.96779], zoom: 16.0, pitch: 55, bearing: -10, duration: 1500 });
        }
      };
    });
  }

  // Expose Portal App Bridge for Live CMS & Real-Time Sync Engine
  window.PORTAL_APP = {
    getMap: () => map,
    getCurrentProject: () => currentProject,
    getZonesData: () => zonesData,
    switchProject: switchProject,
    showInspector: showInspector,
    showToast: showToast,
    refreshAll: () => {
      renderProjectPins();
      renderHsgMarkers();
      renderLepMarkers();
      renderMgcMarkers();
      initMgcControls();
      renderParklandMarkers();
      initParklandControls();
      renderHsgFloorGrid();
      renderLepFloorGrid();
    }
  };
});

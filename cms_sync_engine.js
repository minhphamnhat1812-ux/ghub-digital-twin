/**
 * G-HUB 3D DIGITAL TWIN — UNIVERSAL REAL-TIME SYNC & LIVE CMS STUDIO ENGINE v2.0
 * Hỗ trợ:
 *  1. Đồng bộ thời gian thực đa thiết bị qua Server-Sent Events (SSE /api/stream) + REST API (/api/cms)
 *  2. Đồng bộ đám mây (Cloud REST Webhook / JSONBin / Firebase) khi host tĩnh (Vercel/Netlify/GitHub Pages/Hostinger)
 *  3. Đồng bộ tức thời giữa các Tab trình duyệt (BroadcastChannel + LocalStorage) kể cả khi mở file:///
 *  4. Chỉnh sửa trực tiếp Bảng hàng, Giá 4 phương án, Trạng thái căn, Nhập/Xuất Excel CSV, Ghim 3D & Thông tin dự án
 */
(function () {

    function escapeHtml(str) {
        if (typeof str !== 'string') return '';
        return str.replace(/[&<>"']/g, function (m) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
        });
    }
    
    'use strict';

    const STORAGE_KEY = 'GHUB_CMS_STATE_V2';
    const CHANNEL_NAME = 'ghub_cms_live_sync_v2';
    // Generic showroom binding: MGC (default) or any page that sets window.SHOWROOM_KEY / SHOWROOM_DATA / SHOWROOM_APP
    const SHOWROOM_KEY = window.SHOWROOM_KEY || 'mgc';
    let SHOWROOM_DATA = window.SHOWROOM_DATA || window.MGC_DATA || null;
    const isMgcPage = !!SHOWROOM_DATA && !!document.getElementById('unitInspectorContent');
    const isPortalPage = !!document.getElementById('projectSelect');

    // Baseline snapshots for clean reset
    const baselineMgcUnits = {};
    let baselineCaptured = false;

    // Runtime state
    let cmsState = getInitialState();
    let syncMode = 'local'; // 'server' | 'cloud' | 'local'
    let serverInfo = null;
    let clientsCount = 1;
    let sseSource = null;
    let bcChannel = null;
    let pinPlacementMode = false;
    let editPinsDragMode = false;
    let customMapMarkers = [];
    let activeCmsTab = 'units';
    let cmsSelectedProject = SHOWROOM_KEY;

    function getInitialState() {
        const def = {
            version: '2.0.0',
            updatedAt: new Date().toISOString(),
            units: { mgc: {}, hsg: {}, lep: {}, parkland: {} },
            towers: {},
            projects: {
                mgc: {
                    title: 'MASTERI GRAND COAST — OCEAN PARK 2',
                    subtitle: '7 Tháp Căn Hộ Cao Cấp · Biển Hồ Tạo Sóng 18ha · 328 Căn Bảng Hàng Trực Tuyến',
                    badge: 'G-HUB 3D TWIN v2.0'
                },
                vinhomes: {
                    title: 'Vinhomes Olympic · 10.418 ha',
                    subtitle: 'Khu đô thị Thể thao Quốc tế Hà Nội · 4 Phân khu'
                },
                hsg: {
                    title: 'Hanoi Seasons Garden · 8.28 ha',
                    subtitle: 'Hanoi Seasons Garden · 233-235 Nguyễn Trãi, Thanh Xuân'
                },
                lep: {
                    title: 'Lumiere Essence Peak · 1.51 ha',
                    subtitle: 'LUMIÈRE Essence Peak · Vinhomes Global Gate, Cổ Loa, Đông Anh'
                }
            },
            zones: {},
            customPins: [],
            cloudConfig: { enabled: false, endpointUrl: '', apiKey: '' }
        };

        const baked = window.CMS_INITIAL_STATE || {};
        let local = {};
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) local = JSON.parse(raw);
        } catch (e) {}

        // Merge: if local is newer than baked, prefer local; otherwise merge both
        const merged = JSON.parse(JSON.stringify(def));
        mergeStateInto(merged, baked);
        if (local && local.updatedAt && (!baked.updatedAt || local.updatedAt >= baked.updatedAt)) {
            mergeStateInto(merged, local);
        }
        return merged;
    }

    function mergeStateInto(target, source) {
        if (!source || typeof source !== 'object') return;
        if (source.updatedAt) target.updatedAt = source.updatedAt;
        if (source.units) {
            for (const p of ['mgc', 'hsg', 'lep', 'parkland', 'cityon', 'alluvia', 'vgg', 'vgp', 'vinhomes']) {
                if (source.units[p]) {
                    target.units[p] = Object.assign(target.units[p] || {}, source.units[p]);
                }
            }
        }
        if (source.towers) target.towers = Object.assign(target.towers || {}, source.towers);
        if (source.projects) {
            for (const [k, v] of Object.entries(source.projects)) {
                target.projects[k] = Object.assign(target.projects[k] || {}, v);
            }
        }
        if (source.zones) target.zones = Object.assign(target.zones || {}, source.zones);
        if (Array.isArray(source.customPins)) target.customPins = source.customPins;
        if (source.cloudConfig) target.cloudConfig = Object.assign(target.cloudConfig || {}, source.cloudConfig);
    }

    function saveToLocalStorage() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(cmsState));
        } catch (e) {}
    }

    // =========================================================================
    // 1. CAPTURE BASELINE & APPLY STATE TO 3D/2D RUNTIME DATA
    // =========================================================================
    function captureBaselineOnce() {
        if (baselineCaptured) return;
        if (SHOWROOM_DATA && SHOWROOM_DATA.towerUnits) {
            for (const [tk, fc] of Object.entries(SHOWROOM_DATA.towerUnits)) {
                for (const feat of (fc.features || [])) {
                    const p = feat.properties;
                    baselineMgcUnits[p.code] = JSON.parse(JSON.stringify(p));
                }
            }
        }
        baselineCaptured = !!SHOWROOM_DATA;
    }

    function applyStateToRuntime() {
        SHOWROOM_DATA = window.SHOWROOM_DATA || window.MGC_DATA || null;
        captureBaselineOnce();

        // A. Apply Masteri Grand Coast Unit Overrides
        if (SHOWROOM_DATA && SHOWROOM_DATA.towerUnits) {
            const mgcOverrides = (cmsState.units && cmsState.units[SHOWROOM_KEY]) || {};
            for (const [tk, fc] of Object.entries(SHOWROOM_DATA.towerUnits)) {
                for (const feat of (fc.features || [])) {
                    const p = feat.properties;
                    const base = baselineMgcUnits[p.code];
                    if (base) {
                        Object.assign(p, JSON.parse(JSON.stringify(base)));
                    }
                    const ov = mgcOverrides[p.code];
                    if (ov) {
                        if (ov.status !== undefined) {
                            p.status = ov.status;
                            p.av = (ov.status === 'available') ? 1 : 0;
                            if (ov.status === 'available' || ov.status === 'locked' || ov.status === 'sold') {
                                p.inStock = 1;
                            }
                        }
                        if (ov.inStock !== undefined) p.inStock = Number(ov.inStock);
                        if (ov.unitTypeLabel !== undefined) p.unitTypeLabel = ov.unitTypeLabel;
                        if (ov.unitType !== undefined) p.unitType = ov.unitType;
                        if (ov.areaNet !== undefined) p.areaNet = Number(ov.areaNet);
                        if (ov.areaGross !== undefined) p.areaGross = Number(ov.areaGross);
                        if (ov.direction !== undefined) p.direction = ov.direction;
                        if (ov.bearing !== undefined) p.bearing = Number(ov.bearing);
                        if (ov.views !== undefined) p.views = ov.views;
                        if (ov.cmsNote !== undefined) p.cmsNote = ov.cmsNote;
                        if (ov.layoutImg !== undefined) p.layoutImg = ov.layoutImg;

                        let curPrices = {};
                        try { curPrices = JSON.parse(p.prices || '{}'); } catch (e) {}
                        if (ov.prices && typeof ov.prices === 'object') {
                            Object.assign(curPrices, ov.prices);
                        }
                        if (ov.price_tts !== undefined) curPrices.price_tts = Number(ov.price_tts);
                        if (ov.price_ttc !== undefined) curPrices.price_ttc = Number(ov.price_ttc);
                        if (ov.price_vay70 !== undefined) curPrices.price_vay70 = Number(ov.price_vay70);
                        if (ov.price_vay50 !== undefined) curPrices.price_vay50 = Number(ov.price_vay50);
                        p.prices = JSON.stringify(curPrices);
                        if (curPrices.price_tts > 0) {
                            p.priceFullVAT = curPrices.price_tts;
                        } else if (ov.priceFullVAT !== undefined) {
                            p.priceFullVAT = Number(ov.priceFullVAT);
                        }
                    }
                }
            }
        }

        // B. Apply HSG Unit Overrides
        if (window.HSG_STOCK && window.HSG_STOCK.projects && window.HSG_STOCK.projects[0]) {
            const hsgOverrides = (cmsState.units && cmsState.units.hsg) || {};
            for (const t of (window.HSG_STOCK.projects[0].towers || [])) {
                for (const u of (t.units || [])) {
                    const ov = hsgOverrides[u.code];
                    if (ov) {
                        if (ov.unitType !== undefined) u.unitType = ov.unitType;
                        if (ov.areaUseable !== undefined) u.areaUseable = Number(ov.areaUseable);
                        if (ov.areaCarpet !== undefined) u.areaCarpet = Number(ov.areaCarpet);
                        if (ov.price_tts !== undefined) {
                            if (!u.prices) u.prices = {};
                            u.prices.giaTTS = Number(ov.price_tts);
                            u.listedPrice = Number(ov.price_tts);
                        }
                        if (ov.status !== undefined) u.cmsStatus = ov.status;
                    }
                }
            }
        }

        // C. Apply LEP Unit Overrides
        if (window.LEP_DATA && window.LEP_DATA.stock && window.LEP_DATA.stock.projects && window.LEP_DATA.stock.projects[0]) {
            const lepOverrides = (cmsState.units && cmsState.units.lep) || {};
            for (const t of (window.LEP_DATA.stock.projects[0].towers || [])) {
                for (const u of (t.units || [])) {
                    const ov = lepOverrides[u.code];
                    if (ov) {
                        if (ov.unitType !== undefined) u.unitType = ov.unitType;
                        if (ov.areaUseable !== undefined) u.areaUseable = Number(ov.areaUseable);
                        if (ov.price_tts !== undefined) {
                            u.listedPrice = Number(ov.price_tts);
                            u.priceFullVAT = Number(ov.price_tts);
                        }
                        if (ov.status !== undefined) u.cmsStatus = ov.status;
                    }
                }
            }
        }

        // D. Apply Project Titles & Subtitles
        if (isMgcPage && cmsState.projects && cmsState.projects[SHOWROOM_KEY]) {
            const pm = cmsState.projects[SHOWROOM_KEY];
            const titleEl = document.querySelector('.brand-title');
            const subEl = document.querySelector('.brand-sub');
            const badgeEl = document.querySelector('.brand-badge');
            if (titleEl && pm.title) titleEl.textContent = pm.title;
            if (subEl && pm.subtitle) subEl.textContent = pm.subtitle;
            if (badgeEl && pm.badge) badgeEl.textContent = pm.badge;
        }
        if (isPortalPage && cmsState.projects) {
            const sel = document.getElementById('projectSelect');
            if (sel) {
                for (const opt of sel.options) {
                    const prj = cmsState.projects[opt.value];
                    if (prj && prj.title) opt.textContent = prj.title;
                }
            }
            const curP = window.PORTAL_APP ? window.PORTAL_APP.getCurrentProject() : 'vinhomes';
            const subEl = document.getElementById('brandSubtitle');
            if (subEl && cmsState.projects[curP] && cmsState.projects[curP].subtitle) {
                subEl.textContent = cmsState.projects[curP].subtitle;
            }
        }

        // E. Trigger UI & 3D Map Refresh
        if (window.GHUB_DATA) window.GHUB_DATA.applyOverrides(cmsState);
        if ((window.SHOWROOM_APP || window.MGC_APP) && typeof (window.SHOWROOM_APP || window.MGC_APP).refreshAll === 'function') {
            (window.SHOWROOM_APP || window.MGC_APP).refreshAll();
        }
        if (window.PORTAL_APP && typeof window.PORTAL_APP.refreshAll === 'function') {
            window.PORTAL_APP.refreshAll();
        }

        // F. Render Custom 3D Map Pins & Landmarks
        renderCustomMapPins();
        updateLandmarksInMgcDrawer();
    }

    // =========================================================================
    // 2. REAL-TIME NETWORK & CROSS-TAB SYNCHRONIZATION
    // =========================================================================
    function initSyncConnections() {
        // 1. Cross-Tab BroadcastChannel
        if (typeof BroadcastChannel !== 'undefined') {
            try {
                bcChannel = new BroadcastChannel(CHANNEL_NAME);
                bcChannel.onmessage = (ev) => {
                    if (ev.data && ev.data.state) {
                        cmsState = ev.data.state;
                        saveToLocalStorage();
                        applyStateToRuntime();
                        refreshOpenModalIfAny();
                        showCmsToast('⚡ Đã đồng bộ thay đổi từ Tab khác!');
                    }
                };
            } catch (e) {}
        }

        window.addEventListener('storage', (ev) => {
            if (ev.key === STORAGE_KEY && ev.newValue) {
                try {
                    cmsState = JSON.parse(ev.newValue);
                    applyStateToRuntime();
                    refreshOpenModalIfAny();
                } catch (e) {}
            }
        });

        // 2. Live Server Connection (if running over http/https)
        if (location.protocol === 'http:' || location.protocol === 'https:') {
            connectToServerAPI();
        } else {
            updateSyncBadgeUI();
            if (cmsState.cloudConfig && cmsState.cloudConfig.enabled && cmsState.cloudConfig.endpointUrl) {
                pullFromCloudEndpoint();
            }
        }
    }

    async function connectToServerAPI() {
        try {
            const stRes = await fetch('/api/status', { cache: 'no-store' });
            if (stRes.ok) {
                serverInfo = await stRes.json();
                syncMode = 'server';
                clientsCount = serverInfo.clientsCount || 1;
                updateSyncBadgeUI();

                const cmsRes = await fetch('/api/cms', { cache: 'no-store' });
                if (cmsRes.ok) {
                    const data = await cmsRes.json();
                    if (data && data.state) {
                        cmsState = data.state;
                        saveToLocalStorage();
                        applyStateToRuntime();
                    }
                }

                // If running on Hostinger Cloud PHP backend, use lightweight 3-second live sync polling
                if (serverInfo && ['hostinger-cloud', 'cloudflare-edge'].includes(serverInfo.engine)) {
                    setInterval(async () => {
                        try {
                            const pollRes = await fetch('/api/status', { cache: 'no-store' });
                            if (!pollRes.ok) return;
                            const st = await pollRes.json();
                            if (st.clientsCount) {
                                clientsCount = st.clientsCount;
                                updateSyncBadgeUI();
                            }
                            if (st.updatedAt && st.updatedAt !== cmsState.updatedAt) {
                                const pullRes = await fetch('/api/cms', { cache: 'no-store' });
                                if (pullRes.ok) {
                                    const pullData = await pullRes.json();
                                    if (pullData && pullData.state) {
                                        cmsState = pullData.state;
                                        saveToLocalStorage();
                                        applyStateToRuntime();
                                        refreshOpenModalIfAny();
                                        showCmsToast('🟢 Đồng bộ Live Hostinger: Dữ liệu vừa được cập nhật!');
                                    }
                                }
                            }
                        } catch (e) {}
                    }, 15000);
                    return;
                }

                // Connect SSE stream for instant <50ms real-time updates (Node.js server)
                if (typeof EventSource !== 'undefined') {
                    sseSource = new EventSource('/api/stream');
                    sseSource.addEventListener('connected', (e) => {
                        const d = JSON.parse(e.data);
                        clientsCount = d.clientsCount || 1;
                        syncMode = 'server';
                        updateSyncBadgeUI();
                    });
                    sseSource.addEventListener('presence', (e) => {
                        const d = JSON.parse(e.data);
                        clientsCount = d.clientsCount || 1;
                        updateSyncBadgeUI();
                    });
                    sseSource.addEventListener('unit-update', (e) => {
                        const d = JSON.parse(e.data).payload;
                        if (d && d.project && d.code) {
                            if (!cmsState.units[d.project]) cmsState.units[d.project] = {};
                            cmsState.units[d.project][d.code] = d.changes;
                            cmsState.updatedAt = d.updatedAt;
                            saveToLocalStorage();
                            applyStateToRuntime();
                            refreshOpenModalIfAny();
                            showCmsToast(`🟢 Đồng bộ Live: Căn ${d.code} vừa được cập nhật!`);
                        }
                    });
                    sseSource.addEventListener('bulk-units', (e) => {
                        const d = JSON.parse(e.data).payload;
                        if (d && d.project && d.updates) {
                            if (!cmsState.units[d.project]) cmsState.units[d.project] = {};
                            Object.assign(cmsState.units[d.project], d.updates);
                            cmsState.updatedAt = d.updatedAt;
                            saveToLocalStorage();
                            applyStateToRuntime();
                            refreshOpenModalIfAny();
                            showCmsToast(`🟢 Đồng bộ Live: Đã cập nhật ${Object.keys(d.updates).length} căn hộ!`);
                        }
                    });
                    sseSource.addEventListener('pin-update', (e) => {
                        const d = JSON.parse(e.data).payload;
                        if (d && Array.isArray(d.customPins)) {
                            cmsState.customPins = d.customPins;
                            saveToLocalStorage();
                            applyStateToRuntime();
                            refreshOpenModalIfAny();
                            showCmsToast('📍 Đồng bộ Live: Điểm ghim 3D đã được cập nhật!');
                        }
                    });
                    sseSource.addEventListener('project-update', (e) => {
                        const d = JSON.parse(e.data).payload;
                        if (d) {
                            if (d.projects) cmsState.projects = d.projects;
                            if (d.towers) cmsState.towers = d.towers;
                            if (d.zones) cmsState.zones = d.zones;
                            saveToLocalStorage();
                            applyStateToRuntime();
                            refreshOpenModalIfAny();
                            showCmsToast('🏗️ Đồng bộ Live: Thông tin dự án đã được cập nhật!');
                        }
                    });
                    sseSource.addEventListener('full-sync', (e) => {
                        const d = JSON.parse(e.data).payload;
                        if (d && d.state) {
                            cmsState = d.state;
                            saveToLocalStorage();
                            applyStateToRuntime();
                            refreshOpenModalIfAny();
                        }
                    });
                    sseSource.addEventListener('reset', (e) => {
                        const d = JSON.parse(e.data).payload;
                        if (d && d.state) {
                            cmsState = d.state;
                            saveToLocalStorage();
                            applyStateToRuntime();
                            refreshOpenModalIfAny();
                            showCmsToast('🔄 Đã khôi phục dữ liệu gốc!');
                        }
                    });
                    sseSource.onerror = () => {
                        // Fallback if server restarts
                        updateSyncBadgeUI();
                    };
                }
                return;
            }
        } catch (err) {
            // Static host without /api/status (e.g., Netlify, Vercel static, GitHub Pages)
        }

        if (cmsState.cloudConfig && cmsState.cloudConfig.enabled && cmsState.cloudConfig.endpointUrl) {
            syncMode = 'cloud';
            updateSyncBadgeUI();
            await pullFromCloudEndpoint();
        } else {
            syncMode = 'local';
            updateSyncBadgeUI();
        }
    }

    async function pullFromCloudEndpoint() {
        const cfg = cmsState.cloudConfig;
        if (!cfg || !cfg.enabled || !cfg.endpointUrl) return;
        try {
            const headers = { 'Accept': 'application/json' };
            if (cfg.apiKey) {
                headers['X-Master-Key'] = cfg.apiKey;
                headers['Authorization'] = `Bearer ${cfg.apiKey}`;
            }
            const res = await fetch(cfg.endpointUrl, { headers, cache: 'no-store' });
            if (res.ok) {
                const json = await res.json();
                const remoteState = json.record || json.state || json;
                if (remoteState && remoteState.units) {
                    cmsState = remoteState;
                    syncMode = 'cloud';
                    saveToLocalStorage();
                    applyStateToRuntime();
                    updateSyncBadgeUI();
                    showCmsToast('☁️ Đã đồng bộ dữ liệu mới nhất từ Cloud!');
                }
            }
        } catch (err) {
            console.warn('[CMS Cloud Pull]', err.message);
        }
    }

    async function pushToCloudEndpoint() {
        const cfg = cmsState.cloudConfig;
        if (!cfg || !cfg.enabled || !cfg.endpointUrl) return;
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (cfg.apiKey) {
                headers['X-Master-Key'] = cfg.apiKey;
                headers['Authorization'] = `Bearer ${cfg.apiKey}`;
            }
            await fetch(cfg.endpointUrl, {
                method: 'PUT',
                headers,
                body: JSON.stringify(cmsState)
            });
            syncMode = 'cloud';
            updateSyncBadgeUI();
        } catch (err) {
            console.warn('[CMS Cloud Push]', err.message);
        }
    }

    function broadcastLocalAndCloud() {
        cmsState.updatedAt = new Date().toISOString();
        saveToLocalStorage();
        if (bcChannel) {
            try { bcChannel.postMessage({ state: cmsState }); } catch (e) {}
        }
        if (cmsState.cloudConfig && cmsState.cloudConfig.enabled && cmsState.cloudConfig.endpointUrl) {
            pushToCloudEndpoint();
        }
    }

    // =========================================================================
    // 3. MUTATION API (UNIT, BATCH, PIN, PROJECT, RESET)
    // =========================================================================
    async function commitServer(action, payload) {
        const token = sessionStorage.getItem('ghub_cms_jwt');
        if (!token) { showCmsToast('Vui lòng đăng nhập quản trị để lưu thay đổi.'); window.location.assign('/admin'); throw new Error('Chưa đăng nhập.'); }
        const response = await fetch('/api/admin/save', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ action, payload }) });
        const data = await response.json();
        if (!response.ok || !data.ok) { showCmsToast(data.error || 'Thay đổi chưa được lưu.'); throw new Error(data.error || 'Không thể lưu dữ liệu.'); }
        cmsState = data.state;
        applyStateToRuntime();
        broadcastLocalAndCloud();
        return data;
    }
    async function saveUnitChange(project, code, changes) {
        await commitServer('update_unit', { project, code, changes });
        showCmsToast('✅ Đã lưu căn ' + code);
    }
    async function saveBatchUnitChanges(project, updatesMap) {
        await commitServer('bulk_units', { project, updates: updatesMap });
        showCmsToast('✅ Đã cập nhật ' + Object.keys(updatesMap).length + ' căn hộ.');
    }
    async function saveCustomPin(pin, action = 'upsert') {
        await commitServer(action === 'delete' ? 'delete_pin' : 'save_pin', action === 'delete' ? { id: pin.id } : { pin });
        showCmsToast(action === 'delete' ? 'Đã xóa điểm ghim.' : 'Đã lưu điểm ghim.');
    }
    async function saveProjectMeta(projectsObj) {
        for (const [project, info] of Object.entries(projectsObj)) await commitServer('update_project', { project, info });
        showCmsToast('Đã lưu thông tin dự án.');
    }
    // =========================================================================
    // 4. CUSTOM 3D MAP PINS & INTERACTIVE PLACEMENT ON MAP
    // =========================================================================
    function getActiveMapInstance() {
        if ((window.SHOWROOM_APP || window.MGC_APP) && typeof (window.SHOWROOM_APP || window.MGC_APP).getMap === 'function') return (window.SHOWROOM_APP || window.MGC_APP).getMap();
        if (window.PORTAL_APP && typeof window.PORTAL_APP.getMap === 'function') return window.PORTAL_APP.getMap();
        return null;
    }

    function getCurrentProjectKey() {
        if (isMgcPage) return SHOWROOM_KEY;
        if (window.PORTAL_APP && typeof window.PORTAL_APP.getCurrentProject === 'function') {
            return window.PORTAL_APP.getCurrentProject();
        }
        return 'mgc';
    }

    function renderCustomMapPins() {
        for (const m of customMapMarkers) {
            try { m.remove(); } catch (e) {}
        }
        customMapMarkers = [];

        const map = getActiveMapInstance();
        if (!map || typeof maplibregl === 'undefined') return;

        const curProj = getCurrentProjectKey();
        const pins = (cmsState.customPins || []).filter(p => !p.project || p.project === 'all' || p.project === curProj);

        for (const pin of pins) {
            const el = document.createElement('div');
            el.className = 'cms-custom-pin';
            const color = pin.color || '#10b981';
            el.innerHTML = `
                <div class="cms-pin-pill" style="border-color:${color};">
                    <span class="cms-pin-dot" style="background:${color}; box-shadow:0 0 8px ${color};"></span>
                    <span class="cms-pin-txt">${escapeHtml(pin.title)}</span>
                    ${editPinsDragMode ? '<span style="font-size:10px; color:#fcd34d; margin-left:4px;">✥ Kéo</span>' : ''}
                </div>
            `;
            el.onclick = (ev) => {
                ev.stopPropagation();
                map.flyTo({
                    center: [pin.lng, pin.lat],
                    zoom: pin.zoom || 17.4,
                    pitch: pin.pitch || 62,
                    bearing: pin.bearing || 0,
                    duration: 1200
                });
                openPinInspectorPopup(pin);
            };

            const marker = new maplibregl.Marker({
                element: el,
                draggable: !!editPinsDragMode
            })
                .setLngLat([pin.lng, pin.lat])
                .addTo(map);

            marker.on('dragend', () => {
                const ll = marker.getLngLat();
                pin.lng = Number(ll.lng.toFixed(6));
                pin.lat = Number(ll.lat.toFixed(6));
                saveCustomPin(pin, 'upsert');
            });

            customMapMarkers.push(marker);
        }
    }

    function updateLandmarksInMgcDrawer() {
        if (!isMgcPage) return;
        const container = document.getElementById('landmarkListContainer');
        if (!container) return;

        if ((window.SHOWROOM_APP || window.MGC_APP) && typeof (window.SHOWROOM_APP || window.MGC_APP).initLandmarksList === 'function') {
            (window.SHOWROOM_APP || window.MGC_APP).initLandmarksList();
        }

        const customForMgc = (cmsState.customPins || []).filter(p => !p.project || p.project === SHOWROOM_KEY || p.project === 'all');
        const customHtml = customForMgc.map(p => `
            <div class="u-card" style="border-color:${p.color || '#06b6d4'};" onclick="window.flyToPreset(${p.lng}, ${p.lat}, ${p.zoom || 17.4}, ${p.pitch || 62}, ${p.bearing || 0})">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <div class="u-code" style="font-size:12.5px; color:${p.color || '#22d3ee'};">${escapeHtml(p.title)}</div>
                    <button class="mini-btn" onclick="event.stopPropagation(); window.GHUB_CMS.openPinEditModal('${p.id}')">✏️ Sửa</button>
                </div>
                <div style="font-size:11px; color:#cbd5e1;">${p.desc || p.category || ''}</div>
            </div>
        `).join('');

        const addBtnHtml = `
            <div style="display:flex; gap:6px; margin-bottom:8px;">
                <button class="cta-btn" style="flex:1; background:linear-gradient(135deg,#0ea5e9,#0284c7); color:#fff;" onclick="window.GHUB_CMS.startPinPlacementMode()">
                    📍+ Chấm Điểm Ghim Mới Trên Bản Đồ
                </button>
                <button class="cta-btn" style="background:rgba(229,184,105,0.2); border:1px solid #e5b869; color:#fcd34d;" onclick="window.GHUB_CMS.captureCurrentCameraAsPin()">
                    📸 Lưu Góc Nhìn Này
                </button>
            </div>
        `;
        container.innerHTML = addBtnHtml + customHtml + container.innerHTML;
    }

    function startPinPlacementMode() {
        const map = getActiveMapInstance();
        if (!map) return;
        closeCMSModal();
        pinPlacementMode = true;
        map.getCanvas().style.cursor = 'crosshair';
        showCmsToast('🎯 Hãy CLICK vào vị trí bất kỳ trên bản đồ 3D để đặt Điểm Ghim mới (Nhấn ESC để hủy)...', 5000);

        const onClickMap = (e) => {
            if (!pinPlacementMode) return;
            pinPlacementMode = false;
            map.getCanvas().style.cursor = '';
            map.off('click', onClickMap);

            const newPin = {
                id: 'pin_' + Date.now(),
                project: getCurrentProjectKey(),
                title: '📍 Điểm nhấn tiện ích mới',
                category: 'Tiện ích / Góc nhìn 3D',
                desc: 'Mô tả điểm nhấn quy hoạch hoặc tiện ích.',
                color: '#10b981',
                lng: Number(e.lngLat.lng.toFixed(6)),
                lat: Number(e.lngLat.lat.toFixed(6)),
                zoom: Number(map.getZoom().toFixed(2)),
                pitch: Math.round(map.getPitch()),
                bearing: Math.round(map.getBearing())
            };
            openPinEditModal(newPin);
        };

        map.once('click', onClickMap);
    }

    function captureCurrentCameraAsPin() {
        const map = getActiveMapInstance();
        if (!map) return;
        const c = map.getCenter();
        const newPin = {
            id: 'pin_' + Date.now(),
            project: getCurrentProjectKey(),
            title: '🎥 Góc nhìn 3D mới',
            category: 'Góc máy 3D',
            desc: 'Góc nhìn phối cảnh 3D đã lưu.',
            color: '#f59e0b',
            lng: Number(c.lng.toFixed(6)),
            lat: Number(c.lat.toFixed(6)),
            zoom: Number(map.getZoom().toFixed(2)),
            pitch: Math.round(map.getPitch()),
            bearing: Math.round(map.getBearing())
        };
        openPinEditModal(newPin);
    }

    function openPinInspectorPopup(pin) {
        if (window.PORTAL_APP && typeof window.PORTAL_APP.showInspector === 'function') {
            window.PORTAL_APP.showInspector({
                type: pin.category || 'Điểm nhấn 3D',
                title: pin.title,
                area: `${pin.lng.toFixed(4)}, ${pin.lat.toFixed(4)}`,
                desc: `${pin.desc || ''}<br><div style="margin-top:10px; display:flex; gap:6px;">
                    <button class="glass-btn primary" onclick="window.GHUB_CMS.openPinEditModal('${pin.id}')">✏️ Chỉnh sửa Ghim</button>
                    <button class="glass-btn" style="color:#f87171;" onclick="window.GHUB_CMS.deletePinById('${pin.id}')">🗑️ Xóa</button>
                </div>`,
                bbox: null
            });
        } else {
            openPinEditModal(pin.id);
        }
    }

    // =========================================================================
    // 5. UI INJECTION: STYLES, TOP TOOLBAR BADGE, QUICK EDITORS & CMS STUDIO MODAL
    // =========================================================================
    function injectCMSStyles() {
        const style = document.createElement('style');
        style.textContent = `
            .cms-top-group {
                display: inline-flex; align-items: center; gap: 6px;
            }
            @media (max-width: 768px) {
                .cms-top-group { display: none !important; }
            }
            .cms-sync-pill {
                display: inline-flex; align-items: center; gap: 6px;
                background: rgba(15, 23, 42, 0.9); border: 1px solid rgba(16, 185, 129, 0.45);
                color: #ecfdf5; font-size: 11.5px; font-weight: 700;
                padding: 6px 11px; border-radius: 9px; cursor: pointer;
                transition: all 0.2s; font-family: inherit;
            }
            .cms-sync-pill:hover { border-color: #fcd34d; transform: translateY(-1px); }
            .cms-pulse-dot {
                width: 8px; height: 8px; border-radius: 50%; background: #10b981;
                box-shadow: 0 0 8px #10b981; animation: cmsPulse 2s infinite;
            }
            @keyframes cmsPulse {
                0%, 100% { opacity: 1; transform: scale(1); }
                50% { opacity: 0.45; transform: scale(1.2); }
            }
            .cms-studio-btn {
                background: linear-gradient(135deg, #f59e0b, #d97706) !important;
                color: #08111e !important; font-weight: 800 !important;
                border: 1px solid #fcd34d !important; border-radius: 9px;
                padding: 7px 12px; font-size: 11.5px; cursor: pointer;
                display: inline-flex; align-items: center; gap: 5px;
                box-shadow: 0 4px 14px rgba(245, 158, 11, 0.35);
            }
            .cms-studio-btn:hover { filter: brightness(1.08); }

            /* Custom 3D Map Pin */
            .cms-custom-pin { z-index: 22; cursor: pointer; }
            .cms-pin-pill {
                background: rgba(11, 18, 30, 0.92); backdrop-filter: blur(8px);
                border: 1.5px solid #10b981; border-radius: 99px;
                padding: 5px 11px; color: #fff; font-size: 11.5px; font-weight: 700;
                display: flex; align-items: center; gap: 6px;
                box-shadow: 0 6px 18px rgba(0,0,0,0.55); transition: transform 0.18s;
                white-space: nowrap;
            }
            .cms-pin-pill:hover { transform: translateY(-2px) scale(1.05); }
            .cms-pin-dot { width: 8px; height: 8px; border-radius: 50%; }

            /* CMS Studio Full Modal */
            .cms-modal-overlay {
                position: fixed; inset: 0; background: rgba(4, 9, 18, 0.85);
                backdrop-filter: blur(14px); z-index: 9999; display: none;
                align-items: center; justify-content: center; padding: 18px;
                font-family: 'Be Vietnam Pro', 'Inter', sans-serif; color: #f8fafc;
            }
            .cms-modal-overlay.active { display: flex; }
            .cms-modal-window {
                background: #0f172a; border: 1px solid rgba(255,255,255,0.15);
                border-radius: 16px; width: min(1240px, 96vw); height: min(860px, 92vh);
                display: flex; flex-direction: column; overflow: hidden;
                box-shadow: 0 25px 70px rgba(0,0,0,0.85);
            }
            .cms-modal-header {
                padding: 14px 20px; background: rgba(8, 13, 24, 0.9);
                border-bottom: 1px solid rgba(255,255,255,0.12);
                display: flex; justify-content: space-between; align-items: center;
            }
            .cms-nav-tabs {
                display: flex; gap: 6px; padding: 10px 20px;
                background: rgba(15, 23, 42, 0.95); border-bottom: 1px solid rgba(255,255,255,0.1);
                overflow-x: auto;
            }
            .cms-tab-btn {
                background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1);
                color: #94a3b8; padding: 8px 14px; border-radius: 9px;
                font-size: 12px; font-weight: 700; cursor: pointer; font-family: inherit;
                white-space: nowrap; transition: 0.18s;
            }
            .cms-tab-btn:hover { color: #fff; background: rgba(255,255,255,0.1); }
            .cms-tab-btn.active {
                background: linear-gradient(135deg, #f59e0b, #d97706);
                color: #08111e; border-color: #fcd34d; font-weight: 800;
            }
            .cms-modal-content {
                flex: 1; overflow-y: auto; padding: 18px 20px;
            }
            .cms-table {
                width: 100%; border-collapse: collapse; font-size: 12px;
            }
            .cms-table th {
                background: rgba(8, 13, 24, 0.95); color: #e5b869;
                padding: 10px 8px; text-align: left; font-weight: 800;
                border-bottom: 1px solid rgba(255,255,255,0.15); position: sticky; top: 0; z-index: 5;
            }
            .cms-table td {
                padding: 7px 8px; border-bottom: 1px solid rgba(255,255,255,0.07);
                vertical-align: middle;
            }
            .cms-table tr:hover td { background: rgba(255,255,255,0.04); }
            .cms-inp, .cms-sel {
                background: rgba(8, 14, 26, 0.9); border: 1px solid rgba(255,255,255,0.16);
                color: #fff; padding: 6px 8px; border-radius: 7px; font-size: 12px;
                font-family: inherit; outline: none; width: 100%;
            }
            .cms-inp:focus, .cms-sel:focus { border-color: #22d3ee; }
            .cms-btn {
                background: rgba(255,255,255,0.09); border: 1px solid rgba(255,255,255,0.16);
                color: #fff; padding: 7px 13px; border-radius: 8px; font-size: 12px;
                font-weight: 700; cursor: pointer; font-family: inherit; transition: 0.15s;
                display: inline-flex; align-items: center; gap: 6px;
            }
            .cms-btn:hover { background: rgba(255,255,255,0.16); border-color: #e5b869; }
            .cms-btn.primary { background: linear-gradient(135deg, #10b981, #059669); border-color: #34d399; color: #fff; }
            .cms-btn.gold { background: linear-gradient(135deg, #f59e0b, #d97706); border-color: #fcd34d; color: #08111e; }
            .cms-btn.danger { background: rgba(239,68,68,0.2); border-color: #ef4444; color: #fca5a5; }
            .cms-card {
                background: rgba(26, 37, 58, 0.72); border: 1px solid rgba(255,255,255,0.12);
                border-radius: 12px; padding: 16px;
            }
            .cms-toast {
                position: fixed; bottom: 68px; right: 20px; z-index: 10005;
                background: rgba(15, 23, 42, 0.96); border: 1.5px solid #10b981;
                color: #ecfdf5; padding: 10px 16px; border-radius: 10px;
                font-size: 12.5px; font-weight: 700; box-shadow: 0 10px 30px rgba(0,0,0,0.6);
                transform: translateY(20px); opacity: 0; pointer-events: none;
                transition: all 0.22s ease; font-family: 'Be Vietnam Pro', sans-serif;
            }
            .cms-toast.show { transform: translateY(0); opacity: 1; }
        `;
        document.head.appendChild(style);
    }

    function injectTopBarControls() {
        // 1. Inject into masteri_grand_coast.html (.top-actions) or index.html (.header-actions)
        const targetBar = document.querySelector('.top-actions') || document.querySelector('.header-actions');
        if (targetBar) {
            const wrap = document.createElement('div');
            wrap.className = 'cms-top-group';
            wrap.innerHTML = `
                <button class="cms-sync-pill" id="cmsSyncBadge" onclick="window.GHUB_CMS.openCMSModal('deploy')" title="Trạng thái Đồng bộ Thời gian thực & Đăng tải Web App">
                    <span class="cms-pulse-dot" id="cmsSyncDot"></span>
                    <span id="cmsSyncText">Đồng Bộ Live</span>
                </button>
                <button class="action-pill glass-btn" onclick="window.GHUB_CMS.startPinPlacementMode()" title="Chấm điểm ghim mới trực tiếp trên bản đồ 3D">
                    📍+ Ghim 3D
                </button>
                <button class="cms-studio-btn" onclick="window.GHUB_CMS.openCMSModal('units')" title="Mở Trung tâm Quản trị Bảng hàng, Giá, Excel & Đăng tải">
                    🛠️ Quản Trị & Sửa
                </button>
            `;
            targetBar.insertBefore(wrap, targetBar.firstChild);
        }

        // 2. Create Modal Container & Toast
        const modalEl = document.createElement('div');
        modalEl.className = 'cms-modal-overlay';
        modalEl.id = 'cmsModalOverlay';
        modalEl.onclick = (e) => {
            if (e.target === modalEl) closeCMSModal();
        };
        modalEl.innerHTML = `
            <div class="cms-modal-window">
                <div class="cms-modal-header">
                    <div style="display:flex; align-items:center; gap:12px;">
                        <span style="background:linear-gradient(135deg,#f59e0b,#d97706); color:#08111e; font-weight:800; font-size:11px; padding:4px 9px; border-radius:6px;">LIVE CMS STUDIO v2.0</span>
                        <div>
                            <div style="font-size:15.5px; font-weight:800; color:#fff;" id="cmsModalTitle">TRUNG TÂM QUẢN TRỊ BẢNG HÀNG, BẢN ĐỒ 3D & ĐỒNG BỘ TRỰC TUYẾN</div>
                            <div style="font-size:11px; color:#94a3b8;" id="cmsModalSub">Mọi chỉnh sửa được lưu tự động và đồng bộ thời gian thực sang tất cả thiết bị & tab đang mở</div>
                        </div>
                    </div>
                    <div style="display:flex; gap:8px; align-items:center;">
                        <button class="cms-btn primary" onclick="window.GHUB_CMS.bakeToServerAndExport()">💾 Lưu & Đóng Gói Web</button>
                        <button class="cms-btn" onclick="window.GHUB_CMS.closeCMSModal()">✖ Đóng</button>
                    </div>
                </div>
                <div class="cms-nav-tabs" id="cmsNavTabs">
                    <button class="cms-tab-btn active" data-tab="units" onclick="window.GHUB_CMS.openCMSModal('units')">📋 1. Bảng Hàng & Giá (Live Spreadsheet)</button>
                    <button class="cms-tab-btn" data-tab="import" onclick="window.GHUB_CMS.openCMSModal('import')">📥 2. Nhập / Xuất Excel (CSV)</button>
                    <button class="cms-tab-btn" data-tab="pins" onclick="window.GHUB_CMS.openCMSModal('pins')">📍 3. Ghim Bản Đồ 3D & Góc Máy</button>
                    <button class="cms-tab-btn" data-tab="projects" onclick="window.GHUB_CMS.openCMSModal('projects')">🏗️ 4. Thông Tin Dự Án & Tòa</button>
                    <button class="cms-tab-btn" data-tab="deploy" onclick="window.GHUB_CMS.openCMSModal('deploy')">☁️ 5. Đồng Bộ & Đăng Tải (Deploy)</button>
                </div>
                <div class="cms-modal-content" id="cmsModalContent"></div>
            </div>
        `;
        document.body.appendChild(modalEl);

        const toastEl = document.createElement('div');
        toastEl.className = 'cms-toast';
        toastEl.id = 'cmsToast';
        document.body.appendChild(toastEl);

        updateSyncBadgeUI();
    }

    function updateSyncBadgeUI() {
        const dot = document.getElementById('cmsSyncDot');
        const txt = document.getElementById('cmsSyncText');
        if (!dot || !txt) return;

        if (syncMode === 'server') {
            dot.style.background = '#10b981';
            dot.style.boxShadow = '0 0 8px #10b981';
            txt.textContent = `Live Server (${clientsCount} online)`;
        } else if (syncMode === 'cloud') {
            dot.style.background = '#38bdf8';
            dot.style.boxShadow = '0 0 8px #38bdf8';
            txt.textContent = 'Cloud Sync: BẬT';
        } else {
            dot.style.background = '#f59e0b';
            dot.style.boxShadow = '0 0 8px #f59e0b';
            txt.textContent = 'Đồng Bộ Nội Bộ';
        }
    }

    let toastTimer = null;
    function showCmsToast(msg, duration = 2600) {
        const el = document.getElementById('cmsToast');
        if (!el) return;
        el.textContent = msg;
        el.classList.add('show');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('show'), duration);
    }

    // =========================================================================
    // 6. QUICK UNIT EDITOR & FULL 5-TAB CMS STUDIO MODAL
    // =========================================================================
    function quickSetUnitStatus(project, code, newStatus) {
        saveUnitChange(project, code, {
            status: newStatus,
            inStock: (newStatus === 'available' || newStatus === 'locked' || newStatus === 'sold') ? 1 : 0
        });
    }

    function openUnitEditorModal(project, code) {
        let unitData = null;
        if (project === SHOWROOM_KEY && SHOWROOM_DATA) {
            for (const fc of Object.values(SHOWROOM_DATA.towerUnits || {})) {
                const found = (fc.features || []).find(f => f.properties.code === code);
                if (found) { unitData = found.properties; break; }
            }
        }
        if (!unitData) return;

        let prices = {};
        try { prices = JSON.parse(unitData.prices || '{}'); } catch (e) {}
        const tts = prices.price_tts || unitData.priceFullVAT || 0;
        const ttc = prices.price_ttc || Math.round(tts * 1.05);
        const vay70 = prices.price_vay70 || Math.round(tts * 1.09);
        const vay50 = prices.price_vay50 || Math.round(tts * 1.07);

        const overlay = document.getElementById('cmsModalOverlay');
        overlay.classList.add('active');
        document.getElementById('cmsModalTitle').textContent = `✏️ CHỈNH SỬA CHI TIẾT CĂN HỘ: ${code}`;

        const content = document.getElementById('cmsModalContent');
        content.innerHTML = `
            <div class="cms-card" style="max-width:780px; margin:0 auto; display:flex; flex-direction:column; gap:14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(255,255,255,0.1); padding-bottom:10px;">
                    <div>
                        <span style="font-size:11px; color:#e5b869; font-weight:800;">TÒA ${unitData.tower} · TẦNG ${unitData.f} · TRỤC ${unitData.axis}</span>
                        <h3 style="font-size:20px; color:#fff; margin-top:2px;">Mã căn: ${unitData.code}</h3>
                    </div>
                    <button class="cms-btn" onclick="window.GHUB_CMS.openCMSModal('units')">⬅️ Về Bảng Hàng Tổng</button>
                </div>

                <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:12px;">
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Trạng thái Bảng hàng</label>
                        <select class="cms-sel" id="qeStatus">
                            <option value="available" ${unitData.status==='available'?'selected':''}>🟢 Còn trống (Available)</option>
                            <option value="locked" ${unitData.status==='locked'?'selected':''}>🟡 Đang khóa / Đặt cọc (Locked)</option>
                            <option value="sold" ${unitData.status==='sold'?'selected':''}>🔴 Đã bán (Sold)</option>
                            <option value="none" ${(!unitData.status||unitData.status==='none')?'selected':''}>⚪ Chưa mở bán</option>
                        </select>
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Nhãn Loại Căn Hộ</label>
                        <input type="text" class="cms-inp" id="qeTypeLabel" value="${unitData.unitTypeLabel || ''}" />
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Hiển thị trong Bảng hàng</label>
                        <select class="cms-sel" id="qeInStock">
                            <option value="1" ${unitData.inStock===1?'selected':''}>Có trong Bảng hàng</option>
                            <option value="0" ${unitData.inStock!==1?'selected':''}>Ẩn khỏi Bảng hàng</option>
                        </select>
                    </div>
                </div>

                <div style="background:rgba(0,0,0,0.28); padding:12px; border-radius:10px; border:1px solid rgba(229,184,105,0.3);">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <span style="font-size:12px; font-weight:800; color:#e5b869;">💰 BẢNG GIÁ 4 PHƯƠNG ÁN THANH TOÁN (VNĐ)</span>
                        <button class="cms-btn" style="padding:4px 9px; font-size:11px;" onclick="window.GHUB_CMS.autoCalcUnitPrices()">⚡ Tự tính TTC (+5%) & Vay (+9%) từ Giá TTS</button>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                        <div>
                            <label style="font-size:11px; color:#34d399; display:block; margin-bottom:4px;">1. Giá Thanh Toán Sớm (TTS - VNĐ)</label>
                            <input type="number" step="10000000" class="cms-inp" id="qePriceTts" value="${Math.round(tts)}" />
                        </div>
                        <div>
                            <label style="font-size:11px; color:#fcd34d; display:block; margin-bottom:4px;">2. Giá Tiêu Chuẩn (TTC - VNĐ)</label>
                            <input type="number" step="10000000" class="cms-inp" id="qePriceTtc" value="${Math.round(ttc)}" />
                        </div>
                        <div>
                            <label style="font-size:11px; color:#22d3ee; display:block; margin-bottom:4px;">3. Giá Vay 70% HTLS 0% (VNĐ)</label>
                            <input type="number" step="10000000" class="cms-inp" id="qePriceVay70" value="${Math.round(vay70)}" />
                        </div>
                        <div>
                            <label style="font-size:11px; color:#cbd5e1; display:block; margin-bottom:4px;">4. Giá Vay 50% HTLS 0% (VNĐ)</label>
                            <input type="number" step="10000000" class="cms-inp" id="qePriceVay50" value="${Math.round(vay50)}" />
                        </div>
                    </div>
                </div>

                <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:10px;">
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">DT Thông thủy (m²)</label>
                        <input type="number" step="0.1" class="cms-inp" id="qeAreaNet" value="${unitData.areaNet || 0}" />
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">DT Tim tường (m²)</label>
                        <input type="number" step="0.1" class="cms-inp" id="qeAreaGross" value="${unitData.areaGross || 0}" />
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Hướng ban công</label>
                        <input type="text" class="cms-inp" id="qeDirection" value="${unitData.direction || ''}" />
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Góc nhìn Bearing (°)</label>
                        <input type="number" class="cms-inp" id="qeBearing" value="${Math.round(unitData.bearing || 0)}" />
                    </div>
                </div>

                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Tầm nhìn thực tế (View)</label>
                        <input type="text" class="cms-inp" id="qeViews" value="${unitData.views || ''}" />
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Ghi chú / Chính sách quà tặng riêng</label>
                        <input type="text" class="cms-inp" id="qeNote" placeholder="VD: Tặng gói nội thất 150tr, chiết khấu 2%..." value="${unitData.cmsNote || ''}" />
                    </div>
                </div>

                <div style="display:flex; justify-content:flex-end; gap:10px; padding-top:8px; border-top:1px solid rgba(255,255,255,0.1);">
                    <button class="cms-btn" onclick="window.GHUB_CMS.closeCMSModal()">Hủy</button>
                    <button class="cms-btn primary" onclick="window.GHUB_CMS.submitQuickUnitEdit('${project}', '${code}')">💾 Lưu & Đồng Bộ Thời Gian Thực</button>
                </div>
            </div>
        `;
    }

    function autoCalcUnitPrices() {
        const tts = Number(document.getElementById('qePriceTts').value) || 0;
        if (tts <= 0) return;
        document.getElementById('qePriceTtc').value = Math.round(tts * 1.05);
        document.getElementById('qePriceVay70').value = Math.round(tts * 1.09);
        document.getElementById('qePriceVay50').value = Math.round(tts * 1.07);
    }

    async function submitQuickUnitEdit(project, code) {
        const status = document.getElementById('qeStatus').value;
        const unitTypeLabel = document.getElementById('qeTypeLabel').value.trim();
        const inStock = Number(document.getElementById('qeInStock').value);
        const price_tts = Number(document.getElementById('qePriceTts').value) || 0;
        const price_ttc = Number(document.getElementById('qePriceTtc').value) || 0;
        const price_vay70 = Number(document.getElementById('qePriceVay70').value) || 0;
        const price_vay50 = Number(document.getElementById('qePriceVay50').value) || 0;
        const areaNet = Number(document.getElementById('qeAreaNet').value) || 0;
        const areaGross = Number(document.getElementById('qeAreaGross').value) || 0;
        const direction = document.getElementById('qeDirection').value.trim();
        const bearing = Number(document.getElementById('qeBearing').value) || 0;
        const views = document.getElementById('qeViews').value.trim();
        const cmsNote = document.getElementById('qeNote').value.trim();

        await saveUnitChange(project, code, {
            status,
            inStock,
            unitTypeLabel,
            price_tts,
            price_ttc,
            price_vay70,
            price_vay50,
            priceFullVAT: price_tts,
            areaNet,
            areaGross,
            direction,
            bearing,
            views,
            cmsNote
        });
        closeCMSModal();
    }

    function openCMSModal(tab = 'units') {
        window.location.assign('/admin'); return;
        activeCmsTab = tab;
        const overlay = document.getElementById('cmsModalOverlay');
        if (!overlay) return;
        overlay.classList.add('active');
        document.getElementById('cmsModalTitle').textContent = 'TRUNG TÂM QUẢN TRỊ BẢNG HÀNG, BẢN ĐỒ 3D & ĐỒNG BỘ TRỰC TUYẾN';

        document.querySelectorAll('#cmsNavTabs .cms-tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tab);
        });

        const content = document.getElementById('cmsModalContent');
        if (tab === 'units') renderTabUnits(content);
        else if (tab === 'import') renderTabImportExport(content);
        else if (tab === 'pins') renderTabPins(content);
        else if (tab === 'projects') renderTabProjects(content);
        else if (tab === 'deploy') renderTabDeploy(content);
    }

    function closeCMSModal() {
        const overlay = document.getElementById('cmsModalOverlay');
        if (overlay) overlay.classList.remove('active');
    }

    function refreshOpenModalIfAny() {
        const overlay = document.getElementById('cmsModalOverlay');
        if (overlay && overlay.classList.contains('active')) {
            const content = document.getElementById('cmsModalContent');
            if (activeCmsTab === 'units' && document.getElementById('cmsSpreadsheetBody')) {
                renderSpreadsheetRows();
            } else if (activeCmsTab === 'pins') {
                renderTabPins(content);
            } else if (activeCmsTab === 'deploy') {
                renderTabDeploy(content);
            }
        }
    }

    // -------------------------------------------------------------------------
    // TAB 1: LIVE SPREADSHEET UNIT & PRICE EDITOR
    // -------------------------------------------------------------------------
    function renderTabUnits(container) {
        container.innerHTML = `
            <div style="display:flex; flex-direction:column; gap:12px;">
                <div class="cms-card" style="display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; padding:12px;">
                    <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; flex:1;">
                        <select class="cms-sel" id="cmsFilterTower" style="width:140px;" onchange="window.GHUB_CMS.renderSpreadsheetRows()">
                            <option value="ALL">Tất cả 7 Tòa</option>
                            <option value="L1">Tòa L1</option>
                            <option value="Z1">Tòa Z1</option>
                            <option value="L2">Tòa L2</option>
                            <option value="Z2">Tòa Z2</option>
                            <option value="L3">Tòa L3</option>
                            <option value="L4">Tòa L4</option>
                            <option value="Z3">Tòa Z3</option>
                        </select>
                        <select class="cms-sel" id="cmsFilterScope" style="width:190px;" onchange="window.GHUB_CMS.renderSpreadsheetRows()">
                            <option value="STOCK">Căn trong Bảng hàng</option>
                            <option value="ALL">Toàn bộ 3,480 căn 3D</option>
                            <option value="EDITED">Căn đã chỉnh sửa</option>
                        </select>
                        <select class="cms-sel" id="cmsFilterStatus" style="width:150px;" onchange="window.GHUB_CMS.renderSpreadsheetRows()">
                            <option value="ALL">Mọi trạng thái</option>
                            <option value="available">🟢 Còn trống</option>
                            <option value="locked">🟡 Đang khóa/Cọc</option>
                            <option value="sold">🔴 Đã bán</option>
                            <option value="none">⚪ Chưa mở</option>
                        </select>
                        <input type="text" class="cms-inp" id="cmsFilterSearch" style="width:210px;" placeholder="🔎 Tìm mã căn, tầng, trục..." oninput="window.GHUB_CMS.renderSpreadsheetRows()" />
                    </div>
                    <div style="display:flex; gap:6px; align-items:center;">
                        <button class="cms-btn" onclick="window.GHUB_CMS.batchAdjustPricePercent()">📈 Tăng/Giảm Giá % Hàng Loạt</button>
                        <button class="cms-btn" onclick="window.GHUB_CMS.batchSetFilteredStatus('available')">🟢 Mở Bán Các Căn Đang Lọc</button>
                        <button class="cms-btn danger" onclick="window.GHUB_CMS.batchSetFilteredStatus('sold')">🔴 Đánh Dấu Đã Bán</button>
                    </div>
                </div>

                <div style="font-size:11.5px; color:#94a3b8; display:flex; justify-content:space-between;">
                    <span id="cmsSheetSummary">Đang hiển thị bảng hàng trực tuyến — Sửa trực tiếp trên từng ô để tự động lưu & đồng bộ.</span>
                    <span style="color:#34d399; font-weight:700;">💡 Mẹo: Đổi trạng thái hoặc giá sẽ cập nhật ngay lập tức lên Sa bàn 3D!</span>
                </div>

                <div style="max-height:58vh; overflow:auto; border:1px solid rgba(255,255,255,0.12); border-radius:12px;">
                    <table class="cms-table">
                        <thead>
                            <tr>
                                <th>Mã Căn</th>
                                <th>Tòa · Tầng</th>
                                <th>Loại</th>
                                <th>DT (m²)</th>
                                <th>Trạng Thái</th>
                                <th>Giá TTS (VNĐ)</th>
                                <th>Giá TTC (VNĐ)</th>
                                <th>Giá Vay 70% (VNĐ)</th>
                                <th>Hướng / View</th>
                                <th>Ghi Chú</th>
                                <th>Thao Tác</th>
                            </tr>
                        </thead>
                        <tbody id="cmsSpreadsheetBody"></tbody>
                    </table>
                </div>
            </div>
        `;
        renderSpreadsheetRows();
    }

    function getFilteredMgcUnitsForSheet() {
        if (!SHOWROOM_DATA || !SHOWROOM_DATA.towerUnits) return [];
        const towerF = (document.getElementById('cmsFilterTower') && document.getElementById('cmsFilterTower').value) || 'ALL';
        const scopeF = (document.getElementById('cmsFilterScope') && document.getElementById('cmsFilterScope').value) || 'STOCK';
        const statusF = (document.getElementById('cmsFilterStatus') && document.getElementById('cmsFilterStatus').value) || 'ALL';
        const q = ((document.getElementById('cmsFilterSearch') && document.getElementById('cmsFilterSearch').value) || '').trim().toUpperCase();
        const editedMap = (cmsState.units && cmsState.units[SHOWROOM_KEY]) || {};

        const res = [];
        for (const [tk, fc] of Object.entries(SHOWROOM_DATA.towerUnits)) {
            if (towerF !== 'ALL' && tk !== towerF) continue;
            for (const feat of (fc.features || [])) {
                const p = feat.properties;
                if (scopeF === 'STOCK' && p.inStock !== 1) continue;
                if (scopeF === 'EDITED' && !editedMap[p.code]) continue;
                if (statusF !== 'ALL' && (p.status || 'none') !== statusF) continue;
                if (q && !p.code.toUpperCase().includes(q) && !String(p.f).includes(q) && !(p.unitTypeLabel || '').toUpperCase().includes(q)) continue;
                res.push(feat);
            }
        }
        return res;
    }

    function renderSpreadsheetRows() {
        const tbody = document.getElementById('cmsSpreadsheetBody');
        if (!tbody) return;
        const list = getFilteredMgcUnitsForSheet();
        const summary = document.getElementById('cmsSheetSummary');
        if (summary) summary.textContent = `Tìm thấy ${list.length} căn hộ khớp bộ lọc (Hiển thị tối đa 150 dòng đầu để tối ưu tốc độ).`;

        const slice = list.slice(0, 150);
        tbody.innerHTML = slice.map(feat => {
            const p = feat.properties;
            let pr = {};
            try { pr = JSON.parse(p.prices || '{}'); } catch (e) {}
            const tts = Math.round(pr.price_tts || p.priceFullVAT || 0);
            const ttc = Math.round(pr.price_ttc || 0);
            const vay70 = Math.round(pr.price_vay70 || 0);

            return `
                <tr>
                    <td style="font-weight:800; color:#fcd34d; white-space:nowrap;">${p.code}</td>
                    <td style="white-space:nowrap;">Tòa <b>${p.tower}</b> · T${String(p.f).padStart(2,'0')}</td>
                    <td>
                        <input type="text" class="cms-inp" style="width:74px;" value="${p.unitTypeLabel || ''}"
                            onchange="window.GHUB_CMS.onInlineCellChange('${p.code}', 'unitTypeLabel', this.value)" />
                    </td>
                    <td>
                        <input type="number" step="0.1" class="cms-inp" style="width:68px;" value="${p.areaNet || 0}"
                            onchange="window.GHUB_CMS.onInlineCellChange('${p.code}', 'areaNet', Number(this.value))" />
                    </td>
                    <td>
                        <select class="cms-sel" style="width:128px; font-weight:700; color:${p.status==='available'?'#34d399':(p.status==='locked'?'#fbbf24':(p.status==='sold'?'#f87171':'#94a3b8'))};"
                            onchange="window.GHUB_CMS.quickSetUnitStatus('${SHOWROOM_KEY}', '${p.code}', this.value)">
                            <option value="available" ${p.status==='available'?'selected':''}>🟢 Còn trống</option>
                            <option value="locked" ${p.status==='locked'?'selected':''}>🟡 Đang khóa</option>
                            <option value="sold" ${p.status==='sold'?'selected':''}>🔴 Đã bán</option>
                            <option value="none" ${(!p.status||p.status==='none')?'selected':''}>⚪ Chưa mở</option>
                        </select>
                    </td>
                    <td>
                        <input type="number" step="10000000" class="cms-inp" style="width:130px; color:#34d399; font-weight:700;" value="${tts}"
                            onchange="window.GHUB_CMS.onInlineCellChange('${p.code}', 'price_tts', Number(this.value))" />
                    </td>
                    <td>
                        <input type="number" step="10000000" class="cms-inp" style="width:130px;" value="${ttc}"
                            onchange="window.GHUB_CMS.onInlineCellChange('${p.code}', 'price_ttc', Number(this.value))" />
                    </td>
                    <td>
                        <input type="number" step="10000000" class="cms-inp" style="width:130px;" value="${vay70}"
                            onchange="window.GHUB_CMS.onInlineCellChange('${p.code}', 'price_vay70', Number(this.value))" />
                    </td>
                    <td>
                        <input type="text" class="cms-inp" style="width:120px;" value="${p.direction || ''}"
                            onchange="window.GHUB_CMS.onInlineCellChange('${p.code}', 'direction', this.value)" />
                    </td>
                    <td>
                        <input type="text" class="cms-inp" style="width:130px;" placeholder="Ghi chú..." value="${p.cmsNote || ''}"
                            onchange="window.GHUB_CMS.onInlineCellChange('${p.code}', 'cmsNote', this.value)" />
                    </td>
                    <td style="white-space:nowrap;">
                        <button class="cms-btn" style="padding:4px 8px; font-size:11px;" onclick="window.GHUB_CMS.openUnitEditorModal('${SHOWROOM_KEY}', '${p.code}')">✏️ Chi tiết</button>
                    </td>
                </tr>
            `;
        }).join('');
    }

    function onInlineCellChange(code, field, value) {
        const changes = { [field]: value };
        if (field === 'price_tts') {
            changes.priceFullVAT = value;
        }
        saveUnitChange(SHOWROOM_KEY, code, changes);
    }

    function batchSetFilteredStatus(newStatus) {
        const list = getFilteredMgcUnitsForSheet();
        if (!list.length) return;
        const updates = {};
        for (const feat of list) {
            updates[feat.properties.code] = {
                status: newStatus,
                inStock: (newStatus === 'available' || newStatus === 'locked' || newStatus === 'sold') ? 1 : 0
            };
        }
        saveBatchUnitChanges(SHOWROOM_KEY, updates);
        renderSpreadsheetRows();
    }

    function batchAdjustPricePercent() {
        const list = getFilteredMgcUnitsForSheet();
        if (!list.length) return;
        const input = prompt(`Nhập % điều chỉnh giá cho ${list.length} căn đang lọc (VD: nhập 5 để tăng 5%, hoặc -3 để giảm 3%):`, '3');
        if (input === null) return;
        const pct = parseFloat(input);
        if (isNaN(pct) || pct === 0) return;

        const factor = 1 + (pct / 100);
        const updates = {};
        for (const feat of list) {
            const p = feat.properties;
            let pr = {};
            try { pr = JSON.parse(p.prices || '{}'); } catch (e) {}
            const tts = Math.round((pr.price_tts || p.priceFullVAT || 0) * factor);
            const ttc = Math.round((pr.price_ttc || tts * 1.05) * factor);
            const vay70 = Math.round((pr.price_vay70 || tts * 1.09) * factor);
            const vay50 = Math.round((pr.price_vay50 || tts * 1.07) * factor);
            if (tts > 0) {
                updates[p.code] = {
                    price_tts: tts,
                    price_ttc: ttc,
                    price_vay70: vay70,
                    price_vay50: vay50,
                    priceFullVAT: tts
                };
            }
        }
        saveBatchUnitChanges(SHOWROOM_KEY, updates);
        renderSpreadsheetRows();
    }

    // -------------------------------------------------------------------------
    // TAB 2: EXCEL CSV / GOOGLE SHEETS IMPORT & EXPORT
    // -------------------------------------------------------------------------
    function renderTabImportExport(container) {
        container.innerHTML = `
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:18px;">
                <div class="cms-card" style="display:flex; flex-direction:column; gap:12px;">
                    <h3 style="color:#fcd34d; font-size:15px;">📤 1. Xuất Bảng Hàng Ra Excel (.CSV) hoặc JSON</h3>
                    <p style="font-size:12px; color:#cbd5e1; line-height:1.5;">
                        Tải xuống toàn bộ bảng hàng hiện tại dưới định dạng chuẩn <b>Excel CSV (UTF-8 BOM)</b> để mở trực tiếp bằng Microsoft Excel / Google Sheets, chỉnh sửa hàng loạt rồi nạp lại.
                    </p>
                    <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:6px;">
                        <button class="cms-btn primary" onclick="window.GHUB_CMS.exportStockCSV('STOCK')">📊 Tải Bảng Hàng Excel (.CSV - 328 căn)</button>
                        <button class="cms-btn" onclick="window.GHUB_CMS.exportStockCSV('ALL')">🏢 Tải Toàn Bộ 3,480 Căn 3D (.CSV)</button>
                        <button class="cms-btn" onclick="window.GHUB_CMS.exportCMSJsonFile()">📦 Xuất File Backup (.JSON)</button>
                    </div>
                </div>

                <div class="cms-card" style="display:flex; flex-direction:column; gap:12px;">
                    <h3 style="color:#22d3ee; font-size:15px;">📥 2. Nhập File Excel (.CSV) Hoặc Backup (.JSON)</h3>
                    <p style="font-size:12px; color:#cbd5e1; line-height:1.5;">
                        Chọn file <code>.csv</code> hoặc <code>.json</code> từ máy tính để cập nhật trạng thái và bảng giá hàng trăm căn hộ cùng lúc.
                    </p>
                    <input type="file" accept=".csv,.json,.txt" class="cms-inp" onchange="window.GHUB_CMS.handleFileImport(this.files[0])" />
                </div>

                <div class="cms-card" style="grid-column:span 2; display:flex; flex-direction:column; gap:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <h3 style="color:#34d399; font-size:15px;">📋 3. Copy & Paste Trực Tiếp Từ Excel / Google Sheets</h3>
                        <button class="cms-btn primary" onclick="window.GHUB_CMS.parsePastedSpreadsheet()">⚡ Áp Dụng & Đồng Bộ Dữ Liệu Đã Dán</button>
                    </div>
                    <p style="font-size:11.5px; color:#94a3b8;">
                        Thứ tự cột hỗ trợ (phân tách bằng dấu phẩy <code>,</code> hoặc Tab khi copy từ Excel): <b>Mã căn, Trạng thái (available/locked/sold), Giá TTS, Giá TTC, Giá Vay 70%, Ghi chú</b>
                    </p>
                    <textarea id="cmsPasteArea" class="cms-inp" rows="8" style="font-family:monospace; line-height:1.5;" placeholder="Ví dụ copy từ Excel hoặc gõ trực tiếp:
C5L1-15-08, available, 5450000000, 5720000000, 5940000000, Tặng gói nội thất
C5L1-19-20, locked, 3250000000, 3410000000, 3540000000, Khách vừa cọc 100tr"></textarea>
                </div>
            </div>
        `;
    }

    function exportStockCSV(scope = 'STOCK') {
        if (!SHOWROOM_DATA || !SHOWROOM_DATA.towerUnits) return;
        const rows = [
            ['Ma_Can', 'Toa', 'Tang', 'Truc', 'Loai_Can', 'DT_Thong_Thuy', 'DT_Tim_Tuong', 'Trang_Thai', 'Gia_TTS', 'Gia_TTC', 'Gia_Vay_70', 'Gia_Vay_50', 'Huong', 'Tam_Nhin', 'Ghi_Chu']
        ];
        for (const fc of Object.values(SHOWROOM_DATA.towerUnits)) {
            for (const feat of (fc.features || [])) {
                const p = feat.properties;
                if (scope === 'STOCK' && p.inStock !== 1) continue;
                let pr = {};
                try { pr = JSON.parse(p.prices || '{}'); } catch (e) {}
                rows.push([
                    p.code,
                    p.tower,
                    p.f,
                    p.axis,
                    p.unitTypeLabel || '',
                    p.areaNet || 0,
                    p.areaGross || 0,
                    p.status || 'none',
                    Math.round(pr.price_tts || p.priceFullVAT || 0),
                    Math.round(pr.price_ttc || 0),
                    Math.round(pr.price_vay70 || 0),
                    Math.round(pr.price_vay50 || 0),
                    `"${(p.direction || '').replace(/"/g, '""')}"`,
                    `"${(p.views || '').replace(/"/g, '""')}"`,
                    `"${(p.cmsNote || '').replace(/"/g, '""')}"`
                ]);
            }
        }
        const csvContent = '\uFEFF' + rows.map(r => r.join(',')).join('\r\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `bang_hang_masteri_grand_coast_${scope.toLowerCase()}.csv`;
        a.click();
        showCmsToast('📊 Đã tải xuống file Excel CSV!');
    }

    function exportCMSJsonFile() {
        const blob = new Blob([JSON.stringify(cmsState, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'cms_db_backup.json';
        a.click();
        showCmsToast('📦 Đã tải xuống file JSON Backup!');
    }

    function handleFileImport(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            const text = e.target.result;
            if (file.name.endsWith('.json')) {
                try {
                    const parsed = JSON.parse(text);
                    mergeStateInto(cmsState, parsed.state || parsed);
                    applyStateToRuntime();
                    broadcastLocalAndCloud();
                    if (syncMode === 'server') {
                        fetch('/api/cms', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ state: cmsState })
                        });
                    }
                    showCmsToast('✅ Đã nạp file JSON thành công!');
                } catch (err) {
                    alert('File JSON không hợp lệ: ' + err.message);
                }
            } else {
                const area = document.getElementById('cmsPasteArea');
                if (area) area.value = text;
                parsePastedSpreadsheet(text);
            }
        };
        reader.readAsText(file, 'utf-8');
    }

    function parseNumClean(val) {
        if (!val) return 0;
        const s = String(val).replace(/[^\d.]/g, '');
        const n = parseFloat(s);
        if (isNaN(n)) return 0;
        // If user entered in Billions (e.g. 5.45), convert to VND
        return n < 1000 ? Math.round(n * 1e9) : Math.round(n);
    }

    function parsePastedSpreadsheet(rawOverride) {
        const text = rawOverride || (document.getElementById('cmsPasteArea') && document.getElementById('cmsPasteArea').value) || '';
        const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        if (!lines.length) return;

        const updates = {};
        for (const line of lines) {
            if (line.startsWith('Ma_Can') || line.startsWith('Mã căn')) continue;
            const cols = line.includes('\t') ? line.split('\t') : line.split(',');
            const code = (cols[0] || '').trim().replace(/^"|"$/g, '');
            if (!code) continue;

            // Detect full CSV export format (15 columns) vs quick 6-column format
            if (cols.length >= 10 && ['L1','Z1','L2','Z2','L3','L4','Z3'].includes((cols[1]||'').trim())) {
                const status = (cols[7] || 'available').trim().toLowerCase();
                const tts = parseNumClean(cols[8]);
                const ttc = parseNumClean(cols[9]) || Math.round(tts * 1.05);
                const vay70 = parseNumClean(cols[10]) || Math.round(tts * 1.09);
                const vay50 = parseNumClean(cols[11]) || Math.round(tts * 1.07);
                updates[code] = {
                    unitTypeLabel: (cols[4] || '').trim(),
                    areaNet: parseFloat(cols[5]) || undefined,
                    areaGross: parseFloat(cols[6]) || undefined,
                    status,
                    inStock: status !== 'none' ? 1 : 0,
                    price_tts: tts || undefined,
                    price_ttc: ttc || undefined,
                    price_vay70: vay70 || undefined,
                    price_vay50: vay50 || undefined,
                    priceFullVAT: tts || undefined,
                    cmsNote: (cols[14] || '').replace(/^"|"$/g, '').trim()
                };
            } else {
                const rawSt = (cols[1] || 'available').trim().toLowerCase();
                let status = 'available';
                if (rawSt.includes('lock') || rawSt.includes('khóa') || rawSt.includes('cọc')) status = 'locked';
                else if (rawSt.includes('sold') || rawSt.includes('bán')) status = 'sold';
                else if (rawSt.includes('none') || rawSt.includes('chưa')) status = 'none';

                const tts = parseNumClean(cols[2]);
                const ttc = parseNumClean(cols[3]) || (tts ? Math.round(tts * 1.05) : undefined);
                const vay70 = parseNumClean(cols[4]) || (tts ? Math.round(tts * 1.09) : undefined);
                const note = (cols[5] || '').replace(/^"|"$/g, '').trim();

                const chg = { status, inStock: status !== 'none' ? 1 : 0 };
                if (tts > 0) {
                    chg.price_tts = tts;
                    chg.price_ttc = ttc;
                    chg.price_vay70 = vay70;
                    chg.priceFullVAT = tts;
                }
                if (note) chg.cmsNote = note;
                updates[code] = chg;
            }
        }

        if (Object.keys(updates).length > 0) {
            saveBatchUnitChanges(SHOWROOM_KEY, updates);
        }
    }

    // -------------------------------------------------------------------------
    // TAB 3: VISUAL 3D PINS & CAMERA PRESETS EDITOR
    // -------------------------------------------------------------------------
    function renderTabPins(container) {
        const pins = cmsState.customPins || [];
        container.innerHTML = `
            <div style="display:flex; flex-direction:column; gap:14px;">
                <div class="cms-card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                    <div>
                        <h3 style="color:#fcd34d; font-size:15px;">📍 Quản Lý Điểm Ghim 3D & Góc Máy Quay</h3>
                        <p style="font-size:12px; color:#94a3b8;">Chấm điểm trực tiếp trên bản đồ 3D hoặc lưu góc nhìn hiện tại để làm kịch bản thuyết trình khách hàng.</p>
                    </div>
                    <div style="display:flex; gap:8px;">
                        <button class="cms-btn" onclick="window.GHUB_CMS.togglePinDragMode()">
                            ${editPinsDragMode ? '✅ Đang Bật Kéo Thả Ghim Trên Map' : '✥ Bật Kéo Thả Ghim Trên Bản Đồ'}
                        </button>
                        <button class="cms-btn gold" onclick="window.GHUB_CMS.captureCurrentCameraAsPin()">📸 Lưu Góc Nhìn 3D Hiện Tại</button>
                        <button class="cms-btn primary" onclick="window.GHUB_CMS.startPinPlacementMode()">🎯 Chấm Điểm Mới Trên Bản Đồ</button>
                    </div>
                </div>

                <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(340px, 1fr)); gap:12px;">
                    ${pins.map(p => `
                        <div class="cms-card" style="border-left:4px solid ${p.color || '#10b981'}; display:flex; flex-direction:column; gap:8px;">
                            <div style="display:flex; justify-content:space-between; align-items:start;">
                                <div>
                                    <span style="font-size:10px; text-transform:uppercase; color:#94a3b8;">Dự án: ${p.project || 'all'} · ${p.category || 'Tiện ích'}</span>
                                    <div style="font-size:14px; font-weight:800; color:#fff;">${p.title}</div>
                                </div>
                                <div style="display:flex; gap:5px;">
                                    <button class="cms-btn" style="padding:4px 8px; font-size:11px;" onclick="window.GHUB_CMS.openPinEditModal('${p.id}')">✏️ Sửa</button>
                                    <button class="cms-btn danger" style="padding:4px 8px; font-size:11px;" onclick="window.GHUB_CMS.deletePinById('${p.id}')">🗑️</button>
                                </div>
                            </div>
                            <div style="font-size:12px; color:#cbd5e1;">${p.desc || ''}</div>
                            <div style="font-size:11px; color:#94a3b8; font-family:monospace;">
                                Tọa độ: [${p.lng}, ${p.lat}] · Zoom ${p.zoom || 17} · Pitch ${p.pitch || 60}° · Bearing ${p.bearing || 0}°
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    function togglePinDragMode() {
        editPinsDragMode = !editPinsDragMode;
        renderCustomMapPins();
        refreshOpenModalIfAny();
        showCmsToast(editPinsDragMode ? '✥ Đã bật chế độ Kéo Thả ghim trên bản đồ 3D!' : 'Đã khóa vị trí ghim.');
    }

    function openPinEditModal(pinOrId) {
        let pin = typeof pinOrId === 'string'
            ? (cmsState.customPins || []).find(p => p.id === pinOrId)
            : pinOrId;
        if (!pin) return;

        const overlay = document.getElementById('cmsModalOverlay');
        overlay.classList.add('active');
        document.getElementById('cmsModalTitle').textContent = '📍 CHỈNH SỬA ĐIỂM GHIM 3D & GÓC MÁY QUAY';

        const content = document.getElementById('cmsModalContent');
        content.innerHTML = `
            <div class="cms-card" style="max-width:680px; margin:0 auto; display:flex; flex-direction:column; gap:12px;">
                <div style="display:grid; grid-template-columns:2fr 1fr 1fr; gap:10px;">
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Tên Điểm Ghim / Góc Nhìn</label>
                        <input type="text" class="cms-inp" id="peTitle" value="${pin.title || ''}" />
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Thuộc Dự Án</label>
                        <select class="cms-sel" id="peProject">
                            <option value="mgc" ${pin.project==='mgc'?'selected':''}>Masteri Grand Coast</option>
                        <option value="parkland" ${pin.project==='parkland'?'selected':''}>The Parkland</option>
                            <option value="vinhomes" ${pin.project==='vinhomes'?'selected':''}>Vinhomes Olympic</option>
                            <option value="hsg" ${pin.project==='hsg'?'selected':''}>Hanoi Seasons Garden</option>
                            <option value="lep" ${pin.project==='lep'?'selected':''}>Lumiere Essence Peak</option>
                            <option value="all" ${pin.project==='all'?'selected':''}>Tất cả dự án</option>
                        </select>
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Màu Sắc Ghim</label>
                        <input type="color" class="cms-inp" id="peColor" style="height:34px; padding:2px;" value="${pin.color || '#10b981'}" />
                    </div>
                </div>

                <div>
                    <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Phân loại / Nhãn phụ</label>
                    <input type="text" class="cms-inp" id="peCategory" value="${pin.category || ''}" />
                </div>

                <div>
                    <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Mô tả chi tiết</label>
                    <textarea class="cms-inp" id="peDesc" rows="3">${pin.desc || ''}</textarea>
                </div>

                <div style="display:grid; grid-template-columns:repeat(5, 1fr); gap:8px;">
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Kinh độ (Lng)</label>
                        <input type="number" step="0.00001" class="cms-inp" id="peLng" value="${pin.lng}" />
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Vĩ độ (Lat)</label>
                        <input type="number" step="0.00001" class="cms-inp" id="peLat" value="${pin.lat}" />
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Zoom</label>
                        <input type="number" step="0.1" class="cms-inp" id="peZoom" value="${pin.zoom || 17.4}" />
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Pitch (°)</label>
                        <input type="number" class="cms-inp" id="pePitch" value="${pin.pitch || 62}" />
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Bearing (°)</label>
                        <input type="number" class="cms-inp" id="peBearing" value="${pin.bearing || 0}" />
                    </div>
                </div>

                <div style="display:flex; justify-content:space-between; padding-top:10px; border-top:1px solid rgba(255,255,255,0.1);">
                    <button class="cms-btn" onclick="window.GHUB_CMS.useCurrentCameraForPinInputs()">📸 Lấy Góc Camera Hiện Tại</button>
                    <div style="display:flex; gap:8px;">
                        <button class="cms-btn" onclick="window.GHUB_CMS.openCMSModal('pins')">Quay Lại</button>
                        <button class="cms-btn primary" onclick="window.GHUB_CMS.submitPinEdit('${pin.id}')">💾 Lưu Điểm Ghim 3D</button>
                    </div>
                </div>
            </div>
        `;
    }

    function useCurrentCameraForPinInputs() {
        const map = getActiveMapInstance();
        if (!map) return;
        const c = map.getCenter();
        document.getElementById('peLng').value = c.lng.toFixed(6);
        document.getElementById('peLat').value = c.lat.toFixed(6);
        document.getElementById('peZoom').value = map.getZoom().toFixed(2);
        document.getElementById('pePitch').value = Math.round(map.getPitch());
        document.getElementById('peBearing').value = Math.round(map.getBearing());
        showCmsToast('📸 Đã lấy tọa độ và góc máy hiện tại!');
    }

    async function submitPinEdit(id) {
        const pin = {
            id,
            title: document.getElementById('peTitle').value.trim(),
            project: document.getElementById('peProject').value,
            color: document.getElementById('peColor').value,
            category: document.getElementById('peCategory').value.trim(),
            desc: document.getElementById('peDesc').value.trim(),
            lng: Number(document.getElementById('peLng').value),
            lat: Number(document.getElementById('peLat').value),
            zoom: Number(document.getElementById('peZoom').value),
            pitch: Number(document.getElementById('pePitch').value),
            bearing: Number(document.getElementById('peBearing').value)
        };
        await saveCustomPin(pin, 'upsert');
        openCMSModal('pins');
    }

    async function deletePinById(id) {
        await saveCustomPin({ id }, 'delete');
        refreshOpenModalIfAny();
    }

    // -------------------------------------------------------------------------
    // TAB 4: PROJECT & TOWER METADATA EDITOR
    // -------------------------------------------------------------------------
    function renderTabProjects(container) {
        const prj = cmsState.projects || {};
        container.innerHTML = `
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px;">
                ${Object.entries(prj).map(([k, v]) => `
                    <div class="cms-card" style="display:flex; flex-direction:column; gap:10px;">
                        <div style="font-size:12px; font-weight:800; color:#fcd34d; text-transform:uppercase;">Dự án: ${k.toUpperCase()}</div>
                        <div>
                            <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Tiêu đề chính</label>
                            <input type="text" class="cms-inp" id="prjTitle_${k}" value="${v.title || ''}" />
                        </div>
                        <div>
                            <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Tiêu đề phụ / Quy mô</label>
                            <input type="text" class="cms-inp" id="prjSub_${k}" value="${v.subtitle || ''}" />
                        </div>
                    </div>
                `).join('')}
                <div style="grid-column:span 2; display:flex; justify-content:space-between; align-items:center; margin-top:6px;">
                    <button class="cms-btn danger" onclick="window.GHUB_CMS.resetAllToFactory()">🔄 Khôi Phục Toàn Bộ Dữ Liệu Về Mặc Định Gốc</button>
                    <button class="cms-btn primary" onclick="window.GHUB_CMS.submitProjectsMeta()">💾 Lưu Thông Tin Các Dự Án</button>
                </div>
            </div>
        `;
    }

    async function submitProjectsMeta() {
        const out = {};
        for (const k of Object.keys(cmsState.projects || {})) {
            const tEl = document.getElementById(`prjTitle_${k}`);
            const sEl = document.getElementById(`prjSub_${k}`);
            out[k] = Object.assign({}, cmsState.projects[k], {
                title: tEl ? tEl.value.trim() : cmsState.projects[k].title,
                subtitle: sEl ? sEl.value.trim() : cmsState.projects[k].subtitle
            });
        }
        await saveProjectMeta(out);
    }

    async function resetAllToFactory() {
        if (!confirm('Bạn có chắc chắn muốn xóa các chỉnh sửa tạm và khôi phục bảng hàng về trạng thái gốc ban đầu?')) return;
        localStorage.removeItem(STORAGE_KEY);
        if (syncMode === 'server') {
            const res = await fetch('/api/cms/reset', { method: 'POST' });
            if (res.ok) {
                const d = await res.json();
                cmsState = d.state;
            }
        } else {
            cmsState.units = { mgc: {}, hsg: {}, lep: {}, parkland: {} };
        }
        applyStateToRuntime();
        broadcastLocalAndCloud();
        refreshOpenModalIfAny();
        showCmsToast('🔄 Đã khôi phục dữ liệu về mặc định gốc!');
    }

    // -------------------------------------------------------------------------
    // TAB 5: REAL-TIME SYNC & CLOUD / STATIC DEPLOYMENT HUB
    // -------------------------------------------------------------------------
    function renderTabDeploy(container) {
        const lanUrls = (serverInfo && serverInfo.lanUrls) || [];
        const cfg = cmsState.cloudConfig || {};
        const editedCount = Object.keys((cmsState.units && cmsState.units[SHOWROOM_KEY]) || {}).length;

        container.innerHTML = `
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
                <!-- 1. LIVE SERVER STATUS -->
                <div class="cms-card" style="display:flex; flex-direction:column; gap:10px; border-color:${syncMode==='server'?'#10b981':'rgba(255,255,255,0.12)'};">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <h3 style="color:#34d399; font-size:15px;">🟢 1. Máy Chủ Đồng Bộ Thời Gian Thực (Node.js Live Server)</h3>
                        <span style="font-size:11px; padding:3px 8px; border-radius:99px; background:${syncMode==='server'?'rgba(16,185,129,0.2)':'rgba(245,158,11,0.2)'}; color:${syncMode==='server'?'#34d399':'#fbbf24'}; font-weight:700;">
                            ${syncMode === 'server' ? `ĐANG KẾT NỐI (${clientsCount} thiết bị)` : 'ĐANG CHẠY CHẾ ĐỘ TĨNH / FILE'}
                        </span>
                    </div>
                    <p style="font-size:12px; color:#cbd5e1; line-height:1.5;">
                        Khi chạy bằng <code>chay_web_app.bat</code> (hoặc <code>node server.js</code>), mọi chỉnh sửa giá/trạng thái trên máy này sẽ <b>tự động nhảy tức thời (&lt;50ms)</b> trên tất cả điện thoại, iPad và máy tính khác đang mở!
                    </p>
                    ${lanUrls.length > 0 ? `
                        <div style="background:rgba(0,0,0,0.35); padding:10px; border-radius:8px; font-size:12px;">
                            <div style="color:#fcd34d; font-weight:700; margin-bottom:4px;">📱 Link mở trên Điện thoại / Máy tính bảng cùng Wi-Fi:</div>
                            ${lanUrls.map(u => `<div style="font-family:monospace; color:#22d3ee; margin-top:3px;">• <a href="${u}/masteri_grand_coast.html" target="_blank" style="color:#22d3ee;">${u}/masteri_grand_coast.html</a></div>`).join('')}
                        </div>
                    ` : ''}
                    <div style="display:flex; gap:8px; margin-top:4px;">
                        <button class="cms-btn primary" onclick="window.GHUB_CMS.bakeToServerAndExport()">
                            💾 Ghi Vĩnh Viễn Vào File (cms_state.js)
                        </button>
                        <button class="cms-btn" onclick="window.GHUB_CMS.downloadCmsStateJs()">
                            📥 Tải File cms_state.js (${editedCount} căn đã sửa)
                        </button>
                    </div>
                </div>

                <!-- 2. CLOUD SYNC FOR STATIC HOSTING -->
                <div class="cms-card" style="display:flex; flex-direction:column; gap:10px;">
                    <h3 style="color:#38bdf8; font-size:15px;">☁️ 2. Đồng Bộ Đám Mây (Khi Đăng Tải Lên Hosting Tĩnh)</h3>
                    <p style="font-size:12px; color:#cbd5e1; line-height:1.5;">
                        Nếu bạn đăng tải bộ file lên hosting tĩnh (<b>Netlify, Vercel, GitHub Pages, Hostinger</b>), bạn có thể dán đường dẫn REST API (như <b>JSONBin.io</b>, <b>Firebase Realtime DB</b>, hoặc Webhook) để các máy đồng bộ qua đám mây:
                    </p>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">Cloud JSON Endpoint URL (GET / PUT)</label>
                        <input type="text" class="cms-inp" id="cloudUrlInp" placeholder="VD: https://api.jsonbin.io/v3/b/672... hoặc https://.../cms.json" value="${cfg.endpointUrl || ''}" />
                    </div>
                    <div style="display:grid; grid-template-columns:1fr auto; gap:8px; align-items:end;">
                        <div>
                            <label style="font-size:11px; color:#94a3b8; display:block; margin-bottom:4px;">API Key / Master Key (Tùy chọn)</label>
                            <input type="password" class="cms-inp" id="cloudKeyInp" placeholder="X-Master-Key hoặc Bearer Token..." value="${cfg.apiKey || ''}" />
                        </div>
                        <label style="display:flex; align-items:center; gap:6px; font-size:12px; cursor:pointer; padding-bottom:6px;">
                            <input type="checkbox" id="cloudEnabledChk" ${cfg.enabled ? 'checked' : ''} /> Bật Cloud Sync
                        </label>
                    </div>
                    <div style="display:flex; gap:8px; margin-top:4px;">
                        <button class="cms-btn gold" onclick="window.GHUB_CMS.saveCloudSettings()">☁️ Lưu & Đồng Bộ Lên Đám Mây</button>
                        <button class="cms-btn" onclick="window.GHUB_CMS.pullFromCloudEndpoint()">🔄 Kéo Dữ Liệu Từ Đám Mây Về</button>
                    </div>
                </div>

                <!-- 3. READY-TO-DEPLOY PLATFORMS GUIDE -->
                <div class="cms-card" style="grid-column:span 2; display:flex; flex-direction:column; gap:10px;">
                    <h3 style="color:#fcd34d; font-size:15px;">🚀 3. Hướng Dẫn Đăng Tải (Deploy) Lên Internet</h3>
                    <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:12px; font-size:12px; line-height:1.55;">
                        <div style="background:rgba(0,0,0,0.28); padding:12px; border-radius:10px; border:1px solid rgba(255,255,255,0.08);">
                            <div style="font-weight:800; color:#22d3ee; margin-bottom:4px;">Cách 1: Kéo-Thả Netlify / Vercel / Hostinger</div>
                            <p style="color:#cbd5e1;">Đã tích hợp sẵn <code>vercel.json</code>, <code>netlify.toml</code> và <code>cms_state.js</code>. Chỉ cần bấm <b>"Lưu & Đóng Gói Web"</b> rồi kéo nguyên thư mục lên <a href="https://app.netlify.com/drop" target="_blank" style="color:#38bdf8;">Netlify Drop</a>, Vercel hoặc File Manager của Hostinger.</p>
                        </div>
                        <div style="background:rgba(0,0,0,0.28); padding:12px; border-radius:10px; border:1px solid rgba(255,255,255,0.08);">
                            <div style="font-weight:800; color:#34d399; margin-bottom:4px;">Cách 2: Deploy Full-Stack (Render / Railway / VPS)</div>
                            <p style="color:#cbd5e1;">Đã có sẵn <code>server.js</code> và <code>package.json</code> (lệnh chạy: <code>npm start</code>). Khi đưa lên Railway, Render hoặc VPS Node.js, web app sẽ tự động có cơ sở dữ liệu và đồng bộ SSE thời gian thực cho mọi người dùng!</p>
                        </div>
                        <div style="background:rgba(0,0,0,0.28); padding:12px; border-radius:10px; border:1px solid rgba(255,255,255,0.08);">
                            <div style="font-weight:800; color:#fcd34d; margin-bottom:4px;">Cách 3: Chạy Server Nội Bộ Sự Kiện Mở Bán</div>
                            <p style="color:#cbd5e1;">Nhấp đúp vào <code>chay_web_app.bat</code> trên máy chủ tại sàn giao dịch. Toàn bộ nhân viên kinh doanh dùng điện thoại/iPad kết nối chung Wi-Fi sẽ thấy bảng hàng 3D nhảy màu <b>Đã bán / Đang khóa</b> theo thời gian thực!</p>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    async function saveCloudSettings() {
        const endpointUrl = document.getElementById('cloudUrlInp').value.trim();
        const apiKey = document.getElementById('cloudKeyInp').value.trim();
        const enabled = document.getElementById('cloudEnabledChk').checked;
        cmsState.cloudConfig = { enabled, endpointUrl, apiKey };
        broadcastLocalAndCloud();
        if (syncMode === 'server') {
            await fetch('/api/cms', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ state: cmsState })
            });
        }
        updateSyncBadgeUI();
        showCmsToast('☁️ Đã lưu cấu hình Cloud Sync!');
    }

    async function bakeToServerAndExport() {
        broadcastLocalAndCloud();
        if (syncMode === 'server') {
            try {
                const res = await fetch('/api/publish', { method: 'POST' });
                if (res.ok) {
                    showCmsToast('💾 Đã ghi vĩnh viễn toàn bộ chỉnh sửa vào cms_state.js và cms_db.json trên máy chủ!', 4000);
                    return;
                }
            } catch (e) {}
        }
        downloadCmsStateJs();
    }

    function downloadCmsStateJs() {
        const jsContent = `/**
 * G-HUB 3D DIGITAL TWIN — SHARED CMS STATE (AUTO-SYNCED)
 * Đóng gói lúc: ${new Date().toISOString()}
 */
window.CMS_INITIAL_STATE = ${JSON.stringify(cmsState, null, 2)};
`;
        const blob = new Blob([jsContent], { type: 'application/javascript;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'cms_state.js';
        a.click();
        showCmsToast('📥 Đã tải file cms_state.js! Hãy chép đè vào thư mục web để cập nhật bản tĩnh.', 4000);
    }

    // =========================================================================
    // 7. EXPOSE GLOBAL API & INITIALIZE
    // =========================================================================
    window.GHUB_CMS = {
        getState: () => cmsState,
        openCMSModal,
        closeCMSModal,
        openUnitEditorModal,
        autoCalcUnitPrices,
        submitQuickUnitEdit,
        quickSetUnitStatus,
        renderSpreadsheetRows,
        onInlineCellChange,
        batchSetFilteredStatus,
        batchAdjustPricePercent,
        exportStockCSV,
        exportCMSJsonFile,
        handleFileImport,
        parsePastedSpreadsheet,
        startPinPlacementMode,
        captureCurrentCameraAsPin,
        togglePinDragMode,
        openPinEditModal,
        useCurrentCameraForPinInputs,
        submitPinEdit,
        deletePinById,
        submitProjectsMeta,
        resetAllToFactory,
        saveCloudSettings,
        pullFromCloudEndpoint,
        bakeToServerAndExport,
        downloadCmsStateJs
    };

    window.addEventListener('ghub:project-loaded', applyStateToRuntime);
    function boot() {
        injectCMSStyles();
        injectTopBarControls();
        // Wait briefly for map & data bootstrap to finish
        setTimeout(() => {
            applyStateToRuntime();
            initSyncConnections();
        }, 250);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();


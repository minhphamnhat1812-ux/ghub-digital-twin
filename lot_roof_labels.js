/**
 * LUK-TK 3D/2D Lot Code + Area Roof Labels, 2D Red Parcel Boundaries,
 * Street Name Labels, and Landscape Trees Renderer.
 */
(function () {
  'use strict';

  /**
   * Creates a high-performance custom 3D WebGL layer that renders
   * 2-line [Lot Code + Area (m²)] labels directly on top of 3D villa roofs
   * (at z = height + 0.35m in 3D mode, or z = 0.35m in 2D mode).
   */
  window.createLotRoofLabelsLayer = function (layerId, center, lotsFeatures, lotsMeta, getIs3DFn) {
    const X = 64, Yt = 8, Xt = 0.82, Zt = [14.1, 15.1];
    const origin = maplibregl.MercatorCoordinate.fromLngLat(center, 0);
    const meterScale = origin.meterInMercatorCoordinateUnits();

    const toMeters = (ll) => {
      const m = maplibregl.MercatorCoordinate.fromLngLat(ll, 0);
      return [(m.x - origin.x) / meterScale, -(m.y - origin.y) / meterScale];
    };

    const fmtArea = (a) => {
      if (!a) return '';
      const val = Math.round(Number(a) * 10) / 10;
      return `${val.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} m²`;
    };

    const items = (lotsFeatures || []).map(f => {
      const props = f.properties || {};
      const code = props.code || f.id;
      const meta = (lotsMeta && lotsMeta[code]) || {};
      const ring = (f.geometry && f.geometry.coordinates && f.geometry.coordinates[0]) || [];
      return {
        code: String(code || ''),
        ring,
        h: Number(props.h || meta.height || 14.4),
        color: props.color || meta.color || '#e3ddd3',
        area: meta.area || props.area || 0
      };
    }).filter(it => it.code && it.ring.length >= 3);

    const texts = items.map(it => [it.code, fmtArea(it.area)]);
    const chars = [...new Set(texts.flat().join(''))];

    // 1. Build 2-channel Glyph Atlas (R = foreground fill, G = stroke halo)
    const cellH = Math.round(X * 1.25) + Yt * 2;
    const rows = Math.max(1, Math.ceil(chars.length / 12));
    const texW = 1024;
    const texH = Math.pow(2, Math.ceil(Math.log2(Math.max(rows * cellH, 2))));

    const makeCanvas = () => Object.assign(document.createElement('canvas'), { width: texW, height: texH });
    const cFg = makeCanvas(), cBg = makeCanvas();
    const ctxFg = cFg.getContext('2d'), ctxBg = cBg.getContext('2d');
    const fontStr = `700 ${X}px Inter, "SF Pro Text", "Segoe UI", system-ui, -apple-system, sans-serif`;

    for (const ctx of [ctxFg, ctxBg]) {
      ctx.font = fontStr;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ctx.strokeStyle = '#fff';
      ctx.lineJoin = 'round';
    }
    ctxBg.lineWidth = X * 0.28;

    const glyphs = new Map();
    chars.forEach((ch, idx) => {
      const ax = (idx % 12) * 80;
      const ay = Math.floor(idx / 12) * cellH;
      const advW = ctxFg.measureText(ch).width;
      const gx = ax + Yt;
      const gy = ay + cellH / 2;
      ctxFg.fillText(ch, gx, gy);
      ctxBg.strokeText(ch, gx, gy);
      ctxBg.fillText(ch, gx, gy);
      glyphs.set(ch, {
        u0: ax / texW,
        v0: ay / texH,
        u1: (ax + 80) / texW,
        v1: (ay + cellH) / texH,
        adv: advW / X,
        w: 80 / X
      });
    });

    const fgData = ctxFg.getImageData(0, 0, texW, texH).data;
    const bgData = ctxBg.getImageData(0, 0, texW, texH).data;
    const atlasBytes = new Uint8Array(texW * texH * 4);
    for (let i = 0; i < texW * texH; i++) {
      atlasBytes[i * 4] = fgData[i * 4 + 3];
      atlasBytes[i * 4 + 1] = bgData[i * 4 + 3];
      atlasBytes[i * 4 + 2] = 0;
      atlasBytes[i * 4 + 3] = 255;
    }

    const cellHM = cellH / X;
    const textWidth = (str) => [...str].reduce((acc, ch) => acc + (glyphs.get(ch)?.adv ?? 0.5), 0);

    const parseHex = (hex) => {
      const n = parseInt((hex || '#ffffff').replace('#', '').slice(0, 6), 16) || 0;
      return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
    };
    const luma = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;

    const posArr = [], uvArr = [], fgArr = [], bgArr = [], idxArr = [];

    items.forEach((it, idx) => {
      const ringM = it.ring.map(toMeters);
      if (ringM.length < 3) return;
      let rx = 1, ry = 0, maxLen = 0;
      for (let i = 0; i < ringM.length - 1; i++) {
        const dx = ringM[i + 1][0] - ringM[i][0];
        const dy = ringM[i + 1][1] - ringM[i][1];
        const len = Math.hypot(dx, dy);
        if (len > maxLen) {
          maxLen = len;
          rx = dx / len;
          ry = dy / len;
        }
      }
      if (rx < -1e-6 || (Math.abs(rx) < 1e-6 && ry < 0)) {
        rx = -rx;
        ry = -ry;
      }
      const ux = -ry, uy = rx;
      let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
      for (const [px, py] of ringM) {
        const u = px * rx + py * ry;
        const v = px * ux + py * uy;
        if (u < uMin) uMin = u;
        if (u > uMax) uMax = u;
        if (v < vMin) vMin = v;
        if (v > vMax) vMax = v;
      }

      const [codeStr, areaStr] = texts[idx];
      const wCode = textWidth(codeStr);
      const wArea = areaStr ? textWidth(areaStr) * Xt : 0;
      const totalH = areaStr ? 1.92 : 1.0;
      const scale = Math.min(
        (uMax - uMin) * 0.88 / Math.max(wCode, wArea, 0.001),
        (vMax - vMin) * 0.78 / totalH,
        2.8
      );
      if (!(scale > 0.14)) return;

      const cu = (uMin + uMax) / 2;
      const cv = (vMin + vMax) / 2;
      const zRoof = it.h;
      const isDark = luma(parseHex(it.color)) < 0.55;
      const fgCol = isDark ? [1, 1, 1] : [0.09, 0.09, 0.11];
      const bgCol = isDark ? [0.05, 0.07, 0.16] : [1, 1, 1];

      const addLine = (str, lineScale, lineV) => {
        let curU = cu - textWidth(str) * lineScale * scale / 2;
        for (const ch of str) {
          const g = glyphs.get(ch);
          if (!g) continue;
          const x0 = curU - (Yt / X) * lineScale * scale;
          const x1 = x0 + g.w * lineScale * scale;
          const halfH = (cellHM * lineScale * scale) / 2;
          const baseVertex = posArr.length / 3;
          const corners = [
            [x0, lineV + halfH, g.u0, g.v0],
            [x1, lineV + halfH, g.u1, g.v0],
            [x1, lineV - halfH, g.u1, g.v1],
            [x0, lineV - halfH, g.u0, g.v1]
          ];
          for (const [lu, lv, uCoord, vCoord] of corners) {
            posArr.push(lu * rx + lv * ux, lu * ry + lv * uy, zRoof);
            uvArr.push(uCoord, vCoord);
            fgArr.push(...fgCol);
            bgArr.push(...bgCol);
          }
          idxArr.push(baseVertex, baseVertex + 2, baseVertex + 1, baseVertex, baseVertex + 3, baseVertex + 2);
          curU += g.adv * lineScale * scale;
        }
      };

      if (areaStr) {
        const topV = cv + (totalH * scale) / 2;
        addLine(codeStr, 1.0, topV - scale / 2);
        addLine(areaStr, Xt, topV - scale * 1.12 - (Xt * scale) / 2);
      } else {
        addLine(codeStr, 1.0, cv);
      }
    });

    const mulMat4 = (a, b) => {
      const out = new Float32Array(16);
      for (let col = 0; col < 4; col++) {
        for (let row = 0; row < 4; row++) {
          out[col * 4 + row] =
            a[0 * 4 + row] * b[col * 4 + 0] +
            a[1 * 4 + row] * b[col * 4 + 1] +
            a[2 * 4 + row] * b[col * 4 + 2] +
            a[3 * 4 + row] * b[col * 4 + 3];
        }
      }
      return out;
    };

    const modelMatrix = new Float32Array([
      meterScale, 0, 0, 0,
      0, -meterScale, 0, 0,
      0, 0, meterScale, 0,
      origin.x, origin.y, origin.z || 0, 1
    ]);

    let mapRef = null;
    let prog = null, posBuf = null, uvBuf = null, fgBuf = null, bgBuf = null, idxBuf = null, tex = null;
    let indexCount = idxArr.length;
    let indexType = 0;
    let visible = true;

    return {
      id: layerId,
      type: 'custom',
      renderingMode: '3d',
      setVisible(v) {
        visible = !!v;
        if (mapRef) mapRef.triggerRepaint();
      },
      onRemove(map, gl) {
        for (const buffer of [posBuf, uvBuf, fgBuf, bgBuf, idxBuf]) if (buffer) gl.deleteBuffer(buffer);
        if (tex) gl.deleteTexture(tex);
        if (prog) gl.deleteProgram(prog);
        posBuf = uvBuf = fgBuf = bgBuf = idxBuf = tex = prog = mapRef = null;
      },
      onAdd(mapInstance, gl) {
        mapRef = mapInstance;
        const vsSource = `
          attribute vec3 a_pos;
          attribute vec2 a_uv;
          attribute vec3 a_fg;
          attribute vec3 a_bg;
          uniform mat4 u_matrix;
          uniform float u_heightScale;
          varying vec2 v_uv;
          varying vec3 v_fg;
          varying vec3 v_bg;
          void main() {
            v_uv = a_uv;
            v_fg = a_fg;
            v_bg = a_bg;
            vec3 p = vec3(a_pos.xy, a_pos.z * u_heightScale + 0.35);
            gl_Position = u_matrix * vec4(p, 1.0);
          }
        `;
        const fsSource = `
          precision mediump float;
          uniform sampler2D u_atlas;
          uniform float u_opacity;
          varying vec2 v_uv;
          varying vec3 v_fg;
          varying vec3 v_bg;
          void main() {
            vec4 t = texture2D(u_atlas, v_uv);
            float a = max(t.r, t.g * 0.92) * u_opacity;
            if (a < 0.02) discard;
            vec3 col = mix(v_bg, v_fg, t.r);
            gl_FragColor = vec4(col * a, a);
          }
        `;
        const compile = (type, src) => {
          const sh = gl.createShader(type);
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          return sh;
        };
        prog = gl.createProgram();
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSource));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSource));
        gl.linkProgram(prog);
        for (const shader of gl.getAttachedShaders(prog) || []) gl.deleteShader(shader);

        posBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(posArr), gl.STATIC_DRAW);

        uvBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uvArr), gl.STATIC_DRAW);

        fgBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, fgBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fgArr), gl.STATIC_DRAW);

        bgBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, bgBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(bgArr), gl.STATIC_DRAW);

        idxBuf = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
        const useU32 = (posArr.length / 3) > 65535 && (gl instanceof WebGL2RenderingContext || gl.getExtension('OES_element_index_uint'));
        if (useU32) {
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idxArr), gl.STATIC_DRAW);
          indexType = gl.UNSIGNED_INT;
        } else {
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idxArr), gl.STATIC_DRAW);
          indexType = gl.UNSIGNED_SHORT;
        }

        tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, texW, texH, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlasBytes);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.generateMipmap(gl.TEXTURE_2D);
      },
      render(gl, matrixArg) {
        if (!prog || !indexCount || !visible || !mapRef) return;
        if (mapRef.getLayoutProperty && mapRef.getLayoutProperty(layerId, 'visibility') === 'none') return;
        const z = mapRef.getZoom();
        const alpha = Math.min(1, Math.max(0, (z - Zt[0]) / (Zt[1] - Zt[0])));
        if (alpha <= 0) return;

        const mainMatrix = matrixArg && matrixArg.defaultProjectionData ? matrixArg.defaultProjectionData.mainMatrix : matrixArg;
        if (!mainMatrix) return;
        const mvp = mulMat4(mainMatrix, modelMatrix);

        const is3dNow = typeof getIs3DFn === 'function' ? getIs3DFn() : true;

        if (gl.bindVertexArray) gl.bindVertexArray(null);
        gl.useProgram(prog);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(false);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-2, -4);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(gl.getUniformLocation(prog, 'u_atlas'), 0);
        gl.uniform1f(gl.getUniformLocation(prog, 'u_opacity'), alpha);
        gl.uniform1f(gl.getUniformLocation(prog, 'u_heightScale'), is3dNow ? 1.0 : 0.0);
        gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'u_matrix'), false, mvp);

        const bindAttr = (name, buf, size) => {
          const loc = gl.getAttribLocation(prog, name);
          if (loc >= 0) {
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
          }
        };
        bindAttr('a_pos', posBuf, 3);
        bindAttr('a_uv', uvBuf, 2);
        bindAttr('a_fg', fgBuf, 3);
        bindAttr('a_bg', bgBuf, 3);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
        gl.drawElements(gl.TRIANGLES, indexCount, indexType, 0);

        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.depthMask(true);
      }
    };
  };

  /**
   * Adds 2D red/coral land parcel boundary lines and yard fill underneath 3D villas.
   */
  window.addLot2DBoundaries = function (map, prefix, lots2dGeoJSON, beforeLayerId, isVisible = 'visible') {
    if (!lots2dGeoJSON || !lots2dGeoJSON.features || !lots2dGeoJSON.features.length) return;
    const srcId = `${prefix}-lots-2d`;
    if (!map.getSource(srcId)) {
      map.addSource(srcId, {
        type: 'geojson',
        data: lots2dGeoJSON
      });
    }
    if (!map.getLayer(`${prefix}-lots-2d-fill`)) {
      map.addLayer({
        id: `${prefix}-lots-2d-fill`,
        type: 'fill',
        source: srcId,
        minzoom: 14.5,
        layout: { visibility: isVisible },
        paint: {
          'fill-color': '#f43f5e',
          'fill-opacity': 0.25
        }
      }, beforeLayerId);
    }
    if (!map.getLayer(`${prefix}-lots-2d-line`)) {
      map.addLayer({
        id: `${prefix}-lots-2d-line`,
        type: 'line',
        source: srcId,
        minzoom: 14.5,
        layout: { visibility: isVisible, 'line-join': 'round' },
        paint: {
          'line-color': '#e11d48',
          'line-width': ['interpolate', ['linear'], ['zoom'], 14.5, 0.7, 17, 1.6, 19, 2.5],
          'line-opacity': 0.88
        }
      }, beforeLayerId);
    }
  };

  /**
   * Adds street/road name labels rotated along road orientation.
   */
  window.addRoadLabelsLayer = function (map, prefix, roadLabelsArray, isVisible = 'visible') {
    if (!roadLabelsArray || !roadLabelsArray.length) return;
    const srcId = `${prefix}-road-lbl`;
    if (!map.getSource(srcId)) {
      map.addSource(srcId, {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: roadLabelsArray.map(([lng, lat, rot, name]) => ({
            type: 'Feature',
            properties: { name, rot },
            geometry: { type: 'Point', coordinates: [lng, lat] }
          }))
        }
      });
    }
    if (!map.getLayer(`${prefix}-road-lbl-layer`)) {
      map.addLayer({
        id: `${prefix}-road-lbl-layer`,
        type: 'symbol',
        source: srcId,
        minzoom: 15.2,
        layout: {
          visibility: isVisible,
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-rotate': ['get', 'rot'],
          'text-rotation-alignment': 'map',
          'text-pitch-alignment': 'map',
          'text-size': ['interpolate', ['exponential', 1.6], ['zoom'], 15.2, 9.5, 18, 13.5, 20, 24],
          'text-letter-spacing': 0.04,
          'text-max-width': 30,
          'text-padding': 1
        },
        paint: {
          'text-color': '#1e293b',
          'text-halo-color': 'rgba(255,255,255,0.94)',
          'text-halo-width': 1.8
        }
      });
    }
  };

  /**
   * Adds landscape street & park trees along avenues.
   */
  window.addLandscapeTreesLayer = function (map, prefix, treeSpotsArray, beforeLayerId, isVisible = 'visible') {
    if (!treeSpotsArray || !treeSpotsArray.length) return;
    const srcId = `${prefix}-trees`;
    if (!map.getSource(srcId)) {
      map.addSource(srcId, {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: treeSpotsArray.map((pt, idx) => ({
            type: 'Feature',
            properties: { v: idx % 3 },
            geometry: { type: 'Point', coordinates: [pt[0], pt[1]] }
          }))
        }
      });
    }
    if (!map.getLayer(`${prefix}-trees-shadow`)) {
      map.addLayer({
        id: `${prefix}-trees-shadow`,
        type: 'circle',
        source: srcId,
        minzoom: 15.3,
        layout: { visibility: isVisible },
        paint: {
          'circle-pitch-alignment': 'map',
          'circle-radius': ['interpolate', ['exponential', 1.75], ['zoom'], 15.3, 1.8, 18, 8.5, 20, 22],
          'circle-color': '#14532d',
          'circle-opacity': 0.35,
          'circle-blur': 0.45
        }
      }, beforeLayerId);
    }
    if (!map.getLayer(`${prefix}-trees-crown`)) {
      map.addLayer({
        id: `${prefix}-trees-crown`,
        type: 'circle',
        source: srcId,
        minzoom: 15.3,
        layout: { visibility: isVisible },
        paint: {
          'circle-pitch-alignment': 'map',
          'circle-radius': ['interpolate', ['exponential', 1.75], ['zoom'], 15.3, 1.5, 18, 7.2, 20, 19],
          'circle-color': [
            'match', ['get', 'v'],
            0, '#22c55e',
            1, '#16a34a',
            '#4ade80'
          ],
          'circle-stroke-color': '#15803d',
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 15.3, 0.3, 18, 1.2],
          'circle-opacity': 0.9
        }
      }, beforeLayerId);
    }
  };
})();

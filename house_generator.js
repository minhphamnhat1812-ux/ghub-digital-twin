/**
 * 3D House Parcel Subdivision Engine
 * Extracts individual townhouses (liền kề) and villas (biệt thự) from masterplan blocks
 * Ported directly from G-Hub GeoStage geometric engine
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HouseGenerator = factory();
  }
})(typeof window !== 'undefined' ? window : this, function () {

  // Building typology specs
  const G = [
    { test: /liền kề/i, spec: { width: 5.5, gap: 0.5, depth: 14, maxDepth: 21, setback: 1, height: 16 } },
    { test: /biệt thự/i, spec: { width: 14, gap: 4, depth: 12, setback: 3, height: 12 } }
  ];

  const it = 2.4; // Roof height in meters
  const at = 9;   // Internal street corridor width in meters

  // Point in polygon
  function ot(e, t, n) {
    let r = false;
    for (let i = 0, a = n.length - 1; i < n.length; a = i++) {
      let [o, s] = n[i], [c, l] = n[a];
      if (s > t !== l > t && e < (c - o) * (t - s) / (l - s) + o) r = !r;
    }
    return r;
  }

  // Polygon simplification (Douglas-Peucker)
  function st(e, t) {
    if (e.length <= 5) return e;
    let n = new Uint8Array(e.length);
    n[0] = n[e.length - 1] = 1;
    let r = 0, i = -1;
    for (let t = 1; t < e.length - 1; t++) {
      let d = (e[t][0] - e[0][0]) ** 2 + (e[t][1] - e[0][1]) ** 2;
      if (d > i) { i = d; r = t; }
    }
    n[r] = 1;
    let a = [[0, r], [r, e.length - 1]];
    while (a.length) {
      let [r, i] = a.pop(), [o, s] = e[r], [c, l] = e[i];
      let u = c - o, d = l - s, f = Math.hypot(u, d) || 1, p = -1, m = t;
      for (let t = r + 1; t < i; t++) {
        let h = Math.abs(d * e[t][0] - u * e[t][1] + c * s - l * o) / f;
        if (h > m) { m = h; p = t; }
      }
      if (p > 0) {
        n[p] = 1;
        a.push([r, p], [p, i]);
      }
    }
    return e.filter((_, idx) => n[idx]);
  }

  // Minimum bounding box & principal orientation
  function ct(e) {
    let t = { area: Infinity, a: 0, x0: 0, x1: 0, y0: 0, y1: 0 };
    for (let n = 0; n < e.length - 1; n++) {
      let [r, i] = e[n], [a, o] = e[n + 1];
      let s = Math.atan2(o - i, a - r), c = Math.cos(-s), l = Math.sin(-s);
      let u = Infinity, d = -Infinity, f = Infinity, p = -Infinity;
      for (let [x, y] of e) {
        let rotX = x * c - y * l, rotY = x * l + y * c;
        if (rotX < u) u = rotX;
        if (rotX > d) d = rotX;
        if (rotY < f) f = rotY;
        if (rotY > p) p = rotY;
      }
      let m = (d - u) * (p - f);
      if (m < t.area) t = { area: m, a: s, x0: u, x1: d, y0: f, y1: p };
    }
    if (t.y1 - t.y0 > t.x1 - t.x0) {
      let { a, x0, x1, y0, y1 } = t;
      t = { area: t.area, a: a + Math.PI / 2, x0: y0, x1: y1, y0: -x1, y1: -x0 };
    }
    return t;
  }

  // Signed area of polygon
  function K(e) {
    let t = 0;
    for (let n = 0; n < e.length - 1; n++) {
      t += e[n][0] * e[n + 1][1] - e[n + 1][0] * e[n][1];
    }
    return t / 2;
  }

  function lt(e, t) {
    let n = (e[0][0] + e[2][0]) / 2, r = (e[0][1] + e[2][1]) / 2;
    return ot(n, r, t) && e.every(([x, y]) => {
      let a = x - n, o = y - r, s = Math.hypot(a, o) || 1, c = Math.max(0, s - 1.2) / s;
      return ot(n + a * c, r + o * c, t);
    });
  }

  function ut(e, t) {
    let n = e.slice(0, -1), r = t.slice(0, -1);
    for (let p1 of [n, r]) {
      for (let i = 0; i < p1.length; i++) {
        let [x1, y1] = p1[i], [x2, y2] = p1[(i + 1) % p1.length];
        let c = y1 - y2, l = x2 - x1, u = Math.hypot(c, l);
        if (u < 1e-9) continue;
        let proj = poly => poly.map(([px, py]) => px * c + py * l);
        let f = proj(n), p = proj(r), m = 0.2 * u;
        if (Math.max(...f) <= Math.min(...p) + m || Math.max(...p) <= Math.min(...f) + m) return false;
      }
    }
    return true;
  }

  function q(e, t, n = []) {
    let r = K(e) > 0 ? 1 : -1;
    let i = e.slice(0, -1).map((pt, idx) => [pt, e[idx + 1]])
      .filter(([p1, p2]) => Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) >= t.width * 1.6)
      .sort((a, b) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) - Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]));
    let a = [], o = [...n];
    for (let [p1, p2] of i) {
      let dist = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      let c = (p2[0] - p1[0]) / dist, l = (p2[1] - p1[1]) / dist;
      let u = -l * r, d = c * r;
      let f = Math.floor((dist - 1) / t.width), p = (dist - f * t.width) / 2;
      for (let row = 0; row < f; row++) {
        let start = p + row * t.width + t.gap / 2;
        let end = p + (row + 1) * t.width - t.gap / 2;
        let transform = (ex, ey) => [p1[0] + c * ex + u * ey, p1[1] + l * ex + d * ey];
        for (let depth = t.depth; depth >= 6; --depth) {
          let s1 = t.setback, s2 = t.setback + depth;
          let poly = [transform(start, s1), transform(end, s1), transform(end, s2), transform(start, s2)];
          let ring = [...poly, poly[0]];
          if (lt(poly, e) && !o.some(existing => ut(existing, ring))) {
            a.push(ring);
            o.push(ring);
            break;
          }
        }
      }
    }
    return a;
  }

  function ft(e, t, n) {
    let r = K(t) > 0 ? 1 : -1;
    let i = e.map(pt => pt[0]), a = e.map(pt => pt[1]);
    let o = Math.min(...i) - n - 1, s = Math.max(...i) + n + 1;
    let c = Math.min(...a) - n - 1, l = Math.max(...a) + n + 1;
    let u = e.slice(0, 4);
    for (let idx = 0; idx < t.length - 1 && u.length >= 3; idx++) {
      let [tx1, ty1] = t[idx], [tx2, ty2] = t[idx + 1];
      if (Math.max(tx1, tx2) < o || Math.min(tx1, tx2) > s || Math.max(ty1, ty2) < c || Math.min(ty1, ty2) > l) continue;
      let p = Math.hypot(tx2 - tx1, ty2 - ty1);
      if (p < 1e-6) continue;
      let m = -r * (ty2 - ty1) / p, h = r * (tx2 - tx1) / p;
      let distFn = pt => (pt[0] - tx1) * m + (pt[1] - ty1) * h - n;
      let nextU = [];
      for (let k = 0; k < u.length; k++) {
        let cur = u[k], next = u[(k + 1) % u.length];
        let r1 = distFn(cur), r2 = distFn(next);
        if (r1 >= 0) nextU.push(cur);
        if ((r1 >= 0) !== (r2 >= 0)) {
          let factor = r1 / (r1 - r2);
          nextU.push([cur[0] + (next[0] - cur[0]) * factor, cur[1] + (next[1] - cur[1]) * factor]);
        }
      }
      u = nextU;
    }
    return u;
  }

  function pt(e, t) {
    let { a: angle, x0, x1, y0, y1 } = ct(e);
    let s = Math.cos(angle), c = Math.sin(angle);
    let transform = (ex, ey) => [ex * s - ey * c, ex * c + ey * s];
    let u = x1 - x0, d = y1 - y0;
    if (u < t.width || d < 6) return [];
    let f = [], p = Math.min(t.depth, d - 2 * t.setback);
    if (d < 2 * (8 + t.setback)) {
      let mid = (y0 + y1) / 2;
      f.push([mid - p / 2, mid + p / 2]);
    } else {
      let rowSize = 2 * (t.depth + t.setback);
      let nRows = Math.max(1, Math.floor((d + at) / (rowSize + at)));
      let rowHeight = (d - (nRows - 1) * at) / nRows;
      let depthLimit = Math.min(t.maxDepth || t.depth, rowHeight / 2 - t.setback);
      for (let row = 0; row < nRows; row++) {
        let base = y0 + row * (rowHeight + at);
        let top = base + rowHeight;
        f.push([base + t.setback, base + t.setback + depthLimit], [top - t.setback - depthLimit, top - t.setback]);
      }
    }
    let nHouses = Math.floor((u - 1) / t.width);
    let offset = x0 + (u - nHouses * t.width) / 2;
    let insideTest = (tx1, tx2, ty1, ty2) => {
      let mx = (tx1 + tx2) / 2, my = (ty1 + ty2) / 2;
      return ot(mx * s - my * c, mx * c + my * s, e) && [[tx1, ty1], [tx2, ty1], [tx2, ty2], [tx1, ty2]].every(([px, py]) => {
        let dx = px - mx, dy = py - my;
        let dist = Math.hypot(dx, dy) || 1;
        let scale = Math.max(0, dist - 1.2) / dist;
        return ot((mx + dx * scale) * s - (my + dy * scale) * c, (mx + dx * scale) * c + (my + dy * scale) * s, e);
      });
    };

    let result = [];
    for (let [yBottom, yTop] of f) {
      for (let h = 0; h < nHouses; h++) {
        let hLeft = offset + h * t.width + t.gap / 2;
        let hRight = offset + (h + 1) * t.width - t.gap / 2;
        let v0 = yBottom, v1 = yTop;

        if (h === 0 || h === nHouses - 1) {
          let a0 = h === 0 ? x0 : hLeft, a1 = h === nHouses - 1 ? x1 : hRight;
          let clipped = ft([[a0, yBottom], [a1, yBottom], [a1, yTop], [a0, yTop]].map(([px, py]) => transform(px, py)), e, t.setback);
          let targetArea = (hRight - hLeft) * (yTop - yBottom);
          if (clipped.length >= 3) {
            let ring = [...clipped, clipped[0]];
            let area = Math.abs(K(ring));
            let cx = clipped.reduce((acc, pt) => acc + pt[0], 0) / clipped.length;
            let cy = clipped.reduce((acc, pt) => acc + pt[1], 0) / clipped.length;
            if (area >= targetArea * 0.4 && ot(cx, cy, e)) {
              result.push({ i: h, u0: hLeft, u1: hRight, v0: yBottom, v1: yTop, poly: ring });
              continue;
            }
          }
        }

        if (!insideTest(hLeft, hRight, yBottom, yTop)) {
          if (h !== 0 && h !== nHouses - 1) {
            let clipped = ft([[hLeft, yBottom], [hRight, yBottom], [hRight, yTop], [hLeft, yTop]].map(([px, py]) => transform(px, py)), e, t.setback);
            if (clipped.length >= 3) {
              let ring = [...clipped, clipped[0]];
              let area = Math.abs(K(ring));
              let cx = clipped.reduce((acc, pt) => acc + pt[0], 0) / clipped.length;
              let cy = clipped.reduce((acc, pt) => acc + pt[1], 0) / clipped.length;
              if (area >= (hRight - hLeft) * (yTop - yBottom) * 0.55 && ot(cx, cy, e)) {
                result.push({ i: h, u0: hLeft, u1: hRight, v0: yBottom, v1: yTop, poly: ring });
              }
            }
          }
          continue;
        }

        result.push({ i: h, u0: hLeft, u1: hRight, v0: v0, v1: v1 });
      }
    }

    let minLeft = Math.max(...result.filter(h => h.i === 0 && !h.poly).map(h => h.u0), -Infinity);
    let maxRight = Math.min(...result.filter(h => h.i === nHouses - 1 && !h.poly).map(h => h.u1), Infinity);

    let polygons = [];
    for (let house of result) {
      if (house.poly) {
        polygons.push(house.poly);
        continue;
      }
      let left = house.i === 0 ? minLeft : house.u0;
      let right = house.i === nHouses - 1 ? maxRight : house.u1;
      if (right - left < t.width * 0.4) continue;
      let rect = [[left, house.v0], [right, house.v0], [right, house.v1], [left, house.v1]].map(([px, py]) => transform(px, py));
      rect.push(rect[0]);
      polygons.push(rect);
    }
    return polygons;
  }

  // Main subdivision entrance
  function dt(coordinates, spec) {
    let lat0 = coordinates[0][1], lng0 = coordinates[0][0];
    let meterPerLng = 111320 * Math.cos(lat0 * Math.PI / 180);
    let meterPerLat = 110540;

    let localPoints = coordinates.map(([lng, lat]) => [(lng - lng0) * meterPerLng, (lat - lat0) * meterPerLat]);
    let simplified = st(localPoints, 1.2);
    if (simplified.length < 4) return [];

    let toLngLat = localPts => localPts.map(([x, y]) => [lng0 + x / meterPerLng, lat0 + y / meterPerLat]);

    let houses = pt(simplified, spec);
    let areaSum = hList => hList.reduce((acc, poly) => acc + Math.abs(K(poly)), 0);
    let blockArea = Math.abs(K(simplified));
    let bestHouses = houses;

    if (areaSum(houses) < blockArea * 0.75 && blockArea > spec.width * spec.depth * 2) {
      let edgeHouses = q(simplified, spec);
      if (areaSum(edgeHouses) > areaSum(houses) * 1.05) bestHouses = edgeHouses;
    }
    if (areaSum(bestHouses) < blockArea * 0.8 && spec.width < 10) {
      bestHouses = [...bestHouses, ...q(simplified, spec, bestHouses)];
    }

    return bestHouses.map(poly => toLngLat(poly));
  }

  return {
    dt,
    G,
    specs: {
      lk: G[0].spec,
      bt: G[1].spec
    }
  };
});

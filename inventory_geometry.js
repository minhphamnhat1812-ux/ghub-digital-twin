/** Geometry shared by roof callouts and their verification. No map internals are needed. */
(function (root) {
  'use strict';
  function inside(point, ring) {
    let value = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) value = !value;
    }
    return value;
  }
  function anchor(feature) {
    const rings = feature.geometry.coordinates, ring = rings[0];
    const valid = point => inside(point, ring) && !rings.slice(1).some(hole => inside(point, hole));
    let twiceArea = 0, x = 0, y = 0;
    // Translate first: geographic coordinates otherwise cause cancellation in small lots.
    const origin = ring[0];
    for (let i = 0; i < ring.length - 1; i++) {
      const ax = ring[i][0] - origin[0], ay = ring[i][1] - origin[1];
      const bx = ring[i + 1][0] - origin[0], by = ring[i + 1][1] - origin[1];
      const cross = ax * by - bx * ay; twiceArea += cross; x += (ax + bx) * cross; y += (ay + by) * cross;
    }
    const centroid = [origin[0] + x / (3 * twiceArea), origin[1] + y / (3 * twiceArea)];
    if (centroid.every(Number.isFinite) && valid(centroid)) return centroid;
    const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    for (const n of [5, 15, 40]) for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) {
      const candidate = [minX + (maxX - minX) * i / n, minY + (maxY - minY) * j / n];
      if (valid(candidate)) return candidate;
    }
    return null; // Never guess an anchor outside the parcel.
  }
  function project(matrix, coordinate, width, height) {
    const { x, y, z } = coordinate;
    const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
    if (w <= 0) return null;
    const cx = (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / w;
    const cy = (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / w;
    const cz = (matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]) / w;
    if (cz < -1 || cz > 1) return null;
    return { x: (cx + 1) * width / 2, y: (1 - cy) * height / 2 };
  }
  root.QuyCanGeometry = Object.freeze({ anchor, project });
})(globalThis);

export function clipToTile(points, tile) {
  let result = points;
  for (const [axis, boundary, direction] of [[0, tile.x, 1], [0, tile.x + tile.width, -1], [1, tile.y, 1], [1, tile.y + tile.height, -1]]) {
    const input = result;
    result = [];
    if (!input.length) break;
    for (let i = 0; i < input.length; i++) {
      const a = input[i], b = input[(i + 1) % input.length];
      const aInside = (a[axis] - boundary) * direction >= 0;
      const bInside = (b[axis] - boundary) * direction >= 0;
      if (aInside) result.push(a);
      if (aInside !== bInside) {
        const t = (boundary - a[axis]) / (b[axis] - a[axis]);
        result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }
  return result;
}


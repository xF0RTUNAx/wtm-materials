// RTIN («Martini», Mapbox, ISC, github.com/mapbox/martini): упрощение карты высот (2^k+1)² с ошибкой по вертикали - без выворотов и щелей
export function rtin(H, n1, maxErr) {
  const tile = n1 - 1, numTriangles = tile * tile * 2 - 2, numParentTriangles = numTriangles - tile * tile;
  const coords = new Uint16Array(numTriangles * 4);
  for (let i = 0; i < numTriangles; i++) {
    let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) { bx = by = cx = tile; } else { ax = ay = cy = tile; }
    while ((id >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; } cx = mx; cy = my; }
    const k = i * 4; coords[k] = ax; coords[k + 1] = ay; coords[k + 2] = bx; coords[k + 3] = by;
  }
  const errors = new Float32Array(n1 * n1);
  for (let i = numTriangles - 1; i >= 0; i--) {
    const k = i * 4, ax = coords[k], ay = coords[k + 1], bx = coords[k + 2], by = coords[k + 3], mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx;
    const interp = (H[ay * n1 + ax] + H[by * n1 + bx]) / 2, mid = my * n1 + mx, me = Math.abs(interp - H[mid]);
    errors[mid] = Math.max(errors[mid], me);
    if (i < numParentTriangles) { const lc = ((ay + cy) >> 1) * n1 + ((ax + cx) >> 1), rc = ((by + cy) >> 1) * n1 + ((bx + cx) >> 1); errors[mid] = Math.max(errors[mid], errors[lc], errors[rc]); }
  }
  const idx = new Map(), tris = [];
  const vid = (x, y) => { const k = y * n1 + x; let v = idx.get(k); if (v === undefined) { v = idx.size; idx.set(k, v); } return v; };
  const proc = (ax, ay, bx, by, cx, cy) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && errors[my * n1 + mx] > maxErr) { proc(cx, cy, ax, ay, mx, my); proc(bx, by, cx, cy, mx, my); }
    else tris.push(vid(ax, ay), vid(bx, by), vid(cx, cy));
  };
  proc(0, 0, tile, tile, tile, 0); proc(tile, tile, 0, 0, 0, tile);
  const nodes = new Uint32Array(idx.size); for (const [k, v] of idx) nodes[v] = k;
  return { nodes, tris: Uint32Array.from(tris) };
}

// Seeded maze generator. 1 = wall, 0 = open floor.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

function solve(grid, s, t) {
  const h = grid.length, w = grid[0].length;
  const prev = new Map([[s.x + ',' + s.y, null]]);
  const q = [s];
  while (q.length) {
    const c = q.shift();
    if (c.x === t.x && c.y === t.y) break;
    for (const [dx, dy] of Object.values(DIRS)) {
      const n = { x: c.x + dx, y: c.y + dy };
      const k = n.x + ',' + n.y;
      if (n.x < 0 || n.y < 0 || n.x >= w || n.y >= h) continue;
      if (grid[n.y][n.x] === 1 || prev.has(k)) continue;
      prev.set(k, c);
      q.push(n);
    }
  }
  const path = [];
  let c = t;
  while (c) { path.unshift(c); c = prev.get(c.x + ',' + c.y); }
  return path;
}

function makeMaze(cw, ch, seed) {
  const W = cw * 2 + 1, H = ch * 2 + 1;
  const grid = Array.from({ length: H }, () => Array(W).fill(1));
  const r = rng(seed);
  const seen = new Set(['0,0']);
  const stack = [[0, 0]];
  grid[1][1] = 0;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const nb = Object.values(DIRS)
      .map(([dx, dy]) => [x + dx, y + dy, dx, dy])
      .filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < cw && ny < ch && !seen.has(nx + ',' + ny));
    if (!nb.length) { stack.pop(); continue; }
    const [nx, ny, dx, dy] = nb[Math.floor(r() * nb.length)];
    grid[y * 2 + 1 + dy][x * 2 + 1 + dx] = 0;
    grid[ny * 2 + 1][nx * 2 + 1] = 0;
    seen.add(nx + ',' + ny);
    stack.push([nx, ny]);
  }
  const start = { x: 1, y: 1 };
  const prize = { x: W - 2, y: H - 2 };
  const path = solve(grid, start, prize);
  // The only route to the prize passes through the gate.
  const gi = Math.min(path.length - 3, Math.max(2, Math.floor(path.length * 0.55)));
  const gate = path[gi];
  return { w: W, h: H, grid, start, prize, gate, path, seed };
}

module.exports = { makeMaze, solve, DIRS };

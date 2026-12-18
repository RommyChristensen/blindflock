// Connects with a role and PIN. The PIN is kept on this device only.
function connectRole(role, label) {
  const store = 'wv_pin_' + role;
  const ask = () => {
    const p = window.prompt('Masukkan PIN ' + label);
    if (p) localStorage.setItem(store, p.trim());
    return p ? p.trim() : '';
  };
  if (!localStorage.getItem(store)) ask();
  const socket = io({ auth: (cb) => cb({ role, pin: localStorage.getItem(store) || '' }) });
  socket.on('connect_error', (err) => {
    if (err.message === 'pin') { localStorage.removeItem(store); alert('PIN salah.'); ask(); socket.connect(); }
    else if (err.message === 'locked') alert('Terlalu banyak PIN salah. Coba lagi 5 menit lagi.');
  });
  return socket;
}

// Draws the maze. opts.fog: hide what the volunteer hasn't reached.
function drawMaze(ctx, s, rect, opts) {
  const { x0, y0, cell } = rect;
  const fogR = 2;
  const visited = new Set(s.visited);
  const near = (x, y) => Math.abs(x - s.pos.x) + Math.abs(y - s.pos.y) <= fogR;
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const wall = s.grid[y][x] === 1;
      let vis = 1;
      if (opts.fog) {
        if (near(x, y)) vis = 1;
        else if (visited.has(x + ',' + y)) vis = 0.45;
        else if (wall && [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]].some(([dx,dy]) => visited.has((x+dx)+','+(y+dy)))) vis = 0.45;
        else vis = 0;
      }
      const px = x0 + x * cell, py = y0 + y * cell;
      if (vis === 0) { ctx.fillStyle = '#120833'; ctx.fillRect(px, py, cell + 1, cell + 1); continue; }
      ctx.globalAlpha = vis;
      ctx.fillStyle = wall ? '#6c47ff' : '#f7f2ff';
      ctx.fillRect(px, py, cell + 1, cell + 1);
      ctx.globalAlpha = 1;
    }
  }
  if (opts.path) {
    ctx.fillStyle = 'rgba(94, 240, 168, 0.9)';
    for (const p of opts.path) ctx.fillRect(x0 + p.x * cell + cell * 0.3, y0 + p.y * cell + cell * 0.3, cell * 0.4, cell * 0.4);
  }
  // prize: a faint glow even through the fog, the promise at the end
  const t = Date.now() / 600;
  const pr = s.prize;
  const pcx = x0 + (pr.x + 0.5) * cell, pcy = y0 + (pr.y + 0.5) * cell;
  const g = ctx.createRadialGradient(pcx, pcy, 0, pcx, pcy, cell * 2.2);
  g.addColorStop(0, `rgba(255, 225, 77, ${0.55 + 0.25 * Math.sin(t)})`);
  g.addColorStop(1, 'rgba(255, 225, 77, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(pcx - cell * 2.2, pcy - cell * 2.2, cell * 4.4, cell * 4.4);
  if (!opts.fog || near(pr.x, pr.y) || visited.has(pr.x + ',' + pr.y)) star(ctx, pcx, pcy, cell * 0.42);
  // gate
  const gt = s.gate;
  if (!opts.fog || near(gt.x, gt.y) || visited.has(gt.x + ',' + gt.y)) {
    const gx = x0 + gt.x * cell, gy = y0 + gt.y * cell;
    if (!s.gateOpen) {
      ctx.fillStyle = '#ff8a00';
      ctx.fillRect(gx + 2, gy + 2, cell - 4, cell - 4);
      ctx.fillStyle = '#14092e';
      for (let i = 1; i <= 3; i++) ctx.fillRect(gx + (cell * i) / 4 - cell * 0.04, gy + 4, cell * 0.08, cell - 8);
    } else {
      ctx.strokeStyle = '#5ef0a8'; ctx.lineWidth = Math.max(2, cell * 0.08);
      ctx.strokeRect(gx + 3, gy + 3, cell - 6, cell - 6);
    }
  }
  // volunteer
  const vx = x0 + (s.pos.x + 0.5) * cell, vy = y0 + (s.pos.y + 0.5) * cell;
  ctx.save();
  ctx.shadowColor = '#ff3d8b'; ctx.shadowBlur = cell * 0.6;
  ctx.fillStyle = '#ff3d8b';
  ctx.beginPath(); ctx.arc(vx, vy, cell * 0.36, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#14092e'; ctx.lineWidth = Math.max(2, cell * 0.09); ctx.stroke();
  // frame
  ctx.strokeStyle = '#14092e'; ctx.lineWidth = Math.max(3, cell * 0.12);
  ctx.strokeRect(x0, y0, cell * s.w, cell * s.h);
}

function star(ctx, cx, cy, r) {
  ctx.fillStyle = '#ffe14d';
  ctx.strokeStyle = '#14092e'; ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

function fitRect(canvas, s, topPad, bottomPad, maxWFrac) {
  const W = canvas.width * (maxWFrac || 1), H = canvas.height - topPad - bottomPad;
  const cell = Math.floor(Math.min(W / s.w, H / s.h));
  return { cell, x0: Math.floor((canvas.width - cell * s.w) / 2), y0: topPad + Math.floor((H - cell * s.h) / 2) };
}

const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { makeMaze, DIRS } = require('./maze');

const PORT = Number(process.env.PORT) || 3000;
const GATE_MS = (Number(process.env.GATE_SECONDS) || 25) * 1000;
const MAZE_W = Number(process.env.MAZE_W) || 8;   // maze cells across
const MAZE_H = Number(process.env.MAZE_H) || 5;   // maze cells down
const FAKE_MS = Number(process.env.FAKE_VOICE_MS) || 4500;
const SHOUT_GAP_MS = 1500;
const SHOUT_MAX = 40;
const GUIDE_MAX = 60;

function pinFor(name) {
  if (process.env[name]) return String(process.env[name]);
  const p = String(crypto.randomInt(100000, 1000000));
  console.log(`${name} is not set. Using ${p} for this run.`);
  return p;
}
const PINS = {
  guide: pinFor('GUIDE_PIN'),
  volunteer: pinFor('VOLUNTEER_PIN'),
  screen: pinFor('SCREEN_PIN'),
};

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/', (req, res) => res.redirect('/join'));
app.get('/qr.png', async (req, res) => {
  const base = process.env.PUBLIC_URL || `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
  const url = base.replace(/\/$/, '') + '/join';
  res.type('png');
  res.set('Cache-Control', 'no-store');
  res.send(await QRCode.toBuffer(url, { width: 600, margin: 1 }));
});
app.get('/join-url', (req, res) => {
  const base = process.env.PUBLIC_URL || `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;
  res.json({ url: base.replace(/\/$/, '') + '/join' });
});

// ---------- game state ----------
let seed = Number(process.env.MAZE_SEED) || crypto.randomInt(1, 1e9);
let maze, game;
const key = (p) => p.x + ',' + p.y;

function newGame(newSeed) {
  if (newSeed) seed = newSeed;
  maze = makeMaze(MAZE_W, MAZE_H, seed);
  game = {
    phase: 'lobby',
    pos: { ...maze.start },
    visited: new Set([key(maze.start)]),
    gateOpen: false,
    waitStart: null,
    moves: 0,
    crowdMuted: game ? game.crowdMuted : false,
  };
}
newGame();

const isWall = (x, y) => x < 0 || y < 0 || x >= maze.w || y >= maze.h || maze.grid[y][x] === 1;
const adjacentToGate = (p) => Math.abs(p.x - maze.gate.x) + Math.abs(p.y - maze.gate.y) === 1;

function publicState() {
  return {
    phase: game.phase,
    w: maze.w, h: maze.h, grid: maze.grid,
    start: maze.start, prize: maze.prize, gate: maze.gate,
    gateOpen: game.gateOpen,
    pos: game.pos,
    visited: [...game.visited],
    moves: game.moves,
  };
}
function guideState() {
  const waitLeft = game.waitStart && !game.gateOpen
    ? Math.max(0, Math.ceil((GATE_MS - (Date.now() - game.waitStart)) / 1000)) : null;
  return {
    ...publicState(),
    path: maze.path, seed, pathLength: maze.path.length - 1,
    waitLeft, gateSeconds: GATE_MS / 1000,
    crowdMuted: game.crowdMuted,
    counts: {
      crowd: io.sockets.adapter.rooms.get('crowd')?.size || 0,
      volunteer: io.sockets.adapter.rooms.get('volunteer')?.size || 0,
      screen: io.sockets.adapter.rooms.get('screen')?.size || 0,
      guide: io.sockets.adapter.rooms.get('guide')?.size || 0,
    },
  };
}
function broadcast() {
  const s = publicState();
  io.to('screen').to('volunteer').to('crowd').emit('state', s);
  io.to('guide').emit('guideState', guideState());
}

let bubbleId = 0;
function bubble(kind, text) {
  io.to('screen').to('guide').emit('bubble', { id: ++bubbleId, kind, text });
}

function updateGateWait() {
  if (game.gateOpen) return;
  if (adjacentToGate(game.pos)) { if (!game.waitStart) game.waitStart = Date.now(); }
  else game.waitStart = null;
}

function move(dir) {
  if (game.phase !== 'playing' || !DIRS[dir]) return { ok: false };
  const [dx, dy] = DIRS[dir];
  const n = { x: game.pos.x + dx, y: game.pos.y + dy };
  if (isWall(n.x, n.y)) return { ok: false, why: 'wall' };
  if (n.x === maze.gate.x && n.y === maze.gate.y && !game.gateOpen) return { ok: false, why: 'gate' };
  game.pos = n;
  game.visited.add(key(n));
  game.moves++;
  updateGateWait();
  if (n.x === maze.prize.x && n.y === maze.prize.y) game.phase = 'won';
  return { ok: true };
}

// ---------- fake voices ----------
const WORD = { up: 'ATAS', down: 'BAWAH', left: 'KIRI', right: 'KANAN' };
const FAKE_DIR = [
  (d) => `Ke ${WORD[d]}! Lebih cepat!`,
  (d) => `${WORD[d]}! ${WORD[d]}!`,
  (d) => `Lewat ${WORD[d]} aja, percaya deh`,
  (d) => `Belok ${WORD[d]}, itu jalan pintas!`,
];
const FAKE_DOUBT = [
  'Udah, berhenti aja', 'Ga mungkin sampai', 'Kamu salah jalan!', 'Ikutin aku!',
  'Balik ke awal aja', 'Ngapain capek-capek?', 'Jalannya buntu kok', 'Kamu ga bakal bisa',
];
const FAKE_GATE = [
  'Cari jalan lain!', 'Udah, ga bakal kebuka', 'Kelamaan! Balik aja', 'Ngapain nunggu?',
  'Pintunya rusak, lewat sana!', 'Itu jalan buntu!',
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function fakeVoice() {
  if (game.phase !== 'playing') return;
  if (!game.gateOpen && adjacentToGate(game.pos) && Math.random() < 0.7) return bubble('crowd', pick(FAKE_GATE));
  if (Math.random() < 0.6) {
    const onPath = new Set(maze.path.map(key));
    const wrong = Object.keys(DIRS).filter((d) => {
      const [dx, dy] = DIRS[d];
      const n = { x: game.pos.x + dx, y: game.pos.y + dy };
      return !isWall(n.x, n.y) && !onPath.has(key(n));
    });
    const d = wrong.length ? pick(wrong) : pick(Object.keys(DIRS));
    return bubble('crowd', pick(FAKE_DIR)(d));
  }
  bubble('crowd', pick(FAKE_DOUBT));
}
let fakeTimer = null;
function scheduleFake() {
  clearTimeout(fakeTimer);
  fakeTimer = setTimeout(() => { fakeVoice(); scheduleFake(); }, FAKE_MS * (0.6 + Math.random() * 0.8));
}
scheduleFake();

// gate timer + guide countdown
setInterval(() => {
  if (game.phase !== 'playing') return;
  if (!game.gateOpen && game.waitStart && Date.now() - game.waitStart >= GATE_MS) {
    game.gateOpen = true;
    game.waitStart = null;
    io.to('screen').to('volunteer').emit('gateOpened');
    broadcast();
  } else if (game.waitStart) {
    io.to('guide').emit('guideState', guideState());
  }
}, 250);

// ---------- sockets ----------
const fails = new Map(); // ip -> { n, until }
function clean(text, max) {
  return String(text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

io.use((socket, next) => {
  const { role, pin } = socket.handshake.auth || {};
  if (role === 'crowd') { socket.data.role = 'crowd'; return next(); }
  if (!PINS[role]) return next(new Error('role'));
  const ip = socket.handshake.headers['x-forwarded-for']?.split(',')[0].trim() || socket.handshake.address;
  const f = fails.get(ip);
  if (f && f.until > Date.now()) return next(new Error('locked'));
  if (!safeEqual(pin, PINS[role])) {
    const n = (f?.n || 0) + 1;
    fails.set(ip, { n, until: n >= 8 ? Date.now() + 5 * 60 * 1000 : 0 });
    return next(new Error('pin'));
  }
  fails.delete(ip);
  socket.data.role = role;
  next();
});

io.on('connection', (socket) => {
  const role = socket.data.role;
  socket.join(role);
  if (role === 'guide') socket.emit('guideState', guideState());
  else socket.emit('state', publicState());
  io.to('guide').emit('guideState', guideState());

  socket.on('move', (dir) => {
    if (role !== 'volunteer') return;
    const r = move(String(dir));
    if (r.ok) broadcast();
    else if (r.why) {
      socket.emit('blocked', r.why);
      io.to('screen').emit('blocked', r.why);
    }
  });

  socket.on('shout', (text) => {
    if (role !== 'crowd' || game.crowdMuted) return;
    const now = Date.now();
    if (now - (socket.data.lastShout || 0) < SHOUT_GAP_MS) return;
    const t = clean(text, SHOUT_MAX);
    if (!t) return;
    socket.data.lastShout = now;
    bubble('crowd', t);
  });

  socket.on('guideSay', (text) => {
    if (role !== 'guide') return;
    const t = clean(text, GUIDE_MAX);
    if (t) bubble('guide', t);
  });

  socket.on('control', (action) => {
    if (role !== 'guide') return;
    if (action === 'start' && game.phase === 'lobby') game.phase = 'playing';
    else if (action === 'reset') newGame();
    else if (action === 'newMaze') newGame(crypto.randomInt(1, 1e9));
    else if (action === 'muteCrowd') game.crowdMuted = !game.crowdMuted;
    else if (action === 'lobby' && game.phase !== 'lobby') game.phase = 'lobby';
    else return;
    if (action === 'muteCrowd') io.to('crowd').emit('muted', game.crowdMuted);
    broadcast();
  });

  socket.on('disconnect', () => io.to('guide').emit('guideState', guideState()));
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Which Voice? running on port ${PORT}`));
}
module.exports = { server, io, PINS, _game: () => ({ game, maze }) };

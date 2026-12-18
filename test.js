// End-to-end check: roles, PINs, moving, the gate wait, shouts and the finish.
process.env.GUIDE_PIN = '111111';
process.env.VOLUNTEER_PIN = '222222';
process.env.SCREEN_PIN = '333333';
process.env.GATE_SECONDS = '2';
process.env.FAKE_VOICE_MS = '300';
const assert = require('assert');
const { io: client } = require('socket.io-client');
const { server } = require('./server');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const once = (s, ev) => new Promise((r) => s.once(ev, r));

server.listen(0, async () => {
  const url = 'http://localhost:' + server.address().port;
  const mk = (role, pin) => client(url, { auth: { role, pin }, transports: ['websocket'] });
  try {
    const bad = mk('guide', '000000');
    const err = await once(bad, 'connect_error');
    assert.strictEqual(err.message, 'pin'); bad.close();
    console.log('ok  wrong PIN refused');

    const guide = mk('guide', '111111');
    let gs = await once(guide, 'guideState');
    const vol = mk('volunteer', '222222');
    const screen = mk('screen', '333333');
    const crowd = mk('crowd');
    await Promise.all([once(vol, 'state'), once(screen, 'state'), once(crowd, 'state')]);
    guide.on('guideState', (s) => { gs = s; });
    console.log('ok  all four roles connected');

    // crowd shout reaches screen
    const got = once(screen, 'bubble');
    crowd.emit('shout', '  Ke KIRI!  <b>x</b> ' + 'a'.repeat(80));
    const b = await got;
    assert.strictEqual(b.kind, 'crowd'); assert.ok(b.text.length <= 40); assert.ok(b.text.startsWith('Ke KIRI!'));
    console.log('ok  crowd shout shown, trimmed to 40 chars');

    // guide message is its own kind
    const gb = new Promise((r) => screen.on('bubble', (x) => x.kind === 'guide' && r(x)));
    guide.emit('guideSay', 'KANAN');
    assert.strictEqual((await gb).text, 'KANAN');
    console.log('ok  guide message tagged as guide');

    // crowd and screen cannot move or control
    crowd.emit('move', 'right'); crowd.emit('control', 'start'); screen.emit('control', 'start');
    await wait(150);
    assert.strictEqual(gs.phase, 'lobby');
    console.log('ok  only guide starts, only volunteer moves');

    guide.emit('control', 'start');
    await wait(150);
    assert.strictEqual(gs.phase, 'playing');

    const dirOf = (a, c) => (c.x > a.x ? 'right' : c.x < a.x ? 'left' : c.y > a.y ? 'down' : 'up');
    const path = gs.path;
    let blockedAtGate = false;
    vol.on('blocked', (w) => { if (w === 'gate') blockedAtGate = true; });
    for (let i = 1; i < path.length; i++) {
      const isGate = path[i].x === gs.gate.x && path[i].y === gs.gate.y;
      if (isGate) {
        vol.emit('move', dirOf(path[i - 1], path[i]));
        await wait(200);
        assert.ok(blockedAtGate, 'gate should block'); 
        assert.deepStrictEqual(gs.pos, path[i - 1]);
        console.log('ok  closed gate blocks the way');
        assert.ok(gs.waitLeft !== null, 'guide sees countdown');
        await once(vol, 'gateOpened');
        console.log('ok  gate opens after waiting');
      }
      vol.emit('move', dirOf(path[i - 1], path[i]));
      await wait(25);
    }
    await wait(200);
    assert.strictEqual(gs.phase, 'won');
    console.log('ok  reaching the star finishes the game, ' + gs.moves + ' steps');

    // leaving the gate resets the wait
    guide.emit('control', 'reset'); await wait(100); guide.emit('control', 'start'); await wait(100);
    const gi = path.findIndex((p) => p.x === gs.gate.x && p.y === gs.gate.y);
    for (let i = 1; i < gi; i++) { vol.emit('move', dirOf(path[i - 1], path[i])); await wait(25); }
    await wait(1200);
    vol.emit('move', dirOf(path[gi - 1], path[gi - 2])); // step back
    await wait(1200);
    vol.emit('move', dirOf(path[gi - 2], path[gi - 1])); // return
    await wait(300);
    assert.strictEqual(gs.gateOpen, false, 'wait restarts after stepping away');
    console.log('ok  stepping away restarts the wait');

    guide.emit('control', 'muteCrowd'); await wait(100);
    let leaked = false;
    screen.on('bubble', (x) => { if (x.text === 'MUTED?') leaked = true; });
    await wait(1600); crowd.emit('shout', 'MUTED?'); await wait(200);
    assert.ok(!leaked);
    console.log('ok  mute stops crowd shouts');

    [guide, vol, screen, crowd].forEach((s) => s.close());
    console.log('ALL PASSED');
    process.exit(0);
  } catch (e) {
    console.error('FAIL', e); process.exit(1);
  }
});

// Pixel Ducks AR: a solo duck hunt in your own room. The back camera fills the screen, the phone's motion sensors
// tell us where it points, and pixel ducks fly around you at fixed places in the room: turn the phone to find them,
// put the crosshair on one and tap to shoot.
(() => {
  const $ = s => document.querySelector(s);
  const cv = $('#cv'), g = cv.getContext('2d'), video = $('#cam');
  const DEG = Math.PI / 180, ANDROID = /Android/i.test(navigator.userAgent);
  const FONT = '"Press Start 2P", monospace';
  let W = 0, H = 0, dpr = 1, SAT = 0, SAB = 0;
  function size() {
    // the notch and home-bar gaps (custom properties holding env() don't resolve, so measure a probe element)
    let pr = document.getElementById('safe-probe');
    if (!pr) { pr = document.createElement('div'); pr.id = 'safe-probe'; pr.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)'; document.body.appendChild(pr); }
    const cs = getComputedStyle(pr); SAT = parseFloat(cs.paddingTop) || 0; SAB = parseFloat(cs.paddingBottom) || 0;
    dpr = Math.min(ANDROID ? 1.5 : 2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  addEventListener('resize', size); size();

  // ------------------------------------------------------------------ where the phone points
  // Same maths as three.js's device-orientation controls: world y is up, the camera looks along its own -z.
  const Q1 = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
  function qmul(a, b) {
    return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  }
  function qaxis(x, y, z, a) { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; }
  function qeulerYXZ(x, y, z) {
    const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
    return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
  }
  function qnlerp(a, b, t) {   // normalised blend, taking the short way round
    const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1;
    const r = a.map((v, i) => v + (s * b[i] - v) * t), n = Math.hypot(...r);
    return r.map(v => v / n);
  }
  function rot(q, v) {
    const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
    return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const dirOf = (az, el) => [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
  let qT = [0, 0, 0, 1], q = [0, 0, 0, 1], gyro = false, orientSeen = false;
  let lookYaw = 0, lookPitch = 8 * DEG;   // used when there is no motion sensor (drag to look, or arrow keys)
  function screenAngle() { return (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0); }
  function onOrient(e) {
    if (e.alpha == null || e.beta == null) return;
    orientSeen = true; gyro = true;
    qT = qmul(qmul(qeulerYXZ(e.beta * DEG, e.alpha * DEG, -e.gamma * DEG), Q1), qaxis(0, 0, 1, -screenAngle() * DEG));
  }
  let right = [1, 0, 0], up = [0, 1, 0], fwd = [0, 0, -1], focal = 500;
  function updateView(dt) {
    if (!gyro) qT = qmul(qaxis(0, 1, 0, -lookYaw), qaxis(1, 0, 0, lookPitch));
    q = qnlerp(q, qT, 1 - Math.exp(-dt * 28));   // smooth out sensor jitter (about 35 ms of lag)
    right = rot(q, [1, 0, 0]); up = rot(q, [0, 1, 0]); fwd = rot(q, [0, 0, -1]);
    focal = calcFocal();
  }
  const camYaw = () => Math.atan2(fwd[0], -fwd[2]);
  // The back camera sees about 64 degrees across its long side; the picture is cropped to fill the screen, so
  // the ducks are drawn with the same field of view as what's left on screen and stay put in the room.
  function calcFocal() {
    const LONG = 64 * DEG;
    let hf = LONG;
    if (camOn && video.videoWidth) {
      const vw = video.videoWidth, vh = video.videoHeight, s = Math.max(W / vw, H / vh);
      const fw = vw >= vh ? LONG : 2 * Math.atan(Math.tan(LONG / 2) * vw / vh);
      hf = 2 * Math.atan(Math.tan(fw / 2) * (W / s) / vw);
    } else if (H > W) hf = 2 * Math.atan(Math.tan(LONG / 2) * W / H);
    return (W / 2) / Math.tan(hf / 2);
  }
  function project(p) {
    const z = dot(p, fwd);
    if (z < 0.05) return null;
    return { x: W / 2 + focal * dot(p, right) / z, y: H / 2 - focal * dot(p, up) / z, z };
  }
  function unproject(sx, sy) {
    const a = (sx - W / 2) / focal, b = -(sy - H / 2) / focal;
    const d = [fwd[0] + right[0] * a + up[0] * b, fwd[1] + right[1] * a + up[1] * b, fwd[2] + right[2] * a + up[2] * b], n = Math.hypot(...d);
    return d.map(v => v / n);
  }

  // ------------------------------------------------------------------ duck sprites (16 x 12, facing right)
  const FRAMES = [
    ['................', '.....kk.........', '....kwwk........', '....kwwwk..kkk..', '.....kwwwkkhhhk.', '..kkkkwwwkhhehk.',
     '.kbbbbbwwbbhhkyy', 'kbbbbbbbbbbbkyy.', '.klllllbbbbbk...', '..kkllllllkk....', '....kkkkkk......', '................'],
    ['................', '................', '...........kkk..', '..........khhhk.', '..kkkkkkkkhhehk.', '.kbwwwwwwbbhhkyy',
     'kbbbwwwwwbbbkyy.', '.klllllbbbbbk...', '..kkllllllkk....', '....kkkkkk......', '................', '................'],
    ['................', '................', '...........kkk..', '..........khhhk.', '..kkkkkkk.khhehk', '.kbbbbbbbkkhhkyy',
     'kbbbbbbwwwbbkyy.', '.klllllkwwwbk...', '..kkllllkwwk....', '....kkkkkwk.....', '.........k......', '................'],
    ['..kk......kk....', '.kwwk....kwwk...', '.kwwwk..kwwwk...', '..kwwwkkwwwk.kk.', '...kwwwwwwkkhhk.', '..kkbwwwwbkhhhhk',
     '.kbbbbbbbbkhkkhk', 'kbbbbbbbbbbkyyyk', '.klllllbbbbkkkk.', '..kkllllllkk....', '....kkkkkk......', '................'],
  ];
  const PLUMES = [
    { k: '#140c18', h: '#1f8a6e', b: '#8f8a80', w: '#5d5a55', l: '#c9c2b0', y: '#f2b33d', e: '#ffffff' },
    { k: '#140c18', h: '#7a3b1e', b: '#a0623a', w: '#6b3c22', l: '#e0b98a', y: '#f2b33d', e: '#ffffff' },
    { k: '#140c18', h: '#5b2a86', b: '#6e6a8a', w: '#433f63', l: '#b9b4d6', y: '#ff9f43', e: '#ffffff' },
  ];
  const GOLD = { k: '#3a1d00', h: '#ffd23a', b: '#ffb000', w: '#e08a00', l: '#fff1a8', y: '#ff6b00', e: '#ffffff' };
  const sprites = new Map();
  // each sprite gets a 1-pixel white rim round its dark outline, so a duck stands out on any background
  function sprite(frame, palKey) {
    const key = frame + '|' + palKey;
    let c = sprites.get(key);
    if (c) return c;
    const pal = palKey === 'g' ? GOLD : PLUMES[+palKey], rows = FRAMES[frame], P = 1;
    c = document.createElement('canvas'); c.width = 16 + 2 * P; c.height = 12 + 2 * P;
    const x = c.getContext('2d'), solid = (i, j) => j >= 0 && j < 12 && i >= 0 && i < 16 && rows[j][i] !== '.';
    x.fillStyle = 'rgba(255,255,255,.95)';
    for (let j = -1; j <= 12; j++) for (let i = -1; i <= 16; i++) {
      if (solid(i, j)) continue;
      if (solid(i - 1, j) || solid(i + 1, j) || solid(i, j - 1) || solid(i, j + 1)) x.fillRect(i + P, j + P, 1, 1);
    }
    rows.forEach((row, j) => { for (let i = 0; i < 16; i++) { const ch = row[i]; if (ch !== '.') { x.fillStyle = pal[ch]; x.fillRect(i + P, j + P, 1, 1); } } });
    sprites.set(key, c);
    return c;
  }

  // ------------------------------------------------------------------ game state
  const MAG = 20, RELOAD = 1.1, PER_ROUND = 10, ARC = 70 * DEG, WING = 1.0;
  let clock = 0, state = 'menu', stage = '', stageAt = 0, level = 1, score = 0, best = 0;
  let ducks = [], nextId = 1, released = 0, roundHits = 0, tally = [], yaw0 = 0, lastSpawn = 0;
  let shots = 0, hitsTotal = 0, streak = 0, bestStreak = 0, ammo = MAG, reloadAt = 0, lastShot = -1;
  let recoil = 0, flashAt = -1, hitMarkAt = -1, smoke = [], feathers = [], pops = [], banner = null, shake = 0;
  let camOn = false, paused = false, toastTimer = 0;
  try { best = +localStorage.getItem('pda_best') || 0; } catch (e) {}

  const need = () => Math.min(9, 5 + Math.floor(level / 2));
  const flock = () => level >= 5 ? 3 : 2;
  const speed = () => Math.min(0.95, 0.32 + 0.07 * (level - 1));
  const lifeSpan = () => Math.max(4.2, 8.5 - 0.55 * (level - 1));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

  function setBanner(text, sub, col, dur) { banner = { text, sub, col: col || '#ffd23a', at: clock, dur: dur || 2.2 }; }
  function startGame() {
    state = 'play'; level = 1; score = 0; shots = 0; hitsTotal = 0; streak = 0; bestStreak = 0; ammo = MAG; reloadAt = 0;
    ducks = []; smoke = []; feathers = []; pops = [];
    $('#hud').hidden = false;
    startRound();
  }
  function startRound() {
    stage = 'intro'; stageAt = clock; released = 0; roundHits = 0; tally = []; ducks = [];
    setBanner(`ROUND ${level}`, `HIT ${need()} OF ${PER_ROUND} DUCKS`, '#ffd23a', 2.4);
    SFX.round();
  }
  function spawn() {
    const gold = level >= 2 && Math.random() < 0.12;
    const d = {
      id: nextId++, gold, plume: Math.floor(Math.random() * PLUMES.length), mode: 'fly', born: clock, life: lifeSpan() * (gold ? 0.75 : 1),
      az: yaw0 + rnd(-ARC * 0.85, ARC * 0.85), el: rnd(-10, -4) * DEG, dist: rnd(6, 9), vaz: 0, vel: 0, phase: Math.random() * 5,
      spd: speed() * (gold ? 1.6 : 1) * rnd(0.85, 1.15), tAz: 0, tEl: 0, tDist: rnd(5.5, 9.5), quackAt: clock + rnd(0.6, 2.5), slot: released,
    };
    pickWaypoint(d);
    ducks.push(d); released++; lastSpawn = clock;
    SFX.quack(rnd(0.9, 1.15));
  }
  function pickWaypoint(d) {
    d.tAz = yaw0 + rnd(-ARC, ARC);
    d.tEl = rnd(6, 42) * DEG;
    if (Math.random() < 0.35) d.tDist = rnd(5, 10);
  }
  function duckPos(d) { return dirOf(d.az, d.el).map(v => v * d.dist); }

  function step(dt) {
    clock += dt;
    recoil = Math.max(0, recoil - dt * 7);
    shake = Math.max(0, shake - dt * 3);
    if (reloadAt && clock >= reloadAt) { ammo = MAG; reloadAt = 0; }
    if (state !== 'play') return;
    if (stage === 'intro' && clock - stageAt > 2.4) { stage = 'play'; stageAt = clock; yaw0 = camYaw(); lastSpawn = clock - 1; }
    if (stage === 'play') {
      const flying = ducks.filter(d => d.mode === 'fly').length;
      if (released < PER_ROUND && flying < flock() && clock - lastSpawn > 0.7) spawn();
      if (released >= PER_ROUND && ducks.length === 0) endRound();
    }
    if (stage === 'clear' && clock - stageAt > 3) { level++; startRound(); }
    for (const d of ducks) stepDuck(d, dt);
    ducks = ducks.filter(d => !d.gone);
    stepParticles(dt);
  }
  function stepDuck(d, dt) {
    const age = clock - d.born;
    if (d.mode === 'fly') {
      if (age > d.life) { d.mode = 'escape'; tally[d.slot] = 'miss'; streak = 0; SFX.escape(); pops.push({ text: 'MISSED', col: '#ff8a8a', p: duckPos(d), at: clock }); return; }
      const dAz = wrap(d.tAz - d.az) * Math.cos(d.el), dEl = d.tEl - d.el, n = Math.hypot(dAz, dEl);
      if (n < 4 * DEG) pickWaypoint(d);
      const k = Math.min(1, dt * 2.2), tx = n ? dAz / n * d.spd : 0, ty = n ? dEl / n * d.spd : 0;
      d.vaz += (tx - d.vaz) * k; d.vel += (ty - d.vel) * k;
      d.az += d.vaz * dt / Math.max(0.3, Math.cos(d.el)); d.el += d.vel * dt;
      d.dist += (d.tDist - d.dist) * Math.min(1, dt * 0.4);
      if (clock > d.quackAt) { SFX.quack(rnd(0.85, 1.2)); d.quackAt = clock + rnd(2.5, 5); }
    } else if (d.mode === 'escape') {
      d.vel += (1.1 - d.vel) * Math.min(1, dt * 2); d.el += d.vel * dt; d.dist += dt * 4; d.az += d.vaz * dt;
      if (d.el > 80 * DEG || d.dist > 30) d.gone = true;
    } else if (d.mode === 'hit') {
      if (clock - d.hitAt > 0.45) { d.mode = 'fall'; d.vel = 0; }
    } else if (d.mode === 'fall') {
      d.vel -= dt * 2.6; d.el += d.vel * dt;
      if (d.el < -35 * DEG) { d.gone = true; SFX.thud(); }
    }
  }
  function endRound() {
    stage = 'clear'; stageAt = clock;
    if (roundHits >= need()) {
      const perfect = roundHits === PER_ROUND, bonus = perfect ? 1000 * level : 0;
      score += bonus;
      setBanner(perfect ? 'PERFECT!' : 'ROUND CLEAR!', perfect ? `BONUS +${bonus}` : `${roundHits} OF ${PER_ROUND} DUCKS`, '#7cfc9a', 3);
      SFX.clear();
    } else gameOver();
  }
  function gameOver() {
    state = 'over'; stage = 'over';
    const newBest = score > best;
    if (newBest) { best = score; try { localStorage.setItem('pda_best', String(best)); } catch (e) {} }
    setTimeout(() => (newBest ? SFX.best : SFX.over)(), 150);
    $('#hud').hidden = true;
    $('#r-score').textContent = score.toLocaleString('en-IN');
    $('#r-best').textContent = newBest ? 'NEW BEST!' : `BEST ${best.toLocaleString('en-IN')}`;
    $('#r-best').classList.toggle('new', newBest);
    $('#r-round').textContent = level;
    $('#r-hits').textContent = hitsTotal;
    $('#r-acc').textContent = shots ? Math.round(hitsTotal / shots * 100) + '%' : '0%';
    $('#r-streak').textContent = bestStreak;
    $('#results').hidden = false;
  }

  // ------------------------------------------------------------------ shooting
  function fire() {
    if (state !== 'play' || paused) return;
    if (clock - lastShot < 0.11) return;
    if (reloadAt) return;
    if (ammo <= 0) { SFX.empty(); reload(); return; }
    lastShot = clock; ammo--; shots++; recoil = 1; flashAt = clock; shake = 0.25;
    SFX.gun();
    if (navigator.vibrate) navigator.vibrate(18);
    puffSmoke();
    // the duck nearest the crosshair, within its body plus a little forgiveness
    let bestD = null, bestK = 1;
    for (const d of ducks) {
      if (d.mode !== 'fly' && d.mode !== 'escape') continue;
      const s = project(duckPos(d)); if (!s) continue;
      const r = duckSize(d, s.z) * 0.5 + 16, k = Math.hypot(s.x - W / 2, s.y - H / 2) / r;
      if (k < bestK) { bestK = k; bestD = d; }
    }
    if (bestD) hitDuck(bestD); else { streak = 0; }
    if (ammo === 0) setTimeout(reload, 250);
  }
  function hitDuck(d) {
    const wasEscaping = d.mode === 'escape';
    d.mode = 'hit'; d.hitAt = clock; hitsTotal++; streak++; bestStreak = Math.max(bestStreak, streak);
    roundHits++; tally[d.slot] = 'hit';   // a duck caught as it flies off still counts
    const mult = streak >= 5 ? 3 : streak >= 3 ? 2 : 1, pts = (d.gold ? 500 : 100) * level * mult;
    score += pts; hitMarkAt = clock;
    pops.push({ text: `+${pts}`, col: d.gold ? '#ffd23a' : '#ffffff', p: duckPos(d), at: clock, sub: mult > 1 ? `x${mult} STREAK` : '' });
    SFX.hit(); if (d.gold) SFX.gold();
    if (navigator.vibrate) navigator.vibrate([20, 30, 40]);
    const pal = d.gold ? GOLD : PLUMES[d.plume], p = duckPos(d), cols = [pal.b, pal.l, pal.w, pal.h, '#ffffff'];
    for (let i = 0; i < 16; i++) feathers.push({ p: p.slice(), v: [rnd(-1.6, 1.6), rnd(-0.2, 2.2), rnd(-1.6, 1.6)], at: clock, life: rnd(1.2, 2.2), col: cols[i % cols.length], rot: rnd(0, 6), spin: rnd(-8, 8) });
  }
  function reload() { if (reloadAt || ammo === MAG || state !== 'play') return; reloadAt = clock + RELOAD; SFX.reload(); }

  // gun smoke: grey puffs that leave the muzzle, hang in the air where you fired and drift up as they fade
  function puffSmoke() {
    const m = Gun.muzzle(W, H, 1), dir = unproject(m[0], m[1]);
    for (let i = 0; i < 9; i++) {
      const dd = 0.32 + i * 0.035 + rnd(0, 0.04);
      smoke.push({ p: dir.map((v, j) => v * dd + rnd(-0.015, 0.015)), v: fwd.map((v, j) => v * rnd(0.25, 0.7) + (j === 1 ? rnd(0.05, 0.16) : rnd(-0.05, 0.05))),
        r0: rnd(0.012, 0.022), r1: rnd(0.07, 0.13), at: clock + i * 0.012, life: rnd(1.3, 2.1), kind: i % 3, spin: rnd(0, 6.3), turn: rnd(-0.8, 0.8) });
    }
    if (smoke.length > 90) smoke.splice(0, smoke.length - 90);
  }
  function stepParticles(dt) {
    for (const s of smoke) { const drag = Math.exp(-dt * 2.2); s.v = s.v.map((v, j) => v * drag + (j === 1 ? dt * 0.06 : 0)); s.p = s.p.map((v, j) => v + s.v[j] * dt); }
    smoke = smoke.filter(s => clock - s.at < s.life);
    for (const f of feathers) { f.v[1] -= dt * 2.2; f.v = f.v.map(v => v * Math.exp(-dt * 1.6)); f.p = f.p.map((v, j) => v + f.v[j] * dt + (j === 0 ? Math.sin((clock - f.at) * 6 + f.rot) * dt * 0.4 : 0)); f.rot += f.spin * dt; }
    feathers = feathers.filter(f => clock - f.at < f.life);
    pops = pops.filter(p => clock - p.at < 1.2);
  }

  // ------------------------------------------------------------------ drawing
  function duckSize(d, z) { return Math.max(48, focal * WING / z) * (d.gold ? 1.1 : 1); }
  function text(str, x, y, sz, col, align, sh) {
    g.font = `${sz}px ${FONT}`; g.textAlign = align || 'left'; g.textBaseline = 'middle';
    const o = Math.max(2, Math.round(sz * 0.12));
    g.fillStyle = sh || 'rgba(10,5,25,.85)'; g.fillText(str, x + o, y + o);
    g.fillStyle = col; g.fillText(str, x, y);
  }
  const halo = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return c; })();
  function drawDuck(d, s) {
    const sz = duckSize(d, s.z), sc = sz / 16, spr = sprite(frameOf(d), d.gold ? 'g' : String(d.plume));
    const flip = d.mode !== 'fall' && d.vaz < 0, upside = d.mode === 'fall' && Math.floor(clock * 10) % 2 === 0;
    // a soft shadow behind the duck so it reads against a bright window or sky
    g.imageSmoothingEnabled = true; g.drawImage(halo, s.x - sz * 0.8, s.y - sz * 0.8, sz * 1.6, sz * 1.6); g.imageSmoothingEnabled = false;
    g.save(); g.translate(Math.round(s.x), Math.round(s.y));
    if (flip) g.scale(-1, 1);
    if (upside) g.scale(1, -1);
    g.drawImage(spr, -spr.width * sc / 2, -spr.height * sc / 2, spr.width * sc, spr.height * sc);
    g.restore();
    if (d.gold && d.mode === 'fly') {
      g.fillStyle = '#fff6c0';
      for (let i = 0; i < 4; i++) { const a = clock * 3 + i * 1.6, rr = sz * (0.6 + 0.12 * Math.sin(clock * 7 + i)); if (Math.floor(clock * 8 + i) % 2) g.fillRect(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr * 0.7, sc * 1.2, sc * 1.2); }
    }
  }
  function frameOf(d) {
    if (d.mode === 'hit' || d.mode === 'fall') return 3;
    return [0, 1, 2, 1][Math.floor((clock + d.phase) * (d.mode === 'escape' ? 16 : 10)) % 4];
  }
  // arrows on the screen edge for ducks you can't see, so you know which way to turn
  function drawArrows() {
    const tp = 92, bt = H - 70, cy = (tp + bt) / 2, mx = W / 2 - 46, my = (bt - tp) / 2;
    for (const d of ducks) {
      if (d.mode !== 'fly') continue;
      const p = duckPos(d), z = dot(p, fwd), x = dot(p, right), y = dot(p, up);
      const s = z > 0.05 ? { x: W / 2 + focal * x / z, y: H / 2 - focal * y / z } : null;
      if (s && s.x > 0 && s.x < W && s.y > 0 && s.y < H) continue;
      const a = z > 0 ? Math.atan2(-y, x) : Math.atan2(-y * 0.3, x >= 0 ? 1 : -1), c = Math.cos(a), sn = Math.sin(a), k = Math.min(mx / Math.abs(c || 1e-6), my / Math.abs(sn || 1e-6));
      const ax = W / 2 + c * k, ay = cy + sn * k, pulse = 1 + 0.12 * Math.sin(clock * 8 + d.id);
      g.save(); g.translate(ax, ay);
      g.fillStyle = 'rgba(10,5,25,.55)'; g.beginPath(); g.arc(0, 0, 26, 0, 7); g.fill();
      g.strokeStyle = d.gold ? '#ffd23a' : '#ffffff'; g.lineWidth = 2; g.stroke();
      const spr = sprite(0, d.gold ? 'g' : String(d.plume)); g.imageSmoothingEnabled = false;
      g.drawImage(spr, -spr.width, -spr.height + 2, spr.width * 2, spr.height * 2);
      g.rotate(a); g.scale(pulse, pulse); g.fillStyle = d.gold ? '#ffd23a' : '#ff5a5a';
      g.beginPath(); g.moveTo(40, 0); g.lineTo(28, -10); g.lineTo(28, 10); g.closePath(); g.fill();
      g.restore();
    }
  }
  const smokeSprites = [0, 1, 2].map(seed => {
    const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d');
    let r = seed * 9301 + 49297; const R = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 9; i++) {
      const a = R() * 6.3, d = R() * 20, cx = 48 + Math.cos(a) * d, cy = 48 + Math.sin(a) * d, rr = 18 + R() * 16, v = 200 + Math.round(R() * 40);
      const gr = x.createRadialGradient(cx, cy, 0, cx, cy, rr);
      gr.addColorStop(0, `rgba(${v},${v},${v + 4},.55)`); gr.addColorStop(0.55, `rgba(${v - 35},${v - 35},${v - 30},.28)`); gr.addColorStop(1, 'rgba(120,120,125,0)');
      x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, rr, 0, 7); x.fill();
    }
    return c;
  });
  function drawSmoke() {
    const list = smoke.map(s => ({ s, pr: project(s.p) })).filter(o => o.pr && clock >= o.s.at).sort((a, b) => b.pr.z - a.pr.z);
    for (const { s, pr } of list) {
      const k = (clock - s.at) / s.life, r = focal * (s.r0 + (s.r1 - s.r0) * Math.sqrt(k)) / pr.z, a = 0.5 * (1 - k) * Math.min(1, k * 12);
      if (r < 1 || a <= 0.01) continue;
      const spr = smokeSprites[s.kind], ang = s.spin + (clock - s.at) * s.turn;
      g.save(); g.globalAlpha = Math.min(1, a * 1.6); g.translate(pr.x, pr.y); g.rotate(ang);
      g.drawImage(spr, -r * 1.3, -r * 1.3, r * 2.6, r * 2.6); g.restore();
    }
  }
  function drawFeathers() {
    for (const f of feathers) {
      const pr = project(f.p); if (!pr) continue;
      const k = (clock - f.at) / f.life, sz = Math.max(3, focal * 0.07 / pr.z);
      g.save(); g.globalAlpha = Math.min(1, (1 - k) * 2); g.translate(pr.x, pr.y); g.rotate(f.rot);
      g.fillStyle = '#140c18'; g.fillRect(-sz * 0.6 - 1, -sz * 0.25 - 1, sz * 1.2 + 2, sz * 0.5 + 2);
      g.fillStyle = f.col; g.fillRect(-sz * 0.6, -sz * 0.25, sz * 1.2, sz * 0.5);
      g.restore();
    }
  }
  function drawPops() {
    for (const p of pops) {
      const pr = project(p.p); if (!pr) continue;
      const k = (clock - p.at) / 1.2, y = pr.y - 40 - k * 50;
      g.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
      text(p.text, pr.x, y, p.text.length > 5 ? 16 : 20, p.col, 'center');
      if (p.sub) text(p.sub, pr.x, y + 24, 10, '#ff9f43', 'center');
      g.globalAlpha = 1;
    }
  }
  function onTarget() {
    for (const d of ducks) {
      if (d.mode !== 'fly' && d.mode !== 'escape') continue;
      const s = project(duckPos(d)); if (!s) continue;
      if (Math.hypot(s.x - W / 2, s.y - H / 2) < duckSize(d, s.z) * 0.5 + 16) return true;
    }
    return false;
  }
  function crosshair() {
    const x = W / 2, y = H / 2, lock = onTarget(), col = lock ? '#ff2d55' : 'rgba(255,255,255,.95)';
    const r = lock ? 20 : 26 + Math.sin(clock * 2) * 1.5, rotA = clock * (lock ? 2.5 : 0.4);
    g.save(); g.translate(x, y); g.strokeStyle = col; g.lineWidth = 2; g.shadowColor = lock ? '#ff2d55' : '#00e5ff'; g.shadowBlur = 8;
    g.rotate(rotA);
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(0, 0, r, i * Math.PI / 2 + 0.25, i * Math.PI / 2 + Math.PI / 2 - 0.25); g.stroke(); }
    g.rotate(-rotA);
    for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(r + 4, 0); g.lineTo(r + 12, 0); g.stroke(); }
    g.fillStyle = col; g.beginPath(); g.arc(0, 0, 2.2, 0, 7); g.fill();
    const hm = clock - hitMarkAt;
    if (hm < 0.35) {
      const k = 1 - hm / 0.35, s = 10 + (1 - k) * 8;
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.globalAlpha = k;
      for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.beginPath(); g.moveTo(dx * s, dy * s); g.lineTo(dx * (s + 10), dy * (s + 10)); g.stroke(); }
      g.globalAlpha = 1;
    }
    g.restore();
  }
  function hudDraw() {
    const top = 18 + SAT, sl = 18;
    text('SCORE', sl, top, 10, '#9fe8ff');
    text(String(score).padStart(6, '0'), sl, top + 20, 16, '#ffffff');
    text(`ROUND ${level}`, W - sl, top, 10, '#ffd23a', 'right');
    text(`BEST ${best}`, W - sl, top + 20, 9, '#c9c2e0', 'right');
    // round tally: one little duck per duck, red when hit, grey when it got away
    const n = PER_ROUND, w = 22, x0 = W / 2 - (n * w) / 2;
    g.fillStyle = 'rgba(10,5,25,.55)'; g.beginPath(); g.roundRect ? g.roundRect(x0 - 8, top - 12, n * w + 16, 26, 8) : g.rect(x0 - 8, top - 12, n * w + 16, 26); g.fill();
    for (let i = 0; i < n; i++) {
      const st = tally[i], cx = x0 + i * w + w / 2;
      g.fillStyle = st === 'hit' ? '#ff4d6d' : st === 'miss' ? 'rgba(255,255,255,.25)' : i < released ? '#ffffff' : 'rgba(255,255,255,.6)';
      g.fillRect(cx - 6, top - 3, 10, 7); g.fillRect(cx + 2, top - 7, 5, 5); g.fillStyle = '#f2b33d'; g.fillRect(cx + 7, top - 5, 3, 2);
    }
    text(`NEED ${need()}`, W / 2, top + 26, 8, roundHits >= need() ? '#7cfc9a' : '#ffffff', 'center');
    // ammo, bottom left, above the reload button
    const ay = H - 92 - SAB;
    if (reloadAt) text('RELOADING', sl, ay, 10, '#ffd23a');
    else {
      text(`${ammo}/${MAG}`, sl, ay, 12, ammo <= 4 ? '#ff5a5a' : '#ffffff');
      for (let i = 0; i < MAG; i++) { g.fillStyle = i < ammo ? '#ffd27a' : 'rgba(255,255,255,.2)'; g.fillRect(sl + 76 + (i % 10) * 7, ay - 9 + Math.floor(i / 10) * 11, 4, 8); }
    }
    if (streak >= 3) text(`STREAK x${streak >= 5 ? 3 : 2}`, sl, ay - 24, 9, '#ff9f43');
  }
  function bannerDraw() {
    if (!banner) return;
    const k = (clock - banner.at) / banner.dur; if (k > 1) { banner = null; return; }
    const a = k < 0.1 ? k / 0.1 : k > 0.85 ? (1 - k) / 0.15 : 1, s = 1 + (k < 0.1 ? (1 - k / 0.1) * 0.3 : 0);
    g.save(); g.globalAlpha = a;
    g.fillStyle = 'rgba(10,5,25,.6)'; g.fillRect(0, H * 0.3, W, H * 0.3);
    g.translate(W / 2, H * 0.42); g.scale(s, s);
    text(banner.text, 0, 0, Math.min(34, W / 16), banner.col, 'center');
    if (banner.sub) text(banner.sub, 0, 44, Math.min(14, W / 40), '#ffffff', 'center');
    g.restore();
  }
  function backdrop() {   // when there's no camera: a pixel dusk sky that turns with you
    const pitch = Math.asin(Math.max(-1, Math.min(1, fwd[1]))), hy = H / 2 + Math.tan(pitch) * focal;
    const gr = g.createLinearGradient(0, hy - H, 0, hy);
    gr.addColorStop(0, '#2a1650'); gr.addColorStop(0.6, '#b8507a'); gr.addColorStop(1, '#ffb36b');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2b1a3a'; g.fillRect(0, hy, W, H);
    g.fillStyle = '#3b2550';
    for (let i = 0; i < 36; i++) { const a = i * 10 * DEG, s = project(dirOf(a, 2 * DEG).map(v => v * 50)); if (s) g.fillRect(s.x - 30, s.y - 20 - (i * 37 % 5) * 8, 60, 40 + (i * 37 % 5) * 8); }
  }
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = false;
    if (!camOn) backdrop();
    if (state === 'play' || state === 'over') {
      const vis = ducks.map(d => ({ d, s: project(duckPos(d)) })).filter(o => o.s).sort((a, b) => b.s.z - a.s.z);
      for (const o of vis) drawDuck(o.d, o.s);
      drawFeathers();
      drawPops();
    }
    g.imageSmoothingEnabled = true;
    drawSmoke();
    if (state === 'play') {
      const sx = (Math.random() - 0.5) * shake * 10, sy = (Math.random() - 0.5) * shake * 10;
      g.save(); g.translate(sx, sy);
      crosshair();
      Gun.draw(g, W, H, recoil);
      const fk = clock - flashAt; if (fk < 0.07) Gun.flash(g, W, H, recoil, clock, 1 - fk / 0.07);
      g.restore();
      drawArrows();
      hudDraw();
      bannerDraw();
    }
  }

  // ------------------------------------------------------------------ loop
  let last = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000)); last = ts;
    const sideways = W >= H;
    $('#rotate').hidden = !(state === 'play' && !sideways);
    if (!paused && (sideways || state !== 'play')) step(dt);
    updateView(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => { paused = document.hidden; });

  // ------------------------------------------------------------------ input
  let drag = null;
  cv.addEventListener('pointerdown', e => {
    if (state !== 'play') return;
    if (gyro) { fire(); return; }
    drag = { x: e.clientX, y: e.clientY, yaw: lookYaw, pitch: lookPitch, at: performance.now(), moved: false };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 8) drag.moved = true;
    lookYaw = drag.yaw - dx / focal; lookPitch = Math.max(-60 * DEG, Math.min(80 * DEG, drag.pitch + dy / focal));
  });
  cv.addEventListener('pointerup', () => { if (drag && !drag.moved) fire(); drag = null; });
  addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') lookYaw -= 4 * DEG; else if (e.key === 'ArrowRight') lookYaw += 4 * DEG;
    else if (e.key === 'ArrowUp') lookPitch = Math.min(80 * DEG, lookPitch + 4 * DEG); else if (e.key === 'ArrowDown') lookPitch = Math.max(-60 * DEG, lookPitch - 4 * DEG);
    else if (e.key === ' ') fire(); else if (e.key === 'r') reload();
  });
  $('#reload').addEventListener('pointerdown', e => { e.stopPropagation(); reload(); });

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4500);
  }
  async function startCamera() {
    if (camOn) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      video.srcObject = stream; await video.play().catch(() => {});
      camOn = true; document.body.classList.add('cam');
      return true;
    } catch (e) { return false; }
  }
  async function begin() {
    SFX.unlock();
    // iPhone asks for motion access, and only from inside the tap
    let motionAsk = null;
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') motionAsk = DeviceOrientationEvent.requestPermission().catch(() => 'denied');
    const el = document.documentElement;
    if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
    if (motionAsk) await motionAsk;
    addEventListener('deviceorientation', onOrient);
    $('#menu').hidden = true; $('#results').hidden = true;
    if (window.PDAInstall) PDAInstall.hide();
    const camOk = await startCamera();
    setTimeout(() => {
      const msgs = [];
      if (!camOk) msgs.push('Camera is off, so you are hunting over a pixel sky.');
      if (!orientSeen) msgs.push('No motion sensor found: drag the screen to look around, tap to shoot.');
      if (msgs.length) toast(msgs.join(' '));
    }, 1200);
    startGame();
  }
  $('#play').addEventListener('click', begin);
  $('#again').addEventListener('click', begin);
  $('#share').addEventListener('click', async () => {
    const msg = `I scored ${score.toLocaleString('en-IN')} in Pixel Ducks AR and reached round ${level}. Can you beat me?`;
    try {
      if (navigator.share) await navigator.share({ title: 'Pixel Ducks AR', text: msg, url: location.href });
      else { await navigator.clipboard.writeText(msg + ' ' + location.href); toast('Copied! Paste it in WhatsApp.'); }
    } catch (e) {}
  });
  $('#m-best').textContent = best ? `BEST ${best.toLocaleString('en-IN')}` : '';

  // hooks for automated tests (no effect on play)
  window.__pda = { get state() { return { state, stage, level, score, ammo, ducks: ducks.length, hitsTotal, shots, smoke: smoke.length, camOn, gyro, yaw: camYaw() }; },
    aimAtDuck() { const d = ducks.find(x => x.mode === 'fly'); if (!d) return false; lookYaw = d.az; lookPitch = d.el; gyro = false; return true; } };
})();

// Pixel Ducks AR: a duck hunt in your own room. The back camera fills the screen, the phone's motion sensors tell us
// where it points, and ducks fly around you at fixed places in the room: turn the phone to find them, put the
// crosshair on one and tap to shoot. Don't shoot the doves, balloons or paper planes. Far-off ducks need the zoom.
// Two players: one phone hosts the game (it runs the ducks) and the other joins; each phone is its own gun.
(() => {
  const $ = s => document.querySelector(s);
  const cv = $('#cv'), g = cv.getContext('2d'), video = $('#cam');
  const DEG = Math.PI / 180, ANDROID = /Android/i.test(navigator.userAgent);
  const FONT = '"Press Start 2P", monospace';
  let W = 0, H = 0, dpr = 1, SAT = 0, SAB = 0, SAL = 0;
  function size() {
    // the notch and home-bar gaps (custom properties holding env() don't resolve, so measure a probe element)
    let pr = document.getElementById('safe-probe');
    if (!pr) { pr = document.createElement('div'); pr.id = 'safe-probe'; pr.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left)'; document.body.appendChild(pr); }
    const cs = getComputedStyle(pr); SAT = parseFloat(cs.paddingTop) || 0; SAB = parseFloat(cs.paddingBottom) || 0; SAL = parseFloat(cs.paddingLeft) || 0;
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
  let qT = [0, 0, 0, 1], q = [0, 0, 0, 1], gyro = false, orientSeen = false, orientAt = 0;
  let lookYaw = 0, lookPitch = 8 * DEG;   // used when there is no motion sensor (drag to look, or arrow keys)
  function screenAngle() { return (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0); }
  function onOrient(e) {
    if (e.alpha == null || e.beta == null) return;
    orientSeen = true; gyro = true; orientAt = performance.now();
    qT = qmul(qmul(qeulerYXZ(e.beta * DEG, e.alpha * DEG, -e.gamma * DEG), Q1), qaxis(0, 0, 1, -screenAngle() * DEG));
  }
  // zoom: 1x to 4x from the slider on the left. The camera picture is scaled up and the ducks are drawn with a
  // longer focal length, so far-away ducks become big enough to hit.
  const ZMAX = 4;
  let zoom = 1, zoomT = 1, zoomShown = 0;
  let right = [1, 0, 0], up = [0, 1, 0], fwd = [0, 0, -1], focal0 = 500, focal = 500;
  function updateView(dt) {
    if (!gyro) qT = qmul(qaxis(0, 1, 0, -lookYaw), qaxis(1, 0, 0, lookPitch));
    zoom += (zoomT - zoom) * Math.min(1, dt * 14);
    if (Math.abs(zoom - zoomT) < 0.002) zoom = zoomT;
    // smooth out sensor jitter (about 35 ms of lag); steadier still when zoomed in, where every wobble is magnified
    q = qnlerp(q, qT, 1 - Math.exp(-dt * 28 / (1 + (zoom - 1) * 0.9)));
    right = rot(q, [1, 0, 0]); up = rot(q, [0, 1, 0]); fwd = rot(q, [0, 0, -1]);
    focal0 = calcFocal(); focal = focal0 * zoom;
    if (Math.abs(zoom - zoomShown) > 0.004) showZoom();
  }
  const camYaw = () => Math.atan2(fwd[0], -fwd[2]);
  const camPitch = () => Math.asin(Math.max(-1, Math.min(1, fwd[1])));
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
  function project(p, f) {
    f = f || focal;
    const z = dot(p, fwd);
    if (z < 0.05) return null;
    return { x: W / 2 + f * dot(p, right) / z, y: H / 2 - f * dot(p, up) / z, z };
  }
  function unproject(sx, sy, f) {
    f = f || focal;
    const a = (sx - W / 2) / f, b = -(sy - H / 2) / f;
    const d = [fwd[0] + right[0] * a + up[0] * b, fwd[1] + right[1] * a + up[1] * b, fwd[2] + right[2] * a + up[2] * b], n = Math.hypot(...d);
    return d.map(v => v / n);
  }

  // ------------------------------------------------------------------ game state
  const MAG = 20, RELOAD = 1.1, PER_ROUND = 10, ARC = 70 * DEG;
  // how big things are in the room (metres, body length) and the smallest they're drawn
  const SIZE = { drake: [0.62, 44], hen: [0.62, 44], gold: [0.66, 46], dove: [0.5, 38], balloon: [0.42, 34], plane: [0.38, 34] };
  const FAR_LIFE = 10;
  // difficulty: how fast the ducks fly, how long they stay, how often they dart back the other way (jukes),
  // whether they cross each other's paths, how many fly at once, and how much each hit is worth
  const DIFF = {
    easy:   { name: 'EASY',   spd: 0.75, life: 1.3,  need: -1, juke: 0,    cross: false, flock: 0, obst: 0.7, pts: 0.5 },
    normal: { name: 'NORMAL', spd: 1,    life: 1,    need: 0,  juke: 0.12, cross: false, flock: 0, obst: 1,   pts: 1 },
    hard:   { name: 'HARD',   spd: 1.35, life: 0.82, need: 0,  juke: 0.4,  cross: true,  flock: 1, obst: 1.3, pts: 1.5 },
    insane: { name: 'INSANE', spd: 1.7,  life: 0.68, need: 1,  juke: 0.75, cross: true,  flock: 1, obst: 1.6, pts: 2 },
  };
  let diff = 'normal';
  try { const v = localStorage.getItem('pda_diff'); if (DIFF[v]) diff = v; } catch (e) {}
  const D = () => DIFF[diff];
  const bestKey = () => diff === 'normal' ? 'pda_best' : 'pda_best_' + diff;
  const KINDS = ['drake', 'hen', 'gold', 'dove', 'balloon', 'plane'], TYPES = ['duck', 'far', 'obst'], MODES = ['fly', 'escape', 'hit', 'fall', 'pop'];
  const FEATHER = { drake: ['#e2e0da', '#8e4426', '#1f9a5a', '#a9a6a0', '#5e574f'], hen: ['#b48a5a', '#8a6236', '#e0c49a', '#6a4a2a'],
    gold: ['#ffd23a', '#ffb000', '#fff1a8', '#e08a00'], dove: ['#ffffff', '#eeeef2', '#d4d4dc'], balloon: ['#e8202e', '#b3101c', '#ff6f6f'], plane: ['#f6f6f8', '#d6d6de', '#ffffff'] };
  const PCOL = ['#3ad6ff', '#ff5ec8'];   // player 1 (host or solo) and player 2
  let clock = 0, state = 'menu', stage = '', stageAt = 0, level = 1, best = 0;
  let ducks = [], nextId = 1, released = 0, roundHits = 0, tally = [], yaw0 = 0, lastSpawn = 0, nextFarAt = 0, nextObstAt = 0;
  let scores = [0, 0], streaks = [0, 0], bestStreaks = [0, 0], hitsBy = [0, 0];
  let shots = 0, ammo = MAG, reloadAt = 0, lastShot = -1;
  let recoil = 0, flashAt = -1, hitMarkAt = -1, smoke = [], feathers = [], pops = [], banner = null, hint = null, shake = 0, oopsAt = -1;
  let camOn = false, menuPaused = false, hiddenPaused = false, toastTimer = 0, seenFar = false, seenObst = false;
  // two-player: null when playing alone
  let mp = null, me = 0, friend = { az: 0, el: 0, at: -9, f: 0, flashAt: -9 }, sendAt = 0, wantRematch = false;
  function loadBest() { try { best = +localStorage.getItem(bestKey()) || 0; } catch (e) { best = 0; } }
  loadBest();

  const need = () => clamp(5 + Math.floor(level / 2) + D().need, 3, 10);
  const flock = () => (level >= 5 ? 3 : 2) + D().flock;
  const speed = () => Math.min(0.95, 0.32 + 0.07 * (level - 1)) * D().spd;
  const lifeSpan = () => Math.max(4.2, 8.5 - 0.55 * (level - 1)) * D().life;
  let crossSide = 1, jukes = 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const isHost = () => !mp || mp.role === 'host';
  const live = d => d.mode === 'fly' || d.mode === 'escape';
  const fmt = n => n.toLocaleString('en-IN');

  function setBanner(text, sub, col, dur, sfx) {
    banner = { text, sub, col: col || '#ffd23a', at: clock, dur: dur || 2.2 };
    if (sfx && SFX[sfx]) SFX[sfx]();
    if (mp && mp.role === 'host') Net.send({ t: 'e', k: 'banner', text, sub, col, dur, sfx });
  }
  function setHint(text, col, dur) { hint = { text, col: col || '#ffffff', at: clock, dur: dur || 3 }; }

  function startGame() {
    state = 'play'; level = 1; shots = 0; ammo = MAG; reloadAt = 0; zoomT = 1;
    scores = [0, 0]; streaks = [0, 0]; bestStreaks = [0, 0]; hitsBy = [0, 0];
    ducks = []; smoke = []; feathers = []; pops = []; banner = null; hint = null; tally = []; released = 0; roundHits = 0;
    seenFar = false; seenObst = false; menuPaused = false; wantRematch = false;
    friend = { az: 0, el: 0, at: -9, f: 0, flashAt: -9 };
    me = mp && mp.role === 'guest' ? 1 : 0;
    yaw0 = camYaw();
    for (const s of ['#menu', '#results', '#lobby', '#pausem']) $(s).hidden = true;
    $('#hud').hidden = false;
    if (isHost()) startRound(); else { stage = 'intro'; stageAt = clock; }
  }
  function startRound() {
    stage = 'intro'; stageAt = clock; released = 0; roundHits = 0; tally = []; ducks = [];
    setBanner(`ROUND ${level}`, mp ? 'FACE THE SAME WAY AS YOUR FRIEND' : `HIT ${need()} OF ${PER_ROUND} DUCKS`, '#ffd23a', 2.4, 'round');
  }
  function newObj(o) {
    const d = Object.assign({ id: nextId++, mode: 'fly', born: clock, phase: Math.random() * 5, vaz: 0, vel: 0, raz: 0, rel: 0, rd: 0, face: 1, quackAt: clock + rnd(0.6, 2.5) }, o);
    ducks.push(d);
    announce(d);
    return d;
  }
  // first sound and, the first time, a tip for the new kinds of thing
  function announce(d) {
    if (d.type === 'far') {
      SFX.far();
      if (!seenFar) { seenFar = true; setHint('FAR DUCK! SLIDE THE ZOOM UP \u2191', '#7fe9ff', 3.2); }
    } else if (d.type === 'obst') {
      if (d.kind === 'dove') SFX.coo();
      if (!seenObst) { seenObst = true; setHint("DON'T SHOOT DOVES, BALLOONS OR PLANES", '#ffb000', 3.6); }
    } else SFX.quack(rnd(0.9, 1.15));
  }
  function spawn() {
    const gold = level >= 2 && Math.random() < 0.12;
    const d = newObj({
      type: 'duck', kind: gold ? 'gold' : Math.random() < 0.4 ? 'hen' : 'drake', life: lifeSpan() * (gold ? 0.75 : 1),
      az: yaw0 + rnd(-ARC * 0.85, ARC * 0.85), el: rnd(-10, -4) * DEG, dist: rnd(6, 9),
      spd: speed() * (gold ? 1.6 : 1) * rnd(0.85, 1.15), tDist: rnd(5.5, 9.5), slot: released,
      jukeAt: clock + jukeGap(), boost: 0,
    });
    pickWaypoint(d);
    if (D().cross) {
      // hard and insane: ducks come in from alternate sides and fly across each other's paths
      crossSide = -crossSide;
      d.az = yaw0 + crossSide * rnd(0.55, 0.9) * ARC; d.tAz = yaw0 - crossSide * rnd(0.35, 0.85) * ARC; d.tEl = rnd(14, 30) * DEG;
    }
    released++; lastSpawn = clock;
  }
  // a far-off duck: tiny without the zoom, worth a lot, gone in 10 seconds
  function spawnFar() {
    const d = newObj({ type: 'far', kind: Math.random() < 0.5 ? 'drake' : 'hen', life: FAR_LIFE,
      az: yaw0 + rnd(-ARC * 0.7, ARC * 0.7), el: rnd(4, 16) * DEG, dist: rnd(45, 60), spd: rnd(0.035, 0.06) });
    d.tAz = d.az + (Math.random() < 0.5 ? -1 : 1) * 0.6; d.tEl = d.el + rnd(-3, 3) * DEG; d.tDist = d.dist;
    return d;
  }
  // things you must not shoot
  function spawnObst(kind) {
    kind = kind || (Math.random() < 0.45 ? 'dove' : Math.random() < 0.55 ? 'balloon' : 'plane');
    if (kind === 'dove') {
      const d = newObj({ type: 'obst', kind, life: 10, az: yaw0 + rnd(-ARC * 0.8, ARC * 0.8), el: rnd(-8, -2) * DEG, dist: rnd(5, 8), spd: speed() * 0.75, tDist: rnd(5, 8) });
      pickWaypoint(d); return d;
    }
    if (kind === 'balloon') return newObj({ type: 'obst', kind, life: 99, az: yaw0 + rnd(-ARC * 0.7, ARC * 0.7), el: -18 * DEG, dist: rnd(4, 7), vel: rnd(0.05, 0.075), sway: rnd(0, 6) });
    const dir = Math.random() < 0.5 ? 1 : -1;
    return newObj({ type: 'obst', kind: 'plane', life: 99, az: yaw0 - dir * ARC * 1.05, el: rnd(8, 30) * DEG, dist: rnd(3.5, 6), vaz: dir * rnd(0.28, 0.36), vel: -0.012, face: dir });
  }
  function pickWaypoint(d) {
    d.tAz = yaw0 + rnd(-ARC, ARC);
    d.tEl = rnd(6, 42) * DEG;
    if (Math.random() < 0.35) d.tDist = d.kind === 'dove' ? rnd(5, 8) : rnd(5, 10);
  }
  const posOf = d => dirOf(d.az, d.el).map(v => v * d.dist);

  function step(dt) {
    clock += dt;
    recoil = Math.max(0, recoil - dt * 7);
    shake = Math.max(0, shake - dt * 3);
    if (reloadAt && clock >= reloadAt) { ammo = MAG; reloadAt = 0; }
    stepParticles(dt);
    if (state !== 'play') return;
    if (!isHost()) { for (const d of ducks) stepClient(d, dt); ducks = ducks.filter(d => !d.gone); return; }
    if (stage === 'intro' && clock - stageAt > 2.4) {
      stage = 'play'; stageAt = clock; yaw0 = camYaw(); lastSpawn = clock - 1;
      nextFarAt = clock + rnd(6, 10); nextObstAt = clock + rnd(3, 6);
    }
    if (stage === 'play') {
      const count = t => ducks.filter(d => d.type === t && !d.gone && d.mode !== 'fall').length;
      const flying = ducks.filter(d => d.type === 'duck' && d.mode === 'fly').length;
      if (released < PER_ROUND && flying < flock() && clock - lastSpawn > 0.7) spawn();
      if (released < PER_ROUND - 1 && clock > nextFarAt && !count('far')) { spawnFar(); nextFarAt = clock + FAR_LIFE + rnd(6, 10); }
      if (released < PER_ROUND && clock > nextObstAt && count('obst') < (level >= 4 ? 2 : 1) + (D().obst > 1.2 ? 1 : 0)) { spawnObst(); nextObstAt = clock + (rnd(5, 9) - Math.min(3, level * 0.4)) / D().obst; }
      if (released >= PER_ROUND && !ducks.some(d => d.type === 'duck')) endRound();
    }
    if (stage === 'clear' && clock - stageAt > 3) { level++; startRound(); }
    for (const d of ducks) {
      const a0 = d.az, e0 = d.el, r0 = d.dist;
      stepObj(d, dt);
      if (dt > 0) { d.raz = wrap(d.az - a0) / dt; d.rel = (d.el - e0) / dt; d.rd = (d.dist - r0) / dt; }
      if (Math.abs(d.raz) > 0.02 && d.kind !== 'plane') d.face = Math.sign(d.raz);
    }
    ducks = ducks.filter(d => !d.gone);
    if (mp && clock > sendAt) sendSnap();
  }
  const jukeGap = () => D().juke ? rnd(0.5, 1.5) / D().juke : 1e9;
  function fly(d, dt) {
    // a juke: the duck suddenly darts back the way it came, with a burst of speed
    if (d.type === 'duck' && D().juke && clock > d.jukeAt && clock - d.born > 0.8) {
      d.jukeAt = clock + jukeGap();
      d.tAz = d.az - wrap(d.tAz - d.az) * rnd(0.6, 1.1); d.tEl = clamp(d.el - (d.tEl - d.el) * rnd(0.4, 0.9), 2 * DEG, 44 * DEG);
      d.vaz = -d.vaz * 0.8; d.vel = -d.vel * 0.8; d.boost = 0.7; jukes++;
    }
    d.boost = Math.max(0, (d.boost || 0) - dt * 1.2);
    const dAz = wrap(d.tAz - d.az) * Math.cos(d.el), dEl = d.tEl - d.el, n = Math.hypot(dAz, dEl);
    if (n < (d.type === 'far' ? 0.5 : 4) * DEG) { if (d.type === 'far') { d.tAz = d.az - Math.sign(dAz || 1) * 0.6; d.tEl = d.el + rnd(-3, 3) * DEG; } else pickWaypoint(d); }
    const sp = d.spd * (1 + (d.boost || 0)), k = Math.min(1, dt * (d.boost ? 5 : 2.2)), tx = n ? dAz / n * sp : 0, ty = n ? dEl / n * sp : 0;
    d.vaz += (tx - d.vaz) * k; d.vel += (ty - d.vel) * k;
    d.az += d.vaz * dt / Math.max(0.3, Math.cos(d.el)); d.el += d.vel * dt;
    d.dist += (d.tDist - d.dist) * Math.min(1, dt * 0.4);
  }
  function stepObj(d, dt) {
    const age = clock - d.born;
    if (d.mode === 'fly') {
      if (d.type === 'far') {
        if (age > d.life) { d.gone = true; return; }   // it simply vanishes into the distance
        fly(d, dt);
      } else if (d.kind === 'balloon') {
        d.el += d.vel * dt; d.az += Math.sin(clock * 0.8 + d.sway) * 0.02 * dt;
        if (d.el > 65 * DEG) d.gone = true;
      } else if (d.kind === 'plane') {
        d.az += d.vaz * dt; d.el += d.vel * dt;
        if (Math.abs(wrap(d.az - yaw0)) > ARC * 1.15 && Math.sign(wrap(d.az - yaw0)) === Math.sign(d.vaz)) d.gone = true;
      } else {
        if (age > d.life) {
          d.mode = 'escape';
          if (d.type === 'duck') { tally[d.slot] = 'miss'; streaks = streaks.map(() => 0); SFX.escape(); addPop('MISSED', '#ff8a8a', posOf(d)); if (mp) Net.send({ t: 'e', k: 'miss', id: d.id }); }
          return;
        }
        fly(d, dt);
        if (clock > d.quackAt) { if (d.kind === 'dove') SFX.coo(); else SFX.quack(rnd(0.85, 1.2)); d.quackAt = clock + rnd(2.5, 5); }
      }
    } else if (d.mode === 'escape') {
      d.vel += (1.1 - d.vel) * Math.min(1, dt * 2); d.el += d.vel * dt; d.dist += dt * 4; d.az += d.vaz * dt;
      if (d.el > 80 * DEG || d.dist > 30) d.gone = true;
    } else if (d.mode === 'hit') {
      if (clock - d.hitAt > 0.45) { d.mode = 'fall'; d.vel = 0; }
    } else if (d.mode === 'pop') {
      if (clock - d.hitAt > 0.2) d.gone = true;
    } else if (d.mode === 'fall') {
      d.vel -= dt * 2.6; d.el += d.vel * dt;
      if (d.el < -35 * DEG || (d.type === 'far' && clock - d.hitAt > 2.5)) { d.gone = true; if (d.type !== 'far') SFX.thud(); }
    }
  }
  function endRound() {
    stage = 'clear'; stageAt = clock;
    ducks = ducks.filter(d => d.type === 'duck');   // the far duck and any doves, balloons and planes leave with the round
    if (roundHits >= need()) {
      const perfect = roundHits === PER_ROUND, bonus = perfect ? 1000 * level : 0;
      if (bonus) { scores[0] += bonus; if (mp) scores[1] += bonus; }
      setBanner(perfect ? 'PERFECT!' : 'ROUND CLEAR!', perfect ? `BONUS +${bonus}` : `${roundHits} OF ${PER_ROUND} DUCKS`, '#7cfc9a', 3, 'clear');
    } else gameOver();
  }
  function gameOver() {
    state = 'over'; stage = 'over';
    if (mp && mp.role === 'host') Net.send({ t: 'over', sc: scores, lv: level, hb: hitsBy, bs: bestStreaks });
    showResults();
  }
  function showResults() {
    const mine = scores[me], newBest = !mp && mine > best;
    if (newBest) { best = mine; try { localStorage.setItem(bestKey(), String(best)); } catch (e) {} }
    setTimeout(() => (newBest || (mp && scores[me] > scores[1 - me]) ? SFX.best : SFX.over)(), 150);
    $('#hud').hidden = true; $('#pausem').hidden = true; menuPaused = false;
    let head = 'GAME OVER';
    if (mp) head = scores[me] > scores[1 - me] ? 'YOU WIN!' : scores[me] < scores[1 - me] ? 'FRIEND WINS!' : 'DRAW!';
    $('#r-head').textContent = head;
    $('#r-score').textContent = fmt(mine);
    $('#r-best').textContent = (mp ? `ROUND ${level} \u00b7 TEAM` : newBest ? 'NEW BEST!' : `BEST ${fmt(best)}`) + ` \u00b7 ${D().name}`;
    $('#r-best').classList.toggle('new', newBest);
    $('#r-vs').hidden = !mp;
    if (mp) $('#r-vs').innerHTML = [0, 1].map(i => `<div style="color:${PCOL[i]}"><b>P${i + 1}${i === me ? ' (YOU)' : ''}</b>${fmt(scores[i])}</div>`).join('');
    $('#r-round').textContent = level;
    $('#r-hits').textContent = hitsBy[me];
    $('#r-acc').textContent = shots ? Math.round(Math.min(1, hitsBy[me] / shots) * 100) + '%' : '0%';
    $('#r-streak').textContent = bestStreaks[me];
    $('#again').textContent = 'PLAY AGAIN';
    $('#results').hidden = false;
  }

  // ------------------------------------------------------------------ shooting
  function objLen(d, z) {
    const [m, min] = SIZE[d.kind];
    const len = focal * m / z;
    return d.type === 'far' ? Math.max(5, len) : Math.max(min * Math.min(zoom, 1.6), len);
  }
  const hitR = (d, len) => len * (d.kind === 'balloon' ? 0.6 : 0.5) + (d.type === 'far' ? 5 : 14);
  // what's under the crosshair: the nearest thing in front, so a balloon or dove can block a duck behind it
  function pickTarget() {
    let bestD = null, bestZ = 1e9;
    for (const d of ducks) {
      if (!live(d)) continue;
      const s = project(posOf(d)); if (!s) continue;
      if (Math.hypot(s.x - W / 2, s.y - H / 2) < hitR(d, objLen(d, s.z)) && s.z < bestZ) { bestZ = s.z; bestD = d; }
    }
    return bestD;
  }
  function fire() {
    if (state !== 'play' || menuPaused) return;
    if (clock - lastShot < 0.11) return;
    if (reloadAt) return;
    if (ammo <= 0) { SFX.empty(); reload(); return; }
    lastShot = clock; ammo--; shots++; recoil = 1; flashAt = clock; shake = 0.25;
    SFX.gun();
    if (navigator.vibrate) navigator.vibrate(18);
    if (zoom < 1.6) puffSmoke();
    const d = pickTarget();
    if (isHost()) { if (d) applyHit(d, 0); else streaks[0] = 0; }
    else {
      // tell the host; show the hit straight away and let the host confirm the points
      Net.send({ t: 'shot', id: d ? d.id : null });
      if (d) { d.mode = d.kind === 'balloon' ? 'pop' : 'hit'; d.hitAt = clock; d.local = true; if (d.type !== 'obst') { SFX.hit(); hitMarkAt = clock; } }
    }
    if (ammo === 0) setTimeout(reload, 250);
  }
  // the host decides every hit (its own and the friend's) and tells the other phone
  function applyHit(d, who) {
    const where = posOf(d), pa = [+(wrap(d.az - yaw0)).toFixed(4), +d.el.toFixed(4), +d.dist.toFixed(2)];
    if (d.type === 'obst') {
      const pen = 250 + 50 * level;
      scores[who] = Math.max(0, scores[who] - pen); streaks[who] = 0;
      d.mode = d.kind === 'balloon' ? 'pop' : 'hit'; d.hitAt = clock;
      if (d.kind === 'plane') { d.mode = 'fall'; d.vel = 0.2; }
      hitFx(d, where, who, { oops: true, pen });
      if (mp) Net.send({ t: 'e', k: 'oops', id: d.id, p: who, pen, kind: d.kind, pa });
      return;
    }
    const wasLive = d.mode;
    d.mode = 'hit'; d.hitAt = clock; hitsBy[who]++; streaks[who]++; bestStreaks[who] = Math.max(bestStreaks[who], streaks[who]);
    if (d.type === 'duck') { roundHits++; tally[d.slot] = 'hit'; }   // a duck caught as it flies off still counts
    const st = streaks[who], mult = st >= 5 ? 3 : st >= 3 ? 2 : 1;
    const pts = Math.round((d.type === 'far' ? 400 : d.kind === 'gold' ? 500 : 100) * level * mult * D().pts);
    scores[who] += pts;
    hitFx(d, where, who, { pts, mult });
    if (mp) Net.send({ t: 'e', k: 'hit', id: d.id, p: who, pts, mult, kind: d.kind, type: d.type, pa, was: wasLive });
  }
  function hitFx(d, where, who, r) {
    const mine = who === me, tag = mp && !mine ? `P${who + 1} ` : '';
    if (r.oops) {
      const what = d.kind === 'dove' ? 'DOVE' : d.kind === 'balloon' ? 'BALLOON' : 'PLANE';
      addPop(`${tag}-${r.pen}`, mine ? '#ff5a5a' : PCOL[who], where, `DON'T SHOOT THE ${what}!`);
      if (d.kind === 'balloon') SFX.pop(); else if (d.kind === 'plane') SFX.crumple(); else SFX.coo();
      if (mine) { SFX.buzz(); oopsAt = clock; shake = 0.5; if (navigator.vibrate) navigator.vibrate([60, 40, 60]); }
    } else {
      const sub = d.type === 'far' ? 'LONG SHOT!' : r.mult > 1 ? `x${r.mult} STREAK` : '';
      addPop(`${tag}+${r.pts}`, !mine ? PCOL[who] : d.kind === 'gold' || d.type === 'far' ? '#ffd23a' : '#ffffff', where, sub);
      if (mine && !d.local) { SFX.hit(); hitMarkAt = clock; }
      if (!mine) SFX.hit();
      if (d.kind === 'gold' || d.type === 'far') SFX.gold();
      if (mine && navigator.vibrate) navigator.vibrate([20, 30, 40]);
    }
    const cols = FEATHER[d.kind], n = d.kind === 'balloon' ? 14 : d.kind === 'plane' ? 8 : 18, spread = d.type === 'far' ? 6 : 1.6;
    for (let i = 0; i < n; i++) feathers.push({ p: where.slice(), v: [rnd(-spread, spread), rnd(-0.2, 2.2) * (spread / 1.6), rnd(-spread, spread)], at: clock, life: rnd(1.3, 2.4),
      col: cols[i % cols.length], rot: rnd(0, 6), spin: rnd(-7, 7), shape: d.kind === 'balloon' ? 1 : d.kind === 'plane' ? 2 : 0, sz: d.type === 'far' ? 0.5 : d.kind === 'balloon' ? 0.09 : 0.08 });
  }
  function addPop(text, col, p, sub) { pops.push({ text, col, p, at: clock, sub: sub || '' }); }
  function reload() { if (reloadAt || ammo === MAG || state !== 'play') return; reloadAt = clock + RELOAD; SFX.reload(); }

  // gun smoke: grey puffs that leave the muzzle, hang in the air where you fired and drift up as they fade
  function puffSmoke() {
    const m = Gun.muzzle(W, H, 1), dir = unproject(m[0], m[1], focal0);
    for (let i = 0; i < 9; i++) {
      const dd = 0.32 + i * 0.035 + rnd(0, 0.04);
      smoke.push({ p: dir.map(v => v * dd + rnd(-0.015, 0.015)), v: fwd.map((v, j) => v * rnd(0.25, 0.7) + (j === 1 ? rnd(0.05, 0.16) : rnd(-0.05, 0.05))),
        r0: rnd(0.012, 0.022), r1: rnd(0.07, 0.13), at: clock + i * 0.012, life: rnd(1.3, 2.1), kind: i % 3, spin: rnd(0, 6.3), turn: rnd(-0.8, 0.8) });
    }
    if (smoke.length > 90) smoke.splice(0, smoke.length - 90);
  }
  function stepParticles(dt) {
    for (const s of smoke) { const drag = Math.exp(-dt * 2.2); s.v = s.v.map((v, j) => v * drag + (j === 1 ? dt * 0.06 : 0)); s.p = s.p.map((v, j) => v + s.v[j] * dt); }
    smoke = smoke.filter(s => clock - s.at < s.life);
    for (const f of feathers) {
      const fall = f.shape === 1 ? 3.2 : f.shape === 2 ? 1.6 : 1.4;
      f.v[1] -= dt * fall; f.v = f.v.map(v => v * Math.exp(-dt * 1.8));
      f.p = f.p.map((v, j) => v + f.v[j] * dt + (j === 0 && f.shape !== 1 ? Math.sin((clock - f.at) * 5 + f.rot) * dt * 0.35 : 0)); f.rot += f.spin * dt;
    }
    feathers = feathers.filter(f => clock - f.at < f.life);
    if (feathers.length > 160) feathers.splice(0, feathers.length - 160);
    pops = pops.filter(p => clock - p.at < 1.3);
  }

  // ------------------------------------------------------------------ two players: messages
  const r3 = v => Math.round(v * 1000) / 1000;
  function sendSnap() {
    sendAt = clock + 0.1;
    Net.send({ t: 's', st: stage, lv: level, rl: released, rh: roundHits, ta: Array.from({ length: PER_ROUND }, (_, i) => tally[i] === 'hit' ? 'h' : tally[i] === 'miss' ? 'm' : '-').join(''),
      sc: scores, sk: streaks, a: [r3(wrap(camYaw() - yaw0)), r3(camPitch()), shots],
      o: ducks.map(d => [d.id, KINDS.indexOf(d.kind), TYPES.indexOf(d.type), MODES.indexOf(d.mode), r3(wrap(d.az - yaw0)), r3(d.el), r3(d.dist), r3(d.raz), r3(d.rel), r3(d.rd), d.face,
        d.type === 'far' ? r3(d.life - (clock - d.born)) : 0]) });
  }
  // the joining phone shows the host's ducks, gliding between updates
  function onSnap(m) {
    if (state !== 'play') return;
    if (stage === 'intro' && m.st === 'play') yaw0 = camYaw();   // a new round: "straight ahead" is where you face now
    stage = m.st; level = m.lv; released = m.rl; roundHits = m.rh; scores = m.sc; streaks = m.sk;
    tally = m.ta.split('').map(c => c === 'h' ? 'hit' : c === 'm' ? 'miss' : undefined);
    friendAim(m.a[0], m.a[1], m.a[2]);
    const seen = new Set();
    for (const o of m.o) {
      const [id, ki, ti, mi, az, el, dist, raz, rel, rd, face, lifeLeft] = o;
      seen.add(id);
      let d = ducks.find(x => x.id === id);
      const mode = MODES[mi];
      if (!d) {
        d = { id, kind: KINDS[ki], type: TYPES[ti], mode, az: yaw0 + az, el, dist, phase: Math.random() * 5, born: clock };
        ducks.push(d);
        if (mode === 'fly') announce(d);
      } else if (d.local && (mode === 'fly' || mode === 'escape') && clock - d.hitAt < 0.6) {
        continue;   // our own shot is on its way to the host: keep showing the hit for a moment
      } else if (d.mode === 'fly' && mode === 'escape' && d.type === 'duck') SFX.escape();
      d.mode = mode; d.sAz = yaw0 + az; d.sEl = el; d.sD = dist; d.raz = raz; d.rel = rel; d.rd = rd; d.face = face; d.sAt = clock;
      if (d.type === 'far') d.born = clock - (FAR_LIFE - lifeLeft);
    }
    for (const d of ducks) if (!seen.has(d.id)) d.gone = true;
  }
  function stepClient(d, dt) {
    if (d.sAt == null) return;
    if (d.mode === 'pop' && d.local) { if (clock - d.hitAt > 0.2) d.gone = true; return; }
    const t = Math.min(0.35, clock - d.sAt), k = Math.min(1, dt * 12);
    d.az += wrap(d.sAz + d.raz * t - d.az) * k; d.el += (d.sEl + d.rel * t - d.el) * k; d.dist += (d.sD + d.rd * t - d.dist) * k;
  }
  function friendAim(az, el, f) {
    if (f > friend.f && friend.at > 0) { friend.flashAt = clock; SFX.gunFar(); }
    friend.az = az; friend.el = el; friend.f = f; friend.at = clock;
  }
  function onMsg(m) {
    if (!mp) return;
    if (m.t === 's') onSnap(m);
    else if (m.t === 'a') friendAim(m.az, m.el, m.f);
    else if (m.t === 'shot' && mp.role === 'host' && state === 'play') {
      if (m.id == null) { streaks[1] = 0; return; }
      const d = ducks.find(x => x.id === m.id);
      if (d && live(d)) applyHit(d, 1); else Net.send({ t: 'e', k: 'late', id: m.id });
    } else if (m.t === 'e' && mp.role === 'guest') onEvent(m);
    else if (m.t === 'start') { if (DIFF[m.diff]) diff = m.diff; lobbyHide(); startGame(); }
    else if (m.t === 'over' && mp.role === 'guest') {
      state = 'over'; stage = 'over'; scores = m.sc; level = m.lv; hitsBy = m.hb; bestStreaks = m.bs;
      showResults();
    } else if (m.t === 'again' && mp.role === 'host') {
      wantRematch = true;
      if (state === 'over') { $('#again').textContent = 'START REMATCH'; toast('Your friend wants a rematch. Tap START REMATCH.'); }
    } else if (m.t === 'bye') friendLeft();
    else if (m.t === 'full') { lobbyMsg('That game already has two players.'); Net.close(); }
  }
  function onEvent(m) {
    const d = ducks.find(x => x.id === m.id);
    const where = m.pa ? dirOf(yaw0 + m.pa[0], m.pa[1]).map(v => v * m.pa[2]) : d ? posOf(d) : [0, 0, -5];
    const obj = d || { kind: m.kind || 'drake', type: m.type || 'duck' };
    if (m.k === 'banner') { banner = { text: m.text, sub: m.sub, col: m.col || '#ffd23a', at: clock, dur: m.dur || 2.2 }; if (m.sfx && SFX[m.sfx]) SFX[m.sfx](); }
    else if (m.k === 'hit') {
      if (d && m.p !== me) { d.mode = 'hit'; d.hitAt = clock; }
      if (m.p === me) { hitsBy[me]++; }
      hitFx(obj, where, m.p, { pts: m.pts, mult: m.mult });
    } else if (m.k === 'oops') {
      if (d) { d.mode = m.kind === 'balloon' ? 'pop' : m.kind === 'plane' ? 'fall' : 'hit'; d.hitAt = clock; }
      hitFx(obj, where, m.p, { oops: true, pen: m.pen });
    } else if (m.k === 'late') addPop('TOO LATE', '#c9c2e0', where, 'YOUR FRIEND GOT IT');
    else if (m.k === 'miss') { SFX.escape(); addPop('MISSED', '#ff8a8a', where); }
  }
  function friendLeft() {
    if (!mp) return;
    const wasGuest = mp.role === 'guest';
    mp = null; Net.close();
    if (state === 'play' && !wasGuest) { toast('Your friend left. You can keep playing on your own.'); me = 0; scores[1] = 0; return; }
    if (state === 'play' && wasGuest) { quitToTitle(); toast('The host ended the game.'); return; }
    if (state === 'over') { $('#r-vs').hidden = true; $('#again').textContent = 'PLAY AGAIN'; toast('Your friend left.'); }
    if (!$('#lobby').hidden) { lobbyReset(); lobbyMsg('Your friend left.'); }
  }
  Net.on('msg', onMsg);
  Net.on('lost', () => friendLeft());

  // ------------------------------------------------------------------ drawing
  function text(str, x, y, sz, col, align, sh) {
    g.font = `${sz}px ${FONT}`; g.textAlign = align || 'left'; g.textBaseline = 'middle';
    const o = Math.max(2, Math.round(sz * 0.12));
    g.fillStyle = sh || 'rgba(10,5,25,.85)'; g.fillText(str, x + o, y + o);
    g.fillStyle = col; g.fillText(str, x, y);
  }
  const halo = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return c; })();
  function frameOf(d) {
    if (d.kind === 'plane') return 0;
    if (d.kind === 'balloon') return Math.floor(clock * 2 + d.phase) % 8;
    if (d.mode === 'hit' || d.mode === 'fall') return 'hit';
    const fps = d.mode === 'escape' ? 44 : d.kind === 'dove' ? 26 : 30;
    return Math.floor((clock + d.phase) * fps) % Birds.FRAMES;
  }
  function drawObj(d, s) {
    if (d.mode === 'pop') return;
    const len = objLen(d, s.z), fr = frameOf(d);
    let rotn = 0, alpha = 1;
    if (d.mode === 'fall') rotn = (clock - d.hitAt) * (d.kind === 'plane' ? 6 : 4) * (d.face || 1);
    else if (d.kind === 'plane') rotn = 0.08 * (d.face || 1);
    else if (d.kind !== 'balloon') rotn = -clamp((d.rel || 0) * 0.8, -0.45, 0.45) * (d.face || 1);
    if (d.type === 'far' && d.mode === 'fly') {
      const left = d.life - (clock - d.born);
      if (left < 1.5) alpha = Math.floor(clock * 10) % 2 ? 0.25 : 1;   // blinks before it disappears
    }
    // a soft shadow behind it so it reads against a bright window or sky
    if (len > 14) { g.globalAlpha = alpha; g.drawImage(halo, s.x - len * 0.9, s.y - len * 0.8, len * 1.8, len * 1.6); g.globalAlpha = 1; }
    Birds.draw(g, d.kind, fr, s.x, s.y, len, (d.face || 1) < 0, rotn, alpha);
    if (d.kind === 'gold' && d.mode === 'fly') {
      g.fillStyle = '#fff6c0';
      for (let i = 0; i < 4; i++) { const a = clock * 3 + i * 1.6, rr = len * (0.65 + 0.12 * Math.sin(clock * 7 + i)); if (Math.floor(clock * 8 + i) % 2) g.fillRect(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr * 0.7, 3, 3); }
    }
    // far ducks get a pulsing ring so you can spot them before zooming in
    if (d.type === 'far' && d.mode === 'fly') {
      const left = Math.max(0, d.life - (clock - d.born)), r = Math.max(18, len * 0.9) + Math.sin(clock * 8) * 2;
      g.save(); g.globalAlpha = alpha; g.strokeStyle = '#7fe9ff'; g.lineWidth = 2; g.setLineDash([5, 4]); g.lineDashOffset = -clock * 20;
      g.beginPath(); g.arc(s.x, s.y, r, 0, 7); g.stroke(); g.setLineDash([]);
      g.strokeStyle = '#ffd23a'; g.lineWidth = 3; g.beginPath(); g.arc(s.x, s.y, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left / d.life); g.stroke();
      g.restore();
      if (len < 26) text(`x${Math.round(400 * level * D().pts)}`, s.x, s.y - r - 12, 8, '#7fe9ff', 'center');
    }
  }
  // arrows on the screen edge for ducks you can't see, so you know which way to turn
  function drawArrows() {
    // keep clear of the zoom slider on the left
    const tp = 92, bt = H - 70, cy = (tp + bt) / 2, lf = 100 + SAL, rt = W - 46, cx = (lf + rt) / 2, mx = (rt - lf) / 2, my = (bt - tp) / 2;
    for (const d of ducks) {
      if (d.mode !== 'fly' || d.type === 'obst') continue;
      const p = posOf(d), z = dot(p, fwd), x = dot(p, right), y = dot(p, up);
      const s = z > 0.05 ? { x: W / 2 + focal * x / z, y: H / 2 - focal * y / z } : null;
      if (s && s.x > 0 && s.x < W && s.y > 0 && s.y < H) continue;
      const far = d.type === 'far', col = far ? '#7fe9ff' : d.kind === 'gold' ? '#ffd23a' : '#ff5a5a';
      const a = z > 0 ? Math.atan2(-y, x) : Math.atan2(-y * 0.3, x >= 0 ? 1 : -1), c = Math.cos(a), sn = Math.sin(a), k = Math.min(mx / Math.abs(c || 1e-6), my / Math.abs(sn || 1e-6));
      const ax = cx + c * k, ay = cy + sn * k, pulse = 1 + 0.12 * Math.sin(clock * 8 + d.id);
      g.save(); g.translate(ax, ay);
      g.fillStyle = 'rgba(10,5,25,.55)'; g.beginPath(); g.arc(0, 0, 26, 0, 7); g.fill();
      g.strokeStyle = far ? '#7fe9ff' : d.kind === 'gold' ? '#ffd23a' : '#ffffff'; g.lineWidth = 2; g.stroke();
      Birds.draw(g, d.kind, 2, 0, 3, 30, c < 0);
      if (far) text('FAR', 0, -34, 7, '#7fe9ff', 'center');
      g.rotate(a); g.scale(pulse, pulse); g.fillStyle = col;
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
  function drawSmoke() {   // smoke is right in front of the gun, so it's drawn without the zoom
    const list = smoke.map(s => ({ s, pr: project(s.p, focal0) })).filter(o => o.pr && clock >= o.s.at).sort((a, b) => b.pr.z - a.pr.z);
    for (const { s, pr } of list) {
      const k = (clock - s.at) / s.life, r = focal0 * (s.r0 + (s.r1 - s.r0) * Math.sqrt(k)) / pr.z, a = 0.5 * (1 - k) * Math.min(1, k * 12);
      if (r < 1 || a <= 0.01) continue;
      const spr = smokeSprites[s.kind], ang = s.spin + (clock - s.at) * s.turn;
      g.save(); g.globalAlpha = Math.min(1, a * 1.6); g.translate(pr.x, pr.y); g.rotate(ang);
      g.drawImage(spr, -r * 1.3, -r * 1.3, r * 2.6, r * 2.6); g.restore();
    }
  }
  function drawFeathers() {
    for (const f of feathers) {
      const pr = project(f.p); if (!pr) continue;
      const k = (clock - f.at) / f.life, sz = Math.max(4, focal * f.sz / pr.z);
      g.save(); g.globalAlpha = Math.min(1, (1 - k) * 2); g.translate(pr.x, pr.y); g.rotate(f.rot);
      if (f.shape === 0) {   // a feather: soft vane with a quill down the middle
        g.fillStyle = f.col; g.beginPath(); g.ellipse(0, 0, sz * 0.62, sz * 0.2, 0, 0, 7); g.fill();
        g.strokeStyle = 'rgba(60,45,35,.55)'; g.lineWidth = Math.max(0.8, sz * 0.04);
        g.beginPath(); g.moveTo(-sz * 0.75, 0); g.quadraticCurveTo(0, -sz * 0.04, sz * 0.6, 0); g.stroke();
      } else if (f.shape === 1) {   // a scrap of balloon
        g.fillStyle = f.col; g.beginPath(); g.moveTo(-sz * 0.4, -sz * 0.2); g.lineTo(sz * 0.45, -sz * 0.05); g.lineTo(-sz * 0.1, sz * 0.3); g.closePath(); g.fill();
      } else { g.fillStyle = f.col; g.fillRect(-sz * 0.4, -sz * 0.28, sz * 0.8, sz * 0.56); }
      g.restore();
    }
  }
  function drawPops() {
    for (const p of pops) {
      const pr = project(p.p); if (!pr) continue;
      const k = (clock - p.at) / 1.3, y = pr.y - 40 - k * 50;
      g.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
      text(p.text, pr.x, y, p.text.length > 6 ? 15 : 20, p.col, 'center');
      if (p.sub) text(p.sub, pr.x, y + 24, 9, p.sub.startsWith("DON'T") ? '#ffb000' : '#ff9f43', 'center');
      g.globalAlpha = 1;
    }
  }
  function friendMarker() {
    if (!mp || clock - friend.at > 2) return;
    const p = dirOf(yaw0 + friend.az, friend.el).map(v => v * 5), s = project(p), col = PCOL[1 - me], lbl = `P${2 - me}`;
    const fl = clock - friend.flashAt < 0.15;
    if (s && s.x > -20 && s.x < W + 20 && s.y > -20 && s.y < H + 20) {
      g.save(); g.translate(s.x, s.y); g.strokeStyle = col; g.lineWidth = 2; g.globalAlpha = 0.9;
      g.beginPath(); g.arc(0, 0, fl ? 20 : 14, 0, 7); g.stroke();
      for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(18, 0); g.lineTo(25, 0); g.stroke(); }
      if (fl) { g.fillStyle = col; g.globalAlpha = 0.5; g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill(); }
      g.restore();
      text(lbl, s.x, s.y - 34, 9, col, 'center');
    } else {
      const z = dot(p, fwd), x = dot(p, right), y = dot(p, up), a = z > 0 ? Math.atan2(-y, x) : Math.atan2(0, x >= 0 ? 1 : -1);
      const ex = W / 2 + Math.cos(a) * (W / 2 - 24), ey = H / 2 + Math.sin(a) * (H / 2 - 60);
      g.fillStyle = col; g.globalAlpha = 0.8; g.beginPath(); g.arc(ex, ey, fl ? 9 : 6, 0, 7); g.fill(); g.globalAlpha = 1;
      text(lbl, ex, ey - 16, 7, col, 'center');
    }
  }
  function crosshair() {
    const x = W / 2, y = H / 2, tgt = pickTarget(), warn = tgt && tgt.type === 'obst', lock = tgt && !warn;
    const col = warn ? '#ffb000' : lock ? '#ff2d55' : 'rgba(255,255,255,.95)';
    const r = lock || warn ? 20 : 26 + Math.sin(clock * 2) * 1.5, rotA = clock * (lock ? 2.5 : 0.4);
    g.save(); g.translate(x, y); g.strokeStyle = col; g.lineWidth = 2; g.shadowColor = warn ? '#ffb000' : lock ? '#ff2d55' : PCOL[me]; g.shadowBlur = 8;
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
    if (warn) text("DON'T SHOOT", x, y + 40, 9, '#ffb000', 'center');
  }
  // looking through the scope when zoomed in: dark edges and fine cross lines
  function scope() {
    const k = clamp((zoom - 1) / 0.6, 0, 1); if (k <= 0.01) return;
    const R = Math.min(W, H) * 0.47, gr = g.createRadialGradient(W / 2, H / 2, R * 0.92, W / 2, H / 2, R * 1.08);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${0.82 * k})`);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.save(); g.globalAlpha = 0.55 * k; g.strokeStyle = '#000'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(W / 2 - R, H / 2); g.lineTo(W / 2 - 34, H / 2); g.moveTo(W / 2 + 34, H / 2); g.lineTo(W / 2 + R, H / 2);
    g.moveTo(W / 2, H / 2 - R); g.lineTo(W / 2, H / 2 - 34); g.moveTo(W / 2, H / 2 + 34); g.lineTo(W / 2, H / 2 + R); g.stroke(); g.restore();
  }
  function hudDraw() {
    const top = 18 + SAT, sl = 18 + SAL;
    text(mp ? `P${me + 1} YOU` : 'SCORE', sl, top, 10, mp ? PCOL[me] : '#9fe8ff');
    text(String(scores[me]).padStart(6, '0'), sl, top + 20, 16, '#ffffff');
    if (mp) text(`P${2 - me} ${String(scores[1 - me]).padStart(6, '0')}`, sl, top + 44, 9, PCOL[1 - me]);
    const rx = W - 74;
    text(`ROUND ${level}`, rx, top, 10, '#ffd23a', 'right');
    text(`${D().name} \u00b7 ${mp ? 'TEAM' : `BEST ${best}`}`, rx, top + 20, 9, '#c9c2e0', 'right');
    // round tally: one little duck per duck, red when hit, grey when it got away
    const n = PER_ROUND, w = 22, x0 = W / 2 - (n * w) / 2;
    g.fillStyle = 'rgba(10,5,25,.55)'; g.beginPath(); g.roundRect ? g.roundRect(x0 - 8, top - 12, n * w + 16, 26, 8) : g.rect(x0 - 8, top - 12, n * w + 16, 26); g.fill();
    for (let i = 0; i < n; i++) {
      const st = tally[i], cx = x0 + i * w + w / 2;
      g.fillStyle = st === 'hit' ? '#ff4d6d' : st === 'miss' ? 'rgba(255,255,255,.25)' : i < released ? '#ffffff' : 'rgba(255,255,255,.6)';
      g.fillRect(cx - 6, top - 3, 10, 7); g.fillRect(cx + 2, top - 7, 5, 5); g.fillStyle = '#f2b33d'; g.fillRect(cx + 7, top - 5, 3, 2);
    }
    text(`NEED ${need()}`, W / 2, top + 26, 8, roundHits >= need() ? '#7cfc9a' : '#ffffff', 'center');
    if (hint) {
      const k = (clock - hint.at) / hint.dur;
      if (k > 1) hint = null;
      else { g.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : Math.floor(clock * 4) % 2 || k > 0.3 ? 1 : 0.6; text(hint.text, W / 2, top + 50, Math.min(11, W / 60), hint.col, 'center'); g.globalAlpha = 1; }
    }
    // ammo, bottom left, above the reload button
    const ay = H - 92 - SAB, ax = 76 + SAL;
    if (reloadAt) text('RELOADING', ax, ay, 10, '#ffd23a');
    else {
      text(`${ammo}/${MAG}`, ax, ay, 12, ammo <= 4 ? '#ff5a5a' : '#ffffff');
      for (let i = 0; i < MAG; i++) { g.fillStyle = i < ammo ? '#ffd27a' : 'rgba(255,255,255,.2)'; g.fillRect(ax + 76 + (i % 10) * 7, ay - 9 + Math.floor(i / 10) * 11, 4, 8); }
    }
    if (streaks[me] >= 3) text(`STREAK x${streaks[me] >= 5 ? 3 : 2}`, ax, ay - 24, 9, '#ff9f43');
    const ok = clock - oopsAt;
    if (ok < 0.4) { g.fillStyle = `rgba(255,40,40,${0.28 * (1 - ok / 0.4)})`; g.fillRect(0, 0, W, H); }
  }
  function bannerDraw() {
    if (!banner) return;
    const k = (clock - banner.at) / banner.dur; if (k > 1) { banner = null; return; }
    const a = k < 0.1 ? k / 0.1 : k > 0.85 ? (1 - k) / 0.15 : 1, s = 1 + (k < 0.1 ? (1 - k / 0.1) * 0.3 : 0);
    g.save(); g.globalAlpha = a;
    g.fillStyle = 'rgba(10,5,25,.6)'; g.fillRect(0, H * 0.3, W, H * 0.3);
    g.translate(W / 2, H * 0.42); g.scale(s, s);
    text(banner.text, 0, 0, Math.min(34, W / 16), banner.col, 'center');
    if (banner.sub) text(banner.sub, 0, 44, Math.min(14, W / (banner.sub.length * 1.15)), '#ffffff', 'center');
    g.restore();
  }
  function backdrop() {   // when there's no camera: a dusk sky that turns with you
    const hy = H / 2 + Math.tan(camPitch()) * focal;
    const gr = g.createLinearGradient(0, hy - H * zoom, 0, hy);
    gr.addColorStop(0, '#2a1650'); gr.addColorStop(0.6, '#b8507a'); gr.addColorStop(1, '#ffb36b');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2b1a3a'; g.fillRect(0, hy, W, H);
    g.fillStyle = '#3b2550';
    for (let i = 0; i < 36; i++) { const a = i * 10 * DEG, s = project(dirOf(a, 2 * DEG).map(v => v * 50)); if (s) { const k = zoom; g.fillRect(s.x - 30 * k, s.y - (20 + (i * 37 % 5) * 8) * k, 60 * k, (40 + (i * 37 % 5) * 8) * k); } }
  }
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = true;
    if (!camOn) backdrop();
    if (state === 'play' || state === 'over') {
      const vis = ducks.map(d => ({ d, s: project(posOf(d)) })).filter(o => o.s).sort((a, b) => b.s.z - a.s.z);
      for (const o of vis) drawObj(o.d, o.s);
      drawFeathers();
      drawPops();
    }
    drawSmoke();
    if (state === 'play') {
      scope();
      friendMarker();
      const sx = (Math.random() - 0.5) * shake * 10, sy = (Math.random() - 0.5) * shake * 10;
      g.save(); g.translate(sx, sy);
      crosshair();
      const down = clamp((zoom - 1) / 1.2, 0, 1) * H * 0.75;   // the gun is lowered when you look down the scope
      if (down < H * 0.7) {
        g.save(); g.translate(0, down);
        Gun.draw(g, W, H, recoil);
        const fk = clock - flashAt; if (fk < 0.07) Gun.flash(g, W, H, recoil, clock, 1 - fk / 0.07);
        g.restore();
      }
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
    const paused = hiddenPaused || (menuPaused && !mp);
    if (!paused && (sideways || state !== 'play' || mp)) step(dt);
    updateView(dt);
    if (mp && state === 'play' && mp.role === 'guest' && performance.now() > aimSendAt) { aimSendAt = performance.now() + 100; Net.send({ t: 'a', az: r3(wrap(camYaw() - yaw0)), el: r3(camPitch()), f: shots }); }
    try { draw(); } catch (e) { console.error(e); }   // one bad frame must never stop the game
    watchdog();
    requestAnimationFrame(frame);
  }
  // Phones stop the camera and can pause the motion sensor when you leave the page (say, to send the room code on
  // WhatsApp) or the screen dims. Check every half second and bring both back by themselves.
  let wdAt = 0, camTime = -1, camStillSince = 0, camFixAt = 0;
  function watchdog() {
    const now = performance.now();
    if (now < wdAt || document.hidden) return;
    wdAt = now + 500;
    if (gyro && orientAt && now - orientAt > 1500) {
      removeEventListener('deviceorientation', onOrient); addEventListener('deviceorientation', onOrient);
      if (now - orientAt > 4000) { gyro = false; orientAt = 0; toast('The motion sensor stopped. Drag the screen to look around, or close and reopen the game.'); }
    }
    if (!camOn || state !== 'play') { camStillSince = 0; return; }
    const tr = video.srcObject && video.srcObject.getVideoTracks()[0];
    if (video.currentTime !== camTime) { camTime = video.currentTime; camStillSince = now; }
    const dead = !tr || tr.readyState !== 'live', frozen = camStillSince && now - camStillSince > 2000;
    if (video.paused && !dead) video.play().catch(() => {});
    if ((dead || frozen) && now - camFixAt > 4000) { camFixAt = now; camStillSince = now; restartCamera(); }
  }
  async function restartCamera() {
    try { if (video.srcObject) video.srcObject.getTracks().forEach(t => t.stop()); } catch (e) {}
    video.srcObject = null; camOn = false;
    const ok = await startCamera();
    if (!ok) { document.body.classList.remove('cam'); toast('The camera stopped. Close and reopen the game to get it back.'); }
  }
  // keep the screen on while playing or waiting for a friend
  let wakeLock = null;
  async function keepAwake() {
    try { if (navigator.wakeLock && (!wakeLock || wakeLock.released)) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {}
  }
  let aimSendAt = 0;
  requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => {
    hiddenPaused = document.hidden && !mp;
    if (!document.hidden && prepared) {
      // back in the game: re-listen to the motion sensor, check the camera, keep the screen on again
      removeEventListener('deviceorientation', onOrient); addEventListener('deviceorientation', onOrient);
      if (gyro) orientAt = performance.now();
      const tr = video.srcObject && video.srcObject.getVideoTracks()[0];
      if (camOn && (!tr || tr.readyState !== 'live')) restartCamera(); else if (camOn) video.play().catch(() => {});
      keepAwake();
    }
  });

  // ------------------------------------------------------------------ input
  let drag = null;
  cv.addEventListener('pointerdown', e => {
    if (state !== 'play') return;
    if (gyro) { fire(); return; }
    drag = { x: e.clientX, y: e.clientY, yaw: lookYaw, pitch: lookPitch, moved: false };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 8) drag.moved = true;
    lookYaw = drag.yaw - dx / focal; lookPitch = clamp(drag.pitch + dy / focal, -60 * DEG, 80 * DEG);
  });
  cv.addEventListener('pointerup', () => { if (drag && !drag.moved) fire(); drag = null; });
  addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowLeft') lookYaw -= 4 * DEG / zoom; else if (e.key === 'ArrowRight') lookYaw += 4 * DEG / zoom;
    else if (e.key === 'ArrowUp') lookPitch = Math.min(80 * DEG, lookPitch + 4 * DEG / zoom); else if (e.key === 'ArrowDown') lookPitch = Math.max(-60 * DEG, lookPitch - 4 * DEG / zoom);
    else if (e.key === ' ') fire(); else if (e.key === 'r') reload();
    else if (e.key === '+' || e.key === '=') zoomT = Math.min(ZMAX, zoomT + 0.5); else if (e.key === '-') zoomT = Math.max(1, zoomT - 0.5);
    else if (e.key === 'Escape' && state === 'play') { if ($('#pausem').hidden) openPause(); else closePause(); }
  });
  $('#reload').addEventListener('pointerdown', e => { e.stopPropagation(); reload(); });

  // the zoom slider on the left: drag up to zoom in
  const zEl = $('#zoom'), zRail = $('#zoom .zr'), zKnob = $('#zoom .zk'), zFill = $('#zoom .zf');
  let zDrag = false, zLastTick = 1;
  function zoomFromY(y) {
    const r = zRail.getBoundingClientRect(), k = clamp(1 - (y - r.top) / r.height, 0, 1);
    zoomT = 1 + (ZMAX - 1) * k;
    if (Math.abs(zoomT - zLastTick) >= 0.5) { zLastTick = Math.round(zoomT * 2) / 2; SFX.tick(); }
  }
  zEl.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); zDrag = true; try { zEl.setPointerCapture(e.pointerId); } catch (er) {} zoomFromY(e.clientY); });
  zEl.addEventListener('pointermove', e => { if (zDrag) zoomFromY(e.clientY); });
  const zEnd = () => { zDrag = false; };
  zEl.addEventListener('pointerup', zEnd); zEl.addEventListener('pointercancel', zEnd);
  zEl.addEventListener('dblclick', () => { zoomT = 1; });
  function showZoom() {
    zoomShown = zoom;
    const k = (zoom - 1) / (ZMAX - 1);
    zKnob.style.bottom = `calc(${(k * 100).toFixed(2)}% - 17px)`; zFill.style.height = `${(k * 100).toFixed(2)}%`;
    zKnob.textContent = `${zoom < 1.05 ? 1 : zoom.toFixed(1)}x`;
    zEl.classList.toggle('on', zoom > 1.05);
    video.style.transform = zoom > 1.001 ? `scale(${zoom.toFixed(3)})` : '';
  }

  // the pause menu: resume, restart with a fresh game, or quit to the title screen
  function openPause() {
    if (state !== 'play') return;
    menuPaused = true;
    $('#p-note').textContent = mp ? 'The game keeps going while this menu is open.' : '';
    $('#p-restart').disabled = !!(mp && mp.role === 'guest');
    $('#p-restart').textContent = mp && mp.role === 'guest' ? 'ONLY THE HOST CAN RESTART' : 'RESTART';
    $('#pausem').hidden = false;
  }
  function closePause() { menuPaused = false; $('#pausem').hidden = true; }
  function quitToTitle() {
    if (mp) { Net.send({ t: 'bye' }); setTimeout(() => Net.close(), 200); mp = null; }
    state = 'menu'; stage = ''; ducks = []; menuPaused = false; zoomT = 1;
    for (const s of ['#hud', '#pausem', '#results', '#lobby']) $(s).hidden = true;
    $('#menu').hidden = false;
    showDiff();
  }
  $('#pause').addEventListener('pointerdown', e => { e.stopPropagation(); });
  $('#pause').addEventListener('click', e => { e.stopPropagation(); openPause(); });
  $('#p-resume').addEventListener('click', closePause);
  $('#p-restart').addEventListener('click', () => {
    if (mp && mp.role === 'guest') return;
    closePause();
    if (mp) Net.send({ t: 'start', diff });
    startGame();
  });
  $('#p-quit').addEventListener('click', quitToTitle);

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
  // everything that has to be asked for inside a tap: sound, motion (iPhone), full screen, the camera
  let prepared = false;
  async function prepare() {
    SFX.unlock();
    let motionAsk = null;
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') motionAsk = DeviceOrientationEvent.requestPermission().catch(() => 'denied');
    const el = document.documentElement;
    if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
    if (motionAsk) await motionAsk;
    removeEventListener('deviceorientation', onOrient); addEventListener('deviceorientation', onOrient);
    keepAwake();
    if (window.PDAInstall) PDAInstall.hide();
    const camOk = await startCamera();
    if (!prepared) setTimeout(() => {
      const msgs = [];
      if (!camOk) msgs.push('Camera is off, so you are hunting over a dusk sky.');
      if (!orientSeen) msgs.push('No motion sensor found: drag the screen to look around, tap to shoot.');
      if (msgs.length) toast(msgs.join(' '));
    }, 1200);
    prepared = true;
  }
  async function begin() {
    $('#menu').hidden = true; $('#results').hidden = true;
    await prepare();
    startGame();
  }
  $('#play').addEventListener('click', () => { mp = null; begin(); });
  $('#again').addEventListener('click', () => {
    if (!mp) { begin(); return; }
    if (mp.role === 'host') { Net.send({ t: 'start', diff }); startGame(); }
    else { Net.send({ t: 'again' }); $('#again').textContent = 'ASKED HOST\u2026'; toast('Asked the host for a rematch.'); }
  });
  $('#r-quit').addEventListener('click', quitToTitle);
  $('#share').addEventListener('click', async () => {
    const msg = `I scored ${fmt(scores[me])} in Pixel Ducks AR and reached round ${level}. Can you beat me?`;
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) await navigator.share({ title: 'Pixel Ducks AR', text: msg, url });
      else { await navigator.clipboard.writeText(msg + ' ' + url); toast('Copied! Paste it in WhatsApp.'); }
    } catch (e) {}
  });
  function showDiff() {
    for (const b of document.querySelectorAll('#diff button')) b.setAttribute('aria-pressed', b.dataset.d === diff ? 'true' : 'false');
    $('#diff-note').textContent = { easy: 'Slower ducks that stay longer. Half points.', normal: 'The classic hunt. Ducks sometimes change direction.',
      hard: 'Faster ducks that cross paths and dart back. 1.5x points.', insane: 'Very fast, constant direction changes, more to dodge. 2x points.' }[diff];
    loadBest();
    $('#m-best').textContent = best ? `BEST ${fmt(best)} \u00b7 ${D().name}` : '';
  }
  for (const b of document.querySelectorAll('#diff button')) b.addEventListener('click', () => { diff = b.dataset.d; try { localStorage.setItem('pda_diff', diff); } catch (e) {} SFX.unlock(); SFX.tick(); showDiff(); });
  showDiff();

  // ------------------------------------------------------------------ two-player lobby
  const params = new URLSearchParams(location.search);
  function lobbyMsg(t) { $('#l-msg').textContent = t || ''; }
  function lobbyReset() {
    $('#l-pick').hidden = false; $('#l-hosting').hidden = true; $('#l-joining').hidden = true;
    $('#l-start').disabled = true; $('#l-status').textContent = 'Getting a room code\u2026'; $('#l-code').textContent = '\u2014';
    $('#l-join').disabled = false; lobbyMsg('');
  }
  function lobbyOpen(joinCode) {
    $('#menu').hidden = true; $('#results').hidden = true; $('#lobby').hidden = false;
    if (window.PDAInstall) PDAInstall.hide();
    lobbyReset();
    if (!Net.available()) { lobbyMsg('This browser can\u2019t do two-player. Try Chrome or Safari.'); return; }
    if (joinCode) { $('#l-pick').hidden = true; $('#l-joining').hidden = false; $('#l-input').value = joinCode; }
  }
  function lobbyHide() { $('#lobby').hidden = true; }
  function drawQR(text) {
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), c = $('#l-qr'), px = 6, q = 3, x = c.getContext('2d');
    c.width = c.height = (n + q * 2) * px;
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#140a24';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) x.fillRect((k + q) * px, (r + q) * px, px, px);
  }
  $('#m-2p').addEventListener('click', () => lobbyOpen());
  $('#l-back').addEventListener('click', () => { Net.close(); mp = null; lobbyHide(); $('#menu').hidden = false; });
  $('#l-host').addEventListener('click', async () => {
    $('#l-pick').hidden = true; $('#l-hosting').hidden = false; lobbyMsg('');
    await prepare();
    mp = { role: 'host' };
    Net.host(code => {
      $('#l-code').textContent = code;
      $('#l-status').textContent = 'Waiting for your friend to join\u2026';
      const extra = params.get('peerhost') ? `&peerhost=${params.get('peerhost')}` : '';
      drawQR(`${location.origin}${location.pathname}?join=${code}${extra}`);
    });
  });
  $('#l-join-open').addEventListener('click', () => { $('#l-pick').hidden = true; $('#l-joining').hidden = false; lobbyMsg(''); setTimeout(() => $('#l-input').focus(), 50); });
  $('#l-input').addEventListener('input', e => { e.target.value = Net.clean(e.target.value); });
  async function doJoin() {
    const code = Net.clean($('#l-input').value);
    if (code.length !== 4) { lobbyMsg('Type the 4-letter code shown on your friend\u2019s phone.'); return; }
    $('#l-join').disabled = true; lobbyMsg('Connecting\u2026');
    $('#l-input').blur();
    await prepare();
    mp = { role: 'guest' };
    Net.join(code);
  }
  $('#l-join').addEventListener('click', doJoin);
  $('#l-input').addEventListener('keydown', e => { if (e.key === 'Enter') doJoin(); });
  $('#l-start').addEventListener('click', () => { if (!Net.connected) return; Net.send({ t: 'start', diff }); lobbyHide(); startGame(); });
  Net.on('joined', () => {
    SFX.gold();
    if (mp && mp.role === 'host') { $('#l-status').textContent = 'Your friend has joined! Sit side by side, face the same way, then tap START.'; $('#l-start').disabled = false; }
    else lobbyMsg('Connected! Face the same way as your friend. The host will start the game.');
  });
  Net.on('error', msg => {
    lobbyMsg(msg); $('#l-join').disabled = false;
    if (mp && mp.role === 'host' && !Net.connected) { $('#l-status').textContent = 'Couldn\u2019t make a room.'; }
    if (state !== 'play') mp = null;
  });
  if (params.get('join')) lobbyOpen(Net.clean(params.get('join')));

  // paint every bird picture in the background while the title screen is up, a few at a time, so nothing stutters
  // the first time a bird appears in the game
  (() => {
    const jobs = [];
    for (const k of ['drake', 'hen', 'gold', 'dove', 'balloon']) for (let i = 0; i < Birds.FRAMES; i++) jobs.push([k, i]);
    for (const k of ['drake', 'hen', 'gold', 'dove']) jobs.push([k, 'hit']);
    jobs.push(['plane', 0]);
    const idle = window.requestIdleCallback || (fn => setTimeout(() => fn({ timeRemaining: () => 8 }), 30));
    const work = dl => { while (jobs.length && dl.timeRemaining() > 4) { const [k, f] = jobs.shift(); Birds.get(k, f); } if (jobs.length) idle(work); };
    idle(work);
  })();

  // hooks for automated tests (no effect on play)
  window.__pda = {
    get state() { return { state, stage, level, scores: scores.slice(), ammo, objs: ducks.map(d => d.type + ':' + d.kind + ':' + d.mode + ':' + d.id), hits: hitsBy.slice(), shots, smoke: smoke.length, camOn, gyro, yaw: camYaw(), zoom, mp: mp && mp.role, friendAt: friend.at, clock, diff, jukes }; },
    aimAt(type) { const d = ducks.find(x => x.mode === 'fly' && (!type || x.type === type || x.kind === type)); if (!d) return false; lookYaw = d.az; lookPitch = d.el; gyro = false; q = qT = qmul(qaxis(0, 1, 0, -lookYaw), qaxis(1, 0, 0, lookPitch)); right = rot(q, [1, 0, 0]); up = rot(q, [0, 1, 0]); fwd = rot(q, [0, 0, -1]); return true; },
    shoot(type) { if (!this.aimAt(type)) return false; fire(); return true; },
    aimAtDuck() { return this.aimAt('duck'); },
    where(type) { const d = ducks.find(x => x.mode === 'fly' && (!type || x.type === type || x.kind === type)); if (!d) return null; const s = project(posOf(d)); return { az: d.az, el: d.el, dist: d.dist, s, W, H, yaw: camYaw(), pitch: camPitch(), lookYaw, lookPitch }; },
    spawnFar() { return !!spawnFar(); }, spawnObst(k) { return !!spawnObst(k); },
    setZoom(z) { zoomT = z; }, fire,
  };
})();

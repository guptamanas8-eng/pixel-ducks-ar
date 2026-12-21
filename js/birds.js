// Painted, high-definition birds and things you shouldn't shoot. Everything is drawn once into sprite canvases at
// start-up (8 wing positions per bird) and then just stamped each frame, so even cheap phones keep up.
// Birds face right; origin at the middle of the body. One sprite pixel = SC of the design units below.
const Birds = (() => {
  const SC = 0.8, SW = 400, SH = 380, OX = 205, OY = 190;   // canvas size and where the body centre sits
  const FRAMES = 8;
  const rnd = (seed => () => ((seed = (seed * 16807) % 2147483647) / 2147483647))(7);

  // fine texture tiles: grey vermiculation (drake body), scaly brown (hen), soft down (dove)
  function tile(kind) {
    const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d');
    if (kind === 'verm') {
      x.strokeStyle = 'rgba(40,40,45,.35)'; x.lineWidth = 0.6;
      for (let y = 1; y < 48; y += 2.2) { x.beginPath(); for (let i = 0; i <= 48; i += 2) x.lineTo(i, y + Math.sin(i * 0.9 + y) * 0.7); x.stroke(); }
    } else if (kind === 'scale') {
      for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
        const cx = i * 8 + (j % 2) * 4, cy = j * 8;
        x.fillStyle = 'rgba(60,35,15,.55)'; x.beginPath(); x.ellipse(cx + 4, cy + 4, 2.4, 3, 0, 0, 7); x.fill();
        x.strokeStyle = 'rgba(235,205,160,.55)'; x.lineWidth = 0.9; x.beginPath(); x.arc(cx + 4, cy + 3, 3.6, 0.2, Math.PI - 0.2); x.stroke();
      }
    } else {
      for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '170,170,185'},.25)`; x.fillRect(Math.random() * 48, Math.random() * 48, 1.2, 1.2); }
    }
    return c;
  }
  const tiles = {};
  const pat = (g, k) => g.createPattern(tiles[k] || (tiles[k] = tile(k)), 'repeat');

  const LOOKS = {
    drake: { head: ['#0d5a3a', '#1f9a5a', '#2fb8a0'], ring: true, breast: ['#6b2e1a', '#8e4426'], body: ['#d8d6d0', '#a9a6a0'], tex: 'verm',
      back: '#6e6258', wing: ['#8b8378', '#5e574f'], spec: ['#1d3fb8', '#5a7cff'], prim: '#4a443e', tail: '#f2f0ea', under: '#151515', bill: ['#e9c62c', '#b89614'], nail: '#2b2b2b', eye: '#1a0f0a', feet: '#ff8a1e', curl: true },
    hen: { head: ['#6b4a2a', '#9b7448', '#b08a5a'], stripe: '#3a2614', breast: ['#7a5430', '#a57a4c'], body: ['#b48a5a', '#8a6236'], tex: 'scale',
      back: '#6a4a2a', wing: ['#8a6a48', '#5e4630'], spec: ['#1d3fb8', '#5a7cff'], prim: '#4b3a2a', tail: '#a07a50', under: '#7a5a38', bill: ['#e08a2a', '#7a4a1a'], nail: '#2b1a0a', eye: '#1a0f0a', feet: '#ff8a1e' },
    dove: { head: ['#e9e9ee', '#ffffff', '#ffffff'], breast: ['#e4e2e8', '#ffffff'], body: ['#f4f4f6', '#d9d9e0'], tex: 'down', small: true,
      back: '#e6e6ec', wing: ['#ffffff', '#d4d4dc'], prim: '#a9a9b6', tail: '#f0f0f4', under: '#e0e0e6', bill: ['#c98a8a', '#8a5050'], nail: '#5a3a3a', eye: '#141014', feet: '#e86a7a' },
  };

  function feather(g, x0, y0, x1, y1, w, fill, edge) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L * w, ny = dx / L * w;
    g.beginPath(); g.moveTo(x0, y0);
    g.quadraticCurveTo(x0 + dx * 0.5 + nx, y0 + dy * 0.5 + ny, x1, y1);
    g.quadraticCurveTo(x0 + dx * 0.5 - nx, y0 + dy * 0.5 - ny, x0, y0);
    g.fillStyle = fill; g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = 0.8; g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + dx * 0.9, y0 + dy * 0.9); g.stroke();
  }
  // a wing seen from the side: s = sin(flap angle), +1 straight up, -1 straight down; far wings are darker.
  // Built along its span u = 0 (shoulder) to 1 (tip): a broad inner wing with the blue speculum on its trailing
  // edge, then long primaries fanning to the tip.
  function wing(g, L, s, far) {
    const dk = c => far ? shade(c, -0.28) : c;
    const len = L * (far ? 0.92 : 1), F = [24, -20], R = [-40, -14];
    const D = [-len * (0.30 + 0.25 * (1 - Math.abs(s))), -len * s];            // shoulder -> tip
    const dl = Math.hypot(D[0], D[1]) || 1, ud = [D[0] / dl, D[1] / dl];
    let pp = [-ud[1], ud[0]]; const rf = [R[0] - F[0], R[1] - F[1]], rl = Math.hypot(rf[0], rf[1]);
    if (pp[0] * rf[0] + pp[1] * rf[1] < 0) pp = [-pp[0], -pp[1]];
    const N = [(pp[0] + rf[0] / rl) / 2, (pp[1] + rf[1] / rl) / 2], nl = Math.hypot(N[0], N[1]); N[0] /= nl; N[1] /= nl;
    const chord = u => rl * (u < 0.5 ? 1 - 0.25 * u : 0.875 - 0.9 * (u - 0.5));
    const lead = u => [F[0] + D[0] * u - N[0] * 3 * Math.sin(u * Math.PI), F[1] + D[1] * u - N[1] * 3 * Math.sin(u * Math.PI)];
    const trail = u => { const l = lead(u), c = chord(u); return [l[0] + N[0] * c, l[1] + N[1] * c]; };
    const path = (u0, u1, f0, f1) => {   // region between fractions f0..f1 of the chord, from span u0 to u1
      const pt = (u, f) => { const l = lead(u), c = chord(u); return [l[0] + N[0] * c * f, l[1] + N[1] * c * f]; };
      g.beginPath(); let p = pt(u0, f0); g.moveTo(p[0], p[1]);
      for (let i = 1; i <= 10; i++) { p = pt(u0 + (u1 - u0) * i / 10, f0); g.lineTo(p[0], p[1]); }
      for (let i = 10; i >= 0; i--) { p = pt(u0 + (u1 - u0) * i / 10, f1); g.lineTo(p[0], p[1]); }
      g.closePath();
    };
    // primaries: long feathers from the wrist out to the tip, overlapping like a fan
    for (let i = 7; i >= 0; i--) {
      const k = i / 7, base = lead(0.42 + 0.06 * k), b2 = trail(0.46);
      const bx = base[0] + (b2[0] - base[0]) * (0.15 + 0.7 * k), by = base[1] + (b2[1] - base[1]) * (0.15 + 0.7 * k);
      const tip = lead(1.02 - 0.12 * k), tt = trail(0.95 - 0.3 * k);
      const tx = tip[0] + (tt[0] - tip[0]) * 0.35, ty = tip[1] + (tt[1] - tip[1]) * 0.35;
      feather(g, bx, by, tx, ty, rl * 0.14, dk(i % 2 ? LOOK.prim : shade(LOOK.prim, 0.08)), 'rgba(0,0,0,.4)');
    }
    // inner wing (coverts), shaded from the leading edge
    path(0, 0.52, 0, LOOK.spec ? 0.7 : 1);
    const l0 = lead(0.2), t0 = trail(0.2), gr = g.createLinearGradient(l0[0], l0[1], t0[0], t0[1]);
    gr.addColorStop(0, dk(shade(LOOK.wing[0], 0.12))); gr.addColorStop(1, dk(LOOK.wing[1]));
    g.fillStyle = gr; g.fill();
    // speculum band, with white bars either side
    if (LOOK.spec) {
      path(0.02, 0.52, 0.68, 1);
      const sg = g.createLinearGradient(l0[0], l0[1], t0[0], t0[1]); sg.addColorStop(0, dk(LOOK.spec[0])); sg.addColorStop(1, dk(LOOK.spec[1]));
      g.fillStyle = sg; g.fill();
      g.strokeStyle = far ? 'rgba(230,230,230,.7)' : '#ffffff'; g.lineWidth = 1.6;
      for (const f of [0.68, 1]) { g.beginPath(); for (let i = 0; i <= 10; i++) { const u = 0.02 + 0.5 * i / 10, l = lead(u), c = chord(u), p = [l[0] + N[0] * c * f, l[1] + N[1] * c * f]; i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.stroke(); }
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 0.7;
      for (let i = 1; i < 7; i++) { const u = 0.02 + 0.5 * i / 7, l = lead(u), c = chord(u); g.beginPath(); g.moveTo(l[0] + N[0] * c * 0.7, l[1] + N[1] * c * 0.7); g.lineTo(l[0] + N[0] * c, l[1] + N[1] * c); g.stroke(); }
    }
    // covert scallops so the inner wing reads as rows of feathers
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 0.8;
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) {
      const u = 0.04 + i * 0.08, f = 0.18 + r * 0.17, l = lead(u), c = chord(u), x = l[0] + N[0] * c * f, y = l[1] + N[1] * c * f;
      g.beginPath(); g.arc(x, y, 3.6, Math.atan2(N[1], N[0]) - 1.2, Math.atan2(N[1], N[0]) + 1.2); g.stroke();
    }
    // a soft highlight along the leading edge
    g.strokeStyle = far ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.22)'; g.lineWidth = 2;
    g.beginPath(); for (let i = 0; i <= 10; i++) { const p = lead(i / 10 * 0.95); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.stroke();
  }
  let LOOK = LOOKS.drake;
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16), r = n >> 16, gg = (n >> 8) & 255, b = n & 255;
    const m = v => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
    return `rgb(${m(r)},${m(gg)},${m(b)})`;
  }
  function bodyPath(g, k) {
    g.beginPath(); g.moveTo(-95 * k, -4 * k);
    g.bezierCurveTo(-70 * k, -34 * k, 30 * k, -38 * k, 62 * k, -20 * k);
    g.bezierCurveTo(80 * k, -10 * k, 78 * k, 16 * k, 56 * k, 25 * k);
    g.bezierCurveTo(18 * k, 40 * k, -60 * k, 34 * k, -95 * k, 8 * k);
    g.closePath();
  }
  function bird(g, look, s) {
    LOOK = look;
    const k = look.small ? 0.8 : 1, L = look.small ? 120 : 150;
    // far wing behind everything
    g.save(); g.translate(8, -6); wing(g, L, s, true); g.restore();
    // tail fan
    g.fillStyle = look.tail;
    for (let i = 0; i < 6; i++) feather(g, -88 * k, (-2 + i) * k, (-134 + i * 2) * k, (-14 + i * 4.5) * k, 4, look.tail, 'rgba(0,0,0,.18)');
    if (look.curl) { g.strokeStyle = '#111'; g.lineWidth = 2.4; g.beginPath(); g.arc(-98 * k, -14 * k, 5, 0.6, 4.8); g.stroke(); }
    // feet tucked under the belly
    g.fillStyle = look.feet;
    g.beginPath(); g.ellipse(-46 * k, 28 * k, 13 * k, 4 * k, -0.15, 0, 7); g.fill();
    g.beginPath(); g.ellipse(-36 * k, 30 * k, 11 * k, 3.6 * k, -0.1, 0, 7); g.fill();
    // body: shaded base, fine texture, darker back, undertail
    bodyPath(g, k);
    const bg = g.createLinearGradient(0, -36 * k, 0, 36 * k); bg.addColorStop(0, shade(look.body[0], 0.1)); bg.addColorStop(0.55, look.body[0]); bg.addColorStop(1, look.body[1]);
    g.fillStyle = bg; g.fill();
    g.save(); bodyPath(g, k); g.clip();
    g.fillStyle = pat(g, look.tex); g.fillRect(-140, -60, 260, 120);
    // back and undertail
    g.fillStyle = look.back; g.globalAlpha = 0.85; g.beginPath(); g.ellipse(-20 * k, -30 * k, 70 * k, 14 * k, -0.05, 0, 7); g.fill(); g.globalAlpha = 1;
    g.fillStyle = look.under; g.beginPath(); g.ellipse(-90 * k, 6 * k, 18 * k, 14 * k, 0, 0, 7); g.fill();
    // breast
    const br = g.createRadialGradient(58 * k, 4 * k, 4, 52 * k, 8 * k, 40 * k); br.addColorStop(0, look.breast[1]); br.addColorStop(1, look.breast[0]);
    g.fillStyle = br; g.beginPath(); g.ellipse(54 * k, 8 * k, 30 * k, 30 * k, 0, 0, 7); g.fill();
    // soft light from above, shadow underneath
    const lg = g.createLinearGradient(0, -38 * k, 0, 38 * k); lg.addColorStop(0, 'rgba(255,255,255,.22)'); lg.addColorStop(0.45, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(0,0,0,.35)');
    g.fillStyle = lg; g.fillRect(-140, -60, 260, 120);
    g.restore();
    // neck and head
    const hx = (look.small ? 92 : 104) * k, hy = -34 * k, hr = look.small ? 15 : 21;
    g.beginPath(); g.moveTo(44 * k, -26 * k); g.quadraticCurveTo(70 * k, -42 * k, hx - 8, hy - 8); g.lineTo(hx - 2, hy + 14); g.quadraticCurveTo(74 * k, -14 * k, 58 * k, 4 * k); g.closePath();
    const ng = g.createLinearGradient(44 * k, -30 * k, hx, hy); ng.addColorStop(0, look.head[0]); ng.addColorStop(1, look.head[1]);
    g.fillStyle = ng; g.fill();
    if (look.ring) { g.strokeStyle = '#ffffff'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(52 * k, -31 * k); g.quadraticCurveTo(62 * k, -14 * k, 58 * k, 2 * k); g.stroke(); }
    const hg = g.createRadialGradient(hx - 6, hy - 8, 2, hx, hy, hr * 1.3);
    hg.addColorStop(0, look.head[2]); hg.addColorStop(0.45, look.head[1]); hg.addColorStop(1, look.head[0]);
    g.fillStyle = hg; g.beginPath(); g.ellipse(hx, hy, hr * 1.1, hr * 0.85, -0.15, 0, 7); g.fill();
    if (look.stripe) { g.strokeStyle = look.stripe; g.lineWidth = 2.5; g.beginPath(); g.moveTo(hx - 14, hy - 2); g.lineTo(hx + 18, hy - 5); g.stroke(); }
    // bill
    const bx = hx + hr * 0.85, by = hy - 2;
    const bl = g.createLinearGradient(bx, by - 6, bx, by + 6); bl.addColorStop(0, look.bill[0]); bl.addColorStop(1, look.bill[1]);
    const bw = look.small ? 12 : 30;
    g.beginPath(); g.moveTo(bx - 2, by - 6); g.quadraticCurveTo(bx + bw * 0.6, by - 8, bx + bw, by + 1); g.quadraticCurveTo(bx + bw - 2, by + 6, bx + bw * 0.6, by + 6); g.lineTo(bx - 2, by + 5); g.closePath();
    g.fillStyle = bl; g.fill();
    g.fillStyle = look.nail; g.beginPath(); g.ellipse(bx + bw - 3, by + 1, 3, 3.5, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(bx, by + 1); g.lineTo(bx + bw - 2, by + 2); g.stroke();
    // eye with a catch-light
    const ex = hx + hr * 0.25, ey = hy - hr * 0.2;
    g.fillStyle = look.eye; g.beginPath(); g.arc(ex, ey, look.small ? 2.6 : 3.4, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(ex + 1, ey - 1, 1.1, 0, 7); g.fill();
    // near wing in front
    wing(g, L, s, false);
  }

  // things you must not shoot
  function balloon(g, t) {
    g.strokeStyle = 'rgba(240,240,240,.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 40);
    for (let i = 1; i <= 8; i++) g.lineTo(Math.sin(i * 1.3 + t) * 5, 40 + i * 12); g.stroke();
    const gr = g.createRadialGradient(-14, -20, 4, 0, 0, 52); gr.addColorStop(0, '#ff8f8f'); gr.addColorStop(0.5, '#e8202e'); gr.addColorStop(1, '#8e0a14');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 42); g.bezierCurveTo(-48, 20, -46, -52, 0, -52); g.bezierCurveTo(46, -52, 48, 20, 0, 42); g.fill();
    g.fillStyle = '#b3101c'; g.beginPath(); g.moveTo(-5, 42); g.lineTo(5, 42); g.lineTo(0, 49); g.fill();
    g.fillStyle = 'rgba(255,255,255,.65)'; g.beginPath(); g.ellipse(-16, -26, 7, 12, -0.5, 0, 7); g.fill();
  }
  function plane(g) {
    g.lineJoin = 'round';
    g.fillStyle = '#f6f6f8'; g.beginPath(); g.moveTo(70, 0); g.lineTo(-60, -34); g.lineTo(-30, 2); g.closePath(); g.fill();
    g.fillStyle = '#d6d6de'; g.beginPath(); g.moveTo(70, 0); g.lineTo(-30, 2); g.lineTo(-60, 26); g.closePath(); g.fill();
    g.fillStyle = '#b9b9c6'; g.beginPath(); g.moveTo(70, 0); g.lineTo(-30, 2); g.lineTo(-44, 14); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(70, 0); g.lineTo(-30, 2); g.stroke();
  }

  const cache = new Map();
  function canvas() { const c = document.createElement('canvas'); c.width = Math.round(SW * SC); c.height = Math.round(SH * SC); return c; }
  // wing angle for frame i; frame 'hit' throws both wings up
  const flapS = i => Math.sin(i / FRAMES * Math.PI * 2) * 0.95 + 0.1;
  function get(kind, frame) {
    const key = kind + '|' + frame;
    let c = cache.get(key);
    if (c) return c;
    c = canvas(); const g = c.getContext('2d');
    g.scale(SC, SC); g.translate(OX, OY);
    if (kind === 'balloon') balloon(g, frame);
    else if (kind === 'plane') plane(g);
    else {
      const look = kind === 'gold' ? LOOKS.drake : LOOKS[kind];
      bird(g, look, frame === 'hit' ? 1.05 : flapS(frame));
      if (kind === 'gold') {   // gild the drake
        g.globalCompositeOperation = 'source-atop';
        const gg = g.createLinearGradient(-120, -120, 140, 120); gg.addColorStop(0, 'rgba(255,240,150,.85)'); gg.addColorStop(0.5, 'rgba(255,196,40,.8)'); gg.addColorStop(1, 'rgba(190,110,0,.85)');
        g.fillStyle = gg; g.fillRect(-OX, -OY, SW, SH);
        g.globalCompositeOperation = 'source-over';
      }
    }
    cache.set(key, c);
    return c;
  }
  // draw a sprite centred at (x, y) so that the bird's body is `len` px long
  // halved copies of each sprite, so a far-away bird is drawn from a small, clean picture (no shimmering)
  const mips = new Map();
  function mip(kind, frame, lvl) {
    if (!lvl) return get(kind, frame);
    const key = kind + '|' + frame + '|' + lvl;
    let c = mips.get(key);
    if (c) return c;
    const src = mip(kind, frame, lvl - 1);
    c = document.createElement('canvas'); c.width = Math.max(1, src.width >> 1); c.height = Math.max(1, src.height >> 1);
    const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, c.width, c.height);
    mips.set(key, c);
    return c;
  }
  function draw(g, kind, frame, x, y, len, flip, rotation, alpha) {
    const body = kind === 'balloon' ? 104 : kind === 'plane' ? 130 : 200, s = len / (body * SC);
    const lvl = Math.max(0, Math.min(3, Math.floor(Math.log2(1 / Math.max(s, 1e-3))))), c = mip(kind, frame, lvl);
    const fw = Math.round(SW * SC) * s, fh = Math.round(SH * SC) * s;
    g.save(); g.translate(x, y); if (rotation) g.rotate(rotation); if (flip) g.scale(-1, 1); if (alpha != null) g.globalAlpha = alpha;
    g.imageSmoothingEnabled = true;
    g.drawImage(c, -OX * SC * s, -OY * SC * s, fw, fh);
    g.restore();
  }
  function warm() { for (const k of ['drake', 'hen', 'gold', 'dove']) for (let i = 0; i < FRAMES; i++) get(k, i); }
  return { draw, get, warm, FRAMES, LOOKS };
})();

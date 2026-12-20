// The pistol held in gloved hands at the bottom right, drawn as a small 3D model in perspective so it points at the
// crosshair (the same gun as Neon Tag). Units are centimetres in camera space: x right, y down, z forward.
const Gun = (() => {
  let g, W, H, recoil = 0, F = 1, gloveTex = null;
  function P(x, y, z) {
    const k = recoil, land = W > H, gx = land ? 6.2 : 3.4, gy = (land ? 4.6 : 9.0) - k * 0.9, gz = 15 + k * 0.8;
    const yy = y + gy - (z * 0.07) * k;   // the muzzle climbs on recoil
    const Z = z + gz;
    return [W / 2 + F * (x + gx) / Z, H / 2 + F * yy / Z];
  }
  function face(pts, fill, stroke) {
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
    g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
  }
  function box(x0, x1, y0, y1, z0, z1, cTop, cSide, cBack, slideBack) {   // the three faces the camera sees
    const b = slideBack || 0;
    face([P(x0, y0, z0 - b), P(x0, y0, z1 - b), P(x0, y1, z1 - b), P(x0, y1, z0 - b)], cSide, 'rgba(255,255,255,.05)');
    face([P(x0, y0, z0 - b), P(x1, y0, z0 - b), P(x1, y0, z1 - b), P(x0, y0, z1 - b)], cTop, 'rgba(255,255,255,.08)');
    face([P(x0, y0, z0 - b), P(x1, y0, z0 - b), P(x1, y1, z0 - b), P(x0, y1, z0 - b)], cBack, 'rgba(0,0,0,.4)');
  }
  function lin(a, b, c0, c1) { const gr = g.createLinearGradient(a[0], a[1], b[0], b[1]); gr.addColorStop(0, c0); gr.addColorStop(1, c1); return gr; }
  function glovePattern() {   // a fine leathery grain
    if (gloveTex) return gloveTex;
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    x.fillStyle = '#3b413b'; x.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 1100; i++) { const v = 38 + Math.random() * 46; x.fillStyle = `rgba(${v},${v + 3},${v},${0.35 + Math.random() * 0.4})`; x.fillRect(Math.random() * 64, Math.random() * 64, 1.4, 1.4); }
    return (gloveTex = g.createPattern(c, 'repeat'));
  }
  function blob(pts, fill, shade) {   // a smooth closed shape through points, shaded light top-left to dark
    g.beginPath();
    const n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[n - 1], pts[0]); g.moveTo(m[0], m[1]);
    for (let i = 0; i < n; i++) { const q = mid(pts[i], pts[(i + 1) % n]); g.quadraticCurveTo(pts[i][0], pts[i][1], q[0], q[1]); }
    g.closePath(); g.fillStyle = fill; g.fill();
    if (shade) {
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const gr = g.createLinearGradient(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
      gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(0.45, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.55)');
      g.fillStyle = gr; g.fill();
    }
  }
  function capsule(a, b, r, fill, shade) {
    g.lineCap = 'round'; g.strokeStyle = fill; g.lineWidth = r * 2; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    if (shade) { g.strokeStyle = shade; g.lineWidth = r * 0.7; g.beginPath(); g.moveTo(a[0] - r * 0.25, a[1] - r * 0.45); g.lineTo(b[0] - r * 0.25, b[1] - r * 0.45); g.stroke(); }
  }
  function radial(x, y, r, col, a) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = a; g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1;
  }
  function draw(ctx, w, h, rec) {
    g = ctx; W = w; H = h; recoil = rec;
    F = Math.min(W, H) * (W > H ? 0.95 : 1.05);
    const sb = recoil * 1.6, sc = F / 22;
    g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 24; g.shadowOffsetY = 6;
    face([P(-1.3, 1.2, 0.4), P(-1.3, 1.2, 4), P(-1.5, 11, 1.5), P(-1.5, 11, -2.4)], '#1a1c1f');
    face([P(-1.3, 1.2, 0.4), P(1.3, 1.2, 0.4), P(1.5, 11, -2.4), P(-1.5, 11, -2.4)], '#141618');
    g.shadowBlur = 0; g.shadowOffsetY = 0;
    box(-1.15, 1.15, 1.3, 2.5, 3, 17.6, '#202326', lin(P(-1.15, 1.3, 3), P(-1.15, 2.5, 3), '#2a2d31', '#16181b'), '#191b1e');
    g.strokeStyle = '#1b1d20'; g.lineWidth = Math.max(3, sc * 0.55); g.lineJoin = 'round';
    g.beginPath(); const tg0 = P(-1.0, 2.5, 4.2), tg1 = P(-1.0, 4.6, 4.6), tg2 = P(-1.0, 4.8, 8.8), tg3 = P(-1.0, 2.5, 9.6);
    g.moveTo(tg0[0], tg0[1]); g.bezierCurveTo(tg1[0], tg1[1], tg2[0], tg2[1], tg3[0], tg3[1]); g.stroke();
    box(-1.3, 1.3, -1.6, 1.3, 0, 18.6, lin(P(0, -1.6, 0), P(0, -1.6, 18.6), '#4a4e54', '#2b2e33'),
      lin(P(-1.3, -1.6, 0), P(-1.3, 1.3, 0), '#34383d', '#17191c'), lin(P(-1.3, -1.6, 0), P(1.3, 1.3, 0), '#2e3236', '#1c1f22'), sb);
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) { const z = 0.9 + i * 0.42 - sb; const a = P(-1.31, -1.3, z), b = P(-1.31, 1.0, z); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1; { const a = P(-1.3, -1.6, 0.2 - sb), b = P(-1.3, -1.6, 18.4 - sb); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    face([P(0.1, -1.61, 6 - sb), P(1.1, -1.61, 6 - sb), P(1.1, -1.61, 9.5 - sb), P(0.1, -1.61, 9.5 - sb)], '#0e0f11');
    box(-1.05, 1.05, -2.35, -1.6, 0.4, 1.5, '#3a3e43', '#26292d', '#2a2d31', sb);
    face([P(-0.3, -2.36, 0.4 - sb), P(0.3, -2.36, 0.4 - sb), P(0.3, -1.85, 0.4 - sb), P(-0.3, -1.85, 0.4 - sb)], '#0b0c0d');
    const d1 = P(-0.62, -2.05, 0.39 - sb), d2 = P(0.62, -2.05, 0.39 - sb), dr = Math.max(1.2, sc * 0.09);
    g.fillStyle = '#e9f0e6'; g.beginPath(); g.arc(d1[0], d1[1], dr, 0, 7); g.arc(d2[0], d2[1], dr, 0, 7); g.fill();
    box(-0.25, 0.25, -2.2, -1.6, 17.4, 18.1, '#3a3e43', '#26292d', '#2a2d31', sb);
    const d3 = P(0, -1.95, 17.39 - sb); g.fillStyle = '#e9f0e6'; g.beginPath(); g.arc(d3[0], d3[1], dr * 0.7, 0, 7); g.fill();
    const tex = glovePattern();
    g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 18;
    blob([P(-1.4, 4.4, 3.6), P(-4.6, 4.8, 2.8), P(-6.6, 11, 1.2), P(-4, 17, 0), P(-0.8, 13, 1.8)], tex, true);
    g.restore();
    for (let i = 0; i < 3; i++) {
      const y = 5.0 + i * 1.55, a = P(-1.5, y, 3.7 - i * 0.25), b = P(-4.2, y + 0.5, 2.8 - i * 0.2);
      capsule(a, b, sc * 0.55, '#262a26'); capsule(a, b, sc * 0.49, tex, 'rgba(255,255,255,.1)');
      const kn = P(-1.6, y, 3.75 - i * 0.25); g.fillStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.arc(kn[0], kn[1], sc * 0.35, 0, 7); g.fill();
    }
    g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 22;
    blob([P(-1.2, 2.0, 2.6), P(-0.4, 0.9, 0.6), P(1.6, 0.7, -0.8), P(3.6, 2.6, -2.4), P(6.2, 9, -3.6), P(6.4, 17, -3), P(1, 17, -1), P(-0.6, 9, 0.6)], tex, true);
    g.restore();
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.5;
    { const a = P(0.2, 1.4, 0), b = P(2.6, 3.2, -1.6), c = P(3.6, 6.5, -2.6); g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(b[0], b[1], c[0], c[1]); g.stroke(); }
    { const a = P(1.2, 9.5, -1.6), b = P(4.5, 10.5, -2.8), c = P(6.3, 10, -3.4); g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(b[0], b[1], c[0], c[1]); g.stroke(); }
    blob([P(-0.3, 1.0, 0.6), P(1.4, 0.8, -0.6), P(2.8, 2.2, -1.6), P(1.0, 2.6, -0.4)], 'rgba(255,255,255,.08)');
    capsule(P(-1.5, 1.9, 1.4), P(-1.55, 1.95, 6.6), sc * 0.62, '#2f342f');
    capsule(P(-1.5, 1.9, 1.4), P(-1.55, 1.95, 6.6), sc * 0.56, tex, 'rgba(255,255,255,.12)');
    g.restore();
  }
  // where the muzzle is on screen (smoke and the flash start here)
  function muzzle(w, h, rec) { W = w; H = h; recoil = rec; F = Math.min(W, H) * (W > H ? 0.95 : 1.05); return P(0, -0.2, 18.8 - rec * 1.6); }
  function flash(ctx, w, h, rec, t, k) {
    g = ctx; const [x, y] = muzzle(w, h, rec), r = Math.min(W, H) * 0.09 * (0.6 + k * 0.6);
    radial(x, y, r * 1.8, '#ffb347', 0.55 * k); radial(x, y, r * 0.8, '#fff6d0', 0.95 * k);
    g.fillStyle = '#ffe9a8'; g.globalAlpha = 0.85 * k;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + t * 40, l = r * (1.2 + (i % 2) * 0.9);
      g.beginPath(); g.moveTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.lineTo(x + Math.cos(a + 0.18) * r * 0.25, y + Math.sin(a + 0.18) * r * 0.25); g.lineTo(x + Math.cos(a - 0.18) * r * 0.25, y + Math.sin(a - 0.18) * r * 0.25); g.fill(); }
    g.globalAlpha = 1;
  }
  return { draw, muzzle, flash };
})();

// Sounds, all made in code with Web Audio (no audio files): the pistol, hits, quacks and retro jingles.
const SFX = (() => {
  let ac = null, master = null, noiseBuf = null;
  function ctx() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createDynamicsCompressor(); master.threshold.value = -14; master.ratio.value = 6;
      const g = ac.createGain(); g.gain.value = 0.9; master.connect(g); g.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  // iPhones only play sound after a tap: call this from a tap handler once
  function unlock() {
    try { const a = ctx(), s = a.createBufferSource(); s.buffer = a.createBuffer(1, 1, 22050); s.connect(a.destination); s.start(0); } catch (e) {}
  }
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone(type, f0, f1, dur, vol, when, filt) {
    const a = ctx(), t = a.currentTime + (when || 0), o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, 0.004, vol, dur);
    let node = o;
    if (filt) { const f = a.createBiquadFilter(); f.type = filt[0]; f.frequency.value = filt[1]; f.Q.value = filt[2] || 1; o.connect(f); node = f; }
    node.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, type, freq, q, when, f1) {
    const a = ctx(), t = a.currentTime + (when || 0), s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = noiseBuf; s.playbackRate.value = 0.7 + Math.random() * 0.6;
    f.type = type; f.frequency.setValueAtTime(freq, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = q || 1;
    env(g, t, 0.003, vol, dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  const safe = fn => (...a) => { try { fn(...a); } catch (e) {} };
  return {
    unlock,
    // pistol: a sharp crack, a short body, a low thump, a bit of room, then the slide's clack
    gun: safe(() => {
      noise(0.055, 0.95, 'highpass', 1800, 0.7);
      noise(0.13, 0.6, 'bandpass', 1000, 0.9, 0, 300);
      tone('sine', 150, 45, 0.16, 0.55);
      noise(0.38, 0.13, 'lowpass', 2600, 0.7, 0.015, 500);
      noise(0.025, 0.22, 'bandpass', 3600, 4, 0.055);
      tone('square', 2300, 1700, 0.018, 0.05, 0.075, ['highpass', 1500, 1]);
    }),
    hit: safe(() => { tone('square', 1200, 900, 0.05, 0.12); tone('square', 900, 160, 0.6, 0.1, 0.08, ['lowpass', 2400]); tone('sine', 1320, 0, 0.09, 0.2); }),
    quack: safe((pitch = 1) => {
      tone('sawtooth', 640 * pitch, 380 * pitch, 0.1, 0.13, 0, ['bandpass', 1100, 2.5]);
      tone('sawtooth', 580 * pitch, 330 * pitch, 0.12, 0.12, 0.14, ['bandpass', 1000, 2.5]);
    }),
    thud: safe(() => { tone('sine', 120, 50, 0.18, 0.35); noise(0.15, 0.2, 'lowpass', 600, 1); }),
    gold: safe(() => { [988, 1319, 1568, 1976].forEach((f, i) => tone('square', f, 0, 0.09, 0.08, i * 0.06, ['lowpass', 4000])); }),
    escape: safe(() => { [523, 659, 784].forEach((f, i) => tone('triangle', f, f * 1.06, 0.1, 0.14, i * 0.09)); }),
    empty: safe(() => { noise(0.03, 0.3, 'bandpass', 3200, 4); tone('square', 900, 0, 0.03, 0.05); }),
    reload: safe(() => {
      noise(0.05, 0.35, 'bandpass', 2600, 5); noise(0.05, 0.35, 'bandpass', 1800, 5, 0.32);
      tone('sine', 300, 1300, 0.45, 0.08, 0.05); noise(0.06, 0.4, 'bandpass', 3800, 6, 0.6);
    }),
    count: safe(go => tone('square', go ? 1046 : 523, 0, go ? 0.35 : 0.12, 0.12, 0, ['lowpass', 3000])),
    round: safe(() => { [523, 659, 784, 1046].forEach((f, i) => tone('square', f, 0, 0.12, 0.1, i * 0.1, ['lowpass', 3000])); }),
    clear: safe(() => { [784, 659, 784, 1046, 1318].forEach((f, i) => tone('square', f, 0, 0.13, 0.1, i * 0.11, ['lowpass', 3000])); }),
    over: safe(() => { [523, 494, 466, 440, 330].forEach((f, i) => tone('square', f, f * 0.98, i === 4 ? 0.6 : 0.16, 0.1, i * 0.18, ['lowpass', 2200])); }),
    best: safe(() => { [523, 523, 523, 698, 880, 784, 1046].forEach((f, i) => tone('square', f, 0, i === 6 ? 0.6 : 0.14, 0.1, i * 0.15, ['lowpass', 3000])); }),
  };
})();

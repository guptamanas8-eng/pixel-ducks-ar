// Two-player link between two phones. One phone hosts and gets a short room code; the other joins with the code (or
// by scanning the QR code). The phones then talk to each other directly over WebRTC; the free PeerJS server is only
// used to introduce them. Nothing about the game is stored on any server.
const Net = (() => {
  const PREFIX = 'pixelducks-ar-';
  const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no 0/O or 1/I/L, so codes are easy to read out
  let peer = null, conn = null, role = null, handlers = {};
  const emit = (k, ...a) => { if (handlers[k]) try { handlers[k](...a); } catch (e) { console.error(e); } };

  function options() {
    // ?peerhost=host:port uses a local PeerJS server (for testing without the internet)
    const ph = new URLSearchParams(location.search).get('peerhost');
    if (!ph) return { debug: 0 };
    const [host, port] = ph.split(':');
    return { host, port: +port || 9000, path: '/', secure: false, debug: 0, config: { iceServers: [] } };
  }
  function newCode() { let s = ''; for (let i = 0; i < 4; i++) s += ABC[Math.floor(Math.random() * ABC.length)]; return s; }
  function wire(c) {
    conn = c;
    c.on('data', d => { if (d && typeof d === 'object') emit('msg', d); });
    c.on('close', () => { if (conn === c) { conn = null; emit('lost'); } });
    c.on('error', () => {});
  }
  function explain(err) {
    const t = err && err.type;
    if (t === 'peer-unavailable') return 'No game with that code. Check the code on your friend\u2019s screen.';
    if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Can\u2019t reach the game server. Check your internet and try again.';
    if (t === 'browser-incompatible' || t === 'webrtc') return 'This browser can\u2019t do two-player. Try Chrome or Safari.';
    return 'Connection problem. Try again.';
  }

  // host a room: calls back with the code, then 'joined' when the friend connects
  function host(onCode, tries = 0) {
    close();
    role = 'host';
    const code = newCode();
    peer = new Peer(PREFIX + code, options());
    peer.on('open', () => onCode(code));
    peer.on('connection', c => {
      if (conn) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 300); }); return; }   // only one friend
      c.on('open', () => { wire(c); emit('joined'); });
    });
    peer.on('error', err => {
      if (err.type === 'unavailable-id' && tries < 4) { host(onCode, tries + 1); return; }
      if (err.type === 'peer-unavailable') return;
      emit('error', explain(err));
    });
    peer.on('disconnected', () => { if (peer && !peer.destroyed) try { peer.reconnect(); } catch (e) {} });
  }
  // join a room by code
  function join(code) {
    close();
    role = 'guest';
    peer = new Peer(options());
    let done = false;
    const fail = msg => { if (!done) { done = true; emit('error', msg); } };
    const timer = setTimeout(() => fail('Couldn\u2019t connect. Make sure your friend\u2019s game is still showing the code.'), 15000);
    peer.on('open', () => {
      const c = peer.connect(PREFIX + code.toUpperCase(), { reliable: true, serialization: 'json' });
      c.on('open', () => { clearTimeout(timer); done = true; wire(c); emit('joined'); });
      c.on('error', () => {});
    });
    peer.on('error', err => { clearTimeout(timer); fail(explain(err)); });
  }
  function send(m) { if (conn && conn.open) try { conn.send(m); } catch (e) {} }
  function close() {
    if (conn) try { conn.close(); } catch (e) {}
    if (peer) try { peer.destroy(); } catch (e) {}
    conn = null; peer = null; role = null;
  }
  return {
    host, join, send, close,
    on(k, fn) { handlers[k] = fn; },
    get role() { return role; },
    get connected() { return !!(conn && conn.open); },
    available: () => typeof Peer === 'function' && !!window.RTCPeerConnection,
    clean: s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4),
  };
})();

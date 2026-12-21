// Install as an app (the same flow as the clinic app): one-tap install on Android Chrome, with a progress sheet
// while Chrome adds it to the home screen; Add-to-Home-Screen steps on iPhone; Chrome-menu steps on Android when
// Chrome hasn't offered one-tap install. Never pops up during a game, only on the title screen.
(() => {
  if ('serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
  const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  if (standalone()) return;

  const ua = navigator.userAgent;
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const iosInApp = /FBAN|FBAV|Instagram|Line\/|GSA\//.test(ua);
  const isAndroid = /Android/i.test(ua);
  const androidWebView = isAndroid && (/; wv\)/.test(ua) || /FBAN|FBAV|Instagram|Line\/|WhatsApp/i.test(ua));
  let deferred = null, shown = false, installedNow = false, prog = null;

  const overlay = document.getElementById('pi-overlay'), sheet = document.getElementById('pi-sheet');
  const buttons = [...document.querySelectorAll('.pi-open')];
  const ICON = {
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8"/></svg>',
    add: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
    menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10.5l5 5 5-5"/><path d="M5 19.5h14"/></svg>',
    tick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  };
  const canOffer = () => !installedNow && (!!deferred || (isIOS && !iosInApp) || isAndroid);
  const onTitle = () => !document.getElementById('menu').hidden;
  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function head(title) {
    const h = el('div', 'pi-head'), img = el('img'); img.src = '/icons/icon-192.png'; img.alt = '';
    const box = el('div'), t = el('div', 'pi-title', title || 'Install the game'); t.id = 'pi-title';
    box.append(t, el('div', 'pi-sub', 'Pixel Ducks AR')); h.append(img, box); return h;
  }
  function steps(list) {
    const ol = el('ol', 'pi-steps');
    for (const [icon, text] of list) { const li = el('li'); li.innerHTML = ICON[icon]; li.append(document.createTextNode(text)); ol.append(li); }
    return ol;
  }
  function render() {
    sheet.textContent = ''; sheet.append(el('div', 'pi-handle'), head());
    const actions = el('div', 'pi-actions');
    if (deferred) {
      sheet.append(el('p', 'pi-body', 'Play from your home screen in one tap. No app store, no download.'));
      const ul = el('ul', 'pi-perks');
      ['Opens full screen, straight into the game', 'Plays offline once installed', 'Takes almost no space'].forEach(p => ul.append(el('li', null, p)));
      sheet.append(ul);
      const go = el('button', 'pi-primary pi-install'); go.type = 'button'; go.onclick = install; go.innerHTML = ICON.down;
      go.append(document.createTextNode('INSTALL GAME'), el('small', null, 'FREE'));
      const later = el('button', 'pi-later', 'Not now'); later.type = 'button'; later.onclick = hide;
      actions.append(go, later);
    } else if (isAndroid) {
      sheet.append(el('p', 'pi-body', 'Add the game to your home screen in two quick steps:'));
      sheet.append(steps(androidWebView
        ? [['menu', 'Tap ⋮ (top right) and choose "Open in Chrome"'], ['add', 'In Chrome, tap the INSTALL GAME button']]
        : [['menu', 'Tap ⋮ in Chrome (top right)'], ['add', 'Choose "Install app" or "Add to Home screen"']]));
      const ok = el('button', 'pi-primary', 'GOT IT'); ok.type = 'button'; ok.onclick = hide; actions.append(ok);
    } else {
      sheet.append(el('p', 'pi-body', 'Add the game to your home screen in two quick steps:'));
      sheet.append(steps([['share', 'Tap the Share button in Safari'], ['add', 'Choose "Add to Home Screen", then Add']]));
      const ok = el('button', 'pi-primary', 'GOT IT'); ok.type = 'button'; ok.onclick = hide; actions.append(ok);
    }
    sheet.append(actions);
  }
  function show(force) {
    if (!canOffer() || (!force && (shown || !onTitle()))) return;
    shown = true; render(); overlay.hidden = false; requestAnimationFrame(() => overlay.classList.add('show'));
  }
  function hide() { overlay.classList.remove('show'); setTimeout(() => { overlay.hidden = true; }, 220); }
  overlay.addEventListener('click', e => { if (e.target === overlay && !prog) hide(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !overlay.hidden && !prog) hide(); });

  async function install() {
    if (!deferred) return;
    const p = deferred; deferred = null;
    let accepted = false;
    try { p.prompt(); const choice = await p.userChoice; accepted = !!choice && choice.outcome === 'accepted'; } catch (e) {}
    if (accepted) startProgress(); else hide();
    updateButtons();
  }
  // progress while Chrome adds the app to the home screen (usually 5-30 seconds)
  function startProgress() {
    sheet.textContent = ''; sheet.append(el('div', 'pi-handle'), head('Installing...'));
    sheet.append(el('p', 'pi-body', 'Keep this page open. It usually takes a few seconds.'));
    const wrap = el('div', 'pi-progress'), track = el('div', 'pi-track'), fill = el('div', 'pi-fill'), meta = el('div', 'pi-pmeta'), label = el('span', null, 'Downloading'), pct = el('b', null, '0%');
    track.setAttribute('role', 'progressbar'); track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '100');
    track.append(fill); meta.append(label, pct); wrap.append(track, meta); sheet.append(wrap);
    const ul = el('ul', 'pi-stages'), lis = ['Confirmed', 'Downloading the game', 'Adding to your home screen'].map(x => { const li = el('li', null, x); ul.append(li); return li; });
    sheet.append(ul);
    overlay.hidden = false; overlay.classList.add('show');
    const t0 = Date.now();
    prog = { fill, pct, label, lis, track, timer: null, done: false };
    const tick = () => {
      if (!prog || prog.done) return;
      const sec = (Date.now() - t0) / 1000;
      setProgress(Math.min(92, Math.round(92 * (1 - Math.exp(-sec / 6)))));   // eases toward 92% until Chrome confirms
      if (sec > 45) { finishProgress(false); return; }
      prog.timer = setTimeout(tick, 250);
    };
    setProgress(4); tick();
  }
  function setProgress(v) {
    if (!prog) return;
    prog.fill.style.width = v + '%'; prog.pct.textContent = v + '%'; prog.track.setAttribute('aria-valuenow', String(v));
    const stage = v < 10 ? 0 : v < 60 ? 1 : 2;
    prog.lis.forEach((li, i) => { li.className = i < stage ? 'done' : i === stage ? 'on' : ''; });
    prog.label.textContent = stage < 2 ? 'Downloading' : 'Almost done';
  }
  function finishProgress(confirmed) {
    if (!prog || prog.done) return;
    prog.done = true; clearTimeout(prog.timer);
    prog.fill.style.width = '100%'; prog.pct.textContent = '100%'; prog.lis.forEach(li => { li.className = 'done'; });
    setTimeout(() => {
      sheet.textContent = '';
      const box = el('div', 'pi-success'), t = el('div', 'pi-tick'); t.innerHTML = ICON.tick;
      box.append(el('div', 'pi-handle'), t, el('div', 'pi-title', confirmed ? 'GAME INSTALLED' : 'ALMOST THERE'));
      box.append(el('p', 'pi-body', confirmed ? 'Find "Pixel Ducks" on your home screen.' : '"Pixel Ducks" will appear on your home screen in a moment.'));
      const ok = el('button', 'pi-primary', 'DONE'); ok.type = 'button'; ok.onclick = hide;
      const a = el('div', 'pi-actions'); a.append(ok); box.append(a); sheet.append(box);
      prog = null;
    }, 500);
  }
  function updateButtons() { for (const b of buttons) b.hidden = !canOffer(); }
  for (const b of buttons) b.addEventListener('click', () => show(true));

  addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferred = e; updateButtons();
    if (!overlay.hidden && !prog) { render(); return; }
    setTimeout(() => show(false), 2500);
  });
  addEventListener('appinstalled', () => {
    deferred = null; installedNow = true; updateButtons();
    if (prog) { finishProgress(true); return; }
    hide();
  });
  if (isIOS && !iosInApp) { updateButtons(); setTimeout(() => show(false), 3000); }
  // Android: if Chrome hasn't offered one-tap install within 4 s, show the menu steps instead
  if (isAndroid) {
    updateButtons();
    const related = ('getInstalledRelatedApps' in navigator) ? navigator.getInstalledRelatedApps().catch(() => []) : Promise.resolve([]);
    related.then(apps => {
      if (apps && apps.length) { installedNow = true; updateButtons(); return; }
      setTimeout(() => { if (!deferred && !installedNow) show(false); }, 4000);
    });
  }
  // the game hides the sheet when play starts
  window.PDAInstall = { hide };
})();

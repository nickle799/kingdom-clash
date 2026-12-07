/* Shared client code for every page */
(function () {
  'use strict';
  const KC = (window.KC = {});

  // ------------------------------------------------------------ sky
  const R = (a, b) => a + Math.random() * (b - a);
  KC.mountSky = function (opts) {
    opts = opts || {};
    const sky = document.createElement('div');
    sky.className = 'sky' + (opts.skyline ? ' full' : '');
    const add = (cls, css) => { const d = document.createElement('i'); d.className = cls; if (css) d.style.cssText = css; sky.appendChild(d); return d; };
    if (opts.skyline) { add('aurora a1'); add('aurora a2'); add('aurora a3'); add('horizon'); }
    // tiny stars: a few box-shadow fields (one element each) pulsing at different phases
    const fields = opts.lite ? 1 : 3, per = Math.round((opts.stars || 70) * 0.7 / fields);
    for (let f = 0; f < fields; f++) {
      const sh = [];
      for (let i = 0; i < per; i++) { const z = R(.5, 1.6).toFixed(1); sh.push((R(0, 100)).toFixed(2) + 'vw ' + (R(0, opts.skyline ? 66 : 90)).toFixed(2) + 'vh 0 ' + z + 'px rgba(255,246,216,' + R(.55, 1).toFixed(2) + ')'); }
      add('sfield', 'box-shadow:' + sh.join(',') + ';--d:' + (3.5 + f * 1.7) + 's;--delay:-' + f * 1.3 + 's');
    }
    const med = Math.round((opts.stars || 70) * 0.3);
    for (let i = 0; i < med; i++) {
      const size = R(1.6, opts.big ? 3.4 : 2.4);
      add('star', 'left:' + R(0, 100) + '%;top:' + R(0, opts.skyline ? 66 : 85) + '%;width:' + size + 'px;height:' + size + 'px;--d:' + R(3, 8) + 's;--delay:-' + R(0, 6) + 's');
    }
    if (opts.skyline) {
      for (let i = 0; i < 14; i++) {
        const size = R(10, 26);
        add('star spk', 'left:' + R(2, 96) + '%;top:' + R(2, 56) + '%;width:' + size + 'px;height:' + size + 'px;--d:' + R(3.5, 7) + 's;--delay:-' + R(0, 6) + 's');
      }
      const mw = add('moon-wrap'); mw.innerHTML = '<div class="moon-halo"></div><div class="moon"></div>';
      for (let i = 0; i < 34; i++) add('mote', 'left:' + R(0, 100) + '%;--s:' + R(2, 4.6).toFixed(1) + 'px;--d:' + R(22, 42).toFixed(1) + 's;--delay:-' + R(0, 40).toFixed(1) + 's;--sx:' + R(-4, 6).toFixed(1) + 'vw');
      for (let i = 0; i < 6; i++) add('lantern', 'left:' + R(4, 94) + '%;--d:' + R(55, 85).toFixed(0) + 's;--delay:-' + R(0, 70).toFixed(0) + 's;transform:scale(' + R(.7, 1.2).toFixed(2) + ')');
      sky.insertAdjacentHTML('beforeend', KC.skylineSvg());
      // shooting stars: straight diagonal streaks across the open upper sky (never over the castle)
      const shoot = () => {
        if (!document.hidden) {
          const left = Math.random() < .6, a = left ? R(14, 28) : 180 - R(14, 28), len = R(16, 26) * (innerWidth / 100);
          const dx = Math.cos(a * Math.PI / 180) * len, dy = Math.sin(a * Math.PI / 180) * len;
          const x = left ? R(4, 48) : R(52, 88);
          const e = add('shoot', 'left:' + x + 'vw;top:' + R(3, 26) + 'vh;--a:' + a + 'deg;--dx:' + dx.toFixed(0) + 'px;--dy:' + dy.toFixed(0) + 'px');
          e.addEventListener('animationend', () => e.remove());
        }
        setTimeout(shoot, R(5500, 12000));
      };
      setTimeout(shoot, 2500);
    }
    document.body.prepend(sky);
  };
  // original generic fairytale skyline: layered hills, a sprawling asymmetric castle of slender turrets, lit windows
  KC.skylineSvg = function () {
    const G = 340; // ground line of the castle base
    let wins = [[], [], []], wi = 0;
    const win = (x, y, w, h) => { wins[wi++ % 3].push('<rect x="' + x + '" y="' + y + '" width="' + (w || 6) + '" height="' + (h || 11) + '" rx="3"/>'); };
    const body = (x, w, top, bot) => '<rect x="' + x + '" y="' + top + '" width="' + w + '" height="' + (bot - top) + '"/>';
    const cren = (x, w, y) => { let o = ''; for (let i = 0; i + 8 <= w; i += 14) o += '<rect x="' + (x + i) + '" y="' + (y - 8) + '" width="8" height="9"/>'; return o; };
    const cone = (x, w, top, h, over) => '<polygon points="' + (x - (over == null ? w * .16 : over)) + ',' + top + ' ' + (x + w + (over == null ? w * .16 : over)) + ',' + top + ' ' + (x + w / 2) + ',' + (top - h) + '"/>';
    const flag = (cx, top, cls, len) => '<rect x="' + (cx - 1) + '" y="' + (top - 30) + '" width="2" height="30"/><polygon class="flag ' + cls + '" points="' + (cx + 1) + ',' + (top - 30) + ' ' + (cx + (len || 20)) + ',' + (top - 24) + ' ' + (cx + 1) + ',' + (top - 17) + '"/>';
    const onion = (x, w, top, h) => { const cx = x + w / 2; return '<path d="M' + (x - 4) + ' ' + top + ' C' + (x - 10) + ' ' + (top - h * .45) + ' ' + (cx - 5) + ' ' + (top - h * .62) + ' ' + cx + ' ' + (top - h) + ' C' + (cx + 5) + ' ' + (top - h * .62) + ' ' + (x + w + 10) + ' ' + (top - h * .45) + ' ' + (x + w + 4) + ' ' + top + ' Z"/>'; };
    // main castle (right of centre)
    let c = '';
    c += body(930, 500, 262, G) + cren(930, 500, 262);                       // curtain wall
    c += body(1040, 190, 200, 270);                                          // great hall
    c += '<polygon points="1030,200 1240,200 1135,152"/>';                   // hall gable
    c += body(985, 34, 150, G) + cone(985, 34, 150, 78) + flag(1002, 72, '', 22);          // slender turret 1
    c += body(1230, 46, 120, G) + cone(1230, 46, 120, 96) + flag(1253, 24, 'f2', 24);      // tall tower
    c += body(1300, 40, 180, G) + onion(1300, 40, 180, 66);                  // domed tower
    c += '<rect x="1318" y="98" width="2" height="22"/>';
    c += body(1372, 30, 205, G) + cone(1372, 30, 205, 60) + flag(1387, 145, 'f3', 18);     // end turret
    c += body(940, 26, 222, G) + cone(940, 26, 222, 48);                     // wall turret
    c += body(1176, 26, 168, 270) + cone(1176, 26, 168, 54);                 // keep spire
    c += body(1100, 52, 232, G) + '<polygon points="1096,232 1156,232 1126,200"/>'; // gatehouse
    c += '<rect x="1054" y="300" width="2" height="0"/>';
    // arched gate cut-out is drawn lighter in the glow group
    [[996, 170], [996, 200], [1240, 150], [1240, 185], [1308, 205], [1380, 232], [1186, 190], [1060, 222], [1090, 222], [1200, 222], [1118, 252], [1138, 252]].forEach(p => win(p[0], p[1], 6, 12));
    [[1060, 270], [1090, 270], [1000, 290], [1250, 280], [1320, 270], [1190, 276]].forEach(p => win(p[0], p[1], 6, 11));
    // hilltop outpost (left)
    let o = '';
    o += body(150, 120, 270, G) + cren(150, 120, 270);
    o += body(160, 28, 214, G) + cone(160, 28, 214, 64) + flag(174, 150, 'f2', 16);
    o += body(232, 34, 232, G) + onion(232, 34, 232, 52);
    [[170, 240], [244, 252], [200, 292]].forEach(p => win(p[0], p[1], 6, 11));
    // distant faint castle
    let far = '';
    far += body(640, 70, 268, G) + cone(640, 24, 220, 52, 4) + body(640, 24, 220, G) + cone(686, 24, 232, 44, 4) + body(686, 24, 232, G);
    const tree = (x, y, s) => '<path d="M' + x + ' ' + y + ' q' + (-9 * s) + ' ' + (-8 * s) + ' ' + (-5 * s) + ' ' + (-24 * s) + ' q' + (5 * s) + ' ' + (-20 * s) + ' ' + (5 * s) + ' ' + (-30 * s) + ' q' + (0) + ' ' + (10 * s) + ' ' + (5 * s) + ' ' + (30 * s) + ' q' + (4 * s) + ' ' + (16 * s) + ' ' + (-5 * s) + ' ' + (24 * s) + ' z"/>';
    let trees = '';
    [[80, 330, 1], [112, 322, 1.2], [300, 322, 1], [330, 326, 1.3], [520, 328, 1.1], [840, 334, 1.2], [880, 336, 1], [1480, 322, 1.2], [1520, 326, 1.4], [1560, 322, 1]].forEach(t => trees += tree(t[0], t[1] + 12, t[2]));
    return '<svg class="skyline" viewBox="0 0 1600 380" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g transform="translate(0 40)">' +
      '<defs><linearGradient id="kcHillF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe8c4"/><stop offset="1" stop-color="#8fd3a6"/></linearGradient>' +
      '<linearGradient id="kcHillB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9cdf7"/><stop offset="1" stop-color="#d4b0ee"/></linearGradient>' +
      '<linearGradient id="kcCastle" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e3cdf6"/></linearGradient>' +
      '<radialGradient id="kcGlow" cx="50%" cy="100%" r="60%"><stop offset="0" stop-color="#ffffff" stop-opacity=".8"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>' +
      '<path fill="url(#kcHillB)" opacity=".85" d="M-200 340 L-200 262 Q60 214 330 268 T760 252 T1180 262 T1800 240 L1800 340Z"/>' +
      '<g fill="#efdcfb" opacity=".9">' + far + '</g>' +
      '<ellipse cx="1180" cy="330" rx="420" ry="90" fill="url(#kcGlow)"/>' +
      '<path fill="#c9eccb" d="M-200 340 L-200 300 Q100 262 400 306 T900 296 T1500 302 T1800 286 L1800 340Z"/>' +
      '<g fill="url(#kcCastle)">' + c + '</g><g fill="url(#kcCastle)">' + o + '</g>' +
      '<g fill="#b98ae0"><g class="win1">' + wins[0].join('') + '</g><g class="win2">' + wins[1].join('') + '</g><g class="win3">' + wins[2].join('') + '</g></g>' +
      '<path d="M1112 340 L1112 308 Q1126 290 1140 308 L1140 340Z" fill="#c79be8" opacity=".9"/>' +
      '<path fill="url(#kcHillF)" d="M-200 340 L-200 318 Q150 290 520 322 T1100 326 T1800 312 L1800 380 L-200 380Z"/>' +
      '<g fill="#6fbf8f">' + trees + '</g></g></svg>';
  };

  // ------------------------------------------------------------ svg sprites (crown, filigree corner, flourish)
  KC.mountSprites = function () {
    if (document.getElementById('kcSprites')) return;
    const d = document.createElement('div'); d.id = 'kcSprites'; d.setAttribute('aria-hidden', 'true');
    d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    d.innerHTML = '<svg width="0" height="0"><defs>' +
      '<linearGradient id="kcg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1b8"/><stop offset=".45" stop-color="#f6c453"/><stop offset=".55" stop-color="#b8812a"/><stop offset="1" stop-color="#ffe08a"/></linearGradient>' +
      '<linearGradient id="kcgv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6c8"/><stop offset=".5" stop-color="#f6c453"/><stop offset=".56" stop-color="#a8741e"/><stop offset="1" stop-color="#f0c860"/></linearGradient>' +
      '<radialGradient id="kcruby" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffb0c4"/><stop offset=".5" stop-color="#e0245e"/><stop offset="1" stop-color="#7a0a30"/></radialGradient>' +
      '<radialGradient id="kcsapph" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#b8e4ff"/><stop offset=".5" stop-color="#2f7be0"/><stop offset="1" stop-color="#10307a"/></radialGradient>' +
      '<symbol id="kc-corner" viewBox="0 0 64 64"><g fill="none" stroke="url(#kcg)" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M4 62 V26 C4 12 12 4 26 4 H62" stroke-width="3.4"/><path d="M12 62 V34 C12 22 22 12 34 12 H62" stroke-width="1.3" opacity=".8"/>' +
        '<path d="M23 23 C23 14 34 14 34 21 C34 28 25 28 25 22" stroke-width="2.2"/><path d="M34 21 C40 22 44 18 46 12" stroke-width="1.6"/><path d="M22 34 C22 40 18 44 12 46" stroke-width="1.6"/></g>' +
        '<path d="M10 46 C17 42 19 35 17 30 C12 34 9 39 10 46Z" fill="url(#kcg)"/><path d="M46 10 C42 17 35 19 30 17 C34 12 39 9 46 10Z" fill="url(#kcg)"/>' +
        '<circle cx="8" cy="8" r="5.2" fill="url(#kcruby)" stroke="url(#kcg)" stroke-width="1.8"/><circle cx="6.5" cy="6.3" r="1.2" fill="#fff" opacity=".8"/>' +
        '<circle cx="62" cy="4" r="2" fill="url(#kcg)"/><circle cx="4" cy="62" r="2" fill="url(#kcg)"/></symbol>' +
      '<symbol id="kc-flourish" viewBox="0 0 160 24"><g fill="none" stroke="url(#kcg)" stroke-linecap="round" stroke-width="2"><path d="M158 12 H70 C58 12 54 4 44 4 C34 4 32 14 40 15 C47 16 49 8 43 8"/><path d="M70 12 C76 12 80 19 90 19" stroke-width="1.4"/></g>' +
        '<path d="M20 12 L26 6 L32 12 L26 18Z" fill="url(#kcg)"/><circle cx="8" cy="12" r="2.6" fill="url(#kcg)"/></symbol>' +
      '<symbol id="kc-crown" viewBox="0 0 120 96"><path d="M12 80 L4 26 L36 52 L60 12 L84 52 L116 26 L108 80Z" fill="url(#kcgv)" stroke="#6b3f0c" stroke-width="3" stroke-linejoin="round"/>' +
        '<rect x="9" y="76" width="102" height="16" rx="6" fill="url(#kcgv)" stroke="#6b3f0c" stroke-width="3"/>' +
        '<circle cx="4" cy="24" r="6.5" fill="url(#kcgv)" stroke="#6b3f0c" stroke-width="2.5"/><circle cx="60" cy="10" r="7.5" fill="url(#kcgv)" stroke="#6b3f0c" stroke-width="2.5"/><circle cx="116" cy="24" r="6.5" fill="url(#kcgv)" stroke="#6b3f0c" stroke-width="2.5"/>' +
        '<circle cx="60" cy="62" r="8" fill="url(#kcruby)" stroke="#6b3f0c" stroke-width="2"/><circle cx="34" cy="84" r="4.5" fill="url(#kcsapph)" stroke="#6b3f0c" stroke-width="1.5"/><circle cx="60" cy="84" r="4.5" fill="url(#kcruby)" stroke="#6b3f0c" stroke-width="1.5"/><circle cx="86" cy="84" r="4.5" fill="url(#kcsapph)" stroke="#6b3f0c" stroke-width="1.5"/>' +
        '</symbol>' +
      '</defs></svg>';
    document.body.appendChild(d);
  };
  // add filigree corners to every .orn element under root
  KC.ornament = function (root) {
    (root || document).querySelectorAll('.orn').forEach(el => {
      if (el._orn) return; el._orn = true;
      ['tl', 'tr', 'bl', 'br'].forEach(k => el.insertAdjacentHTML('beforeend', '<svg class="corner ' + k + '" viewBox="0 0 64 64" aria-hidden="true"><use href="#kc-corner"/></svg>'));
    });
  };

  // ------------------------------------------------------------ connection
  KC.state = null;
  KC.offset = 0; // serverNow - clientNow
  KC.serverNow = () => Date.now() + KC.offset;
  let lastFx = null;

  KC.connect = function (opts) {
    const onState = opts.onState || function () {};
    const onStatus = opts.onStatus || function () {};
    const onFx = opts.onFx || null;
    function apply(s) {
      KC.offset = s.now - Date.now();
      KC.state = s;
      if (lastFx === null) lastFx = s.fx ? s.fx.id : 0; // do not replay old fx on load
      else if (s.fx && s.fx.id !== lastFx) {
        const prev = lastFx; lastFx = s.fx.id;
        if (onFx && s.fx.kind && s.fx.id > prev) onFx(s.fx.kind);
      }
      onState(s);
    }
    let es = null, poll = null;
    function startPoll() {
      if (poll) return;
      poll = setInterval(() => fetch('/api/state').then(r => r.json()).then(s => { onStatus(true); apply(s); }).catch(() => onStatus(false)), 1500);
    }
    function open() {
      if (!window.EventSource) return startPoll();
      es = new EventSource('/api/events');
      es.onopen = () => { onStatus(true); if (poll) { clearInterval(poll); poll = null; } };
      es.onmessage = e => { try { apply(JSON.parse(e.data)); onStatus(true); } catch (err) { console.error(err); } };
      es.onerror = () => { onStatus(false); startPoll(); /* EventSource auto-reconnects */ };
    }
    open();
  };

  KC.act = function (type, props) {
    return fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ type }, props || {})) })
      .then(r => r.json()).then(j => { if (!j.ok) console.warn('action failed', type, j.error); return j; })
      .catch(e => { console.warn('action error', e); return { ok: false, error: String(e) }; });
  };

  // ------------------------------------------------------------ theme
  // window.KC_THEME comes from /theme.js, which the server builds from theme/theme.json.
  const TH = (KC.theme = window.KC_THEME || { games: {} });
  KC.game = k => (TH.games && TH.games[k]) || { name: k, icon: '', tagline: '', rules: [] };
  KC.gameName = k => KC.game(k).name;
  // rules screen text for every game: { icon, title, bullets }
  KC.RULES = {};
  Object.keys(TH.games || {}).forEach(k => { const g = TH.games[k]; KC.RULES[k] = { icon: g.icon, title: g.name, bullets: g.rules }; });
  // fill every <x data-theme="path.in.theme"> with that text (and its data-t, used by the gold foil effect);
  // the tab title is the theme title plus the page name from <html data-page="...">
  KC.applyTheme = function (root) {
    const get = p => p.split('.').reduce((o, k) => (o == null ? o : o[k]), TH);
    (root || document).querySelectorAll('[data-theme]').forEach(el => {
      const v = get(el.dataset.theme); if (typeof v !== 'string') return;
      el.textContent = v; if ('t' in el.dataset) el.dataset.t = v;
    });
    if (!root && TH.title) { const pg = document.documentElement.dataset.page; document.title = TH.title + (pg ? ' - ' + pg : ''); }
  };

  // ------------------------------------------------------------ audio (WebAudio only)
  const A = (KC.audio = { ctx: null, master: null, ok: false });
  A.unlock = function () {
    try {
      if (!A.ctx) {
        const C = window.AudioContext || window.webkitAudioContext;
        A.ctx = new C();
        A.master = A.ctx.createGain(); A.master.gain.value = 0.9; A.master.connect(A.ctx.destination);
      }
      if (A.ctx.state === 'suspended') A.ctx.resume();
      A.ok = true;
    } catch (e) { console.warn('audio unavailable', e); }
  };
  function tone(freq, dur, o) {
    if (!A.ok) return;
    o = o || {};
    const c = A.ctx, t0 = c.currentTime + (o.at || 0);
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t0 + dur);
    const vol = o.vol == null ? 0.3 : o.vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + (o.attack || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(o.dest || A.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }
  function noise(dur, o) {
    if (!A.ok) return;
    o = o || {};
    const c = A.ctx, t0 = c.currentTime + (o.at || 0);
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = o.q || 2;
    f.frequency.setValueAtTime(o.from || 300, t0);
    f.frequency.exponentialRampToValueAtTime(o.to || 3000, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol || 0.3, t0 + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(A.master); src.start(t0);
  }
  // ---- magical timbres (all original, WebAudio only)
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const PENT = [0, 2, 4, 7, 9];
  function bell(freq, dur, o) {
    o = o || {}; const v = o.vol == null ? 0.2 : o.vol;
    tone(freq, dur, { vol: v, at: o.at, dest: o.dest, attack: 0.004 });
    tone(freq * 2.76, dur * 0.45, { vol: v * 0.32, at: o.at, dest: o.dest, attack: 0.003 });
    tone(freq * 5.4, dur * 0.2, { vol: v * 0.1, at: o.at, dest: o.dest, attack: 0.002 });
  }
  function pluck(freq, dur, o) {
    o = o || {}; const v = o.vol == null ? 0.18 : o.vol;
    tone(freq, dur, { type: 'triangle', vol: v, at: o.at, dest: o.dest, attack: 0.004 });
    tone(freq * 2, dur * 0.5, { type: 'sine', vol: v * 0.3, at: o.at, dest: o.dest, attack: 0.003 });
  }
  A.sparkle = (scale) => {
    const k = scale == null ? 1 : scale, n = 9, base = 84 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) bell(hz(base + PENT[i % 5] + 12 * Math.floor(i / 5)), 0.35, { vol: 0.07 * k, at: i * 0.045 });
    tone(1800, 0.5, { vol: 0.03 * k, slide: 5600, at: 0 });
  };
  A.harp = (scale) => {
    const k = scale == null ? 1 : scale;
    [60, 64, 67, 71, 74, 79].forEach((m, i) => pluck(hz(m), 1.1, { vol: 0.13 * k, at: i * 0.07 }));
  };
  A.flourish = () => {
    [72, 74, 76, 79, 81, 84, 88].forEach((m, i) => pluck(hz(m), 0.9, { vol: 0.15, at: i * 0.07 }));
    [84, 88, 91, 96].forEach((m, i) => bell(hz(m), 2.2, { vol: 0.12, at: 0.6 + i * 0.03 }));
    [60, 67].forEach(m => tone(hz(m), 2.4, { type: 'triangle', vol: 0.12, at: 0.6, attack: 0.05 }));
    setTimeout(() => A.sparkle(1.2), 620);
  };
  A.ding = () => { bell(1046.5, 1.0, { vol: 0.22 }); bell(1568, 0.8, { vol: 0.12, at: 0.04 }); A.sparkle(0.8); };
  A.buzzer = () => { tone(120, 0.7, { type: 'sawtooth', vol: 0.3 }); tone(127, 0.7, { type: 'square', vol: 0.16 }); };
  A.strike = () => { tone(150, 0.25, { type: 'sine', vol: 0.5, slide: 40 }); noise(0.55, { from: 900, to: 90, vol: 0.32, q: 0.7 }); A.buzzer(); };
  A.tick = () => tone(1400, 0.05, { type: 'square', vol: 0.12 });
  A.thud = () => { tone(130, 0.35, { vol: 0.5, slide: 45 }); noise(0.12, { from: 400, to: 120, vol: 0.2 }); };
  A.whoosh = () => { noise(0.5, { from: 300, to: 3200, vol: 0.12, q: 1.2 }); A.harp(0.7); };
  A.gong = () => {
    [[110, 3.2, 0.4], [165, 2.8, 0.2], [233, 2.4, 0.14], [277, 2, 0.1], [412, 1.4, 0.07]].forEach(p => tone(p[0], p[1], { vol: p[2], attack: 0.02 }));
    noise(0.3, { from: 200, to: 900, vol: 0.12 });
    bell(1318, 1.6, { vol: 0.08, at: 0.1 });
  };
  A.fanfare = () => {
    const seq = [[523, 0], [659, 0.16], [784, 0.32], [1046, 0.5], [784, 0.78], [1046, 0.94], [1318, 1.2]];
    seq.forEach(s => { tone(s[0], 0.5, { type: 'triangle', vol: 0.22, at: s[1] }); tone(s[0] / 2, 0.5, { type: 'sine', vol: 0.13, at: s[1] }); bell(s[0] * 2, 0.8, { vol: 0.05, at: s[1] }); });
    tone(1046, 1.6, { type: 'triangle', vol: 0.18, at: 1.2 }); tone(1318, 1.6, { type: 'triangle', vol: 0.16, at: 1.2 }); tone(1568, 1.6, { type: 'triangle', vol: 0.16, at: 1.2 });
    setTimeout(() => A.flourish(), 1300);
  };
  A.fireworks = () => {
    [0, 0.25, 0.5, 0.8].forEach(t => { noise(0.25, { from: 800, to: 120, vol: 0.2, at: t }); tone(900 + Math.random() * 600, 0.4, { type: 'triangle', vol: 0.08, at: t + 0.1, slide: 300 }); });
    A.ding();
  };

  // Background music: theme/art/music.(mp3|m4a|ogg|wav) if the owner supplied one, otherwise an
  // original music-box loop (with a soft pad and a celesta bell layer) synthesized here.
  const M = { on: false, want: false, timer: null, el: null, gain: null, next: 0, step: 0 };
  const CHORDS = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
  const ARP = [0, 1, 2, 1, 2, 1], SPARKLE = [2, 1, 2, 0, 1, 2, 0, 1];
  function schedule() {
    const c = A.ctx, beat = 0.34;
    while (M.next < c.currentTime + 0.5) {
      const bar = Math.floor(M.step / 6) % CHORDS.length, i = M.step % 6, ch = CHORDS[bar], at = Math.max(0, M.next - c.currentTime);
      tone(hz(ch[ARP[i]] + 12), 0.9, { vol: 0.14, at, dest: M.gain });
      tone(hz(ch[ARP[i]] + 24), 0.5, { vol: 0.04, at, dest: M.gain, type: 'triangle' });
      if (i === 0) {
        tone(hz(ch[0] - 12), 1.9, { vol: 0.2, at, dest: M.gain, attack: 0.03 });
        ch.forEach(n => { tone(hz(n), 2.1, { vol: 0.035, at, dest: M.gain, attack: 0.5 }); tone(hz(n) * 1.004, 2.1, { vol: 0.03, at, dest: M.gain, attack: 0.6 }); });
      }
      if (i === 3 && bar % 2 === 1) bell(hz(ch[SPARKLE[bar]] + 24), 1.4, { vol: 0.07, at, dest: M.gain });
      if (i === 0 && bar % 4 === 3) bell(hz(ch[2] + 36), 1.2, { vol: 0.035, at: at + 0.17, dest: M.gain });
      M.next += beat; M.step++;
    }
  }
  A.setMusic = function (on) {
    M.want = !!on;
    if (!A.ok || M.want === M.on) return;
    M.on = M.want;
    if (M.on) {
      if (KC.art && KC.art.music) {
        if (!M.el) { M.el = new Audio(KC.art.music); M.el.loop = true; M.el.volume = 0.35; }
        M.el.play().catch(() => {});
      } else {
        if (!M.gain) { M.gain = A.ctx.createGain(); M.gain.connect(A.master); }
        M.gain.gain.cancelScheduledValues(A.ctx.currentTime);
        M.gain.gain.setValueAtTime(0.0001, A.ctx.currentTime);
        M.gain.gain.exponentialRampToValueAtTime(0.5, A.ctx.currentTime + 1.5);
        M.next = A.ctx.currentTime + 0.1;
        M.timer = setInterval(schedule, 120); schedule();
      }
    } else {
      if (M.el) M.el.pause();
      if (M.timer) { clearInterval(M.timer); M.timer = null; }
      if (M.gain) M.gain.gain.setTargetAtTime(0.0001, A.ctx.currentTime, 0.2);
    }
  };
  A.steal = () => { [392, 494, 587, 784].forEach((f, i) => tone(f, 0.28, { type: 'sawtooth', vol: 0.16, at: i * 0.09 })); tone(784, 0.9, { type: 'triangle', vol: 0.22, at: 0.36 }); };
  A.double = () => { [523, 659, 784, 1046, 1318].forEach((f, i) => { tone(f, 0.5, { type: 'triangle', vol: 0.2, at: i * 0.08 }); tone(f * 2, 0.4, { vol: 0.07, at: i * 0.08 }); }); };
  A.play = function (kind) { if (A[kind] && kind !== 'play' && kind !== 'unlock') A[kind](); };


  // ------------------------------------------------------------ config, art, QR
  KC.base = location.origin;
  KC.art = {};
  KC.loadConfig = function () {
    return fetch('/api/config').then(r => r.json()).then(c => { if (c.publicUrl) KC.base = c.publicUrl; KC.wifi = c.wifi || null; }).catch(() => {});
  };
  KC.url = path => KC.base + '/' + path;
  KC.paintArt = function (root) {
    (root || document).querySelectorAll('[data-art]').forEach(el => {
      const u = KC.art[el.dataset.art] || null;
      if (el._artUrl === u) return;
      el._artUrl = u;
      el.style.backgroundImage = u ? 'url("' + u + '")' : '';
      el.classList.toggle('has-art', !!u);
    });
  };
  KC.loadArt = function () {
    return fetch('/api/art').then(r => r.json()).then(a => { KC.art = a || {}; KC.paintArt(); }).catch(() => {});
  };
  // QR as an inline SVG on a white rounded tile (4-module quiet zone). Uses vendor/qrcode.js (qrcode-generator, MIT).
  KC.qrSvg = function (text) {
    if (typeof qrcode !== 'function') return '';
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), m = 4, size = n + m * 2;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (c + m) + ' ' + (r + m) + 'h1v1h-1z';
    return '<svg viewBox="0 0 ' + size + ' ' + size + '" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="QR code">' +
      '<rect width="' + size + '" height="' + size + '" rx="' + (size * 0.06).toFixed(2) + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  };
  KC.setQr = function (el, text) { if (el._qr !== text) { el._qr = text; el.innerHTML = KC.qrSvg(text); el.dataset.text = text; } };

  // ------------------------------------------------------------ helpers
  KC.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  KC.remaining = endsAt => Math.max(0, (endsAt - KC.serverNow()) / 1000);
  // all teams, best first
  KC.ranked = s => (s.roster || []).slice().sort((a, b) => b.score - a.score);
  // the roster team in the lead, or null when the top spot is tied
  KC.leader = function (s) { const r = KC.ranked(s); return r.length && (r.length < 2 || r[0].score > r[1].score) ? r[0] : null; };
  KC.slotOf = (s, id) => (s.active && s.active.A === id ? 'A' : s.active && s.active.B === id ? 'B' : null);
  KC.winner = function (s) { const l = KC.leader(s); return l ? KC.slotOf(s, l.id) : null; };

  KC.applyTheme();
})();

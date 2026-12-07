(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const PHASES = ['lobby', 'pick', 'rules', 'survey', 'forbidden', 'lightning', 'tune', 'frame', 'quiz', 'scoreboard', 'winner'];
  const SECTION = ph => (ph === 'roundend' ? 'scoreboard' : ph);
  const BAR_PHASES = ['survey', 'forbidden', 'lightning'];
  KC.mountSprites();
  KC.mountSky({ skyline: true, big: true, stars: 130 });
  KC.ornament();
  const setT = (el, t) => { el.textContent = t; el.dataset.t = t; };

  // ---------------- unlock
  $('unlockBtn').addEventListener('click', () => { KC.audio.unlock(); KC.audio.whoosh(); $('unlock').classList.add('gone'); KC.audio.setMusic(!KC.state || KC.state.music !== false); });
  $('unlock').addEventListener('click', e => { if (e.target.id === 'unlock') $('unlockBtn').click(); });

  // ---------------- fullscreen + idle cursor
  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  }
  $('fsBtn').addEventListener('click', e => { e.stopPropagation(); toggleFs(); });
  addEventListener('keydown', e => { if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey) toggleFs(); });
  addEventListener('dblclick', toggleFs);
  let idleT; function wake() { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 3000); }
  addEventListener('mousemove', wake); wake();

  // ---------------- text fitting (shrink to fit)
  function fit(el, maxRem, minRem, mode) {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    let sz = maxRem; el.style.fontSize = sz + 'rem';
    const over = () => (mode === 'w' ? el.scrollWidth > el.clientWidth + 1 : el.scrollHeight > el.clientHeight + 1);
    while (over() && sz > minRem) { sz -= 0.15; el.style.fontSize = sz.toFixed(2) + 'rem'; }
  }

  // ---------------- count-up
  function countTo(el, target) {
    if (el._to === target) return;
    const from = el._v === undefined ? target : el._v; el._to = target;
    cancelAnimationFrame(el._raf);
    if (from === target) { el._v = target; el.textContent = target; return; }
    const t0 = performance.now(), dur = 900;
    (function step(t) {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el._v = Math.round(from + (target - from) * e); el.textContent = el._v;
      if (k < 1) el._raf = requestAnimationFrame(step);
    })(t0);
  }

  // ---------------- fireworks / confetti / sparkles / stardust (one capped canvas, idle when nothing animates)
  const CAP = 170;
  const cv = $('fxcanvas'), cx = cv.getContext('2d');
  let W = 0, H = 0, parts = [], rockets = [], running = false, fwUntil = 0, confettiOn = false, lastBurst = 0, lastT = 0, nConf = 0;
  function resize() { W = cv.width = innerWidth; H = cv.height = innerHeight; }
  addEventListener('resize', resize); resize();
  const COLORS = ['#f6c453', '#ff5c8a', '#2ec4b6', '#fff6dd', '#b07cff', '#ff9a3c', '#7ad7ff'];
  const rnd = (a, b) => a + Math.random() * (b - a), pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const room = n => Math.max(0, Math.min(n, CAP - parts.length));
  function spark(x, y, vx, vy, o) { parts.push(Object.assign({ k: 'f', x, y, ox: x, oy: y, vx, vy, life: 1, decay: .02, c: '#fff', g: .08, drag: .985, w: 2.4 }, o)); }
  // different shell types
  function burst(x, y) {
    const type = pick(['peony', 'chrys', 'willow', 'rings', 'star']), c1 = pick(COLORS), c2 = pick(COLORS);
    if (type === 'peony') { const n = room(48); for (let i = 0; i < n; i++) { const a = i / n * 6.283, sp = 5.2 + rnd(-.3, .3); spark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { c: c1, decay: rnd(.011, .016) }); } }
    else if (type === 'chrys') { const n = room(56); for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), sp = rnd(1.5, 7.5); spark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { c: Math.random() < .3 ? '#fff' : c1, decay: rnd(.009, .018), tw: true }); } }
    else if (type === 'willow') { const n = room(40); for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), sp = rnd(2, 5); spark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { c: '#ffd36b', decay: rnd(.005, .008), g: .06, drag: .975, w: 1.8 }); } }
    else if (type === 'rings') { const n = room(52); for (let i = 0; i < n; i++) { const a = i / 26 * 6.283, sp = i < 26 ? 3 : 6; spark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { c: i < 26 ? c2 : c1, decay: .014 }); } }
    else { const n = room(50); for (let i = 0; i < n; i++) { const a = i / n * 6.283, sp = 5 * (1 + .45 * Math.cos(5 * a)); spark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { c: c1, decay: .013 }); } }
    for (let i = room(6); i > 0; i--) spark(x, y, rnd(-1, 1), rnd(-1, 1), { c: '#fff', w: 4, decay: .05, g: 0 });
  }
  function launch() { rockets.push({ x: W * rnd(.15, .85), y: H + 10, ty: H * rnd(.14, .5), vy: H * .016 }); }
  function confetti(n) {
    for (let i = room(n); i > 0 && nConf < 40; i--) { nConf++; parts.push({ k: 'c', x: rnd(0, W), y: -20, vx: rnd(-1, 1), vy: rnd(1.8, 4.2), r: rnd(0, 6), vr: rnd(-.15, .15), w: rnd(10, 20), life: 1, decay: .0017, c: pick(COLORS) }); }
  }
  // golden sparkle burst at a point (answer reveals, dings)
  function sparkleAt(x, y, n) {
    n = room(n || 22);
    for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), sp = rnd(1.5, 6.5); spark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { c: Math.random() < .4 ? '#fff' : '#ffd36b', decay: rnd(.02, .035), g: .05, w: rnd(2, 4), tw: true }); }
    kick();
  }
  // stardust swirl from the centre on phase changes
  function swirl() {
    const n = room(56);
    for (let i = 0; i < n; i++) parts.push({ k: 's', cx: W / 2, cy: H / 2, a: rnd(0, 6.283), r: rnd(0, 30), vr: rnd(5, 13), va: rnd(.06, .11) * (i % 2 ? 1 : -1), life: 1, decay: rnd(.018, .028), c: pick(['#fff6dd', '#f6c453', '#ffd9f0', '#9ee7ff']), w: rnd(1.5, 3.4), x: 0, y: 0 });
    kick();
  }
  function loop(t) {
    const dt = Math.min(3, lastT ? (t - lastT) / 16.667 : 1); lastT = t;
    cx.clearRect(0, 0, W, H);
    if (t < fwUntil && t - lastBurst > 620) { lastBurst = t; launch(); }
    if (confettiOn && Math.random() < .35) confetti(1);
    for (const r of rockets) { r.y -= r.vy * dt; r.vy *= .992; if (Math.random() < .6) spark(r.x + rnd(-1, 1), r.y, rnd(-.3, .3), rnd(.5, 1.5), { c: '#ffe9a0', decay: .08, w: 2, g: .02 }); if (r.y <= r.ty) { r.done = true; burst(r.x, r.y); } }
    rockets = rockets.filter(r => !r.done);
    cx.lineCap = 'round';
    for (const p of parts) {
      p.life -= p.decay * dt;
      if (p.k === 'f') {
        p.ox = p.x; p.oy = p.y; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.vx *= Math.pow(p.drag, dt);
        cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = Math.max(0, p.life) * (p.tw ? (.5 + Math.random() * .5) : 1); cx.strokeStyle = p.c; cx.lineWidth = p.w;
        cx.beginPath(); cx.moveTo(p.ox, p.oy); cx.lineTo(p.x + .01, p.y); cx.stroke();
      } else if (p.k === 's') {
        p.r += p.vr * dt; p.a += p.va * dt; p.x = p.cx + Math.cos(p.a) * p.r * 1.5; p.y = p.cy + Math.sin(p.a) * p.r * .9;
        cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = Math.max(0, p.life); cx.fillStyle = p.c; cx.beginPath(); cx.arc(p.x, p.y, p.w, 0, 7); cx.fill();
      } else {
        p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = Math.max(0, p.life); cx.fillStyle = p.c;
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.fillRect(-p.w / 2, -3, p.w, 6 * Math.abs(Math.cos(p.r * 1.7)) + 1); cx.restore();
      }
    }
    parts = parts.filter(p => { const keep = p.life > 0 && p.y < H + 40; if (!keep && p.k === 'c') nConf--; return keep; });
    if (parts.length || rockets.length || t < fwUntil || confettiOn) requestAnimationFrame(loop); else { running = false; lastT = 0; cx.clearRect(0, 0, W, H); }
  }
  function kick() { if (!running) { running = true; lastT = 0; requestAnimationFrame(loop); } }
  function fireworks(ms) { fwUntil = performance.now() + ms; lastBurst = 0; kick(); }
  function setWinnerFx(on) { if (on === confettiOn && (on ? fwUntil > performance.now() : true)) return; confettiOn = on; if (on) fireworks(1e9); else fwUntil = 0; kick(); }
  const centerOf = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  // ---------------- fx
  let strikeTimer, fxStamp = 0;
  function onFx(kind) {
    fxStamp = performance.now();
    KC.audio.play(kind === 'strike' ? 'strike' : kind);
    const s = KC.state;
    if (kind === 'strike') {
      const n = Math.max(1, s.survey ? Math.min(3, s.survey.strikes + 0) : 1);
      let puffs = '';
      for (let i = 0; i < 9; i++) puffs += '<i class="puff" style="--px:' + Math.round(rnd(-60, 60)) + 'vw;--py:' + Math.round(rnd(-30, 20)) + 'vh;--ps:' + rnd(1.6, 3.4).toFixed(2) + ';--pd:' + (i * .04).toFixed(2) + 's;margin-left:' + Math.round(rnd(-14, 14)) + 'rem;margin-top:' + Math.round(rnd(-17, -10)) + 'rem"></i>';
      $('strikeOverlay').innerHTML = puffs + '<span class="x">❌</span>'.repeat(n);
      $('strikeOverlay').classList.remove('show'); void $('strikeOverlay').offsetWidth; $('strikeOverlay').classList.add('show');
      clearTimeout(strikeTimer); strikeTimer = setTimeout(() => $('strikeOverlay').classList.remove('show'), 1500);
    } else if (kind === 'buzzer') {
      $('wrongFlash').classList.remove('show'); void $('wrongFlash').offsetWidth; $('wrongFlash').classList.add('show');
    } else if (kind === 'fireworks') fireworks(3500);
    else if (kind === 'ding' && s.phase !== 'survey') { const el = s.phase === 'forbidden' ? $('fbScore') : s.phase === 'lightning' ? $('ltTotal') : null; if (el) { const c = centerOf(el); sparkleAt(c[0], c[1], 26); } }
    else if (kind === 'fanfare') { sparkleAt(W / 2, H * .35, 30); }
    else if (kind === 'steal') splash('Steal!', s.survey && s.survey.control ? s.teams[s.survey.control].name + ' \u2013 one guess for the whole bank' : '');
    else if (kind === 'double') { const m = s.phase === 'survey' && s.survey ? s.survey.multiplier : s.forbidden.mult; splash(m >= 3 ? 'Triple Points!' : 'Double Points!', 'Everything this round is worth ' + (m >= 3 ? 'three times' : 'twice') + ' as much'); sparkleAt(W / 2, H * .45, 40); }
  }

  let splashTimer;
  function splash(title, sub) {
    setT($('splashT'), title); $('splashS').textContent = sub || '';
    const el = $('splash'); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(splashTimer); splashTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  // ---------------- state -> view
  let curPhase = null, lastFxPhaseSound = null;
  function setTeams(s) {
    ['A', 'B'].forEach(k => {
      const t = s.teams[k];
      const sb = $('sb' + k); sb.querySelector('.emo').textContent = t.emoji; const nm = sb.querySelector('.sb-name'); if (nm._t !== t.name) { nm._t = t.name; nm.textContent = t.name; nm.style.fontSize = ''; if (curPhase) fit(nm, 2.2, 1.1, 'h'); else nm._pend = true; }
      countTo(sb.querySelector('.sb-score'), t.score);
      sb.querySelector('.av').dataset.art = t.art;
      const lb = $('lb' + k); lb.querySelector('.emo').textContent = t.emoji; lb.querySelector('.lt-name').textContent = t.name; lb.querySelector('.av').dataset.art = t.art;
    });
    // scorebar: teams not on stage sit as small chips either side of the middle
    const bench = (s.roster || []).filter(r => !KC.slotOf(s, r.id)), half = Math.floor(bench.length / 2), sides = [bench.slice(0, half), bench.slice(half)];
    ['sbL', 'sbR'].forEach((id, i) => {
      const box = $(id), list = sides[i], sg = list.map(r => r.id).join(',');
      if (box._sig !== sg) { box._sig = sg; box.innerHTML = list.map(() => '<div class="sb-chip"><div class="r"><span class="emo"></span><b class="sc">0</b></div><div class="nm"></div></div>').join(''); }
      list.forEach((r, j) => { const c = box.children[j]; c.querySelector('.emo').textContent = r.emoji; c.querySelector('.nm').textContent = r.name; countTo(c.querySelector('.sc'), r.score); });
      box.style.display = list.length ? '' : 'none';
    });
    const sbar = $('scorebar'), bsig = sides[0].length + '/' + sides[1].length;
    if (sbar._b !== bsig) {
      sbar._b = bsig; sbar.classList.toggle('multi', bench.length > 0); sbar.classList.toggle('tight', bench.length > 2);
      sbar.style.gridTemplateColumns = bench.length ? 'minmax(0,1fr) ' + (sides[0].length ? 'auto ' : '') + '15rem ' + (sides[1].length ? 'auto ' : '') + 'minmax(0,1fr)' : '';
      ['A', 'B'].forEach(k => { const n = $('sb' + k).querySelector('.sb-name'); n.style.fontSize = ''; if (curPhase) fit(n, 2.2, 1.1, 'h'); else n._pend = true; });
    }
    // scoreboard: every team, best first
    const rk = KC.ranked(s), lead = KC.leader(s), bc = $('boardCards');
    const sig = rk.map(r => r.id + KC.slotOf(s, r.id)).join(',');
    if (bc._sig !== sig) {
      bc._sig = sig; bc.className = 'board-cards n' + Math.min(8, rk.length);
      bc.innerHTML = rk.map(r => { const sl = KC.slotOf(s, r.id); return '<div class="bcard orn ' + (sl ? 'team' + sl : 'teamN') + '" data-id="' + r.id + '"><div class="b-crown"><svg class="crown-svg" viewBox="0 0 120 96" aria-hidden="true"><use href="#kc-crown"/></svg></div><span class="av b-emoji" data-art="team-' + r.id.slice(1) + '"><span class="emo"></span></span><div class="b-name display"></div><div class="b-score">0</div><div class="b-played"></div></div>'; }).join('');
    }
    rk.forEach((r, i) => {
      const c = bc.children[i]; c.classList.toggle('lead', !!lead && lead.id === r.id);
      c.querySelector('.emo').textContent = r.emoji; const nm = c.querySelector('.b-name'); if (nm.textContent !== r.name) nm.textContent = r.name;
      countTo(c.querySelector('.b-score'), r.score);
      c.querySelector('.b-played').textContent = r.played + (r.played === 1 ? ' round played' : ' rounds played');
    });
    const d = rk.length > 1 ? rk[0].score - rk[1].score : 0;
    $('boardDiff').textContent = lead ? lead.name + ' leads by ' + d + ' point' + (d === 1 ? '' : 's') : 'All tied up at the top!';
    const hu = KC.url('host.html'), cu = KC.url('card.html');
    $('joinHost').textContent = hu; $('joinCard').textContent = cu;
    KC.setQr($('qrHost'), hu);
  }

  function transition() { const w = $('wipe'); w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); swirl(); }
  function setPhase(s) {
    const ph = s.phase;
    if (ph !== curPhase) {
      PHASES.forEach(p => $('ph-' + p).classList.toggle('on', p === SECTION(ph)));
      document.body.classList.toggle('roundend', ph === 'roundend');
      document.body.classList.toggle('nobar', !BAR_PHASES.includes(ph));
      document.body.classList.toggle('bar', BAR_PHASES.includes(ph));
      $('scorebar').classList.remove('hidden');
      const first = curPhase === null; curPhase = ph;
      if (!first) { transition(); if (performance.now() - fxStamp > 400) KC.audio.harp(.8); }
      ['A', 'B'].forEach(k => { const n = $('sb' + k).querySelector('.sb-name'); if (n._pend || n._t) { n.style.fontSize = ''; fit(n, 2.2, 1.1, 'h'); n._pend = false; } });
    }
    setWinnerFx(ph === 'winner');
    if (ph === 'winner') {
      const l = KC.leader(s), w = l ? KC.slotOf(s, l.id) : null;
      const box = $('win'); box.classList.remove('teamA', 'teamB'); if (w) box.classList.add('team' + w);
      $('winAv').dataset.art = l ? 'team-' + l.id.slice(1) : 'none';
      $('winEmoji').textContent = l ? l.emoji : '\u{1F91D}';
      setT($('winName'), l ? l.name : 'It’s a tie!');
      $('winScore').textContent = KC.ranked(s).map(r => r.name + ' ' + r.score).join('  \u00b7  ');
    }
  }

  function renderRules(s) {
    const r = KC.RULES[s.rulesKind]; if (!r) return;
    $('rulesArt').dataset.art = s.rulesKind;
    $('rulesIcon').textContent = r.icon; setT($('rulesTitle'), r.title);
    const key = s.rulesKind;
    if ($('rulesList')._k !== key) { $('rulesList').innerHTML = r.bullets.map(b => '<li><span>' + KC.esc(b) + '</span></li>').join(''); $('rulesList')._k = key; }
  }

  function renderHome(s) {
    document.querySelectorAll('.gcard').forEach(c => c.classList.toggle('chosen', s.game === c.dataset.game && s.phase === 'pick'));
  }
  function renderPick(s) {
    const p = s.pick || { game: s.game || 'survey', round: null };
    $('pickArt').dataset.art = p.game;
    $('pickIcon').textContent = KC.game(p.game).icon;
    setT($('pickGame'), KC.gameName(p.game));
    setT($('pickRound'), p.round ? 'Round ' + p.round : 'All rounds played!');
    $('pickSub').textContent = p.game === 'forbidden' ? 'Each team gets a turn - get ready!' : (p.round ? 'The host is choosing\u2026' : 'Time for something else');
  }
  function renderRoundEnd(s) {
    const re = s.roundEnd ? s.roundEnd.game : null;
    setT($('boardTitle'), s.phase === 'roundend' ? 'Standings' : 'The Scoreboard');
    $('roundBannerT').textContent = '\u2726 ' + (re ? KC.gameName(re) + ' complete' : 'Round complete') + ' \u2726';
  }

  // survey
  let svKey = null, svKeyShown = null;
  function renderSurvey(s) {
    const v = s.survey, board = $('svBoard');
    if (!v) { ['A', 'B'].forEach(k => $('sb' + k).classList.remove('ctl', 'stealing')); svKey = null; board.innerHTML = ''; $('svQText').textContent = 'The ' + KC.gameName('survey') + ' is about to begin…'; $('sbMidVal').textContent = ''; return; }
    const q = $('svQ'), len = v.question.length;
    q.classList.toggle('long', len > 55 && len <= 90); q.classList.toggle('xlong', len > 90);
    q.classList.toggle('hid', !v.showQuestion);
    $('svQText').textContent = v.showQuestion ? v.question : '❓ ❓ ❓';
    const key = v.roundId + ':' + v.startedAt;
    if (key !== svKey) {
      svKey = key; svKeyShown = null; setTimeout(() => { svKeyShown = key; }, 900);
      const n = v.answers.length, cols = n <= 4 ? 1 : 2, rows = Math.ceil(n / cols);
      board.className = 'sv-board c' + cols; board.style.gridTemplateRows = 'repeat(' + rows + ', minmax(0, 1fr))';
      $('ph-survey').querySelector('.sv-wrap').classList.toggle('dense', n > 6);
      board.innerHTML = v.answers.map((a, i) => '<div class="tile" style="--i:' + i + '"><div class="tile-in"><div class="face front"><div class="num">' + (i + 1) + '</div></div><div class="face back"><span class="atext"></span><span class="apts"></span></div></div></div>').join('');
    }
    [].forEach.call(board.children, (t, i) => {
      const a = v.answers[i], on = t.classList.contains('flipped');
      if (a.revealed && !on) {
        t.querySelector('.atext').textContent = a.text; t.querySelector('.apts').textContent = a.points;
        void t.offsetWidth; t.classList.add('flipped');
        if (svKeyShown === svKey) { const c = centerOf(t); setTimeout(() => sparkleAt(c[0], c[1], 28), 350); }
        fit(t.querySelector('.atext'), board.parentNode.classList.contains('dense') ? 2.8 : 3, 2.3, 'h');
      } else if (!a.revealed && on) {
        t.classList.remove('flipped');
        setTimeout(() => { if (!t.classList.contains('flipped')) { t.querySelector('.atext').textContent = ''; t.querySelector('.apts').textContent = ''; } }, 900);
      }
    });
    [].forEach.call($('svStrikes').children, (sl, i) => {
      const on = i < v.strikes;
      if (on !== sl.classList.contains('on')) sl.classList.toggle('on', on);
    });
    $('svAward').textContent = v.awarded ? '\u{1F3C6} Bank to ' + (v.awardedName || s.teams[v.awarded].name) : v.steal && v.control ? '\u2694\uFE0F ' + s.teams[v.control].name + ' can steal!' : '';
    ['A', 'B'].forEach(k => { $('sb' + k).classList.toggle('ctl', !v.awarded && v.control === k && s.phase === 'survey'); $('sb' + k).classList.toggle('stealing', !v.awarded && v.control === k && !!v.steal && s.phase === 'survey'); });
    const val = $('sbMidVal'); if (!val.firstChild || !val._bank) { val.innerHTML = '<span id="bankNum">0</span><small id="bankMul"></small>'; val._bank = true; }
    countTo($('bankNum'), v.bank); $('bankMul').textContent = v.multiplier > 1 ? '×' + v.multiplier : '';
  }

  // forbidden
  let fbKey = null, fbCount = 0;
  function chip(r) { const ic = r.result === 'got' ? '✓' : r.result === 'buzz' ? '✗' : '↷'; return '<div class="wchip ' + r.result + '"><b>' + ic + '</b> ' + KC.esc(r.word) + '</div>'; }
  function renderForbidden(s) {
    const f = s.forbidden, t = s.teams[f.team];
    const fb = $('fb'); fb.classList.remove('teamA', 'teamB'); fb.classList.add('team' + f.team);
    const up = $('fbUp'); up.querySelector('.emo').textContent = t.emoji; up.querySelector('.av').dataset.art = t.art; up.querySelector('.fb-up-name').textContent = t.name;
    fb.classList.toggle('done', f.status === 'done');
    fb.classList.toggle('idle', f.status === 'idle');
    const qb = $('fbQrBox'); qb.classList.toggle('big', f.status === 'idle'); qb.classList.toggle('small', f.status !== 'idle');
    KC.setQr($('qrCard'), KC.url('card.html'));
    $('qrCardCap').textContent = f.status === 'idle' ? 'Clue-giver: scan to see your card \u{1F4F1}' : 'Clue-giver card \u{1F4F1}';
    $('qrCardUrl').textContent = KC.url('card.html');
    const k = String(f.startedAt);
    if (k !== fbKey || f.resolved.length < fbCount) { fbKey = k; fbCount = 0; $('fbWords').innerHTML = ''; }
    for (; fbCount < f.resolved.length; fbCount++) $('fbWords').insertAdjacentHTML('beforeend', chip(f.resolved[fbCount]));
    fitWords(f);
    const sc = $('fbScore'); countTo(sc, f.score); sc.classList.toggle('neg', f.score < 0);
    const mx = f.mult > 1 ? (f.mult === 2 ? 'Double' : 'Triple') + ' points \u00b7 ' : '';
    $('fbScoreLabel').textContent = 'Turn score' + (f.mult > 1 ? ' \u00d7' + f.mult : '');
    const rn = (s.fbRound ? 'Round ' + s.fbRound.n + ' \u00b7 ' : '') + mx;
    $('fbStatus').textContent = f.status === 'idle' ? rn + 'Get ready – ' + f.duration + ' seconds!' : f.status === 'running' ? 'Describe it – but don’t say it!' : '';
    if (f.status === 'idle') { $('fbNum').textContent = Math.round(f.duration); setRing($('fbRing'), 1); setSpark(1); $('fbRingWrap').classList.remove('urgent'); }
    if (f.status === 'done') {
      $('sumTeam').textContent = t.emoji + ' ' + t.name;
      countTo($('sumTotal'), f.total);
      const c = r => f.resolved.filter(x => x.result === r).length;
      $('sumSub').textContent = c('got') + ' got it · ' + c('buzz') + ' buzzed · ' + c('skip') + ' skipped' + (f.score < 0 ? ' · turn score ' + f.score + ' counts as 0' : '');
      $('sumWords').innerHTML = f.resolved.map(chip).join('');
    }
  }
  function fitWords(f) {
    const box = $('fbWords'), chips = [].slice.call(box.children);
    box.classList.toggle('dense', chips.length > 7);
    chips.forEach(c => c.classList.remove('hide'));
    let hidden = 0;
    while (box.scrollHeight > box.clientHeight + 1 && hidden < chips.length - 1) { chips[hidden].classList.add('hide'); hidden++; }
    $('fbWordsHead').textContent = f.status === 'idle' ? 'Words will appear here' : 'Words (' + f.resolved.length + ')' + (hidden ? ' \u00b7 latest ' + (chips.length - hidden) : '');
  }
  const C = 276.46;
  function setSpark(frac) { $('fbSpark').style.transform = 'rotate(' + (Math.max(0, Math.min(1, frac)) * 360).toFixed(2) + 'deg)'; $('fbRingWrap').classList.toggle('off', frac <= 0.001); }
  function setRing(el, frac) { el.style.strokeDashoffset = (C * (1 - Math.max(0, Math.min(1, frac)))).toFixed(2); }

  // lightning
  let ltKey = null;
  function ptsOf(L, p, q) { const k = L.players[p].picks[q]; return k !== null && k >= 0 && L.questions[q].answers[k] ? L.questions[q].answers[k].points : 0; }
  function renderLightning(s) {
    const L = s.lightning, grid = $('ltGrid');
    if (!L) { ltKey = null; grid.innerHTML = ''; return; }
    const n = L.questions.length, key = L.questions.map(q => q.id).join(',') + L.team;
    const t = s.teams[L.team];
    $('lt').className = 'lt team' + L.team; $('ltTeam').textContent = t.emoji + ' ' + t.name;
    if (key !== ltKey) {
      ltKey = key; grid.style.setProperty('--rows', n);
      let h = '<div class="lt-head p1" id="lth0"><span>Player 1</span><span class="tm" id="ltt0">' + L.durations[0] + '</span><i class="tbar" id="ltb0"></i></div><div class="lt-head p2" id="lth1"><span>Player 2</span><span class="tm" id="ltt1">' + L.durations[1] + '</span><i class="tbar" id="ltb1"></i></div>';
      for (let q = 0; q < n; q++) {
        const r = q + 2;
        h += '<div class="lt-n" style="grid-row:' + r + ';grid-column:1">' + (q + 1) + '</div>';
        h += '<div class="lt-cell ans" style="grid-row:' + r + ';grid-column:2" id="la0_' + q + '"></div><div class="lt-cell pts" style="grid-row:' + r + ';grid-column:3" id="lp0_' + q + '"></div>';
        h += '<div class="lt-cell ans" style="grid-row:' + r + ';grid-column:5" id="la1_' + q + '"></div><div class="lt-cell pts" style="grid-row:' + r + ';grid-column:6" id="lp1_' + q + '"></div>';
      }
      grid.innerHTML = h;
    }
    let total = 0;
    for (let p = 0; p < 2; p++) {
      const pl = L.players[p];
      $('lth' + p).classList.toggle('active', pl.status === 'running');
      if (pl.status !== 'running') { $('ltt' + p).textContent = pl.status === 'done' ? '0' : String(Math.round(L.durations[p])); $('ltb' + p).style.transform = pl.status === 'done' ? 'scaleX(0)' : 'scaleX(1)'; $('lth' + p).classList.remove('urgent'); }
      for (let q = 0; q < n; q++) {
        const r = pl.rev[q], a = $('la' + p + '_' + q), pe = $('lp' + p + '_' + q), pick = pl.picks[q];
        const pts = ptsOf(L, p, q);
        if (r.a) {
          let txt = '—', cls = 'ans shown';
          if (pick === -2) { txt = '\u{1F6AB} Duplicate!'; cls = 'ans dup'; }
          else if (pick !== null && pick >= 0) txt = L.questions[q].answers[pick].text;
          else { txt = pick === -1 ? 'No match' : 'No answer'; cls = 'ans zero'; }
          if (a.textContent !== txt) { a.textContent = txt; a.style.fontSize = ''; requestAnimationFrame(() => fit(a, 2.8, 1.4, 'w')); }
          if (a.className !== 'lt-cell ' + cls) a.className = 'lt-cell ' + cls;
        } else { a.textContent = ''; a.className = 'lt-cell ans'; a.style.fontSize = ''; }
        if (r.p) {
          total += pts;
          const txt = String(pts), cl = 'lt-cell pts shown' + (pts === 0 ? ' zero' : '');
          if (pe.textContent !== txt) pe.textContent = txt; if (pe.className !== cl) pe.className = cl;
        } else { pe.textContent = ''; pe.className = 'lt-cell pts'; }
      }
    }
    if (L.applied) total = L.total;
    countTo($('ltTotal'), total);
    $('ltBar').style.width = Math.min(100, total / L.threshold * 100) + '%';
    const b = $('ltBonus');
    if (L.applied && L.bonus) { b.textContent = '\u{1F389} +' + L.bonus + ' BONUS!'; b.className = 'lt-bonus got'; }
    else if (L.applied) { b.textContent = 'Banked: ' + L.total; b.className = 'lt-bonus'; }
    else { b.textContent = total >= L.threshold ? '✨ Bonus unlocked!' : L.threshold + ' = +' + L.bonusAmount + ' bonus'; b.className = 'lt-bonus'; }
  }

  // name that tune (the song title is only put on screen once the host reveals it)
  function renderTune(s) {
    const t = s.tune || {}, st = t.status || 'idle';
    $('tuneN').textContent = t.n ? 'Song ' + t.n : '';
    const stage = $('tuneStage'); stage.className = 'tune-stage ' + st;
    $('tuneMsg').textContent = st === 'playing' ? 'Shout it out if you know it!' : st === 'stopped' ? 'Time\u2019s up \u2013 any guesses?' : st === 'revealed' ? '' : 'Get ready to listen\u2026';
    if (st === 'revealed') { $('tuneSong').textContent = t.title; $('tuneFrom').textContent = [t.album, t.artist].filter(Boolean).join('  \u00b7  ') + (t.winner ? '   \u2014   ' + t.winner.emoji + ' ' + t.winner.name + ' +' + t.winner.pts : ''); fit($('tuneSong'), 6.5, 3, 'w'); }
    else { $('tuneSong').textContent = ''; $('tuneFrom').textContent = ''; }
    const box = $('tuneTeams'), rk = s.roster || [], sig = rk.map(r => r.id).join(',');
    if (box._sig !== sig) { box._sig = sig; box.innerHTML = rk.map(r => '<div class="tune-team"><span class="emo"></span><span class="nm"></span><b class="sc">0</b></div>').join(''); }
    rk.forEach((r, i) => { const c = box.children[i]; c.querySelector('.emo').textContent = r.emoji; c.querySelector('.nm').textContent = r.name; countTo(c.querySelector('.sc'), r.score); });
  }

  // name that frame: the picture starts blurred and zoomed in, and clears over the round
  function teamChips(box, s) {
    const rk = s.roster || [], sig = rk.map(r => r.id).join(',');
    if (box._sig !== sig) { box._sig = sig; box.innerHTML = rk.map(r => '<div class="tune-team"><span class="emo"></span><span class="nm"></span><b class="sc">0</b></div>').join(''); }
    rk.forEach((r, i) => { const c = box.children[i]; c.querySelector('.emo').textContent = r.emoji; c.querySelector('.nm').textContent = r.name; countTo(c.querySelector('.sc'), r.score); });
  }
  const FRAME_PTS = [30, 20, 10];
  const frameWorth = f => FRAME_PTS[Math.min(FRAME_PTS.length - 1, Math.max(0, (f.shown || 1) - 1))];
  function renderFrame(s) {
    const f = s.frame || {}, urls = f.urls || [], shown = Math.min(f.shown || 0, urls.length), img = $('frmImg');
    $('frmN').textContent = f.status === 'alldone' ? '' : f.n ? 'Round ' + f.n : '';
    const cur = shown ? urls[shown - 1] : '';
    if (img._k !== cur) { img._k = cur; img.style.backgroundImage = cur ? 'url("' + cur + '")' : ''; img.classList.remove('in'); void img.offsetWidth; if (cur) img.classList.add('in'); }
    $('frmEmpty').textContent = cur ? '' : f.status === 'alldone' ? '\uD83C\uDF89 All done!' : (f.total ? 'Get ready…' : 'No pictures added yet');
    const a = $('frmAns'); a.textContent = f.status === 'revealed' ? f.answer + (f.winner ? '  \u2014  ' + f.winner.emoji + ' ' + f.winner.name + ' +' + f.winner.pts : '') : ''; a.classList.toggle('show', f.status === 'revealed');
    // earlier clues stay visible as thumbnails
    const th = $('frmThumbs'), tk = urls.slice(0, Math.max(0, shown - 1)).join('|');
    if (th._k !== tk) { th._k = tk; th.innerHTML = urls.slice(0, Math.max(0, shown - 1)).map((u, i) => '<div class="frm-thumb"><i style="background-image:url(&quot;' + u + '&quot;)"></i><b>Clue ' + (i + 1) + '</b></div>').join(''); }
    const live = f.status === 'showing';
    $('frmClue').textContent = shown ? 'Clue ' + shown + ' of ' + urls.length : '';
    $('frmWorth').textContent = shown ? (f.status === 'revealed' ? (f.winner ? '+' + f.winner.pts : '✨') : frameWorth(f)) : '';
    $('ph-frame').querySelector('.frm-worth').classList.toggle('done', !live);
    $('frmNext').textContent = live ? (shown < urls.length ? (f.nextAt ? 'Next clue coming…' : 'Waiting for the next clue') : 'Last clue!') : '';
    teamChips($('frmTeams'), s);
  }

  // quick games: emoji movies, who said it, closest guess
  function renderQuiz(s) {
    const q = s.quiz || {}, clues = q.clues || [], shown = Math.min(q.shown || 0, clues.length), live = q.status === 'showing', rev = q.status === 'revealed', guess = q.kind === 'guess';
    const ti = $('qzTitle'), tt = q.kind ? KC.gameName(q.kind) : ''; if (ti.textContent !== tt) { ti.textContent = tt; ti.dataset.t = tt; }
    $('qzN').textContent = q.status === 'alldone' || !q.n ? '' : (guess ? 'Question ' : 'Round ') + q.n;
    const box = $('qzClues'), key = q.kind + '|' + q.n + '|' + shown + '|' + q.status;
    if (box._k !== key) {
      box._k = key; box.className = 'qz-clues k-' + q.kind;
      box.innerHTML = shown ? clues.slice(0, shown).map((c, i) => '<div class="qz-clue' + (i ? ' hint' : '') + (i === shown - 1 && live ? ' new' : '') + '">' + KC.esc(c) + '</div>').join('')
        : '<div class="qz-empty">' + (q.status === 'alldone' ? '\uD83C\uDF89 All done!' : q.total ? 'Get ready\u2026' : 'No questions loaded') + '</div>';
    }
    const w = q.winners || [], a = $('qzAns');
    a.textContent = rev ? q.answer + (w.length ? '  \u2014  ' + w.map(x => x.emoji + ' ' + x.name + ' +' + x.pts).join(', ') : '') : ''; a.classList.toggle('show', rev);
    $('qzClue').textContent = !shown ? '' : guess ? 'Closest wins' : 'Clue ' + shown + ' of ' + clues.length;
    $('qzWorth').textContent = !shown ? '' : rev ? (w.length ? '+' + w[0].pts : '\u2728') : guess ? 20 : frameWorth(q);
    $('qzWorthBox').classList.toggle('done', !live);
    $('qzNext').textContent = !live ? '' : guess ? 'Write down your guess!' : shown < clues.length ? (q.nextAt ? 'Next clue coming\u2026' : 'Waiting for the next clue') : 'Last clue!';
    teamChips($('qzTeams'), s);
  }

  // ---------------- timers (rAF)
  const lastTick = {};
  function tickSound(key, rem) {
    const sec = Math.ceil(rem);
    if (rem > 0 && sec <= 10 && lastTick[key] !== sec) { lastTick[key] = sec; KC.audio.tick(); }
  }
  function frame() {
    const s = KC.state;
    if (s) {
      if (s.phase === 'forbidden' && s.forbidden.status === 'running') {
        const f = s.forbidden, rem = KC.remaining(f.endsAt);
        setRing($('fbRing'), rem / f.duration); setSpark(rem / f.duration);
        $('fbNum').textContent = Math.ceil(rem);
        $('fbRingWrap').classList.toggle('urgent', rem <= 10);
        tickSound('fb' + f.startedAt, rem);
      } else if (s.phase === 'forbidden' && s.forbidden.status === 'done') { $('fbNum').textContent = '0'; setRing($('fbRing'), 0); setSpark(0); }
      if (s.phase === 'quiz' && s.quiz) {
        const q = s.quiz;
        $('qzBar').style.transform = q.status === 'showing' && q.nextAt && q.step ? 'scaleX(' + Math.max(0, Math.min(1, KC.remaining(q.nextAt) / q.step)) + ')' : 'scaleX(0)';
      }
      if (s.phase === 'frame' && s.frame) {
        const f = s.frame, bar = $('frmBar');
        bar.style.transform = f.status === 'showing' && f.nextAt && f.step ? 'scaleX(' + Math.max(0, Math.min(1, KC.remaining(f.nextAt) / f.step)) + ')' : 'scaleX(0)';
      }
      if (s.phase === 'tune' && s.tune) {
        const t = s.tune, bar = $('tuneBar');
        if (t.status === 'playing' && t.startedAt) { const clip = (t.clip || 15) * 1000, w = [30, 20, 10][Math.min(2, Math.max(0, Math.floor((KC.serverNow() - t.startedAt) / (clip / 3))))], m = $('tuneMsg'), tx = 'Worth ' + w + ' points \u2013 shout it out!'; if (m.textContent !== tx) m.textContent = tx; }
        if (t.status === 'playing' && t.endsAt) bar.style.transform = 'scaleX(' + Math.max(0, Math.min(1, KC.remaining(t.endsAt) / (t.clip || 1))) + ')';
        else bar.style.transform = t.status === 'idle' ? 'scaleX(1)' : 'scaleX(0)';
      }
      if (s.phase === 'lightning' && s.lightning) {
        s.lightning.players.forEach((pl, p) => {
          if (pl.status !== 'running') return;
          const rem = KC.remaining(pl.endsAt), el = $('ltt' + p); if (!el) return;
          el.textContent = Math.ceil(rem);
          $('ltb' + p).style.transform = 'scaleX(' + (rem / pl.dur) + ')';
          $('lth' + p).classList.toggle('urgent', rem <= 5);
          tickSound('lt' + p + pl.endsAt, rem <= 5 ? rem : 99);
        });
      }
    }
    requestAnimationFrame(frame);
  }

  function render(s) {
    setTeams(s); setPhase(s);
    KC.audio.setMusic(s.music !== false);
    const wf = KC.wifi, showWf = !!s.showWifi && !!wf;
    if (showWf) {
      const q = v => String(v).replace(/([\\;,:"])/g, '\\$1');
      KC.setQr($('qrWifi'), 'WIFI:T:' + (wf.pass ? 'WPA' : 'nopass') + ';S:' + q(wf.ssid) + ';' + (wf.pass ? 'P:' + q(wf.pass) + ';' : '') + ';');
      $('wifiSsid').textContent = wf.ssid; $('wifiPass').textContent = wf.pass || '(none)';
    }
    $('wifi').classList.toggle('show', showWf);
    if (s.phase === 'rules') renderRules(s);
    if (s.survey || s.phase === 'survey') renderSurvey(s);
    renderForbidden(s); renderLightning(s); renderTune(s); renderFrame(s); renderQuiz(s); renderHome(s); renderRoundEnd(s);
    if (s.phase === 'pick') renderPick(s);
    const bgs = KC.art.backgrounds || [], bg = s.bg >= 0 && bgs.length ? bgs[Math.min(s.bg, bgs.length - 1)] : null;
    KC.art.background = bg; document.body.classList.toggle('has-bg', !!bg);
    KC.paintArt();
    const mid = $('sbMidLabel');
    if (s.phase === 'survey') mid.textContent = (s.survey && s.survey.round ? 'Round ' + s.survey.round + ' \u00b7 ' : '') + 'Bank'; else { mid.textContent = 'Game Night'; if (s.phase !== 'survey') { const v = $('sbMidVal'); v._bank = false; v.innerHTML = '<svg class="mini-crown" viewBox="0 0 120 96"><use href="#kc-crown"/></svg>'; } }
  }
  KC.loadArt().then(() => { if (KC.state) render(KC.state); });
  KC.loadConfig().then(() => { if (KC.state) render(KC.state); });
  KC.connect({ onState: render, onFx });
  requestAnimationFrame(frame);
})();

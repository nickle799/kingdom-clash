(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = KC.esc;
  KC.mountSky({ stars: 35, lite: true });

  let S = null, content = { survey: [], lightning: 0, forbidden: 0, version: -1 };
  let ltTouched = false, prevPhase = null;
  let tab = 'setup', mult = 1, fbTeam = null, fbDur = 60, fbMult = 1, ltTeam = null, ltP = 0, ltQ = 0, ltKey = null, tabChosen = false, showUsed = false, svKey = null;
  const PHASE_NAMES = { lobby: 'Lobby', rules: 'Rules', survey: 'Survey', forbidden: 'Forbidden', lightning: 'Lightning', scoreboard: 'Scoreboard', winner: 'Winner' };

  // ---------- delegation
  document.addEventListener('click', e => {
    const tb = e.target.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; tabChosen = true; render(); return; }
    const el = e.target.closest('[data-a],[data-local]'); if (!el) return;
    if (el.dataset.local) { local(JSON.parse(el.dataset.local)); }
    if (el.dataset.a) {
      if (el.dataset.confirm && !confirm(el.dataset.confirm)) return;
      if (el.dataset.goto) { tab = el.dataset.goto; tabChosen = true; }
      const a = JSON.parse(el.dataset.a); const type = a.type; delete a.type;
      if (el.dataset.adv) ltQ = Math.min(ltQ + 1, (S.lightning ? S.lightning.questions.length : 1) - 1);
      const p = KC.act(type, a);
      if ('alert' in el.dataset) p.then(j => alert(j.ok ? 'Done. Reload the TV page to see new titles or rules.' : j.error));
    }
    render();
  });
  function local(o) {
    if ('mult' in o) { mult = o.mult; if (S && S.survey) KC.act('survey_multiplier', { multiplier: mult }); }
    if ('fbTeam' in o) fbTeam = o.fbTeam; if ('fbDur' in o) fbDur = o.fbDur; if ('fbMult' in o) fbMult = o.fbMult;
    if ('ltTeam' in o) { ltTeam = o.ltTeam; ltTouched = true; } if ('ltP' in o) ltP = o.ltP; if ('ltQ' in o) ltQ = o.ltQ;
  }
  document.addEventListener('change', e => {
    if (e.target.id === 'spBg' || e.target.id === 'spTune') { KC.act('sp_config', { bgPlaylist: document.getElementById('spBg').value, tunePlaylist: document.getElementById('spTune').value }); return; }
    const row = e.target.closest('[data-team-row]'); if (!row) return;
    KC.act('team_update', { id: row.dataset.teamRow, name: row.querySelector('.tn').value, emoji: row.querySelector('.te').value });
  });

  function btn(label, a, cls, extra) {
    return '<button class="btn ' + (cls || '') + '" data-a=\'' + JSON.stringify(a) + '\' ' + (extra || '') + '>' + label + '</button>';
  }
  // "icon Name" for a game, from the theme
  function gTitle(k) { const x = KC.game(k); return (x.icon ? x.icon + ' ' : '') + x.name; }
  function tname(k) { return S.teams[k].emoji + ' ' + S.teams[k].name; }
  function rname(r) { return r.emoji + ' ' + r.name; }
  function byId(id) { return S.roster.find(r => r.id === id) || S.roster[0]; }
  // pick any one team from the whole roster (lightning)
  function rosterPick(cur, key) { return '<div class="grid2">' + S.roster.map(r => { const sl = KC.slotOf(S, r.id); return '<button class="btn ' + (sl || '') + (cur === r.id ? ' on gold' : '') + '" data-local=\'{"' + key + '":"' + r.id + '"}\'>' + esc(rname(r)) + ' <small>(' + r.score + ')</small></button>'; }).join('') + '</div>'; }
  // choose the two teams on stage
  function matchup() {
    const locked = S.forbidden.status === 'running' || !!S.fbRound;
    const col = (slot, other) => '<div class="stack"><div class="muted">' + (slot === 'A' ? 'Left side' : 'Right side') + '</div>' + S.roster.map(r => '<button class="btn ' + (S.active[slot] === r.id ? slot + ' on' : '') + '"' + (r.id === S.active[other] || locked ? ' disabled' : '') + ' data-a=\'' + JSON.stringify({ type: 'set_matchup', [slot]: r.id }) + '\'>' + esc(rname(r)) + '<div class="muted" style="font-size:.8em">' + r.score + ' pts &middot; ' + r.played + ' played</div></button>').join('') + '</div>';
    return '<div class="grid2">' + col('A', 'B') + col('B', 'A') + '</div>' + (locked ? '<div class="muted" style="margin-top:6px">Locked until the current ' + esc(KC.gameName('forbidden')) + ' round finishes.</div>' : '');
  }
  function teamPick(cur, key) { return '<div class="grid2">' + ['A', 'B'].map(k => '<button class="btn ' + k + (cur === k ? ' on' : '') + '" data-local=\'{"' + key + '":"' + k + '"}\'>' + esc(tname(k)) + '</button>').join('') + '</div>'; }

  // ---------- renderers
  function behindTeam() { return S.roster.slice().sort((a, b) => a.score - b.score)[0].id; }
  function renderNext() {
    const L = S.lightning;
    const re = S.phase === 'roundend' ? (S.roundEnd ? S.roundEnd.game : 'survey') : (S.phase === 'lightning' && L && L.applied ? 'lightning' : null);
    if (!re) { $('next').innerHTML = ''; return; }
    const lt = ltTouched && ltTeam ? ltTeam : behindTeam();
    let h = '<div class="card panel" style="border-color:var(--gold);background:rgba(246,196,83,.14)"><h3>&#127881; ' + esc(KC.gameName(re)) + ' complete &mdash; what next?</h3>';
    h += '<div class="grid2">';
    if (re === 'lightning') {
      h += btn('&#9889; Another Lightning', { type: 'lt_setup', id: lt }, 'gold huge', 'data-goto="lightning"');
      h += btn('&#128202; Show scoreboard', { type: 'end_round', game: 'lightning' }, 'huge');
    } else {
      h += btn('&#9654; Another round', { type: 'next_round', game: re }, 'gold huge', 'data-goto="' + re + '"');
    }
    h += btn('&#127968; Home', { type: 'go_home' }, 'huge', 'data-goto="setup"');
    h += btn('&#127942; Finish game', { type: 'set_phase', phase: 'winner' }, 'good huge', 'data-confirm="Crown the winner and finish the game?" data-goto="scores"');
    h += '</div></div>';
    $('next').innerHTML = h;
  }
  function renderGames() {
    const nxt = CONTENT_NEXT();
    // a game button: the theme's icon and name, with a status line under it
    const g = (k, sub) => esc(gTitle(k)) + '<div class="muted">' + sub + '</div>', left = k => Math.max(0, (content[k] || 0) - (S.used[k] || []).length);
    $('games').innerHTML =
      btn(g('survey', S.used.survey.length + ' / ' + content.survey.length + ' rounds played'), { type: 'choose_game', game: 'survey' }, 'gold huge', 'data-goto="survey"') +
      btn(g('forbidden', 'Round ' + (S.fbRoundsDone + 1) + ' next &middot; ' + Math.max(0, content.forbidden - S.used.forbidden.length) + ' cards unused'), { type: 'choose_game', game: 'forbidden' }, 'gold huge', 'data-goto="forbidden"') +
      btn(g('tune', esc(KC.game('tune').tagline) + ' &middot; run it from the Scores tab'), { type: 'tune_open' }, 'gold huge', 'data-goto="scores"') +
      btn(g('frame', esc(KC.game('frame').tagline) + ' &middot; run it from the Scores tab'), { type: 'frame_open' }, 'gold huge', 'data-goto="scores"') +
      btn(g('emoji', esc(KC.game('emoji').tagline) + ' &middot; ' + left('emoji') + ' left'), { type: 'quiz_open', kind: 'emoji' }, 'gold huge', 'data-goto="scores"') +
      btn(g('quote', esc(KC.game('quote').tagline) + ' &middot; ' + left('quote') + ' left'), { type: 'quiz_open', kind: 'quote' }, 'gold huge', 'data-goto="scores"') +
      btn(g('guess', esc(KC.game('guess').tagline) + ' &middot; ' + left('guess') + ' left'), { type: 'quiz_open', kind: 'guess' }, 'gold huge', 'data-goto="scores"');
  }
  function CONTENT_NEXT() { return null; }
  function renderSetup() {
    renderGames();
    $('tvBtns').innerHTML = [['lobby', 'Lobby', { type: 'set_phase', phase: 'lobby' }], ['scoreboard', 'Scoreboard', { type: 'set_phase', phase: 'scoreboard' }],
      ['rs', 'Rules: Survey', { type: 'show_rules', kind: 'survey' }], ['rf', 'Rules: Forbidden', { type: 'show_rules', kind: 'forbidden' }],
      ['winner', 'Winner', { type: 'set_phase', phase: 'winner' }],
      ['survey', 'Survey board', { type: 'set_phase', phase: 'survey' }], ['forbidden', 'Forbidden screen', { type: 'set_phase', phase: 'forbidden' }]]
      .map(x => btn(x[1], x[2], 'big' + ((x[0] === S.phase || (x[0] === 'rs' && S.phase === 'rules' && S.rulesKind === 'survey') || (x[0] === 'rf' && S.phase === 'rules' && S.rulesKind === 'forbidden') || (x[0] === 'rl' && S.phase === 'rules' && S.rulesKind === 'lightning')) ? ' on' : ''))).join('');
    $('gameBox').innerHTML = '<div class="muted">Used: survey ' + S.used.survey.length + '/' + content.survey.length + ' &middot; forbidden ' + S.used.forbidden.length + '/' + content.forbidden + '</div>' +
      btn('&#127881; Start the party &mdash; fresh start', { type: 'party_start' }, 'gold huge', 'data-confirm="Start fresh for the party? This sets every score to 0 and marks every question, card and song as unplayed. Teams, playlists and WiFi are kept."') +
      btn('&#128260; Reset what has been played', { type: 'reset_used' }, 'big', 'data-confirm="Mark every survey round and forbidden card as unplayed? Scores are kept."') +
      btn(S.music !== false ? '&#127925; Music: ON (tap to turn off)' : '&#128263; Music: OFF (tap to turn on)', { type: 'set_music', on: S.music === false }, 'big') +
      btn('Reload content files', { type: 'reload_content' }, 'sm', 'data-alert') +
      btn('New game (reset scores)', { type: 'new_game' }, 'bad', 'data-confirm="Reset every team\u2019s score to 0 and clear the current round?"');
    $('matchSetup').innerHTML = matchup();
    const sp = S.sp || {}, spb = $('spBox');
    if (!spb._built) {
      spb._built = true;
      spb.innerHTML = '<div id="spStatus"></div><div class="muted" style="margin-top:8px">Background playlist link</div><input class="inp" id="spBg" placeholder="https://open.spotify.com/playlist/..."><div class="muted" style="margin-top:8px">' + esc(KC.gameName('tune')) + ' playlist link (one you made yourself)</div><input class="inp" id="spTune" placeholder="https://open.spotify.com/playlist/..."><div id="spBtns" style="margin-top:8px"></div>';
    }
    [['spBg', sp.bgPlaylist], ['spTune', sp.tunePlaylist]].forEach(x => { const i = $(x[0]); if (document.activeElement !== i) i.value = x[1] || ''; });
    $('spStatus').innerHTML = (sp.connected ? '<b style="color:#0d7a43">&#10003; Connected' + (sp.user ? ' as ' + esc(sp.user) : '') + '</b>' : '<b style="color:#c2283c">Not connected.</b> <span class="muted">On the Mac, put your Spotify Client ID in <code>.env</code> and run <code>node spotify-login.js</code> in the game folder.</span>') +
      (sp.error ? '<div style="color:#c2283c;font-weight:600;margin-top:4px">&#9888; ' + esc(sp.error) + '</div>' : '') + (sp.tracks ? '<div class="muted">' + sp.tracks + ' songs in the ' + esc(KC.gameName('tune')) + ' playlist</div>' : '');
    $('spBtns').innerHTML = '<div class="grid2">' + btn('&#9197; Skip song', { type: 'sp_skip' }, '', sp.connected ? '' : 'disabled') + btn('Test connection', { type: 'sp_check' }, '', sp.connected ? '' : 'disabled') + '</div>' +
      '<div class="muted" style="margin-top:6px">Play/pause and volume are in the bar at the bottom of the screen.</div>';
    const bgs = KC.art.backgrounds || [];
    $('bgBox').innerHTML = bgs.map((u, i) => '<button class="btn' + (S.bg === i && !S.bgShuffle ? ' on' : '') + '" style="padding:4px" data-a=\'' + JSON.stringify({ type: 'set_bg', i }) + '\'><img src="' + u + '" alt="Background ' + (i + 1) + '" style="display:block;width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px"><div style="font-size:.8rem;margin-top:2px">Background ' + (i + 1) + '</div></button>').join('') + '<button class="btn' + (!S.bgShuffle && (S.bg < 0 || !bgs.length) ? ' on' : '') + '" data-a=\'{"type":"set_bg","i":-1}\'>Built-in sky &amp; castle</button>' + (bgs.length > 1 ? '<button class="btn' + (S.bgShuffle ? ' gold on' : '') + '" style="grid-column:1/-1" data-a=\'' + JSON.stringify({ type: 'set_bg_shuffle', on: !S.bgShuffle }) + '\'>&#128256; Shuffle: new background every round ' + (S.bgShuffle ? '(ON)' : '(off)') + '</button>' : '');
    const box = $('teamsBox'), sig = S.roster.map(r => r.id).join(',');
    if (box._sig !== sig) {
      box._sig = sig;
      box.innerHTML = S.roster.map(r => '<div class="row" data-team-row="' + r.id + '"><input class="inp te" style="width:3.6em;text-align:center;font-size:1.3rem" maxlength="4"><input class="inp tn" maxlength="30" style="flex:1;min-width:0"><button class="btn sm bad" style="min-height:2.4em" data-a=\'' + JSON.stringify({ type: 'team_remove', id: r.id }) + '\' data-confirm="Remove this team and its score?">&times;</button></div>').join('');
    }
    S.roster.forEach(r => { const row = box.querySelector('[data-team-row="' + r.id + '"]'); if (!row) return; const te = row.querySelector('.te'), tn = row.querySelector('.tn'); if (document.activeElement !== te) te.value = r.emoji; if (document.activeElement !== tn) tn.value = r.name; });
    $('teamsFoot').innerHTML = (S.roster.length < 8 ? btn('+ Add a team', { type: 'team_add' }, '') : '') + '<div class="muted" style="margin-top:6px">Tap a name or emoji to edit it. Any two teams can play each round.</div>';
  }

  function renderSurvey() {
    const v = S.survey;
    $('mults').innerHTML = [1, 2, 3].map(m => '<button class="btn' + (mult === m ? ' gold' : '') + '" data-local=\'{"mult":' + m + '}\'>' + m + '&times;</button>').join('');
    let h = '';
    if (v) {
      h += '<div class="card panel"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Round ' + (v.round || '?') + '</h3><span class="bank">Bank ' + v.bank + (v.multiplier > 1 ? ' <small>(' + v.multiplier + '&times;)</small>' : '') + '</span></div>';
      h += '<p class="q">' + esc(v.question) + '</p><div class="stack">';
      v.answers.forEach((a, i) => {
        h += '<button class="btn ans' + (a.revealed ? ' rev' : '') + '" data-a=\'' + JSON.stringify({ type: a.revealed ? 'survey_hide' : 'survey_reveal', i }) + '\'><span class="i">' + (i + 1) + '</span><span class="t">' + esc(a.text) + '</span><span class="p">' + a.points + '</span></button>';
      });
      h += '</div><div class="muted" style="margin-top:4px">Tap an answer to reveal it; tap again to hide.</div></div>';
      if (!v.awarded) h += '<div class="card panel"><h3>On the TV: who\u2019s in control?</h3><div class="grid2">' + ['A', 'B'].map(k => '<button class="btn ' + k + (v.control === k ? ' on' : '') + '" data-a=\'' + JSON.stringify({ type: 'survey_control', team: v.control === k ? null : k }) + '\'>' + esc(tname(k)) + (v.control === k ? (v.steal ? ' &#9876; stealing' : ' &#10003;') : '') + '</button>').join('') + '</div><div style="margin-top:8px">' + btn('&#9876;&#65039; Steal! (hands the guess to the other team)', { type: 'survey_steal' }, 'big' + (v.strikes >= 3 && !v.steal ? ' gold' : ''), v.control && !v.steal ? '' : 'disabled') + '</div></div>';
      h += '<div class="card panel"><h3>Buzzers</h3><div class="grid3">' + btn('&#10060; Strike (' + v.strikes + '/3)', { type: 'survey_strike' }, 'bad big') + btn('Wrong, no strike', { type: 'survey_buzz' }, 'big') + btn('Clear strikes', { type: 'survey_clear_strikes' }, 'big') + '</div></div>';
      h += '<div class="card panel"><h3>Bank ' + v.bank + (v.awarded ? ' &mdash; awarded to ' + esc(v.awardedName || S.teams[v.awarded].name) : '') + '</h3>';
      if (!v.awarded) h += '<div class="grid2">' + btn('Award to ' + esc(tname('A')), { type: 'survey_award', team: 'A' }, 'A big') + btn('Award to ' + esc(tname('B')), { type: 'survey_award', team: 'B' }, 'B big') + '</div>';
      else h += btn('Undo award', { type: 'survey_undo_award' }, 'big');
      h += '<div class="grid3" style="margin-top:8px">' + btn(v.showQuestion ? 'Hide question' : 'Show question', { type: 'survey_toggle_question' }, 'sm') + btn('Reveal the rest', { type: 'survey_reveal_all' }, 'sm') + btn('End round', { type: 'survey_end' }, 'sm gold') + '</div></div>';
    }
    $('svActive').innerHTML = h;
    $('matchSurvey').innerHTML = matchup();
    const nextIdx = content.survey.findIndex(r => !S.used.survey.includes(r.id));
    $('svNext').innerHTML = btn(nextIdx >= 0 ? '&#9193; Next unplayed: Round ' + (nextIdx + 1) : 'All rounds played', { type: 'survey_next', multiplier: mult }, 'gold big', nextIdx >= 0 ? '' : 'disabled') + '<div style="margin-top:8px">' + btn('&#128260; Reset played rounds', { type: 'reset_used', which: 'survey' }, '', 'data-confirm="Mark all survey rounds as unplayed? Scores are kept."') + '</div>';
    $('svList').innerHTML = content.survey.map((r, i) => {
      const used = S.used.survey.includes(r.id), cur = S.survey && S.survey.roundId === r.id;
      return '<button class="btn ans' + (cur ? ' rev' : '') + '" style="display:block" data-a=\'' + JSON.stringify({ type: 'survey_pick', id: r.id, multiplier: mult }) + '\'' + (used ? ' data-confirm="Round ' + (i + 1) + ' was already played. Play it again?"' : '') + '><div><b>Round ' + (i + 1) + '</b> ' + (used ? '<span style="color:var(--good)">&#10003; played</span>' : '') + (cur ? ' <span class="gold">&bull; on TV</span>' : '') + '</div><div>' + esc(r.question) + '</div></button>';
    }).join('') || '<div class="muted">No survey content loaded.</div>';
  }

  function renderForbidden() {
    const f = S.forbidden, run = f.status === 'running', R = S.fbRound, fbFirst = S.roster.some(r => r.id === fbTeam) ? fbTeam : S.roster[0].id, fbNow = S.active[f.team];
    let h = '';
    if (!R) {
      h += '<div class="card panel"><h3>Round ' + (S.fbRoundsDone + 1) + ' &mdash; every team gets a turn</h3><div class="muted" style="margin-bottom:6px">Who goes first? The rest follow in order.</div>' + rosterPick(fbFirst, 'fbTeam') +
        '<div class="row" style="margin-top:8px"><span class="muted">Points</span><div class="grid3" style="flex:1">' + [1, 2, 3].map(m => '<button class="btn' + (fbMult === m ? ' gold' : '') + '" data-local=\'{"fbMult":' + m + '}\'>' + m + '&times;</button>').join('') + '</div></div>' +
        '<div class="grid3" style="margin:8px 0">' + [60, 120, 180].map(d => '<button class="btn' + (fbDur === d ? ' gold' : '') + '" data-local=\'{"fbDur":' + d + '}\'>' + d + 's</button>').join('') + '</div>' +
        btn('&#9654; Start round ' + (S.fbRoundsDone + 1), { type: 'fb_round_start', id: fbFirst, duration: fbDur, multiplier: fbMult }, 'gold huge') + '<div style="margin-top:8px">' + btn('&#128260; Reset played cards (' + S.used.forbidden.length + ' used)', { type: 'reset_used', which: 'forbidden' }, '', 'data-confirm="Mark all forbidden-word cards as unplayed and restart the round count? Scores are kept."') + '</div></div>';
    } else {
      const nextT = R.order.find(t => R.results[t] === null);
      h += '<div class="card panel"><h3>Round ' + R.n + (R.multiplier > 1 ? ' &mdash; ' + R.multiplier + '&times; points' : '') + '</h3><div class="stack">' + R.order.map((t, i) => '<div class="row team' + (KC.slotOf(S, t) || '') + '" style="justify-content:space-between;border-left:6px solid var(--tc);padding:6px 10px;background:rgba(255,255,255,.06);border-radius:8px"><span>Turn ' + (i + 1) + ': ' + esc(rname(byId(t))) + '</span><b>' + (R.results[t] !== null ? '&#10003; +' + R.results[t] : (run && fbNow === t ? 'playing&hellip;' : 'waiting')) + '</b></div>').join('') + '</div>';
      if (run) h += '<div style="margin-top:8px">' + btn('End turn now', { type: 'fb_end' }, 'bad big') + '</div>';
      else if (nextT) h += '<div style="margin-top:8px">' + btn('&#9654; Start ' + esc(rname(byId(nextT))) + '\u2019s turn (' + R.duration + 's)', { type: 'fb_start', id: nextT, duration: R.duration }, 'gold huge') + '</div>';
      else h += '<div class="hint" style="margin:8px 0">Every team has had a turn. Round complete!</div>';
      h += '<div style="margin-top:8px">' + btn(nextT || run ? 'Finish round early &rarr; what next' : '&#127881; Round complete &rarr; what next', { type: 'fb_round_end' }, (!nextT && !run) ? 'good huge' : 'sm', 'data-goto="setup"') + '</div></div>';
    }
    if (run) {
      h += '<div class="card panel"><div class="row" style="justify-content:space-between"><span>' + esc(tname(f.team)) + '</span><span class="timer" style="font-size:1.8rem" data-end="' + f.endsAt + '"></span><b class="bank">' + f.score + '</b></div>';
      if (f.card) h += '<div class="wordbig">' + esc(f.card.word) + '</div><ul class="forb">' + f.card.forbidden.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>';
      h += '<div class="grid3" style="margin-top:10px">' + btn('Got it +' + 10 * (f.mult || 1), { type: 'fb_got' }, 'good huge') + btn('Skip', { type: 'fb_skip' }, 'huge') + btn('Buzz &minus;' + 10 * (f.mult || 1), { type: 'fb_buzz' }, 'bad huge') + '</div></div>';
    }
    if (f.resolved.length) h += '<div class="card panel"><h3>' + (run ? 'This turn' : 'Last turn') + (f.status === 'done' ? ' &mdash; ' + esc(S.teams[f.team].name) + ' +' + f.total : '') + '</h3><div class="chips">' + f.resolved.map(r => '<span class="chip ' + r.result + '">' + (r.result === 'got' ? '&#10003; ' : r.result === 'buzz' ? '&#10007; ' : '&#8631; ') + esc(r.word) + '</span>').join('') + '</div></div>';
    $('fbBox').innerHTML = h;
  }

  function ltStep(L, p) {
    for (let q = 0; q < L.questions.length; q++) { const r = L.players[p].rev[q]; if (!r.a) return 'Reveal answer ' + (q + 1); if (!r.p) return 'Reveal points ' + (q + 1); }
    return null;
  }
  function pickLabel(L, p, q) { const k = L.players[p].picks[q]; if (k === null) return '&mdash;'; if (k === -1) return 'No match (0)'; if (k === -2) return 'Duplicate (0)'; const a = L.questions[q].answers[k]; return esc(a.text) + ' (' + a.points + ')'; }
  function renderLightning() {
    const L = S.lightning;
    let h = '<div class="card panel"><h3>Deal a round &mdash; which team?</h3>' + rosterPick(ltTeam || behindTeam(), 'ltTeam') + '<div style="margin-top:8px">' + btn(L ? 'Re-deal 5 new questions' : 'Deal 5 questions', { type: 'lt_setup', id: ltTeam || behindTeam() }, 'gold big', L && !L.applied ? '' : '') + '</div><div class="muted" style="margin-top:6px">Unused lightning questions: ' + Math.max(0, content.lightning - S.used.lightning.length) + '</div></div>';
    if (L) {
      const n = L.questions.length;
      if (ltQ >= n) ltQ = n - 1;
      const pl = L.players[ltP];
      h += '<div class="card panel"><h3>' + esc(tname(L.team)) + '</h3><div class="grid2">' + [0, 1].map(p => '<button class="btn' + (ltP === p ? ' gold' : '') + '" data-local=\'{"ltP":' + p + '}\'>Player ' + (p + 1) + ' (' + L.durations[p] + 's)' + (L.players[p].status === 'running' ? ' &#9201;' : L.players[p].status === 'done' ? ' &#10003;' : '') + '</button>').join('') + '</div>';
      h += '<div class="timer" style="margin:8px 0" ' + (pl.status === 'running' ? 'data-end="' + pl.endsAt + '"' : '') + '>' + (pl.status === 'running' ? '' : pl.status === 'done' ? 'Time!' : L.durations[ltP] + 's') + '</div>';
      h += pl.status === 'running' ? btn('Stop timer', { type: 'lt_stop', player: ltP }, 'bad big') : btn('&#9654; Start Player ' + (ltP + 1) + ' timer', { type: 'lt_start', player: ltP }, 'gold big');
      h += '</div>';
      h += '<div class="card panel"><h3>Answers &mdash; Player ' + (ltP + 1) + '</h3><div class="dots">' + L.questions.map((q, i) => '<button class="btn sm' + (ltQ === i ? ' gold' : pl.picks[i] !== null ? ' done' : '') + '" data-local=\'{"ltQ":' + i + '}\'>' + (i + 1) + (pl.picks[i] !== null ? '&#10003;' : '') + '</button>').join('') + '</div>';
      const q = L.questions[ltQ];
      h += '<p class="q" style="margin-top:10px">' + (ltQ + 1) + '. ' + esc(q.question) + '</p><div class="stack">';
      q.answers.forEach((a, i) => { h += '<button class="btn ans' + (pl.picks[ltQ] === i ? ' rev' : '') + '" data-adv="1" data-a=\'' + JSON.stringify({ type: 'lt_pick', player: ltP, q: ltQ, pick: i }) + '\'><span class="t">' + esc(a.text) + '</span><span class="p">' + a.points + '</span></button>'; });
      h += '<button class="btn ans' + (pl.picks[ltQ] === -1 ? ' rev' : '') + '" data-adv="1" data-a=\'' + JSON.stringify({ type: 'lt_pick', player: ltP, q: ltQ, pick: -1 }) + '\'><span class="t">No match</span><span class="p">0</span></button>';
      if (ltP === 1) h += '<button class="btn bad big" data-adv="1" data-a=\'' + JSON.stringify({ type: 'lt_pick', player: 1, q: ltQ, pick: -2 }) + '\'>&#128683; Duplicate!</button>';
      h += '</div></div>';
      h += '<div class="card panel"><h3>Picks (host only)</h3>' + L.questions.map((q, i) => '<div class="pick-row"><b>' + (i + 1) + '</b><span style="flex:1">P1: ' + pickLabel(L, 0, i) + '</span><span style="flex:1">P2: ' + pickLabel(L, 1, i) + '</span></div>').join('') + '</div>';
      h += '<div class="card panel"><h3>Reveal on TV</h3><div class="grid2">' + [0, 1].map(p => { const st = ltStep(L, p); return btn(st ? 'P' + (p + 1) + ': ' + st : 'P' + (p + 1) + ' done', { type: 'lt_reveal_step', player: p }, 'big', st ? '' : 'disabled'); }).join('') + '</div>';
      let tot = 0; for (let p = 0; p < 2; p++) for (let i = 0; i < n; i++) { const k = L.players[p].picks[i]; if (k !== null && k >= 0) tot += L.questions[i].answers[k].points; }
      h += '<div class="row" style="justify-content:space-between;margin:10px 0"><span>Total of all picks</span><b class="bank">' + (L.applied ? L.total : tot) + '</b></div><div class="muted">' + (tot >= L.threshold ? 'Bonus +' + L.bonusAmount + ' will apply!' : 'Need ' + L.threshold + ' for the +' + L.bonusAmount + ' bonus') + '</div>';
      h += '<div style="margin-top:8px">' + (L.applied ? btn('Undo bank (' + (L.total + L.bonus) + ' pts)', { type: 'lt_unbank' }, 'big') : btn('Bank lightning points', { type: 'lt_bank' }, 'gold huge')) + '</div></div>';
    }
    $('ltBox').innerHTML = h;
  }

  function renderScores() {
    const sp = S.sp || {}, tn = S.tune || {};
    // while one of these games is on the TV, show only that game's controls
    const onQuiz = S.phase === 'quiz', onFrame = S.phase === 'frame' || onQuiz, onTune = S.phase === 'tune' || onQuiz;
    let h = '';
    if (onQuiz) {
      const q = S.quiz || {}, guess = q.kind === 'guess', qN = (q.clues || []).length, qLive = q.status === 'showing', qRev = q.status === 'revealed', qPts = guess ? 20 : [30, 20, 10][Math.min(2, Math.max(0, (q.shown || 1) - 1))];
      const qLeft = Math.max(0, (q.total || 0) - (S.used[q.kind] || []).length), won = (q.winners || []).map(w => w.id), canWin = qLive || (guess && qRev);
      const word = guess ? 'question' : q.kind === 'quote' ? 'quote' : KC.game(q.kind).item;
      h += '<div class="card panel"><h3>' + esc(gTitle(q.kind)) + (q.n ? ' &mdash; ' + (guess ? 'question ' : 'round ') + q.n : '') + '</h3>' +
        (q.answer ? '<div class="hint" style="margin-bottom:6px;opacity:1">' + (guess ? esc(q.clues[0]) + '<br>' : '') + '<b>Answer (only you can see this):</b><br><span style="font-size:1.15rem;font-weight:700">' + esc(q.answer) + '</span>' + (!guess && qN ? '<br>Clue ' + Math.min(q.shown, qN) + ' of ' + qN + (qLive ? ' &middot; worth <b>' + qPts + '</b>' : '') : '') + '</div>' : '') +
        '<div class="grid2">' + btn(q.total && !qLeft ? '&#127881; All done' : '&#9654; ' + (q.n ? 'Next ' : 'First ') + word, { type: 'quiz_next' }, 'gold huge', q.total && (qLeft || q.status !== 'alldone') ? '' : 'disabled') + btn('&#127881; Reveal on TV', { type: 'quiz_reveal' }, 'huge', qLive ? '' : 'disabled') + '</div>' +
        (guess ? '' : '<div style="margin-top:8px">' + btn('&#128161; Show the next clue now', { type: 'quiz_clue' }, 'big', qLive && q.shown < qN ? '' : 'disabled') + '</div>') +
        (canWin ? '<div class="muted" style="margin:10px 0 6px">' + (guess ? 'Who was closest? One tap scores <b>20</b> and reveals the answer. For a tie, tap both teams:' : 'Who got it? One tap scores <b>' + qPts + '</b> and reveals the answer:') + '</div><div class="grid2">' + S.roster.map(r => btn(esc(rname(r)) + (won.includes(r.id) ? ' &#10003;' : ' +' + qPts), { type: 'quiz_win', id: r.id }, 'good big', won.includes(r.id) || (!guess && won.length) ? 'disabled' : '')).join('') + '</div>' : '') +
        (won.length ? '<div class="hint" style="opacity:1;margin-top:8px">&#127881; ' + q.winners.map(w => esc(w.name) + ' +' + w.pts).join(', ') + '</div>' : '') +
        (guess ? '' : '<div class="row" style="margin-top:10px"><span class="muted">New clue every</span><div class="grid4" style="flex:1">' + [[5, '5s'], [8, '8s'], [12, '12s'], [0, 'Manual']].map(d => '<button class="btn sm' + (q.step === d[0] ? ' gold' : '') + '" data-a=\'' + JSON.stringify({ type: 'quiz_settings', step: d[0] }) + '\'>' + d[1] + '</button>').join('') + '</div></div>') +
        '<div class="muted" style="margin-top:6px">' + (q.total || 0) + ' in the deck &middot; ' + qLeft + ' not played yet &middot; ' + btn('Rules', { type: 'show_rules', kind: q.kind }, 'sm') + ' ' + btn('Open the screen', { type: 'quiz_open', kind: q.kind }, 'sm') + ' ' + btn('&#128260; Reset played', { type: 'reset_used', which: q.kind }, 'sm', 'data-confirm="Mark every one as unplayed? Scores are kept."') + '</div></div>';
    }
    h += '<div class="card panel"' + (onFrame ? ' style="display:none"' : '') + '><h3>' + esc(gTitle('tune')) + (tn.n ? ' &mdash; song ' + tn.n : '') + '</h3>';
    if (sp.connected) {
      h += (sp.error ? '<div style="color:#c2283c;font-weight:600;margin-bottom:6px">&#9888; ' + esc(sp.error) + '</div>' : '') +
        (tn.title ? '<div class="hint" style="margin-bottom:6px;opacity:1"><b>Answer (only you can see this):</b><br><span style="font-size:1.15rem;font-weight:700">' + esc(tn.title) + '</span><br>' + esc(tn.album) + (tn.artist ? ' &middot; ' + esc(tn.artist) : '') + '</div>' : '') +
        '<div class="grid2">' + btn(sp.busy ? 'Loading&hellip;' : '&#9654; ' + (tn.n ? 'Next' : 'First') + ' mystery song', { type: 'tune_next' }, 'gold huge', sp.busy ? 'disabled' : '') + btn('&#127881; Reveal on TV', { type: 'tune_reveal' }, 'huge' + (tn.status === 'stopped' ? ' gold' : ''), tn.title && tn.status !== 'revealed' ? '' : 'disabled') + '</div>' +
        (tn.title && (tn.status === 'playing' || tn.status === 'stopped') ? '<div class="muted" style="margin:10px 0 6px">Who got it? One tap scores it and reveals the answer (30, then 20, then 10 as the clip plays):</div><div class="grid2">' + S.roster.map(r => btn(esc(rname(r)) + ' got it', { type: 'tune_win', id: r.id }, 'good big')).join('') + '</div>' : (tn.winner && tn.status === 'revealed' ? '<div class="hint" style="opacity:1;margin-top:8px">&#127881; ' + esc(tn.winner.name) + ' scored ' + tn.winner.pts + '</div>' : '')) +
        '<div class="grid3" style="margin-top:8px">' + btn('&#128257; Replay clip', { type: 'tune_replay' }, '', tn.title ? '' : 'disabled') + btn('&#9209; Stop', { type: 'tune_stop' }, '', tn.status === 'playing' ? '' : 'disabled') + btn('&#9654; Background', { type: 'sp_bg_play' }, '') + '</div>' +
        '<div class="row" style="margin-top:8px"><span class="muted">Clip</span><div class="grid4" style="flex:1">' + [[5, '5s'], [10, '10s'], [15, '15s'], [30, '30s']].map(c => '<button class="btn sm' + (tn.clip === c[0] ? ' gold' : '') + '" data-a=\'' + JSON.stringify({ type: 'tune_settings', clip: c[0] }) + '\'>' + c[1] + '</button>').join('') + '</div></div>' +
        '<div class="row" style="margin-top:6px"><span class="muted">From</span><div class="grid2" style="flex:1">' + [['start', 'The beginning'], ['middle', 'The middle (harder)']].map(c => '<button class="btn sm' + (tn.from === c[0] ? ' gold' : '') + '" data-a=\'' + JSON.stringify({ type: 'tune_settings', from: c[0] }) + '\'>' + c[1] + '</button>').join('') + '</div></div>';
    } else h += '<div class="muted" style="margin-bottom:6px">Spotify isn\u2019t connected yet (see the Home tab), so play songs from your music app and score here.</div>';
    const fr = S.frame || {}, frN = (fr.urls || []).length, frPts = [30, 20, 10][Math.min(2, Math.max(0, (fr.shown || 1) - 1))], frLive = fr.status === 'showing', frLeft = Math.max(0, (fr.total || 0) - S.used.frames.length);
    h += '</div><div class="card panel"' + (onTune ? ' style="display:none"' : '') + '><h3>' + esc(gTitle('frame')) + (fr.n ? ' &mdash; round ' + fr.n : '') + '</h3>' +
      (fr.total ? '' : '<div class="muted" style="margin-bottom:6px">No pictures yet. Put image files in <code>theme/art/frames/</code> on the Mac, named after the answer with a number for each clue (for example <code>The Answer 1.jpg</code>, <code>The Answer 2.jpg</code>), then run deploy.sh.</div>') +
      (fr.answer ? '<div class="hint" style="margin-bottom:6px;opacity:1"><b>Answer (only you can see this):</b><br><span style="font-size:1.15rem;font-weight:700">' + esc(fr.answer) + '</span>' + (frN ? '<br>Clue ' + Math.min(fr.shown, frN) + ' of ' + frN + (frLive ? ' &middot; worth <b>' + frPts + '</b>' : '') + '</div>' : '</div>') : '') +
      '<div class="grid2">' + btn(fr.total && !frLeft ? '&#127881; All done' : '&#9654; ' + (fr.n ? 'Next ' : 'First ') + esc(KC.game('frame').item), { type: 'frame_next' }, 'gold huge', fr.total && (frLeft || fr.status !== 'alldone') ? '' : 'disabled') + btn('&#127881; Reveal on TV', { type: 'frame_reveal' }, 'huge', frN && fr.status !== 'revealed' ? '' : 'disabled') + '</div>' +
      '<div style="margin-top:8px">' + btn('&#128161; Show the next clue now', { type: 'frame_clue' }, 'big', frLive && fr.shown < frN ? '' : 'disabled') + '</div>' +
      (frLive ? '<div class="muted" style="margin:10px 0 6px">Who got it? One tap scores <b>' + frPts + '</b> and reveals the answer:</div><div class="grid2">' + S.roster.map(r => btn(esc(rname(r)) + ' +' + frPts, { type: 'frame_win', id: r.id }, 'good big')).join('') + '</div>' : (fr.winner ? '<div class="hint" style="opacity:1;margin-top:8px">&#127881; ' + esc(fr.winner.name) + ' scored ' + fr.winner.pts + '</div>' : '')) +
      '<div class="row" style="margin-top:10px"><span class="muted">New clue every</span><div class="grid4" style="flex:1">' + [[5, '5s'], [8, '8s'], [12, '12s'], [0, 'Manual']].map(d => '<button class="btn sm' + (fr.step === d[0] ? ' gold' : '') + '" data-a=\'' + JSON.stringify({ type: 'frame_settings', step: d[0] }) + '\'>' + d[1] + '</button>').join('') + '</div></div>' +
      '<div class="muted" style="margin-top:6px">' + (fr.total || 0) + ' ' + esc(KC.game('frame').items) + ' &middot; ' + Math.max(0, (fr.total || 0) - S.used.frames.length) + ' not played yet &middot; ' + btn('Open the screen', { type: 'frame_open' }, 'sm') + ' ' + btn('&#128260; Reset played', { type: 'reset_used', which: 'frames' }, 'sm', 'data-confirm="Mark every ' + esc(KC.game('frame').item) + ' as unplayed? Scores are kept."') + '</div>' +
      '</div><div class="card panel"><h3>Adjust by hand</h3>';
    h += '<div class="muted" style="margin:0 0 6px">Only needed for corrections or bonus points:</div><div class="stack">' +
      S.roster.map(r => '<div class="row"><b style="flex:1;min-width:0">' + esc(rname(r)) + ' <small class="muted">' + r.score + '</small></b>' + btn('+10', { type: 'tune_award', id: r.id, points: 10 }, 'good') + btn('+5 bonus', { type: 'tune_award', id: r.id, points: 5 }, '') + '</div>').join('') +
      '</div><div class="grid4" style="margin-top:8px">' + btn('Wrong!', { type: 'fx', kind: 'buzzer' }, 'bad') + btn('Rules', { type: 'show_rules', kind: 'tune' }, '') + btn('Tune screen', { type: 'tune_open' }, '') + btn('Scoreboard', { type: 'set_phase', phase: 'scoreboard' }, 'gold') + '</div></div>';
    KC.ranked(S).forEach(r => {
      const k = KC.slotOf(S, r.id);
      h += '<div class="card panel ' + (k ? 'team' + k : '') + '" style="border-color:var(--tc, rgba(255,255,255,.3))"><div class="row" style="justify-content:space-between"><b>' + esc(rname(r)) + (k ? ' <small class="muted">on stage</small>' : '') + '</b><span class="bank" style="color:var(--tc, #fff)">' + r.score + '</span></div><div class="muted">' + r.played + ' rounds played</div><div class="grid3" style="margin-top:8px">';
      [5, 10, 50].forEach(d => h += btn('+' + d, { type: 'score_adjust', id: r.id, delta: d }, 'good big'));
      [5, 10, 50].forEach(d => h += btn('&minus;' + d, { type: 'score_adjust', id: r.id, delta: -d }, 'bad big'));
      h += '</div></div>';
    });
    $('scoreBox').innerHTML = h;
  }

  // ---------- bottom dock: WiFi QR on the TV, music play/pause, volume (every tab)
  const ICON = {
    wifi: '<svg viewBox="0 0 24 24"><path d="M2.5 9a14 14 0 0 1 19 0M5.8 12.6a9.2 9.2 0 0 1 12.4 0M9.1 16.1a4.5 4.5 0 0 1 5.8 0"/><circle cx="12" cy="19.4" r="1.4" fill="currentColor" stroke="none"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10-6.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M8.5 6v12M15.5 6v12"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M3.5 9.5h3.5l4.5-4v13l-4.5-4H3.5z" fill="currentColor"/><path d="M15 12h6"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M3.5 9.5h3.5l4.5-4v13l-4.5-4H3.5z" fill="currentColor"/><path d="M15 12h6M18 9v6"/></svg>'
  };
  function renderDock() {
    const sp = S.sp || {}, on = !!sp.connected, playing = !!sp.bgPlaying || (S.tune && S.tune.status === 'playing');
    const ib = (icon, a, label, cls, off) => '<button class="dk' + (cls ? ' ' + cls : '') + '" aria-label="' + label + '" title="' + label + '" data-a=\'' + JSON.stringify(a) + '\'' + (off ? ' disabled' : '') + '>' + icon + '</button>';
    const why = on ? '' : ' (Spotify is not connected)';
    $('dock').innerHTML =
      (KC.wifi ? ib(ICON.wifi, { type: 'set_wifi', on: !S.showWifi }, S.showWifi ? 'Hide the WiFi QR on the TV' : 'Show the WiFi QR on the TV', S.showWifi ? 'on' : '') + '<span class="sep"></span>' : '') +
      ib(playing ? ICON.pause : ICON.play, { type: playing ? 'sp_pause' : 'sp_bg_play' }, (playing ? 'Pause the music' : 'Play background music') + why, playing ? 'on' : '', !on) +
      ib(ICON.down, { type: 'sp_volume_step', d: -1 }, 'Volume down' + why, '', !on) +
      (on && typeof sp.volume === 'number' ? '<span class="vol">' + sp.volume + '%</span>' : '') +
      ib(ICON.up, { type: 'sp_volume_step', d: 1 }, 'Volume up' + why, '', !on);
  }

  function render() {
    if (!S) return;
    $('hScores').innerHTML = S.roster.map(r => { const sl = KC.slotOf(S, r.id); return '<div class="sc ' + (sl ? 'team' + sl : 'teamN') + '"><span class="e">' + r.emoji + '</span><span class="n">' + esc(r.name) + '</span><span class="v">' + r.score + '</span></div>'; }).join('');
    $('tvPhase').textContent = PHASE_NAMES[S.phase] || S.phase;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 't-' + tab));
    renderNext();
    renderDock();
    if (tab === 'setup') renderSetup();
    if (tab === 'survey') renderSurvey();
    if (tab === 'forbidden') renderForbidden();
    if (tab === 'lightning') renderLightning();
    if (tab === 'scores') renderScores();
    updateTimers();
  }
  function updateTimers() {
    document.querySelectorAll('[data-end]').forEach(el => { el.textContent = Math.ceil(KC.remaining(Number(el.dataset.end))) + 's'; });
  }
  setInterval(updateTimers, 250);

  KC.loadArt().then(() => render());
  KC.loadConfig().then(() => render());
  function loadContent() { fetch('/api/content').then(r => r.json()).then(c => { content = c; render(); }); }

  KC.connect({
    onStatus: ok => { $('dot').classList.toggle('ok', ok); $('conn').textContent = ok ? 'Connected' : 'Reconnecting…'; },
    onState: s => {
      const first = !S; S = s;
      if (prevPhase !== null && s.phase !== prevPhase) {
        if (s.phase === 'roundend') { ltTouched = false; tab = 'setup'; }
        if (s.phase === 'lobby') tab = 'setup';
        if (s.phase === 'pick' && s.game) tab = s.game;
      }
      prevPhase = s.phase;
      if (first && !tabChosen) { tab = { pick: s.game || 'setup', roundend: 'setup', survey: 'survey', forbidden: 'forbidden', lightning: 'lightning', scoreboard: 'scores', winner: 'scores' }[s.phase] || 'setup'; }
      if (s.contentVersion !== content.version) { content.version = s.contentVersion; loadContent(); }
      if (s.survey) { const k = s.survey.roundId + s.survey.startedAt; if (k !== svKey) { svKey = k; mult = s.survey.multiplier; } }
      if (s.lightning) { const k = s.lightning.questions.map(q => q.id).join(); if (k !== ltKey) { ltKey = k; ltQ = 0; ltP = 0; ltTeam = s.lightning.teamId || s.active[s.lightning.team]; } }
      render();
    }
  });
})();

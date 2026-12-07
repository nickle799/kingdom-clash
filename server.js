'use strict';
// Party game server: zero dependencies. Everything about one subject (title, teams, questions,
// pictures) lives in the theme folder; this code is the same for every theme.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadTheme, formatProblems, summary, frameAnswer } = require('./theme-loader');

const ROOT = __dirname;
// .env (never committed) holds this install's private settings: public address, deploy target.
// KEY=value lines, # comments, optional quotes; values already set in the environment win. See .env.example.
function loadEnv(file) {
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || m[1] in process.env) continue;
    process.env[m[1]] = /^(["']).*\1$/.test(m[2]) ? m[2].slice(1, -1) : m[2].replace(/\s+#.*$/, '');
  }
}
try { loadEnv(path.join(ROOT, '.env')); }
catch (e) { if (e.code === 'ENOENT') console.log('[config] no .env file: links use the TV page address (see .env.example)'); else { console.error('[config] could not read .env: ' + e.message); process.exit(1); } }

const PORT = Number(process.env.PORT) || 8420;
const PUB = path.join(ROOT, 'public');
const THEME_DIR = path.join(ROOT, 'theme');
const ART = path.join(THEME_DIR, 'art');
const STATE_FILE = process.env.STATE_FILE || path.join(ROOT, 'state.json');

const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const ART_SLOTS = ['background', 'home', 'team-a', 'team-b', 'survey', 'forbidden', 'lightning', 'winner'];
const TEAM_KEYS = ['A', 'B'];   // the two "on stage" slots; any two roster teams can fill them
const MAX_TEAMS = 8;
function newTeam(id, name, emoji) { return { id, name, emoji, score: 0, played: 0 }; }
function freshRoster() { return THEME.teams.map((t, i) => newTeam('t' + (i + 1), t.name, t.emoji)); }
const LT_THRESHOLD = 200;
const LT_BONUS = 300;
const LT_DURATIONS = [20, 25];

// ---------------------------------------------------------------- theme + content
// The server will not start on an incomplete theme: it prints exactly what is missing and exits.
let THEME = null;
let CONTENT = { survey: [], lightning: [], forbidden: [], quick: { emoji: [], quote: [], guess: [] }, version: 0 };
function useTheme(r) {
  r.warnings.forEach(w => console.warn('[theme] warning: ' + w));
  THEME = r.theme;
  CONTENT = Object.assign({}, r.content, { version: CONTENT.version + 1 });
  console.log('[theme] ' + summary(r));
}
{
  const r = loadTheme(THEME_DIR, 'theme');
  if (r.problems.length) { console.error(formatProblems(r, 'theme')); process.exit(1); }
  useTheme(r);
  if (process.argv.includes('--check')) { console.log('[theme] OK'); process.exit(0); }
}
// what the pages need from theme.json (served as /theme.js); WiFi goes out through /api/config
function publicTheme() { const t = Object.assign({}, THEME); delete t.spotify; delete t.wifi; return t; }
function wifi() { const w = THEME.wifi; return w && w.ssid ? { ssid: w.ssid, pass: w.password || '' } : null; }


// ---------------------------------------------------------------- spotify
// The game is a remote control for the owner's Spotify app (Spotify Connect). Nothing is streamed
// by this server: it tells the Spotify app on the Mac what to play. Credentials live in spotify.json
// (written by spotify-login.js; never committed).
const SP_FILE = path.join(ROOT, 'spotify.json');
let SP = { clientId: '', refreshToken: '', user: '', bgPlaylist: '', tunePlaylist: '' };
try { SP = Object.assign(SP, JSON.parse(fs.readFileSync(SP_FILE, 'utf8'))); } catch (e) { /* not set up */ }
// playlist links in theme.json are the fallback when the host page hasn't saved its own
const themePlaylists = () => THEME.spotify || {};
if (!SP.bgPlaylist) SP.bgPlaylist = themePlaylists().backgroundPlaylist || '';
if (!SP.tunePlaylist) SP.tunePlaylist = themePlaylists().tunePlaylist || '';
let spAccess = { token: '', exp: 0 }, spTracks = null, spTracksFor = '';
function spSave() { try { fs.writeFileSync(SP_FILE, JSON.stringify(SP, null, 2)); } catch (e) { console.warn('[spotify] save failed: ' + e.message); } }
function spId(link) { const m = /playlist[/:]([A-Za-z0-9]+)/.exec(String(link || '')); return m ? m[1] : ''; }
async function spToken() {
  if (!SP.clientId || !SP.refreshToken) throw new Error('Spotify is not connected yet - run spotify-login.js on the Mac');
  if (spAccess.token && Date.now() < spAccess.exp - 60000) return spAccess.token;
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: SP.refreshToken, client_id: SP.clientId }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('Spotify sign-in expired - run spotify-login.js again (' + (j.error_description || j.error || r.status) + ')');
  spAccess = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  if (j.refresh_token && j.refresh_token !== SP.refreshToken) { SP.refreshToken = j.refresh_token; spSave(); }
  return spAccess.token;
}
async function spApi(method, url, body) {
  const t = await spToken();
  const r = await fetch('https://api.spotify.com/v1' + url, { method, signal: AbortSignal.timeout(10000), headers: Object.assign({ Authorization: 'Bearer ' + t }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
  if (r.status === 204 || r.status === 202) return null;
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch (e) { /* empty or plain body */ }
  if (!r.ok) {
    const msg = (j && j.error && (j.error.message || j.error.reason)) || text.slice(0, 120) || String(r.status);
    if (r.status === 404 && /device/i.test(msg)) throw new Error('No Spotify player found - open Spotify on the Mac and press play once');
    if (r.status === 403 && /premium/i.test(msg)) throw new Error('Spotify Premium is required to control playback');
    throw new Error('Spotify: ' + msg);
  }
  return j;
}
async function spDevice() {
  const d = await spApi('GET', '/me/player/devices');
  const list = (d && d.devices) || [];
  if (!list.length) throw new Error('No Spotify player found - open Spotify on the Mac and press play once');
  const pick = list.find(x => x.is_active) || list.find(x => x.type === 'Computer') || list[0];
  return pick.id;
}
async function spLoadTracks() {
  const id = spId(SP.tunePlaylist);
  if (!id) throw new Error('Add a Name That Tune playlist link first');
  if (spTracks && spTracksFor === id) return spTracks;
  const out = [];
  // Spotify's current playlist endpoint is /items, with each song under "item" (older responses used /tracks and "track")
  let url = '/playlists/' + id + '/items?limit=50';
  for (let page = 0; url && page < 20; page++) {
    let j;
    try { j = await spApi('GET', url); }
    catch (e) { if (/sign-in|not connected|player/i.test(e.message)) throw e; throw new Error('Could not read that playlist. Use a playlist you made yourself (Spotify hides its own playlists from apps). ' + e.message); }
    for (const it of (j.items || [])) { const t = it && (it.item || it.track); if (t && t.uri && !it.is_local && !t.is_local && t.type !== 'episode' && t.is_playable !== false) out.push({ uri: t.uri, name: t.name, album: (t.album && t.album.name) || '', artist: (t.artists || []).map(a => a.name).join(', '), ms: t.duration_ms || 0 }); }
    url = j.next ? j.next.replace('https://api.spotify.com/v1', '') : null;
  }
  if (!out.length) throw new Error('That playlist has no playable songs');
  spTracks = out; spTracksFor = id; return out;
}
function freshMusic() { return { connected: false, user: '', bgPlaylist: '', tunePlaylist: '', bgPlaying: false, busy: false, error: '', tracks: 0, volume: null }; }
// Name That Frame: pictures the owner drops into theme/art/frames/. The file name is the answer.
function frameFiles() { try { return fs.readdirSync(path.join(ART, 'frames')).filter(n => /\.(jpg|jpeg|png|webp)$/i.test(n) && !n.startsWith('.')).sort(); } catch (e) { return []; } }
function freshFrame() { return { n: 0, status: 'idle', step: 8, urls: [], shown: 0, answer: '', startedAt: null, nextAt: null, total: 0 }; }
// pictures grouped by answer, in file-name order: "Golden Gate Bridge 1.jpg", "... 2.jpg" are clues 1, 2 for one answer
function frameSets() { const m = {}; for (const f of frameFiles()) { const k = frameAnswer(f); (m[k] = m[k] || []).push(f); } return m; }
function frameAdvance() { const f = S.frame; if (f.status !== 'showing' || f.shown >= f.urls.length) return; f.shown++; fx('whoosh'); }
function frameArm() {
  const f = S.frame; clearTimer('frame'); f.nextAt = null;
  if (f.status !== 'showing' || !f.step || f.shown >= f.urls.length) return;
  f.nextAt = Date.now() + f.step * 1000;
  armTimer('frame', f.nextAt, () => { frameAdvance(); frameArm(); });
}
// Quick games (emoji movies, who said it, closest guess): one screen, clues appear one at a time, host taps who got it
const QUIZ_KINDS = ['emoji', 'quote', 'guess'], GUESS_PTS = 20;
function freshQuiz() { return { kind: 'emoji', n: 0, status: 'idle', step: 8, clues: [], shown: 0, answer: '', key: '', startedAt: null, nextAt: null, total: 0, winner: null, winners: [] }; }
function quizItems(kind) { return (CONTENT.quick && CONTENT.quick[kind]) || []; }
function quizKey(kind, it) { return kind === 'guess' ? it.q : it.a; }
function quizAdvance() { const q = S.quiz; if (q.status !== 'showing' || q.shown >= q.clues.length) return; q.shown++; fx('whoosh'); }
function quizArm() {
  const q = S.quiz; clearTimer('quiz'); q.nextAt = null;
  if (q.status !== 'showing' || !q.step || q.shown >= q.clues.length) return;
  q.nextAt = Date.now() + q.step * 1000;
  armTimer('quiz', q.nextAt, () => { quizAdvance(); quizArm(); });
}
const FAST_PTS = [30, 20, 10];   // quicker answers are worth more
// a mystery song is worth 30 in the first third of its clip, 20 in the second, 10 after that
function tuneWorth() { const t = S.tune, clip = (t.clip || 15) * 1000, el = t.startedAt ? Date.now() - t.startedAt : clip; return FAST_PTS[Math.min(2, Math.max(0, Math.floor(el / (clip / 3))))]; }
function freshTune() { return { n: 0, status: 'idle', clip: 15, from: 'start', endsAt: null, startedAt: null, title: '', album: '', artist: '' }; }
function spSync() { S.sp = Object.assign(S.sp || freshMusic(), { connected: !!(SP.clientId && SP.refreshToken), user: SP.user || '', bgPlaylist: SP.bgPlaylist || '', tunePlaylist: SP.tunePlaylist || '' }); }
// run a Spotify job; state updates are broadcast when it settles
function spRun(job) {
  S.sp.busy = true; S.sp.error = '';
  Promise.resolve().then(job).catch(e => { S.sp.error = e.name === 'TimeoutError' ? 'Spotify took too long to answer - try again' : (e.message || String(e)); console.warn('[spotify] ' + S.sp.error); }).then(() => { S.sp.busy = false; commit(); });
}
let spTuneUri = '';
const BG_VOLUME = 50, VOL_STEP = 10;
let spVolAt = 0;   // when S.sp.volume was last set or read; re-read from Spotify after a quiet spell in case it was changed there
function spVolSet(v) { S.sp.volume = v; spVolAt = Date.now(); }
async function spPlayClip() {
  const tune = S.tune, dev = await spDevice();
  const track = spTracks.find(t => t.uri === spTuneUri); if (!track) throw new Error('No song selected');
  const start = tune.from === 'middle' ? Math.max(0, Math.floor(track.ms * 0.35)) : 0;
  await spApi('PUT', '/me/player/volume?volume_percent=100&device_id=' + dev).catch(() => {});
  spVolSet(100);
  await spApi('PUT', '/me/player/play?device_id=' + dev, { uris: [track.uri], position_ms: start });
  S.sp.bgPlaying = false;
  tune.status = 'playing'; tune.startedAt = Date.now(); tune.endsAt = tune.clip > 0 ? Date.now() + tune.clip * 1000 : null;
  if (tune.endsAt) armTimer('tune', tune.endsAt, () => { if (S.tune.status === 'playing') { S.tune.status = 'stopped'; spApi('PUT', '/me/player/pause').catch(() => {}); } });
}

// ------------------------------------------------------------------ state
function nextSurveyIndex() { return CONTENT.survey.findIndex(r => !S.used.survey.includes(r.id)); }
// a forbidden round = one turn for every team on the roster, cycling from whoever goes first (order/results use roster ids)
function newFbRound(firstId, duration, mult) {
  const ids = S.roster.map(r => r.id), i = Math.max(0, ids.indexOf(firstId)), order = ids.slice(i).concat(ids.slice(0, i));
  return { n: S.fbRoundsDone + 1, duration: duration || 60, multiplier: mult || 1, order, results: Object.fromEntries(order.map(x => [x, null])) };
}
// put a team on stage for its turn (the screens draw from the two stage slots); returns its slot
function fbStage(id) {
  let slot = TEAM_KEYS.find(k => S.active[k] === id);
  if (!slot) { slot = S.forbidden.team === 'A' ? 'B' : 'A'; S.active[slot] = id; }
  return slot;
}
function fbId(a, dflt) { if (a.id) return byId(a.id).id; if (a.team) return S.active[team(a)]; return dflt; }
function freshForbidden(team, duration, mult) {
  return { team: team || 'A', duration: duration || 60, mult: mult || 1, status: 'idle', startedAt: null, endsAt: null,
    card: null, resolved: [], score: 0, total: 0, applied: false };
}
function freshState() {
  return {
    rev: 0,
    phase: 'lobby',            // lobby(home) | pick | rules | survey | forbidden | lightning | roundend | scoreboard | winner
    rulesKind: 'survey',       // survey | forbidden | lightning
    game: null,                // null | 'survey' | 'forbidden'  (game chosen on the home screen)
    pick: null,                // {game, round} while the host is choosing a round (TV shows a "Round N" title card)
    roundEnd: null,            // {game: 'survey'|'forbidden'|'lightning'} when a round has ended
    fbRound: null,             // {n, duration, order:[A,B], results:{A:null|n,B:null|n}} forbidden round = one turn per team
    fbRoundsDone: 0,
    showWifi: false,           // host toggle: WiFi join QR over the TV screen
    bgShuffle: true,           // pick a different background at the start of every round
    bg: 0,                     // which background-N image the TV shows (-1 = built-in sky)
    music: false,              // built-in background loop on the TV (off by default; the host can turn it on)
    roster: freshRoster(),     // every team: {id, name, emoji, score, played}
    nextTeamId: THEME.teams.length + 1,
    active: { A: 't1', B: 't2' }, // which roster teams are on stage right now
    used: { survey: [], lightning: [], forbidden: [], tunes: [], frames: [], emoji: [], quote: [], guess: [] },
    sp: freshMusic(),          // Spotify remote-control status
    quiz: freshQuiz(),
    frame: freshFrame(),       // Name That Frame: current picture (answer shown on the TV only once revealed)
    tune: freshTune(),         // Name That Tune: current mystery song (title is only shown on the TV once revealed)
    survey: null,
    forbidden: freshForbidden(),
    lightning: null,
    fx: { id: 0, kind: null }
  };
}

let S = freshState();
try {
  const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  S = Object.assign(freshState(), saved);
  if (!Array.isArray(saved.roster) || saved.roster.length < 2) {
    S.roster = freshRoster(); S.nextTeamId = THEME.teams.length + 1; S.active = { A: 't1', B: 't2' };
    if (saved.teams) ['A', 'B'].forEach((k, i) => { if (saved.teams[k]) Object.assign(S.roster[i], { name: saved.teams[k].name, emoji: saved.teams[k].emoji, score: saved.teams[k].score || 0 }); });
  }
  delete S.teams;
  if (!S.roster.some(r => r.id === S.active.A)) S.active.A = S.roster[0].id;
  if (!S.roster.some(r => r.id === S.active.B) || S.active.B === S.active.A) S.active.B = S.roster.find(r => r.id !== S.active.A).id;
  S.used = Object.assign(freshState().used, saved.used);
  S.frame = Object.assign(freshFrame(), { step: saved.frame && saved.frame.step !== undefined ? saved.frame.step : 8, total: Object.keys(frameSets()).length });
  S.quiz = Object.assign(freshQuiz(), { step: saved.quiz && saved.quiz.step !== undefined ? saved.quiz.step : 8 });
  S.sp = freshMusic(); S.tune = Object.assign(freshTune(), saved.tune, { status: 'idle', endsAt: null });
  S.forbidden = Object.assign(freshForbidden(), saved.forbidden);
  if (S.fbRound && !(S.fbRound.order || []).every(i => S.roster.some(r => r.id === i))) S.fbRound = null;
  console.log('[state] restored from ' + STATE_FILE);
} catch (e) { /* first run */ }
spSync();

function persist() {
  try {
    const tmp = STATE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(S));
    fs.renameSync(tmp, STATE_FILE);
  } catch (e) { console.warn('[state] persist failed: ' + e.message); }
}

function bgCount() { try { return fs.readdirSync(ART).filter(n => /^background(-\d+)?\.(jpg|jpeg|png|webp)$/i.test(n)).length; } catch (e) { return 0; } }
// new round, new scenery: never the same one twice in a row
function shuffleBg() {
  const n = bgCount(); if (!S.bgShuffle || n < 1) return;
  let i = Math.floor(Math.random() * n);
  if (n > 1 && i === S.bg) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
  S.bg = i;
}
function fx(kind) { S.fx = { id: S.fx.id + 1, kind }; }
function T(slot) { return S.roster.find(r => r.id === S.active[slot]); }
function byId(id) { const r = S.roster.find(x => x.id === id); if (!r) bad('unknown team'); return r; }
function teamView(slot) { const r = T(slot); return { id: r.id, name: r.name, emoji: r.emoji, score: r.score, art: 'team-' + r.id.slice(1) }; }
function snapshot() { return JSON.stringify(Object.assign({}, S, { teams: { A: teamView('A'), B: teamView('B') }, now: Date.now(), contentVersion: CONTENT.version })); }

// -------------------------------------------------------------- utilities
function bad(msg) { const e = new Error(msg); e.status = 400; throw e; }
function team(a) { const t = a.team; if (!TEAM_KEYS.includes(t)) bad('team must be A or B'); return t; }
function int(v, d) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; }
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function markUsed(kind, id) { if (!S.used[kind].includes(id)) S.used[kind].push(id); }

// ------------------------------------------------------------- timers
const timers = {};
function armTimer(key, endsAt, fn) {
  clearTimeout(timers[key]);
  const ms = Math.max(0, endsAt - Date.now());
  timers[key] = setTimeout(() => { delete timers[key]; fn(); commit(); }, ms + 30);
}
function clearTimer(key) { clearTimeout(timers[key]); delete timers[key]; }

// -------------------------------------------------------------- forbidden
function dealCard() {
  const f = S.forbidden;
  if (!CONTENT.forbidden.length) return null;
  let pool = CONTENT.forbidden.filter(c => !S.used.forbidden.includes(c.id));
  if (!pool.length) { S.used.forbidden = []; pool = CONTENT.forbidden.filter(c => !f.card || c.id !== f.card.id); if (!pool.length) pool = CONTENT.forbidden; }
  const c = pool[Math.floor(Math.random() * pool.length)];
  markUsed('forbidden', c.id);
  return { id: c.id, word: c.word, forbidden: c.forbidden, category: c.category };
}
function fbFinish(kind) {
  const f = S.forbidden;
  if (f.status !== 'running') return;
  clearTimer('fb');
  f.status = 'done'; f.card = null;
  f.total = Math.max(0, f.score);
  T(f.team).score += f.total;
  f.applied = true;
  if (S.fbRound) S.fbRound.results[S.active[f.team]] = f.total;
  fx(kind === 'time' ? 'gong' : 'ding');
}
function fbResolve(result) {
  const f = S.forbidden;
  if (f.status !== 'running' || !f.card) return;
  if (Date.now() > f.endsAt + 50) return;
  f.resolved.push({ word: f.card.word, result });
  f.score += (result === 'got' ? 10 : result === 'buzz' ? -10 : 0) * (f.mult || 1);
  f.card = dealCard();
  fx(result === 'got' ? 'ding' : result === 'buzz' ? 'buzzer' : 'whoosh');
}

// -------------------------------------------------------------- lightning
function ltPlayer(n) { return { status: 'idle', endsAt: null, picks: Array(n).fill(null), rev: Array.from({ length: n }, () => ({ a: false, p: false })) }; }
function ltPoints(L, p, q) {
  const pick = L.players[p].picks[q];
  return pick !== null && pick >= 0 && L.questions[q].answers[pick] ? L.questions[q].answers[pick].points : 0;
}
function ltTotal(L, onlyRevealed) {
  let t = 0;
  for (let p = 0; p < 2; p++) for (let q = 0; q < L.questions.length; q++)
    if (!onlyRevealed || L.players[p].rev[q].p) t += ltPoints(L, p, q);
  return t;
}
function ltEnd(p) {
  const L = S.lightning; if (!L) return;
  const pl = L.players[p];
  if (pl.status !== 'running') return;
  clearTimer('lt' + p);
  pl.status = 'done'; fx('gong');
}
function lt(a) { if (!S.lightning) bad('no lightning round set up'); return S.lightning; }
function ltIdx(a) { const p = int(a.player, -1); if (p !== 0 && p !== 1) bad('player must be 0 or 1'); return p; }

// ---------------------------------------------------------------- reducer
function leavePhase(next) {
  if (S.forbidden.status === 'running' && next !== 'forbidden') fbFinish('early');
}

const ACTIONS = {
  // --- navigation / setup
  set_phase(a) {
    const ph = ['lobby', 'pick', 'rules', 'survey', 'forbidden', 'lightning', 'tune', 'frame', 'quiz', 'roundend', 'scoreboard', 'winner'];
    if (!ph.includes(a.phase)) bad('bad phase');
    leavePhase(a.phase);
    S.phase = a.phase;
    if (a.phase === 'winner') fx('fanfare');
  },
  show_rules(a) {
    if (!['survey', 'forbidden', 'lightning', 'tune', 'frame', 'emoji', 'quote', 'guess'].includes(a.kind)) bad('bad rules kind');
    leavePhase('rules');
    S.rulesKind = a.kind; S.phase = 'rules'; fx('whoosh');
  },
  set_team(a) { ACTIONS.team_update(Object.assign({}, a, { id: T(team(a)).id })); },
  team_update(a) {
    const r = byId(a.id);
    if (typeof a.name === 'string' && a.name.trim()) r.name = a.name.trim().slice(0, 40);
    if (typeof a.emoji === 'string' && a.emoji.trim()) r.emoji = a.emoji.trim().slice(0, 8);
  },
  team_add(a) {
    if (S.roster.length >= MAX_TEAMS) bad('at most ' + MAX_TEAMS + ' teams');
    const n = S.nextTeamId++;
    S.roster.push(newTeam('t' + n, (typeof a.name === 'string' && a.name.trim() ? a.name.trim() : 'Team ' + n).slice(0, 40), (typeof a.emoji === 'string' && a.emoji.trim() ? a.emoji.trim() : '\u2B50').slice(0, 8)));
  },
  team_remove(a) {
    const r = byId(a.id);
    if (S.roster.length <= 2) bad('need at least two teams');
    const slot = TEAM_KEYS.find(k => S.active[k] === r.id);
    if (S.forbidden.status === 'running' || S.fbRound) bad('finish the current round first');
    if (slot) {
      S.active[slot] = S.roster.find(x => x.id !== r.id && x.id !== S.active[slot === 'A' ? 'B' : 'A']).id;
    }
    S.roster = S.roster.filter(x => x.id !== r.id);
  },
  // choose which two teams are on stage
  set_matchup(a) {
    const A = byId(a.A || S.active.A).id, B = byId(a.B || S.active.B).id;
    if (A === B) bad('pick two different teams');
    if (A === S.active.A && B === S.active.B) return;
    if (S.forbidden.status === 'running' || S.fbRound) bad('finish the ' + THEME.games.forbidden.name + ' round first');
    S.active = { A, B };
    S.forbidden = freshForbidden('A', S.forbidden.duration);
    if (S.survey && !S.survey.awarded) { S.survey.control = null; S.survey.steal = false; }
    fx('whoosh');
  },
  score_adjust(a) { const r = a.id ? byId(a.id) : T(team(a)); r.score += int(a.delta, 0); },
  score_set(a) { const r = a.id ? byId(a.id) : T(team(a)); r.score = int(a.score, 0); },
  set_music(a) { S.music = !!a.on; },
  // --- spotify remote control
  sp_config(a) {
    if (typeof a.bgPlaylist === 'string') SP.bgPlaylist = a.bgPlaylist.trim().slice(0, 300);
    if (typeof a.tunePlaylist === 'string') { SP.tunePlaylist = a.tunePlaylist.trim().slice(0, 300); spTracks = null; }
    spSave(); spSync();
  },
  sp_check() { spRun(async () => { const me = await spApi('GET', '/me'); SP.user = (me && (me.display_name || me.id)) || ''; spSave(); spSync(); await spDevice(); if (spId(SP.tunePlaylist)) S.sp.tracks = (await spLoadTracks()).length; }); },
  sp_bg_play() {
    spRun(async () => {
      const id = spId(SP.bgPlaylist); if (!id) throw new Error('Add a background playlist link first');
      const dev = await spDevice();
      clearTimer('tune'); if (S.tune.status === 'playing') S.tune.status = 'stopped';
      await spApi('PUT', '/me/player/shuffle?state=true&device_id=' + dev).catch(() => {});
      // background music sits at half volume; mystery songs go back to full
      await spApi('PUT', '/me/player/volume?volume_percent=' + BG_VOLUME + '&device_id=' + dev).catch(() => {});
      await spApi('PUT', '/me/player/play?device_id=' + dev, { context_uri: 'spotify:playlist:' + id });
      await spApi('PUT', '/me/player/volume?volume_percent=' + BG_VOLUME + '&device_id=' + dev).catch(() => {});
      spVolSet(BG_VOLUME);
      S.sp.bgPlaying = true;
    });
  },
  sp_pause() { spRun(async () => { clearTimer('tune'); if (S.tune.status === 'playing') S.tune.status = 'stopped'; await spApi('PUT', '/me/player/pause').catch(e => { if (!/restriction/i.test(e.message)) throw e; }); S.sp.bgPlaying = false; }); },
  sp_skip() { spRun(async () => { await spApi('POST', '/me/player/next'); }); },
  sp_volume(a) { const v = Math.max(0, Math.min(100, int(a.v, 50))); spRun(async () => { await spApi('PUT', '/me/player/volume?volume_percent=' + v); spVolSet(v); }); },
  // host's volume down/up: one step from the current level (taken from Spotify first if we don't know it, or haven't touched it in a while)
  sp_volume_step(a) {
    const d = int(a.d, 1) < 0 ? -VOL_STEP : VOL_STEP;
    spRun(async () => {
      if (typeof S.sp.volume !== 'number' || Date.now() - spVolAt > 60000) {
        const p = await spApi('GET', '/me/player');
        spVolSet(p && p.device && typeof p.device.volume_percent === 'number' ? p.device.volume_percent : BG_VOLUME);
      }
      spVolSet(Math.max(0, Math.min(100, S.sp.volume + d)));
      try { await spApi('PUT', '/me/player/volume?volume_percent=' + S.sp.volume); } catch (e) { S.sp.volume = null; throw e; }
    });
  },
  quiz_open(a) {
    const kind = QUIZ_KINDS.includes(a.kind) ? a.kind : S.quiz.kind;
    leavePhase('quiz'); clearTimer('quiz'); S.game = null; S.pick = null; S.roundEnd = null;
    if (kind !== S.quiz.kind || S.quiz.status === 'alldone') S.quiz = Object.assign(freshQuiz(), { kind, step: S.quiz.step });
    S.quiz.total = quizItems(kind).length; S.phase = 'quiz'; shuffleBg(); fx('whoosh');
  },
  quiz_settings(a) { S.quiz.step = Math.max(0, Math.min(60, int(a.step, 8))); if (S.quiz.status === 'showing') quizArm(); },
  quiz_next() {
    const kind = S.quiz.kind, all = quizItems(kind); if (!all.length) bad('no questions loaded for this game');
    const pool = all.filter(it => !S.used[kind].includes(quizKey(kind, it)));
    if (!pool.length) { clearTimer('quiz'); S.quiz = Object.assign(S.quiz, { status: 'alldone', clues: [], shown: 0, answer: '', key: '', nextAt: null, winner: null, winners: [], total: all.length }); S.phase = 'quiz'; fx('fireworks'); return; }
    const it = pool[Math.floor(Math.random() * pool.length)], key = quizKey(kind, it);
    S.used[kind].push(key);
    S.quiz = Object.assign(S.quiz, { n: S.quiz.n + 1, status: 'showing', clues: it.c, shown: 1, answer: it.a, key, startedAt: Date.now(), winner: null, winners: [], total: all.length });
    S.phase = 'quiz'; quizArm(); fx('whoosh');
  },
  quiz_clue() { if (S.quiz.status !== 'showing') bad('no question running'); quizAdvance(); quizArm(); },
  // one tap: the team is awarded what the question is worth right now and the answer is revealed.
  // Closest Guess is a flat 20, and a tie can be given to more than one team.
  quiz_win(a) {
    const q = S.quiz, r = byId(a.id), guess = q.kind === 'guess';
    if (!(q.status === 'showing' || (guess && q.status === 'revealed'))) bad('no question running');
    if (q.winners.some(w => w.id === r.id)) bad('that team already scored this one');
    if (!guess && q.winners.length) bad('already scored');
    const pts = guess ? GUESS_PTS : FAST_PTS[Math.min(FAST_PTS.length - 1, Math.max(0, q.shown - 1))];
    r.score += pts; q.winner = { id: r.id, name: r.name, emoji: r.emoji, pts }; q.winners.push(q.winner);
    if (q.status === 'showing') ACTIONS.quiz_reveal();
    fx('fireworks');
  },
  quiz_reveal() { if (!S.quiz.clues.length) bad('no question yet'); clearTimer('quiz'); S.quiz.status = 'revealed'; S.quiz.shown = S.quiz.clues.length; S.quiz.nextAt = null; fx('ding'); },
  frame_open() { leavePhase('frame'); S.game = null; S.pick = null; S.roundEnd = null; S.frame.total = Object.keys(frameSets()).length; S.phase = 'frame'; shuffleBg(); fx('whoosh'); },
  frame_settings(a) { S.frame.step = Math.max(0, Math.min(60, int(a.step, 8))); if (S.frame.status === 'showing') frameArm(); },
  // one round = one answer; its pictures appear one at a time as extra clues
  frame_next() {
    const sets = frameSets(), all = Object.keys(sets); if (!all.length) bad('No pictures yet - add some to theme/art/frames/ and redeploy');
    let pool = all.filter(k => !S.used.frames.includes(k));
    if (!pool.length) { clearTimer('frame'); S.frame = Object.assign(S.frame, { winner: null, status: 'alldone', answer: null, urls: [], shown: 0, startedAt: 0, nextAt: 0, total: all.length }); S.phase = 'frame'; fx('fireworks'); return; }
    const k = pool[Math.floor(Math.random() * pool.length)];
    S.used.frames.push(k);
    S.frame = Object.assign(S.frame, { winner: null, n: S.frame.n + 1, status: 'showing', answer: k, urls: sets[k].map(f => '/art/frames/' + encodeURIComponent(f)), shown: 1, startedAt: Date.now(), total: all.length });
    S.phase = 'frame'; frameArm(); fx('whoosh');
  },
  frame_clue() { if (S.frame.status !== 'showing') bad('no picture round running'); frameAdvance(); if (S.frame.status === 'showing') frameArm(); },
  // one tap: the team that got it is awarded what the round is worth right now, and the answer is revealed
  frame_win(a) {
    const f = S.frame; if (f.status !== 'showing') bad('no picture round running');
    const r = byId(a.id), pts = FAST_PTS[Math.min(FAST_PTS.length - 1, Math.max(0, f.shown - 1))];
    r.score += pts; f.winner = { id: r.id, name: r.name, emoji: r.emoji, pts };
    ACTIONS.frame_reveal(); fx('fireworks');
  },
  frame_reveal() { if (!S.frame.urls.length) bad('no picture yet'); clearTimer('frame'); S.frame.status = 'revealed'; S.frame.shown = S.frame.urls.length; S.frame.nextAt = null; fx('ding'); },
  tune_open() { leavePhase('tune'); S.game = null; S.pick = null; S.roundEnd = null; S.phase = 'tune'; shuffleBg(); fx('whoosh'); },
  tune_settings(a) {
    if (a.clip !== undefined) S.tune.clip = Math.max(0, Math.min(120, int(a.clip, 15)));
    if (a.from === 'start' || a.from === 'middle') S.tune.from = a.from;
  },
  tune_next() {
    spRun(async () => {
      const all = await spLoadTracks(); S.sp.tracks = all.length;
      let pool = all.filter(t => !S.used.tunes.includes(t.uri));
      if (!pool.length) { S.used.tunes = []; pool = all; }
      const t = pool[Math.floor(Math.random() * pool.length)];
      S.used.tunes.push(t.uri); spTuneUri = t.uri;
      S.tune = Object.assign(S.tune, { winner: null, n: S.tune.n + 1, title: t.name, album: t.album, artist: t.artist, status: 'idle' });
      S.phase = 'tune';
      await spPlayClip();
    });
  },
  tune_replay() { spRun(async () => { if (!spTuneUri) throw new Error('Play a song first'); await spLoadTracks(); const was = S.tune.status; await spPlayClip(); if (was === 'revealed') S.tune.status = 'revealed'; }); },
  tune_stop() { spRun(async () => { clearTimer('tune'); if (S.tune.status === 'playing') S.tune.status = 'stopped'; await spApi('PUT', '/me/player/pause').catch(e => { if (!/restriction/i.test(e.message)) throw e; }); }); },
  tune_win(a) {
    const t = S.tune; if (!t.title || t.status === 'revealed' || t.status === 'idle') bad('no mystery song playing');
    const r = byId(a.id), pts = tuneWorth();
    r.score += pts; t.winner = { id: r.id, name: r.name, emoji: r.emoji, pts };
    t.status = 'revealed'; fx('fireworks');
  },
  tune_reveal() { if (!S.tune.title) bad('no song yet'); S.tune.status = 'revealed'; fx('ding'); },
  // Name That Tune: the host plays songs from their own music app and awards points here
  tune_award(a) { byId(a.id).score += Math.max(0, Math.min(100, int(a.points, 10))); fx('ding'); },
  set_wifi(a) { S.showWifi = !!a.on; if (S.showWifi) fx('whoosh'); },
  set_bg(a) { S.bg = Math.max(-1, Math.min(20, int(a.i, 0))); S.bgShuffle = false; },
  set_bg_shuffle(a) { S.bgShuffle = a.on !== false; if (S.bgShuffle) shuffleBg(); },
  reset_used(a) {
    const k = a.which;
    if (k && S.used[k]) S.used[k] = [];
    else S.used = { survey: [], lightning: [], forbidden: [], tunes: [], frames: [], emoji: [], quote: [], guess: [] };
    if (!k || k === 'forbidden') S.fbRoundsDone = 0;
    if ((!k || k === 'frames') && S.frame.status === 'alldone') S.frame.status = 'idle';
    if ((!k || k === S.quiz.kind) && S.quiz.status === 'alldone') S.quiz.status = 'idle';
    // a reset also clears the survey round that was on the board, so the host starts clean at round 1
    if (!k || k === 'survey') {
      S.survey = null;
      if (S.phase === 'survey' || (S.phase === 'pick' && S.game === 'survey')) { S.phase = 'pick'; S.game = 'survey'; S.pick = { game: 'survey', round: nextSurveyIndex() >= 0 ? nextSurveyIndex() + 1 : null }; }
    }
  },
  new_game() {
    clearTimer('fb'); clearTimer('lt0'); clearTimer('lt1');
    for (const r of S.roster) { r.score = 0; r.played = 0; }
    S.phase = 'lobby'; S.survey = null; S.lightning = null;
    S.game = null; S.pick = null; S.roundEnd = null; S.fbRound = null; S.fbRoundsDone = 0;
    S.forbidden = freshForbidden();
  },
  // re-read the theme folder mid-party; a broken file is refused and the current content stays in play
  reload_content() {
    const r = loadTheme(THEME_DIR, 'theme');
    if (r.problems.length) bad('Content files not reloaded. Fix ' + (r.problems.length === 1 ? 'this' : 'these') + ' first:\n\n' + r.problems.slice(0, 6).join('\n') + (r.problems.length > 6 ? '\n... and ' + (r.problems.length - 6) + ' more' : ''));
    useTheme(r);
  },
  // clean slate for the night: scores, rounds played and every used question, card and song.
  // Teams, playlists, WiFi and backgrounds are kept.
  party_start() {
    ACTIONS.new_game();
    S.used = { survey: [], lightning: [], forbidden: [], tunes: [], frames: [], emoji: [], quote: [], guess: [] };
    S.tune = Object.assign(freshTune(), { clip: S.tune.clip, from: S.tune.from });
    clearTimer('quiz'); S.quiz = Object.assign(freshQuiz(), { step: S.quiz.step });
    clearTimer('frame'); S.frame = Object.assign(freshFrame(), { step: S.frame.step, total: Object.keys(frameSets()).length });
    S.showWifi = false; shuffleBg(); fx('fanfare');
  },
  go_home() { shuffleBg(); leavePhase('lobby'); S.phase = 'lobby'; S.game = null; S.pick = null; S.roundEnd = null; fx('whoosh'); },
  choose_game(a) {
    if (!['survey', 'forbidden'].includes(a.game)) bad('game must be survey or forbidden');
    leavePhase('pick');
    S.game = a.game; S.roundEnd = null; S.phase = 'pick';
    if (a.game === 'survey' && S.survey && (S.survey.counted || S.survey.awarded)) S.survey = null;   // a finished round leaves the board
    const round = a.game === 'survey' ? (nextSurveyIndex() >= 0 ? nextSurveyIndex() + 1 : null) : S.fbRoundsDone + 1;
    S.pick = { game: a.game, round }; fx('whoosh');
  },
  next_round(a) { ACTIONS.choose_game(a); },
  end_round(a) {
    leavePhase('roundend');
    const g = ['survey', 'forbidden', 'lightning'].includes(a.game) ? a.game : (S.phase === 'lightning' ? 'lightning' : (S.game || 'survey'));
    S.roundEnd = { game: g }; S.phase = 'roundend'; fx('whoosh');
  },
  fx(a) {
    if (!['ding', 'buzzer', 'strike', 'fireworks', 'thud', 'gong', 'fanfare', 'whoosh', 'steal', 'double'].includes(a.kind)) bad('bad fx');
    fx(a.kind);
  },

  // --- survey
  survey_next(a) {
    const i = nextSurveyIndex(); if (i < 0) bad('no unplayed survey rounds left');
    ACTIONS.survey_pick({ id: CONTENT.survey[i].id, multiplier: a.multiplier });
  },
  survey_pick(a) {
    const r = CONTENT.survey.find(x => x.id === a.id);
    if (!r) bad('unknown survey round');
    leavePhase('survey');
    const m = Math.min(3, Math.max(1, int(a.multiplier, 1)));
    S.game = 'survey'; S.pick = null; S.roundEnd = null;
    S.survey = { roundId: r.id, round: CONTENT.survey.indexOf(r) + 1, question: r.question, multiplier: m, strikes: 0, bank: 0, awarded: null, control: null, steal: false, showQuestion: true,
      startedAt: Date.now(), answers: r.answers.map(x => ({ text: x.text, points: x.points, revealed: false })) };
    markUsed('survey', r.id);
    shuffleBg();
    S.phase = 'survey'; fx(m > 1 ? 'double' : 'whoosh');
  },
  survey_multiplier(a) {
    const v = S.survey; if (!v) bad('no survey round');
    v.multiplier = Math.min(3, Math.max(1, int(a.multiplier, 1)));
    if (!v.awarded) v.bank = v.answers.reduce((s, x) => s + (x.revealed && !x.silent ? x.points * v.multiplier : 0), 0);
  },
  survey_reveal(a) {
    const v = S.survey; if (!v) bad('no survey round');
    const x = v.answers[int(a.i, -1)]; if (!x) bad('bad answer index');
    if (x.revealed) return;
    x.revealed = true;
    if (v.awarded) x.silent = true; else v.bank += x.points * v.multiplier;
    fx('ding');
  },
  survey_hide(a) {
    const v = S.survey; if (!v) bad('no survey round');
    const x = v.answers[int(a.i, -1)]; if (!x) bad('bad answer index');
    if (!x.revealed) return;
    if (!x.silent && !v.awarded) v.bank -= x.points * v.multiplier;
    x.revealed = false; delete x.silent;
  },
  survey_reveal_all() {
    const v = S.survey; if (!v) bad('no survey round');
    v.answers.forEach(x => { if (!x.revealed) { x.revealed = true; x.silent = true; } });
    fx('whoosh');
  },
  survey_strike() { const v = S.survey; if (!v) bad('no survey round'); v.strikes = Math.min(3, v.strikes + 1); fx('strike'); },
  survey_buzz() { if (!S.survey) bad('no survey round'); fx('buzzer'); },
  survey_clear_strikes() { const v = S.survey; if (!v) bad('no survey round'); v.strikes = 0; },
  survey_toggle_question(a) { const v = S.survey; if (!v) bad('no survey round'); v.showQuestion = typeof a.show === 'boolean' ? a.show : !v.showQuestion; },
  // The host is the referee: these two only drive what the TV shows.
  survey_control(a) {
    const v = S.survey; if (!v) bad('no survey round');
    v.control = a.team === null || a.team === undefined ? null : team(a); v.steal = false;
  },
  survey_steal() {
    const v = S.survey; if (!v) bad('no survey round');
    if (!v.control) bad('mark which team is in control first');
    if (v.steal) return;
    v.control = v.control === 'A' ? 'B' : 'A'; v.steal = true; fx('steal');
  },
  survey_award(a) {
    const v = S.survey; if (!v) bad('no survey round');
    const t = team(a);
    if (v.awarded) bad('bank already awarded');
    T(t).score += v.bank; v.awarded = t; v.awardedId = T(t).id; v.awardedName = T(t).name; v.awardedAmount = v.bank; fx('fireworks');
  },
  survey_undo_award() {
    const v = S.survey; if (!v || !v.awarded) bad('nothing to undo');
    const r = S.roster.find(x => x.id === v.awardedId); if (r) r.score -= v.awardedAmount || 0;
    v.awarded = null; delete v.awardedAmount; delete v.awardedId; delete v.awardedName;
  },
  survey_end() {
    const v = S.survey;
    if (v && !v.counted) { v.counted = true; TEAM_KEYS.forEach(k => { T(k).played++; }); }
    ACTIONS.end_round({ game: 'survey' });
  },

  // --- forbidden words
  fb_setup(a) {
    if (S.forbidden.status === 'running') bad('turn in progress');
    const t = a.team ? team(a) : S.forbidden.team;
    const d = Number(a.duration) || S.forbidden.duration;
    S.forbidden = freshForbidden(t, d);
    S.phase = 'forbidden';
  },
  fb_round_start(a) {
    if (S.forbidden.status === 'running') bad('turn in progress');
    const id = fbId(a, S.roster[0].id);
    const d = Number(a.duration) || 60;
    const m = Math.min(3, Math.max(1, int(a.multiplier, 1)));
    S.fbRound = newFbRound(id, d, m);
    const t = fbStage(id);
    S.forbidden = freshForbidden(t, d, m);
    shuffleBg();
    S.game = 'forbidden'; S.pick = null; S.roundEnd = null; S.phase = 'forbidden'; fx(m > 1 ? 'double' : 'whoosh');
  },
  fb_round_end() {
    fbFinish('early');
    if (S.fbRound) { S.fbRoundsDone++; S.fbRound = null; S.roster.forEach(r => { r.played++; }); }
    S.game = 'forbidden'; S.roundEnd = { game: 'forbidden' }; S.phase = 'roundend'; fx('whoosh');
  },
  fb_start(a) {
    if (S.forbidden.status === 'running') bad('turn already running');
    if (!CONTENT.forbidden.length) bad('no forbidden cards loaded');
    if (S.fbRound && !a.team && !a.id) a.id = S.fbRound.order.find(t => S.fbRound.results[t] === null) || S.fbRound.order[0];
    const id = fbId(a, S.active[S.forbidden.team]), t = fbStage(id);
    const d = Math.min(600, Math.max(0.5, Number(a.duration) || (S.fbRound && S.fbRound.duration) || S.forbidden.duration || 60));
    if (!S.fbRound) S.fbRound = newFbRound(id, d);
    S.game = 'forbidden'; S.pick = null; S.roundEnd = null;
    S.forbidden = freshForbidden(t, d, S.fbRound.multiplier);
    const f = S.forbidden;
    f.status = 'running'; f.startedAt = Date.now(); f.endsAt = f.startedAt + d * 1000;
    f.card = dealCard();
    S.phase = 'forbidden';
    armTimer('fb', f.endsAt, () => fbFinish('time'));
    fx('whoosh');
  },
  fb_got() { fbResolve('got'); },
  fb_buzz() { fbResolve('buzz'); },
  fb_skip() { fbResolve('skip'); },
  fb_end() { fbFinish('early'); },

  // --- lightning round
  lt_setup(a) {
    let t;
    if (a.id) {       // any roster team can play; bring it on stage if it isn't already
      const r = byId(a.id);
      if (S.active.B === r.id) t = 'B';
      else {
        if (S.active.A !== r.id) {
          if (S.forbidden.status === 'running' || S.fbRound) bad('finish the ' + THEME.games.forbidden.name + ' round first');
          S.active.A = r.id; S.forbidden = freshForbidden('A', S.forbidden.duration);
        }
        t = 'A';
      }
    } else t = team(a);
    if (!CONTENT.lightning.length) bad('no lightning questions loaded');
    clearTimer('lt0'); clearTimer('lt1');
    let pool = CONTENT.lightning.filter(q => !S.used.lightning.includes(q.id));
    if (pool.length < 5) { S.used.lightning = []; pool = CONTENT.lightning.slice(); }
    const qs = shuffle(pool).slice(0, 5);
    qs.forEach(q => markUsed('lightning', q.id));
    const n = qs.length;
    leavePhase('lightning');
    S.lightning = { team: t, teamId: T(t).id, questions: qs.map(q => ({ id: q.id, question: q.question, answers: q.answers })),
      durations: LT_DURATIONS.slice(), threshold: LT_THRESHOLD, bonusAmount: LT_BONUS, active: 0,
      players: [ltPlayer(n), ltPlayer(n)], applied: false, total: null, bonus: 0 };
    shuffleBg();
    S.phase = 'lightning'; fx('whoosh');
  },
  lt_start(a) {
    const L = lt(a), p = ltIdx(a);
    if (L.players[p].status === 'running') return;
    const other = L.players[1 - p]; if (other.status === 'running') ltEnd(1 - p);
    const d = Math.min(300, Math.max(0.5, Number(a.duration) || L.durations[p]));
    const pl = L.players[p];
    pl.status = 'running'; pl.endsAt = Date.now() + d * 1000; pl.dur = d; L.active = p;
    armTimer('lt' + p, pl.endsAt, () => ltEnd(p));
    fx('whoosh');
  },
  lt_stop(a) { lt(a); ltEnd(ltIdx(a)); },
  lt_pick(a) {
    const L = lt(a), p = ltIdx(a);
    const q = int(a.q, -1); if (q < 0 || q >= L.questions.length) bad('bad question index');
    const pick = int(a.pick, null);
    if (pick === null) bad('bad pick');
    if (pick >= L.questions[q].answers.length || pick < -2) bad('bad pick');
    if (pick === -2 && p === 0) bad('duplicate only applies to player 2');
    if (L.players[p].rev[q].a) bad('already revealed');
    L.players[p].picks[q] = pick;
    if (pick === -2) fx('buzzer');
  },
  lt_clear_pick(a) { const L = lt(a), p = ltIdx(a), q = int(a.q, -1); if (L.players[p].picks[q] === undefined) bad('bad q'); L.players[p].picks[q] = null; },
  lt_reveal_step(a) {
    const L = lt(a), p = ltIdx(a), pl = L.players[p];
    for (let q = 0; q < L.questions.length; q++) {
      const r = pl.rev[q];
      if (!r.a) { r.a = true; fx('whoosh'); return; }
      if (!r.p) { r.p = true; fx(ltPoints(L, p, q) > 0 ? 'ding' : 'thud'); return; }
    }
  },
  lt_bank() {
    const L = lt();
    if (L.applied) bad('already banked');
    for (const pl of L.players) pl.rev.forEach(r => { r.a = true; r.p = true; });
    L.total = ltTotal(L, false);
    L.bonus = L.total >= L.threshold ? L.bonusAmount : 0;
    byId(L.teamId || T(L.team).id).score += L.total + L.bonus;
    L.applied = true;
    fx(L.bonus ? 'fireworks' : 'ding');
  },
  lt_unbank() {
    const L = lt();
    if (!L.applied) bad('not banked');
    byId(L.teamId || T(L.team).id).score -= L.total + L.bonus; L.applied = false; L.total = null; L.bonus = 0;
  }
};

function commit() { S.rev++; persist(); broadcast(); }

// ------------------------------------------------------------------- SSE
const clients = new Set();
function broadcast() {
  const msg = 'data: ' + snapshot() + '\n\n';
  for (const res of clients) { try { res.write(msg); } catch (e) { clients.delete(res); } }
}
setInterval(() => { for (const res of clients) { try { res.write(': keepalive\n\n'); } catch (e) { clients.delete(res); } } }, 20000).unref();

// ----------------------------------------------------------------- HTTP
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

function send(res, code, body, headers) {
  res.writeHead(code, Object.assign({ 'Cache-Control': 'no-store' }, headers));
  res.end(body);
}
function sendJson(res, code, obj) { send(res, code, JSON.stringify(obj), { 'Content-Type': 'application/json' }); }

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  if (p === '/api/state' && req.method === 'GET') return send(res, 200, snapshot(), { 'Content-Type': 'application/json' });

  // one-time sign-in hand-off from spotify-login.js (run on the Mac)
  if (p === '/api/spotify/token' && req.method === 'POST') {
    let body = '';
    req.on('data', d => { body += d; if (body.length > 1e4) req.destroy(); });
    req.on('end', () => {
      try {
        const j = JSON.parse(body || '{}');
        if (!j.clientId || !j.refreshToken) return sendJson(res, 400, { ok: false, error: 'clientId and refreshToken required' });
        SP.clientId = String(j.clientId); SP.refreshToken = String(j.refreshToken); SP.user = String(j.user || ''); spAccess = { token: '', exp: 0 };
        spSave(); spSync(); commit();
        sendJson(res, 200, { ok: true });
      } catch (e) { sendJson(res, 400, { ok: false, error: 'invalid JSON' }); }
    });
    return;
  }
  if (p === '/api/config' && req.method === 'GET') return sendJson(res, 200, { publicUrl: PUBLIC_URL, wifi: wifi() });

  // the theme's words for the pages (loaded by every page before common.js)
  if (p === '/theme.js' && req.method === 'GET') return send(res, 200, 'window.KC_THEME = ' + JSON.stringify(publicTheme()) + ';\n', { 'Content-Type': MIME['.js'] });

  if (p === '/api/art' && req.method === 'GET') {
    const out = {};
    let files = [];
    try { files = fs.readdirSync(ART); } catch (e) { /* none */ }
    const url = n => '/art/' + n + '?v=' + Math.floor(fs.statSync(path.join(ART, n)).mtimeMs);
    for (const slot of ART_SLOTS) {
      const f = files.find(n => new RegExp('^' + slot + '\\.(jpg|jpeg|png|webp)$', 'i').test(n));
      if (f) out[slot] = url(f);
    }
    out.backgrounds = files.filter(n => /^background(-\d+)?\.(jpg|jpeg|png|webp)$/i.test(n)).sort().map(url);
    const mf = files.find(n => /^music\.(mp3|m4a|ogg|wav)$/i.test(n));
    if (mf) out.music = url(mf);
    for (const n of files) { const m = /^(team-\d+)\.(jpg|jpeg|png|webp)$/i.exec(n); if (m) out[m[1].toLowerCase()] = url(n); }
    return sendJson(res, 200, out);
  }

  if (p === '/api/content' && req.method === 'GET') {
    return sendJson(res, 200, {
      version: CONTENT.version,
      survey: CONTENT.survey.map(r => ({ id: r.id, question: r.question, answers: r.answers.map(a => ({ text: a.text, points: a.points })) })),
      lightning: CONTENT.lightning.length, forbidden: CONTENT.forbidden.length,
      emoji: quizItems('emoji').length, quote: quizItems('quote').length, guess: quizItems('guess').length
    });
  }

  if (p === '/api/events' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\ndata: ' + snapshot() + '\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  if (p === '/api/action' && req.method === 'POST') {
    let body = '';
    req.on('data', d => { body += d; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      let a;
      try { a = JSON.parse(body || '{}'); } catch (e) { return sendJson(res, 400, { ok: false, error: 'invalid JSON' }); }
      const fn = a && Object.prototype.hasOwnProperty.call(ACTIONS, a.type) ? ACTIONS[a.type] : null;
      if (!fn) return sendJson(res, 400, { ok: false, error: 'unknown action type' });
      const phaseBefore = S.phase;
      try { fn(a); } catch (e) { return sendJson(res, e.status || 500, { ok: false, error: e.message }); }
      // leaving Name That Tune stops the mystery song (background music the host started is left alone)
      if (phaseBefore === 'frame' && S.phase !== 'frame') { clearTimer('frame'); S.frame.nextAt = null; }
      if (phaseBefore === 'quiz' && S.phase !== 'quiz') { clearTimer('quiz'); S.quiz.nextAt = null; }
      if (phaseBefore === 'tune' && S.phase !== 'tune') {
        clearTimer('tune');
        if (S.tune.status === 'playing') S.tune.status = 'stopped';
        if (!S.sp.bgPlaying && SP.refreshToken) spApi('PUT', '/me/player/pause').catch(() => {});
      }
      commit();
      sendJson(res, 200, { ok: true, rev: S.rev });
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  let rel;
  try { rel = decodeURIComponent(p); } catch (e) { return send(res, 400, 'Bad request'); }
  if (rel.endsWith('/')) rel += 'index.html';
  // /art/... is the theme's pictures and music; everything else is the app itself
  let base = PUB;
  if (rel.startsWith('/art/')) { base = ART; rel = rel.slice('/art'.length); }
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    send(res, 200, buf, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  });
});

// re-arm timers after a restart
if (S.forbidden.status === 'running') {
  if (S.forbidden.endsAt <= Date.now()) fbFinish('time'); else armTimer('fb', S.forbidden.endsAt, () => fbFinish('time'));
}
if (S.lightning) S.lightning.players.forEach((pl, i) => {
  if (pl.status === 'running') { if (pl.endsAt <= Date.now()) pl.status = 'done'; else armTimer('lt' + i, pl.endsAt, () => ltEnd(i)); }
});
server.listen(PORT, '0.0.0.0', () => console.log(THEME.title + ' on http://localhost:' + PORT));

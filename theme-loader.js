'use strict';
// Loads and checks the theme folder: everything that makes a game night about one subject
// (title, team names, game names and rules, questions, pictures, playlists). The code stays the
// same for every theme. See theme/README.md for what each file holds.
const fs = require('fs');
const path = require('path');

const GAME_KINDS = ['survey', 'forbidden', 'lightning', 'tune', 'frame', 'emoji', 'quote', 'guess'];
const NO_TAGLINE = ['lightning'];                       // games whose tagline is never shown
const ITEM_WORDS = { emoji: ['item'], frame: ['item', 'items'] };
const FILES = ['theme.json', 'survey.json', 'forbidden.json', 'quick.json'];
const MAX_TEAMS = 8;
const IMG = /\.(jpg|jpeg|png|webp)$/i;

// Answers in file names: "Golden Gate Bridge 1.jpg" and "Golden Gate Bridge 2.jpg" are clues 1 and 2 for "Golden Gate Bridge"
function frameAnswer(file) { return file.replace(/\.[^.]+$/, '').replace(/^\d+[\s._-]+/, '').replace(/[\s._-]*\(?\d+\)?$/, '').replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim() || file; }
function listDir(dir) { try { return fs.readdirSync(dir).filter(n => !n.startsWith('.')).sort(); } catch (e) { return []; } }

// Returns { problems: [...], warnings: [...], theme, content, art }. Anything in problems means the
// theme can't be used; the caller decides whether that stops the server or just refuses a reload.
function loadTheme(dir, label) {
  label = label || path.basename(dir);
  const problems = [], warnings = [];
  const raw = {};

  if (!fs.existsSync(dir)) {
    problems.push('The theme folder ' + label + '/ does not exist.');
    return { problems, warnings };
  }
  for (const f of FILES) {
    const file = path.join(dir, f), shown = label + '/' + f;
    if (!fs.existsSync(file)) {
      const ex = fs.existsSync(file + '.example');
      problems.push(shown + ' is missing.\n' + (ex ? '    Start from the example:  cp ' + shown + '.example ' + shown : '    (' + shown + '.example is missing too; get it back from git.)'));
      continue;
    }
    try { raw[f] = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) { problems.push(shown + ' is not valid JSON: ' + e.message); }
  }

  // tiny schema checker: each problem names the file and the exact place inside it
  function checker(f) {
    const where = p => label + '/' + f + ' -> ' + p;
    const c = {
      bad: (p, msg) => { problems.push(where(p) + ': ' + msg); return false; },
      warn: (p, msg) => { warnings.push(where(p) + ': ' + msg); },
      text: (v, p) => (typeof v === 'string' && v.trim() ? true : c.bad(p, v === undefined ? 'is missing (expected some text)' : 'must be some text, not ' + JSON.stringify(v))),
      num: (v, p) => (typeof v === 'number' && Number.isFinite(v) ? true : c.bad(p, v === undefined ? 'is missing (expected a number)' : 'must be a number, not ' + JSON.stringify(v))),
      obj: (v, p) => (v && typeof v === 'object' && !Array.isArray(v) ? true : c.bad(p, v === undefined ? 'is missing (expected { ... })' : 'must be an object { ... }')),
      list: (v, p, min, what) => {
        if (!Array.isArray(v)) return c.bad(p, v === undefined ? 'is missing (expected a list [ ... ] of ' + what + ')' : 'must be a list [ ... ] of ' + what);
        if (v.length < (min || 0)) return c.bad(p, 'needs at least ' + min + ' ' + what + ' (has ' + v.length + ')');
        return true;
      },
      texts: (v, p, min, what) => c.list(v, p, min, what) && v.every((x, i) => c.text(x, p + '[' + i + ']')),
      // ids are how played rounds are remembered, so two entries can't share one
      unique: (items, keyOf, p, nameOf, asWarning) => {
        const seen = new Map();
        items.forEach((it, i) => {
          const k = keyOf(it); if (k === undefined || k === null || k === '') return;
          if (seen.has(k)) (asWarning ? c.warn : c.bad)(p + '[' + i + ']', nameOf + ' ' + JSON.stringify(k) + ' is used twice (also at ' + p + '[' + seen.get(k) + '])' + (asWarning ? '; playing one marks both as played' : ''));
          else seen.set(k, i);
        });
      }
    };
    return c;
  }
  const tag = (it, i) => '[' + i + ']' + (it && it.id ? ' (id ' + JSON.stringify(it.id) + ')' : '');

  // ---- theme.json: the words on screen
  let theme = null;
  if (raw['theme.json'] !== undefined) {
    const t = raw['theme.json'], c = checker('theme.json');
    if (c.obj(t, '(top level)')) {
      ['title', 'tagline', 'showTitle', 'showSubtitle', 'winnerLabel'].forEach(k => c.text(t[k], k));
      if (c.list(t.teams, 'teams', 2, 'teams')) {
        if (t.teams.length > MAX_TEAMS) c.bad('teams', 'at most ' + MAX_TEAMS + ' teams (has ' + t.teams.length + ')');
        t.teams.forEach((tm, i) => { if (c.obj(tm, 'teams[' + i + ']')) { c.text(tm.name, 'teams[' + i + '].name'); c.text(tm.emoji, 'teams[' + i + '].emoji'); } });
      }
      if (c.obj(t.games, 'games')) {
        for (const k of GAME_KINDS) {
          const g = t.games[k], p = 'games.' + k;
          if (!c.obj(g, p)) continue;
          c.text(g.name, p + '.name'); c.text(g.icon, p + '.icon');
          if (!NO_TAGLINE.includes(k)) c.text(g.tagline, p + '.tagline');
          (ITEM_WORDS[k] || []).forEach(w => c.text(g[w], p + '.' + w));
          c.texts(g.rules, p + '.rules', 1, 'sentences');
        }
        Object.keys(t.games).filter(k => !GAME_KINDS.includes(k)).forEach(k => c.warn('games.' + k, 'is not a game this version knows (expected one of ' + GAME_KINDS.join(', ') + '); ignored'));
      }
      // the venue's WiFi, shown as a join-the-WiFi QR code on the TV when the host asks
      if (t.wifi !== undefined && c.obj(t.wifi, 'wifi')) {
        if (typeof t.wifi.ssid !== 'string') c.bad('wifi.ssid', t.wifi.ssid === undefined ? 'is missing (expected the network name, or "" to turn the WiFi QR off)' : 'must be the network name, or "" to turn the WiFi QR off');
        if (t.wifi.password !== undefined && typeof t.wifi.password !== 'string') c.bad('wifi.password', 'must be some text, or "" for an open network');
      }
      if (t.spotify !== undefined && c.obj(t.spotify, 'spotify')) {
        ['backgroundPlaylist', 'tunePlaylist'].forEach(k => {
          const v = t.spotify[k];
          if (v !== undefined && typeof v !== 'string') c.bad('spotify.' + k, 'must be a Spotify playlist link or ""');
          else if (v && !/playlist[/:][A-Za-z0-9]+/.test(v)) c.warn('spotify.' + k, 'does not look like a Spotify playlist link (https://open.spotify.com/playlist/...)');
        });
      }
      theme = t;
    }
  }

  // ---- survey.json: Royal Survey rounds and Lightning Round questions
  let survey = [], lightning = [];
  if (raw['survey.json'] !== undefined) {
    const s = raw['survey.json'], c = checker('survey.json');
    if (c.obj(s, '(top level)')) {
      if (c.list(s.rounds, 'rounds', 1, 'rounds')) {
        s.rounds.forEach((r, i) => {
          const p = 'rounds' + tag(r, i);
          if (!c.obj(r, p)) return;
          c.text(r.id, p + '.id'); c.text(r.question, p + '.question');
          if (c.list(r.answers, p + '.answers', 1, 'answers')) r.answers.forEach((a, j) => { if (c.obj(a, p + '.answers[' + j + ']')) { c.text(a.text, p + '.answers[' + j + '].text'); c.num(a.points, p + '.answers[' + j + '].points'); } });
        });
        c.unique(s.rounds, r => r && r.id, 'rounds', 'id');
        survey = s.rounds.map(r => ({ id: String(r.id), question: String(r.question),
          answers: (r.answers || []).map(a => ({ text: String(a.text), points: Number(a.points) || 0, aliases: a.aliases || [] })).sort((a, b) => b.points - a.points) }));
      }
      if (c.list(s.lightning, 'lightning', 1, 'questions')) {
        s.lightning.forEach((r, i) => {
          const p = 'lightning' + tag(r, i);
          if (!c.obj(r, p)) return;
          c.text(r.id, p + '.id'); c.text(r.question, p + '.question');
          if (c.list(r.answers, p + '.answers', 1, 'answers')) r.answers.forEach((a, j) => { if (c.obj(a, p + '.answers[' + j + ']')) { c.text(a.text, p + '.answers[' + j + '].text'); c.num(a.points, p + '.answers[' + j + '].points'); } });
        });
        c.unique(s.lightning, r => r && r.id, 'lightning', 'id');
        if (s.lightning.length < 5) c.warn('lightning', 'a Lightning Round deals 5 questions but only ' + s.lightning.length + ' are here');
        lightning = s.lightning.map(r => ({ id: String(r.id), question: String(r.question), answers: (r.answers || []).map(a => ({ text: String(a.text), points: Number(a.points) || 0 })) }));
      }
    }
  }

  // ---- forbidden.json: Forbidden Words cards
  let forbidden = [];
  if (raw['forbidden.json'] !== undefined) {
    const fb = raw['forbidden.json'], c = checker('forbidden.json');
    if (c.obj(fb, '(top level)') && c.list(fb.cards, 'cards', 1, 'cards')) {
      fb.cards.forEach((card, i) => {
        const p = 'cards' + tag(card, i);
        if (!c.obj(card, p)) return;
        c.text(card.id, p + '.id'); c.text(card.word, p + '.word');
        c.texts(card.forbidden, p + '.forbidden', 1, 'forbidden words');
        if (card.category !== undefined && typeof card.category !== 'string') c.bad(p + '.category', 'must be some text');
        if (card.difficulty !== undefined && typeof card.difficulty !== 'number') c.bad(p + '.difficulty', 'must be a number');
      });
      c.unique(fb.cards, x => x && x.id, 'cards', 'id');
      forbidden = fb.cards.map(x => ({ id: String(x.id), word: String(x.word), forbidden: (x.forbidden || []).map(String), category: x.category || '', difficulty: x.difficulty || 1 }));
    }
  }

  // ---- quick.json: Emoji, Who Said It? and Closest Guess (an empty list [] just leaves that game out)
  let quick = { emoji: [], quote: [], guess: [] };
  if (raw['quick.json'] !== undefined) {
    const q = raw['quick.json'], c = checker('quick.json');
    if (c.obj(q, '(top level)')) {
      for (const k of ['emoji', 'quote']) {
        if (!c.list(q[k], k, 0, 'entries (use [] to leave this game out)')) continue;
        q[k].forEach((x, i) => { const p = k + '[' + i + ']'; if (c.obj(x, p)) { c.text(x.a, p + '.a (the answer)'); c.texts(x.c, p + '.c (the clues)', 1, 'clues'); } });
        c.unique(q[k], x => x && x.a, k, 'answer', true);
        quick[k] = q[k].map(x => ({ a: String(x.a), c: (x.c || []).map(String) }));
      }
      if (c.list(q.guess, 'guess', 0, 'questions (use [] to leave this game out)')) {
        q.guess.forEach((x, i) => {
          const p = 'guess[' + i + ']';
          if (!c.obj(x, p)) return;
          c.text(x.q, p + '.q (the question)');
          if (typeof x.a !== 'number' && !(typeof x.a === 'string' && x.a.trim())) c.bad(p + '.a (the answer)', x.a === undefined ? 'is missing (expected a number)' : 'must be a number or some text');
          if (x.unit !== undefined && typeof x.unit !== 'string') c.bad(p + '.unit', 'must be some text or ""');
        });
        c.unique(q.guess, x => x && x.q, 'guess', 'question', true);
        quick.guess = q.guess.map(x => ({ q: String(x.q), a: (Number(x.a) >= 10000 ? Number(x.a).toLocaleString('en-US') : String(x.a)) + (x.unit ? ' ' + x.unit : ''), c: [String(x.q)] }));
      }
    }
  }

  // ---- art/: optional pictures and music; anything missing falls back to the built-in look
  const artDir = path.join(dir, 'art'), files = listDir(artDir);
  const frameSets = new Set(listDir(path.join(artDir, 'frames')).filter(n => IMG.test(n)).map(frameAnswer));
  const art = {
    backgrounds: files.filter(n => /^background(-\d+)?\.(jpg|jpeg|png|webp)$/i.test(n)).length,
    frames: frameSets.size,
    music: files.some(n => /^music\.(mp3|m4a|ogg|wav)$/i.test(n))
  };
  if (!fs.existsSync(artDir)) warnings.push(label + '/art/ does not exist: the TV uses the built-in look and Name That Frame has no pictures');

  return { problems, warnings, theme, content: { survey, lightning, forbidden, quick }, art };
}

// The message printed when the server refuses to start
function formatProblems(result, label) {
  const MAX = 25, list = result.problems;
  const lines = ['', '='.repeat(72), '  The game server can\'t start: the theme in ' + label + '/ is incomplete', '='.repeat(72), ''];
  list.slice(0, MAX).forEach(p => lines.push('  x ' + p));
  if (list.length > MAX) lines.push('  ... and ' + (list.length - MAX) + ' more');
  lines.push('', '  Each file has a ' + label + '/<name>.example to copy from, and ' + label + '/README.md says what goes in it.',
    '  To start a new theme from all of the examples at once:',
    '    for f in ' + label + '/*.example; do [ -e "${f%.example}" ] || cp "$f" "${f%.example}"; done', '');
  return lines.join('\n');
}

function summary(result) {
  const c = result.content, a = result.art;
  return '"' + result.theme.title + '": survey=' + c.survey.length + ' lightning=' + c.lightning.length + ' forbidden=' + c.forbidden.length +
    ' emoji=' + c.quick.emoji.length + ' quote=' + c.quick.quote.length + ' guess=' + c.quick.guess.length +
    ' | art: ' + a.backgrounds + ' background(s), ' + a.frames + ' picture set(s), ' + (a.music ? 'music' : 'no music file');
}

module.exports = { loadTheme, formatProblems, summary, frameAnswer, GAME_KINDS };

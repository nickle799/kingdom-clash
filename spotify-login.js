#!/usr/bin/env node
// One-time Spotify sign-in for the party game. Run this ON THE MAC (not the NAS):
//
//   node spotify-login.js [Spotify app Client ID] [game address]
//
// Both default to SPOTIFY_CLIENT_ID and PUBLIC_URL in .env (see .env.example).
//
// It opens Spotify's own sign-in page in your browser, then hands the resulting permission
// to the game so the host phone can play, pause and pick songs in your Spotify app.
// Your Spotify password is never seen by this script or the game.
'use strict';
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path'), { exec } = require('child_process');
// read .env (KEY=value lines; optional here); values already set in the environment win
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = /^(["']).*\1$/.test(m[2]) ? m[2].slice(1, -1) : m[2].replace(/\s+#.*$/, '');
  }
} catch (e) { /* no .env */ }
const CLIENT_ID = process.argv[2] || process.env.SPOTIFY_CLIENT_ID;
const GAME = (process.argv[3] || process.env.PUBLIC_URL || 'http://localhost:8420').replace(/\/+$/, '');
const PORT = 8888, REDIRECT = 'http://127.0.0.1:' + PORT + '/callback';
const SCOPES = 'user-modify-playback-state user-read-playback-state playlist-read-private playlist-read-collaborative';
if (!CLIENT_ID) { console.error('No Spotify Client ID. Put SPOTIFY_CLIENT_ID=... in .env (see .env.example), or run:\n  node spotify-login.js <Client ID> [game address]'); process.exit(2); }
const b64 = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const verifier = b64(crypto.randomBytes(48)), challenge = b64(crypto.createHash('sha256').update(verifier).digest()), state = b64(crypto.randomBytes(12));
const authUrl = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({ client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT, code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES, state });
const page = (t, m) => '<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;text-align:center;padding:4em;background:#fbeaff;color:#4a1d6e"><h1>' + t + '</h1><p>' + m + '</p>';
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, REDIRECT);
  if (u.pathname !== '/callback') { res.writeHead(404); return res.end(); }
  const done = (ok, t, m) => { res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html' }); res.end(page(t, m)); console.log((ok ? '✓ ' : '✗ ') + m); server.close(); setTimeout(() => process.exit(ok ? 0 : 1), 300); };
  try {
    if (u.searchParams.get('error')) return done(false, 'Not connected', 'Spotify said: ' + u.searchParams.get('error'));
    if (u.searchParams.get('state') !== state) return done(false, 'Not connected', 'Sign-in did not match this request. Run the command again.');
    const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: u.searchParams.get('code'), redirect_uri: REDIRECT, client_id: CLIENT_ID, code_verifier: verifier }) });
    const j = await r.json();
    if (!r.ok || !j.refresh_token) return done(false, 'Not connected', 'Spotify refused the sign-in: ' + (j.error_description || j.error || r.status));
    let user = '';
    try { const me = await (await fetch('https://api.spotify.com/v1/me', { headers: { Authorization: 'Bearer ' + j.access_token } })).json(); user = me.display_name || me.id || ''; } catch (e) { /* optional */ }
    const g = await fetch(GAME + '/api/spotify/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: CLIENT_ID, refreshToken: j.refresh_token, user }) });
    if (!g.ok) return done(false, 'Not connected', 'Signed in to Spotify, but could not reach the game at ' + GAME);
    done(true, 'Spotify connected ✨', 'Signed in' + (user ? ' as ' + user : '') + '. You can close this tab and go back to the host page.');
  } catch (e) { done(false, 'Not connected', e.message); }
});
server.listen(PORT, '127.0.0.1', () => {
  console.log('Opening Spotify sign-in in your browser...\nIf nothing opens, paste this into your browser:\n' + authUrl);
  exec('open "' + authUrl + '"');
});
setTimeout(() => { console.error('Timed out waiting for the sign-in.'); process.exit(1); }, 5 * 60 * 1000);

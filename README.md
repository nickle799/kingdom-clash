# Kingdom Clash

A self-hosted family party game show for teams. A TV shows the game, a host runs it from a phone or laptop, and a clue-giver uses their phone for Forbidden Words. Zero npm dependencies (Node 22+).

The subject of the night (Disney, sports, video games...) comes entirely from a **theme**: the `theme/` folder holds the title, team names, game names and rules, every question and card, the pictures and the playlists. The code is the same for every theme. Themes are not committed; see [theme/README.md](theme/README.md).

## Set up

    cp .env.example .env                 # private settings: WiFi, public address, deploy target
    for f in theme/*.example; do [ -e "${f%.example}" ] || cp "$f" "${f%.example}"; done
    node server.js                       # PORT=8420 by default

The copied example theme is a small general-knowledge game you can play straight away. Replace its files with your own theme.

The server **will not start** with an incomplete theme. It lists each missing file or field (for example `theme/survey.json -> rounds[3] (id "s04").question: is missing`) and exits. `node server.js --check` runs the same check without starting the game.

## What is kept out of git

| File | Holds |
|------|-------|
| `.env` | WiFi name and password, the public address, the Spotify Client ID, where to deploy. Start from `.env.example`. |
| `theme/*` (except `README.md` and `*.example`) | The theme: titles, questions, pictures, playlists |
| `spotify.json` | The Spotify sign-in (written by `spotify-login.js`) |
| `state.json` | Scores and what has been played. Restarting resumes the game. |

## URLs

- `/` landing page with links
- `/tv.html` the TV display (tap "Tap to start show" once so sound can play; use full screen)
- `/host.html` host controller (phone/laptop)
- `/card.html` clue-giver's phone for Forbidden Words
- API: `GET /api/state`, `GET /api/events` (SSE), `POST /api/action` `{type, ...}`, `GET /api/content`, `GET /api/config`, `GET /api/art`, `GET /theme.js`

## Settings (`.env`)

- `PUBLIC_URL` e.g. `http://192.168.50.10:8420`: the address phones should use. The TV QR codes and printed links are built from it (falls back to the address the TV page was opened on). Set it when the TV browses via `localhost`.
- `WIFI_SSID`, `WIFI_PASS`: shown as a join-the-WiFi QR code when the host asks for it.
- `SPOTIFY_CLIENT_ID`: used by `node spotify-login.js`.
- `DEPLOY_HOST`, `DEPLOY_DIR`: where `./deploy.sh` copies the game.
- `PORT` (default 8420).

QR codes are generated in the browser from `public/vendor/qrcode.js` (qrcode-generator by Kazuhiko Arase, MIT); no network calls. Fonts are bundled in `public/fonts/`.

## Deploy

    ./deploy.sh          # checks the theme, copies app + theme + .env to DEPLOY_HOST, restarts the container
    ./deploy.sh --logs   # ...then follows the server log

`state.json` and `spotify.json` live only on the NAS and are left alone.

## Spotify (Name That Tune and background music)

The game remote-controls the Spotify app on the Mac (Spotify Connect, Premium needed). Put your Spotify app's Client ID in `.env`, then on the Mac run `node spotify-login.js` once. Playlists come from the theme and can be changed on the host page.

## A game night

1. Open the TV page on the big screen and tap to unlock sound. **Home** shows the games and a QR code for the host page. Scores carry across games.
2. On the host page, choose a game under Home (the TV shows a "Round N" title card). The Home button in the host header is always available.
3. **Survey**: pick a multiplier, then a numbered round (the host sees the question; played rounds are marked and need a confirm to replay) or tap "Next unplayed". Reveal answers, Strike / Wrong buzzers, award the bank, then "End round".
4. **Forbidden Words**: a round is one turn per team. Pick the starting team and duration, Start round, then start each team's turn. The TV shows a big QR code for the clue-giver's phone (`/card.html`) before each turn and a small one during it. Got it / Skip / Buzz work on both the host and card pages. After every turn, tap "Round complete".
5. **What next?** After any round the host gets a menu (and the TV shows the standings with a "Round complete" banner): Another round, Lightning Round (team defaults to the one behind, changeable), Home, or Finish game (Winner screen). The Lightning round's own end menu offers Another Lightning / Show scoreboard / Home / Finish.
6. **Lightning Round**: deal 5 questions, run Player 1 (20s) then Player 2 (25s, Duplicate! button), reveal row by row, Bank. 200+ points earns a 300 bonus.
7. **Quick games** (Name That Tune, Name That Frame, Emoji, Who Said It?, Closest Guess) run from the Scores tab.
8. The tabs (Home, Survey, Forbidden, Lightning, Scores) and the "Put on the TV" buttons stay available as a manual fallback, so you can never get stuck.

There is no fixed number of rounds: keep playing while unplayed content remains. Home has "Reset used content" and "New game (reset scores)" (both confirm).

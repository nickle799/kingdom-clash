# AGENTS.md

How to work on this repository: mostly **making a theme** (everything for a new game night: titles,
teams, questions, cards, pictures, music, WiFi), sometimes **changing the code**.

The game is a self-hosted family game show. A TV shows it (`/tv.html`), a host runs it from a phone
(`/host.html`), and a clue-giver's phone shows Forbidden Words cards (`/card.html`). The code is the
same for every subject. A movie night and a sports night differ only in the `theme/` folder.

## Rules that always apply

1. **Never commit theme content or secrets.** `theme/*` (except `theme/README.md` and
   `theme/*.example`), `.env`, `spotify.json` and `state.json` are git-ignored. Never `git add -f`
   them, and never commit images, video or audio anywhere in the repo. Check `git status` before
   every commit.
2. **Keep the code free of any subject.** No character, team, movie or game names in `server.js`
   or `public/`. Anything on screen that should change with the subject belongs in `theme.json`
   (see "Adding a theme setting" below).
3. **No npm dependencies.** The server must run on Node 20 and up. The Mac's `/usr/local/bin/node`
   is 20.11 and the container is `node:22`, so don't use newer APIs such as `process.loadEnvFile`.
4. **Secrets live in `.env`** (public address, Spotify Client ID, deploy target, Plex), and the
   venue's WiFi lives in `theme/theme.json`. Never put them in code, `docker-compose.yml` or
   committed files.
5. **Finish with a clean check:** `node server.js --check` must end with `[theme] OK`.
6. Use only pictures, music and quotes the owner has the right to use for a private party.
7. Work on a branch and open a pull request. Don't push to `main`. Deploy (`./deploy.sh`) only
   when the owner asks.

## Map

| Path | What it is |
|------|------------|
| `server.js` | HTTP server, game state machine (`ACTIONS`), live updates (SSE), Spotify remote control. Saves the game to `state.json`. |
| `theme-loader.js` | Reads and checks `theme/`. Every error names the file, the place in it, and what was expected. |
| `public/tv.html`, `tv.js`, `tv.css` | The TV screen |
| `public/host.html`, `host.js`, `host.css` | The host's controller |
| `public/card.html` | The clue-giver's Forbidden Words card |
| `public/common.js` | Shared by every page: the theme (`KC.theme`, `KC.game(k)`, `KC.gameName(k)`, `data-theme`), sounds, live state, QR codes |
| `/theme.js` (generated) | `theme.json` without `wifi` and `spotify`. Every page loads it before `common.js`. |
| `tools/plex_screenshots.py` | Makes Name That Frame pictures from a Plex playlist or video files |
| `spotify-login.js` | One-time Spotify sign-in, run on the Mac |
| `deploy.sh`, `docker-compose.yml` | Ship to the NAS and run in Docker |
| `theme/README.md` | Exact file formats for every theme file. Read it before writing one. |

How a game moves: the host page POSTs `/api/action {type, ...}`, `ACTIONS[type]` changes the
state `S`, then `commit()` saves it and pushes it to every page over `/api/events`. Each page
redraws from that state.

## Run and check

    node server.js --check                                   # check the theme, don't start
    PORT=8431 STATE_FILE=/tmp/kc-state.json node server.js   # test run that can't touch real scores

Open `http://localhost:8431/tv.html` (tap "Tap to start show") and `/host.html` side by side. The
host's **Put on the TV** buttons show each rules screen, and the **Scores** tab runs the quick
games. After editing JSON, use the host's "Reload content files" (it refuses broken files and says
why) and reload the TV page.

## Making a new theme

### 0. Decide with the owner

Ask for anything you can't decide yourself:

- **Subject** (e.g. "NFL", "Nintendo", "Harry Potter") and **who's playing**: the youngest player's
  age sets the difficulty. The default is family-friendly, ages 8 and up.
- **The event**, for `showSubtitle` (e.g. "Sam's 10th Birthday Game Night"), and team names.
- **The venue's WiFi** name and password, if guests should get a join-the-WiFi QR code.
- **Name That Frame source**: a Plex playlist or video files (see step 6).
- **Spotify playlists**: the owner has to make these in their own Spotify account (see step 7).

### 1. Put the current theme away, then start from the examples

`theme/` holds one theme at a time. Move the current one out of the repo first. Ask the owner
where they keep themes; `~/Documents/kingdom-clash-themes/` is a good default:

    mkdir -p ~/Documents/kingdom-clash-themes/<current-theme-name>
    mv theme/*.json theme/art ~/Documents/kingdom-clash-themes/<current-theme-name>/
    for f in theme/*.example; do [ -e "${f%.example}" ] || cp "$f" "${f%.example}"; done
    mkdir -p theme/art/frames

To switch back later, copy a saved theme's files into `theme/`.

### 2. `theme.json`: the words on screen

See `theme/README.md` for every field. Tips:

- **Keep names short.** Game names sit on TV cards and host buttons: 1 to 3 words. The `icon` is
  one emoji. Taglines are under about 40 characters.
- **Name the games for the subject**, e.g. "Locker Room Survey" for a sports night or "Player
  Poll" for video games. `forbidden`, `lightning`, `quote` and `guess` can keep their usual names.
- **`item` and `items`** are the nouns the host buttons use: `frame.item` "movie" gives "Next
  movie", and for video games use "game"/"games". `emoji.item` is the same idea.
- **Rules must match the scoring built into the code.** Reword them for the subject, but keep
  these facts:
  - Survey: 3 strikes, then the other team gets one steal. Rounds can count double or triple.
  - Forbidden Words: +10 per word, −10 if a forbidden word slips out, skips are free.
  - Lightning Round: 2 players, 5 questions, 20 and 25 seconds, Player 2 can't repeat answers,
    200 points earns a 300 bonus.
  - Emoji and Who Said It?: 30 points on the first clue, 20 after the extra clue.
  - Name That Frame and Name That Tune: 30, then 20, then 10. The host can add +5 bonuses by hand.
  - Closest Guess: closest team gets 20, and a tie scores for both.
- **`teams`**: 2 to 8 teams, each `{ "name", "emoji" }`, named for the subject ("Team Mario").
- **`wifi`**: the venue's network, or `"ssid": ""` to turn the QR code off.

### 3. `survey.json`: Survey rounds and Lightning questions

**Survey rounds** (`rounds`, ids `s01`, `s02`, ...). Aim for **40 or more**: a night uses 10 to
15, and played rounds are remembered across nights.

- Write fun, opinion-style prompts about the subject: "Name a video game character who would be the
  worst roommate." Don't write trivia with one right answer, and don't write yes/no questions.
- Give **5 to 8 answers** (5 or 7 is typical). The board shows up to 8.
- **Points are how many of 100 people said it.** Make the top answer 22 to 40, keep each answer
  lower than the one above, and make the total 94 to 100. Order answers by how popular they would
  really be, and include one or two surprising-but-fair answers near the bottom.
- Every answer must be something a player would actually shout out. Use the common name.
- `aliases` lists other names that should count ("Nap" for "Sleep"). It's for reference only: the
  game doesn't show it, and the host judges answers.

**Lightning questions** (`lightning`, ids `l01`, ...). Aim for **15 or more** (at least 5).

- Ask broad, instant questions that anyone can answer in 2 seconds: "Name a video game villain."
  "Name an NFL team."
- Give 5 to 7 answers with points totalling about 92 to 99, using the same top-heavy curve.

### 4. `forbidden.json`: Forbidden Words cards

Aim for **100 or more** cards (ids `f001`, ...).

- `word`: something the youngest player knows, such as a character, place, object or catchphrase.
- `forbidden`: **exactly 5** words, the five most obvious clues anyone would reach for first. For
  "Touchdown", that's Football, Score, End zone, Six, Points.
- Make about 85% easy (`difficulty` 1) and the rest a bit harder (2).
- `category` and `difficulty` are for your own organizing. They aren't shown on screen.

### 5. `quick.json`: Emoji, Who Said It?, Closest Guess

- **`emoji`** (aim for about 50): `{ "a": "Super Bowl", "c": ["🏈🏆🏟️", "📺🍗🎤"] }`. Use exactly 2
  rows of 3 to 4 emoji. The first row is the essence; the second is extra help. Use only common
  emoji that look the same on iPhone and Android, and never spell the answer out.
- **`quote`** (aim for 60 or more):
  `{ "a": "Dorothy — The Wizard of Oz", "c": ["“There’s no place like home.”", "A girl from Kansas said it"] }`.
  - The answer is "Who — Source". The first clue is the line in curly quotes.
  - The hint is "A ___ said it" and must not name them.
  - Keep lines short and famous, and check them word for word.
- **`guess`** (aim for about 30): `{ "q": "How many Oscars has ... won?", "a": 26, "unit": "Oscars" }`.
  - Answers must be numbers, and every fact must be checked: the TV shows the exact number.
  - Use `"unit": ""` for years. Numbers of 10,000 or more are shown with commas.

Use `[]` to leave a quick game out entirely.

### 6. Name That Frame pictures: `theme/art/frames/`

Each answer gets about 3 pictures named `<Answer> 1.jpg`, `<Answer> 2.jpg`, `<Answer> 3.jpg`.
**The file name is exactly what the TV shows as the answer**, so it has to be spelled the way you
want it displayed. Aim for **40 to 60 answers**.

Make them with `tools/plex_screenshots.py`. It needs Python 3.9+ and ffmpeg
(`brew install ffmpeg`), and no Python packages. It picks a sharp, well-lit moment in each third
of the video (skipping logos and credits), crops black bars, tone-maps HDR, and writes 1920×1080.

    tools/plex_screenshots.py --list                    # the owner's Plex video playlists
    tools/plex_screenshots.py "Kids Movies" --format jpg --out-dir theme/art/frames
    tools/plex_screenshots.py --video ~/Videos/clip.mp4 --name "1999 Final" --format jpg --out-dir theme/art/frames

- **Plex:** `PLEX_URL` (and `PLEX_TOKEN` if needed) come from `.env`. The NAS share holding the
  videos must be mounted on the Mac (Finder, Go > Connect to Server). Plex names files
  "Title (Year)".
- **Video files:** the name comes from the file name (tags like `{imdb-…}` and `[1080p]` are
  dropped), or from `--name` for a single video.
- Re-running a video replaces its pictures.
- **Then look at every picture yourself:**
  - Delete any that show the title or the answer as text, give away a spoiler, or aren't
    family-friendly.
  - Delete any that are too dark or confusing to guess from.
  - Re-shoot a bad one by running that single video again (another random moment), or with
    `--seed` for repeatable picks.
- Any picture you have the rights to works (photos, game screenshots). Name it the same way and
  keep it at about 1920×1080 JPG.

### 7. Music

- **Spotify** (Name That Tune and background music) remote-controls the Spotify app on the Mac,
  which needs Spotify Premium. The owner has to create the playlists in their own account: Spotify
  hides its own editorial playlists from apps.
  - You can draft the song list: 40 or more instantly recognizable songs for Name That Tune, and a
    calm, mostly instrumental background list.
  - Put the playlist links in `theme.json` under `spotify`.
  - The one-time sign-in is `node spotify-login.js` on the Mac, with `SPOTIFY_CLIENT_ID` in `.env`.
- **Without Spotify:** `theme/art/music.mp3` (or `.m4a`, `.ogg`, `.wav`) replaces the TV's built-in
  background loop.

### 8. Art: `theme/art/`

All optional; the TV falls back to its built-in sky and castle.

- `background-1.jpg`, `background-2.jpg`, ... are the TV backdrops (3 to 5 is good; the host can
  shuffle them each round). Make them 1920×1080, under about 1 MB, and keep the middle calm,
  because cards and text sit on top.
- `home.jpg` is the hero picture on the home screen.
- `survey.jpg`, `forbidden.jpg` and `lightning.jpg` are game card art and title slides.
- `winner.jpg` is for the Winner screen.
- `team-a.png`, `team-b.png` (or `team-1.png`, ...) are square team avatars.

If an image-generation tool is available, generate original art in one consistent style. Never
use logos or official artwork the owner doesn't have rights to.

### 9. Check, preview, hand over

1. Run `node server.js --check` and fix everything it lists, warnings included.
2. Do a test run on another port with a throwaway `STATE_FILE` (see "Run and check").
3. On the TV, look at the home screen, every rules screen, a Survey round, a Forbidden Words turn,
   one of each quick game, and the Winner screen.
4. Read the whole theme once more for spelling, since everything shows on a big screen.
5. Tell the owner what you made, with counts and anything left for them (Spotify playlists, WiFi).
   `./deploy.sh` ships it when they're ready. It checks the theme before copying.

### Content checklist

- [ ] Right for the youngest player. Nothing scary, crude or spoilery.
- [ ] Every fact, number and quote checked.
- [ ] No repeated survey questions, cards or quick-game answers. The checker flags duplicate ids
      and answers.
- [ ] Ids unique and in order (`s01`..., `l01`..., `f001`...).
- [ ] Counts: Survey 40+, Lightning 15+, Forbidden 100+, Emoji ~50, Quotes 60+, Closest Guess ~30,
      Frames 40 to 60 answers × 3.
- [ ] Rules text matches the scoring above.
- [ ] `node server.js --check` ends with `[theme] OK`, with no warnings.

## Changing the code

- **Adding a theme setting** (new on-screen text that varies by subject) means 4 changes:
  1. Validate it in `theme-loader.js`.
  2. Add it to `theme/theme.json.example`.
  3. Document it in `theme/README.md`.
  4. Read it in the page through `KC.theme` / `KC.game(k)`, or with
     `<span data-theme="path.in.theme"></span>` (which `common.js` fills in, `data-t` included).
- **Private settings** go in `.env` (read by `loadEnv` in `server.js`) and `.env.example`, never in
  the code.
- **A new game** means:
  - its kind in `GAME_KINDS` in `theme-loader.js`, and its entry in `theme.json.example`;
  - the actions in `server.js`;
  - a `<section class="phase">` in `tv.html` with its render function in `tv.js`;
  - its controls in `host.js`.
- **Verify:**
  - Run `node --check` on each JS file you changed, plus `node server.js --check`.
  - Do a test run on another port (see "Run and check"), and look at the TV and host pages in a
    browser.
  - Check that a broken theme still gives a clear error: copy the repo somewhere temporary, break a
    theme file there, and run `node server.js`.
- **Style:** plain JavaScript, no build step, no frameworks, small functions. Comments say why, not
  what.

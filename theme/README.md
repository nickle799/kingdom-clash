# The theme folder

Everything that makes a game night about one subject lives here: the title, team names, game
names and rules, every question, card and picture, the Spotify playlists and the venue's WiFi. The code is the same
for every theme, so a Disney night, a sports night and a video-game night differ only in this
folder.

Only this README and the `*.example` files are committed. Your real theme files are git-ignored,
so the repository never holds anyone's questions, pictures or personal titles.

## Files

The server **will not start** unless all four JSON files are here and valid. It prints exactly
what is missing or wrong (file, place in the file, and what it expected), then exits. Check a theme
without starting the server:

    node server.js --check

| File | What it holds |
|------|---------------|
| `theme.json` | The words on screen: titles, default teams, each game's name, icon, tagline and rules, WiFi, and Spotify playlists |
| `survey.json` | Survey rounds (`rounds`) and Lightning Round questions (`lightning`) |
| `forbidden.json` | Forbidden Words cards (`cards`) |
| `quick.json` | Emoji (`emoji`), Who Said It? (`quote`) and Closest Guess (`guess`) |
| `art/` | Optional pictures and music (see below) |

To start a new theme from the examples (copies only files that don't exist yet):

    for f in theme/*.example; do [ -e "${f%.example}" ] || cp "$f" "${f%.example}"; done

### theme.json

- `title`: the game's name (browser tabs, landing page, TV score bar).
- `tagline`: the line under the title on the landing page.
- `showTitle`, `showSubtitle`: the big heading and line under it on the TV home screen. `showTitle` is also on the "Tap to start show" screen.
- `winnerLabel`: shown above the winning team on the Winner screen.
- `teams`: the teams a new game starts with, 2 to 8 of `{ "name", "emoji" }`. The host can rename, add and remove teams during the game.
- `games`: one entry for each of `survey`, `forbidden`, `lightning`, `tune`, `frame`, `emoji`, `quote` and `guess`, each with:
  - `name`, `icon` (an emoji) and `rules` (the sentences on the Rules screen).
  - `tagline`: a short line under the game's name (not needed for `lightning`).
  - For `frame`: `item` and `items`, the word for one answer and many answers (e.g. `movie`, `movies`).
  - For `emoji`: `item`, the word for one answer (e.g. `movie`).
- `wifi` (optional): `{ "ssid", "password" }` for the venue's WiFi. The host can put it on the TV as a join-the-WiFi QR code. Leave `ssid` empty (or leave `wifi` out) to turn that off; use `"password": ""` for an open network. Only the server reads it; it is never in the page code.
- `spotify` (optional): `backgroundPlaylist` and `tunePlaylist` links. They are used until the host saves different ones on the host page. Use playlists you made yourself; Spotify hides its own playlists from apps.

### survey.json

- `rounds`: `{ "id", "question", "answers": [{ "text", "points", "aliases" }] }`. `aliases` (other accepted spellings) is optional. Answers are sorted by points.
- `lightning`: `{ "id", "question", "answers": [{ "text", "points" }] }`. A Lightning Round deals 5 questions, so have at least 5.

Every `id` must be different: ids are how the game remembers which rounds have been played.

### forbidden.json

- `cards`: `{ "id", "word", "forbidden": [words], "category", "difficulty" }`. `category` and `difficulty` are optional.

### quick.json

- `emoji`: `{ "a": answer, "c": [clues] }`. Each clue is a row of emoji, shown one at a time.
- `quote`: `{ "a": answer, "c": [the quote, a hint] }`.
- `guess`: `{ "q": question, "a": number, "unit": "feet" }`. `unit` is optional.

Use an empty list `[]` to leave a game out.

## Pictures and music: `art/`

All optional. Anything missing falls back to the built-in look. Use jpg, png or webp, and only
pictures you have the right to use.

| File | Used for |
|------|----------|
| `background-1.jpg`, `background-2.jpg`, ... | TV backdrops (any number). The host picks one or shuffles them every round. |
| `background.jpg` | A single TV backdrop, if you don't want a choice |
| `home.jpg` | Hero image on the TV home screen |
| `team-a.png`, `team-b.png`, `team-1.png`, ... | Team avatars |
| `survey.jpg`, `forbidden.jpg`, `lightning.jpg` | Card art and title slides for those games |
| `winner.jpg` | Winner screen art |
| `music.mp3` (or `.m4a`, `.ogg`, `.wav`) | Replaces the built-in background music loop |
| `frames/` | Pictures for Name That Frame (below) |

**Name That Frame** pictures go in `art/frames/`. `tools/plex_screenshots.py` makes them from a Plex
playlist or from video files (see the main README). The file name is the answer, and a number at the
end orders the clues: `Golden Gate Bridge 1.jpg`, `Golden Gate Bridge 2.jpg` and
`Golden Gate Bridge 3.jpg` are three clues for the answer "Golden Gate Bridge".

New art is picked up when the TV page reloads. New or edited JSON is picked up by the host page's
"Reload content files" button (which refuses broken files and says why) or a restart.

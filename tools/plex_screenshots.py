#!/usr/bin/env python3
"""
Take high-quality 1080p screenshots of videos: every video in a Plex playlist,
or video files you point it at. These are the Name That Frame pictures.

Each video gets 3 screenshots by default, named after the movie and its year:
    Movie Title (2013) 1.png, Movie Title (2013) 2.png, Movie Title (2013) 3.png
The game shows the file name (without the number) as the answer.

They go into a zip by default, or straight into a folder with --out-dir:
    tools/plex_screenshots.py "The List" --format jpg --out-dir theme/art/frames

Video files (no Plex needed); the name comes from the file name, or --name:
    tools/plex_screenshots.py --video ~/Movies/match.mp4 --name "1999 Champions League Final"

From Plex, Plex is only asked for the playlist and each video's file path. The
frames come straight from the video files on the NAS, so its share has to be
mounted on this Mac (e.g. /Volumes/KidsMovies). Plex's
/share/CACHEDEV1_DATA/KidsMovies/... paths are matched to /Volumes/KidsMovies/...
automatically; use --path-map otherwise.

Settings come from the environment or the game's .env file (see .env.example):
PLEX_URL (e.g. http://my-nas.local:32400) and, only if your server needs it,
PLEX_TOKEN.

For each screenshot the script:
  * picks a random moment in its part of the film (the film is split into one
    part per screenshot, skipping the opening logos and end credits),
  * scores every frame in the 2 seconds from that moment and keeps the most
    detailed one, so there is no motion blur. If none of them is good enough
    (too dark, too flat, out of focus, mid-fade, a whip pan), it tries another
    random moment,
  * crops black bars baked into the picture, tone-maps HDR to SDR, converts
    colour with the right matrix (most rips are untagged BT.709), and scales
    to fit 1920x1080 with Lanczos (4K is downscaled; smaller sources are
    upscaled and flagged),
  * saves it as a lossless PNG (or a high-quality JPEG with --format jpg).

It's thorough rather than fast: expect 15-30 seconds per film.

Usage:
    ./plex_screenshots.py --list                 # show your video playlists
    ./plex_screenshots.py "The List"             # playlist by name
    ./plex_screenshots.py 6128                   # by ratingKey
    ./plex_screenshots.py "https://app.plex.tv/desktop/#!/playlist?key=%2Fplaylists%2F6128"
    ./plex_screenshots.py --video a.mkv b.mp4    # video files instead of Plex
    ./plex_screenshots.py "The List" --format jpg --out-dir ../theme/art/frames

A Plex token is only needed if your server requires sign-in from this network.
To find one: in Plex Web open any movie > ... > Get Info > View XML; the URL
that opens ends in X-Plex-Token=<your token>. Put it in .env as PLEX_TOKEN.

Requires ffmpeg and ffprobe on PATH. No Python packages needed.
"""

from __future__ import annotations

import argparse
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from dataclasses import dataclass, field

ENV_FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
DEFAULT_PLEX_URL = "http://localhost:32400"
TARGET_W, TARGET_H = 1920, 1080


def load_env(path: str = ENV_FILE) -> None:
    """Read KEY=value lines from the game's .env; values already in the environment win."""
    try:
        with open(path, encoding="utf-8") as f:
            for line in f:
                m = re.match(r"\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$", line)
                if not m or m.group(1) in os.environ:
                    continue
                v = m.group(2)
                v = v[1:-1] if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'" else re.sub(r"\s+#.*$", "", v)
                os.environ[m.group(1)] = v
    except FileNotFoundError:
        pass

HDR_TRANSFERS = {"smpte2084", "arib-std-b67"}  # PQ (HDR10 / Dolby Vision) and HLG
HDR_TO_SDR = "scale=out_transfer=bt709:out_primaries=bt709:out_color_matrix=bt709"

# ffprobe colour-space names -> ffmpeg scale filter matrix names
MATRICES = {
    "bt709": "bt709", "smpte170m": "smpte170m", "bt470bg": "bt470",
    "bt2020nc": "bt2020", "bt2020c": "bt2020", "smpte240m": "smpte240m", "fcc": "fcc",
}

# What makes a frame good enough to keep. Brightness and contrast are 8-bit
# video luma (black is 16, white is 235). Detail is ffmpeg's spatial information
# (SI) measured on a 640px-wide copy of the frame: shrinking it averages film
# grain away, so out-of-focus shots, whip pans, fades and empty skies score low
# (under ~22) while real pictures, close-ups included, score 25 and up.
MIN_AVG_LUMA = 40
MIN_LUMA_SPREAD = 18  # YHIGH - YLOW (90th minus 10th percentile)
MIN_DETAIL = 25
ANALYSIS_FILTERS = ["scale=640:-2:flags=area", "format=yuv420p", "signalstats", "siti", "metadata=mode=print"]


# --------------------------------------------------------------------------- Plex


class Plex:
    def __init__(self, base_url: str, token: str | None):
        self.base = base_url.rstrip("/")
        self.headers = {"X-Plex-Token": token} if token else {}

    def get(self, path: str, **params) -> ET.Element:
        url = self.base + path
        if params:
            url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers={**self.headers, "Accept": "application/xml"})
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return ET.fromstring(resp.read())
        except urllib.error.HTTPError as e:
            if e.code == 401:
                if self.headers:
                    sys.exit("Plex rejected the token (HTTP 401). Check --token / PLEX_TOKEN.")
                sys.exit("Plex wants a token (HTTP 401). Pass --token or set PLEX_TOKEN; see --help.")
            if e.code == 404:
                sys.exit(f"Plex returned 404 for {path}. Does that playlist exist?")
            raise
        except urllib.error.URLError as e:
            sys.exit(f"Can't reach Plex at {self.base}: {e.reason}")

    def video_playlists(self) -> list[dict]:
        root = self.get("/playlists", playlistType="video")
        return [
            {
                "key": p.get("ratingKey"),
                "title": p.get("title", ""),
                "count": p.get("leafCount", "?"),
                "smart": p.get("smart") == "1",
            }
            for p in root.iter("Playlist")
        ]

    def resolve_playlist(self, query: str) -> tuple[str, str]:
        """Accept a ratingKey, a Plex Web URL, or (part of) a playlist title."""
        playlists = self.video_playlists()
        m = re.search(r"/playlists/(\d+)", urllib.parse.unquote(query))
        key = m.group(1) if m else (query if query.isdigit() else None)
        if key:
            for p in playlists:
                if p["key"] == key:
                    return key, p["title"]
            return key, f"Playlist {key}"

        q = query.casefold().strip()
        matches = [p for p in playlists if p["title"].casefold() == q] or [
            p for p in playlists if q in p["title"].casefold()
        ]
        if len(matches) == 1:
            return matches[0]["key"], matches[0]["title"]
        listing = "\n".join(f"  {p['key']:>8}  {p['title']}" for p in (matches or playlists))
        if not matches:
            sys.exit(f'No video playlist matches "{query}". Available:\n{listing}')
        sys.exit(f'"{query}" matches several playlists; use the number:\n{listing}')

    def playlist_items(self, key: str) -> list[ET.Element]:
        items, start, size = [], 0, 200
        while True:
            root = self.get(
                f"/playlists/{key}/items",
                **{"X-Plex-Container-Start": start, "X-Plex-Container-Size": size},
            )
            page = list(root)
            items += [el for el in page if el.tag == "Video"]
            if len(page) < size:
                return items
            start += size


# -------------------------------------------------------------------- playlist items


@dataclass
class Item:
    rating_key: str
    name: str
    file: str | None
    shots: list[tuple[str, str]] = field(default_factory=list)  # (zip name, temp path)
    error: str | None = None
    notes: list[str] = field(default_factory=list)


def safe_name(s: str) -> str:
    """Make a title safe to use as a filename on macOS, Windows and Linux."""
    s = s.replace(": ", " - ").replace(":", "-").replace("/", "-").replace("\\", "-")
    s = re.sub(r'[*?"<>|\x00-\x1f]', "", s)
    s = re.sub(r"\s+", " ", s).strip().rstrip(".")
    return s or "Untitled"


def display_title(v: ET.Element) -> str:
    """"Movie Title (2013)" for movies, "Show - S01E02 - Title" for TV episodes."""
    if v.get("type") == "episode":
        show = v.get("grandparentTitle", "")
        season, ep = v.get("parentIndex"), v.get("index")
        code = f"S{int(season):02d}E{int(ep):02d}" if season and ep else ""
        return " - ".join(x for x in (show, code, v.get("title", "")) if x)
    title, year = v.get("title", ""), v.get("year")
    return f"{title} ({year})" if year else title


def to_item(v: ET.Element) -> Item:
    medias = v.findall("Media")
    # Several versions of one movie: prefer the 1080p one, else the smallest
    # one that is at least 1080p, else the biggest there is.
    medias.sort(key=lambda m: (int(m.get("width") or 0) < 1800, abs(int(m.get("width") or 0) - 1920)))
    part = medias[0].find("Part") if medias else None
    return Item(
        rating_key=v.get("ratingKey", ""),
        name=safe_name(display_title(v)),
        file=part.get("file") if part is not None else None,
    )


def name_from_file(path: str) -> str:
    """"Movie Title (2013) {imdb-tt0000000} [1080p].mkv" -> "Movie Title (2013)"; "the.big.match.mp4" -> "the big match"."""
    stem = os.path.splitext(os.path.basename(path))[0]
    stem = re.sub(r"\s*(\{[^}]*\}|\[[^\]]*\])", "", stem)  # Plex/scene tags
    if " " not in stem:
        stem = re.sub(r"[._]+", " ", stem)
    return stem.strip()


def local_item(path: str, name: str | None) -> Item:
    """A video file on this Mac, instead of a Plex playlist entry."""
    full = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(full):
        sys.exit(f"No such video file: {path}")
    return Item(rating_key=full, name=safe_name(name or name_from_file(full)), file=full)


def dedupe(items: list[Item]) -> list[Item]:
    seen, unique = set(), []
    for it in items:  # same movie listed twice in a playlist -> screenshot it once
        if it.rating_key not in seen:
            seen.add(it.rating_key)
            unique.append(it)
    counts, used = Counter(it.name for it in unique), Counter()
    for it in unique:  # two different items with the same title and year
        if counts[it.name] > 1:
            used[it.name] += 1
            it.name = f"{it.name} [{used[it.name]}]"
    return unique


def parse_path_maps(raw: list[str]) -> list[tuple[str, str]]:
    maps = []
    for m in raw:
        if "=" not in m:
            sys.exit(f"--path-map needs PLEX_PATH=LOCAL_PATH, got: {m}")
        src, dst = m.split("=", 1)
        maps.append((src.rstrip("/\\"), dst.rstrip("/\\")))
    return maps


def find_local_file(plex_path: str, path_maps: list[tuple[str, str]]) -> str:
    """Translate the path Plex sees on the NAS into one that works on this Mac."""
    for src, dst in path_maps:
        if plex_path == src or plex_path.startswith(src + "/"):
            return dst + plex_path[len(src):]
    if os.path.exists(plex_path):
        return plex_path
    # /share/CACHEDEV1_DATA/KidsMovies/x.mkv -> /Volumes/KidsMovies/x.mkv
    parts = [p for p in re.split(r"[\\/]", plex_path) if p]
    for i in range(len(parts) - 1):
        cand = os.path.join("/Volumes", *parts[i:])
        if os.path.exists(cand):
            return cand
    raise RuntimeError(
        f"can't find {plex_path} on this Mac. Mount that NAS share in Finder "
        "(Go > Connect to Server) or pass --path-map PLEX_PATH=LOCAL_PATH"
    )


# ------------------------------------------------------------------------- ffmpeg

# NAS reads can hiccup (e.g. a disk spinning up); those are worth a retry.
TRANSIENT_RE = re.compile(r"Input/output error|Resource temporarily unavailable|timed out|"
                          r"Operation timed out|Stale NFS|Connection reset", re.IGNORECASE)


def run(cmd: list[str], timeout: int = 600, retries: int = 3) -> subprocess.CompletedProcess:
    for attempt in range(retries + 1):
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        except subprocess.TimeoutExpired:
            r = subprocess.CompletedProcess(cmd, 1, "", "timed out")
        if r.returncode == 0 or attempt == retries or not TRANSIENT_RE.search(r.stderr):
            return r
        time.sleep(3 * (attempt + 1))
    return r


@dataclass
class Video:
    path: str
    width: int
    height: int
    sar: float
    duration: float
    hdr: bool
    matrix: str  # colour matrix of the frames that reach the final scale step
    full_range: bool
    interlaced: bool
    crop: tuple[int, int, int, int] | None = None  # w, h, x, y

    @property
    def deinterlace(self) -> list[str]:
        return ["bwdif=mode=send_frame:deint=interlaced"] if self.interlaced else []

    @property
    def picture(self) -> tuple[int, int]:
        """Stored size of the actual picture, after cropping bars."""
        return (self.crop[0], self.crop[1]) if self.crop else (self.width, self.height)

    def output_size(self) -> tuple[int, int]:
        """Fit the picture (at its display aspect ratio) inside 1920x1080."""
        w, h = self.picture
        display_w = w * self.sar
        s = min(TARGET_W / display_w, TARGET_H / h)
        return 2 * round(display_w * s / 2), 2 * round(h * s / 2)

    def prep_filters(self) -> list[str]:
        """Everything before scaling: crop, then HDR -> SDR."""
        f = []
        if self.crop:
            f.append("crop={}:{}:{}:{}".format(*self.crop))
        if self.hdr:
            f.append(HDR_TO_SDR)
        return f


def probe(path: str) -> Video:
    r = run([
        "ffprobe", "-v", "error", "-select_streams", "V:0",
        "-show_entries",
        "stream=width,height,sample_aspect_ratio,color_space,color_transfer,color_range,field_order"
        ":format=duration",
        "-of", "json", path,
    ], timeout=180)
    if r.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {r.stderr.strip()[-300:]}")
    info = json.loads(r.stdout or "{}")
    if not info.get("streams"):
        raise RuntimeError("no video stream found")
    s = info["streams"][0]
    w, h = int(s["width"]), int(s["height"])
    num, _, den = (s.get("sample_aspect_ratio") or "1:1").partition(":")
    sar = int(num) / int(den) if num.isdigit() and den.isdigit() and int(num) and int(den) else 1.0
    hdr = s.get("color_transfer") in HDR_TRANSFERS
    if hdr:
        matrix = "bt709"  # the tone-mapping step outputs BT.709
    else:
        # Untagged video: assume BT.709 for HD and BT.601 for SD, as players do.
        matrix = MATRICES.get(s.get("color_space", ""), "bt709" if h >= 600 or w >= 1000 else "smpte170m")
    duration = float(info.get("format", {}).get("duration") or 0)
    if duration < 1:
        raise RuntimeError("couldn't determine the video's length")
    return Video(
        path=path, width=w, height=h, sar=sar, duration=duration, hdr=hdr, matrix=matrix,
        full_range=s.get("color_range") == "pc",
        interlaced=s.get("field_order") in ("tt", "bb", "tb", "bt"),
    )


CROP_RE = re.compile(r"crop=(\d+):(\d+):(\d+):(\d+)")


def detect_crop(v: Video, samples: int = 12) -> tuple[int, int, int, int] | None:
    """Find black bars baked into the picture.

    Samples frames across the whole film and keeps the union of the picture
    areas, so a dark scene can't fool it into cropping real picture.
    """
    boxes = []
    for k in range(samples):
        t = v.duration * (0.1 + 0.8 * k / (samples - 1))
        vf = ",".join(v.deinterlace + ["cropdetect=limit=24:round=2:reset=0"])
        r = run(["ffmpeg", "-hide_banner", "-nostdin", "-ss", f"{t:.3f}", "-i", v.path,
                 "-map", "0:V:0", "-frames:v", "10", "-vf", vf, "-f", "null", "-"], timeout=300)
        found = CROP_RE.findall(r.stderr)
        if found:
            boxes.append(tuple(map(int, found[-1])))
    if not boxes:
        return None
    left = min(b[2] for b in boxes)
    top = min(b[3] for b in boxes)
    right = v.width - max(b[2] + b[0] for b in boxes)
    bottom = v.height - max(b[3] + b[1] for b in boxes)
    # Ignore slivers of a few pixels (encoder edge noise), keep everything even.
    left, right = (left, right) if left + right >= 8 else (0, 0)
    top, bottom = (top, bottom) if top + bottom >= 8 else (0, 0)
    left, top = left // 2 * 2, top // 2 * 2
    w = (v.width - left - right) // 2 * 2
    h = (v.height - top - bottom) // 2 * 2
    if (w, h) == (v.width, v.height) or w * h < 0.5 * v.width * v.height:
        return None  # nothing to crop, or a suspiciously large crop
    return w, h, left, top


FRAME_RE = re.compile(r"\] frame:(\d+)\s+pts:")
STAT_RE = re.compile(r"\] lavfi\.(?:signalstats|siti)\.(YAVG|YLOW|YHIGH|si)=([\d.]+)")


@dataclass
class Frame:
    seek: float  # where ffmpeg was asked to seek
    index: int  # frame number after that seek
    avg: float  # brightness
    spread: float  # contrast
    detail: float  # spatial information at 640px

    @property
    def good(self) -> bool:
        return self.avg >= MIN_AVG_LUMA and self.spread >= MIN_LUMA_SPREAD and self.detail >= MIN_DETAIL

    @property
    def time(self) -> str:
        s = int(self.seek)
        return f"{s // 3600}:{s // 60 % 60:02d}:{s % 60:02d}"


def score_window(v: Video, seek: float, window: float) -> list[Frame]:
    """Brightness, contrast and detail for every frame in `window` seconds from `seek`."""
    vf = ",".join(v.deinterlace + v.prep_filters() + ANALYSIS_FILTERS)
    r = run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "info", "-ss", f"{seek:.3f}",
             "-i", v.path, "-map", "0:V:0", "-t", f"{window:.3f}", "-vf", vf, "-f", "null", "-"])
    frames, cur = [], None
    for line in r.stderr.splitlines():
        if FRAME_RE.search(line):
            cur = {}
            frames.append(cur)
        elif cur is not None and (m := STAT_RE.search(line)):
            cur[m.group(1)] = float(m.group(2))
    return [
        Frame(seek, i, f["YAVG"], f["YHIGH"] - f["YLOW"], f["si"])
        for i, f in enumerate(frames)
        if {"YAVG", "YLOW", "YHIGH", "si"} <= f.keys()
    ]


def pick_frame(v: Video, a: float, b: float, tries: int, window: float, rng: random.Random) -> Frame | None:
    """Find a good frame at a random moment between a and b seconds.

    Tries random moments until one has good frames, then takes the most
    detailed frame around it (the sharpest, so no motion blur). If no moment
    passes, settles for the best frame it saw.
    """
    seen = []
    for _ in range(tries):
        frames = score_window(v, rng.uniform(a, b), window)
        good = [f for f in frames if f.good]
        if good:
            return max(good, key=lambda f: f.detail)
        seen += frames
    return max(seen, key=lambda f: (f.avg >= MIN_AVG_LUMA, f.detail), default=None)


def save_frame(v: Video, f: Frame, out: str, fmt: str) -> None:
    """Re-decode the chosen frame and write it at full quality."""
    out_w, out_h = v.output_size()
    scale = (
        f"scale={out_w}:{out_h}"
        ":flags=lanczos+accurate_rnd+full_chroma_int+full_chroma_inp"
        f":in_color_matrix={v.matrix}:in_range={'pc' if v.full_range and not v.hdr else 'tv'}"
        ":out_range=pc"
    )
    vf = ",".join(
        v.deinterlace + [f"select=eq(n\\,{f.index})"] + v.prep_filters()
        + [scale, "setsar=1", "format=rgb24"]
    )
    codec = ["-c:v", "png", "-pred", "mixed"] if fmt == "png" else \
            ["-c:v", "mjpeg", "-q:v", "2", "-pix_fmt", "yuvj444p"]
    r = run(["ffmpeg", "-hide_banner", "-nostdin", "-y", "-ss", f"{f.seek:.3f}", "-i", v.path,
             "-map", "0:V:0", "-vf", vf, "-frames:v", "1", "-fps_mode", "passthrough",
             *codec, "-update", "1", out])
    if r.returncode != 0 or not os.path.exists(out) or os.path.getsize(out) == 0:
        tail = r.stderr.strip().splitlines()[-1:] or ["unknown error"]
        raise RuntimeError(f"ffmpeg couldn't save the frame: {tail[0]}")


def screenshot_item(item: Item, args, path_maps, tmpdir: str, idx: int) -> None:
    if not item.file:
        raise RuntimeError("Plex has no file for this item (unavailable?)")
    v = probe(find_local_file(item.file, path_maps))
    if not args.keep_bars:
        v.crop = detect_crop(v)

    out_w, out_h = v.output_size()
    item.notes.append(f"{out_w}x{out_h}")
    if v.crop:
        item.notes.append(f"bars cropped from {v.width}x{v.height}")
    if v.hdr:
        item.notes.append("HDR tone-mapped")
    if v.interlaced:
        item.notes.append("deinterlaced")
    pic_w, pic_h = v.picture
    if out_w > pic_w * v.sar * 1.05 or out_h > pic_h * 1.05:
        item.notes.append(f"UPSCALED from {v.width}x{v.height}, source is below 1080p")

    lo, hi = v.duration * args.skip_start, v.duration * (1 - args.skip_end)
    hi = min(hi, v.duration - args.window - 1)
    seg = (hi - lo) / args.count
    rng = random.Random(f"{args.seed}:{item.rating_key}") if args.seed is not None else random.Random()

    times = []
    for n in range(1, args.count + 1):
        a, b = lo + (n - 1) * seg, lo + n * seg
        best = pick_frame(v, a, b, args.tries, args.window, rng)
        if best is None:
            raise RuntimeError(f"couldn't read any frames for screenshot {n}")
        out = os.path.join(tmpdir, f"{idx:04d}_{n}.{args.format}")
        save_frame(v, best, out, args.format)
        item.shots.append((f"{item.name} {n}.{args.format}", out))
        times.append(best.time + ("" if best.good else " (best available)"))
    item.notes.insert(0, "at " + ", ".join(times))


# --------------------------------------------------------------------------- main


def main() -> int:
    load_env()
    p = argparse.ArgumentParser(
        description="High-quality 1080p screenshots of every video in a Plex playlist, or of video files.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__.split("Usage:", 1)[1],
    )
    p.add_argument("playlist", nargs="?", help="playlist name, ratingKey, or Plex Web URL")
    p.add_argument("--list", action="store_true", help="list video playlists and exit")
    p.add_argument("--plex-url", default=os.environ.get("PLEX_URL", DEFAULT_PLEX_URL),
                   help=f"Plex server URL (env PLEX_URL, default {DEFAULT_PLEX_URL})")
    p.add_argument("--token", default=os.environ.get("PLEX_TOKEN"),
                   help="Plex token (env PLEX_TOKEN); not needed if your LAN is allowed without auth")
    p.add_argument("-n", "--count", type=int, default=3, help="screenshots per video (default 3)")
    p.add_argument("--video", nargs="+", metavar="FILE", help="video files on this Mac, instead of a Plex playlist")
    p.add_argument("--name", help="the answer to name a single --video's screenshots after (default: its file name)")
    p.add_argument("-o", "--output", help='zip path (default "<playlist> screenshots.zip")')
    p.add_argument("--out-dir", metavar="DIR",
                   help="write the pictures into this folder instead of a zip (e.g. theme/art/frames); "
                        "pictures with the same name are replaced")
    p.add_argument("--format", choices=("png", "jpg"), default="png",
                   help="png is lossless, ~2 MB each (default); jpg is ~200 KB and looks the same")
    p.add_argument("--tries", type=int, default=8,
                   help="random moments to try per screenshot before settling for the best seen (default 8)")
    p.add_argument("--window", type=float, default=2.0,
                   help="seconds of video scored around each moment (default 2)")
    p.add_argument("--keep-bars", action="store_true", help="don't crop black bars")
    p.add_argument("--path-map", action="append", default=[], metavar="PLEX_PATH=LOCAL_PATH",
                   help="where Plex's files are on this Mac, if not under /Volumes (repeatable)")
    p.add_argument("--skip-start", type=float, default=0.08,
                   help="fraction of runtime to skip at the start (default 0.08)")
    p.add_argument("--skip-end", type=float, default=0.12,
                   help="fraction of runtime to skip at the end / credits (default 0.12)")
    p.add_argument("--seed", help="random seed, for repeatable picks")
    args = p.parse_args()

    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            sys.exit(f"{tool} not found on PATH (brew install ffmpeg)")
    if args.count < 1 or args.tries < 1 or args.window <= 0:
        sys.exit("--count and --tries must be at least 1, and --window above 0")
    if not 0 <= args.skip_start < 1 or not 0 <= args.skip_end < 1 or args.skip_start + args.skip_end >= 1:
        sys.exit("--skip-start and --skip-end are fractions of the runtime and must add up to less than 1")

    if args.output and args.out_dir:
        sys.exit("Use either --output (a zip) or --out-dir (a folder), not both")

    if args.video:
        if args.playlist or args.list:
            sys.exit("Use either --video or a Plex playlist, not both")
        if args.name and len(args.video) > 1:
            sys.exit("--name only works with a single --video; the others are named after their files")
        items = dedupe([local_item(f, args.name) for f in args.video])
        title = items[0].name if len(items) == 1 else "Videos"
    else:
        if args.name:
            sys.exit("--name only works with --video; Plex videos are named after their title and year")
        plex = Plex(args.plex_url, args.token)
        if args.list or not args.playlist:
            playlists = plex.video_playlists()
            if not playlists:
                print("No video playlists on this server.")
            for pl in playlists:
                smart = "  (smart)" if pl["smart"] else ""
                print(f"{pl['key']:>8}  {pl['title']}  [{pl['count']} items]{smart}")
            return 0
        key, title = plex.resolve_playlist(args.playlist)
        items = dedupe([to_item(v) for v in plex.playlist_items(key)])
        if not items:
            sys.exit(f'Playlist "{title}" has no videos.')
    dest = args.out_dir or args.output or f"{safe_name(title)} screenshots.zip"
    path_maps = parse_path_maps(args.path_map)

    print(f'"{title}": {len(items)} videos, {args.count} screenshots each -> {dest}')
    with tempfile.TemporaryDirectory(prefix="plexshots-") as tmpdir:
        for i, it in enumerate(items):
            start = time.time()
            try:
                screenshot_item(it, args, path_maps, tmpdir, i)
            except Exception as e:  # noqa: BLE001 - report it and carry on with the rest
                it.error = str(e)
            status = f"FAILED: {it.error}" if it.error else "; ".join(it.notes)
            print(f"[{i + 1}/{len(items)}] {it.name} ({time.time() - start:.0f}s): {status}", flush=True)

        good = [it for it in items if not it.error]
        if not good:
            print("No screenshots were taken; no zip written.", file=sys.stderr)
            return 1
        if args.out_dir:
            os.makedirs(args.out_dir, exist_ok=True)
            for it in good:
                for arcname, path in it.shots:
                    shutil.copyfile(path, os.path.join(args.out_dir, arcname))
        else:
            os.makedirs(os.path.dirname(os.path.abspath(dest)), exist_ok=True)
            with zipfile.ZipFile(dest, "w", zipfile.ZIP_STORED) as zf:  # images are already compressed
                for it in good:
                    for arcname, path in it.shots:
                        zf.write(path, arcname)

    failed = [it for it in items if it.error]
    print(f"\nWrote {dest}: {sum(len(it.shots) for it in good)} screenshots from {len(good)} videos.")
    if failed:
        print(f"{len(failed)} failed: " + ", ".join(it.name for it in failed))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)

"""Isolated local server with a simulated TMDB API and geometric image fixtures."""
import io
import json
import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from PIL import Image, ImageDraw

if not os.environ.get("STUB_DATA_DIR"):
    raise SystemExit("Set STUB_DATA_DIR to an isolated test directory.")
os.environ.setdefault("STUB_SEED_FILE", str(Path(__file__).with_name("example-screenings.json")))

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server

MOVIE = {
    "id": 900001,
    "title": "Midnight Signal",
    "release_date": "2030-01-01",
    "original_language": "en",
    "overview": "Synthetic test record for checking the movie confirmation flow.",
    "poster_path": "/test-poster.png",
}

def upstream(request, timeout):
    parsed = urlsplit(getattr(request, "full_url", request))
    if parsed.netloc == "api.themoviedb.org":
        query = parse_qs(parsed.query)
        if not query.get("api_key") and not request.get_header("Authorization"):
            raise AssertionError("Expected a TMDB credential")
        if parsed.path.endswith("/search/movie"):
            payload = {"results": [MOVIE] if "Midnight Signal" in query.get("query", [""])[0] else []}
        elif parsed.path.endswith("/images"):
            payload = {
                group: [dict(file_path=f"/test-{name}.png", width=240, height=120,
                             iso_639_1=language, vote_average=7.5, vote_count=5)]
                for group, name, language in (("posters", "poster", "ja"), ("backdrops", "backdrop", None), ("logos", "logo", "en"))
            }
        else:
            payload = MOVIE
        return io.BytesIO(json.dumps(payload).encode())
    logo = "logo" in parsed.path
    art = Image.new("RGBA", (240, 120), (0, 0, 0, 0) if logo else "#314659")
    draw = ImageDraw.Draw(art)
    draw.polygon([(15, 100), (110, 10), (220, 100)], fill="#ddad55")
    buffer = io.BytesIO()
    art.save(buffer, "PNG")
    buffer.seek(0)
    return buffer

server.urlopen = upstream
server.app.run(host="127.0.0.1", port=8781, debug=False)

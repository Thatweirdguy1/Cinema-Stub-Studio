import base64
import binascii
import hashlib
import io
import json
import os
import re
import shutil
import sqlite3
import sys
import threading
from time import sleep
import uuid
import webbrowser
from contextlib import contextmanager
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zipfile import BadZipFile, ZipFile, ZIP_DEFLATED

from flask import Flask, abort, jsonify, request, send_file
from PIL import Image, UnidentifiedImageError
from defusedxml.ElementTree import fromstring, tostring
from defusedxml.common import DefusedXmlException
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parent
env_file = ROOT / ".env"
if env_file.is_file():
    for line in env_file.read_text(encoding="utf-8-sig").splitlines():
        key, separator, value = line.partition("=")
        if separator and key.strip() in {"TMDB_API_KEY", "TMDB_READ_TOKEN", "STUB_PORT", "STUB_DATA_DIR"} and value.strip():
            os.environ.setdefault(key.strip(), value.strip().strip('"'))
DATA = Path(os.environ.get("STUB_DATA_DIR", ROOT / "data")).resolve()
ASSETS = DATA / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)
Image.MAX_IMAGE_PIXELS = 30_000_000
app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 80 * 1024 * 1024


@app.after_request
def safe_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self' blob: data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-src blob:; object-src 'none'; base-uri 'none'; form-action 'self'"
    return response


@contextmanager
def db():
    connection = sqlite3.connect(DATA / "studio.sqlite3", timeout=10)
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def rows(connection, table):
    return [json.loads(value) for value, in connection.execute(f"SELECT value FROM {table} ORDER BY rowid")]


def put(connection, table, value):
    connection.execute(
        f"INSERT INTO {table} VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
        (str(value["id"]), json.dumps(value, ensure_ascii=False)),
    )


def initialize():
    with db() as connection:
        connection.execute("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        for table in ("screenings", "designs", "uploads"):
            connection.execute(f"CREATE TABLE IF NOT EXISTS {table} (id TEXT PRIMARY KEY, value TEXT NOT NULL)")
        if connection.execute("SELECT 1 FROM settings WHERE key='migrated'").fetchone():
            return
        seed = os.environ.get("STUB_SEED_FILE")
        sources = [Path(seed)] if seed else [ROOT / "bookings.json", ROOT / "library.json"]
        for source in sources:
            if source.exists():
                backup = DATA / f"{source.stem}-v2.backup.json"
                if not backup.exists():
                    shutil.copy2(source, backup)
                for row in json.loads(source.read_text(encoding="utf-8-sig")):
                    put(connection, "screenings", row)
        setting(connection, "migrated", True)


def setting(connection, key, value=None):
    if value is not None:
        connection.execute("INSERT OR REPLACE INTO settings VALUES (?, ?)", (key, json.dumps(value)))
        return value
    row = connection.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return json.loads(row[0]) if row else None


@app.before_request
def local_only():
    if request.host.split(":")[0] not in {"127.0.0.1", "localhost"}:
        abort(403)
    origin = request.headers.get("Origin")
    if origin and origin != f"http://{request.host}":
        abort(403)


@app.errorhandler(HTTPError)
def upstream_http(error):
    if error.code in {401, 403}:
        message = "TMDB rejected the request. Check your credential in Settings."
    elif error.code == 404:
        message = "TMDB could not find this movie or image."
    elif error.code == 429:
        message = "TMDB is limiting requests. Wait a moment and try again."
    else:
        message = f"TMDB returned HTTP {error.code}. Try again in a moment."
    return jsonify(error=message), 502


@app.errorhandler(URLError)
@app.errorhandler(TimeoutError)
def upstream_connection(error):
    return jsonify(error="TMDB did not respond. Try again in a moment."), 502


@app.errorhandler(400)
@app.errorhandler(413)
def invalid(error):
    return jsonify(error=error.description), error.code


@app.get("/api/state")
def state():
    with db() as connection:
        return jsonify(**{table: rows(connection, table) for table in ("screenings", "designs", "uploads")},
                       settings=setting(connection, "preferences") or {},
                       connected=bool(credential(connection)))


@app.put("/api/<kind>/<id>")
def save(kind, id):
    if kind not in {"screenings", "designs"}:
        abort(404)
    value = request.get_json()
    if not isinstance(value, dict) or (kind == "screenings" and not str(value.get("title", "")).strip()):
        abort(400, "A movie title is required.")
    with db() as connection:
        put(connection, kind, {**value, "id": id})
    return jsonify(ok=True)


@app.put("/api/preferences")
def preferences():
    with db() as connection:
        setting(connection, "preferences", request.get_json())
    return jsonify(ok=True)


def credential(connection):
    return setting(connection, "tmdb") or os.getenv("TMDB_READ_TOKEN") or os.getenv("TMDB_API_KEY")


@app.put("/api/credential")
def save_credential():
    key = request.get_json().get("credential", "").strip()
    if key and not re.fullmatch(r"[a-zA-Z0-9._-]{20,1024}", key):
        abort(400, "Enter a valid TMDB API key or read access token.")
    with db() as connection:
        setting(connection, "tmdb", key)
    return jsonify(ok=True)


def tmdb(path, params):
    with db() as connection:
        key = credential(connection)
    if not key:
        abort(400, "Add a TMDB API key or read access token in Settings.")
    headers = {}
    if len(key) > 50:
        headers["Authorization"] = f"Bearer {key}"
    else:
        params["api_key"] = key
    upstream = Request(f"https://api.themoviedb.org/3/{path}?{urlencode(params)}", headers=headers)
    for attempt in range(2):
        try:
            with urlopen(upstream, timeout=10) as response:
                return json.load(response)
        except HTTPError as error:
            if attempt or error.code not in {500, 502, 503, 504}:
                raise
        except (URLError, TimeoutError):
            if attempt:
                raise
        sleep(0.35)


@app.get("/api/tmdb/search")
def search():
    params = {"query": request.args.get("query", ""), "include_adult": "false"}
    if request.args.get("year"):
        params["year"] = request.args["year"]
    return jsonify(tmdb("search/movie", params))


@app.get("/api/tmdb/movie/<int:id>")
def movie(id):
    cached = DATA / f"tmdb-movie-{id}.json"
    details = json.loads(cached.read_text(encoding="utf-8")) if cached.is_file() else None
    details_only = request.args.get("details") == "1"
    if details is None:
        details = tmdb(f"movie/{id}", {})
        store_movie_cache(cached, details)
    if details_only:
        return jsonify({key: value for key, value in details.items() if key != "images"})
    if "images" not in details:
        details["images"] = tmdb(f"movie/{id}/images", {})
        store_movie_cache(cached, details)
    return jsonify(details)


def store_movie_cache(path, details):
    temporary = path.with_name(f"{uuid.uuid4().hex}.tmp")
    temporary.write_text(json.dumps(details), encoding="utf-8")
    temporary.replace(path)


@app.get("/api/image/<size>/<name>")
def image(size, name):
    if size not in {"original", "w185", "w300", "w500"} or not re.fullmatch(r"[\w-]+\.(jpg|png|webp|svg)", name, re.ASCII):
        abort(404)
    if name.endswith(".svg"):
        size = "original"
    cached = ASSETS / f"tmdb-{size}-{name}"
    if not cached.exists():
        with urlopen(f"https://image.tmdb.org/t/p/{size}/{name}", timeout=20) as response:
            content = response.read(30 * 1024 * 1024 + 1)
        if len(content) > 30 * 1024 * 1024:
            abort(413)
        temporary = cached.with_name(f"{uuid.uuid4().hex}.tmp")
        temporary.write_bytes(content)
        temporary.replace(cached)
    return send_file(cached, max_age=86400)


SVG_TAGS = set("svg g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath mask title desc".split())
SVG_ATTRS = set("id viewBox width height x y x1 y1 x2 y2 cx cy r rx ry fx fy d points transform fill stroke fill-rule clip-rule stroke-width stroke-linecap stroke-linejoin stroke-dasharray opacity fill-opacity stroke-opacity stop-color stop-opacity offset gradientUnits gradientTransform spreadMethod clip-path mask preserveAspectRatio".split())


def safe_svg(data):
    root = fromstring(data, forbid_dtd=True)
    for element in root.iter():
        if element.tag.rsplit("}", 1)[-1] not in SVG_TAGS:
            raise ValueError("Unsupported SVG element")
        for key, value in element.attrib.items():
            if key not in SVG_ATTRS or ("url" in value.lower() and not re.fullmatch(r"url\(#[\w.-]+\)", value)):
                raise ValueError("Unsupported SVG attribute")
    if root.tag not in {"svg", "{http://www.w3.org/2000/svg}svg"}:
        raise ValueError("Invalid SVG root")
    if root.tag == "svg":
        root.set("xmlns", "http://www.w3.org/2000/svg")
    return tostring(root)


@app.post("/api/uploads")
def upload():
    file = request.files.get("file")
    if not file:
        abort(400, "Choose a file.")
    suffix = Path(file.filename).suffix.lower()
    data = file.read(20 * 1024 * 1024 + 1)
    if len(data) > 20 * 1024 * 1024:
        abort(413, "Files may be up to 20 MB.")
    width = height = 0
    thumb = None
    try:
        if suffix == ".svg":
            data = safe_svg(data)
        elif suffix in {".woff", ".woff2", ".ttf", ".otf"}:
            if data[:4] != {".woff": b"wOFF", ".woff2": b"wOF2", ".ttf": b"\x00\x01\x00\x00", ".otf": b"OTTO"}[suffix]:
                raise ValueError("Invalid font")
        else:
            with Image.open(io.BytesIO(data)) as picture:
                suffix = {"PNG": ".png", "JPEG": ".jpg", "WEBP": ".webp"}[picture.format]
                width, height = picture.size
                picture.load()
                thumbnail = picture.convert("RGBA")
                thumbnail.thumbnail((420, 420))
                thumb = io.BytesIO()
                thumbnail.save(thumb, "WEBP", quality=82)
    except (ValueError, KeyError, SyntaxError, OSError, DefusedXmlException, Image.DecompressionBombError):
        abort(400, "Choose a valid PNG, JPEG, WebP, supported SVG, or font file.")
    id = hashlib.sha256(data).hexdigest()
    (ASSETS / (id + suffix)).write_bytes(data)
    value = {"id": id, "name": request.form.get("name", "Uploaded artwork").strip()[:100] or "Uploaded artwork",
             "url": f"/api/assets/{id}{suffix}", "font": suffix in {".woff", ".woff2", ".ttf", ".otf"},
             "width": width, "height": height}
    if thumb is not None:
        (ASSETS / f"{id}-thumb.webp").write_bytes(thumb.getvalue())
        value["thumb"] = f"/api/assets/{id}-thumb.webp"
    with db() as connection:
        put(connection, "uploads", value)
    return jsonify(value)


@app.get("/api/assets/<name>")
def asset(name):
    if not re.fullmatch(r"[0-9a-f]{64}(?:-thumb)?\.(png|jpg|webp|svg|woff2?|ttf|otf)", name):
        abort(404)
    path = ASSETS / name
    if not path.is_file():
        abort(404)
    return send_file(path, max_age=86400)


def make_backup():
    output = io.BytesIO()
    with db() as connection, ZipFile(output, "w", ZIP_DEFLATED) as archive:
        state = {table: rows(connection, table) for table in ("screenings", "designs", "uploads")}
        state["settings"] = setting(connection, "preferences") or {}
        archive.writestr("studio.json", json.dumps(state, ensure_ascii=False, indent=2))
        for path in ASSETS.iterdir():
            if re.fullmatch(r"(?:[0-9a-f]{64}(?:-thumb)?|tmdb-(?:original|w185|w300|w500)-[\w-]+)\.(?:png|jpg|webp|svg|woff2?|ttf|otf)", path.name):
                archive.write(path, "assets/" + path.name)
        for path in DATA.glob("tmdb-movie-*.json"):
            if re.fullmatch(r"tmdb-movie-\d+\.json", path.name):
                archive.write(path, "movie-cache/" + path.name)
    output.seek(0)
    return output


@app.get("/api/backup")
def backup():
    return send_file(make_backup(), mimetype="application/zip", as_attachment=True, download_name="cinema-stub-backup.zip")


@app.post("/api/restore")
def restore():
    incoming = request.files.get("file")
    if not incoming:
        abort(400, "Choose a Studio backup ZIP.")
    try:
        with ZipFile(incoming.stream) as archive:
            if sum(item.file_size for item in archive.infolist()) > 200 * 1024 * 1024:
                raise ValueError
            state = json.loads(archive.read("studio.json"))
            tables = ("screenings", "designs", "uploads")
            for table in tables:
                if not isinstance(state[table], list) or any(not isinstance(row, dict) or not row.get("id") for row in state[table]):
                    raise ValueError
            files = {}
            cached_movies = {}
            for name in archive.namelist():
                match = re.fullmatch(r"assets/([0-9a-f]{64}(?:-thumb)?|tmdb-(?:original|w185|w300|w500)-[\w-]+)(\.(?:png|jpg|webp|svg|woff2?|otf|ttf))", name)
                if match:
                    raw = archive.read(name)
                    if re.fullmatch(r"[0-9a-f]{64}", match[1]) and hashlib.sha256(raw).hexdigest() != match[1]:
                        raise ValueError
                    if match[2] == ".svg":
                        cleaned = safe_svg(raw)
                        if match[1].startswith("tmdb-"):
                            raw = cleaned
                    files[match[1] + match[2]] = raw
                elif re.fullmatch(r"movie-cache/tmdb-movie-\d+\.json", name):
                    metadata = archive.read(name)
                    if not isinstance(json.loads(metadata), dict):
                        raise ValueError
                    cached_movies[name.split("/")[1]] = metadata
        previous = DATA / f"before-restore-{uuid.uuid4().hex}.zip"
        previous.write_bytes(make_backup().getbuffer())
        with db() as connection:
            for name, raw in files.items():
                if not (ASSETS / name).exists():
                    (ASSETS / name).write_bytes(raw)
            for name, raw in cached_movies.items():
                if not (DATA / name).exists():
                    (DATA / name).write_bytes(raw)
            for table in tables:
                for row in state[table]:
                    put(connection, table, row)
            setting(connection, "preferences", state.get("settings", {}))
    except (OSError, ValueError, KeyError, TypeError, SyntaxError, DefusedXmlException, BadZipFile):
        abort(400, "The Studio backup could not be read.")
    return jsonify(ok=True)


@app.post("/api/export")
def export():
    job = request.get_json()
    fmt = job.get("format")
    if fmt not in {"png", "jpg", "pdf", "zip"}:
        abort(400, "Choose an export format.")
    duplex = job.get("duplex")
    if duplex is not None and (fmt != "pdf" or duplex not in {"long", "short"}):
        abort(400, "Two-sided printing requires a PDF and a valid flip edge.")
    dpi = int(job["dpi"])
    if not 72 <= dpi <= 1200 or not 1 <= len(job["tickets"]) <= 100:
        abort(400, "Invalid resolution or ticket count.")
    output = io.BytesIO()
    rendered = []
    copies = [ticket.get("copies", 1) for ticket in job["tickets"]]
    if any(type(count) is not int or not 1 <= count <= 100 for count in copies) or sum(copies) > 100:
        abort(400, "A print job can contain up to 100 tickets.")
    for ticket, count in zip(job["tickets"], copies):
        width, height = float(ticket["width"]), float(ticket["height"])
        if not 0.5 <= width <= 24 or not 0.5 <= height <= 24:
            abort(400, "Ticket dimensions must be between 0.5 and 24 inches.")
        size = (round(width * dpi), round(height * dpi))
        front = encode_ticket(ticket["image"], size, dpi, fmt)
        back = encode_ticket(ticket["back"], size, dpi, "png") if duplex and ticket.get("back") else None
        rendered.extend([(front, back, width * 72, height * 72)] * count)
    if fmt == "pdf":
        sheet = {"A4": (595.2756, 841.8898), "A3": (841.8898, 1190.5512)}.get(job.get("sheet"))
        margin = max(0, min(72, float(job.get("margin", 0.25)) * 72))
        bleed = max(0, min(18, float(job.get("bleed", 0)) * 72))
        pdf = canvas.Canvas(output)
        x = y = row_height = 0
        positions = []
        def finish_sheet():
            for reverse in range(2 if duplex else 1):
                pdf.setPageSize((page_w, page_h))
                for front, back, left, bottom, w, h in positions:
                    blob = back if reverse else front
                    if reverse:
                        if (duplex == "long") == (page_h >= page_w):
                            left = page_w - left - w
                        else:
                            bottom = page_h - bottom - h
                    draw_ticket(pdf, blob, left, bottom, w, h, dpi, bleed, job.get("guides"))
                pdf.showPage()
            positions.clear()
        for front, back, w, h in rendered:
            page_w, page_h = sheet or (w + 2 * bleed, h + 2 * bleed)
            if sheet and (w + 2 * (margin + bleed) > page_w or h + 2 * (margin + bleed) > page_h):
                abort(400, "The ticket does not fit on the selected sheet.")
            if not sheet:
                x, y = -margin, -margin
            if sheet and x + w + 2 * bleed > page_w - 2 * margin:
                x, y, row_height = 0, y + row_height + 6, 0
            if sheet and y + h + 2 * bleed > page_h - 2 * margin:
                finish_sheet()
                x = y = row_height = 0
            left, bottom = margin + x + bleed, page_h - margin - y - bleed - h
            positions.append((front, back, left, bottom, w, h))
            x += w + 2 * bleed + 6
            row_height = max(row_height, h + 2 * bleed)
            if not sheet:
                finish_sheet()
        if positions:
            finish_sheet()
        pdf.save()
        content = output.getvalue()
    elif fmt == "zip" or len(rendered) > 1:
        with ZipFile(output, "w", ZIP_DEFLATED) as archive:
            for index, (blob, _, _, _) in enumerate(rendered, 1):
                archive.writestr(f"ticket-{index:02d}.{fmt if fmt != 'zip' else 'png'}", blob.getvalue())
        fmt, content = "zip", output.getvalue()
    else:
        content = rendered[0][0].getvalue()
    return send_file(io.BytesIO(content), as_attachment=True, download_name=f"cinema-stubs.{fmt}")


def encode_ticket(image, size, dpi, fmt):
    try:
        raw = base64.b64decode(image.partition(",")[2], validate=True)
        with Image.open(io.BytesIO(raw)) as picture:
            if picture.size != size:
                abort(400, "Unexpected ticket dimensions.")
            blob = io.BytesIO()
            if fmt == "jpg":
                flat = Image.new("RGB", size, "white")
                flat.paste(picture, mask=picture.convert("RGBA").getchannel("A"))
                flat.save(blob, "JPEG", dpi=(dpi, dpi), quality=96)
            else:
                picture.save(blob, "PNG", dpi=(dpi, dpi))
            return blob
    except (UnidentifiedImageError, OSError, ValueError, binascii.Error, Image.DecompressionBombError):
        abort(400, "Invalid ticket image.")


def draw_ticket(pdf, blob, left, bottom, w, h, dpi, bleed, guides):
    from reportlab.lib.utils import ImageReader
    if blob is not None and bleed:
        with Image.open(blob) as source:
            source = source.convert("RGBA")
            px = max(1, round(bleed * dpi / 72))
            sw, sh = source.size
            horizontal = Image.new("RGBA", (sw + 2 * px, sh))
            horizontal.paste(source, (px, 0))
            horizontal.paste(source.crop((0, 0, 1, sh)).resize((px, sh)), (0, 0))
            horizontal.paste(source.crop((sw - 1, 0, sw, sh)).resize((px, sh)), (sw + px, 0))
            extended = Image.new("RGBA", (sw + 2 * px, sh + 2 * px))
            extended.paste(horizontal, (0, px))
            extended.paste(horizontal.crop((0, 0, sw + 2 * px, 1)).resize((sw + 2 * px, px)), (0, 0))
            extended.paste(horizontal.crop((0, sh - 1, sw + 2 * px, sh)).resize((sw + 2 * px, px)), (0, sh + px))
        pdf.drawImage(ImageReader(extended), left - bleed, bottom - bleed, w + 2 * bleed, h + 2 * bleed, mask="auto")
    elif blob is not None:
        pdf.drawImage(ImageReader(blob), left, bottom, w, h, mask="auto")
    if guides:
        pdf.setDash(2, 2)
        pdf.setLineWidth(0.35)
        pdf.rect(left, bottom, w, h, stroke=1, fill=0)


@app.get("/")
@app.get("/<path:path>")
def frontend(path=""):
    folder = ROOT / "dist"
    resolved = (folder / path).resolve()
    if path.startswith("api/") or not resolved.is_relative_to(folder):
        abort(404)
    return send_file(resolved if path and resolved.is_file() else folder / "index.html")


initialize()
if __name__ == "__main__":
    port = int(os.getenv("STUB_PORT", "8780"))
    if "--open" in sys.argv:
        threading.Timer(1, webbrowser.open, args=(f"http://127.0.0.1:{port}",)).start()
    app.run(host="127.0.0.1", port=port, debug=False)

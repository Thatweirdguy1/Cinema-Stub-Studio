import base64
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import URLError
from zipfile import ZipFile

from PIL import Image


class StudioServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.previous = os.environ.get("STUB_DATA_DIR")
        cls.previous_seed = os.environ.get("STUB_SEED_FILE")
        cls.seed = Path(__file__).with_name("example-screenings.json").resolve()
        os.environ["STUB_DATA_DIR"] = cls.temp.name
        os.environ["STUB_SEED_FILE"] = str(cls.seed)
        import server
        cls.server = server
        cls.client = server.app.test_client()

    @classmethod
    def tearDownClass(cls):
        if cls.previous is None:
            os.environ.pop("STUB_DATA_DIR", None)
        else:
            os.environ["STUB_DATA_DIR"] = cls.previous
        if cls.previous_seed is None:
            os.environ.pop("STUB_SEED_FILE", None)
        else:
            os.environ["STUB_SEED_FILE"] = cls.previous_seed
        cls.temp.cleanup()

    def test_original_metadata_and_process_restart(self):
        seed = json.loads(self.seed.read_text(encoding="utf-8-sig"))
        state = self.client.get("/api/state").json
        self.assertEqual([r for r in state["screenings"] if r["id"].isdigit()], seed)
        record = {"title": "Restart check", "id": "restart-check", "notes": "Saved before restart"}
        self.assertEqual(self.client.put("/api/screenings/restart-check", json=record).status_code, 200)
        command = "import server; print(server.app.test_client().get('/api/state').text)"
        reopened = json.loads(subprocess.check_output([sys.executable, "-c", command], cwd=self.server.ROOT))
        self.assertIn(record, reopened["screenings"])

    def test_svg_validation_and_raster_thumbnail(self):
        def upload(content, name):
            return self.client.post("/api/uploads", data={"file": (io.BytesIO(content), name), "name": "Example"})

        svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#aabbcc"/></svg>'
        allowed = upload(svg, "shape.svg")
        self.assertEqual(allowed.status_code, 200)
        with self.client.get(allowed.json["url"]) as response:
            self.assertEqual(response.mimetype, "image/svg+xml")
        self.assertEqual(upload(b'<svg><script>throw 1</script></svg>', "script.svg").status_code, 400)
        self.assertEqual(upload(b'<!DOCTYPE svg><svg/>', "doctype.svg").status_code, 400)
        art = io.BytesIO()
        Image.new("RGBA", (600, 300), (21, 45, 66, 90)).save(art, "PNG")
        uploaded = upload(art.getvalue(), "art.png").json
        with self.client.get(uploaded["thumb"]) as thumbnail:
            with Image.open(io.BytesIO(thumbnail.data)) as picture:
                self.assertEqual(picture.size, (420, 210))
                self.assertEqual(picture.convert("RGBA").getpixel((1, 1))[3], 90)

    def test_backup_and_restore(self):
        route = "/api/screenings/backup-check"
        self.client.put(route, json={"title": "Backup title"})
        self.client.put("/api/credential", json={"credential": "synthetic_credential_for_test_001"})
        backup = self.client.get("/api/backup").data
        with ZipFile(io.BytesIO(backup)) as archive:
            self.assertNotIn(b"synthetic_credential_for_test_001", archive.read("studio.json"))
        self.client.put(route, json={"title": "Edited title"})
        response = self.client.post("/api/restore", data={"file": (io.BytesIO(backup), "backup.zip")})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(next(r for r in self.client.get("/api/state").json["screenings"] if r["id"] == "backup-check")["title"], "Backup title")
        previous, = self.server.DATA.glob("before-restore-*.zip")
        with ZipFile(previous) as archive:
            self.assertIn(b"Edited title", archive.read("studio.json"))

    def test_print_layout_and_dpi(self):
        art = io.BytesIO()
        color = (242, 113, 85, 130)
        Image.new("RGBA", (3600, 1200), color).save(art, "PNG")
        item = {"width": 6, "height": 2, "image": "data:image/png;base64," + base64.b64encode(art.getvalue()).decode()}
        options = {"dpi": 600, "tickets": [item]}
        png = self.client.post("/api/export", json={**options, "format": "png"})
        with Image.open(io.BytesIO(png.data)) as image:
            self.assertEqual(image.size, (3600, 1200))
            self.assertAlmostEqual(image.info["dpi"][0], 600, places=1)
            self.assertEqual(image.getpixel((5, 5)), color)
        jpeg = self.client.post("/api/export", json={**options, "format": "jpg"})
        with Image.open(io.BytesIO(jpeg.data)) as image:
            self.assertEqual(image.info["dpi"], (600, 600))
        pdf = self.client.post("/api/export", json={**options, "format": "pdf", "sheet": "A4", "bleed": 0.125, "guides": True, "tickets": [item, item]})
        self.assertEqual(pdf.status_code, 200)
        self.assertIn(b"/MediaBox [ 0 0 595.2756 841.8898 ]", pdf.data)
        self.assertEqual(pdf.data.count(b"/Type /Page\n"), 1)
        single = self.client.post("/api/export", json={**options, "format": "pdf", "bleed": 0.125})
        self.assertIn(b"/MediaBox [ 0 0 450 162 ]", single.data)

    def test_movie_confirmation_survives_artwork_timeout_and_can_retry(self):
        self.client.put("/api/credential", json={"credential": "synthetic_credential_for_test_001"})
        details = b'{"title":"The Odyssey","id":9876}'
        images = b'{"backdrops":[],"logos":[{"file_path":"/logo.png"}]}'
        route = "/api/tmdb/movie/9876"
        with patch.object(self.server, "urlopen", side_effect=[
            URLError("transient"), io.BytesIO(details),
            URLError("artwork offline"), URLError("artwork still offline"),
            io.BytesIO(images),
        ]) as upstream, patch.object(self.server, "sleep"):
            self.assertEqual(self.client.get(route + "?details=1").json, json.loads(details))
            self.assertEqual(upstream.call_count, 2)
            self.assertEqual(self.client.get(route).status_code, 502)
            self.assertEqual(self.client.get(route + "?details=1").json, json.loads(details))
            self.assertEqual(self.client.get(route).json["images"], json.loads(images))
            self.assertEqual(upstream.call_count, 5)

    def test_ordered_print_copies_and_limit(self):
        tickets = []
        for color, copies in [("red", 2), ("blue", 1)]:
            art = io.BytesIO()
            Image.new("RGB", (432, 144), color).save(art, "PNG")
            tickets.append({"width": 6, "height": 2, "copies": copies,
                            "image": "data:image/png;base64," + base64.b64encode(art.getvalue()).decode()})
        options = {"dpi": 72, "tickets": tickets}
        pdf = self.client.post("/api/export", json={**options, "format": "pdf"})
        self.assertEqual(pdf.data.count(b"/Type /Page\n"), 3)
        archive = self.client.post("/api/export", json={**options, "format": "zip"})
        with ZipFile(io.BytesIO(archive.data)) as items:
            pixels = [Image.open(io.BytesIO(items.read(name))).getpixel((0, 0)) for name in items.namelist()]
        self.assertEqual(pixels, [(255, 0, 0), (255, 0, 0), (0, 0, 255)])
        tickets[0]["copies"] = 100
        self.assertEqual(self.client.post("/api/export", json={**options, "format": "pdf"}).status_code, 400)

    def test_duplex_sheets_mirror_positions(self):
        from reportlab.pdfgen.canvas import Canvas
        art = io.BytesIO()
        Image.new("RGB", (432, 144), "blue").save(art, "PNG")
        image = "data:image/png;base64," + base64.b64encode(art.getvalue()).decode()
        ticket = {"width": 6, "height": 2, "image": image, "back": image, "copies": 6}
        options = {"dpi": 72, "format": "pdf", "sheet": "A4", "tickets": [ticket], "margin": .25}
        with patch.object(self.server.canvas, "Canvas", side_effect=lambda file: Canvas(file, pageCompression=0)):
            long = self.client.post("/api/export", json={**options, "duplex": "long"})
            short = self.client.post("/api/export", json={**options, "duplex": "short"})
        self.assertEqual(long.status_code, 200)
        self.assertEqual(short.status_code, 200)
        self.assertEqual(long.data.count(b"/Type /Page\n"), 4)
        self.assertEqual(short.data.count(b"/Type /Page\n"), 4)
        self.assertIn(b"432 0 0 144 145.2756 679.8898 cm", long.data)
        self.assertIn(b"432 0 0 144 18 18 cm", short.data)


if __name__ == "__main__":
    unittest.main()

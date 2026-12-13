import base64
import json
import os
import xml.etree.ElementTree as ET
import zipfile
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from apps.api import app
from packages import studio, tiles
from tests.test_pixel import encode

PAID = {"X-OMS-Paid": "confirmed"}
GREEN, BROWN = (60, 140, 60, 255), (140, 90, 40, 255)


def sheet(kind="topdown", cell=64, broken=None):
    """Seamless synthetic set: each quarter takes its corner's terrain color."""
    a = GREEN if kind == "topdown" else (0, 0, 0, 0)
    image = Image.new("RGBA", (cell * 4, cell * 4))
    half = cell // 2
    for i in range(16):
        x, y = i % 4 * cell, i // 4 * cell
        for (dx, dy), corner in zip(((0, 0), (half, 0), (0, half), (half, half)), tiles.corners(i)):
            image.paste(BROWN if corner else a, (x + dx, y + dy, x + dx + half, y + dy + half))
    if broken is not None:
        x, y = broken % 4 * cell, broken // 4 * cell
        image.paste((250, 250, 250, 255), (x + cell - 4, y, x + cell, y + cell))
    return encode(image)


class Tiles(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(studio, "DATA", Path(folder)))
        self.client = TestClient(app)

    def test_autotile(self):
        seen = set()
        for i in range(16):
            self.assertEqual(tiles.lookup(*tiles.corners(i)), i)
            seen.add(tiles.corners(i))
        self.assertEqual(len(seen), 16)
        terrain = ["000", "011", "011"]
        self.assertEqual(tiles.autotile(terrain), [[1, 3], [5, 15]])
        for kind in tiles.KINDS:
            a = tiles.sample(kind, 20, 12, seed=4)
            self.assertEqual(a, tiles.sample(kind, 20, 12, seed=4))
            self.assertNotEqual(a, tiles.sample(kind, 20, 12, seed=5))
            tiles.check_terrain(a, 20, 12)
            self.assertTrue(any("1" in r for r in a) and any("0" in r for r in a), kind)
        ground = tiles.sample("platformer", 20, 12, seed=1)
        self.assertEqual(ground[-1], "1" * 21)
        for bad in (["00", "00"], ["000", "0a0", "000"], ["000", "00", "000"], "000"):
            with self.assertRaises(ValueError):
                tiles.check_terrain(bad, 2, 2)

    def test_slice(self):
        for kind in tiles.KINDS:
            for size in tiles.SIZES:
                result = tiles.process(sheet(kind), kind, size)
                atlas = Image.open(BytesIO(result["png"])).convert("RGBA")
                self.assertEqual(atlas.size, (size * 4, size * 4))
                self.assertEqual(result["seams"], [])
                half = size // 2
                for i in range(16):
                    for (dx, dy), corner in zip(((0, 0), (half, 0), (0, half), (half, half)),
                                                tiles.corners(i)):
                        pixel = atlas.getpixel((i % 4 * size + dx + 1, i // 4 * size + dy + 1))
                        expected = BROWN if corner else (GREEN if kind == "topdown" else (0, 0, 0, 0))
                        self.assertEqual(pixel, expected, (kind, size, i))
        stray = Image.open(BytesIO(sheet("platformer"))).convert("RGBA")
        stray.paste((200, 30, 30, 255), (8, 8, 40, 40))
        air = Image.open(BytesIO(tiles.process(encode(stray), "platformer", 16)["png"])).convert("RGBA")
        self.assertEqual(air.crop((0, 0, 16, 16)).getextrema()[3], (0, 0))
        holed = Image.open(BytesIO(sheet())).convert("RGBA")
        holed.paste((0, 0, 0, 0), (4, 4, 12, 12))
        faded = Image.open(BytesIO(sheet())).convert("RGBA")
        faded.paste((60, 140, 60, 200), (0, 0, 64, 64))
        for bad, kind in ((encode(holed), "topdown"), (encode(faded), "topdown"), (encode(Image.new("RGBA", (250, 256))), "topdown"),
                          (encode(Image.new("RGBA", (256, 128), "red")), "topdown"),
                          (encode(Image.new("RGBA", (256, 256))), "platformer")):
            with self.assertRaises(ValueError):
                tiles.process(bad, kind, 16)
        with self.assertRaises(ValueError):
            tiles.process(sheet(), "isometric", 16)
        with self.assertRaises(ValueError):
            tiles.process(sheet(), "topdown", 24)

    def test_palette(self):
        image = Image.open(BytesIO(sheet(cell=32))).convert("RGBA")
        for i in range(60):
            image.putpixel((33 + i % 30, 33 + i // 30), (i * 4, 200 - i, 30 + i, 255))
        image.putpixel((3, 3), (61, 141, 61, 255))
        result = tiles.process(encode(image), "topdown", 32)
        atlas = Image.open(BytesIO(result["png"])).convert("RGBA")
        self.assertLessEqual(len({p[:3] for p in atlas.get_flattened_data()}), 32)
        self.assertEqual(result["colors"], len({p[:3] for p in atlas.get_flattened_data()}))
        self.assertEqual(atlas.getpixel((3, 3)), atlas.getpixel((10, 10)))

    def test_seams(self):
        result = tiles.process(sheet(broken=6), "topdown", 32)
        self.assertTrue(result["seams"])
        self.assertTrue(all(s["a"] == 6 and s["side"] == "right" for s in result["seams"]))
        partners = {s["b"] for s in result["seams"]}
        expected = {b for b in range(16) if tiles.corners(6)[1] == tiles.corners(b)[0]
                    and tiles.corners(6)[3] == tiles.corners(b)[2]}
        self.assertEqual(partners, expected)
        self.assertGreater(min(s["score"] for s in result["seams"]), tiles.SEAM_LIMIT)

    def test_storage(self):
        url = "/v1/tilesets?kind=platformer&size=16&b=mossy%20stone"
        ts = self.client.post(url, content=sheet("platformer")).json()
        self.assertEqual((ts["kind"], ts["size"], ts["terrains"]),
                         ("platformer", 16, {"a": "empty air", "b": "mossy stone"}))
        self.assertEqual(self.client.get("/v1/tilesets").json(), [ts])
        for bad in ("&parent=" + ts["id"] + "&size=32", "&parent=missing"):
            response = self.client.post(url + bad, content=sheet("platformer"))
            self.assertIn(response.status_code, (404, 422), bad)
        self.assertEqual(len(self.client.get("/v1/tilesets").json()), 1)
        sample = self.client.get(f"/v1/tilemaps/sample?tileset={ts['id']}&width=10&height=6&seed=2").json()
        body = {"tileset": ts["id"], "width": 10, "height": 6, "terrain": sample["terrain"]}
        first = self.client.post("/v1/tilemaps", json=body).json()
        self.assertEqual(first["tiles"], sample["tiles"])
        for bad in ({"width": 11}, {"terrain": sample["terrain"][:-1]}, {"tileset": "missing"},
                    {"parent": "missing"}, {"width": 0}, {"width": 129}):
            response = self.client.post("/v1/tilemaps", json=dict(body, **bad))
            self.assertIn(response.status_code, (404, 422), bad)
        edited = list(sample["terrain"])
        edited[0] = "1" * 11
        child = self.client.post("/v1/tilemaps", json=dict(body, terrain=edited, parent=first["id"])).json()
        self.assertEqual(child["parent"], first["id"])
        self.assertEqual(TestClient(app).get(f"/v1/tilemaps?tileset={ts['id']}").json(), [child, first])
        self.assertEqual(self.client.get("/v1/tilemaps/" + first["id"]).json()["terrain"], sample["terrain"])

    def test_export(self):
        ts = self.client.post("/v1/tilesets?kind=platformer&size=32", content=sheet("platformer")).json()
        terrain = ["0000", "0011", "1111"]
        tilemap = self.client.post("/v1/tilemaps", json={
            "tileset": ts["id"], "width": 3, "height": 2, "terrain": terrain}).json()
        self.assertEqual(tilemap["tiles"], [[0, 1, 3], [3, 7, 15]])
        data = self.client.get(f"/v1/tilemaps/{tilemap['id']}/export?format=tmj").json()
        self.assertEqual((data["width"], data["height"], data["tilewidth"]), (3, 2, 32))
        # Empty air exports as gid 0; other tiles shift by firstgid 1.
        self.assertEqual(data["layers"][0]["data"], [0, 2, 4, 4, 8, 16])
        base = "tileset-" + ts["id"][:8]
        self.assertEqual(data["tilesets"], [{"firstgid": 1, "source": base + ".tsx"}])
        tmx = ET.fromstring(self.client.get(f"/v1/tilemaps/{tilemap['id']}/export?format=tmx").content)
        csv = tmx.find("layer/data").text
        self.assertEqual([int(v) for v in csv.replace("\n", "").split(",")], data["layers"][0]["data"])
        self.assertEqual(tmx.find("tileset").get("source"), base + ".tsx")
        tsx = ET.fromstring(self.client.get(f"/v1/tilesets/{ts['id']}/tsx").content)
        self.assertEqual((tsx.get("tilecount"), tsx.get("columns"), tsx.find("image").get("source")),
                         ("16", "4", base + ".png"))
        wang = {int(t.get("tileid")): t.get("wangid") for t in tsx.iter("wangtile")}
        self.assertEqual(wang[0], "0,1,0,1,0,1,0,1")
        self.assertEqual(wang[8], "0,1,0,1,0,1,0,2")  # B only in the top-left corner
        response = self.client.get(f"/v1/tilemaps/{tilemap['id']}/export")
        self.assertIn("attachment", response.headers["content-disposition"])
        with zipfile.ZipFile(BytesIO(response.content)) as z:
            names = sorted(z.namelist())
            self.assertEqual(names, sorted([base + ".png", base + ".tsx",
                                            f"tilemap-{tilemap['id'][:8]}.tmj",
                                            f"tilemap-{tilemap['id'][:8]}.tmx"]))
            self.assertEqual(z.read(base + ".png"), self.client.get(f"/v1/tilesets/{ts['id']}/png").content)
        self.assertEqual(self.client.get("/v1/tilemaps/missing/export").status_code, 404)

    @patch("packages.turn.edit")
    def test_generate(self, fake):
        concept = encode(Image.new("RGBA", (40, 30), "purple"))
        url = "/v1/tiles/generate?kind=topdown&size=32&a=snow&b=ice&notes=frozen%20lake"
        self.assertEqual(self.client.post(url, content=concept).status_code, 403)
        for bad in (url.replace("size=32", "size=24"), url.replace("topdown", "isometric"),
                    url + "&notes=" + "x" * 301):
            self.assertEqual(self.client.post(bad, content=concept, headers=PAID).status_code, 422, bad)
        self.assertEqual(self.client.post(url, content=b"", headers=PAID).status_code, 422)
        fake.assert_not_called()
        fake.return_value = sheet()
        result = self.client.post(url, content=concept, headers=PAID)
        self.assertEqual(result.content, fake.return_value)
        reference, text, size, background = fake.call_args.args
        self.assertEqual((reference, size, background), (concept, "1024x1024", "opaque"))
        self.assertEqual(text, self.client.get(
            "/v1/tiles/prompt?kind=topdown&size=32&a=snow&b=ice&notes=frozen lake").json()["prompt"])
        rows = [r for r in text.splitlines() if r.startswith("Row ")]
        self.assertEqual(len(rows), 16)
        self.assertIn("Terrain A = snow. Terrain B = ice.", text)
        self.assertIn("frozen lake", text)
        self.assertEqual(self.client.get("/v1/tilesets").json(), [])
        self.client.post(url.replace("topdown", "platformer"), content=concept, headers=PAID)
        self.assertEqual(fake.call_args.args[3], "transparent")
        self.assertIn("Terrain A = empty air.", fake.call_args.args[1])
        preview = self.client.post("/v1/tiles/check?kind=topdown&size=16", content=sheet(broken=3)).json()
        atlas = base64.b64decode(preview["atlas"].split(",", 1)[1])
        self.assertEqual(Image.open(BytesIO(atlas)).size, (64, 64))
        self.assertTrue(preview["seams"])
        self.assertEqual(self.client.get("/v1/tilesets").json(), [])

    def test_providers(self):
        concept = encode(Image.new("RGBA", (40, 30), "purple"))
        url = "/v1/tiles/generate?kind=topdown"
        with patch.dict(os.environ, {"OMS_IMAGE_PROVIDER": "openai", "OPENAI_API_KEY": ""}), \
                patch("openai.OpenAI") as client, patch("httpx.post") as post:
            response = self.client.post(url, content=concept, headers=PAID)
        self.assertEqual(response.status_code, 422)
        client.assert_not_called()
        post.assert_not_called()
        opaque = Image.new("RGBA", (64, 64), "green")
        reply = {"steps": [{"type": "model_output", "content": [
            {"type": "image", "data": base64.b64encode(encode(opaque)).decode()}]}]}
        with patch.dict(os.environ, {"OMS_IMAGE_PROVIDER": "gemini", "GEMINI_API_KEY": "k"}), \
                patch("httpx.post") as post:
            post.return_value.json.return_value = reply
            post.return_value.raise_for_status.return_value = None
            response = self.client.post(url, content=concept, headers=PAID)
        self.assertEqual(response.status_code, 200)
        post.assert_called_once()
        options = post.call_args.kwargs["json"]["response_format"]
        self.assertEqual((options["aspect_ratio"], options["background"]), ("1:1", "opaque"))

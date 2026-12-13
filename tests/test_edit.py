import base64
import os
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from apps.api import app
from packages import animation, edit, studio, turn
from tests.test_pixel import encode

PAID = {"X-OMS-Paid": "confirmed"}


def decode(data):
    return Image.open(BytesIO(data)).convert("RGBA")


class Edit(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(studio, "DATA", Path(folder)))
        self.client = TestClient(app)
        self.pose = Image.new("RGBA", (64, 96))
        self.pose.paste("orange", (8, 4, 50, 90))
        self.pose.paste("black", (10, 8, 16, 16))
        self.master = turn.master(encode(self.pose))
        self.png = studio.read(self.master["id"])

    def count(self):
        return len(studio.history(limit=1000))

    def revise(self, image, version=None, query=""):
        version = version or self.master["id"]
        return self.client.post(f"/v1/sprites/{version}/revise{query}", content=encode(image))

    def test_layers(self):
        url = "/v1/sprites/" + self.master["id"] + "/layers"
        def layer(image, name):
            return {"name": name, "visible": True, "rgba": base64.b64encode(image.tobytes()).decode()}
        art = decode(self.png)
        top = Image.new("RGBA", art.size)
        top.putpixel((4, 5), (80, 100, 200, 255))
        layers = [layer(art, "Art"), layer(top, "Details")]
        result = self.client.post(url, json=layers)
        self.assertEqual(result.status_code, 200)
        key = result.json()["id"]
        self.assertEqual(decode(studio.read(key)).getpixel((4, 5)), (80, 100, 200, 255))
        self.assertEqual(studio.read(self.master["id"]), self.png)
        self.assertEqual(self.client.get(url).json(), {"layers": None})
        child = "/v1/sprites/" + key + "/layers"
        self.assertEqual(self.client.get(child).json()["layers"], layers)
        layers[1]["visible"] = False
        hidden = self.client.post(child, json=layers).json()["id"]
        self.assertEqual(decode(studio.read(hidden)).tobytes(), art.tobytes())
        self.assertEqual(self.client.get("/v1/sprites/" + hidden + "/layers").json()["layers"], layers)
        top.putpixel((0, 0), (0, 255, 0, 127))
        for bad in [[], [layers[0]]*13, [layer(top,"soft")], [dict(layers[0],rgba="bad")],
                    [dict(layers[0],visible=False)]]:
            self.assertEqual(self.client.post(child, json=bad).status_code, 422)
        self.assertEqual(self.count(), 3)

    def test_layer_views(self):
        sheet = Image.new("RGBA", (256, 192))
        for i in range(8):
            tile = self.pose.copy()
            tile.paste("black", (14 + i * 3, 33, 21 + i * 3, 44))
            sheet.paste(tile, (i % 4 * 64, i // 4 * 96))
        key = turn.assemble(self.master["id"], encode(sheet))["id"]
        def path(version, view):
            return f"/v1/sprites/{version}/layers?view={view}"
        layers = [{"name":"Side", "visible":True, "rgba":base64.b64encode(self.pose.tobytes()).decode()}]
        self.assertEqual(self.client.post(path(key,0), json=layers).status_code, 422)
        first = self.client.post(path(key,1), json=layers).json()["id"]
        second = self.client.post(path(first,2), json=layers).json()["id"]
        self.assertEqual(self.client.get(path(second,1)).json()["layers"], layers)
        before, after = [decode(studio.read(k)) for k in (key,second)]
        for x in (0,3,4,5,6,7):
            rect = (64*x,0,64*(x+1),96)
            self.assertEqual(before.crop(rect).tobytes(), after.crop(rect).tobytes())

    def test_pixel_revision(self):
        image = decode(self.png)
        image.putpixel((30, 40), (20, 200, 120, 255))
        child = self.revise(image).json()
        self.assertEqual((child["parent_id"], child["edit"], child["name"], child["asset_id"]),
                         (self.master["id"], "pixels", "Approved master", self.master["asset_id"]))
        self.assertEqual(decode(studio.read(child["id"])).tobytes(), image.tobytes())
        self.assertEqual(studio.read(self.master["id"]), self.png)
        before = self.count()
        soft = decode(self.png)
        soft.putpixel((1, 1), (255, 0, 0, 100))
        many = decode(self.png)
        for i in range(33):
            many.putpixel((20 + i % 20, 20 + i // 20), (i * 7, 50, 90, 255))
        for bad in (soft, many, Image.new("RGBA", (65, 96), "red"), Image.new("RGBA", (64, 96))):
            self.assertEqual(self.revise(bad).status_code, 422)
        self.assertEqual(self.revise(image, "missing").status_code, 404)
        self.assertEqual(self.client.post(f"/v1/sprites/{self.master['id']}/revise",
                                          content=b"bad").status_code, 422)
        self.assertEqual(self.count(), before)

    def test_sheet_front_locked(self):
        sheet = Image.new("RGBA", (256, 192))
        for i in range(8):
            tile = self.pose.copy()
            tile.paste("black", (14 + i * 3, 33, 21 + i * 3, 44))
            sheet.paste(tile, (i % 4 * 64, i // 4 * 96))
        turntable = turn.assemble(self.master["id"], encode(sheet))
        strip = decode(studio.read(turntable["id"]))
        side = strip.copy()
        side.putpixel((64 * 3 + 30, 50), (0, 0, 0, 255))
        child = self.revise(side, turntable["id"]).json()
        self.assertEqual((child["parent_id"], child["master_id"], child["width"]),
                         (turntable["id"], self.master["id"], 512))
        front = strip.copy()
        front.putpixel((30, 50), (0, 0, 0, 255))
        response = self.revise(front, turntable["id"])
        self.assertEqual(response.status_code, 422)
        self.assertIn("front is locked", response.json()["detail"])
        wide = strip.resize((1024, 192), Image.Resampling.NEAREST)
        self.assertEqual(self.revise(wide, turntable["id"]).status_code, 422)

    def test_density(self):
        double = decode(self.png).resize((128, 192), Image.Resampling.NEAREST)
        dense = self.revise(double, query="?kind=density").json()
        self.assertEqual((dense["width"], dense["height"], dense["edit"]), (128, 192, "density"))
        # Clips and turntables follow the source cell size.
        grid = Image.new("RGBA", (256, 384))
        for i in range(4):
            grid.paste(double, (i % 2 * 128, i // 2 * 192))
        clip = self.client.post(f"/v1/animations?source={dense['id']}&action=idle&direction=S&fps=6",
                                content=encode(grid)).json()
        strip = decode(self.client.get("/v1/animations/" + clip["id"]).content)
        self.assertEqual(strip.size, (512, 192))
        self.assertEqual(strip.crop((128, 0, 256, 192)).tobytes(), double.tobytes())
        sheet = Image.new("RGBA", (512, 384))
        for i in range(8):
            tile = double.copy()
            tile.paste("black", (28 + i * 6, 66, 42 + i * 6, 88))
            sheet.paste(tile, (i % 4 * 128, i // 4 * 192))
        turntable = turn.assemble(dense["id"], encode(sheet))
        self.assertEqual((turntable["width"], turntable["height"]), (1024, 192))
        east = animation.reference(turntable["id"], "E")
        self.assertEqual(east.size, (128, 192))
        files = {"concept": ("a.png", encode(self.pose)), "drawing": ("b.png", encode(self.pose))}
        redraw = self.client.post("/v1/turn/save?parent=" + dense["id"], files=files).json()
        self.assertEqual((redraw["width"], redraw["height"]), (128, 192))

    @patch("packages.turn.edit")
    def test_enhance(self, fake):
        url = f"/v1/sprites/{self.master['id']}/enhance?effect=fire&size=128x192"
        self.assertEqual(self.client.post(url).status_code, 403)
        for bad in ("?effect=laser", "?effect=none", "?size=32x48&effect=glow",
                    "?size=64x96&effect=none&notes=%20"):
            response = self.client.post(f"/v1/sprites/{self.master['id']}/enhance" + bad, headers=PAID)
            self.assertEqual(response.status_code, 422, bad)
        fake.assert_not_called()
        candidate = Image.new("RGBA", (1024, 1536))
        for y in range(200, 1400):
            for x in range(300, 720, 4):
                candidate.paste((x % 256, y % 256, 90, 255), (x, y, x + 4, y + 1))
        candidate.putpixel((310, 210), (255, 0, 0, 90))
        fake.return_value = encode(candidate)
        before = self.count()
        result = self.client.post(url + "&notes=keep%20the%20cape", headers=PAID)
        self.assertEqual(result.status_code, 200)
        reference, text, layout = fake.call_args.args
        self.assertEqual(decode(reference).size, (512, 768))
        self.assertEqual(decode(reference).resize((64, 96), Image.Resampling.NEAREST).tobytes(),
                         decode(self.png).tobytes())
        self.assertIn(edit.EFFECTS["fire"], text)
        self.assertIn("LOCKED", text)
        self.assertIn("128x192", text)
        self.assertIn("keep the cape", text)
        self.assertEqual(text, self.client.get(
            f"/v1/sprites/{self.master['id']}/prompt?effect=fire&size=128x192&notes=keep the cape"
        ).json()["prompt"])
        self.assertEqual(layout, "1024x1536")
        image = decode(result.content)
        self.assertEqual(image.size, (128, 192))
        self.assertLessEqual(len({p[:3] for p in image.get_flattened_data() if p[3]}), 32)
        self.assertLessEqual(set(image.getchannel("A").get_flattened_data()), {0, 255})
        self.assertEqual(self.count(), before)
        saved = self.client.post(f"/v1/sprites/{self.master['id']}/revise?kind=effect&effect=fire",
                                 content=result.content).json()
        self.assertEqual((saved["edit"], saved["effect"], saved["width"]), ("effect", "fire", 128))

    def test_missing_key(self):
        url = f"/v1/sprites/{self.master['id']}/enhance?effect=glow"
        with patch.dict(os.environ, {"OMS_IMAGE_PROVIDER": "openai", "OPENAI_API_KEY": ""}), \
                patch("openai.OpenAI") as client, patch("httpx.post") as post:
            response = self.client.post(url, headers=PAID)
        self.assertEqual(response.status_code, 422)
        self.assertIn("API key", response.json()["detail"])
        client.assert_not_called()
        post.assert_not_called()

    @patch("packages.turn.edit")
    def test_edited_reference(self, fake):
        fake.return_value = encode(self.pose)
        url = "/v1/turn/generate?view=sheet&master="
        self.client.post(url + self.master["id"], headers=PAID)
        self.assertEqual(fake.call_args.args[0], studio.read(self.master["asset_id"], original=True))
        image = decode(self.png)
        image.putpixel((30, 40), (20, 200, 120, 255))
        child = self.revise(image).json()
        self.client.post(url + child["id"], headers=PAID)
        sent = decode(fake.call_args.args[0])
        self.assertEqual(sent.resize((64, 96), Image.Resampling.NEAREST).tobytes(), image.tobytes())

from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from apps.api import app
import sqlite3
from contextlib import closing

from packages import animation, studio, turn
from tests.test_pixel import encode


class Animation(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(studio, "DATA", Path(folder)))
        self.client = TestClient(app)
        self.pose = Image.new("RGBA", (64, 96))
        self.pose.paste("orange", (8, 4, 50, 90))
        self.pose.paste("black", (10, 8, 16, 16))
        self.source = turn.master(encode(self.pose))["id"]
        self.url = f"/v1/animations?source={self.source}"
        self.create = self.url + "&action=idle&direction=S&fps=6"

    def grid(self, count):
        sheet = Image.new("RGBA", (count//2*64, 192))
        for i in range(count):
            tile = self.pose.copy()
            tile.putpixel((2+i, 3+i), (250, 165, 0, 128))
            tile.putpixel((1, 2), (255, 0, 0, 127))
            sheet.paste(tile, (i % (count//2)*64, i//(count//2)*96))
        return encode(sheet)

    @patch("packages.turn.edit")
    def test_pose_checks(self, provider):
        url = f"/v1/animations/check?source={self.source}&action=idle&direction=S"
        sheet = Image.new("RGBA", (128, 192))
        for i in range(4):
            sheet.paste(self.pose, (i%2*64, i//2*96))
        sheet.paste(self.pose.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (0, 96))
        sheet.paste("orange", (64, 96, 66, 98))
        response = self.client.post(url, content=encode(sheet))
        findings = {w["frame"]: w["flags"] for w in response.json()["warnings"]}
        self.assertIn("repeat", findings[2])
        self.assertIn("edge", findings[4])
        self.assertNotIn(1, findings)
        asymmetric = self.pose.copy()
        asymmetric.paste("black", (8, 4, 29, 90))
        key = turn.master(encode(asymmetric))["id"]
        sheet.paste(asymmetric.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (0, 0))
        report = self.client.post(url.replace(self.source, key), content=encode(sheet)).json()
        self.assertIn("mirror", next(w["flags"] for w in report["warnings"] if w["frame"] == 1))
        self.assertEqual(self.client.post(url, content=b"broken").status_code, 422)
        provider.assert_not_called()

    @patch("packages.turn.edit")
    def test_replace_pose(self, provider):
        data = self.grid(8)
        url = f"/v1/animations/generate?source={self.source}&action=run&direction=S&frame="
        paid = {"X-OMS-Paid": "confirmed"}
        self.assertEqual(self.client.post(url+"4", content=data).status_code, 403)
        self.assertEqual(self.client.post(url+"9", headers=paid, content=data).status_code, 422)
        self.assertEqual(self.client.post(url+"1", headers=paid, content=b"bad").status_code, 422)
        provider.assert_not_called()
        provider.return_value = encode(self.pose)
        result = self.client.post(url+"4", headers=paid, content=data)
        self.assertEqual(result.status_code, 200)
        provider.assert_called_once()
        self.assertIn("airborne, B reaches ahead", provider.call_args.args[1])
        self.assertIn(animation.FACING["S"], provider.call_args.args[1])
        before = animation.grid(data, 8)[1]
        after = animation.grid(result.content, 8)[1]
        self.assertEqual([i for i in range(8) if before[i].tobytes()!=after[i].tobytes()], [3])
        self.assertEqual(self.client.get(self.url).json(), [])

    def test_cycle(self):
        for action, count in [("idle", 4), ("walk", 8), ("run", 8)]:
            url = self.create.replace("idle", action)
            a, b = [self.client.post(url, content=self.grid(count)).json() for _ in range(2)]
            self.assertNotEqual(a["id"], b["id"])
            images = [Image.open(BytesIO(self.client.get("/v1/animations/"+v["id"]).content))
                      for v in (a, b)]
            self.assertEqual(images[0].size, (64*count, 96))
            self.assertEqual(images[0].tobytes(), images[1].tobytes())
            for i in range(count):
                expected = self.pose.copy()
                expected.putpixel((2+i, 3+i), (255, 165, 0, 255))
                self.assertEqual(images[0].crop((64*i, 0, 64*(i+1), 96)).tobytes(),
                                 expected.tobytes())

    @patch("packages.turn.edit")
    def test_facing(self, edit):
        for code, view in zip(turn.DIRECTIONS, (
            "front view, facing the viewer", "front three-quarter view toward screen right",
            "profile facing screen right", "rear three-quarter view toward screen right",
            "back view, facing away from the viewer", "rear three-quarter view toward screen left",
            "profile facing screen left", "front three-quarter view toward screen left",
        ), strict=True):
            for action, poses in animation.POSES.items():
                count = len(poses)
                url = f"/v1/animations/prompt?action={action}&direction={code}"
                prompt = self.client.get(url).json()["prompt"]
                rows = [r for r in prompt.splitlines() if r.startswith("Row ")]
                self.assertEqual(len(rows), count)
                for i, row in enumerate(rows):
                    y, x = divmod(i, count//2)
                    self.assertTrue(row.startswith(f"Row {y+1}, column {x+1}: {view}; "))
                if action == "run":
                    self.assertIn("airborne", rows[3])
                    self.assertIn("airborne", rows[7])
        url = self.create.replace("idle", "run")
        edit.return_value = self.grid(8)
        paid = {"X-OMS-Paid": "confirmed"}
        generate = url.replace("animations?", "animations/generate?")
        self.assertEqual(self.client.post(generate.replace("=S&", "=E&"), headers=paid).status_code, 422)
        edit.assert_not_called()
        result = self.client.post(generate, headers=paid)
        self.assertEqual(result.content, edit.return_value)
        self.assertEqual(edit.call_args.args[1], self.client.get(
            "/v1/animations/prompt?action=run&direction=S").json()["prompt"])
        self.assertEqual(self.client.get(self.url).json(), [])
        saved = self.client.post(url, content=result.content).json()
        self.assertEqual((saved["source"], saved["action"], saved["direction"]),
                         (self.source, "run", "S"))

    def test_revision(self):
        a = self.client.post(self.create, content=self.grid(4)).json()
        path = "/v1/animations/" + a["id"]
        original = self.client.get(path).content
        revise = path + "/revise?fps=12&order=3&order=2&order=1&order="
        self.assertEqual(self.client.post(revise+"1").status_code, 422)
        self.assertEqual(self.client.post(self.create, content=b"bad").status_code, 422)
        other = turn.master(encode(self.pose))["id"]
        foreign = self.create.replace(self.source, other)+"&parent="+a["id"]
        self.assertEqual(self.client.post(foreign, content=self.grid(4)).status_code, 422)
        b = self.client.post(revise+"0").json()
        self.assertEqual((b["parent"], b["fps"], b["source"]), (a["id"], 12, self.source))
        reopened = TestClient(app)
        self.assertEqual(reopened.get(self.url).json(), [b, a])
        self.assertEqual(reopened.get(path).content, original)
        image = Image.open(BytesIO(reopened.get("/v1/animations/"+b["id"]).content))
        self.assertEqual(image.crop((0, 0, 64, 96)).tobytes(),
                         Image.open(BytesIO(original)).crop((192, 0, 256, 96)).tobytes())

    def test_sprite_history(self):
        original = studio.read(self.source)
        files = {"concept": ("a.png", encode(self.pose)), "drawing": ("b.png", encode(self.pose))}
        child = self.client.post("/v1/turn/save?parent="+self.source, files=files).json()
        self.assertEqual(child["parent_id"], self.source)
        self.assertNotEqual(child["id"], self.source)
        self.assertEqual(studio.read(self.source), original)
        for _ in range(49):
            studio.render(encode(self.pose))
        self.assertEqual(len(self.client.get("/v1/versions").json()), 50)
        self.assertEqual(self.client.get("/v1/versions?limit=100").json()[-1]["id"], self.source)

    @patch("packages.turn.edit")
    def test_provider(self, edit):
        url = self.create.replace("animations?", "animations/generate?")
        self.assertEqual(self.client.post(url).status_code, 403)
        edit.assert_not_called()
        edit.return_value = self.grid(4)
        result = self.client.post(url, headers={"X-OMS-Paid": "confirmed"})
        self.assertEqual(result.content, edit.return_value)
        edit.assert_called_once()
        reference, prompt, size = edit.call_args.args
        self.assertEqual(turn.decode(reference).tobytes(), turn.decode(studio.read(self.source)).tobytes())
        self.assertIn("idle", prompt)
        self.assertEqual(size, "1024x1536")

    @patch("packages.turn.edit")
    def test_motion_options(self, edit):
        options = self.client.get("/v1/animations/options").json()
        self.assertEqual({k: v["frames"] for k, v in options.items()},
                         {"idle": 4, "walk": 8, "run": 8, "jump": 8, "attack": 8, "hurt": 4})
        self.assertEqual(options["jump"]["playback"], "once")
        base = "/v1/animations/prompt?action=walk&direction=E"
        plain = self.client.get(base).json()["prompt"]
        styled = self.client.get(base + "&style=sneak&intensity=strong&notes=keep%20the%20hood%20up"
                                 ).json()["prompt"]
        self.assertIn("sneaking", styled)
        self.assertIn(animation.INTENSITY["strong"], styled)
        self.assertIn("never override facing", styled)
        # Options add lines but never change the locked per-cell facing rows.
        rows = lambda text: [r for r in text.splitlines() if r.startswith("Row ")]
        self.assertEqual(rows(plain), rows(styled))
        for bad in ("&style=moonwalk", "&intensity=wild", "&notes=" + "x" * 301):
            self.assertEqual(self.client.get(base + bad).status_code, 422, bad)
        jump = self.client.get("/v1/animations/prompt?action=jump&direction=S").json()["prompt"]
        self.assertIn("one-shot", jump)
        self.assertNotIn("loop seam", jump)
        edit.return_value = self.grid(4)
        url = self.url.replace("animations?", "animations/generate?") + "&action=hurt&direction=S"
        self.client.post(url + "&style=heavy&notes=hit%20from%20the%20left",
                         headers={"X-OMS-Paid": "confirmed"})
        reference, text, size = edit.call_args.args
        self.assertEqual(size, "1024x1536")
        self.assertIn("heavy hit", text)
        self.assertIn("hit from the left", text)

    def test_playback(self):
        url = self.create.replace("idle", "jump")
        a = self.client.post(url, content=self.grid(8)).json()
        self.assertEqual((a["playback"], a["holds"]), ("once", None))
        path = "/v1/animations/" + a["id"] + "/revise?fps=10&" + "&".join(
            f"order={i}" for i in range(8))
        holds = "&" + "&".join(f"hold={n}" for n in (2, 1, 1, 3, 1, 1, 1, 4))
        for bad in ("&playback=bounce", holds.replace("hold=4", "hold=9"),
                    holds.replace("&hold=4", ""), holds.replace("hold=2", "hold=0")):
            self.assertEqual(self.client.post(path + bad).status_code, 422, bad)
        self.assertEqual(len(self.client.get(self.url).json()), 1)
        b = self.client.post(path + "&playback=pingpong" + holds).json()
        self.assertEqual((b["playback"], b["holds"], b["parent"]),
                         ("pingpong", [2, 1, 1, 3, 1, 1, 1, 4], a["id"]))
        c = self.client.post(path).json()
        self.assertEqual((c["playback"], c["holds"]), ("once", None))
        walk = self.client.post(self.create.replace("idle", "walk") + "&playback=pingpong",
                                content=self.grid(8)).json()
        self.assertEqual(walk["playback"], "pingpong")
        self.assertEqual(TestClient(app).get(self.url).json()[1:3], [c, b])

    def test_migration(self):
        studio.DATA.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(studio.DATA / "studio.sqlite")) as con, con:
            con.execute("DROP TABLE IF EXISTS clips")
            con.execute("""CREATE TABLE clips (id TEXT PRIMARY KEY, source TEXT NOT NULL,
                parent TEXT, action TEXT NOT NULL, direction TEXT NOT NULL, fps INTEGER NOT NULL,
                png BLOB NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP)""")
            con.execute("INSERT INTO clips(id,source,action,direction,fps,png) VALUES(?,?,?,?,?,?)",
                        ("old", self.source, "walk", "S", 8, self.grid(8)))
        [old] = self.client.get(self.url).json()
        self.assertEqual((old["id"], old["playback"], old["holds"]), ("old", "loop", None))

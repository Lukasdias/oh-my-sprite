import base64
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from apps.api import app, TOKEN
from packages import studio, turn
from tests.test_pixel import encode


class Turn(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(studio,"DATA",Path(folder)))
        self.client = TestClient(app, headers={"Authorization":"Bearer "+TOKEN})
        self.front = Image.new("RGBA",(20,24))
        self.front.paste("orange",(4,2,16,22))
        self.front.paste("black",(6,5,9,8))
        self.master = turn.master(encode(self.front))["id"]

    def test_replace(self):
        sheet = Image.new("RGBA",(80,48))
        for i in range(8):
            sheet.paste(self.front,(20*(i%4),24*(i//4)))
        first = turn.assemble(self.master,encode(sheet))
        old = turn.decode(studio.read(first["id"]))
        self.assertEqual(old.crop((0,0,64,96)).tobytes(),turn.decode(studio.read(self.master)).tobytes())
        fix = self.front.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        updated = turn.assemble(self.master,encode(fix),"E",first["id"])
        new = turn.decode(studio.read(updated["id"]))
        for i in range(8):
            box = (64*i,0,64*i+64,96)
            self.assertEqual(old.crop(box).tobytes()!=new.crop(box).tobytes(),i==2)
        self.assertEqual(set(old.get_flattened_data()),set(new.get_flattened_data()))

    def test_invalid(self):
        for image in [Image.new("RGBA",(8,4)),Image.new("RGB",(8,4)),self.front]:
            with self.assertRaises(ValueError):
                turn.assemble(self.master,encode(image))
        self.assertEqual(len(studio.history()),1)

    @patch("packages.turn.httpx.post")
    def test_paid_boundary(self,post):
        url="/v1/turn/generate?view=sheet&master="+self.master
        self.assertEqual(self.client.post(url).status_code,403)
        headers={"X-OMS-Paid":"confirmed"}
        with patch.dict(os.environ,OPENAI_API_KEY=""):
            self.assertEqual(self.client.post(url,headers=headers).status_code,422)
        post.assert_not_called()
        with patch.dict(os.environ,OPENAI_API_KEY="test"):
            post.return_value.json.return_value={"data":[{"b64_json":base64.b64encode(b"fixture").decode()}]}
            self.assertEqual(self.client.post(url,headers=headers).content,b"fixture")
        self.assertEqual(post.call_args.kwargs["files"]["image"][1],encode(self.front))

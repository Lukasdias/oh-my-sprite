import base64
import httpx as gemini_http
import httpx2 as httpx
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from apps.api import app
from packages import studio, turn
from tests.test_pixel import encode


class Turn(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(studio,"DATA",Path(folder)))
        self.client = TestClient(app)
        self.front = Image.new("RGBA",(20,24))
        self.front.paste("orange",(4,2,16,22))
        self.front.paste("black",(6,5,9,8))
        self.master = turn.master(encode(self.front))["id"]

    def test_replace(self):
        sheet = Image.new("RGBA",(80,48))
        for i in range(8):
            sheet.paste(self.front,(20*(i%4),24*(i//4)))
        with self.assertRaisesRegex(ValueError, "identical"):
            turn.assemble(self.master,encode(sheet))
        sheet.paste("black",(65,30,72,34))
        first = turn.assemble(self.master,encode(sheet))
        self.assertEqual(studio.history(first["id"])[0]["master_id"],self.master)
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

    @patch("httpx2.HTTPTransport.handle_request")
    def test_paid_boundary(self,post):
        url="/v1/turn/generate?view=sheet&master="+self.master
        self.assertEqual(self.client.post(url).status_code,403)
        headers={"X-OMS-Paid":"confirmed"}
        with patch.dict(os.environ,OMS_IMAGE_PROVIDER="openai",OPENAI_API_KEY=""):
            self.assertEqual(self.client.post(url,headers=headers).status_code,422)
        post.assert_not_called()
        with patch.dict(os.environ,OMS_IMAGE_PROVIDER="openai",OPENAI_API_KEY="test"):
            post.return_value=httpx.Response(200,json={"data":[{"b64_json":base64.b64encode(b"fixture").decode()}]})
            self.assertEqual(self.client.post(url,headers=headers).content,b"fixture")
        post.assert_called_once()
        request = post.call_args.args[0]
        self.assertEqual(str(request.url), "https://api.openai.com/v1/images/edits")
        body = request.read()
        for field, value in [("size","1536x1024"), ("quality","low"), ("model","gpt-image-2.5-flare")]:
            self.assertIn(f'name="{field}"\r\n\r\n{value}\r\n'.encode(), body)
        self.assertIn(b"4 column by 2 row", body)
        self.assertIn(encode(self.front), body)

    @patch("httpx2.HTTPTransport.handle_request")
    def test_credit_error(self, post):
        post.return_value = httpx.Response(429, request=httpx.Request("POST","https://example.test"),
            json={"error":{"code":"credit_balance_exhausted","message":"private input"}})
        with patch.dict(os.environ,OMS_IMAGE_PROVIDER="openai",OPENAI_API_KEY="test"):
            result = self.client.post("/v1/turn/generate", content=encode(self.front),
                                      headers={"X-OMS-Paid":"confirmed"})
        self.assertEqual(result.status_code,422)
        self.assertIn("No API credits",result.json()["detail"])
        self.assertNotIn("private input",result.text)
        post.assert_called_once()

    @patch("packages.providers.openai.OpenAI")
    @patch("packages.providers.httpx.post")
    def test_provider_selection(self, google, openai):
        headers = {"X-OMS-Paid": "confirmed"}
        path = "/v1/turn/generate"
        image = encode(self.front)
        for name, first, second in (
            ("openai", " ", "unused"), ("gemini", "unused", ""),
            ("unknown", "unused", "unused"),
        ):
            with patch.dict(os.environ, OMS_IMAGE_PROVIDER=name,
                            OPENAI_API_KEY=first, GEMINI_API_KEY=second):
                self.assertFalse(self.client.get("/v1/turn/options").json()["provider"])
                self.assertEqual(self.client.post(path, content=image, headers=headers).status_code, 422)
        google.assert_not_called()
        openai.assert_not_called()
        with patch.dict(os.environ, OMS_IMAGE_PROVIDER="gemini",
                        OPENAI_API_KEY="unused", GEMINI_API_KEY="fake-google"):
            options = self.client.get("/v1/turn/options")
            self.assertTrue(options.json()["provider"])
            self.assertNotIn("fake-google", options.text)
            self.assertEqual(self.client.post(path, content=image).status_code, 403)
            google.assert_not_called()
            request = gemini_http.Request("POST", "https://example.test")
            google.return_value = gemini_http.Response(200, request=request, json={
                "steps": [{"type": "model_output", "content": [
                    {"type": "image", "data": base64.b64encode(image).decode()}]}]})
            self.assertEqual(self.client.post(path, content=image, headers=headers).content, image)
            google.assert_called_once()
            args, kwargs = google.call_args
            self.assertEqual(args[0], "https://generativelanguage.googleapis.com/v1beta/interactions")
            self.assertEqual(kwargs["headers"]["x-goog-api-key"], "fake-google")
            payload = kwargs["json"]
            self.assertEqual(payload["model"], "gemini-nano-banana-3")
            self.assertEqual(base64.b64decode(payload["input"][0]["data"]), image)
            self.assertEqual(payload["response_format"]["background"], "transparent")
            self.assertEqual(payload["response_format"]["aspect_ratio"], "2:3")
            google.return_value = gemini_http.Response(429, request=request, text="private response")
            result = self.client.post(f"/v1/animations/generate?source={self.master}&action=run&direction=S",
                                      headers=headers)
            self.assertEqual(result.status_code, 422)
            self.assertNotIn("private response", result.text)
            self.assertEqual(google.call_args.kwargs["json"]["response_format"]["aspect_ratio"], "3:2")
            self.assertEqual(google.call_count, 2)
            openai.assert_not_called()

    def test_upload_limits(self):
        oversized = b"x" * (studio.LIMIT + 1)
        for path in ("/v1/render", "/v1/turn/approve"):
            with self.subTest(path=path):
                self.assertEqual(self.client.post(path, content=oversized).status_code, 413)
        self.assertEqual(len(studio.history()), 1)

    def test_unknown_turn_action(self):
        self.assertEqual(self.client.post("/v1/turn/unknown").status_code, 404)

    def test_linked_concept(self):
        source = encode(Image.new("RGB",(11,12),"purple"),"JPEG")
        files = {"concept": ("idea.jpg", source), "drawing": ("draft.png", encode(self.front))}
        r = self.client.post("/v1/turn/save",files=files)
        self.assertEqual(r.status_code,200,r.text)
        saved = r.json()
        for key,expected in [("concept_id",source),("asset_id",encode(self.front))]:
            image = self.client.get("/v1/images/"+saved[key]+"?original=true")
            self.assertEqual(image.content,expected)
        self.assertEqual(self.client.get("/v1/turn/front/"+saved["id"]).json(),saved)
        files["concept"] = ("broken.png",b"invalid")
        self.assertEqual(self.client.post("/v1/turn/save",files=files).status_code,422)
        self.assertEqual(len(studio.history()),2)

import asyncio
import base64
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from PIL import Image

from apps.api import app, TOKEN
from packages import studio
from tests.test_pixel import encode


class Studio(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name).resolve()
        self.enterContext(patch.object(studio, "DATA", self.folder))
        self.client = TestClient(app, headers={"Authorization": "Bearer " + TOKEN})
        self.data = encode(Image.new("RGB", (4, 6), "purple"))

    def test_api(self):
        self.assertEqual(TestClient(app).get("/v1/versions").status_code, 401)
        self.assertEqual(self.client.get("/v1/versions", headers={"origin":"https://invalid.test"}).status_code,403)
        for suffix, data in [("", b"broken"), ("?colors=1", self.data),
                             ("?extra=x", self.data), ("", encode(Image.new("RGBA",(2,2))))]:
            self.assertEqual(self.client.post("/v1/render"+suffix, content=data).status_code,422)
        self.assertEqual(self.client.get("/v1/versions").json(), [])
        first = self.client.post("/v1/render?name=demo", content=self.data).json()
        second = self.client.post("/v1/render?width=32&asset_id="+first["asset_id"]).json()
        self.assertEqual(second["input_sha256"], first["input_sha256"])
        self.assertNotEqual(first["id"],second["id"])
        self.assertEqual(self.client.get("/v1/versions").json(),[second,first])
        self.assertEqual(self.client.get("/v1/images/"+first["asset_id"]+"?original=true").content,self.data)

    def test_mcp(self):
        asyncio.run(asyncio.wait_for(self.exercise(), timeout=60))

    async def exercise(self):
        folder = self.folder / "imports"
        folder.mkdir()
        (folder/"bot.png").write_bytes(self.data)
        (self.folder/"outside.png").write_bytes(self.data)
        params = StdioServerParameters(command=sys.executable, args=["-m","apps.mcp_server"],
                                       cwd=str(studio.ROOT), env={"OMS_DATA":str(self.folder)})
        async with stdio_client(params) as channels, ClientSession(*channels) as client:
            await client.initialize()
            self.assertEqual({t.name for t in (await client.list_tools()).tools},
                             {"process_sprite","list_versions","preview_sprite","export_sprite",
                              "sprite_prompt","approve_master","assemble_turntable"})
            front = Image.new("RGBA",(12,16))
            front.paste("gold",(2,2,10,14))
            (folder/"front.png").write_bytes(encode(front))
            sheet = Image.new("RGBA",(48,32))
            for i in range(8):
                pose = front.copy()
                pose.putpixel((2+i, 5), (0, 0, 0, 0))
                sheet.paste(pose,(12*(i%4),16*(i//4)))
            (folder/"sheet.png").write_bytes(encode(sheet))
            prompt = await client.call_tool("sprite_prompt",{"view":"sheet"})
            self.assertIn("eight",prompt.content[0].text)
            approved = await client.call_tool("approve_master",{"filename":"front.png"})
            packed = await client.call_tool("assemble_turntable",{
                "filename":"sheet.png","master_id":approved.structuredContent["id"]})
            self.assertFalse(packed.isError,packed.content)
            self.assertEqual(packed.structuredContent["width"],512)
            bad = await client.call_tool("process_sprite", {"filename":"../outside.png"})
            self.assertTrue(bad.isError)
            result = await client.call_tool("process_sprite", {"filename":"bot.png"})
            self.assertFalse(result.isError, result.content)
            key = result.structuredContent["id"]
            args = {"version_id":key}
            image = (await client.call_tool("preview_sprite",args)).content[0]
            self.assertEqual(image.mimeType,"image/png")
            png = base64.b64decode(image.data)
            self.assertTrue(png.startswith(bytes.fromhex("89504e470d0a1a0a")))
            path = Path((await client.call_tool("export_sprite",args)).content[0].text)
            self.assertEqual(path.read_bytes(), png)
        self.assertEqual(self.client.get("/v1/versions").json()[0]["id"],key)
        self.assertEqual(self.client.get("/v1/images/"+key).content,png)

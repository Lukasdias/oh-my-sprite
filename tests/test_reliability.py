from contextlib import closing
import io
import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from threading import Event
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from apps import reliability as queue
from apps.api import app
from packages import providers, studio, turn


class Reliability(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(studio, "DATA", root))
        self.client = self.enterContext(TestClient(app))
        data = io.BytesIO()
        Image.new("RGBA", (3, 4), "blue").save(data, "PNG")
        self.png = data.getvalue()

    def test_projects(self):
        c = self.client
        original = c.post("/v1/render", content=self.png).json()
        key = c.post("/v1/projects?name=Art").json()["id"]
        headers = {"X-OMS-Project": key}
        self.assertEqual(c.get("/v1/versions", headers=headers).json(), [])
        self.assertEqual(c.get("/v1/images/" + original["id"], headers=headers).status_code, 404)
        other = c.post("/v1/render", content=self.png, headers=headers).json()
        self.assertEqual(c.get("/v1/versions", headers=headers).json(), [other])
        self.assertEqual(c.get("/v1/versions").json(), [original])
        self.assertEqual(c.post("/v1/projects/" + key + "?archived=true").status_code, 200)
        self.assertEqual(c.get("/v1/versions", headers=headers).json()["code"], "project_missing")
        self.assertEqual(c.get("/v1/versions", headers={"X-OMS-Project": "../"}).status_code, 404)
        c.post("/v1/projects/" + key + "?archived=false&name=Other")
        self.assertEqual(c.get("/v1/versions", headers=headers).json(), [other])

    def test_snapshot(self):
        c = self.client
        first = c.post("/v1/render", content=self.png).json()
        key = c.post("/v1/backups").json()["id"]
        c.post("/v1/render", content=self.png)
        queue.startup_backup()
        queue.startup_backup()
        self.assertEqual(len(c.get("/v1/backups").json()), 2)
        clone = c.post("/v1/projects?name=Copy&backup=" + key).json()["id"]
        headers = {"X-OMS-Project": clone}
        self.assertEqual(c.get("/v1/versions", headers=headers).json(), [first])
        self.assertEqual(len(c.get("/v1/versions").json()), 2)
        self.assertEqual(c.post("/v1/projects?name=X&backup=" + key, headers=headers).status_code, 404)
        with closing(studio.db()) as db:
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], studio.SCHEMA_VERSION)

    def test_schema(self):
        c = self.client
        with closing(studio.db()) as db:
            db.execute("PRAGMA user_version=99")
        result = c.post("/v1/render", content=self.png)
        self.assertEqual(result.status_code, 503)
        self.assertEqual(result.json()["code"], "storage_unavailable")
        with closing(sqlite3.connect(studio.DATA / "studio.sqlite")) as db:
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 99)
            self.assertEqual(db.execute("SELECT count(*) FROM versions").fetchone()[0], 0)
        invalid = c.post("/v1/render?width=oops", content=self.png)
        self.assertEqual(invalid.json()["fields"], [["query", "width"]])
        self.assertEqual(invalid.json()["code"], "invalid_request")

    def test_usage(self):
        headers = {"Idempotency-Key": "d"*32, "X-OMS-Paid": "confirmed"}
        with patch.dict(os.environ, OMS_IMAGE_PROVIDER="openai", OPENAI_API_KEY="fake",
                        OMS_ESTIMATED_USD_PER_IMAGE="0.03"), patch.dict(
                            providers.ADAPTERS, openai=lambda *args: self.png):
            for _ in range(2):
                response = self.client.post("/v1/turn/generate", content=self.png, headers=headers)
                self.assertEqual(response.status_code, 202)
            queue.worker.submit(lambda: None).result(timeout=5)
        [job] = self.client.get("/v1/jobs").json()
        self.assertEqual((job["provider"], job["estimate_usd"], job["status"]),
                         ("openai", 0.03, "completed"))
        self.assertNotIn("fake", str(job))

    def test_jobs(self):
        c = self.client
        started, release = Event(), Event()

        def fake(*args):
            started.set()
            if not release.wait(10):
                raise TimeoutError()
            return self.png

        headers = {"Idempotency-Key": "a"*32, "X-OMS-Paid": "confirmed"}
        url = "/v1/turn/generate"
        with patch.object(turn, "generate", side_effect=fake) as provider:
            self.assertEqual(c.post(url, headers={"Idempotency-Key": "a"*32}).status_code, 403)
            try:
                first = c.post(url, headers=headers, content=self.png)
                self.assertEqual(first.status_code, 202)
                self.assertTrue(started.wait(3))
                self.assertEqual(c.post(url, headers=headers, content=self.png).json(), first.json())
                self.assertEqual(c.post(url, headers=headers, content=b"x").status_code, 409)
                headers["Idempotency-Key"] = "b"*32
                second = c.post(url, headers=headers, content=self.png).json()
                path = "/v1/jobs/" + first.json()["id"]
                self.assertEqual(c.post(path + "/cancel").status_code, 409)
                self.assertEqual(c.post("/v1/jobs/" + second["id"] + "/cancel").status_code, 200)
            finally:
                release.set()
                queue.worker.submit(lambda: None).result(timeout=5)
            provider.assert_called_once()
        with queue.catalog() as db:
            db.execute("INSERT INTO jobs(id,project,status) VALUES ('lost','default','running')")
        queue.recover()
        self.assertEqual(c.get(path + "?result=true").content, self.png)
        self.assertEqual(c.get("/v1/jobs/lost").json()["status"], "interrupted")
        self.assertEqual(c.get("/v1/jobs/" + second["id"]).json()["status"], "cancelled")
        other = c.post("/v1/projects?name=Other").json()["id"]
        self.assertEqual(c.get(path, headers={"X-OMS-Project": other}).status_code, 404)

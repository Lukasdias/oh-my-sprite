from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from apps import api


class Branding(TestCase):
    def test_local_access(self):
        folder = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(api.studio, "DATA", Path(folder)))
        client = TestClient(api.app)
        for path in ("/v1/turn/options", "/v1/animations?source=fixture"):
            self.assertEqual(client.get(path).status_code, 200)
            for headers in ({"Origin": "https://invalid.test"}, {"Sec-Fetch-Site": "cross-site"},
                            {"Sec-Fetch-Site": "same-site"}):
                self.assertEqual(client.get(path, headers=headers).status_code, 403)
        self.assertEqual(client.get("/v1/turn/options", headers={"Host": "invalid.test"}).status_code, 400)
        self.assertEqual(client.post("/v1/turn/generate", content=b"test").status_code, 403)

    def test_startup(self):
        with TemporaryDirectory() as folder, patch.object(api, "CLIENT", Path(folder)):
            (Path(folder) / "_shell.html").write_text("<script></script>")
            client = TestClient(api.app)
            page = client.get("/")
            self.assertEqual(page.status_code, 200)
            policy = page.headers["content-security-policy"]
            scripts = next(rule for rule in policy.split(";") if "script-src" in rule)
            self.assertIn("'wasm-unsafe-eval'", scripts.split())
            self.assertNotIn("'unsafe-eval'", scripts.split())
            response = client.get("/v1/turn/options")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(set(response.json()), {"demo", "provider"})
            self.assertTrue(all(type(value) is bool for value in response.json().values()))

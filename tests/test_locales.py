import json
import re
import unittest
from packages.animation import POSES
from pathlib import Path


class Locales(unittest.TestCase):
    def test_catalogs(self):
        src = Path(__file__).resolve().parents[1] / "apps/studio/src"
        en, pt = (json.loads((src / name).read_text("utf8"))
                  for name in ("en.json", "pt.json"))
        self.assertEqual(set(en), set(pt))
        keys = {"idle", "walk", "run"}
        keys.update("pose." + pose for plan in POSES.values() for pose in plan)
        for path in src.rglob("*.ts*"):
            code = path.read_text("utf8")
            keys.update(re.findall(r'\btr\(\s*"([^"]+)"', code))
        self.assertFalse(keys - set(en), keys - set(en))
        for key in en:
            self.assertTrue(en[key].strip() and pt[key].strip(), key)
            self.assertEqual(sorted(re.findall(r"{{\w+}}", en[key])),
                             sorted(re.findall(r"{{\w+}}", pt[key])), key)

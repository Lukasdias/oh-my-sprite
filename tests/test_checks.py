import contextlib
import io
import unittest
import sys
from types import ModuleType
from unittest.mock import patch
from scripts.check import check_env, validate


class Checks(unittest.TestCase):
    def test_env(self):
        check_env([".env.example"])
        with self.assertRaises(ValueError):
            check_env(["apps/api/.env.local"])

    def test_missing_case(self):
        with self.assertRaises(ValueError):
            validate({}, {"PIX-01"})

    def test_visual(self):
        with self.assertRaises(ValueError):
            validate({"ART-01": {"status": "verified", "test": "tests.test_controls.Controls.test_env"}}, {"ART-01"})

    def test_evidence(self):
        class Controls(unittest.TestCase):
            def test_fails(self):
                self.fail("Negative control")

            def test_skip(self):
                self.skipTest("Skipped control")

            def test_passes(self):
                self.assertEqual(2 + 2, 4)

        import tests
        module = ModuleType("tests.test_controls")
        module.Controls = Controls
        with patch.dict(sys.modules, {module.__name__: module}), \
                patch.object(tests, "test_controls", module, create=True), \
                contextlib.redirect_stderr(io.StringIO()):
            for suffix in ("missing", "fails", "skip", "passes"):
                row = {"status": "verified", "test": "tests.test_controls.Controls.test_" + suffix}
                with self.subTest(suffix=suffix):
                    if suffix == "passes":
                        self.assertEqual(validate({"X": row}, {"X"}), 1)
                    else:
                        with self.assertRaises(ValueError):
                            validate({"X": row}, {"X"})

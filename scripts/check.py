"""Local evidence checks. Run only in a trusted checkout, like any test suite."""
import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def validate(records, cases):
    if not cases or set(records) != cases:
        raise ValueError("Acceptance IDs differ from docs/product.md")
    seen = set()
    for case, row in records.items():
        status = row["status"]
        if case == "ART-01" and status != "manual":
            raise ValueError("Visual quality requires human review")
        if status in ("planned", "manual") and set(row) == {"status"}:
            continue
        test = row.get("test", "")
        if (status != "verified" or set(row) != {"status", "test"}
                or not re.fullmatch(r"tests\.test_\w+\.\w+\.test_\w+", test)
                or test.startswith("tests.test_checks.") or test in seen):
            raise ValueError(f"{case} needs a distinct focused test or a valid status")
        seen.add(test)
        suite = unittest.defaultTestLoader.loadTestsFromName(test)
        result = unittest.TextTestRunner().run(suite)
        if (result.testsRun != 1 or not result.wasSuccessful()
                or result.skipped or result.expectedFailures):
            raise ValueError(f"{case} lacks a passing test")
    return len(seen)


def check_env(names):
    for name in names:
        base = Path(name).name.lower()
        if base == ".env" or (base.startswith(".env.") and base != ".env.example"):
            raise ValueError("Tracked private environment file")


def main():
    sys.path.insert(0, str(ROOT))
    for name in ("oms-contract", "oms-sprite-qa"):
        body = (ROOT / ".agents/skills" / name / "SKILL.md").read_text("utf8")
        if not re.match(rf"---\nname: {name}\ndescription: [^\n:]+\n---\n\s*\S", body):
            raise ValueError(f"Unexpected metadata or empty skill for {name}")
    if (ROOT / ".git").exists():
        files = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
        check_env(files.decode("utf8").split("\0"))
    else:
        print("Git index check skipped (no local checkout)")
    spec = (ROOT / "docs/product.md").read_text("utf8")
    cases = set(re.findall(r"^\| ([A-Z]+-\d+) \|", spec, re.M))
    count = validate(json.loads((ROOT / "evidence.json").read_text("utf8")), cases)
    print(f"Register valid. Automated product cases verified: {count}/{len(cases)}")


if __name__ == "__main__":
    main()

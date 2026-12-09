"""Verify the optional preview's platform dependency policy without network or imports."""
from pathlib import Path
import unittest

from packaging.requirements import Requirement

REQUIREMENTS = Path(__file__).resolve().parents[1] / "requirements.txt"


def streamlit_spec(platform, version):
    requirements = [Requirement(line) for line in REQUIREMENTS.read_text(encoding="utf-8").splitlines()
                    if line.strip() and not line.lstrip().startswith("#")]
    selected = [r for r in requirements if r.name.lower() == "streamlit" and
                (r.marker is None or r.marker.evaluate({"sys_platform": platform, "python_version": version}))]
    if len(selected) != 1:
        raise AssertionError("expected exactly one Streamlit requirement")
    return selected[0].specifier


class OptionalPreviewSecurityTests(unittest.TestCase):
    def test_windows_cannot_select_versions_affected_by_cve_2026_33682(self):
        for version in ("3.9", "3.10", "3.11", "3.12", "3.13"):
            with self.subTest(python=version):
                spec = streamlit_spec("win32", version)
                self.assertFalse(spec.contains("1.32.0"))
                self.assertFalse(spec.contains("1.37.0"))
                self.assertFalse(spec.contains("1.53.1"))
                self.assertTrue(spec.contains("1.54.0"))
                self.assertFalse(spec.contains("2.0.0"))

    def test_b40_all_platforms_pin_reviewed_streamlit_and_never_select_legacy_versions(self):
        for platform in ("linux", "darwin", "win32"):
            for version in ("3.9", "3.10", "3.11", "3.12", "3.13"):
                with self.subTest(platform=platform, python=version):
                    spec = streamlit_spec(platform, version)
                    self.assertEqual(str(spec), "==1.54.0")
                    for affected in ("1.32.0", "1.42.0", "1.53.0", "1.53.1"):
                        self.assertFalse(spec.contains(affected))
                    self.assertTrue(spec.contains("1.54.0"))
                    self.assertFalse(spec.contains("1.54.1"))
                    self.assertFalse(spec.contains("2.0.0"))


if __name__ == "__main__":
    unittest.main()

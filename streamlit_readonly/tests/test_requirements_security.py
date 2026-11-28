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

    def test_existing_non_windows_hosting_constraints_remain_compatible(self):
        for platform in ("linux", "darwin"):
            with self.subTest(platform=platform):
                self.assertEqual(str(streamlit_spec(platform, "3.9")), "==1.32.0")
                self.assertEqual(str(streamlit_spec(platform, "3.10")), "==1.32.0")
                self.assertEqual(str(streamlit_spec(platform, "3.11")), "<2.0,>=1.42")
                self.assertEqual(str(streamlit_spec(platform, "3.12")), "<2.0,>=1.42")


if __name__ == "__main__":
    unittest.main()

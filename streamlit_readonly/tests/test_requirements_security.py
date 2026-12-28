"""A retired preview must not reintroduce Streamlit on any platform."""
from pathlib import Path
from packaging.requirements import Requirement


def test_no_streamlit_runtime():
    manifest = Path(__file__).resolve().parents[1] / "requirements.txt"
    dependencies = {Requirement(line).name.lower() for line in manifest.read_text(encoding="utf-8").splitlines()
                    if line.strip() and not line.lstrip().startswith("#")}
    assert "streamlit" not in dependencies
    assert {"pandas", "numpy", "akshare"} <= dependencies

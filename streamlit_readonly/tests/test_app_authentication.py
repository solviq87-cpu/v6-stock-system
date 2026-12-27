"""The independent login was retired in #1151, including its deployment entry."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_independent_web_login_is_retired():
    for relative in ("app.py", "zbpack.json", ".streamlit/config.toml"):
        assert not (ROOT / relative).exists()
    for source in ROOT.glob("*.py"):
        assert "import streamlit" not in source.read_text(encoding="utf-8")

"""Trace the source line only for asynchronous rendering errors in the prior isolated revocation test."""
from pathlib import Path
import subprocess, tempfile,sys
D=Path(__file__).resolve().parent
src=(D.parent/'continuity/owner-bound.cjs').read_text()
marker="?.[1]||null});"
assert src.count(marker)==1
src=src.replace(marker,"?.[1]||null;(s.errors??=[]).push({phase:e.phase,kind:err.name,line:s.errorLine})});")
with tempfile.TemporaryDirectory()as d:
 script=Path(d)/'owner-bound.cjs';script.write_text(src)
 raise SystemExit(subprocess.run(['node',script]).returncode)

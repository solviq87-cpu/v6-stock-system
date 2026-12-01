"""Run from any working directory. Writes TAP and a case-by-case receipt."""
import csv
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

here = Path(__file__).resolve().parent
root = here.parents[2]
with (here / "lifecycle-cases.tsv").open(encoding="utf-8") as stream:
    cases = list(csv.DictReader(stream, delimiter="\t"))
if [x["id"] for x in cases] != [f"L{i:02d}" for i in range(1, 15)] + [f"X{i:02d}" for i in range(1, 16)]:
    raise ValueError("missing or reordered requested phase/scenario")

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def target(name):
    return (here/"lifecycle-scenarios.cjs" if name == "@scenarios" else root/"V6_BO/tests"/(name+".test.js"))

paths = sorted(set(target(x["testFile"]) for x in cases))
files = [str(x.relative_to(root)) for x in paths]
command = ["node", "--test", "--test-concurrency=2", "--test-reporter=tap", *files]
env = dict(os.environ, TZ="UTC")
p = subprocess.run(command, cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
tap_path = here / "lifecycle-combined.tap"
tap_path.write_bytes(p.stdout)
lines = p.stdout.decode().splitlines()
passed = [re.sub(r"^ok [0-9]+ - ", "", s) for s in lines if re.match(r"^ok [0-9]+ - ", s) and not re.search(r" # (?:SKIP|TODO)", s, re.I)]
for case in cases:
    matches = [s for s in passed if s.startswith(case["assertionPrefix"])]
    case["passed"] = len(matches) == 1
    case["assertion"] = matches[0] if case["passed"] else None
    case["testFile"] = str(target(case["testFile"]).relative_to(root))

critical = [root/"V6_BO/src/core/closing-card-snapshot.js", root/"V6_BO/src/core/session-index-feed.js",
            root/"V6_BO/config/research-calendar-2026.json", root/"docs/validation/fayo-policy-implementation/replay.json"]
receipts = [here/name for name in ["lifecycle-after.tap", "lifecycle-baseline.tap", "lifecycle-combined.tap", "lifecycle-cases.tsv", "lifecycle-verify.py"]]
report = dict(baseline="2f07d70dcbd153dbacdbeb6911e6ec217c3dc586", runFinishedUtc=datetime.now(timezone.utc).isoformat(),
              node=subprocess.check_output(["node","--version"],text=True).strip(), exitCode=p.returncode,
              command=command, coreTestsSummary=[s for s in lines if re.match(r"^# (tests|pass|fail|skipped|cancelled|todo|duration_ms) ",s)],
              sha256={str(x.relative_to(root)):digest(x) for x in paths+critical+receipts}, cases=cases)
(here/"lifecycle-matrix.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
print(report["coreTestsSummary"], sum(x["passed"] for x in cases), "/", len(cases))
sys.exit(p.returncode or int(not all(x["passed"] for x in cases)))

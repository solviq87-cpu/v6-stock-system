"""Export the verified A01–R08 task index as TSV, preserving scope and open gaps."""
import csv
import json
import re
import string
import sys
from pathlib import Path

directory = Path(__file__).resolve().parent
columns = ["id", "status", "producer", "input/output", "consumer", "time", "tests",
           "entry", "observed", "limits", "cost/rollback", "source/license"]
references = json.loads((directory / "references.json").read_text())
tasks = {}
for group in ("AD", "BC", "ENP", "FLM", "GHP", "IJO", "KPQR"):
    with (directory / (group + ".tsv")).open(encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source, delimiter="\t"):
            task = row["id"]
            if task in tasks or not all(row.get(key, "").strip() for key in columns[:-1]):
                raise ValueError(f"{group}: duplicated ID or empty evidence field in {task}")
            methods = [item["id"] for item in references
                       if task in re.findall(r"[A-R][0-9]{2}", item["tasks"])]
            if not row.get("source/license"):
                row["source/license"] = "本仓生产者源码和既有依赖，随冻结 Git 树核对"
                if methods:
                    row["source/license"] += "；外部设计/数学参考见 references.json " + ", ".join(methods)
            tasks[task] = row
expected = {f"{module}{n:02}" for module in string.ascii_uppercase[:18] for n in range(1, 9)}
if set(tasks) != expected:
    raise ValueError(f"task index mismatch: {sorted(expected.symmetric_difference(tasks))}")
out = csv.DictWriter(sys.stdout, columns, delimiter="\t", lineterminator="\n")
out.writeheader()
out.writerows(tasks[task] for task in sorted(tasks))

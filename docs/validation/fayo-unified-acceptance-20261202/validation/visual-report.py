"""Verify current browser-run receipts. Run from the repository root."""
import argparse
import gzip
import hashlib
import json
import subprocess
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("width_pair", type=Path, help="FAYO_QA_DIR from 390,1366")
parser.add_argument("other_widths", type=Path, help="FAYO_QA_DIR from 320,402,768,1920")
parser.add_argument("tested_tree", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--prefix", choices=["visual", "visual-surfaces"], default="visual")
args = parser.parse_args()
root = args.tested_tree.resolve()
read = lambda path: json.loads(path.read_text(encoding="utf-8"))
inventory = read(root / "docs/validation/fayo-ux-depth-20261202/ROUTE_INVENTORY.json")
products = {view + "/" + sub for _, _, view, sub, *_ in inventory["canonicalWorkspaces"]}
secondary = {view + "/" + sub for rows in inventory["secondaryWorkspaces"].values() for _, view, sub, *_ in rows}
expected = products | secondary
assert len(products) == 17 and len(expected) == 83
assert len(inventory["pools"]) == 22 and len(inventory["originalCapabilities"]) == 117
accounts = {}
physical = {}
all_rows = []
for directory in [args.width_pair, args.other_widths]:
    report = read(directory / "fayo-browser-report.json")
    assert not report.get("geometryFailures"), "Measured route failure in original executable"
    contrast = [read(p) for p in sorted(directory.glob("fayo-contrast-*.json")) if "fixture" not in p.name]
    all_rows.extend(contrast)
    for row in report["report"]:
        if row.get("kind") or not row.get("width"):
            continue
        width = row["width"]
        physical[width] = {"entryReadyMs": row["entryReadyMs"], "requests": row["requests"], "insets": row.get("shellTouch")}
        if not row.get("workspaces"):
            continue
        observed = {path for group in row["workspaces"] for path in group["routes"]}
        routed = {r["label"].removeprefix("workspace-").rsplit("-", 1)[0] for r in contrast
                  if r["label"].startswith("workspace-") and "/" in r["label"] and r["label"].endswith("-" + str(width))}
        assert observed == expected == routed, (width, sorted(expected ^ observed), sorted(expected ^ routed))
        accounts[width] = {"clickedAndMeasured": len(routed), "routes": sorted(routed)}
assert set(physical) == {320, 390, 402, 768, 1366, 1920}
assert set(accounts) == {390, 1366}
assert len({r["label"] for r in all_rows}) == len(all_rows)
fields = ["checked", "pass", "fail", "unresolved", "exempt", "svgElements"]
totals = {f: sum(r[f] for r in all_rows) for f in fields}
assert totals["checked"] == totals["pass"] + totals["fail"] + totals["unresolved"]
assert not any(r["truncated"] or r["fail"] for r in all_rows), "Unresolved measurable contrast failure or traversal truncation"
raw = json.dumps(all_rows, ensure_ascii=False, separators=(",", ":")).encode()
args.output.mkdir(parents=True, exist_ok=True)
(args.output / (args.prefix + "-contrast.json.gz")).write_bytes(gzip.compress(raw, mtime=0))
files = ["V6_BO/public/nova/product-shell.css", "V6_BO/scripts/fayo-safe-area-browser-check.js",
         "V6_BO/scripts/fayo-browser-check.js", "V6_BO/scripts/fayo-contrast-audit.js"]
if args.prefix == "visual-surfaces":
    files.append("V6_BO/scripts/fayo-chart-ink-browser-check.js")
manifest = {
    "scope": "Real Chromium; local synthetic HTTP. CSS viewports and modelled insets only.",
    "head": subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"], text=True).strip(),
    "trackedChanges": subprocess.check_output(["git", "-C", str(root), "diff", "--name-only", "HEAD"], text=True).splitlines(),
    "sha256": {file: hashlib.sha256((root / file).read_bytes()).hexdigest() for file in files},
    "viewports": physical, "routes": accounts, "contrastObservationCount": len(all_rows),
    "contrastCounts": totals, "contrastUncompressedSHA256": hashlib.sha256(raw).hexdigest()
}
if args.prefix == "visual-surfaces":
    signatures = {}
    for row in all_rows:
        html_unknown = 0
        for profile in row["surfaceProfiles"]:
            kind = profile["kind"]
            count = profile["count"]
            if kind != "svg-text":
                html_unknown += count
            key = json.dumps({k:v for k,v in profile.items() if k != "count"}, sort_keys=True)
            current = signatures.setdefault(key, {"profile":json.loads(key), "total":0, "observations":{}})
            current["total"] += count
            current["observations"][row["label"]] = count
            assert profile["status"] != "fail", "Measured surface mismatch"
        assert html_unknown == row["unresolved"]
    manifest["signatures"] = list(signatures.values())
(args.output / (args.prefix + "-summary.json")).write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

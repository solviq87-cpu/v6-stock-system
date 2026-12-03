"""Compare identical local inputs on three pinned checkouts, with fresh per-run state."""

import argparse
import hashlib
import itertools
import json
import os
from pathlib import Path
import platform
import statistics
import subprocess
import sys

HERE = Path(__file__).resolve().parent
LABELS = ("dev", "combined", "candidate")


def git(root, *args):
    return subprocess.check_output(["git", "-C", root, *args], text=True).strip()


def business_result(receipt):
    # Archive content addresses bind the producer version; compare their fields below.
    excluded = {"triggerId", "archiveFieldDigests", "timings", "journalDelta"}
    return {
        "daily": receipt["daily"],
        "intraday": {k: v for k, v in receipt["intraday"].items() if k not in excluded},
    }


def changed(keys1, keys2):
    return sorted(k for k in keys1.keys() | keys2.keys() if keys1.get(k) != keys2.get(k))


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for label in LABELS:
        cli.add_argument(label, type=Path)
    cli.add_argument("--node", default="node")
    cli.add_argument("--rounds", type=int, default=6)
    cli.add_argument("--output", type=Path, required=True)
    args = cli.parse_args()
    if args.rounds < 1:
        cli.error("rounds must be positive")
    script = HERE / "joint-replay.cjs"
    roots = {k: getattr(args, k).resolve() for k in LABELS}
    shas = {k: git(root, "rev-parse", "HEAD") for k, root in roots.items()}
    # Tracked application, fixture and input bytes must come from the reported checkout.
    targets = ["V6_BO", "docs/validation/fayo-strategy-comparison-20261128/history.json"]
    for label, root in roots.items():
        dirty = git(root, "status", "--porcelain", "--", *targets)
        if dirty:
            raise SystemExit(f"{label}: uncommitted inputs; use a detached clean checkout")
    orders = list(itertools.permutations(LABELS))
    samples = []
    first = {}
    mismatches = []
    for i in range(args.rounds):
        for label in orders[i % len(orders)]:
            run = subprocess.run([args.node, str(script), str(roots[label])], text=True,
                                 stdout=subprocess.PIPE, check=True, timeout=90)
            receipt = json.loads(run.stdout)
            if receipt["sha"] != shas[label] or git(roots[label], "rev-parse", "HEAD") != shas[label]:
                raise SystemExit(f"{label}: checkout moved during benchmark")
            original = first.setdefault(label, receipt)
            if business_result(original) != business_result(receipt):
                mismatches.append(f"{label}: repeat {i + 1} changed financial or public business result")
            row = receipt["intraday"]
            if row["triggerId"] != original["intraday"]["triggerId"]:
                mismatches.append(f"{label}: repeat {i + 1} changed frozen signal identity")
            samples.append({"round": i + 1, "version": label, "id": row["triggerId"],
                            "archiveChangesFromFirst": changed(original["intraday"]["archiveFieldDigests"],
                                                              row["archiveFieldDigests"]),
                            **row["timings"], "journalFiles": row["journalDelta"]["files"],
                            "journalBytes": row["journalDelta"]["bytes"], "queueDepth": row["queueLength"]})
    for label in LABELS[1:]:
        for section in ["daily", "intraday"]:
            left, right = (business_result(first[key])[section] for key in ["dev", label])
            for key in changed(left, right):
                mismatches.append(f"dev vs {label}: {section}.{key}")
    metrics = sorted(k for k in samples[0] if k not in ["version", "round", "id", "archiveChangesFromFirst"])
    medians = {label: {metric: statistics.median(row[metric] for row in samples if row["version"] == label)
                       for metric in metrics} for label in LABELS}
    pairs = {}
    for older in LABELS[:-1]:
        pairs[older + "_to_candidate"] = {
            "archiveFieldsChanged": changed(first[older]["intraday"]["archiveFieldDigests"],
                                           first["candidate"]["intraday"]["archiveFieldDigests"]),
            "medianDelta": {metric: round(medians["candidate"][metric] - medians[older][metric], 3)
                            for metric in metrics},
        }
        field_changes = pairs[older + "_to_candidate"]["archiveFieldsChanged"]
        for key in set(field_changes) - {"strategyDependencies", "strategyVersion"}:
            mismatches.append(f"{older} vs candidate: unreviewed frozen evidence field {key}")
    report = {"schema": 1, "platform": platform.system() + " " + platform.release(),
              "architecture": platform.machine(), "cpuCount": os.cpu_count(), "node": first["candidate"]["node"],
              "sha": shas, "runnerSha256": sha256(script), "comparatorSha256": sha256(Path(__file__)),
              "roundsPerVersion": args.rounds, "runOrder": [row["version"] for row in samples],
              "businessDifferences": mismatches, "firstReceipt": first, "medians": medians,
              "comparisons": pairs, "samples": samples}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    return bool(mismatches)


if __name__ == "__main__":
    sys.exit(main())

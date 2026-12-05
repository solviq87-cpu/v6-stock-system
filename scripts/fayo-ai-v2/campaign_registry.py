"""Read-only original task identities and historical CI receipts.

An identity registry is not an acceptance ledger. Historical CI evidence is
never promoted to acceptance of current code or a production environment.
"""
import json
import re
from pathlib import PurePosixPath

import runner as r

SOURCES = {
    "skill": "V6_BO/config/intelligence-skills.json",
    "governance": "V6_BO/config/system-governance.json",
    "linkage": "docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md",
}
WORKFLOWS = {"V6 CI", "V6 UI Browser Geometry", "V6 PR Commit Coverage"}
SAFE_TASK = re.compile(r"^docs/fayo-ai-v3/tasks/[A-Za-z0-9][A-Za-z0-9_.-]{0,80}\.(?:md|txt)$")


def manifest_path(task_file):
    if not task_file or not SAFE_TASK.fullmatch(task_file):
        return None
    return "docs/fayo-ai-v3/ledgers/" + PurePosixPath(task_file).stem + ".json"


def source_ids(kind, content):
    if kind == "skill":
        rows = json.loads(content)["candidates"]
        r.need(isinstance(rows, list) and len(rows) <= 500, "Invalid skill registry size.")
        ids = [x["id"] for x in rows]
        r.need(all(isinstance(x, str) and re.fullmatch(r"[a-z0-9][a-z0-9_.-]{0,100}", x) for x in ids),
               "Invalid skill registry identity.")
    elif kind == "governance":
        rows = json.loads(content)["items"]
        r.need(isinstance(rows, list) and len(rows) <= 500, "Invalid governance registry size.")
        ids = [x["id"] for x in rows]
        r.need(all(type(x) is int and 1 <= x <= 10000 for x in ids), "Invalid governance identity.")
    elif kind == "linkage":
        # The first contiguous Lxx table is the original matrix. Later
        # historical tables may repeat IDs and must never expand the registry.
        rows = content.splitlines()
        ids = []
        for line in rows:
            match = re.match(r"^\s*\|\s*(L\d{2,3})\s*\|", line)
            if match:
                ids.append(match.group(1))
            elif ids:
                break
        r.need(len(ids) <= 500, "Invalid linkage registry size.")
    else:
        raise r.Stop("Unsupported original registry kind.")
    r.need(bool(ids) and len(ids) == len(set(ids)), "Empty or duplicate original identities.")
    return [{"kind": kind, "original_id": x} for x in ids]


def checked_manifest(data, task_file, task_blob):
    r.need(isinstance(data, dict) and set(data) == {
        "version", "task_file", "task_blob_sha", "registry_commit",
        "registry_sources", "historical_runs"
    }, "Invalid original registry manifest fields.")
    r.need(data["version"] == 1 and data["task_file"] == task_file
           and r.checked_sha(data["task_blob_sha"]) == task_blob,
           "Original registry manifest is not bound to this task file.")
    r.checked_sha(data["registry_commit"])
    sources = data["registry_sources"]
    r.need(isinstance(sources, list) and len(sources) == len(SOURCES),
           "Original registry source set invalid.")
    seen = set()
    for row in sources:
        r.need(isinstance(row, dict) and set(row) == {"kind", "path", "blob_sha", "count"},
               "Invalid registry source fields.")
        kind = row["kind"]
        r.need(kind in SOURCES and kind not in seen and row["path"] == SOURCES[kind]
               and type(row["count"]) is int and 1 <= row["count"] <= 500,
               "Unknown or duplicate registry source.")
        r.checked_sha(row["blob_sha"])
        seen.add(kind)
    runs = data["historical_runs"]
    r.need(isinstance(runs, list) and len(runs) <= 12, "Invalid historical run count.")
    used = set()
    for row in runs:
        r.need(isinstance(row, dict) and set(row) == {"run_id", "workflow", "head_sha"}
               and type(row["run_id"]) is int and row["run_id"] > 0 and row["run_id"] not in used
               and row["workflow"] in WORKFLOWS, "Invalid historical run reference.")
        r.checked_sha(row["head_sha"])
        used.add(row["run_id"])
    return data


def historical_receipt(reference):
    try:
        run = r.gh("actions/runs/" + str(reference["run_id"]))
        matches = (
            run.get("id") == reference["run_id"]
            and run.get("name") == reference["workflow"]
            and run.get("head_sha") == reference["head_sha"]
            and run.get("repository", {}).get("full_name") == r.REPO
            and run.get("event") == "pull_request"
            and run.get("status") == "completed"
            and run.get("conclusion") == "success"
        )
    except (r.Stop, ValueError, TypeError, AttributeError, KeyError):
        matches = False
    return {**reference, "status": "VERIFIED_HISTORICAL_CI" if matches else "UNVERIFIED",
            "current_full_acceptance": False}


def snapshot(task_file, entries, dev):
    path = manifest_path(task_file)
    if path is None or path not in entries:
        return None
    try:
        r.need(task_file in entries, "Task file is missing.")
        data = checked_manifest(json.loads(r.read_blob(entries[path], 48000)),
                                task_file, r.checked_sha(entries[task_file]["sha"]))
        old = r.tree_index(data["registry_commit"])
        identities = []
        for source in data["registry_sources"]:
            entry = old.get(source["path"])
            r.need(entry is not None and entry["sha"] == source["blob_sha"],
                   "Historical registry source identity mismatch.")
            content = r.read_blob(entry, 400000)
            rows = source_ids(source["kind"], content)
            r.need(len(rows) == source["count"], "Original registry count mismatch.")
            identities.extend(rows)
        keys = {(x["kind"], str(x["original_id"])) for x in identities}
        r.need(len(keys) == len(identities), "Duplicate original task identity.")
        return {
            "state": "VERIFIED_ORIGINAL_REGISTRY",
            "dev": dev, "manifest_path": path, "manifest_blob_sha": entries[path]["sha"],
            "task_file": task_file, "task_blob_sha": data["task_blob_sha"],
            "registry_commit": data["registry_commit"],
            "registry_sources": data["registry_sources"],
            "original_task_count": len(identities), "identities": identities,
            "historical_ci": [historical_receipt(x) for x in data["historical_runs"]],
            "full_acceptance_count": None, "completion_percent": None,
            "note": "Original identities and historical CI are separate from current task-level "
                    "engineering and production acceptance."
        }
    except (r.Stop, ValueError, KeyError, TypeError, AttributeError):
        # Do not inject malformed registry contents into the planner or claim
        # acceptance. Other independently eligible work can still be planned.
        return {
            "state": "REGISTRY_UNVERIFIED", "dev": dev, "manifest_path": path,
            "task_file": task_file, "original_task_count": None,
            "full_acceptance_count": None, "completion_percent": None,
            "note": "Registry identity or evidence could not be verified; review before accepting any original tasks."
        }


def checked_snapshot(data, plan):
    if data is None:
        return None
    r.need(isinstance(data, dict) and data.get("dev") == plan["dev"]
           and data.get("task_file") == plan.get("task_file")
           and data.get("state") in ("VERIFIED_ORIGINAL_REGISTRY", "REGISTRY_UNVERIFIED")
           and data.get("full_acceptance_count") is None
           and data.get("completion_percent") is None, "Invalid original registry snapshot.")
    if data["state"] == "VERIFIED_ORIGINAL_REGISTRY":
        identities = data["identities"]
        r.need(isinstance(identities, list) and len(identities) == data["original_task_count"]
               and 0 < len(identities) <= 1500, "Original registry snapshot count mismatch.")
        keys = {(x["kind"], str(x["original_id"])) for x in identities}
        r.need(len(keys) == len(identities) and all(x[0] in SOURCES for x in keys),
               "Invalid original identity set.")
        r.need(all(x.get("current_full_acceptance") is False for x in data["historical_ci"]),
               "Historical CI cannot establish current full acceptance.")
        r.checked_sha(data["registry_commit"])
        r.checked_sha(data["manifest_blob_sha"])
        r.need(r.blobsha(plan["master"].encode()) == data["task_blob_sha"],
               "Registry snapshot task blob mismatch.")
    return data

"""Bounded, explicitly offline EBM challenger using the original fixed baselines.

No pickle, account, network, model service, package installer or promotion path.
JSON on stdin; optional reviewed dependencies belong in an isolated dev target.
"""
import hashlib
import importlib.util
import json
import math
import os
import pathlib
import sys
import time

# This is a separate explicitly invoked research process. Keep BLAS within the
# same one-worker budget as the original fixed models before importing NumPy.
for variable in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[variable] = "1"

VERSION = "stage4-ebm-challenge-v1"
UPSTREAM = {
    "version": "0.7.8",
    "sourceSha": "8436c972bf67128f17319963ef4a917b1532538c",
    "license": "MIT",
    "wheelSha256": "6644f1498b8d247c5004fe691a9815ff0efc74af243f249f295a5e9f3202b483",
    "sourcePath": "python/interpret-core/interpret/glassbox/_ebm/_ebm.py",
}
PARAMETERS = {"interactions": 0, "outer_bags": 1, "inner_bags": 0,
              "max_bins": 64, "max_rounds": 256, "learning_rate": 0.04,
              "early_stopping_rounds": 0, "validation_size": 0,
              "random_state": 42, "n_jobs": 1}


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"),
                                     ensure_ascii=False, allow_nan=False).encode()).hexdigest()


def finite(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def stamp(x):
    return type(x) is int and 0 < x < 8000000000000000


def hash_ok(x, n=64):
    return isinstance(x, str) and len(x) == n and all(c in "0123456789abcdef" for c in x)


def capabilities():
    import interpret
    import numpy
    import pandas
    import sklearn
    from interpret.glassbox import ExplainableBoostingRegressor
    if interpret.__version__ != UPSTREAM["version"]:
        raise ValueError("reviewed interpret-core version differs from exact 0.7.8 pin")
    return {"protocol": VERSION, "upstream": UPSTREAM,
            "versions": {"interpret": interpret.__version__, "numpy": numpy.__version__,
                         "pandas": pandas.__version__, "sklearn": sklearn.__version__},
            "parameters": PARAMETERS, "researchOnly": True, "canTrade": False,
            "canNotify": False, "autoPromotion": False, "independentEffectVerified": False}


def validate(data):
    if not isinstance(data, dict) or set(data) != {
            "mode", "asOf", "sourceSha", "featureNames", "rows", "plan"}:
        raise ValueError("expected exact challenger fields")
    if data["mode"] not in ("method-check", "independent-challenge"):
        raise ValueError("unknown challenger mode")
    names, rows, plan = data["featureNames"], data["rows"], data["plan"]
    if (not stamp(data["asOf"]) or not hash_ok(data["sourceSha"], 40) or
            not isinstance(names, list) or not 1 <= len(names) <= 24 or
            len(set(names)) != len(names) or
            any(not isinstance(x, str) or not x or len(x) > 80 for x in names) or
            not isinstance(rows, list) or not 80 <= len(rows) <= 4000):
        raise ValueError("bounded rows, unique features, time and exact source SHA required")
    required = {"trialId", "registeredAt", "trainEnd", "validationStart", "validationEnd",
                "testStart", "testEnd", "maxTrials", "minimumImprovementPct", "datasetFingerprint"}
    if not isinstance(plan, dict) or set(plan) != required:
        raise ValueError("frozen train-validation-independent-test plan required")
    if (not isinstance(plan["trialId"], str) or not plan["trialId"] or
            not all(stamp(plan[x]) for x in ("registeredAt", "trainEnd", "validationStart",
                                           "validationEnd", "testStart", "testEnd")) or
            not plan["trainEnd"] < plan["validationStart"] <= plan["validationEnd"] < plan["testStart"] < plan["testEnd"] <= data["asOf"] or
            type(plan["maxTrials"]) is not int or plan["maxTrials"] != 1 or
            not finite(plan["minimumImprovementPct"]) or not 0 <= plan["minimumImprovementPct"] <= 50 or
            not hash_ok(plan["datasetFingerprint"]) or plan["datasetFingerprint"] != digest(rows)):
        raise ValueError("frozen split, single-trial budget or dataset fingerprint invalid")
    if data["mode"] == "independent-challenge" and not plan["validationEnd"] < plan["registeredAt"] < plan["testStart"]:
        raise ValueError("independent result requires registration before test observations")
    ids, by_phase = set(), {"training": [], "validation": [], "test": []}
    for row in rows:
        if not isinstance(row, dict) or set(row) != {
                "id", "symbol", "signalAt", "featuresKnownAt", "labelMatureAt",
                "x", "y", "evidenceHash", "sampleSet"}:
            raise ValueError("sample contract invalid")
        if (not isinstance(row["id"], str) or not row["id"] or row["id"] in ids or
                not isinstance(row["symbol"], str) or len(row["symbol"]) != 6 or not all(c in "0123456789" for c in row["symbol"]) or
                not hash_ok(row["evidenceHash"]) or
                not all(stamp(row[x]) for x in ("signalAt", "featuresKnownAt", "labelMatureAt")) or
                not row["featuresKnownAt"] <= row["signalAt"] < row["labelMatureAt"] <= data["asOf"] or
                not isinstance(row["x"], list) or len(row["x"]) != len(names) or
                not all(finite(x) for x in row["x"]) or not finite(row["y"]) or
                row["sampleSet"] not in ("observed-research", "synthetic-method-check")):
            raise ValueError("duplicate, unavailable, malformed or non-finite sample")
        if data["mode"] == "independent-challenge" and row["sampleSet"] != "observed-research":
            raise ValueError("synthetic method checks are not independent market results")
        ids.add(row["id"])
        t = row["signalAt"]
        if t <= plan["trainEnd"]:
            if row["labelMatureAt"] >= plan["validationStart"]:
                raise ValueError("training label overlaps validation")
            phase = "training"
        elif plan["validationStart"] <= t <= plan["validationEnd"]:
            if row["labelMatureAt"] >= plan["testStart"]:
                raise ValueError("validation label overlaps independent test")
            phase = "validation"
        elif plan["testStart"] <= t <= plan["testEnd"]:
            phase = "test"
        else:
            raise ValueError("unregistered gap sample")
        by_phase[phase].append(row)
    for phase, minimum, days in (("training", 40, 20), ("validation", 20, 10), ("test", 20, 10)):
        if len(by_phase[phase]) < minimum or len({x["signalAt"] // 86400000 for x in by_phase[phase]}) < days:
            raise ValueError("insufficient rows or distinct signal days: " + phase)
    return by_phase


def fit(data):
    groups = validate(data)
    info = capabilities()
    from interpret.glassbox import ExplainableBoostingRegressor
    import numpy as np
    # Fixed, trusted repository path. It is not selected by imported JSON.
    original_path = pathlib.Path(__file__).resolve().parents[2] / "tools" / "fit-market-models.py"
    implementation = {"runnerSha256": hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),
                      "originalBaselineSha256": hashlib.sha256(original_path.read_bytes()).hexdigest(),
                      "sourceShaStatus": "caller-declared; exact runtime files separately fingerprinted"}
    spec = importlib.util.spec_from_file_location("fayo_original_fixed_baselines", original_path)
    original = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(original)
    train, validation, test = (groups[k] for k in ("training", "validation", "test"))
    predict_rows = validation + test
    x = [r["x"] for r in train]
    y = [r["y"] for r in train]
    predict_x = [r["x"] for r in predict_rows]
    started = time.monotonic()
    baseline = original.fit({"x": x, "y": y, "test": predict_x})
    baseline_seconds = time.monotonic() - started
    started = time.monotonic()
    ebm = ExplainableBoostingRegressor(feature_names=data["featureNames"], **PARAMETERS)
    ebm.fit(x, y)
    prediction = ebm.predict(predict_x).tolist()
    ebm_seconds = time.monotonic() - started
    scores = {**baseline["scores"], "ebm": prediction}
    metrics = {}
    for phase, offset, subset in (("validation", 0, validation), ("test", len(validation), test)):
        target = np.asarray([r["y"] for r in subset], dtype=float)
        metrics[phase] = {}
        for name, values in scores.items():
            p = np.asarray(values[offset:offset+len(subset)], dtype=float)
            if len(p) != len(target) or not np.isfinite(p).all():
                raise ValueError("invalid prediction vector")
            metrics[phase][name] = {"mse": float(np.mean((p-target)**2)),
                                    "mae": float(np.mean(np.abs(p-target)))}
    baseline_name = min(baseline["scores"], key=lambda n: metrics["validation"][n]["mse"])
    baseline_mse = metrics["test"][baseline_name]["mse"]
    improvement = (100 * (1 - metrics["test"]["ebm"]["mse"] / baseline_mse)
                   if baseline_mse > 0 else None)
    # Final-test values never choose the model, hyperparameters or baseline.
    return {**info, "status": "offline-method-check" if data["mode"] == "method-check" else "unverified-independent-research",
            "sampleSet": "synthetic-method-check" if any(r["sampleSet"] == "synthetic-method-check" for r in data["rows"]) else "observed-research",
            "sourceSha": data["sourceSha"], "inputFingerprint": digest(data),
            "implementation": implementation,
            "planFingerprint": digest(data["plan"]), "datasetFingerprint": digest(data["rows"]),
            "observations": {k: len(v) for k, v in groups.items()},
            "baselineSelectedOnValidation": baseline_name, "metrics": metrics,
            "heldoutMseImprovementPct": improvement,
            "elapsedSeconds": {"originalBaselines": baseline_seconds, "ebm": ebm_seconds},
            "globalTerms": [{"name": n, "importance": float(v)} for n, v in
                            zip(ebm.term_names_, ebm.term_importances())],
            "units": "squared-return-fraction / absolute-return-fraction",
            "attempts": [{"trialId": data["plan"]["trialId"], "attemptId": digest(data), "status": "completed"}],
            "trainingEligible": False, "promotionApproved": False,
            "limitations": ["Synthetic method checks do not certify A-share out-of-sample value.",
                            "Point-in-time source authorization and pre-test journal receipt require separate review.",
                            "Prediction error is not net executable portfolio return."]}


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["--capabilities"]:
            result = capabilities()
        elif sys.argv[1:]:
            raise ValueError("only --capabilities or bounded stdin JSON is supported")
        else:
            raw = sys.stdin.buffer.read(4 * 1024 * 1024 + 1)
            if len(raw) > 4 * 1024 * 1024:
                raise ValueError("model JSON exceeds 4MiB")
            result = fit(json.loads(raw))
        json.dump(result, sys.stdout, allow_nan=False, ensure_ascii=False)
    except (ValueError, RuntimeError, ImportError, OSError, TypeError, OverflowError) as error:
        json.dump({"protocol": VERSION, "status": "not-evaluated", "reason": str(error),
                   "canTrade": False, "canNotify": False, "autoPromotion": False}, sys.stdout, allow_nan=False)
        sys.exit(1)

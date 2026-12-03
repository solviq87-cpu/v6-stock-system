"""Isolated mathematical/transport checks, never evidence of A-share alpha."""
import copy
import importlib.util
import pathlib
import unittest

P = pathlib.Path(__file__).resolve().parents[1] / "src" / "core" / "research-stage4-crossasset-ebm.py"
spec = importlib.util.spec_from_file_location("stage4_ebm", P)
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def fixture():
    start = 1767628800000
    day = 86400000
    rows = []
    for i in range(40):
        for stock in range(2):
            value = ((i * 7 + stock * 11) % 31) / 31
            rows.append({"id": f"method-{i}-{stock}", "symbol": f"{600000+stock:06d}",
                         "signalAt": start+i*day, "featuresKnownAt": start+i*day,
                         "labelMatureAt": start+i*day+3600000,
                         "x": [value, (i % 5)/5], "y": .02*value*value-.005,
                         "evidenceHash": R.digest([i, stock]),
                         "sampleSet": "synthetic-method-check"})
    return {"mode": "method-check", "asOf": start+41*day,
            "sourceSha": "a"*40, "featureNames": ["trend", "liquidity"], "rows": rows,
            "plan": {"trialId": "bounded-method-check-1", "registeredAt": start-1,
                     "trainEnd": start+19*day, "validationStart": start+20*day,
                     "validationEnd": start+29*day, "testStart": start+30*day,
                     "testEnd": start+40*day, "maxTrials": 1,
                     "minimumImprovementPct": 0, "datasetFingerprint": R.digest(rows)}}


def refreshed(data):
    data["plan"]["datasetFingerprint"] = R.digest(data["rows"])
    return data


class Contract(unittest.TestCase):
    def test_chronological_partitions_and_distinct_days(self):
        x = R.validate(fixture())
        self.assertEqual({k: len(v) for k, v in x.items()}, {"training": 40, "validation": 20, "test": 20})

    def test_training_mature_label_crossing_next_period_is_rejected(self):
        d = fixture()
        d["rows"][0]["labelMatureAt"] = d["plan"]["validationStart"]
        with self.assertRaisesRegex(ValueError, "overlaps validation"):
            R.validate(refreshed(d))

    def test_future_feature_null_duplicate_and_hash_mutation_fail(self):
        for defect in ("future", "null", "duplicate", "fingerprint", "unicode-symbol"):
            with self.subTest(defect=defect):
                d = fixture()
                if defect == "future":
                    d["rows"][0]["featuresKnownAt"] += 1
                elif defect == "null":
                    d["rows"][0]["x"][0] = None
                elif defect == "duplicate":
                    d["rows"][1]["id"] = d["rows"][0]["id"]
                elif defect == "unicode-symbol":
                    d["rows"][0]["symbol"] = "６０００００"
                else:
                    d["rows"][0]["y"] += .01
                if defect != "fingerprint":
                    refreshed(d)
                with self.assertRaises(ValueError):
                    R.validate(d)

    def test_synthetic_and_late_registration_never_independent(self):
        d = fixture()
        d["mode"] = "independent-challenge"
        d["plan"]["registeredAt"] = d["plan"]["testStart"]-1
        with self.assertRaisesRegex(ValueError, "synthetic"):
            R.validate(d)
        for row in d["rows"]:
            row["sampleSet"] = "observed-research"
        refreshed(d)
        d["plan"]["registeredAt"] = d["plan"]["testStart"]
        with self.assertRaisesRegex(ValueError, "before test"):
            R.validate(d)

    def test_no_unbounded_trials_or_dimension_expansion(self):
        d = fixture()
        d["plan"]["maxTrials"] = 2
        with self.assertRaises(ValueError):
            R.validate(d)
        d = fixture()
        d["featureNames"] = ["trend"] * 25
        with self.assertRaises(ValueError):
            R.validate(d)

    @unittest.skipUnless(importlib.util.find_spec("interpret"), "reviewed dev-only EBM dependency unavailable")
    def test_real_ebm_and_original_fixed_baselines_run_without_test_training(self):
        d = fixture()
        r = R.fit(d)
        self.assertEqual(r["status"], "offline-method-check")
        self.assertEqual(set(r["metrics"]["test"]), {"ebm", "ridge", "extraTrees", "histBoost"})
        self.assertFalse(r["independentEffectVerified"])
        self.assertFalse(r["promotionApproved"])
        self.assertEqual(r["sampleSet"], "synthetic-method-check")
        self.assertEqual(r["implementation"]["runnerSha256"], R.hashlib.sha256(P.read_bytes()).hexdigest())
        # Alter only the sealed final targets: model/prediction training and
        # validation-based baseline selection must remain exactly unchanged.
        changed = copy.deepcopy(d)
        for row in changed["rows"][60:]:
            row["y"] += .1
        q = R.fit(refreshed(changed))
        self.assertEqual(r["metrics"]["validation"], q["metrics"]["validation"])
        self.assertEqual(r["globalTerms"], q["globalTerms"])
        self.assertEqual(r["baselineSelectedOnValidation"], q["baselineSelectedOnValidation"])
        self.assertNotEqual(r["metrics"]["test"], q["metrics"]["test"])


if __name__ == "__main__":
    unittest.main()

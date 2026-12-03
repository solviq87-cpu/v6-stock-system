"""Optional reference check. Read the frozen JSON output of ad-archive.cjs."""
from pathlib import Path
import json
import sys
import arch
import numpy as np
import statsmodels
from arch.unitroot import VarianceRatio
from statsmodels.stats.diagnostic import acorr_ljungbox

root = Path(__file__).resolve().parents[3]
output = Path(sys.argv[1])
study = json.loads((output / "AD-archive.json").read_text())
archive = json.loads((root / study["inputFile"]).read_text())
prices = np.array([row["close"] for row in archive["stocks"][0]["bars"]])
log_prices = np.log(prices)
result = study["original"]
q = acorr_ljungbox(np.diff(log_prices), lags=[row["lag"] for row in result["serial"]])
error_q = max(abs(q.lb_stat.iloc[i] - row["ljungBoxQ"]) for i, row in enumerate(result["serial"]))
ratios = [
    VarianceRatio(log_prices, lags=row["q"], trend="c", debiased=True,
                  overlap=True, robust=True).vr for row in result["varianceRatios"]
]
error_vr = max(abs(a - b["ratio"]) for a, b in zip(ratios, result["varianceRatios"]))
assert max(error_q, error_vr) < 1e-10
(output / "AD-reference.json").write_text(json.dumps({
    "numpy": np.__version__, "statsmodels": statsmodels.__version__, "arch": arch.__version__,
    "archiveSha256": study["inputSha256"], "sessions": len(prices),
    "ljungBoxQ": list(q.lb_stat), "maxQAbsoluteError": error_q,
    "overlappingVarianceRatios": ratios, "maxRatioAbsoluteError": error_vr,
    "weightsChanged": False, "causalGainMeasured": False
}, indent=2) + "\n")

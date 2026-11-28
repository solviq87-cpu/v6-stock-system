# Engine provenance

These pure modules are copied without edits from the user's repository
`solviq87-cpu/v6-stock-system`, code included in merged commit
`e3be4ceff9ff90408a0a1ebf4ebfb8b4baf19e31` (PR #1).

They retain OHLCV validation, historical feature definitions, optional screening
conditions and the existing research pattern library. The browser wrapper adds
input limits, evidence grouping and factor diagnostics; it does not grant trade
permissions or copy account state. This directory contains no credentials.

`historical-session.js` reuses the existing board-limit/opening execution
checks from the same repository for the standalone strategy simulator.


## G01/G02 contract synchronization (2026-11-28)

- `feed-quality.js` is an exact mirror of `V6_BO/src/strategy/feed-quality.js`, source blob `4bae33953cafc02575ddd34275af8cee3f3026bc`; its two indicator/validation dependencies retain their matching backend blobs.
- `historical-universe.js` mirrors the pure validation and observation prefix of `V6_BO/src/core/historical-universe.js` from the F integration candidate `14ec08aa50d31660b0f4f46c29a95cc11ac1bc6f`, source blob `3232f55ac998c8a680809a5fead9a882585dd7dd`. It intentionally exports only the two existing browser methods. Full security-master/settlement/fee coverage certification remains the separate backend import/backtest gate.
- `V6_BO/tests/browser-contract-parity.test.js` enforces the two projections and exercises their actual boundary behavior. Static bundled assets are built through the original Web build workflow; do not treat a source mirror as proof that an existing checked-in or published bundle has been regenerated.

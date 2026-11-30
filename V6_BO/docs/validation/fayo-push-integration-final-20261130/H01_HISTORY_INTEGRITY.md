# H01 integrated .3 reservation history integrity

Fixed parent 270918693ee01bcc3dde9572addf623d0fcd98ee; .3 is still an unmerged integration candidate. No catalog JSON, 157 rule objects, old .2 fixtures, old receipt, sender, ledger format or workflows changed.

The original .3 continuation checked only occupied statuses. An isolated full evaluator using the real rule modules plus a synthetic successful trusted verifier admitted four invalid projections: a contradictory same-version rejected row, a different or missing event lifecycle phase, and an accountless event paired with another account's occupied row. This is a rule-boundary defect, not evidence of an actual production bypass. The real production verifier remains mandatory and independent.

Require exactly one complete same-version history row in the relevant scope, exact nullable account identity, and exact event phase before calling the continuation verifier. Existing occupied/accepted/unknown/revocation and newer-version behavior stays unchanged. Legitimate queued and sending projections continue only through the trusted verifier.

Before/after isolated compatibility checks: 7/11 vs 11/11 (four new negative cases corrected). These checks executed the exact business modules in V8 with a Node builtin compatibility implementation, not native Node. New original-engine native tests in tests/push-rules-reservation-history-integrity.test.js; their new exact-commit CI remains pending.

The original .3 catalog fingerprint e0074607c5cdd5a0a0284d6754559d17749eb00be1ca4b5b1610f64b52e91c14 is retained in Git at the parent and in the new evidence/manifest history. The active .3 candidate fingerprint becomes c65e696f3a0036148e2c1704c32eb202a47ad0fb85459b6f382efe7b0e337e76; source files are not silently labeled as the prior fingerprint. The .2 preservation archive remains unchanged. No historical native test receipt is transferred to these new bytes. Production evidence/TTL approval, gateway acceptance and device receipt remain separate prerequisites.

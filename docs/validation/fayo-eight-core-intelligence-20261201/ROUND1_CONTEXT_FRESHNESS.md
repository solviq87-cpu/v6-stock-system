# Eight core intelligence — batch 1, original context freshness

Base: 110c609ee6c7a0854f7fbb51bb3f27bf52b6d074. Isolated research-only change, no production deployment, external notification, order, or formal strategy weight change.

Original behavior: fresh observedAt could mask old explicitly declared sourceTimestamp for market, sector and index evidence. Direct candidate explanation also accepted such positive context. Extreme numeric clock could throw in resilience evaluator.

Fix: share original-clock same-China-date and maximum-age check across the existing research consumers. Keep original 20-minute research window and legacy omitted/null sourceTimestamp compatibility (still unverified); never relax 15-second execution gate. Preserve raw clock evidence. No new data source, process, UI or storage.

Evidence: isolated JS before/after probe using repository source, with an unused calendar import stub, 14/22 before, 22/22 after. This is not Node full regression or live data validation. Added 22 Node test cases; exact commit CI and complete regression pending. No claim of improved investment return.

Scope: four existing strategy files, one regression file, this record and deployment/handoff notes. Original six workstreams retained. Rollback: revert this isolated change; no persisted schema change. Keep all original histories and private data. Remaining eight-core tasks not certified.

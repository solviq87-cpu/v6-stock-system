# Original research layers and counter-evidence continuation

Baseline: `b78af47d432ee90b1b42f4a373d4ca5b86f737d2`. The existing QA snapshot remains intact; work is isolated on `work/fayo-stage4-research-layers-20261203`.

`S4-I05-001` is a P3 offline-candidate correctness defect, owned once by the stage-four research line. The independent audit should reference this ID rather than duplicate its fix count. `checkReverseEvidence` accepted four `not-available` directions with an empty manually supplied unknown list as `consistent` at high confidence. The original pure counterexample failed before the change. Unavailable directions now enter the returned unknown list and require confidence downgrade, without changing supplied inputs. This atom is still not a runtime source verifier and is not newly connected to production.

Minimum Node 22.6 directed checks: 3 passed / 0 failed / 0 skipped (the new counterexample and original I03/I05 tests). Before log: `next/layers/offline-candidate-before.log`; after log: `next/layers/offline-candidate-after.log` in the private external evidence directory. No service/model/message/account/production change. Rollback this exact targeted commit; preserve later legitimate archives, settings and permissions.

I01/I05 runtime projections and native details are the next separately saved batch. This checkpoint does not sign off those requirements or substitute for final same-source full/browser acceptance.

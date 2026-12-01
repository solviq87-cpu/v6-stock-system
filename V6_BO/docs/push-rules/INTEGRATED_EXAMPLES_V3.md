# Integrated .3 historical acceptance example replay

Parent: b0084dfed81efc737669074e17714243eb2215f1. The original .2 fixture and runner (Git blobs aab4c8402a0dd50eff303f44e23452e24b038c93, f65e5f0a28d42bdd61ec5aeb7f07835a81e49343) are preserved exactly. Executing the original runner against .3 stops at its version assertion: Error: "2026-11-30.2" != "2026-11-30.3". Do not edit the historical output or mark its old receipt as a new run.

Add a distinct native test, tests/push-rules-integrated-examples.test.js, checking exact historical fixture SHA-256, schema, 24 unique cases, strict .3 version, and every complete expected result after changing only the ruleSetVersion. No verifier is supplied to historical fixtures, so old dedup rejection remains required. All D10/D11 actions still pending; no execution or delivery authorization. Native reproduction: cd V6_BO && node --test tests/push-rules-integrated-examples.test.js.

Isolated V8 execution using exact repository business modules and Node builtin compatibility shims: 25/25 (1 historical identity check, 24 complete examples); 0 failures. This is not a native Node or full-repository run. Final native CI must run the new exact commit. No code, rule catalog, old fixture/runner, workflow, sender, credentials or production configuration modified.

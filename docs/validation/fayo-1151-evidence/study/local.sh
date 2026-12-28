set -eu
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-concurrency=2 tests/{fayo-study-window-inputs,taskbook-read-isolation}.test.js tests/{wb127-total-taskbook-closure,wb128-real-verification}.test.mjs'

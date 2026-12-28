set -eu
cd V6_BO
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-concurrency=2 tests/{windows-update-resources,windows-host-safe-update,windows-host-update-watcher,windows-host-process-inspection,windows-host-stop,fayo-upgrade-entry,windows-reinstall,windows-native-installer}.test.js'

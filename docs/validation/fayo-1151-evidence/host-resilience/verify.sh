#!/usr/bin/env bash
set -eu
cd V6_BO
unshare -rn bash -ec 'ip link set lo up;exec node --test --test-concurrency=2 tests/{access-settings-authority,owner-only-access-http,user-access-settings-http,owner-recovery,windows-owner-recovery,request-security,access-first-publish-recovery}.test.js'

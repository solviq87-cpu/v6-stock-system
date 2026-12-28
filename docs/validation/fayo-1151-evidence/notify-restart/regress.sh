#!/usr/bin/env bash
set -euo pipefail
umask 077
out="$(realpath "$1")"
unshare -Urn node --test --test-concurrency=3 tests/{risk-workbench-runtime-notifications,fayo-f493-risk-notice-authority,fayo-r-holding-news-relevance,risk-workbench-account-safety-integration,decision-evidence-server-contract,assistant-catalog-rule-adapter,assistant-delivery-identity,feishu-principal-binding,feishu-archive-admission,feishu-unknown-no-retry}.test.js >"$out" 2>&1
tail -n9 "$out"

set -e
ip link set lo up
node --test --test-concurrency=2 tests/{fayo-holding-news-version,fayo-evidence-continuation-authority,phase4-holdings-add-risk,investment-assistant-news-recheck,news-current-projection,news-evidence-journal,news-producer-dispatch-recheck,fayo-r-holding-news-relevance,fayo-news-action-boundary,fayo-a-news-integrity,fayo-f493-private-news-context,fayo-f493-risk-notice-authority}.test.js tests/c19-{declared,stock}-news.test.mjs

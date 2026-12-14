// Only the public application shell is available offline. Private responses and
// market prices must always come from the server, including after revocation.
const APP_VER = '20261212am';
const CACHE_PREFIX = 'quant-dashboard-m-';
const CACHE_NAME = CACHE_PREFIX + APP_VER + '-integration-audit-2-task5-offline-1-ui-home-candidate1-product2-participation1-unified-ui2-cards1-review1-archive1-dual-ui-remediation9-ux-depth8-combined1-history-scope1-unified-acceptance1-product-closure-radar-readout14-141-knowledge2-original41-closeout4-141-linkage1-141-repair1-stock-facts1-card-system1-research-terminal1-producer-evidence1-research-publications1-inventory-closeout2-cockpit-centers1-research-status1-strategy-scope1';
const PRECACHE = ["/","/m","/manifest.json","/nova/mark.svg","/nova/product-shell.css","/nova/decision-brief.css","/nova/product-workspaces.mjs","/nova/decision-brief.mjs","/nova/daily-pick-review.mjs","/nova/capital-policy-workspaces.mjs","/nova/fayo.css?v=20261212am-unified-acceptance1","/nova/app.js?v=20261212am-unified-acceptance1","/nova/client.js","/nova/ui.js","/nova/push-log-readout.mjs","/nova/mobile-viewport.mjs","/nova/account-readout.mjs","/nova/opportunity-radar.js","/nova/radar-receipt-view.mjs","/nova/radar-cohort-view.mjs","/nova/discovery-map.mjs","/nova/treemap-binary.mjs","/nova/relative-charts.mjs","/nova/market.js","/nova/stock-daily-facts.mjs","/nova/market-evidence.js","/nova/review-pool.js","/nova/terminal-workbench.js","/nova/cockpit-centers.mjs","/nova/home-layout.js","/nova/home-session.mjs","/nova/home-pick-readout.mjs","/nova/system-picks.mjs","/nova/stock-timeline.js","/nova/close-review.js","/nova/tactics-view.js","/nova/tactics.js","/nova/evolution-view.js","/nova/research-status-card.mjs","/nova/deep-research.js","/nova/automatic-research.js","/nova/native-pattern-readout.mjs","/nova/research-card-archive.mjs","/nova/stock-roles.js","/nova/dabanke-view.js","/nova/shortline/context.mjs","/nova/decision-view.mjs","/nova/card-system.mjs","/nova/station-cards.mjs","/nova/published-research-contract.mjs","/nova/published-research-data.mjs","/nova/published-research-view.mjs","/nova/sealed-research-data.mjs","/nova/dividend-evidence-view.mjs","/nova/sealed-research-catalogue.mjs","/nova/similar-case-readout.mjs","/nova/mainline-readout.mjs","/nova/shortline-theme.css","/nova/review-day-series.mjs","/nova/frozen-opportunities.mjs","/nova/producer-review-readout.mjs","/nova/producer-review-contract.mjs","/nova/producer-strategy-evaluation.mjs","/nova/linked-stock-chart.mjs","/nova/historical-candle-chart.mjs","/nova/research-workbench.mjs","/nova/workbench-sync.mjs","/nova/workbench-editor.mjs","/nova/workbench-layout.mjs","/nova/daily-candle-chart.mjs","/nova/decision-sector-context.mjs","/nova/execution-evidence.mjs","/nova/shortline/sample-quality.js","/nova/shortline/sample-quality.mjs","/nova/shortline/pressure.js","/nova/shortline/pressure.mjs","/nova/shortline/numeric-factors.js","/nova/shortline/numeric-factors.mjs","/nova/decision-mini-kline.mjs","/nova/decision-model.mjs","/nova/command-selection.mjs","/nova/intelligence-view.mjs","/nova/evidence-workbench.mjs","/nova/forecast-horizon-view.mjs","/nova/event-research.mjs","/nova/research-review.mjs","/nova/risk-workbench-view.mjs","/nova/risk-workbench-read-scope.mjs","/nova/index-continuity-view.mjs","/nova/market-expansion-view.mjs","/nova/turnover-crowding-view.mjs","/nova/participation-lifecycle.js","/nova/opportunity-map.mjs","/nova/opportunity-watch.mjs"];

self.addEventListener('install', event => {
  // A fresh cache name alone cannot invalidate the browser HTTP cache. Re-fetch
  // every public shell asset at install so an unchanged URL cannot seed the
  // new generation with pre-upgrade JavaScript or CSS.
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE.map(url => new Request(new URL(url, self.location.origin), {cache:'reload',credentials:'omit',redirect:'error'}))))
    .then(() => self.skipWaiting()));
});

function purgeLegacyCaches() {
  return caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
    .map(key => caches.delete(key))));
}

self.addEventListener('activate', event => {
  event.waitUntil(purgeLegacyCaches().then(() => self.clients.claim()));
});

function unavailable() {
  return new Response(JSON.stringify({ok:false, offline:true, error:'offline',
    message:'连接已断开，行情和账户状态不可用，请联网后重新验证身份。'}), {
    status:503, statusText:'Offline',
    headers:{'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store'}
  });
}

async function networkOnly(request) {
  try { return await fetch(request, {cache:'no-store'}); }
  catch (_) { return unavailable(); }
  finally {
    // An old worker's in-flight cache.put can complete after activation. Remove
    // that recreated cache after current requests as well; never read it.
    try { await purgeLegacyCaches(); } catch (_) { /* network-only remains enforced */ }
  }
}

async function publicShell(request) {
  try {
    // Revalidate even unchanged resource URLs. A cache-first worker previously
    // kept old CSS/JS alive after a successful server deployment.
    const response = await fetch(request, {cache:'no-store'});
    // A gateway redirect or a private representation of a public URL must
    // not seed offline storage. Discard an earlier copy after revocation.
    if (response.redirected || /(?:^|,)\s*private\b/i.test(response.headers.get('Cache-Control') || '') ||
        response.status === 401 || response.status === 403) {
      const cache = await caches.open(CACHE_NAME).catch(() => null);
      if (cache) await cache.delete(request).catch(() => {});
      return response;
    }
    if (response.status === 200 && response.type !== 'opaque') {
      try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      } catch (_) { /* Storage quota must not replace a fresh response with stale UI. */ }
    }
    return response;
  } catch (_) {
    try {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(request)) || unavailable();
    } catch (_) { return unavailable(); }
  } finally {
    try { await purgeLegacyCaches(); } catch (_) { /* only this version is read */ }
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;
  // Credentials and source downloads are never offline resources, even when
  // the filename appears static.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/srcpkg/') || request.headers.has('Authorization') || request.headers.has('X-QD-Token') ||
      [...url.searchParams.keys()].some(key => /token|auth|password|sharecode|secret|credential/i.test(key))) {
    event.respondWith(networkOnly(request));
    return;
  }
  const entry = ['/', '/index.html', '/m', '/mobile.html'].includes(url.pathname);
  const asset = /\.(?:html|mjs|js|css|png|jpg|jpeg|gif|svg|woff2?|ico)$/.test(url.pathname) ||
    url.pathname === '/manifest.json';
  if (entry || asset) {
    const shellPath = entry || url.pathname === '/manifest.json' ||
      url.pathname.startsWith('/nova/') || url.pathname.startsWith('/assets/');
    const versionOnly = [...url.searchParams.keys()].every(key => key === 'v');
    event.respondWith(shellPath && versionOnly ? publicShell(request) : networkOnly(request));
  }
});

// Push requests have empty bodies. Device banners never include private market
// or research details; the application retrieves these after editor login.
self.addEventListener('push',event=>{
  event.waitUntil(self.registration.showNotification('绯曜研究提醒',{
    body:'登录研究台查看最新复盘与提醒。',tag:'fayo-shortline-research',data:{researchNotice:true}
  }));
});
self.addEventListener('notificationclick',event=>{
  if(event.notification?.data?.researchNotice!==true)return;
  event.notification.close();
  const target=new URL('/#/lab/shortline-settings',self.location.origin).href;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const tab=windows.find(w=>new URL(w.url).origin===self.location.origin&&['/','/m','/index.html','/mobile.html'].includes(new URL(w.url).pathname));
    if(tab){
      const entry=new URL(tab.url);
      const mobile=entry.pathname==='/m'||entry.pathname==='/mobile.html';
      const next=await tab.navigate(mobile?new URL('/m#/lab/shortline-settings',self.location.origin).href:target);
      return (next||tab).focus();
    }
    return self.clients.openWindow(target);
  })());
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const scanner=path.resolve(__dirname,'../../scripts/audit-no-openai-runtime.py');
function inspect(t,files){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-telemetry-review-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 function put(rel,body){const dest=path.join(root,rel);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,body);}
 put('scripts/audit-no-openai-runtime.py',fs.readFileSync(scanner));for(const [rel,body] of Object.entries(files))put(rel,body);
 for(const args of [['init','-q'],['add','.']]){const r=spawnSync('git',args,{cwd:root,encoding:'utf8'});assert.equal(r.status,0,r.stderr);}
 const r=spawnSync(process.env.V6_NATIVE_PYTHON||'python3',['scripts/audit-no-openai-runtime.py'],{cwd:root,encoding:'utf8',timeout:15000});assert.ifError(r.error);return r;
}
test('explicit third-party telemetry hosts, SDKs, dependencies and browser beacons block without exposing payloads',t=>{
 const r=inspect(t,{'V6_BO/src/tracker.js':'const x=fetch("https://PRIVATE_FIXTURE_TOKEN@o123.ingest.us.sentry.io/api/"); import "posthog-js";',
  'V6_WEB/package-lock.json':'{"packages":{"node_modules/a/node_modules/@amplitude/analytics-browser":{"version":"1.0"}}}',
  'V6_WEB/src/client.js':'navigator.sendBeacon("https://example.invalid/collect", "PRIVATE_FIXTURE_TOKEN");',
  'streamlit_readonly/requirements.txt':'sentry-sdk==1.0\n','streamlit_readonly/uv.lock':'[[package]]\nname = "posthog"\n',
  'V6_BO/src/trace.py':'import json, sentry_sdk as tracker\nfrom posthog import Posthog\n'});
 assert.equal(r.status,1,r.stdout+r.stderr);
 for(const label of ['third-party telemetry host','third-party telemetry SDK/module import','third-party telemetry package dependency','unreviewed absolute browser beacon','third-party telemetry Python requirement','third-party telemetry Python manifest dependency','third-party telemetry Python SDK import'])assert.ok(r.stderr.includes(label),label);
 assert.doesNotMatch(r.stderr,/PRIVATE_FIXTURE_TOKEN|o123\.ingest|example\.invalid/);
});
test('local diagnostics, documented local tracing and authorized market and backup interfaces remain allowed',t=>{
 const r=inspect(t,{'V6_BO/src/local.js':'navigator.sendBeacon("/api/client-error", body); fetch("https://qt.gtimg.cn/q=sh600000"); const telemetry={count:1};',
  'V6_BO/cloud.js':'const sdk=require("@tencent-ai/workbuddy-cloud-sdk");',
  'V6_BO/config/research.json':'{"reference":"https://opentelemetry.io/docs/"}',
  'streamlit_readonly/requirements.txt':'numpy==1.0\nopentelemetry-api==1.0\n',
  'V6_BO/src/local.py':'import json, math\nfrom . import sentry_sdk\n',
  'V6_BO/tests/example.js':'fetch("https://api.mixpanel.com/track");'});
 assert.equal(r.status,0,r.stderr);
});

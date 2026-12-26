'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const version=s=>{
 const m=s.match(/const APP_VER = '([0-9]{8}[a-z]{2})'/);
 assert.ok(m,'APP_VER declaration missing');
 return m[1];
};
test('official desktop and phone native entry, service and worker use a single release cache version',()=>{
 const server=version(read('server.js'));
 const sw=version(read('public/sw.js'));
 const native=read('public/nova/index.html').match(/<meta name="application-version" content="([0-9]{8}[a-z]{2})"/);
 assert.ok(native,'official native entry release metadata is required');
 assert.equal(server,native[1]);
 assert.equal(server,sw);
 assert.equal(server,'20261217ao');
 for(const resource of ['/nova/app.js','/nova/fayo.css']){
  assert.ok(read('public/nova/index.html').includes(resource+'?v='+server),'native '+resource+' cache query matches this release');
  assert.ok(read('public/sw.js').includes(resource+'?v='+server),'worker precaches this release of '+resource);
 }
});
test('legacy recovery desktop and phone retain their historical version and exact approved bytes',()=>{
 const legacyVersion='20261115dc';
 assert.equal(version(read('public/mobile.html')),legacyVersion);
 assert.equal(version(read('public/assets/app.js')),legacyVersion);
 assert.ok(read('public/index.html').includes('/assets/app.js?v='+legacyVersion));
 assert.ok(read('public/index.html').includes('/assets/stock-provider-links.js?v='+legacyVersion));
 const approved=require('./fixtures/ui-homepage-approved-baseline-20261115.json');
 for(const name of ['index.html','mobile.html']){
  const bytes=fs.readFileSync(path.join(root,'public',name));
  const blob=crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes])).digest('hex');
  assert.equal(blob,approved.homepages[name],name+' recovery evidence bytes remain frozen');
 }
 // 86f308f5 corrected only the legacy auction denominator and its disclosure.
 // Pin both exact inputs and prove their protected outputs differ only there.
 // Invert only the reviewed renderPaper lines and verify each of the
 // three input/output pairs, even when running without Git metadata.
 const paper=read('public/assets/app.js');
 const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
 assert.equal(digest(paper),'39300eaa677052a8de97fd95ca94ef05b873b01fa56a32a1f5542af72c17d92a');
 const render=require('../src/server/legacy-controller');
 const paperServed=render(Buffer.from(paper));
 assert.equal(digest(paperServed),'0fe7a20576b566282e3837f3a6114a48498b5d1036bd9be22cbb4b1f6b4ef5d5');
 assert.deepEqual(render(paperServed),paperServed);
 assert.throws(()=>render(Buffer.from(paper+'\n')),/Unknown/);
 const lines=paper.split(/(?<=\n)/);
 for(const [start,count,prior] of [...require('./helpers/legacy-paper-delta.json')].reverse()){
   assert.ok(start>=2915&&start+count<=2978);
   lines.splice(start,count,prior);
 }
 const controller=lines.join(''),correctedPrimary=`  const primary=(items||[]).filter(x=>x&&x.outcome&&x.tier!=='sub');
  const list=primary.filter(x=>x.reviewScope==='opening');
  const indicative=primary.filter(x=>x.reviewScope==='indicative').length;
`,frozenPrimary="  const list = (items || []).filter(x => x && x.outcome);\n",correctedDisclosure=`  if(primary.length>list.length)h+='<p>撮合前指示价 '+indicative+' 条，时点待核 '+(primary.length-indicative-list.length)+' 条，均不计入开盘样本。</p>';
`;
 assert.equal(crypto.createHash('sha256').update(controller).digest('hex'),
  'd2929d30e20e6ed7d9efa9a1efe435887135917daba0e219dd7a022bb22bee1d');
 const frozen=controller.replace(correctedPrimary,frozenPrimary).replace(correctedDisclosure,'');
 assert.equal(crypto.createHash('sha256').update(frozen).digest('hex'),'f7a0d9ce37b9c61200b540a1a1020278189039f22416aac04f42ab8d9d14afd1','legacy controller bytes remain frozen (UI14 recovery version isolation, previous controller 69b8d0490c5220652ecdca2f2a81205809b8bfb42f87db438faf2711f023f7a9)');
 const migrate=require('../src/server/legacy-controller'),correctedServed=migrate(Buffer.from(controller)),frozenServed=migrate(Buffer.from(frozen));
 assert.equal(crypto.createHash('sha256').update(correctedServed).digest('hex'),'2a08917a3facc0c6a61e50f9cad8cd560670aa63afab3ca611da66a28dc1b9f4');
 assert.equal(crypto.createHash('sha256').update(frozenServed).digest('hex'),'4fd5d0adc107f7a1da96489f6be3bf96cebebf10083c715e21dd2eb70285bc77');
 assert.deepEqual(Buffer.from(correctedServed.toString('utf8').replace(correctedPrimary,frozenPrimary).replace(correctedDisclosure,'')),frozenServed);
 for(const served of [correctedServed,frozenServed])assert.deepEqual(migrate(served),served);
 for(const source of [controller,frozen])assert.throws(()=>migrate(Buffer.from(source+'\n')),/Unknown legacy controller/);
});
test('research UI script URL is bumped after explanation and episode changes',()=>{
 const html=read('public/research.html');
 assert.ok(html.includes('/assets/complete-workbench.js?v=20261109yellowfour1'));
 assert.ok(!html.includes('complete-workbench.js?v=20261109daily1'));
 assert.ok(!html.includes('complete-workbench.js?v=20261109qualityaudit4'));
 const js=read('public/assets/complete-workbench.js');
 assert.ok(js.includes('temporalOverlapDiagnostics'));
 assert.ok(js.includes('sectorCohortRps'));
});

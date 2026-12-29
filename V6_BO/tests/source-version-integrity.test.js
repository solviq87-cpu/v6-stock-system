'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const versions=require('./versioned-source.cjs');
const audit=require('../src/core/wb129-architecture-audit.cjs');
const root=path.dirname(versions.current);
const ci=path.join(root,'docs/validation/fayo-1151-evidence/ci');
function reviewed(file,pin){
 const bytes=fs.readFileSync(path.join(ci,'dual-version',file));
 assert.equal(versions.sha(bytes),pin,file);
 return JSON.parse(bytes);
}
function index({diagnostic,signal}){
 const result=new Map();
 for(const f of [...diagnostic.files,...signal.files]){
  if(result.has(f.path))assert.equal(result.get(f.path),f.sha256,f.path);
  result.set(f.path,f.sha256);
 }
 return result;
}
test('each of the 41 failed source checks is traced to its original location and assertion',()=>{
 const rows=reviewed('failures.json','9414b24e10780e4b6b7cccd7cbab3422cb5936cb244f4f03f8a3b2155196296d');
 const before=JSON.parse(fs.readFileSync(path.join(ci,'bdb2037d','exact.json'))).failures;
 assert.equal(rows.length,41);
 assert.equal(new Set(rows.map(r=>r[0])).size,41);
 assert.equal(before.length,44);
 const expected={'诊断依赖数量':'456','诊断依赖摘要':audit.FROZEN.diagnosticFingerprint,
  '信号源摘要':audit.FROZEN.signalFingerprint,'服务文件摘要':versions.previousServer};
 const tally={};
 for(const [location,kind,old,actual] of rows){
  const f=before.find(f=>f.file===location);
  assert.equal(f.contract,kind);assert.equal(String(f.expected),old);
  assert.equal(old,expected[kind]);assert.notEqual(actual,old);
  tally[kind]=(tally[kind]||0)+1;
  const [file,line]=location.split(':');
  const original=versions.git(['show','0c4d18209584cd9d40b8a375fa8b36f080a88438:V6_BO/tests/'+file]).toString();
  assert.ok(original.split('\n')[Number(line)-1].includes(f.title),location);
  assert.ok(fs.readFileSync(path.join(__dirname,file),'utf8').includes(f.title),location);
 }
 assert.deepEqual(tally,{'诊断依赖数量':30,'诊断依赖摘要':3,'信号源摘要':5,'服务文件摘要':3});
});
test('the reviewed delta is exhaustive, including removed, added and overlapping files',()=>{
 const source=versions.historical(),candidate=versions.verifyCurrent();
 const old=index(source),live=index(candidate);
 const reviews=[reviewed('review.json','c06372f58b087852e83be68c7685c7dcb5049b7a9de92b24fb4bb515f7d73fa5'),
   reviewed('review-4da7d2f2c.json','d7445376bc2949bc764bcf0be73f8e450b1747a307013ee9964908e7647c974f'),
   reviewed('review-74f0a28f7.json','bb035b00a102dc5b342b37d10edbf6ecbd8ad09ee183d62acd770e49eef2c8c6'),
   reviewed('review-cf36dde22.json','77913309e4b3223e02e4c408f493ddbf3fc918bf9f5ff9876136e5a7abe32377'),
   reviewed('review-eeaaa2e4b.json','c3b24862d9b705744ad08a7eea50ef5caeff19cabe84dfe4a6ea1cc89a417254'),
   reviewed('review-4d432b4b5.json','d6b5f3326f40ab288a2ac9ae4143670774aa77f85dcc27d383c21e39478d600f'),
   reviewed('review-6aba48389.json','2dde6a28653dcb01afbadafb6ff7038381b36349fadf03c2806ef0451f7c4c8e'),
   reviewed('review-bf4e25982.json','1cbe53faef44519021d40d5b0f94b914be93eb8bf34b32b856c35b56e7858936'),
   reviewed('review-31d5adaf8.json','c1e5f0aa6d6dc417bd98b8d4c69af104d5486098490e2fa4a4a483d892003a44'),
   reviewed('review-6f2c8d56f.json','925c3a4c700e41365de7af6236971154f158d7127dfc12ca8778ed2f124a9347'),
   reviewed('review-5318ecdac.json','953ee034ddd4e8a849d27da1acc6c3ec8bfee8bd4e6f6f3e86f7d01f62b465bb'),
   reviewed('review-23efd0128.json','33e33aa0591af2966c701ac2c518ac0d2cd2a6d871e860da06b900e4c20c393f'),
   reviewed('review-213fc5a57.json','60832ee76970d18358a5278338b66868bf55c41661f5344b9335d266a7546137'),
   reviewed('review-8685097ee.json','2834b0a255edc76535fb709e8d536e50c002e26e161324d80cdaeef743d39b9d'),
   reviewed('review-f29010125.json','744a47db8e35e43caee8d57794a79bd329b7ff0ba9c750db94c2311e8f5f76d8'),
   reviewed('review-bed5d0a20.json','6bb348820edcc70715554383573e211da5720a319eb64c3c6b46ff286566a8ef'),
   reviewed('review-e4e9eec4b.json','ca4d1de08d269c0fcc7e9bb5abf081ffca1b1cd8f9a23a5c79c58b93c826f0a5'),
   reviewed('review-4529fc4bd.json','a02d681359829cf9292e0b26fb3a0dd909aa7d9df62c1a04d86b51c40571d91e'),
   reviewed('review-6907a30df.json','c560f9d5a3040f4aa79effd03d2044a8678bbc2d431b987ec0ec8dd71d5720fc'),
   reviewed('review-0fb716dc3.json','057f17b174d478534f2b74475361ec7088fe0e91ce88de2df2e3b799a53cf012'),
   reviewed('review-188457eb1.json','e8c7ef0248f66e2a81a8cbd7c08875eeecfcfaeb8c82dadda4681fe617ea43a4'),
   reviewed('review-e41fd2cae.json','d65871b84329f810d1840debb58fa94ed075f84c4b2624ea545d946fefff098c'),
   reviewed('review-023937901.json','33eabeaaed09733504de5a17541d8d2a007eb0557350756f8561dd5095a5652d'),
   reviewed('review-628e8ee71.json','0b2533ea9e6d6448494bdd6c081c4642db04150139dd38c74895c73d340bedad'),
   reviewed('review-e2e27d5f1.json','5af12b535d12e70265c83c22cf168ac03ab6b53f4996a50d6db2bd0ec27c0d09')];
 for(const rows of reviews){
 assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
 for(const [file,from,to,reason] of rows){
  assert.ok(reason.trim().length>6,file);
  assert.equal(old.get(file)??null,from,file);assert.notEqual(from,to,file);
  if(to===null)old.delete(file);else old.set(file,to);
 }
 }
 assert.deepEqual(old,live);
 for(const [file,digest] of live){
  const name=path.join(versions.current,file);
  assert.ok(fs.lstatSync(name).isFile());
  assert.equal(versions.sha(fs.readFileSync(name)),digest,file);
 }
 const previous=audit.verifyFrozenInterfaces(source.root);
 assert.equal(previous.diagnosticMatchesFrozen,false);
 assert.equal(previous.signalMatchesFrozen,false);
 assert.deepEqual(source.signal.files.map(f=>f.path),candidate.signal.files.map(f=>f.path));
});
test('real file mutations invalidate the right manifests, including same-size changes and dependency expansion',t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-source-mutation-'));
 t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const inputs=index(versions.verifyCurrent());
 for(const name of inputs.keys()){
  fs.mkdirSync(path.dirname(path.join(temp,name)),{recursive:true});
  fs.copyFileSync(path.join(versions.current,name),path.join(temp,name));
 }
 function expect(d,s){
  const result=audit.verifyFrozenInterfaces(temp);
  assert.equal(result.diagnosticMatchesFrozen,d);
  assert.equal(result.signalMatchesFrozen,s);
 }
 expect(true,true);
 for(const [name,d,s] of [['server.js',true,false],['myrules.js',false,false],['src/core/factor-capture-provenance.js',false,true]]){
  const p=path.join(temp,name),bytes=fs.readFileSync(p),modified=Buffer.from(bytes);
  modified[0]^=1;fs.writeFileSync(p,modified);expect(d,s);
  fs.writeFileSync(p,bytes);expect(true,true);
 }
 fs.writeFileSync(path.join(temp,'unreviewed.js'),"'use strict';\n");
 fs.appendFileSync(path.join(temp,'analysis.js'),"\nrequire('./unreviewed');\n");
 assert.equal(audit.verifyFrozenInterfaces(temp).diagnostic.files,versions.CANDIDATE.diagnosticFiles+1);
 expect(false,false);
 fs.unlinkSync(path.join(temp,'server.js'));expect(false,false);
 assert.equal(audit.verifyFrozenInterfaces(temp).signal.status,'partial');
});
test('the archived and current recovery pairs are individually content-pinned and server-bound',()=>{
 const pairs=[
  ['../../fayo-1151-browser',versions.previousServer,
   '78a0ecca0ee76aa50b6c6a5ab50b5fd648eefef08a497606d790c09594f49d91','7a42646231e5997a7976298bb87dcfb03df6320de4edf21308a66539acb66b9b'],
  ['f3635bfa','f3635bfa2e67858bbf8fa685d76674b31b6b94c0046312b7989de5a338049990',
   'e2ebf998862ebfb35b55a818d4195854d9cc9b1464a66672ae15788de69fa5ab','46348ab4cff70fe7519a900065f7f679f6a0bd7ff93de8b03a84dec6209e8c05'],
  ['2b9e6bcc','2b9e6bccdf24b1b744b1095f83833fc474c7a9916300c04e5260b12a402586c6',
   '15840f74dee0b48c83375ea10812be62f718bd7041ba49b705acbe5d8e49cf3e','11b6ac8631215da60d993c802eae326d42f1e0d00a17e0857e9a26fb20017e10'],
  ['28a8ce43','28a8ce4327009bb0b12a386484ea68ff2b88ce9b2addac1c938f5c20bb23b78e',
   '809bfd34b3a9b8041cdf532a7e6d2075cb60a519369a32ad3ac70ee0e7a4f56a','422e27c56e054a35738d13dead4cc3d5cef3ef4a165a194f57b0c79b08eebd56'],
  ['b7d181f5','b7d181f5b9c1a7f433b59e27a1d39990a3fd480b2c4be876f3a53c415da7f051',
   'e9c7cca929ff4aea315a02a927acc986d544221fd323e13185697517b476c009','ad967ab56ca075bf89fdbad15ce5a2368c98c26bd28c05b4320b75300d30e5dc'],
  ['f78f4dd6','f78f4dd6144c8c401e76d0bc8e79fdd91ad9d826c7ec1a46873de2d24fa5a8c7',
   '0b0f1a1caca2bffe6a2f1a182fd614f601c2b70daeb2b1aadd00d7b91ca3eda6','f53497a1110735696ae13903818d481644c8a82f0a452e78afddbf328929c3ec'],
  ['b999f7ce','b999f7cefdfb7f3fba6980be9a581cd66d477b6c5c0a5ec129b2e8222c2e8ccd',
   '62b077308e0e8856186b82b082d125615789bae719cc383109e55e46b7e9e05e','a9eed2adff1650741f9e857d2e2ea144ef76fd6366500807d920ce345837e358'],
  ['a532beff','a532beff55c23da277d9e72bb3887d5e2d1c017ae0f32677b9297474da37fff0',
   '175aa8af46437f6634e86d6352e00bdc33c55bf4cdf909bc41ef306f94acce59','849a6405cea8fe3f78d184ff334c7dd32e636e99a9fdb9ac1f398b5c8e458443'],
  ['2c303519','2c303519b410b3b5079dcd6ce516ebf2e3e5ba46db215ea15deb7dc5612af5d6',
   '5faf6812ac3a127be8d3c61bbd20955569f112595ee79bf799c9abfcc27899bd','6bda6ed8ef02bedc38607c944461389f1bea06c5e78e982ec41ee43c459c7c4e'],
  ['60d54fee','60d54feeac4a62396932b8b4bc20016eb1dd0f1c567533bcedd2d2dc7f0b3b52',
   '5d9c2bbd2de9e52f837f6d1c623cded2861005d40f6f7ce960a23d562c8180fd','a2ade04c42d7f1dc985fc548f66d3a37bad964f30bc26bf9fc74f759817a39a1'],
  ['8a1c7ec4','8a1c7ec47fec47cf6b685c6939df627ea13dc3e93a09c32b8a5290dd131e7431',
   'd5bd6b9942ae29e79f7be7f0d6812a475362b0860abbc159a6d7cf85e4f30d53','03616e903bc2ec7ea5d192971bc0b6297b77e38cf3d568d69af6262891f1f6d5'],
  ['8034041e','8034041e73b6c943adf48ab2a4edebdb7b7d4a55c91211706f52fb116a9c2347',
   '22490bd25653e8baec656ae7c42a0f4871d406cacae455e26a1d12bf382bfb6a','78f7ed8840800744ba8bd6d4986007b61a72f8c9d1546c0f2faf7650142d256a'],
  ['ffb7c96c','ffb7c96c8b977924b3041be94cb04cc737a7e8032b13c7416a62e801e2674617',
   '2673d410e10dac2d35bdb49a1a97b48a98f9171c410cec555da85cef61599e37','1b51a97c16a349bb75617946daa8ed33d3670fad71603d52ed9c153369ee0ece'],
  ['04bb1261','04bb126119f21fe939005e4e6aff120e150f0c187156c578a8196cdc566d7bb8',
   '8fbf4c1eff3ca0cf5808830a6bcd5afb8853d468d38e5170e91348cb02146367','0a1fb3a24bf329317d6b5015e36b5335da32ee2ba2115bc90e6163d8726e32ae'],
  ['e294d476','e294d476cc8e98b3af7f815cef10c96d20c9092054a67344d820bbf472a95a4f',
   'c956d9d919dd8ed3d7d94af21d6afc1ebd724ad32de836f486612cb2ec0e995a','9174e148d3a15161cecc3aef42a94c55774661c56f525c5b0a69aeec9189d31a'],
  [versions.CANDIDATE.serverSha256.slice(0,8),versions.CANDIDATE.serverSha256,
   '7b00b9a581008ea2eff9746aceaa833267f25948639166045ec323f3de5e139c','3fb51ba915444bdecad0d18409ad3be88747b96ef9c1f78a280ca68cae51b3bb']
 ];
 for(const [dir,server,...hashes] of pairs){
  for(const [i,file]of ['devices.json','notifications.json'].entries()){
   const bytes=fs.readFileSync(path.join(ci,dir,file));
   assert.equal(versions.sha(bytes),hashes[i]);assert.equal(JSON.parse(bytes).serverSha256,server);
  }
 }
});
test('the integrated DTL source checkpoint rejects swapped audits, older files, modified archives and wrong unpacked bytes',()=>{
 const program=`
from pathlib import Path
import hashlib, gzip, json, runpy
from unittest.mock import patch
d=Path('V6_BO/docs/validation/digital-twin-20261211')
previous=runpy.run_path(str(d/'check_acceptance_80.py'))['integration_predecessor']
folder=d/'source-continuity-1151-integration'
manifest=folder/'manifest.json'
rows=json.loads(manifest.read_bytes())
read=Path.read_bytes
unpack=gzip.decompress
for name,row in rows.items():
    raw=Path(name).read_bytes()
    archive=folder/(Path(name).name+'.gz')
    for audit in row['audits']:
        old=previous(name,raw,audit)
        assert hashlib.sha256(old).hexdigest()==row['base']
        def reject(data,identity):
            try:previous(name,data,identity)
            except ValueError:return
            raise AssertionError(name)
        reject(raw+b' ',audit)
        reject(old,audit)
        reject(raw,'0'*64)
        for target in (manifest,archive):
            with patch.object(Path,'read_bytes',lambda p:read(p)+(b' ' if p==target.resolve() else b'')):
                reject(raw,audit)
        with patch.object(gzip,'decompress',lambda b:unpack(b)+b' '):
            reject(raw,audit)
print(len(rows))
`;
 const out=execFileSync(process.env.V6_NATIVE_PYTHON||'python3',['-I','-B','-c',program],{cwd:root,encoding:'utf8'});
 assert.equal(Number(out),6);
});

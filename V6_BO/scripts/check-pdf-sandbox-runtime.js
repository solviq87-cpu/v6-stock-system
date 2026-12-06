'use strict';
// Operator/CI-only, fixed synthetic input. Never accepts a file, URL, environment
// override or arbitrary command. Production parser errors remain private.
const fs=require('node:fs'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {sandboxArgs,parsePdfDocument,parseLocalPdfDocument}=require('../src/core/fayo-e3-pdf-pages');
const fixture=require('../tests/helpers/financial-pdf-fixture');
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const marker='明确合成 PDF 运行探针';
const raw=fixture(marker+'\n单位：元\n净利润    1    0\f');
const at=Date.parse('2026-12-03T10:00:00+08:00');
const metadata={sourceUrl:'https://static.cninfo.com.cn/finalpage/2026-12-03/1234.PDF',rawSha256:digest(raw),receivedAt:at,knownAt:at,asOf:at};
const toolSpecs=[['bwrap','/usr/bin/bwrap',['--version'],/^bubblewrap \d+(?:\.\d+)+(?:[\w.+~-]*)$/],
 ['pdftotext','/usr/bin/pdftotext',['-v'],/^pdftotext version \d+(?:\.\d+)+(?:[\w.+~-]*)$/],
 ['prlimit','/usr/bin/prlimit',['--version'],/^prlimit from util-linux \d+(?:\.\d+)+(?:[\w.+~-]*)$/]];
function tool([name,file,args,pattern]){
 try{
  const real=fs.realpathSync(file),stat=fs.statSync(file);
  const r=spawnSync(file,args,{encoding:'utf8',timeout:2000,maxBuffer:16384,env:{PATH:'/usr/bin',LANG:'C.UTF-8'}});
  const first=String(r.stdout||r.stderr||'').split(/\r?\n/)[0];
  return {name,path:file,realpath:/^\/(?:usr|bin|lib|lib64)\//.test(real)?real:'outside-system-prefix',
   regularFile:stat.isFile(),mode:(stat.mode&0o7777).toString(8),version:pattern.test(first)?first:'unrecognized-version',
   exit:r.status,signal:r.signal,errno:r.error?.code||null};
 }catch(e){return {name,path:file,available:false,errno:/^[A-Z_0-9]+$/.test(e.code||'')?e.code:'UNAVAILABLE'};}
}
function restrictions(){
 const keys=['kernel/unprivileged_userns_clone','kernel/apparmor_restrict_unprivileged_userns','user/max_user_namespaces','user/max_mnt_namespaces'];
 const out={};
 for(const key of keys){try{const value=fs.readFileSync('/proc/sys/'+key,'utf8').trim();out[key]=/^\d{1,20}$/.test(value)?value:'unrecognized';}catch{out[key]='not-readable';}}
 try{out.currentAppArmorProfile=fs.readFileSync('/proc/self/attr/current','utf8').trim()==='unconfined'?'unconfined':'confined-profile-present';}catch{out.currentAppArmorProfile='not-readable';}
 return out;
}
function osRelease(){
 try{return Object.fromEntries(fs.readFileSync('/etc/os-release','utf8').split(/\r?\n/).flatMap(line=>{
  const m=/^(ID|VERSION_ID)="?([a-zA-Z0-9._-]{1,40})"?$/.exec(line);return m?[[m[1],m[2]]]:[];
 }));}catch{return {};}
}
function classify(stderr){
 // Only fixed classifications leave this process; raw stderr may contain host
 // paths, so an unknown diagnostic is hashed rather than echoed to a CI log.
 const out=[];
 if(stderr==='bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted\n')out.push('network-namespace-loopback-permission-denied');
 if(/(?:No permissions to create new namespace|(?:[Nn]amespace|unshare)[^\n]{0,160}(?:[Pp]ermission denied|[Oo]peration not permitted)|(?:[Pp]ermission denied|[Oo]peration not permitted)[^\n]{0,160}(?:[Nn]amespace|unshare))/.test(stderr))out.push('namespace-permission-denied');
 if(/(?:[Uu]ser namespace|userns)[^\n]{0,160}(?:disabled|not allowed|not permitted|restrict)/.test(stderr))out.push('user-namespace-restricted');
 if(/(?:[Nn]amespace|userns)[^\n]{0,160}(?:No space left on device|[Ll]imit|[Qq]uota|nesting depth|exceeded)/.test(stderr))out.push('namespace-quota-or-nesting-limit');
 if(/(?:execvp|execve)[^\n]{0,160}(?:No such file|not found)|No such file[^\n]{0,160}(?:pdftotext|prlimit)/.test(stderr))out.push('sandbox-executable-unavailable');
 if(/error while loading shared libraries|(?:ld-linux|dynamic linker)[^\n]{0,160}(?:not found|No such file)/.test(stderr))out.push('runtime-loader-dependency-unavailable');
 if(/(?:ro-bind|mount|[Cc]reating|[Bb]inding)[^\n]{0,160}(?:No such file|not a directory)/.test(stderr))out.push('sandbox-runtime-mount-unavailable');
 if(/fontconfig|(?:[Cc]ouldn.t|[Cc]annot|[Nn]o|[Mm]issing)[^\n]{0,100}(?:font|CMap|cmap)/.test(stderr))out.push('font-or-cmap-runtime-warning');
 if(/out of memory|[Cc]annot allocate memory|bad_alloc/.test(stderr))out.push('memory-resource-limit');
 if(/Syntax (?:Error|Warning)|PDF (?:Error|Warning)/.test(stderr))out.push('pdf-syntax-warning');
 return out.length?out:stderr?['unclassified-stderr']:[];
}
function main(){
 if(process.argv.length!==2){console.log(JSON.stringify({ok:false,code:'PDF_SANDBOX_PREFLIGHT_ACCEPTS_NO_ARGUMENTS'}));return 1;}
 const result=spawnSync('/usr/bin/bwrap',sandboxArgs(),{input:raw,encoding:'buffer',maxBuffer:2*1024*1024,timeout:12000,killSignal:'SIGKILL',
  env:{PATH:'/usr/bin',LANG:'C.UTF-8'},stdio:['pipe','pipe','pipe']});
 const stderr=Buffer.isBuffer(result.stderr)?result.stderr:Buffer.alloc(0);
 const parsed=parsePdfDocument(raw,metadata);
 const originalParserPassed=parsed.status==='text-extracted-review'&&parsed.parserWarnings===false&&parsed.limited===false&&
  parsed.pages.length===1&&parsed.pages[0].text.includes(marker);
 const local=parseLocalPdfDocument(raw,{schemaVersion:1,documentKind:'research-report',permissionScope:'inspect-once',permissionRef:'fixed-synthetic-probe',
  rawSha256:digest(raw),receivedAt:at,knownAt:at,asOf:at});
 const localParserPassed=local.status==='text-extracted-review'&&local.parserWarnings===false&&local.limited===false&&
  local.pages.length===1&&local.pages[0].textHash===parsed.pages[0]?.textHash&&local.pages[0].text.includes(marker)&&
  local.source.sourceKind==='operator-local-file'&&local.sourceAuthenticated===false&&local.canTrade===false;
 const ok=!result.error&&result.status===0&&!result.signal&&stderr.length===0&&originalParserPassed&&localParserPassed;
 console.log(JSON.stringify({schemaVersion:1,mode:'fixed-synthetic-pdf-sandbox-preflight',ok,node:process.versions.node,platform:process.platform,osRelease:osRelease(),
  tools:toolSpecs.map(tool),readOnlyRestrictions:restrictions(),syntheticInputSha256:digest(raw),sandboxArgumentsSha256:digest(JSON.stringify(sandboxArgs())),
  execution:{exit:result.status,signal:result.signal,errno:result.error?.code||null,stderrBytes:stderr.length,stderrSha256:digest(stderr),
   stderrCategories:classify(stderr.toString('utf8')),rawStderrWithheld:true,stdoutBytes:result.stdout?.length||0},
  originalParser:{status:parsed.status,parserWarnings:parsed.parserWarnings,limited:parsed.limited,pages:parsed.pages.length,markerPresent:originalParserPassed},
  localInspection:{status:local.status,pages:local.pages.length,markerPresent:localParserPassed},
  externalRequests:0,productionWrites:0,sandboxBypass:false,warningGateRelaxed:false},null,2));
 return ok?0:1;
}
process.exitCode=main();

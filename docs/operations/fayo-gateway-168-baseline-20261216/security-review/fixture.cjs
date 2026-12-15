'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const parent=path.dirname(__dirname),core=require('../maintenance.cjs'),originalAudit=require('../reference/audit.js');
function fixture(t,options={}){
 const top=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-r2-')),root=path.join(top,'production'),gw=path.join(root,'deploy-gateway'),evidence=path.join(top,'evidence'),bundle=path.join(top,'bundle');
 for(const dir of [path.join(gw,'tx','su-auth'),path.join(gw,'logs'),path.join(root,'data'),path.join(bundle,'payload'),path.join(bundle,'reference')])fs.mkdirSync(dir,{recursive:true});
 for(const name of ['maintenance.cjs','workbuddy-run.sh'])fs.copyFileSync(path.join(parent,name),path.join(bundle,name));
 for(const name of ['self-upgrade.js','audit.js'])fs.copyFileSync(path.join(parent,'reference',name),path.join(bundle,'reference',name));
 fs.copyFileSync(path.join(parent,'payload','self-upgrade.js'),path.join(bundle,'payload','self-upgrade.js'));
 fs.copyFileSync(path.join(parent,'reference','self-upgrade.js'),path.join(gw,'self-upgrade.js'));
 fs.writeFileSync(path.join(gw,'tx','self-upgrade-state.json'),JSON.stringify({version:'1.6.8',applied:[]}));fs.writeFileSync(path.join(root,'data','facts'),'private fixture facts');
 const keys=crypto.generateKeyPairSync('ed25519'),publicKeyPem=keys.publicKey.export({type:'spki',format:'pem'}),privateKeyPem=keys.privateKey.export({type:'pkcs8',format:'pem'}),auditKey=crypto.randomBytes(32).toString('hex');
 const pubSha=core.sha(keys.publicKey.export({type:'spki',format:'der'}));
 const r=JSON.parse(fs.readFileSync(path.join(parent,'release.json')));r.executorSha256=core.sha(fs.readFileSync(path.join(parent,'maintenance.cjs')));r.runnerSha256=core.sha(fs.readFileSync(path.join(parent,'workbuddy-run.sh')));r.originalPublicKeyDerSha256=pubSha;
 const releaseFile=path.join(bundle,'release.json');fs.writeFileSync(releaseFile,JSON.stringify(r,null,2)+'\n');
 const auditLog=path.join(gw,'logs','audit.jsonl'),audit=originalAudit.createAudit({logFile:auditLog,keyHex:auditKey});audit.append({actor:'original-owner',action:'trusted.seed',ok:true});
 const privateDirectory=path.join(top,'private');fs.mkdirSync(privateDirectory,{mode:0o700});fs.writeFileSync(path.join(privateDirectory,'prod_audit.key'),auditKey,{mode:0o600});
 const context={root,evidence,releaseFile,publicKeyPem,privateKeyPem,audit,recoveryContext:{privateDirectory},...options};
 const api=core.create(context),approval={releaseSha256:api.releaseSha256,zipSha256:'d'.repeat(64),commitSha:'c'.repeat(40),userAuthorizationRef:'FAYO-user-test-approval'};
 const window=()=>({owner:'WorkBuddy-independent',releaseSha256:api.releaseSha256,zipSha256:approval.zipSha256,commitSha:approval.commitSha,userAuthorizationRef:approval.userAuthorizationRef,evidenceRetentionVerified:true,independentRecoveryContextVerified:true,retentionEvidenceRef:'fixture-only-retention-proof',retentionEvidenceSha256:'b'.repeat(64),evidenceRetainedUntil:Date.now()+3600000,originalPublisherIdle:true,otherManagementWritesPaused:true,exclusiveWindowConfirmedByOriginalOwner:true,observedAt:Date.now(),expiresAt:Date.now()+600000,auditAnchor:{count:audit.verifyChain().count,lastHash:audit.lastHash()}});
 t.after(()=>fs.rmSync(top,{recursive:true,force:true}));
 return {top,root,gw,evidence,bundle,releaseFile,api,audit,auditLog,auditKey,publicKeyPem,privateKeyPem,context,approval,window,target:path.join(gw,'self-upgrade.js'),registry:path.join(gw,'tx','self-upgrade-state.json'),prepare(){const w=window();return {p:api.prepare(approval,w),w};},installed(){const {p,w}=this.prepare();const a=api.apply(p.id,approval,w);return {p,w,a};},recoveryApi(id){const dir=path.join(evidence,id,'recovery');const module=require(path.join(dir,'maintenance.cjs'));const provider=require(path.join(dir,'reference','audit.js')).createAudit({logFile:auditLog,keyHex:auditKey});return module.create({...context,releaseFile:path.join(dir,'release.json'),privateKeyPem:undefined,audit:provider,recoveryOnly:true});}};
}
function cloneSameBytes(file,mode){const bytes=fs.readFileSync(file),temp=file+'.foreign';fs.writeFileSync(temp,bytes);if(mode!==undefined)fs.chmodSync(temp,mode);fs.renameSync(temp,file);return fs.statSync(file).ino;}
module.exports={fixture,cloneSameBytes,...core};

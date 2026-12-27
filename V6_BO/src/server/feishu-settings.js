'use strict';

const {readPrincipalIdentity,verifyPrivateChannelOwnerBinding}=require('./assistant-principal-identity');
const {readPersistedPrincipalIdentity}=require('./access-settings');

const hookPattern = /^https:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/([\w-]{8,128})\/?$/;
function hookId(value) {
  return typeof value === 'string' && !/\s/.test(value) ? hookPattern.exec(value)?.[1] || '' : '';
}

// Resolve one complete credential pair. Never combine an environment URL with
// a saved secret. Only an explicitly guarded deployment volume may supply the
// original feishuSecWebhook pair. No credentials are accepted over HTTP.
function channelValues(config, env, channel) {
  if (channel !== 'private') throw TypeError('仅允许私密飞书');
  const deployed = env.V6_FEISHU_PRIVATE_WEBHOOK !== undefined || env.V6_FEISHU_PRIVATE_SECRET !== undefined;
  const guarded = env.V6_REQUIRE_EXISTING_USER_SETTINGS === '1' && !!env.V6_USER_SETTINGS_DIR;
  const webhook = deployed ? env.V6_FEISHU_PRIVATE_WEBHOOK : guarded ? config.feishuSecWebhook : '';
  const secret = (deployed ? env.V6_FEISHU_PRIVATE_SECRET : guarded ? config.feishuSecSecret : '') ?? '';
  const id = hookId(webhook);
  // Old copies can contain the same robot under both names. Treat that as
  // ambiguous even though the retired fields are never a routing source.
  const conflict = !!id && [config.feishuWebhook,env.V6_FEISHU_PUBLIC_WEBHOOK].some(x=>hookId(x)===id);
  const invalid = typeof secret !== 'string' || secret.length>512 || /[\x00-\x1f\x7f]/.test(secret) ||
    secret.trim()!==secret;
  const reason = config.feishuPrivateOverride===true && !config.feishuSecWebhook ? 'explicit-disabled' :
    conflict ? 'same-bot-conflict' : !webhook ? 'missing' : !id ? 'invalid-url' :
    invalid ? 'invalid-signature' : 'configured-unverified';
  const usable = reason==='configured-unverified';
  return {id:usable?id:'',secret:usable?secret:'',revision:config.feishuPrivateRevision,
    source:deployed?'environment':guarded?'private-volume':'missing',reason};
}

function mask(id) {
  return !id ? '' : id.length<=8 ? id.slice(0,2)+'****' : id.slice(0,4)+'****'+id.slice(-4);
}

// Verify the persisted account and saved channel together at admission and
// again at dispatch. No cached lease survives a revision or recipient change.
function ownerRoute({store,access,accessFile,env=process.env,now=Date.now(),eventAt}) {
  const identity=readPrincipalIdentity(access,{now});
  const persisted=readPersistedPrincipalIdentity(accessFile,{now});
  if(!identity || !persisted || JSON.stringify(identity)!==JSON.stringify(persisted)) return null;
  const selected=store.readPrivateRoute();
  const current=selected.value;
  // Original cloud primaries can omit pushRole. A present value is authoritative.
  if(Object.hasOwn(current,'pushRole') && current.pushRole!=='primary')return null;
  const channel=channelValues(current,env,'private');
  if(!channel.id)return null;
  const checked=verifyPrivateChannelOwnerBinding(current.feishuPrivateOwnerBinding,identity,{
    channelId:channel.id,channelRevision:channel.revision,now,eventAt});
  if(!checked.ok || store.verify()!==selected.revision)return null;
  const expected=JSON.stringify(identity);
  if (JSON.stringify(readPrincipalIdentity(access,{now}))!==expected ||
      JSON.stringify(readPersistedPrincipalIdentity(accessFile,{now}))!==expected)return null;
  const latest=channelValues(current,env,'private');
  if(latest.id!==channel.id || latest.secret!==channel.secret || latest.source!==channel.source)return null;
  return {channel,identity,configRevision:selected.revision,binding:checked.binding,validFrom:checked.validFrom};
}

function view(config,env,revision,ownerBound=false) {
  const {id,secret,reason,source}=channelValues(config,env,'private');
  const bound=!!id && ownerBound===true;
  return {ok:true,revision,
    private:{configured:!!id,ownerBound:bound,masked:mask(id),hasSecret:!!secret,
      status:bound?'configured':id?'unverified':reason==='missing'?'unconfigured':'invalid'},
    diagnostics:{private:{source,reason:id&&!bound?'owner-unverified':reason,secretSource:secret?source:'none',
      connection:'not-verified',deviceReceipt:'unknown'}},
    continuity:{strictRequired:env.V6_REQUIRE_EXISTING_USER_SETTINGS==='1',explicitDirectory:!!env.V6_USER_SETTINGS_DIR}};
}

module.exports={channelValues,ownerRoute,view,mask};

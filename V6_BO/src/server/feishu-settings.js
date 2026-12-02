'use strict';

const crypto = require('node:crypto');
const {readPrincipalIdentity,preparePrivateChannelOwnerBinding}=require('./assistant-principal-identity');
const preparing = new WeakSet();
const confirmationWindow = 5 * 60 * 1000;
const FIELDS = {
  public: {
    hook: 'feishuWebhook', secret: 'feishuSecret', override: 'feishuPublicOverride', revision: 'feishuPublicRevision',
    envHook: 'V6_FEISHU_PUBLIC_WEBHOOK', envSecret: 'V6_FEISHU_PUBLIC_SECRET'
  },
  private: {
    hook: 'feishuSecWebhook', secret: 'feishuSecSecret', override: 'feishuPrivateOverride', revision: 'feishuPrivateRevision',
    envHook: 'V6_FEISHU_PRIVATE_WEBHOOK', envSecret: 'V6_FEISHU_PRIVATE_SECRET'
  }
};
const hookPattern = /^https:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/([\w-]{8,128})\/?$/;
function hookId(value) {
  return typeof value === 'string' && !/\s/.test(value) ? hookPattern.exec(value)?.[1] || '' : '';
}
function fault(statusCode, code, message) {
  return Object.assign(new Error(message), {statusCode, code});
}
function rawChannel(config, env, channel) {
  const f = FIELDS[channel];
  const fromUser = config[f.override] === true;
  const webhook = (fromUser ? '' : env[f.envHook]) || config[f.hook] || '';
  const secret = (fromUser ? '' : env[f.envSecret]) || config[f.secret] || '';
  return {webhook, secret, id:hookId(webhook), revision:config[f.revision] || 0};
}
function channelValues(config, env, channel) {
  const current = rawChannel(config, env, channel);
  // An ambiguous legacy recipient may carry ordinary public announcements,
  // but must never receive a private account alert or recovery credential.
  if (channel === 'private' && current.id && current.id === rawChannel(config, env, 'public').id) {
    return {...current, id:''};
  }
  return current;
}
// Read-only, allowlisted diagnostic codes; no URL, secret, identity or hash leaves the server.
function routeDiagnostics(config, env, channel) {
  const f=FIELDS[channel], overridden=config[f.override]===true;
  const raw=rawChannel(config,env,channel), effective=channelValues(config,env,channel);
  const hookSource=overridden?(raw.webhook?'user-config':'explicit-disabled'):
    env[f.envHook]?'environment':config[f.hook]?'runtime-config':'missing';
  const secretSource=!raw.secret?'none':!overridden&&env[f.envSecret]?'environment':'runtime-config';
  const reason=raw.id&&!effective.id?'same-bot-conflict':!raw.webhook?
    overridden?'explicit-disabled':'missing':!raw.id?'invalid-url':
    raw.secret&&((hookSource==='environment')!==(secretSource==='environment'))?'mixed-signature-origin':'configured-unverified';
  return {source:hookSource,reason,secretSource,override:overridden,connection:'not-verified',deviceReceipt:'unknown'};
}
function publicView(channel) {
  const {id, secret, webhook} = channel;
  return {
    configured:!!id,
    masked:id ? (id.length <= 8 ? id.slice(0,2) + '****' : id.slice(0,4) + '****' + id.slice(-4)) : '',
    hasSecret:!!secret,
    status:id ? 'configured' : webhook ? 'invalid' : 'unconfigured'
  };
}
function challengeProof(binding, ticket, code) {
  return crypto.createHmac('sha256', binding).update(ticket + ':' + code).digest('hex');
}
function pendingFor(config, env, binding, now) {
  const pending = config.feishuPendingPrivate;
  if (!binding || !pending || pending.expiresAt <= now || pending.owner !== binding ||
      pending.previous !== routeIdentity(config, env)) return null;
  return pending;
}
function routeIdentity(config, env) {
  return crypto.createHash('sha256').update(JSON.stringify([
    rawChannel(config,env,'public'),rawChannel(config,env,'private')
  ])).digest('hex');
}
function principalState(deps, now) {
  const managed=deps.readPrincipal!==undefined||deps.confirmPrincipal!==undefined;
  // Older isolated callers may still manage an unowned route. The real server
  // supplies BOTH callbacks; a partial integration must never downgrade it.
  if (!managed) return {managed:false,identity:null};
  if (typeof deps.readPrincipal!=='function'||typeof deps.confirmPrincipal!=='function')
    throw fault(503,'FEISHU_PRINCIPAL_UNAVAILABLE','私密通道身份记录不可用。');
  const value=deps.readPrincipal();
  return {managed:true,identity:value===null?null:readPrincipalIdentity({identity:value},{now})};
}
function samePrincipal(left, right) { return JSON.stringify(left)===JSON.stringify(right); }
function view(config, env, revision, binding = '', now = Date.now()) {
  const pending = pendingFor(config, env, binding, now);
  return {
    ok:true, revision, requiresOtp:!!rawChannel(config, env, 'private').webhook,
    public:publicView(channelValues(config, env, 'public')),
    private:publicView(channelValues(config, env, 'private')),
    diagnostics:{public:routeDiagnostics(config,env,'public'),private:routeDiagnostics(config,env,'private')},
    continuity:{strictRequired:env.V6_REQUIRE_EXISTING_USER_SETTINGS==='1',explicitDirectory:typeof env.V6_USER_SETTINGS_DIR==='string'&&!!env.V6_USER_SETTINGS_DIR},
    pending:pending ? {ticket:pending.ticket, expiresAt:pending.expiresAt,
      masked:publicView({id:hookId(pending.webhook)}).masked} : null
  };
}
const allowedKeys = new Set(['channel','action','webhook','secret','expectedRevision','oldPassword','otpToken','recoveryCode','token']);
function prepare(input, config, env) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      !Object.hasOwn(FIELDS, input.channel) || !['save','disable','test'].includes(input.action) ||
      Object.keys(input).some(key => !allowedKeys.has(key))) {
    throw fault(400, 'INVALID_FEISHU_REQUEST', '请选择公共或私密通道及操作。');
  }
  const {channel, action} = input;
  const f = FIELDS[channel], current = channelValues(config, env, channel);
  if (action === 'disable') {
    if (input.webhook || input.secret) throw fault(400, 'INVALID_FEISHU_REQUEST', '停用请求仅接受通道身份。');
    return {patch:{[f.hook]:'', [f.secret]:'', [f.override]:true, [f.revision]:current.revision+1}};
  }
  for (const key of ['webhook','secret']) {
    if (input[key] !== undefined && typeof input[key] !== 'string') throw fault(400, 'INVALID_FEISHU_REQUEST', '通道字段格式错误。');
  }
  // Blank explicitly keeps the existing address. Every non-empty supplied
  // address must be checked byte-for-byte: do not repair or trim credentials.
  if (input.webhook !== undefined && input.webhook !== '' && !hookId(input.webhook)) {
    throw fault(400, 'INVALID_FEISHU_CREDENTIALS', '请填写完整的飞书机器人 HTTPS 地址；请核对原始链接，不得包含空格或换行。');
  }
  const webhook = input.webhook === undefined || input.webhook === '' ? current.webhook : input.webhook;
  const secret = input.secret?.trim() || current.secret;
  const id = hookId(webhook);
  if (!id || secret.length > 512 || /[\u0000-\u001f]/.test(secret)) {
    throw fault(400, 'INVALID_FEISHU_CREDENTIALS', '请填写完整的飞书机器人 HTTPS 地址及有效签名密钥。');
  }
  if (id === rawChannel(config, env, channel === 'private' ? 'public' : 'private').id) {
    throw fault(422, 'CHANNELS_MUST_BE_DISTINCT', '私密和公共通道须使用不同机器人。');
  }
  return {id, secret, patch:{[f.hook]:webhook, [f.secret]:secret, [f.override]:true, [f.revision]:current.revision+1}};
}
function confirmPrivate(input, deps, before, owner, now) {
  const pending = pendingFor(deps.config, deps.env, owner, now);
  const fields = ['channel','action','expectedRevision','ticket','code','token'];
  if (input.channel !== 'private' || Object.keys(input).some(k => !fields.includes(k)) ||
      !pending || pending.ticket !== input.ticket) {
    throw fault(409, 'FEISHU_CHALLENGE_INVALID', '候选确认已失效，请重新验证通道。');
  }
  const principal=principalState(deps,now);
  if (principal.managed&&(!Object.hasOwn(pending,'principal')||!samePrincipal(pending.principal,principal.identity)))
    throw fault(409,'FEISHU_PRINCIPAL_CHANGED','账户身份已变化，请重新验证候选通道。');
  if (typeof input.code !== 'string' || !/^\d{6}$/.test(input.code) ||
      !crypto.timingSafeEqual(Buffer.from(pending.proof, 'hex'),
        Buffer.from(challengeProof(owner,pending.ticket,input.code), 'hex'))) {
    const remaining = pending.remaining - 1;
    const {revision} = deps.commit({feishuPendingPrivate:remaining > 0 ? {...pending,remaining} : null}, {expectedRevision:before});
    throw Object.assign(fault(422,'FEISHU_CONFIRMATION_FAILED',remaining ? '候选通道确认码错误。' : '候选确认次数已用完，请重新验证。'),{revision});
  }
  const proposal = prepare({channel:'private', action:'save', webhook:pending.webhook, secret:pending.secret}, deps.config,deps.env);
  let ownerBinding=null;
  if (principal.managed) {
    // The original password/old-channel proof established this challenge; only
    // its successfully entered candidate code can establish a new principal.
    // Persist it through the original access writer before binding the route.
    const pendingSnapshot=JSON.stringify(pending);
    const identity=readPrincipalIdentity({identity:deps.confirmPrincipal({verifiedAt:now})},{now});
    const verify=()=>deps.authorized()&&owner===deps.binding()&&deps.revision()===before&&
      JSON.stringify(pendingFor(deps.config,deps.env,owner,now))===pendingSnapshot&&
      samePrincipal(principalState(deps,now).identity,identity)&&
      (principal.identity===null||samePrincipal(principal.identity,identity));
    ownerBinding=preparePrivateChannelOwnerBinding(identity,{channelId:proposal.id,
      channelRevision:proposal.patch.feishuPrivateRevision,verifiedAt:now,verify});
  }
  // Route and owner are one original config CAS. Failure leaves the previous
  // recipient valid; an earlier established identity is never regenerated.
  deps.commit({...proposal.patch,feishuPrivateOwnerBinding:ownerBinding,feishuPendingPrivate:null}, {expectedRevision:before});
  deps.invalidateOtp();
  return {...view(deps.config,deps.env,deps.revision(),owner,now),stage:'saved',gatewayStatus:'accepted',testedChannel:'private'};
}
async function change(input, deps) {
  const {config, env} = deps;
  const now = deps.now || Date.now;
  if (!deps.authorized()) throw fault(403, 'FEISHU_EDITOR_REQUIRED', '请使用已授权的开发者设备登录主实例。');
  const before = deps.revision();
  const owner = deps.binding();
  if (input?.action !== 'test' && input?.expectedRevision !== before)
    throw fault(409, 'CONFIG_CONFLICT', '设置已更新，请重新读取后确认。');
  if (input?.action === 'confirm') return confirmPrivate(input,deps,before,owner,now());
  const proposed = prepare(input, config, env);
  const writing = input.action !== 'test';
  const staging = input.action === 'save' && input.channel === 'private';
  const currentPending = config.feishuPendingPrivate;
  if (staging && (preparing.has(config) || (currentPending && currentPending.issuedAt + 60000 > now()))) {
    throw fault(429,'FEISHU_CHALLENGE_COOLDOWN','候选确认已发送或正在发送，请稍后再试。');
  }
  if (writing) deps.verifyIdentity(!!rawChannel(config, env, 'private').webhook);
  const principal=staging?principalState(deps,now()):null;
  if (staging) preparing.add(config);
  try {
    let gatewayStatus = 'not_sent';
    let challenge, code;
    if (staging) {
      code = String(crypto.randomInt(100000,1000000));
      const ticket = crypto.randomBytes(24).toString('hex');
      const issuedAt = now();
      challenge = {ticket,owner,previous:routeIdentity(config,env),issuedAt,expiresAt:issuedAt + confirmationWindow,
        remaining:3,proof:challengeProof(owner,ticket,code),webhook:proposed.patch.feishuSecWebhook,
        secret:proposed.secret,...(principal.managed?{principal:principal.identity}:{})};
    }
    if (proposed.id) {
      // Candidate proof can only activate this proposed private bot. It has no
      // login, reset or notification authority. No account detail is sent.
      const message = staging ? '绯曜 FAYO 候选私密机器人确认码 ' + code + '，5 分钟有效，仅用于确认当前配置。'
        : input.channel === 'private' ? '绯曜 FAYO 私密机器人配置测试。' : '绯曜 FAYO 公共机器人配置测试。';
      const receipt = await deps.probe(proposed.id,proposed.secret,message);
      gatewayStatus = receipt?.status === 'accepted' && receipt.ok ? 'accepted' : receipt?.status === 'rejected' ? 'rejected' : 'unknown';
      if (gatewayStatus !== 'accepted') {
        throw Object.assign(fault(422, 'FEISHU_PROBE_FAILED', gatewayStatus === 'rejected' ? '飞书网关未受理。请先逐字符核对机器人地址是否与原始链接完全一致，再检查签名密钥及机器人安全设置。' : '尚未取得飞书网关的有效回执。'), {gatewayStatus});
      }
    }
    if (!deps.authorized() || owner !== deps.binding()) throw fault(403, 'FEISHU_EDITOR_REQUIRED', '身份或主实例角色已变化，请重新登录。');
    if (principal?.managed&&!samePrincipal(principal.identity,principalState(deps,now()).identity))
      throw fault(409,'FEISHU_PRINCIPAL_CHANGED','账户身份已变化，请重新验证候选通道。');
    if (deps.revision() !== before) throw fault(409, 'CONFIG_CONFLICT', '验证期间配置已变化，请重新读取后确认。');
    if (writing) {
      const patch = staging ? {feishuPendingPrivate:challenge} : {...proposed.patch, feishuPendingPrivate:null,
        ...(input.channel==='private'?{feishuPrivateOwnerBinding:null}:{})};
      deps.commit(patch,{expectedRevision:before});
      if (!staging && input.channel === 'private') deps.invalidateOtp();
    }
    return {...view(config, env, deps.revision(),owner,now()), gatewayStatus, testedChannel:input.channel,
      stage:staging ? 'awaiting_confirmation' : writing ? 'saved' : 'tested'};
  } finally {
    if (staging) preparing.delete(config);
  }
}
module.exports = {hookId, channelValues, routeDiagnostics, view, change, fault};

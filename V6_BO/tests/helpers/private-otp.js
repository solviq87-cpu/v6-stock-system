'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createPrivateOtp, PURPOSES } = require('../../src/server/private-otp');

function otpFixture() {
  let time = Date.UTC(2026, 10, 29);
  const records = new Map(), outbox = [];
  const otp = createPrivateOtp({ records, now: () => time });
  const scope = { account: 'fixture-account', purpose: 'reset-password', ip: 'fixture-origin', client: 'fixture-client', binding: '' };
  const dispatch = (code, minutes, callback, label) => {
    outbox.push({ code, minutes, callback, label });
    return true;
  };
  return { otp, records, scope, outbox, tick: ms => { time += ms; },
    issue: (s = scope) => otp.issue(s, dispatch),
    verify: (ticket,code,s = scope) => otp.verify(s,ticket,code) };
}

// Use the actual HTTP challenge/verify adapter with isolated private transport.
function routeFixture(options = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
  const between = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from) + from.length));
  const helpers = between('function otpPurpose(', 'function bindPhone(');
  const routes = between("  if (p === '/api/lock/forgot'", "  if (p === '/api/lock/reset-pwd'");
  const h = otpFixture();
  const state = { role: 'edit', primary: true, privateId: 'fixture-private', password: 'fixture-password', phone: 'fixture-phone', revision: 0, epoch:0, storeRevision:0, storeAvailable:true, ...options };
  const c = { crypto: require('node:crypto'), privateOtp: h.otp, privateOtpPurposes: PURPOSES, process: {env:{}},
    accessSecret: {hash:'fixture-hash',gen:0}, S: {config:{}}, AUTH_CODES: state.authCodes || new Map(), clientIp: req => req.ip,
    phoneStore: () => ({ hash:state.phone }), phoneOk: value => value === state.phone,
    pwdOk: (value,role) => value === state.password && role === 'edit', roleOf: tok => tok === 'editor' ? state.role : null,
    requireEditor: (_res,tok,req) => (tok || req.__tok) === 'editor' && state.role === 'edit',
    isEditorReq: (req,tok) => (tok || req.__tok) === 'editor' && state.role === 'edit',
    feishuSecReady: () => !!state.privateId, isReplica: () => !state.primary,
    userConfigStore:{verify:()=>{if(!state.storeAvailable)throw Error('isolated configuration unavailable');return state.storeRevision;}},
    require(name){
      if(name==='./src/research/shortline-notice-scheduler')return {noticeAuthorityVersion:()=>state.epoch};
      if(name==='node:perf_hooks')return require('node:perf_hooks');
      throw Error('unexpected dependency '+name);
    },
    feishuChannel: () => ({ id:state.privateId, secret:'fixture-signing-key', revision:state.revision }),
    pushVerifyCode: (code,minutes,callback,label) => { h.outbox.push({ code, minutes, callback, label }); return true; },
    json: (_, value) => value };
  vm.createContext(c); vm.runInContext(helpers,c);
  c.SYSTEM_FP=new Set();
  c.isTrustedFeishuEditor=req=>c.isEditorReq(req);
  vm.runInContext(between('function ownerAuthInput(','function confirmDevice('),c);
  vm.runInContext(between('function _genCode(', '// 设备台账按 IP 归类'),c);
  const authRoute=between("  if (p === '/api/auth/code' && req.method === 'POST') {", "  if (p === '/api/auth/redeem' && req.method === 'POST') {");
  const authHandler=vm.runInContext('(function(req,res,body){const p="/api/auth/code",authInput=ownerAuthInput(p,body);if(!authInput)return {ok:false};'+authRoute+'})',c);
  const handler = vm.runInContext('(function(req,res,p,body) {' + routes + '})',c);
  function client({ ip = 'fixture-origin', token = '' } = {}) {
    let cookie = '';
    const req = { ip, __tok:token, method:'POST', headers:{} };
    const res = { setHeader(name,value) { if (name === 'Set-Cookie') cookie = value.split(';')[0]; } };
    return {
      request(route,body) {
        req.headers.cookie = cookie;
        return handler(req,res,'/api/lock/'+route,JSON.stringify(body));
      },
      consume(body,purpose,binding) {
        req.headers.cookie = cookie;
        return c.consumeSensitiveOtp(req,body,purpose,binding);
      }
    };
  }
  return { ...h, state, client, issueAuthCode: (role='edit') => authHandler(
    {method:'POST',__tok:'editor',ip:'fixture-origin'}, {setHeader(){}}, JSON.stringify({role,token:'editor',confirm:true})) };
}

module.exports = { otpFixture, routeFixture };

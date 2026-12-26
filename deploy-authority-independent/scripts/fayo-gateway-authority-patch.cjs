'use strict';
/**
 * 绯曜 FAYO 网关独立授权接入补丁（代码层交付，未应用到现网）
 *
 * 作用：把 /workspace/fayo-operator-authority.cjs 的运行态验权（verifyTicket）
 * 接到 mcp.js tools/call 与 guardian.js /mcp、/action，
 * 并让 HMAC 审计 actor 从固定 'mcp' 变为可追溯的执行者身份。
 *
 * 设计约束：
 *  - 只读台账即可验权，管理员密钥不进入网关运行内存；
 *  - 未配置 FAYO_AUTHORITY_STORE 时 fail-closed，不退回单一静态 token；
 *  - 不削弱路线 A 门禁（freeze.owner 单写者、confirm、内置停写探针）；
 *  - 签发/撤销/重签只在管理员本地交互终端进行，不开放公网管理接口。
 */

function mustReplace(src, from, to, tag) {
  if (typeof src !== 'string' || !src.includes(from)) throw new Error('补丁锚点缺失：' + tag);
  return src.replace(from, to);
}

const AUTH_LOADER = `
// [OPERATOR-AUTHORITY] 管理员自主授权验权（运行态只读台账，不含管理员密钥）
let operatorAuthority = null;
function stableAuthorityStore() {
  const p = process.env.FAYO_AUTHORITY_STORE || '';
  if (!p || !path.isAbsolute(p)) return '';
  const abs = path.resolve(p);
  if (/^\\/(tmp|dev\\/shm)\\//.test(abs) || abs.includes('codebuddy/artifact/')) return '';
  return abs;
}
try {
  if (stableAuthorityStore()) operatorAuthority = require('./operator-authority.cjs');
} catch (e) {}
function writeCapability(name) {
  if (['production_status','source_identity','deploy_identity','runtime_identity',
       'release_task_query','gateway_upgrade_status','gateway_upgrade_version'].includes(name)) return 'read';
  return /rollback/i.test(String(name)) ? 'rollback' : 'deploy';
}
function authorityGate(args, freezeObj, capability) {
  const a = args || {};
  const storePath = stableAuthorityStore();
  if (!operatorAuthority || !storePath) {
    return { ok: false, code: 'AUTHORITY_NOT_CONFIGURED' };
  }
  const fz = freezeObj || { active: true, owner: null, unreadable: true };
  if (fz.unreadable) return { ok: false, code: 'FREEZE_STATE_UNREADABLE' };
  return operatorAuthority.verifyTicket({
    storePath,
    ticket: String(a.operatorTicket || ''),
    operatorId: String(a.operatorId || ''),
    taskId: String(a.taskId || ''),
    freeze: fz,
    capability: capability || null,
  });
}
function currentFreeze(freezeFile) {
  try {
    const raw = fs.readFileSync(freezeFile, 'utf8');
    const f = JSON.parse(raw);
    if (!f || typeof f !== 'object' || typeof f.active !== 'boolean') {
      return { active: true, owner: null, unreadable: true };
    }
    if (f.active === true && (typeof f.owner !== 'string' || !f.owner)) {
      return { active: true, owner: null, unreadable: true };
    }
    if (f.active === false && f.owner !== undefined && f.owner !== null && typeof f.owner !== 'string') {
      return { active: true, owner: null, unreadable: true };
    }
    return { active: f.active, owner: typeof f.owner === 'string' ? f.owner : '', unreadable: false };
  } catch (e) { return { active: true, owner: null, unreadable: true }; }
}
`;

function patchMcpSource(src) {
  let out = src;
  out = mustReplace(out, "const PROTOCOL_VERSION = '2025-06-18';", AUTH_LOADER + "\nconst PROTOCOL_VERSION = '2025-06-18';", 'mcp-loader');
  // 所有非 META RPC 方法统一前置独立授权，防止新增方法绕过 tools/call 门禁
  out = mustReplace(out,
    "    let out;\n    if (method === 'initialize') {",
    `    const authZAll = (!META_METHODS.has(method))
      ? authorityGate(params.arguments || {}, currentFreeze(path.join(targetDir, 'deploy-gateway', 'tx', 'freeze.flag')), method === 'tools/call' ? writeCapability(params.name) : 'deploy')
      : { ok: true };
    if (!authZAll.ok) {
      audit.append({ actor: 'authority', action: 'rpc.' + method, ok: false, detail: { code: authZAll.code } });
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(rpcError(id, -32001, 'Unauthorized: ' + authZAll.code)));
      return;
    }
    let out;
    if (method === 'initialize') {`,
    'mcp-all-method-gate');
  // 内部转发 gateway.handle 时透传执行者凭据，供 gateway 侧二次验权
  out = out.split("headers: { 'x-deploy-signature': payload.sig }, gwToken")
    .join("headers: { 'x-deploy-signature': payload.sig, 'x-operator-ticket': String(args.operatorTicket || ''), 'x-operator-id': String(args.operatorId || ''), 'x-operator-task': String(args.taskId || '') }, gwToken");
  out = out.split("headers: { 'x-deploy-signature': payload.sig }, gwToken: gwToken,")
    .join("headers: { 'x-deploy-signature': payload.sig, 'x-operator-ticket': String(args.operatorTicket || ''), 'x-operator-id': String(args.operatorId || ''), 'x-operator-task': String(args.taskId || '') }, gwToken: gwToken,");
  out = mustReplace(out,
    "    const req = { method, url: urlPath, headers: {}, gwToken };",
    `    let fwd = {}; try { fwd = JSON.parse(bodyStr || '{}'); } catch (e) {}
    const req = { method, url: urlPath, headers: {
      'x-operator-ticket': String(fwd.operatorTicket || ''),
      'x-operator-id': String(fwd.operatorId || ''),
      'x-operator-task': String(fwd.taskId || ''),
    }, gwToken };`,
    'mcp-callgateway-forward');
  const from = `      if (!reachableTools.has(name)) {
        out = rpcError(id, -32602, '未知工具：' + name);
      } else {
        let result;
        try {
          result = await execTool(name, params.arguments || {}, gwToken);
          audit.append({ actor: 'mcp', action: 'tool.' + name, ok: result.ok !== false, detail: name });
        } catch (e) {
          result = { ok: false, error: String(e && e.message || e) };
          audit.append({ actor: 'mcp', action: 'tool.' + name, ok: false, detail: String(e && e.message || e) });
        }
        out = rpcResult(id, toolPayload(result));
      }`;
  const to = `      if (!reachableTools.has(name)) {
        out = rpcError(id, -32602, '未知工具：' + name);
      } else {
        const tArgs = params.arguments || {};
        const authZ = authorityGate(tArgs, currentFreeze(path.join(targetDir, 'deploy-gateway', 'tx', 'freeze.flag')), writeCapability(name));
        if (!authZ.ok) {
          audit.append({ actor: 'authority', action: 'tool.' + name, ok: false,
            detail: { code: authZ.code, operatorId: tArgs.operatorId || null, tool: name } });
          out = rpcError(id, -32001, 'Unauthorized: ' + authZ.code);
        } else {
          const actor = authZ.id + '@' + authZ.operatorId;
          let result;
          try {
            result = await execTool(name, tArgs, gwToken);
            audit.append({ actor, action: 'tool.' + name, ok: result.ok !== false,
              detail: { operatorId: authZ.operatorId, deviceLabel: authZ.deviceLabel, tool: name } });
          } catch (e) {
            result = { ok: false, error: String(e && e.message || e) };
            audit.append({ actor, action: 'tool.' + name, ok: false,
              detail: { operatorId: authZ.operatorId, tool: name, error: String(e && e.message || e).slice(0, 160) } });
          }
          out = rpcResult(id, toolPayload(result));
        }
      }`;
  return mustReplace(out, from, to, 'mcp-tools-call');
}

function patchGuardianSource(src) {
  let out = src;
  out = mustReplace(out, "const PRIV = path.join(A, 'deploy-gateway-poc', 'private');",
    "const PRIV = process.env.FAYO_PRIVATE_DIR || path.join(A, 'deploy-gateway-poc', 'private');", 'guardian-priv-config');
  out = mustReplace(out, "const GUARD_TOKEN = (() => {",
    "const GUARD_TOKEN = process.env.FAYO_GUARDIAN_TOKEN || (() => {", 'guardian-token-config');
  out = mustReplace(out, "const PORT = Number(process.env.FAYO_GUARDIAN_PORT || 4317);", AUTH_LOADER + "\nconst PORT = Number(process.env.FAYO_GUARDIAN_PORT || 4317);", 'guardian-loader');
  // Preserve the published tool shapes while declaring the required operator fields.
  out = mustReplace(out, 'const MCP_ACTION = {',
    `for (const tool of MCP_TOOLS) {
      const schema = tool.inputSchema;
      schema.properties = { ...schema.properties, operatorId:{type:'string'},
        operatorTicket:{type:'string',writeOnly:true},taskId:{type:'string'} };
      schema.required = [...new Set([...(schema.required || []),'operatorId','operatorTicket','taskId'])];
    }
const MCP_ACTION = {`, 'guardian-schema');
  out = mustReplace(out, "  const token = u.searchParams.get('token') || '';",
    `  const actionBearer = String(req.headers.authorization || '');
  const token = actionBearer.startsWith('Bearer ') ? actionBearer.slice(7).trim() : (u.searchParams.get('token') || '');`,
    'guardian-action-header');
  // /mcp 入口验权：仅 tools/call 需授权；initialize/ping/tools/list 正常握手。
  out = mustReplace(out,
    "      const out = await handleMcpRpc(obj, tokenOK);",
    `      const mcpMethod = obj && obj.method;
      let authZ = { ok: true, expectedOwner: null };
      if (mcpMethod === 'tools/call') {
        if (!tokenOK) {
          send(401, { jsonrpc:'2.0', id:obj.id, error:{code:-32001,message:'Unauthorized'} }); return;
        }
        const mcpTool = obj && obj.params && obj.params.name;
        const mcpRead = ['recovery_status', 'release_task_query', 'gateway_upgrade_status', 'gateway_upgrade_version'].includes(mcpTool);
        authZ = authorityGate((obj && obj.params && obj.params.arguments) || {}, currentFreeze(FREEZE_FILE), mcpRead ? 'read' : writeCapability(mcpTool));
      }
      if (!authZ.ok) {
        glog({ action: 'guardian.authority.denied', ok: false, code: authZ.code });
        send(401, { jsonrpc: '2.0', id: (obj && obj.id) || null, error: { code: -32001, message: 'Unauthorized: ' + authZ.code } });
        return;
      }
      const out = await handleMcpRpc(obj, tokenOK, authZ);`,
    'guardian-mcp');
  out = mustReplace(out,
    "async function handleMcpRpc(obj, tokenOK) {",
    "async function handleMcpRpc(obj, tokenOK, authZ) {",
    'guardian-mcp-signature');
  out = mustReplace(out,
    "    const args = p.arguments || {};",
    `    const args = p.arguments || {};
    // 服务端认证身份决定停写锁归属：删除客户端自带 owner，禁止客户端覆盖
    if (authZ && authZ.expectedOwner) {
      glog({action:'guardian.authority.accepted',ok:true,operatorId:authZ.operatorId,authorizationId:authZ.id,owner:authZ.expectedOwner});
      args.__owner = authZ.expectedOwner;
      try { delete args.owner; } catch (e) {}
    }`,
    'guardian-mcp-args');
  // /action 入口验权：body 解析后、confirm 校验前
  out = mustReplace(out,
    "    // v1.9.0 纵深防御：/action 层统一校验受控写 confirm（不依赖各 action 自觉）。",
    `    const actionCap = ['status','task_query','probe','su_status','su_version'].includes(action) ? 'read' : writeCapability(action);
    const authZ = authorityGate(args, currentFreeze(FREEZE_FILE), actionCap);
    if (!authZ.ok) {
      glog({ action: 'guardian.authority.denied', ok: false, code: authZ.code });
      send(401, { ok: false, error: 'Unauthorized: ' + authZ.code }); return;
    }
    // 写权限唯一化：停写锁 owner 完全由后台认证身份决定，删除客户端自带 owner，禁止覆盖。
    glog({action:'guardian.authority.accepted',ok:true,operatorId:authZ.operatorId,authorizationId:authZ.id,owner:authZ.expectedOwner});
    if (authZ.expectedOwner) args.__owner = authZ.expectedOwner;
    try { delete args.owner; } catch (e) {}
    // v1.9.0 纵深防御：/action 层统一校验受控写 confirm（不依赖各 action 自觉）。`,
    'guardian-action');
  // freeze 停写锁 owner 只取服务端注入的 __owner，绝不读取客户端 owner
  out = mustReplace(out,
    "    return txEngine.freezeWrite({ active: a && a.active, reason: a && a.reason || 'guardian' });",
    `    if (!a || !a.__owner) return { ok: false, error: 'OWNER_BINDING_REQUIRED: 停写锁归属必须由后台认证身份决定' };
    return txEngine.freezeWrite({ active: a && a.active, reason: a && a.reason || 'guardian', owner: a.__owner });`,
    'guardian-freeze-owner');
  // Re-authorize under the lock on both Guardian transports. Never pass the
  // operator credential into the business action, audit detail or a child.
  out = mustReplace(out,'const ACTIONS = {',`
async function dispatchAuthorizedAction(action, args) {
  const read = ['status','task_query','probe','su_status','su_version'].includes(action);
  const invoke = async () => {
    const verified = authorityGate(args, currentFreeze(FREEZE_FILE),read ? 'read' : writeCapability(action));
    if (!verified.ok) return {ok:false,error:verified.code};
    const safe = {...args,__owner:verified.expectedOwner};
    delete safe.owner;
    delete safe.operatorTicket;
    return ACTIONS[action](safe);
  };
  if (read) return invoke();
  return operatorAuthority.withWriter(path.dirname(FREEZE_FILE),invoke);
}
const ACTIONS = {`, 'guardian-dispatch');
  out = mustReplace(out, 'const r = await ACTIONS[action](args);',
    'const r = await dispatchAuthorizedAction(action,args);','guardian-rpc-lock');
  out = mustReplace(out, 'send(200, await ACTIONS[action](args))',
    'send(200, await dispatchAuthorizedAction(action,args))','guardian-action-lock');
  // The historical manual restart used the process name alone. Scope it to
  // this installation and do not propagate Guardian secrets to the shell.
  out = mustReplace(out,'[ "$c" = "node server.js " ] && kill',
    '[ "$c" = "node server.js " ] && [ "$(readlink "$p/cwd")" = "$GUARD_TARGET" ] && kill',
    'guardian-manual-cwd');
  out = mustReplace(out, "function spawnStart(reason) {",
    `function businessEnvironment() {
  const childEnv = {...process.env};
  for (const key of Object.keys(childEnv)) {
    if (/^FAYO_(GUARDIAN|AUTHORITY|ADMIN|OWNER|BACKUP|PRIVATE|STABLE)/.test(key)) delete childEnv[key];
  }
  return childEnv;
}
function spawnStart(reason) {
  if (process.env.V6_ISOLATED_BOOT_SMOKE === '1') return {ok:false,error:'ISOLATED_MANUAL_START_DISABLED'};
  if (!/^[/A-Za-z0-9_.-]+$/.test(TARGET)) return {ok:false,error:'TARGET_PATH_INVALID'};`,
    'guardian-manual-env');
  out = mustReplace(out, "stdio: 'ignore', cwd: '/workspace'",
    "stdio: 'ignore', cwd: TARGET, env: {...businessEnvironment(), GUARD_TARGET:fs.realpathSync(TARGET)}",
    'guardian-manual-target');
  // A watchdog must never fall back to the manual kill-and-restart script.
  // The child keeps fd 3 until it exits, including across Guardian restarts.
  out = mustReplace(out, 'let failCount = 0;', `
function guardedWatchdogStart() {
  const tx = path.dirname(FREEZE_FILE);
  const fds = [];
  try {
    const txFd = fs.openSync(tx, fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
    fds.push(txFd);
    const locked = fd => require('child_process').spawnSync('/usr/bin/flock',['-n','3'],
        {stdio:['ignore','ignore','ignore',fd],env:{}}).status === 0;
    if (!locked(txFd)) return;
    const guard = fs.openSync(path.join(tx,'watchdog.guard'),
      fs.constants.O_RDWR | fs.constants.O_NOFOLLOW | fs.constants.O_CREAT,0o600);
    fds.push(guard);
    if (!fs.fstatSync(guard).isFile() || !locked(guard)) return;
    const freeze = currentFreeze(FREEZE_FILE);
    if (freeze.unreadable || freeze.active || findServerPids().length) return;
    const isolated = process.env.V6_ISOLATED_BOOT_SMOKE === '1';
    const childEnv = businessEnvironment();
    Object.assign(childEnv,{TZ:'Asia/Shanghai', PORT:'3000', QD_CLOUD:'1',
      QD_PUBLIC_URL:'https://adb726a2f6b5fc66c.app.workbuddy.host'});
    if (isolated) {
      const port = Number(process.env.FAYO_DR_LOOPBACK_PORT);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) return;
      Object.assign(childEnv,{HOST:'127.0.0.1',PORT:String(port),QD_CLOUD:'0',QD_PUBLIC_URL:''});
    }
    const log = fs.openSync(path.join(TARGET,'data','server-stdout.log'),
        fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_APPEND|fs.constants.O_NOFOLLOW,0o600);
    fds.push(log);
    const child = spawn(process.execPath,['server.js'],{cwd:TARGET,argv0:'node',env:childEnv,
      detached:true,stdio:['ignore',log,log,guard]});
    child.on('error',()=>glog({action:'guardian.watchdog.spawn',ok:false}));
    child.unref();
    glog({action:'guardian.watchdog.scheduled',ok:true,pid:child.pid});
  } catch (e) {
    glog({action:'guardian.watchdog.blocked',ok:false,code:e.code||'FAILED'});
  } finally { for (const fd of fds) fs.closeSync(fd); }
}
let failCount = 0;`, 'guardian-watchdog-launch');
  out = mustReplace(out, "          spawnStart('watchdog:auto');",
    '          guardedWatchdogStart();', 'guardian-watchdog-call');
  out = mustReplace(out, "    if (recovering) return;",
    `    const freeze = currentFreeze(FREEZE_FILE);
    if (recovering || freeze.unreadable || freeze.active) { failCount = 0; return; }`,
    'guardian-watchdog-freeze');
  out = mustReplace(out, "      let cmd = '';",
    `      try { if (fs.realpathSync('/proc/'+d+'/cwd') !== fs.realpathSync(TARGET)) continue; }
      catch { continue; }
      let cmd = '';`, 'guardian-process-scope');
  return out;
}

function patchGuardianProxySource(src) {
  return mustReplace(src,
    "const PRIV = path.join(A, 'deploy-gateway-poc', 'private');",
    "const PRIV = process.env.FAYO_PRIVATE_DIR || path.join(A, 'deploy-gateway-poc', 'private');",
    'guardian-proxy-priv-config');
}

/** gateway.js /deploy 二次验权：仅静态 token 无法绕过独立授权。 */
function patchGatewaySource(src) {
  let out = src;
  out = mustReplace(out, "function json(res, code, obj) {", AUTH_LOADER + "\nfunction json(res, code, obj) {", 'gateway-loader');
  out = mustReplace(out,
    `    if (!tokenOK(req)) {
      audit.append({ actor: 'unknown', action: 'deploy.rejected.auth', ok: false, detail: 'token 无效' });
      return json(res, 401, { ok: false, error: '认证失败' });
    }`,
    `    if (!tokenOK(req)) {
      audit.append({ actor: 'unknown', action: 'deploy.rejected.auth', ok: false, detail: 'token 无效' });
      return json(res, 401, { ok: false, error: '认证失败' });
    }
    const authZ = authorityGate({
      operatorTicket: req.headers['x-operator-ticket'] || '',
      operatorId: req.headers['x-operator-id'] || '',
      taskId: req.headers['x-operator-task'] || '',
    }, currentFreeze(path.join(targetDir, 'deploy-gateway', 'tx', 'freeze.flag')), 'deploy');
    if (!authZ.ok) {
      audit.append({ actor: 'authority', action: 'deploy.rejected.authority', ok: false, detail: { code: authZ.code } });
      return json(res, 401, { ok: false, error: 'Unauthorized: ' + authZ.code });
    }
    req.operatorActor = authZ.id + '@' + authZ.operatorId;`,
    'gateway-deploy-authority');
  return out;
}

const LEGACY_ARTIFACT = '/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1d79-3504961fa000';
const STABLE_ROOT_EXPR = "(function(){const r=process.env.FAYO_STABLE_ROOT || '/workspace/.fayo-private';if(r.startsWith('/tmp/')||r.includes('codebuddy/artifact/'))throw new Error('FAYO_STABLE_ROOT_MUST_BE_STABLE');return r;})()";

/** 消除网关对会话临时 artifact 目录的全部依赖：持久根默认 + 临时目录 fail-closed。 */
function patchStablePaths(src) {
  let out = String(src);
  out = out.split("const A = '" + LEGACY_ARTIFACT + "';")
    .join("const A = " + STABLE_ROOT_EXPR + ";");
  out = out.split("'" + LEGACY_ARTIFACT + "/repo-full/V6_BO'")
    .join(STABLE_ROOT_EXPR + " + '/repo-full/V6_BO'");
  out = out.split("'" + LEGACY_ARTIFACT + "/dev_sha_cache.json'")
    .join(STABLE_ROOT_EXPR + " + '/dev_sha_cache.json'");
  return out;
}

module.exports = { patchMcpSource, patchGuardianSource, patchGuardianProxySource, patchGatewaySource, patchStablePaths, LEGACY_ARTIFACT, STABLE_ROOT_EXPR };

if (require.main === module) {
  console.log(JSON.stringify({ ok: true, note: '补丁库；隔离测试与受控窗口通过 patchMcpSource/patchGuardianSource 应用到真实源码' }, null, 2));
}

// 隔离服务端请求处理层（框架无关）：把真实身份/权限/写入回读串成完整闭环。
// 主工程集成时把其 HTTP 框架的 req 适配为 { method, url, headers, body } 传入，
// 把返回 { status, body } 写回响应即可；本模块不监听端口、不碰生产配置。
//
// 判定顺序（默认拒绝）：
//   1. 身份：Authorization Bearer token 验签+过期+服务端会话，失败 401。
//   2. 权限：permissionFor(服务端会话角色, method, route) 白名单，失败 403。
//      前端自报 role（x-role 头 / body.role / query.role）永不参与判定。
//   3. 处理器存在性：白名单内但未注册处理器 -> 501 如实，不造假成功。
//   4. GET 调只读处理器，结果脱敏；业务拒绝（ok:false/error 等）映射 422。
//      POST 走写入执行器（规格校验+幂等+回读核对），状态码随执行器终态。
// 错误响应只回 { ok:false, error:<机器码> }，不回显正文/token/堆栈。

import { businessRejection } from '../public/nova/muse-wiring-runtime.mjs';
import { redactText, stripSensitive } from '../public/nova/muse-wiring-sensitive.mjs';
import { validateEnvelope } from '../public/nova/muse-wiring-envelope.mjs';

const MAX_BODY_BYTES = 256 * 1024;

export function createServerHandler({
  auth,
  writeExecutor,
  readHandlers = {},
  writeHandlers = {},
  logger = null,
} = {}) {
  if (!auth || typeof auth.authenticateAndAuthorize !== 'function') {
    throw new Error('server-handler: 必须注入 createServerAuth 实例');
  }
  if (!writeExecutor || typeof writeExecutor.execute !== 'function') {
    throw new Error('server-handler: 必须注入 createWriteExecutor 实例');
  }

  const log = (event, fields) => {
    if (typeof logger !== 'function') return;
    try { logger(redactText(JSON.stringify({ event, ...fields }))); } catch { /* 日志失败不影响判定 */ }
  };

  const fail = (status, error, extra = {}) => ({ status, body: { ok: false, error, ...extra } });

  async function handle(input = {}) {
    try { return await handleInner(input ?? {}); }
    catch { return fail(400, 'bad-request'); }
  }
  async function handleInner({ method, url, headers = {}, body } = {}) {
    headers = headers && typeof headers === 'object' ? headers : {};
    const m = String(method ?? '').trim().toUpperCase();
    let path;
    let query = {};
    try {
      const u = new URL(String(url ?? ''), 'http://internal.invalid');
      path = u.pathname;
      query = Object.fromEntries(u.searchParams.entries());
    } catch {
      return fail(400, 'bad-url');
    }
    // 路径规范化攻击面：编码斜杠/反斜杠/点段一律拒绝，不做「聪明」归一化后放行。
    if (!path.startsWith('/api/') || path.includes('\\') || path.includes('//') ||
        path.split('/').includes('..') || path.split('/').includes('.')) {
      return fail(404, 'unknown-route');
    }
    if (m !== 'GET' && m !== 'POST') return fail(405, 'method-not-allowed');

    const gate = auth.authenticateAndAuthorize({
      headers, method: m, route: path,
      claimedRole: headers['x-role'] ?? headers['X-Role'] ?? query.role,
    });
    if (!gate.ok) {
      log('request.denied', { method: m, route: path, status: gate.status, reason: gate.reason });
      return fail(gate.status, gate.status === 401 ? 'unauthorized' : 'forbidden', { reason: gate.reason });
    }
    const session = gate.session;

    if (m === 'GET') {
      const handler = readHandlers[path];
      if (typeof handler !== 'function') return fail(501, 'handler-not-registered', { route: path });
      let result;
      try {
        result = await handler({ session, query, route: path });
      } catch (err) {
        log('request.error', { method: m, route: path });
        return fail(500, 'internal-error', { reason: redactText((err && err.message) || err) });
      }
      if (!result || typeof result !== 'object' || Array.isArray(result))
        return fail(502, 'invalid-result');
      const clean = stripSensitive(result);
      const env = validateEnvelope(result);
      if (!env.ok) {
        return env.state === 'rejected'
          ? { status: 422, body: isObject(clean) ? clean : { ok: false, error: 'business-rejected' } }
          : fail(502, 'invalid-result', { reason: env.reason });
      }
      return { status: 200, body: clean };
    }

    // POST 写入
    const spec = writeHandlers[path];
    if (!spec || typeof spec.apply !== 'function') {
      return fail(501, 'handler-not-registered', { route: path });
    }
    if (body != null && (typeof body !== 'object' || Array.isArray(body))) {
      return fail(400, 'body-must-be-object');
    }
    let bodyBytes = 0;
    try { bodyBytes = Buffer.byteLength(JSON.stringify(body ?? {}), 'utf8'); } catch { return fail(400, 'bad-body'); }
    if (bodyBytes > MAX_BODY_BYTES) return fail(413, 'body-too-large');

    const headerKey = headers['x-idempotency-key'] ?? headers['X-Idempotency-Key'];
    // 头/体幂等键不一致拒绝（防代理/客户端口径分叉导致去重失效）
    if (headerKey != null && body?.idempotencyKey != null &&
        headerKey !== body.idempotencyKey)
      return fail(400, 'idempotency-key-mismatch');
    const idempotencyKey = headerKey ?? body?.idempotencyKey;
    const outcome = await writeExecutor.execute({
      session, sessionAuthority: auth.sessionAuthority, route: path, body: body ?? {}, idempotencyKey,
      apply: spec.apply, readback: spec.readback, verify: spec.verify,
    });
    const recheck = auth.authenticateAndAuthorize({ headers, method: m, route: path });
    if (!recheck.ok)
      return fail(403, 'session-revoked-mid-write', { reason: recheck.reason, state: 'unknown' });
    const { status, ...rest } = outcome;
    return { status: status ?? (outcome.ok ? 200 : 400), body: stripSensitive(rest) };
  }

  return { handle };
}

const isObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

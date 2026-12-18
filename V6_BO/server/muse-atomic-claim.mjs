// 跨进程原子占键（架构收敛第二/三轮）：
// 发布走「写完整临时文件 → link() 原子占位」，不存在空文件窗口；
// 损坏/空占位按 mtime 宽限期回收（不立即偷），过期占位回收；
// 第三轮：claim/reclaim/release/renew 全部进 per-key 互斥临界区
// （mkdir 原子锁目录，消除 check-then-act 竞态），续租 renew() 延长
// expiresAt 并推进 fencing 代次 gen，回收者 gen+1，下游可用
// fencingToken 拒绝旧持有人。占位文件 0600、元数据大小上限、
// expiresAt 远期伪造按损坏处理（宽限后回收）。
import { open, readFile, rename, unlink, mkdir, link, stat, rmdir } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';

const fileFor = (dir, key) =>
  join(dir, createHash('sha256').update(String(key).normalize('NFC')).digest('hex') + '.claim');
const MAX_META_BYTES = 4096;
const MUTEX_STALE_MS = 10_000;
const MUTEX_WAIT_MS = 5_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MAX_TTL_MS = 7 * 24 * 3600_000;
const MIN_TTL_MS = 1_000; // 下限：低于 executor 续租地板/互斥开销会被误偷
const CLOCK_SKEW_MS = 60_000;
export function createAtomicClaimStore({ dir, ttlMs = 30_000, graceMs = 5_000, now = () => Date.now() } = {}) {
  if (!dir || typeof dir !== 'string') throw new Error('atomic-claim: dir 必填');
  if (!Number.isFinite(ttlMs) || ttlMs < MIN_TTL_MS || ttlMs > MAX_TTL_MS)
    throw new Error(`atomic-claim: ttlMs 必须在 [${MIN_TTL_MS}, ${MAX_TTL_MS}] 内`);
  if (!Number.isFinite(graceMs) || graceMs < 0 || graceMs > 5 * 60_000)
    throw new Error('atomic-claim: graceMs 必须在 [0, 300000] 内');

  async function publish(file, meta) {
    const tmp = `${file}.tmp-${meta.token}`;
    const fh = await open(tmp, 'wx', 0o600);
    try { await fh.writeFile(JSON.stringify(meta)); await fh.sync(); }
    finally { await fh.close(); }
    try { await link(tmp, file); return true; }
    catch (e) { if (e?.code === 'EEXIST') return false; throw e; }
    finally { await unlink(tmp).catch(() => {}); }
  }

  async function readMeta(file) {
    try {
      const st = await stat(file);
      if (st.size > MAX_META_BYTES) return { corrupt: true, mtimeMs: st.mtimeMs };
      const meta = JSON.parse(await readFile(file, 'utf8'));
      return { meta, mtimeMs: st.mtimeMs };
    } catch (e) {
      if (e?.code === 'ENOENT') return null;
      try { const st = await stat(file); return { corrupt: true, mtimeMs: st.mtimeMs }; }
      catch { return null; }
    }
  }

  // per-key 互斥：mkdir 原子抢锁；陈旧锁（持有人崩溃）rename 抢回收，
  // 只有一个回收者能 rename 成功。临界区仅文件元数据操作，远短于陈旧阈值。
  async function withMutex(file, fn) {
    const lockDir = `${file}.lockdir`;
    const deadline = Date.now() + MUTEX_WAIT_MS;
    for (;;) {
      try { await mkdir(lockDir); break; }
      catch (e) {
        if (e?.code !== 'EEXIST') throw e;
        let stale = false;
        try {
          const st = await stat(lockDir);
          stale = Date.now() - st.mtimeMs > MUTEX_STALE_MS;
        } catch { continue; }
        if (stale) {
          const grave = `${lockDir}.grave-${randomBytes(8).toString('hex')}`;
          try { await rename(lockDir, grave); await rmdir(grave).catch(() => {}); continue; }
          catch { /* 别人已回收，继续等 */ }
        }
        if (Date.now() > deadline) throw new Error('atomic-claim: mutex timeout');
        await sleep(5);
      }
    }
    try { return await fn(); }
    finally { await rmdir(lockDir).catch(() => {}); }
  }

  async function claim(key) {
    await mkdir(dir, { recursive: true });
    const file = fileFor(dir, key);
    return withMutex(file, async () => {
      const token = randomBytes(16).toString('hex');
      const existing = await readMeta(file);
      if (!existing) {
        const meta = { token, pid: process.pid, at: now(), gen: 1, epoch: 0,
          ttlMs, expiresAt: now() + ttlMs };
        if (await publish(file, meta)) return held(file, token, meta);
        return { ok: false, reason: 'held-unknown' };
      }
      const m = existing.meta;
      const t = now();
      // 元数据规整性：token/ttl/at/expires 任一越界即损坏（ttl 超 7d、
      // at 在未来超时钟容差、expires 超 at+ttl 均不认），损坏走宽限回收；
      // at 远期未来（>7d，合法持有人不可能）属毒化，立即回收不占宽限。
      const metaTtl = m && Number.isFinite(m.ttlMs) && m.ttlMs >= MIN_TTL_MS &&
        m.ttlMs <= MAX_TTL_MS ? m.ttlMs : null;
      const sane = m && typeof m.token === 'string' && m.token.length >= 1 &&
        metaTtl != null && Number.isFinite(m.at) && Number.isFinite(m.expiresAt) &&
        m.at <= t + CLOCK_SKEW_MS && m.expiresAt > m.at &&
        m.expiresAt <= m.at + metaTtl + CLOCK_SKEW_MS &&
        m.expiresAt <= t + MAX_TTL_MS + CLOCK_SKEW_MS;
      if (sane && m.expiresAt > t)
        return { ok: false, reason: 'held' };
      const farFuturePoison = m && Number.isFinite(m.at) && m.at > t + MAX_TTL_MS;
      if (!sane && !farFuturePoison && t - existing.mtimeMs < graceMs)
        return { ok: false, reason: 'held-unknown' }; // 损坏/伪造占位宽限期内不偷
      // 临界区内回收+发布：无 check-then-act 窗口，fencing 代次推进。
      // gen 耗尽且已过期/损坏可回收：epoch+1、gen 复位 1，fencingToken
      // 带 epoch 前缀与旧持有人区分，不再永久 gen-exhausted 毒化该键；
      // 未过期耗尽占位上面已按 held 返回，不偷。
      const exhausted = Number.isSafeInteger(m?.gen) &&
        m.gen >= Number.MAX_SAFE_INTEGER;
      const epoch = (Number.isSafeInteger(m?.epoch) && m.epoch >= 0 ? m.epoch : 0) +
        (exhausted ? 1 : 0);
      const gen = exhausted ? 1
        : (Number.isSafeInteger(m?.gen) && m.gen >= 0 ? m.gen : 0) + 1;
      await unlink(file).catch(() => {});
      const meta = { token, pid: process.pid, at: t, gen, epoch, ttlMs,
        expiresAt: t + ttlMs };
      if (await publish(file, meta)) return held(file, token, meta);
      return { ok: false, reason: 'held-unknown' };
    });
  }

  function held(file, token, meta) {
    let gen = meta.gen;
    let epoch = Number.isSafeInteger(meta.epoch) ? meta.epoch : 0;
    let expiresAt = meta.expiresAt;
    const fence = () => (epoch > 0 ? `${epoch}-${gen}` : gen);
    return {
      ok: true, token,
      get gen() { return gen; },
      get epoch() { return epoch; },
      get fencingToken() { return fence(); },
      get expiresAt() { return expiresAt; },
      async renew() {
        return withMutex(file, async () => {
          const cur = await readMeta(file);
          if (cur?.meta?.token !== token) return { ok: false, reason: 'not-holder' };
          if (!(cur.meta.expiresAt > now())) return { ok: false, reason: 'expired' }; // 过期不复活
          const exhausted = Number.isSafeInteger(cur.meta.gen) &&
            cur.meta.gen >= Number.MAX_SAFE_INTEGER;
          const nextEpoch = (Number.isSafeInteger(cur.meta.epoch) ? cur.meta.epoch : epoch) +
            (exhausted ? 1 : 0);
          const nextGen = exhausted ? 1
            : (Number.isSafeInteger(cur.meta.gen) ? cur.meta.gen : gen) + 1;
          // renew 同步推进 at：否则 expiresAt-at 超过 ttl+容差会被他人判损坏偷键
          const next = { ...cur.meta, ttlMs, at: now(), gen: nextGen,
            epoch: nextEpoch, expiresAt: now() + ttlMs };
          const tmp = `${file}.tmp-${token}-renew`;
          const fh = await open(tmp, 'wx', 0o600).catch(async (e) => {
            if (e?.code === 'EEXIST') { await unlink(tmp).catch(() => {}); return open(tmp, 'wx', 0o600); }
            throw e;
          });
          try { await fh.writeFile(JSON.stringify(next)); await fh.sync(); }
          finally { await fh.close(); }
          await rename(tmp, file);
          gen = next.gen; epoch = next.epoch; expiresAt = next.expiresAt;
          return { ok: true, gen, epoch, fencingToken: fence(), expiresAt };
        });
      },
      async release() {
        return withMutex(file, async () => {
          const cur = await readMeta(file);
          if (cur?.meta?.token !== token) return false;
          await unlink(file).catch(() => {});
          return true;
        });
      },
    };
  }

  return { claim };
}

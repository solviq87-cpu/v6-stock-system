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

export function createAtomicClaimStore({ dir, ttlMs = 30_000, graceMs = 5_000, now = () => Date.now() } = {}) {
  if (!dir || typeof dir !== 'string') throw new Error('atomic-claim: dir 必填');
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new Error('atomic-claim: ttlMs 必须为正数');
  if (!Number.isFinite(graceMs) || graceMs < 0) throw new Error('atomic-claim: graceMs 必须为非负数');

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
        const meta = { token, pid: process.pid, at: now(), gen: 1, ttlMs, expiresAt: now() + ttlMs };
        if (await publish(file, meta)) return held(file, token, meta);
        return { ok: false, reason: 'held-unknown' };
      }
      const m = existing.meta;
      const metaTtl = m && Number.isFinite(m.ttlMs) && m.ttlMs > 0 && m.ttlMs <= 7 * 24 * 3600_000
        ? m.ttlMs : null;
      const saneExpiry = m && Number.isFinite(m.expiresAt) && Number.isFinite(m.at) &&
        m.expiresAt > m.at &&
        m.expiresAt <= m.at + (metaTtl ?? 24 * 3600_000) + 60_000;
      if (saneExpiry && m.expiresAt > now())
        return { ok: false, reason: 'held' };
      if (!saneExpiry && now() - existing.mtimeMs < graceMs)
        return { ok: false, reason: 'held-unknown' }; // 损坏/伪造占位宽限期内不偷
      // 临界区内回收+发布：无 check-then-act 窗口，fencing 代次推进
      if (Number.isSafeInteger(m?.gen) && m.gen >= Number.MAX_SAFE_INTEGER)
        return { ok: false, reason: 'gen-exhausted' }; // fencing 代次耗尽 fail-closed，不回退
      const gen = (Number.isSafeInteger(m?.gen) ? m.gen : 0) + 1;
      await unlink(file).catch(() => {});
      const meta = { token, pid: process.pid, at: now(), gen, ttlMs, expiresAt: now() + ttlMs };
      if (await publish(file, meta)) return held(file, token, meta);
      return { ok: false, reason: 'held-unknown' };
    });
  }

  function held(file, token, meta) {
    let gen = meta.gen;
    let expiresAt = meta.expiresAt;
    return {
      ok: true, token,
      get gen() { return gen; },
      get fencingToken() { return gen; },
      get expiresAt() { return expiresAt; },
      async renew() {
        return withMutex(file, async () => {
          const cur = await readMeta(file);
          if (cur?.meta?.token !== token) return { ok: false, reason: 'not-holder' };
          if (!(cur.meta.expiresAt > now())) return { ok: false, reason: 'expired' }; // 过期不复活
          if (Number.isSafeInteger(cur.meta.gen) && cur.meta.gen >= Number.MAX_SAFE_INTEGER)
            return { ok: false, reason: 'gen-exhausted' };
          const next = { ...cur.meta, ttlMs, gen: (Number.isSafeInteger(cur.meta.gen) ? cur.meta.gen : gen) + 1,
            expiresAt: now() + ttlMs };
          const tmp = `${file}.tmp-${token}-renew`;
          const fh = await open(tmp, 'wx', 0o600).catch(async (e) => {
            if (e?.code === 'EEXIST') { await unlink(tmp).catch(() => {}); return open(tmp, 'wx', 0o600); }
            throw e;
          });
          try { await fh.writeFile(JSON.stringify(next)); await fh.sync(); }
          finally { await fh.close(); }
          await rename(tmp, file);
          gen = next.gen; expiresAt = next.expiresAt;
          return { ok: true, gen, fencingToken: gen, expiresAt };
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

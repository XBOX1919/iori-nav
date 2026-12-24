import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureSiteCategoryTable } from '../functions/lib/site-categories.js';

// 建表函数带模块级缓存（一个 isolate 只建一次），所以这几种情形必须放在同一个
// 用例里按顺序验证：先失败 → 再失败 → 再成功 → 再调用，顺序变了就测不出来。
function createEnv({ failing = false, withBatch = false } = {}) {
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        sql,
        async run() {
          calls.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
          if (failing) throw new Error('boom');
        },
      };
    },
  };
  if (withBatch) {
    db.batch = async statements => {
      for (const statement of statements) await statement.run();
    };
  }
  return { env: { NAV_DB: db }, calls };
}

test('建表失败只告警一次且不缓存为完成，下次请求重试并在无 batch 时逐条执行', async () => {
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));

  try {
    // 1) 失败：不能把异常抛给调用方，也不能把"已建表"缓存下来
    const broken = createEnv({ failing: true });
    await assert.doesNotReject(() => ensureSiteCategoryTable(broken.env));
    assert.ok(broken.calls.length > 0, '失败前应当真的尝试过建表');
    assert.equal(warnings.length, 1, '首次失败应当告警');

    // 2) 再失败：日志只报一次，避免每个请求刷屏
    const brokenAgain = createEnv({ failing: true });
    await ensureSiteCategoryTable(brokenAgain.env);
    assert.equal(warnings.length, 1, '重复失败不应重复告警');

    // 3) 恢复：因为没有缓存失败，这次必须真的重新建表
    const healthy = createEnv();
    await ensureSiteCategoryTable(healthy.env);
    assert.deepEqual(healthy.calls, ['CREATE TABLE IF', 'CREATE INDEX IF', 'INSERT OR IGNORE'],
      '没有 batch 时应逐条执行建表、建索引与回填');

    // 4) 成功之后才缓存：再调用不再重复执行
    const cached = createEnv();
    await ensureSiteCategoryTable(cached.env);
    assert.deepEqual(cached.calls, [], '建表成功后不应每次请求都重跑');
  } finally {
    console.warn = originalWarn;
  }
});

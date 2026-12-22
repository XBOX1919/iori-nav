import test from 'node:test';
import assert from 'node:assert/strict';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  buildSessionValue,
  computeCredentialFingerprint,
  derivePasswordBytes,
  hasAdminCredentials,
  parsePasswordHash,
  readAdminCredentials,
  readSessionFingerprint,
} from '../functions/lib/admin-credential.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function createKv(initialEntries = {}) {
  const store = new Map(Object.entries(initialEntries));
  return {
    store,
    async get(key) { return store.get(key) ?? null; },
    async put(key, value) { store.set(key, value); },
    async delete(key) { store.delete(key); },
  };
}

test('凭据解析沿用 KV 覆盖环境变量', async () => {
  const kv = createKv({ admin_username: 'kv-user', admin_password: 'kv-pass' });
  const credentials = await readAdminCredentials({
    NAV_AUTH: kv,
    ADMIN_USERNAME: 'env-user',
    ADMIN_PASSWORD: 'env-pass',
  });

  assert.equal(credentials.username, 'kv-user');
  assert.equal(credentials.password, 'kv-pass');
  assert.equal(credentials.passwordHash, '');
  assert.equal(hasAdminCredentials(credentials), true);
});

test('没有 NAV_AUTH 时只回退环境变量且不抛错', async () => {
  const credentials = await readAdminCredentials({ ADMIN_USERNAME: ' admin ', ADMIN_PASSWORD: 'pass' });
  assert.deepEqual(credentials, { username: 'admin', password: 'pass', passwordHash: '' });
});

test('配了摘要时 hasAdminCredentials 不再要求明文', async () => {
  const credentials = await readAdminCredentials({
    NAV_AUTH: createKv({ admin_username: 'admin', admin_password_hash: 'pbkdf2-sha256$10000$c2FsdHNhbHQ=$AAAA' }),
  });

  assert.equal(credentials.password, '');
  assert.equal(hasAdminCredentials(credentials), true);
});

test('parsePasswordHash 接受脚本生成的格式，拒绝被改坏的写法', () => {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync('pass', salt, 10000, 32, 'sha256');
  const valid = `pbkdf2-sha256$10000$${salt.toString('base64')}$${hash.toString('base64')}`;

  const parsed = parsePasswordHash(valid);
  assert.ok(parsed);
  assert.equal(parsed.iterations, 10000);
  assert.equal(parsed.hash.byteLength, 32);

  assert.equal(parsePasswordHash(''), null);
  assert.equal(parsePasswordHash('plain-password'), null);
  assert.equal(parsePasswordHash('bcrypt$10000$aaaa$bbbb'), null);
  // 迭代次数过低 / 过高都要拒绝，避免退化或 CPU 黑洞
  assert.equal(parsePasswordHash(`pbkdf2-sha256$1$${salt.toString('base64')}$${hash.toString('base64')}`), null);
  assert.equal(parsePasswordHash(`pbkdf2-sha256$9999999$${salt.toString('base64')}$${hash.toString('base64')}`), null);
  // 摘要长度不对（例如被截断）也要拒绝
  assert.equal(parsePasswordHash(`pbkdf2-sha256$10000$${salt.toString('base64')}$AAAA`), null);
});

test('derivePasswordBytes 与 scripts/hash-admin-password.js 的产物一致', async () => {
  const output = execFileSync(
    process.execPath,
    [path.join(ROOT, 'scripts', 'hash-admin-password.js'), 'a-strong-password-42!', '--iterations', '10000'],
    { encoding: 'utf8' }
  );
  const stored = output.split('\n').map(line => line.trim())
    .find(line => line.startsWith('pbkdf2-sha256$'));
  assert.ok(stored, `脚本没有输出摘要串：\n${output}`);

  const parsed = parsePasswordHash(stored);
  const derived = await derivePasswordBytes('a-strong-password-42!', parsed);
  assert.deepEqual(Buffer.from(derived), Buffer.from(parsed.hash));

  const wrong = await derivePasswordBytes('a-strong-password-43!', parsed);
  assert.notDeepEqual(Buffer.from(wrong), Buffer.from(parsed.hash));
});

test('凭据指纹随密码变化，与签发时间无关', async () => {
  const base = { username: 'admin', password: 'old-pass', passwordHash: '' };
  const same = await computeCredentialFingerprint({ ...base });
  assert.equal(await computeCredentialFingerprint({ ...base }), same);
  assert.notEqual(await computeCredentialFingerprint({ ...base, password: 'new-pass' }), same);
  assert.notEqual(await computeCredentialFingerprint({ ...base, username: 'other' }), same);
  assert.notEqual(
    await computeCredentialFingerprint({ ...base, passwordHash: 'pbkdf2-sha256$10000$c2FsdA==$' + 'A'.repeat(43) + '=' }),
    same
  );
  assert.equal(same.length, 64);
});

test('readSessionFingerprint 只认新版会话值，旧格式返回 null', () => {
  const fingerprint = 'a'.repeat(64);
  assert.equal(readSessionFingerprint(buildSessionValue(fingerprint)), fingerprint);
  assert.equal(readSessionFingerprint('1735689600000'), null);
  assert.equal(readSessionFingerprint('not-json-at-all'), null);
  assert.equal(readSessionFingerprint('{"v":2,"fp":"' + fingerprint + '"}'), null);
  assert.equal(readSessionFingerprint('{"v":1,"fp":"short"}'), null);
  assert.equal(readSessionFingerprint(null), null);
});

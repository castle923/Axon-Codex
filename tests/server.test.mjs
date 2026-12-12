import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { once } from 'node:events';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { createAxon } from '../server.mjs';
import { parseImage } from '../lib/assistant.mjs';

// Never invoke a CLI or inspect a real account, even if validation later moves.
async function localServer(t) {
  const blocked = () => { throw new Error('Unexpected subprocess in isolated HTTP test'); };
  const spawn = t.mock.method(childProcess, 'spawn', blocked);
  const exec = t.mock.method(childProcess, 'execFile', blocked);
  syncBuiltinESMExports();
  const server = createAxon();
  t.after(async () => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    await new Promise(resolve => server.close(resolve));
    assert.equal(spawn.mock.callCount() + exec.mock.callCount(), 0);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  const origin = 'http://127.0.0.1:' + port;
  const send = (path, { method = 'GET', headers, body } = {}) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers, agent: false }, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', part => { data += part; });
      res.once('error', reject);
      res.once('end', () => resolve({ status: res.statusCode, headers: res.headers, data }));
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('Loopback request timed out')));
    req.end(body);
  });
  async function session() {
    const home = await send('/');
    assert.equal(home.status, 200, 'public/index.html must be available');
    assert.match(home.headers['content-type'], /^text\/html/);
    const [setCookie] = home.headers['set-cookie'] ?? [];
    assert.ok(setCookie?.includes('HttpOnly') && setCookie.includes('SameSite=Strict') && setCookie.includes('Path=/'));
    return { origin, cookie: setCookie.split(';')[0], 'sec-fetch-site': 'same-origin' };
  }
  return { send, session, origin };
}

test('loopback health and static modules carry isolation headers and never set a session', async t => {
  const { send } = await localServer(t);
  const ping = await send('/ping');
  assert.equal(ping.status, 200);
  assert.equal(JSON.parse(ping.data).service, 'axon-codex');
  assert.ok(!ping.headers['set-cookie']);
  const module = await send('/reels.js');
  assert.equal(module.status, 200);
  assert.match(module.headers['content-type'], /javascript/);
  assert.equal(module.headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal(module.headers['x-content-type-options'], 'nosniff');
  assert.match(module.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.ok(!module.headers['set-cookie']);
  assert.equal((await send('/server.mjs')).status, 404);
  assert.equal((await send('/reels.js', { method: 'POST' })).status, 405);
  assert.equal((await send('/ping', { headers: { host: 'localhost' } })).status, 403);
  assert.equal((await send('/ping', { headers: { origin: 'https://other.invalid' } })).status, 403);
});

test('API access requires session cookie, same-origin metadata and POST origin', async t => {
  const { send, session, origin } = await localServer(t);
  const valid = await session();
  const post = headers => send('/api/reels/probe', { method: 'POST', headers });
  for (const headers of [
    { origin }, { cookie: valid.cookie }, { ...valid, cookie: valid.cookie + '0' },
    { ...valid, origin: 'null' }, { ...valid, origin: 'https://other.invalid' },
    { ...valid, 'sec-fetch-site': 'cross-site' },
  ]) assert.equal((await post(headers)).status, 403);
  const empty = await post({ ...valid, cookie: 'theme=dark; ' + valid.cookie });
  assert.equal(empty.status, 400);
  assert.match(JSON.parse(empty.data).error, /비어/);
  assert.equal((await send('/api/unavailable', { headers: valid })).status, 404);
});

test('invalid questions, JSON, MIME types and image bodies stop before Codex', async t => {
  const { send, session } = await localServer(t);
  const headers = { ...await session(), 'content-type': 'application/json; charset=utf-8' };
  const invalid = [null, [], {}, { text: 1 }, { text: '  ' }, { text: 'x'.repeat(60001) },
    { text: '질문', image: {} }, { text: '질문', image: 'data:image/png;base64,ZmFrZQ==' }];
  for (const body of ['{', ...invalid.map(value => JSON.stringify(value))]) {
    const res = await send('/api/ask', { method: 'POST', headers, body });
    assert.equal(res.status, 400);
    assert.equal(typeof JSON.parse(res.data).error, 'string');
    assert.equal(res.headers['cache-control'], 'no-store');
  }
  const plain = await send('/api/ask', {
    method: 'POST', headers: { ...headers, 'content-type': 'text/plain' }, body: '{}',
  });
  assert.equal(plain.status, 400);
  assert.match(JSON.parse(plain.data).error, /JSON/);
});

test('parseImage accepts a PNG and rejects mismatched signatures and images over 3 MiB', () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  const prefix = 'data:image/png;base64,';
  const parsed = parseImage(prefix + png);
  assert.equal(parsed.ext, 'png');
  assert.deepEqual(parsed.bytes, Buffer.from(png, 'base64'));
  const tooLarge = Buffer.alloc(3 * 1024 * 1024 + 1);
  parsed.bytes.copy(tooLarge);
  for (const value of [null, 'image.png', 'data:image/svg+xml;base64,' + png,
    'data:image/jpeg;base64,' + png, prefix + 'AAAA', prefix + tooLarge.toString('base64')]) {
    assert.throws(() => parseImage(value));
  }
});

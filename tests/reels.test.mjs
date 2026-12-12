import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleReels } from '../lib/reels.mjs';

async function client(t) {
  const server = createServer((req, res) => handleReels(req, res, new URL(req.url, 'http://localhost')));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + '/api/reels/';
  return (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers, body });
}

test('reels reject invalid ranges, unsupported paths, non-video input and unsafe titles', async t => {
  const post = await client(t);
  for (const path of ['render?start=-1&end=1', 'render?start=0&end=91', 'render?start=3&end=3',
    'render?start=NaN&end=2', 'render?end=1&mode=file', 'render?end=1&mute=wrong']) {
    assert.equal((await post(path, '')).status, 400);
  }
  assert.equal((await post('render?end=2', 'x', { 'X-Reel-Title': '%00%0D' })).status, 400);
  assert.equal((await post('probe', '')).status, 400);
  assert.equal((await post('missing', 'x')).status, 404);
  assert.equal((await post('probe', '#EXTM3U\n#EXTINF:3,\nfile:unknown\n')).status, 422);
});

test('oversized bodies are rejected from the headers before upload', async t => {
  const server = createServer((req, res) => handleReels(req, res, new URL(req.url, 'http://localhost')));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const req = request({ host: '127.0.0.1', port: server.address().port, path: '/api/reels/probe',
    method: 'POST', headers: { 'Content-Length': 256 * 1024 ** 2 + 1 } });
  t.after(() => req.destroy());
  req.setTimeout(2_000, () => req.destroy(new Error('expected immediate rejection')));
  req.flushHeaders();
  const [res] = await once(req, 'response');
  res.resume();
  assert.equal(res.statusCode, 413);
});

test('local MP4 edit and download, Korean title, trim, crop, fit, mute and original ratio', async t => {
  const post = await client(t);
  const dir = await mkdtemp(join(tmpdir(), 'axon-test-reel-'));
  t.after(async () => {
    await Promise.allSettled(['sample.mp4', 'result.mp4', 'music.m4a', 'silent.webm'].map(file => unlink(join(dir, file))));
    await rmdir(dir);
  });
  const run = (bin, args) => execFileSync(bin, ['-v', 'error', ...args], { cwd: dir, windowsHide: true, timeout: 20000 });
  run('ffmpeg', ['-f', 'lavfi', '-i', 'testsrc2=duration=2:size=320x180:rate=30', '-f', 'lavfi',
    '-i', 'sine=frequency=330:duration=2', '-c:v', 'libx264', '-c:a', 'aac', 'sample.mp4']);
  run('ffmpeg', ['-i', 'sample.mp4', '-vn', '-c:a', 'copy', 'music.m4a']);
  assert.equal((await post('probe', await readFile(join(dir, 'music.m4a')))).status, 422);
  const video = await readFile(join(dir, 'sample.mp4'));
  const meta = await (await post('probe', video)).json();
  assert.deepEqual(meta, { width: 320, height: 180, duration: 2, audio: true });
  assert.equal((await post('render?start=0&end=4', video)).status, 400);
  for (const mode of ['crop', 'fit', 'original']) {
    const mute = mode === 'crop';
    const result = await post('render?start=0.4&end=1.4&mode=' + mode + '&mute=' + Number(mute),
      video, mute ? { 'X-Reel-Title': encodeURIComponent("악손 100%: [테스트] '") } : {});
    if (!result.ok) assert.fail(await result.text());
    assert.equal(result.headers.get('content-type'), 'video/mp4');
    assert.match(result.headers.get('content-disposition'), /attachment/);
    await writeFile(join(dir, 'result.mp4'), new Uint8Array(await result.arrayBuffer()));
    const { streams } = JSON.parse(run('ffprobe', ['-of', 'json', '-show_entries',
      'stream=codec_type,codec_name,width,height,duration', 'result.mp4']));
    const picture = streams.find(stream => stream.codec_type === 'video');
    assert.equal(picture.codec_name, 'h264');
    assert.ok(Math.abs(Number(picture.duration) - 1) < 0.05);
    assert.deepEqual([picture.width, picture.height], mode === 'original' ? [320, 180] : [720, 1280]);
    assert.equal(streams.some(stream => stream.codec_name === 'aac'), !mute);
    if (mode !== 'original') {
      const top = run('ffmpeg', ['-i', 'result.mp4', '-frames:v', '1', '-vf', 'crop=720:60:0:0,scale=1:1',
        '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1']);
      assert.ok(mode === 'fit' ? top[0] <= 2 : top[0] > 10, 'only fit should add a black bar above a wide clip');
    }
  }
  run('ffmpeg', ['-i', 'sample.mp4', '-an', '-c:v', 'libvpx-vp9', '-speed', '8', 'silent.webm']);
  const silent = await readFile(join(dir, 'silent.webm'));
  const metaSilent = await (await post('probe', silent)).json();
  assert.equal(metaSilent.audio, false);
  const short = await post('render?start=0.2&end=0.45&mode=original', silent);
  if (!short.ok) assert.fail(await short.text());
  assert.ok((await short.arrayBuffer()).byteLength > 1024);
});

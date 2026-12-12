import { spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { copyFile, mkdtemp, open, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

const MAX_SIZE = 256 * 1024 ** 2;
const MAX_PIXELS = 4096 * 2304;
const INPUT = [
  '-protocol_whitelist', 'file', '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm',
  '-max_streams', '16', '-max_pixels', String(MAX_PIXELS), '-threads', '2',
];
const TEMP_FILES = ['source', 'title.txt', 'title.ttf', 'clip.mp4'];
let active = 0;

class ReelError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Never pass the client's filename or text to a shell, a demuxer or a filter.
function run(program, args, cwd, signal, timeout) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(program, ['-v', 'error', ...args], {
      cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    });
    let failure, output = '';
    function stop(error) { failure = error; child.kill('SIGKILL'); }
    const cancel = () => stop(signal.reason);
    const timer = setTimeout(() => stop(new ReelError(504, '처리 시간이 초과됐습니다. 더 짧은 구간으로 시도해 주세요.')), timeout);
    signal.addEventListener('abort', cancel, { once: true });
    child.stdout.setEncoding('utf8').on('data', chunk => {
      output += chunk;
      if (output.length > 65536) stop(new ReelError(422, '동영상 정보를 읽을 수 없습니다.'));
    });
    child.on('error', () => { failure = new ReelError(503, 'FFmpeg와 ffprobe 설치 및 PATH 설정을 확인하세요.'); });
    child.once('close', code => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      if (failure) reject(failure);
      else if (code) reject(new ReelError(422, program === 'ffprobe'
        ? 'MP4, MOV, WebM 동영상 파일을 선택하세요.'
        : '변환에 실패했습니다. 구간과 원본 파일을 확인하세요.'));
      else resolve(output);
    });
  });
}

async function upload(req, dir) {
  if (Number(req.headers['content-length']) > MAX_SIZE) throw new ReelError(413, '파일은 256 MB까지 지원합니다.');
  const file = await open(join(dir, 'source'), 'wx', 0o600);
  let bytes = 0;
  const timer = setTimeout(() => req.destroy(), 90_000);
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > MAX_SIZE) throw new ReelError(413, '파일은 256 MB까지 지원합니다.');
      await file.writeFile(chunk);
    }
    if (!bytes) throw new ReelError(400, '동영상 파일이 비어 있습니다.');
  } finally {
    clearTimeout(timer);
    await file.close();
  }
}

async function probe(dir, signal, input = 'source') {
  const json = await run('ffprobe', [...INPUT, '-show_entries',
    'format=duration:stream=codec_type,width,height,duration:stream_disposition=attached_pic:stream_side_data=rotation',
    '-of', 'json', '-i', input], dir, signal, 15_000);
  const { streams = [], format } = JSON.parse(json);
  const video = streams.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (!video) throw new ReelError(422, '영상 트랙이 없습니다.');
  const duration = Number(video.duration || format?.duration);
  if (!Number.isFinite(duration) || duration < 0.25 || duration > 600 || Number(format?.duration) > 600) {
    throw new ReelError(422, '길이를 확인할 수 있는 0.25초~10분 동영상을 사용하세요.');
  }
  let { width, height } = video;
  if (!(Math.min(width, height) >= 32 && Math.max(width, height) <= 4096 && width * height <= MAX_PIXELS)) {
    throw new ReelError(422, '해상도는 짧은 변 32px 이상, 최대 4K까지 지원합니다.');
  }
  if (video.side_data_list?.some(s => Math.abs(s.rotation) % 180 === 90)) [width, height] = [height, width];
  return { width, height, duration, audio: streams.some(s => s.codec_type === 'audio') };
}

function options(req, url) {
  const params = url.searchParams;
  const start = Number(params.get('start')), end = Number(params.get('end'));
  const mode = params.get('mode') ?? 'crop', mute = params.get('mute') ?? '0';
  if (![start, end].every(Number.isFinite) || start < 0 || end > 600.05 || end - start < 0.24999 || end - start > 90.00001) {
    throw new ReelError(400, '시작과 끝을 확인하세요. 한 클립의 길이는 0.25~90초입니다.');
  }
  if (!['crop', 'fit', 'original'].includes(mode) || !['0', '1'].includes(mute)) {
    throw new ReelError(400, '화면 비율이나 음소거 설정을 확인하세요.');
  }
  let title;
  try { title = decodeURIComponent(req.headers['x-reel-title'] || '').trim(); } catch {}
  if (title == null || title.length > 24 || /\p{Cc}/u.test(title)) throw new ReelError(400, '제목은 한 줄 24자까지 입력하세요.');
  return { start, end, mode, mute: mute === '1', title };
}

async function render(dir, signal, source, { start, end, mode, mute, title }) {
  if (end > source.duration + 0.05 || start >= source.duration) throw new ReelError(400, '원본 길이 안에서 구간을 선택하세요.');
  const frames = {
    crop: "crop='min(iw,ih*9/16/sar)':'min(ih,iw*16/9*sar)',scale=720:1280,setsar=1",
    fit: 'scale=720:1280:force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1,pad=720:1280:(ow-iw)/2:(oh-ih)/2:black',
    original: "scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1",
  };
  const filters = [frames[mode], 'fps=30'];
  if (title) {
    const font = [
      join(process.env.SystemRoot || 'C:\\Windows', 'Fonts', 'malgunbd.ttf'),
      '/System/Library/Fonts/AppleSDGothicNeo.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
      '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    ].find(f => existsSync(f));
    if (!font) throw new ReelError(503, '제목용 글꼴을 찾을 수 없습니다. 제목을 비우면 계속할 수 있습니다.');
    await copyFile(font, join(dir, 'title.ttf'));
    await writeFile(join(dir, 'title.txt'), title, 'utf8');
    const size = "min(h*0.095,w*" + Math.min(0.065, 0.86 / title.length).toFixed(4) + ")";
    filters.push("drawtext=fontfile=title.ttf:textfile=title.txt:expansion=none:fontsize='" + size +
      "':fontcolor=white:box=1:boxcolor=black@0.58:boxborderw=6:x=(w-text_w)/2:y=h*0.10");
  }
  await run('ffmpeg', [
    '-nostdin', '-n', ...INPUT, '-ss', start.toFixed(3), '-i', 'source', '-t', (end - start).toFixed(3),
    '-map', '0:V:0', '-map_metadata', '-1', '-map_chapters', '-1',
    ...(mute ? ['-an'] : ['-map', '0:a:0?', '-c:a', 'aac', '-b:a', '128k', '-ac', '2']),
    '-vf', filters.join(','), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-threads', '4',
    '-preset', 'veryfast', '-crf', '21', '-maxrate', '6M', '-bufsize', '12M', '-movflags', '+faststart', 'clip.mp4',
  ], dir, signal, 180_000);
  // A damaged file can exit FFmpeg successfully with zero video frames.
  await probe(dir, signal, 'clip.mp4');
}

export async function handleReels(req, res, url) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  res.once('close', cancel);
  res.setHeader('Cache-Control', 'no-store');
  let dir, acquired = false;
  try {
    if (!['/api/reels/render', '/api/reels/probe'].includes(url.pathname)) throw new ReelError(404, '경로가 없습니다.');
    if (req.method !== 'POST') throw new ReelError(405, 'POST 요청이 필요합니다.');
    if (active >= 2) throw new ReelError(429, '다른 영상 작업이 끝난 뒤 다시 시도하세요.');
    const settings = url.pathname.endsWith('/render') ? options(req, url) : null;
    active++;
    acquired = true;
    dir = await mkdtemp(join(tmpdir(), 'axon-reel-'));
    await upload(req, dir);
    const source = await probe(dir, controller.signal);
    if (!settings) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(source));
      return;
    }
    await render(dir, controller.signal, source, settings);
    const output = join(dir, 'clip.mp4');
    res.writeHead(200, {
      'Content-Type': 'video/mp4', 'Content-Length': (await stat(output)).size,
      'Content-Disposition': 'attachment; filename="axon-reel.mp4"',
    });
    await pipeline(createReadStream(output), res, { signal: AbortSignal.timeout(90_000) });
  } catch (error) {
    if (res.headersSent || res.destroyed) return;
    req.resume();
    const known = error instanceof ReelError;
    res.writeHead(known ? error.status : 500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: known ? error.message : '영상 처리 중 문제가 생겼습니다. 디스크 공간과 파일을 확인하세요.' }));
  } finally {
    res.off('close', cancel);
    if (dir) {
      await Promise.allSettled(TEMP_FILES.map(name => unlink(join(dir, name))));
      await rmdir(dir).catch(() => console.warn('영상 편집 임시 폴더를 정리하지 못했습니다.'));
    }
    if (acquired) active--;
  }
}

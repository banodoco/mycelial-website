// Playwright 1.62's WebM muxer quantizes the screencast to 25 fps. Its public
// onFrame API exposes the very same JPEGs *before* that step, with compositor
// wall times. Keep real frames on a 60 Hz timeline, never interpolate motion.
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';

async function encode(args, frames) {
  const proc = spawn('ffmpeg', ['-nostdin', '-y', '-hide_banner', '-loglevel', 'error', ...args],
    { stdio: ['pipe', 'ignore', 'inherit'] });
  const done = new Promise((resolve, reject) => {
    proc.once('error', reject);
    proc.once('close', code => code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`)));
  });
  await Promise.all([done, pipeline(Readable.from(frames), proc.stdin)]);
}

const rate = 60;
const jpegInput = ['-f', 'image2pipe', '-framerate', String(rate), '-c:v', 'mjpeg', '-i', 'pipe:0'];
const h264 = ['-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-movflags', '+faststart'];
const font = 'drawtext=fontfile=/System/Library/Fonts/SFNSMono.ttf:fontcolor=white';

function clock(leg, viewport, zero) {
  const size = viewport === '390x844' ? 11 : 15;
  const ticks = `round(abs(t-${zero})*100)`;
  const digits = `%{eif\\:floor(${ticks}/100)\\:d}.%{eif\\:mod(${ticks},100)\\:d\\:2}`;
  return ['-', '+'].map((sign, i) =>
    `${font}:fontsize=${size}:x=9:y=9:box=1:boxborderw=5:boxcolor=black@0.58:` +
    `text='${leg} | ${viewport} | t_rel_settle=${sign}${digits}s':enable='${i ? 'gte' : 'lt'}(t,${zero})'`
  ).join(',');
}

// Input is monotonically ordered. Choose the last image actually displayed
// at each checkpoint, including when a long frame spans multiple checkpoints.
function imageAt(frames, time) {
  let lo = 0, hi = frames.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].timestamp <= time) lo = mid;
    else hi = mid;
  }
  return frames[lo];
}

export async function makeMedia({ frames, trace, leg, viewport, files, out, hud, webm, firstFrame }) {
  const { click, settle, timeOrigin } = trace;
  const start = timeOrigin + click - 500;
  const zero = (settle - click + 500) / 1000;
  const length = leg.endsWith('>manifesto') ? 10.5 : zero + 4;
  const stop = start + length * 1000;
  const errors = [];
  if (!frames.length || !Number.isFinite(start + zero) || Math.abs(start - frames[0].timestamp) > 60000) {
    throw new Error('No timestamped screencast or invalid compositor clock');
  }
  const inClip = frames.filter(f => f.timestamp >= start && f.timestamp < stop);
  const gaps = inClip.map((f, i) => f.timestamp - (inClip[i - 1]?.timestamp ?? start));
  gaps.push(stop - (inClip.at(-1)?.timestamp ?? start));
  const maxGap = Math.max(...gaps);
  if (frames[0].timestamp > start || frames.at(-1).timestamp < stop - 1000 / rate)
    errors.push('Incomplete video coverage at the clip boundary.');
  const fps = inClip.length / length;
  if (fps < 59 || maxGap > 50) errors.push(`Sparse compositor frames (${fps.toFixed(1)} fps, longest gap ${maxGap.toFixed(1)} ms). Re-record for frame-level review.`);
  const filters = ['scale=in_range=auto:out_range=tv', 'format=yuv420p'];
  if (hud) filters.push(clock(leg, viewport, zero));
  const video = join(out, files.video);
  // A low-rate browser can deliver fewer frames than even the WebM. Retain
  // a reviewable fallback while marking this capture as insufficient.
  const fallback = fps < 24 && webm && firstFrame <= start;
  if (fallback) {
    await encode(['-ss', String((start - firstFrame) / 1000), '-i', webm, '-t', String(length),
      '-vf', ['fps=60', ...filters].join(','), ...h264, video], []);
  } else {
    function* images() {
      for (let n = 0; n < Math.round(length * rate); n++)
        yield imageAt(frames, start + n * 1000 / rate).data;
    }
    await encode([...jpegInput, '-vf', filters.join(','), ...h264, video], images());
  }
  if (files.slowmo) {
    await encode(['-i', video, '-vf', 'setpts=4*PTS,fps=60', ...h264, join(out, files.slowmo)], []);
  }

  // The authored flight clock can lag wall time on a dropped frame.
  // Select the frame where it actually crossed each requested fraction.
  function progressTime(fraction) {
    const row = trace.samples?.find(r => r.now >= click && r.flight.active &&
      r.flight.duration > 0 && r.flight.elapsed >= fraction * r.flight.duration);
    return row ? (row.now - settle) / 1000 : (click - settle) * (1 - fraction) / 1000;
  }
  const checkpoints = [
    ...[.6, .75].map(f => [`${f * 100}% flight`, progressTime(f)]),
    ...[-1, -.5, 0, .5, 1, 2, 3].map(t => [t === 0 ? 'settle' : t < 0 ? 'approach' : 'arrival', t]),
  ];
  const sheet = [], labels = [];
  const stats = checkpoints.map(([name, time], i) => {
    const at = timeOrigin + settle + time * 1000;
    const frame = imageAt(frames, at);
    sheet.push(frame.data);
    const label = `${name}  |  ${time < 0 ? '' : '+'}${time.toFixed(2)}s`;
    labels.push(`${font}:expansion=none:fontsize=16:x=12:y=9:text='${label}':enable='eq(n,${i})'`);
    if (at < frames[0].timestamp || at - frame.timestamp > 50) errors.push(`No close frame for ${label}.`);
    return { name, time, frame_time: (frame.timestamp - timeOrigin - settle) / 1000 };
  });
  const width = viewport === '390x844' ? 390 : 768;
  const vf = [`scale=${width}:-2:flags=lanczos`, 'pad=iw:ih+34:0:34:color=0x101419',
    ...labels, 'tile=3x3:padding=4:color=0x27323a'].join(',');
  await encode([...jpegInput, '-vf', vf, '-frames:v', '1', '-update', '1', join(out, files.sheet)], sheet);
  return { errors, video: { source: fallback ? 'webm' : 'screencast', fps, max_gap_ms: maxGap,
    captured_frames: inClip.length, duration: length, settle: zero, checkpoints: stats } };
}

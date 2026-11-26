#!/usr/bin/env node
/*
  Render Effect 02 · Chat Takeover to MP4.

    node render.cjs --video clip.mp4 --out chat-takeover.mp4

  Options:
    --video    your vertical clip (omit for a demo with a placeholder card)
    --start    where in the clip to begin (seconds, default 0)
    --dur      length (default 6.1, or the clip length if shorter)
    --theme    claude (default) | spades
    --title    window title                 "Video edit"
    --prompt   text typed and sent           "Add captions and an orbit effect in Claude colours"
    --reply    first line of the reply       "Done. Here's your edit:"
    --tasks    checklist, | separated        "Trimmed the pauses|Added captions|Orbit effect in Claude colours"
    --file     label on the attachment card  "clip.mp4 · 0:06"
    --no-sfx   skip the whoosh / typing / send sounds
  Needs: node + playwright (chromium) + ffmpeg.
*/
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const argv = process.argv.slice(2);
const flag = n => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };

const fps = 30;
const video = opt('video');
const start = +opt('start', 0);
let dur = +opt('dur', 6.1);
if (video) {
  const len = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video]).toString().trim();
  dur = Math.min(dur, Math.max(0.5, len - start));
}
const frames = Math.round(dur * fps);
const out = path.resolve(opt('out', 'chat-takeover.mp4'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-'));
const srcDir = path.join(work, 'src'), outDir = path.join(work, 'out');
fs.mkdirSync(srcDir); fs.mkdirSync(outDir);

const params = new URLSearchParams({ render: '1', dur: dur.toFixed(3) });
for (const k of ['theme', 'title', 'prompt', 'reply', 'tasks', 'file', 'placeholder']) if (opt(k)) params.set(k, opt(k));
if (video && !opt('file')) params.set('file', `${path.basename(video)} · 0:${String(Math.round(dur)).padStart(2, '0')}`);

// serve the effects folder + extracted frames over http so the canvas stays untainted
const root = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const file = u.startsWith('/__frames/') ? path.join(srcDir, path.basename(u)) : path.join(root, path.normalize(u));
  if (!file.startsWith(root) && !file.startsWith(srcDir)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(buf);
  });
});

function sfxFilter(label) {
  const D = dur.toFixed(2);
  const whoosh = (at, d, vol) =>
    `anoisesrc=d=${d}:c=pink:a=0.6,highpass=f=350,lowpass=f=2600,afade=t=in:d=${(d * 0.4).toFixed(2)},` +
    `afade=t=out:st=${(d * 0.4).toFixed(2)}:d=${(d * 0.6).toFixed(2)},volume=${vol},adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)}`;
  const typing = `aevalsrc='if(between(t,1.3,2.25)*lt(mod(t+0.013*sin(t*37),0.052),0.006),0.35*(random(0)*2-1),0)':d=${D}:s=48000,highpass=f=1500`;
  const send = `sine=f=740:d=0.09,afade=t=out:st=0.02:d=0.07,volume=0.25,adelay=2330|2330`;
  const ping = `sine=f=1180:d=0.12,afade=t=out:st=0.02:d=0.1,volume=0.18,adelay=3850|3850`;
  return `${whoosh(0.3, 0.9, 0.45)}[a1];${whoosh(dur - 1.3, 0.9, 0.4)}[a2];${typing}[a3];${send}[a4];${ping}[a5];` +
    `[a1][a2][a3][a4][a5]amix=inputs=5:normalize=0,aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${D}[${label}]`;
}

(async () => {
  if (video) {
    console.log('Extracting frames…');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', String(start), '-t', String(dur), '-i', video,
      '-vf', `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=${fps}`, '-q:v', '2',
      path.join(srcDir, '%05d.jpg')]);
  }
  const srcFrames = fs.readdirSync(srcDir).sort();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(`http://127.0.0.1:${port}/02-chat-takeover/chat.html?${params}`);
  await page.evaluate(() => window.ready);

  console.log(`Rendering ${frames} frames (${dur.toFixed(2)}s @ ${fps}fps)`);
  for (let i = 0; i < frames; i++) {
    const src = srcFrames.length ? `/__frames/${srcFrames[Math.min(i, srcFrames.length - 1)]}` : null;
    const b64 = await page.evaluate(async ([t, url]) => {
      if (url) await setFrame(url);
      renderAt(t);
      return document.getElementById('c').toDataURL('image/png').split(',')[1];
    }, [i / fps, src]);
    fs.writeFileSync(path.join(outDir, `${String(i).padStart(5, '0')}.png`), Buffer.from(b64, 'base64'));
    if (i % 30 === 0) process.stdout.write(`\r  ${i}/${frames}`);
  }
  process.stdout.write(`\r  ${frames}/${frames}\n`);
  await browser.close(); server.close();

  const args = ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(outDir, '%05d.png')];
  const hasAudio = video && execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', video]).toString().trim() !== '';
  if (hasAudio) args.push('-ss', String(start), '-t', String(dur), '-i', video);
  const sfx = !flag('no-sfx');
  let fc = '', amap = [];
  if (sfx && hasAudio) { fc = `${sfxFilter('s')};[1:a]aformat=sample_rates=48000:channel_layouts=stereo[o];[o][s]amix=inputs=2:normalize=0[a]`; amap = ['-map', '[a]']; }
  else if (sfx) { fc = sfxFilter('a'); amap = ['-map', '[a]']; }
  else if (hasAudio) amap = ['-map', '1:a'];
  if (fc) args.push('-filter_complex', fc);
  args.push('-map', '0:v', ...amap);
  if (amap.length) args.push('-c:a', 'aac', '-b:a', '192k');
  args.push('-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-t', dur.toFixed(3), out);
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
  if (!flag('keep-frames')) fs.rmSync(work, { recursive: true, force: true });
  console.log('Wrote', out);
})().catch(e => { console.error(e); server.close(); process.exit(1); });

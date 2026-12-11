/*
  Shared plumbing for the HTML-canvas effects (03 onwards):
    - extract the clip (and optional matte) into 1080x1920 frames
    - serve the effects folder + frames over local http (keeps the canvas untainted)
    - step the page frame by frame and save PNGs
    - encode to MP4 with the clip's audio plus optional sound effects
*/
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const W = 1080, H = 1920, FPS = 30;
const COVER = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS}`;

function args() {
  const argv = process.argv.slice(2);
  return {
    flag: n => argv.includes(`--${n}`),
    opt: (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; },
  };
}

const probe = (file, entries, stream) => execFileSync('ffprobe', ['-v', 'error',
  ...(stream ? ['-select_streams', stream] : []), '-show_entries', entries, '-of', 'csv=p=0', file]).toString().trim();
const duration = file => +probe(file, 'format=duration');
const hasAudio = file => probe(file, 'stream=index', 'a') !== '';

/* Extract frames: bg/%05d.jpg always; fg/%05d.png (RGBA cut-out) when a matte is given. */
function extract({ video, matte, start = 0, dur, work }) {
  const bg = path.join(work, 'bg'); fs.mkdirSync(bg, { recursive: true });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', String(start), '-t', String(dur), '-i', video,
    '-vf', COVER, '-q:v', '2', path.join(bg, '%05d.jpg')]);
  let fg = null;
  if (matte) {
    fg = path.join(work, 'fg'); fs.mkdirSync(fg, { recursive: true });
    execFileSync('ffmpeg', ['-loglevel', 'error',
      '-ss', String(start), '-t', String(dur), '-i', video,
      '-ss', String(start), '-t', String(dur), '-i', matte,
      '-filter_complex', `[0:v]${COVER},format=rgb24[v];[1:v]${COVER},format=gray[m];[v][m]alphamerge,format=rgba`,
      '-compression_level', '1', path.join(fg, '%05d.png')]);
  }
  return { bg: fs.readdirSync(bg).sort(), fg: fg ? fs.readdirSync(fg).sort() : [] };
}

const TYPES = { '.html': 'text/html', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
function serve(root, work) {
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    let file;
    if (u.startsWith('/__work/')) file = path.join(work, path.normalize(u.slice(8)));
    else file = path.join(root, path.normalize(u));
    if (!file.startsWith(root) && !file.startsWith(work)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(buf);
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

/*
  Render every frame. `pageUrl` is relative to the effects folder.
  The page must expose window.ready, window.setFrames(bgUrl, fgUrl) and window.renderAt(t).
*/
async function renderFrames({ pageUrl, work, frames, src, before }) {
  const root = path.join(__dirname, '..');
  const out = path.join(work, 'out'); fs.mkdirSync(out, { recursive: true });
  const server = await serve(root, work);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', e => console.error('page error:', e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/${pageUrl}`);
    await page.evaluate(() => window.ready);
    if (before) await before(page);
    for (let i = 0; i < frames; i++) {
      const pick = list => (list.length ? list[Math.min(i, list.length - 1)] : null);
      const bg = pick(src.bg), fg = pick(src.fg);
      const b64 = await page.evaluate(async ([t, b, f]) => {
        await window.setFrames(b, f);
        window.renderAt(t);
        return document.getElementById('c').toDataURL('image/png').split(',')[1];
      }, [i / FPS, bg && `/__work/bg/${bg}`, fg && `/__work/fg/${fg}`]);
      fs.writeFileSync(path.join(out, `${String(i).padStart(5, '0')}.png`), Buffer.from(b64, 'base64'));
      if (i % 30 === 0) process.stdout.write(`\r  ${i}/${frames}`);
    }
    process.stdout.write(`\r  ${frames}/${frames}\n`);
  } finally {
    await browser.close(); server.close();
  }
  return path.join(out, '%05d.png');
}

/* Sound effect building blocks (ffmpeg lavfi), each ending in a labelled stream. */
const sfx = {
  whoosh: (at, d, vol) => `anoisesrc=d=${d}:c=pink:a=0.6,highpass=f=350,lowpass=f=2600,afade=t=in:d=${(d * 0.4).toFixed(2)},` +
    `afade=t=out:st=${(d * 0.4).toFixed(2)}:d=${(d * 0.6).toFixed(2)},volume=${vol},adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)}`,
  tone: (at, f, d, vol) => `sine=f=${f}:d=${d},afade=t=out:st=0.01:d=${(d - 0.01).toFixed(3)},volume=${vol},adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)}`,
  // short upward-chirping "bloop" for things popping in
  pop: (at, vol, f = 600) => `aevalsrc='0.9*sin(2*PI*t*(${f}+${f * 4}*t))*exp(-28*t)':d=0.14:s=48000,volume=${vol},` +
    `adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)}`,
  // a tone gliding from f0 to f1 over d seconds (risers)
  rise: (at, d, f0, f1, vol) => `aevalsrc='0.5*sin(2*PI*(${f0}*t+${(f1 - f0) / (2 * d)}*t*t))*min(1,t*8)*min(1,(${d}-t)*6)':d=${d}:s=48000,` +
    `volume=${vol},adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)}`,
  thump: (at, vol) =>`sine=f=95:d=0.25,afade=t=out:st=0.02:d=0.23,volume=${vol},adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)}`,
};

/* Encode frames + the clip's audio + a list of sfx sources into MP4. */
function encode({ seq, out, dur, video, start = 0, sounds = [] }) {
  const a = ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', seq];
  const withAudio = video && hasAudio(video);
  if (withAudio) a.push('-ss', String(start), '-t', String(dur), '-i', video);
  const D = dur.toFixed(3);
  const parts = sounds.map((s, i) => `${s}[s${i}]`);
  let fc = '', amap = [];
  if (sounds.length) {
    fc = parts.join(';') + ';' + sounds.map((_, i) => `[s${i}]`).join('') +
      `amix=inputs=${sounds.length}:normalize=0,aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${D}[fx]`;
    if (withAudio) { fc += `;[1:a]aformat=sample_rates=48000:channel_layouts=stereo[o];[o][fx]amix=inputs=2:normalize=0[a]`; amap = ['-map', '[a]']; }
    else amap = ['-map', '[fx]'];
  } else if (withAudio) amap = ['-map', '1:a'];
  if (fc) a.push('-filter_complex', fc);
  a.push('-map', '0:v', ...amap);
  if (amap.length) a.push('-c:a', 'aac', '-b:a', '192k');
  a.push('-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-t', D, out);
  execFileSync('ffmpeg', a, { stdio: 'inherit' });
}

const workdir = prefix => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

module.exports = { W, H, FPS, args, duration, hasAudio, extract, renderFrames, encode, sfx, workdir };

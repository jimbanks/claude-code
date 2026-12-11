#!/usr/bin/env node
/*
  Render Effect 01 · Orbit (Spades Media style) to MP4.

  Demo (stand-in presenter, no footage):
    node render.cjs --out orbit-demo.mp4

  On your own vertical talking-head clip:
    node render.cjs --video clip.mp4 --matte clip_matte.mp4 --start 3.2 \
                    --cx 540 --cy 980 --rx 400 --out orbit-final.mp4

    --matte  black/white subject matte (white = person), same length/framing as
             the clip. Export one from CapCut / Premiere (Remove Background) /
             Runway / DaVinci Magic Mask. Without it the back half of the orbit
             is drawn dimmed over the footage instead of passing behind you.
    --start  where in the clip the effect begins (seconds)
    --cx --cy --rx   ring centre and width on a 1080x1920 frame. Aim cy at
             chin/neck height and rx at about 2.7x your head width.

    --tilt --icon --hy   ring tilt (deg), tile size (px), header top (px)

  Icons (any number, in orbit order; the mint 'spade' tile is the highlighted one):
    --icons spade,chart,heart,chat,mail
    built-ins: claude terminal code slash agents plug branch doc
               spade play wave type cc cut plus chart heart chat mail target mic star bolt
    or mix in your own images (png / jpg / svg / webp), e.g. client or platform logos:
    --icons spade,logos/meta.png,chart,logos/tiktok.svg,heart
    Transparent logos look best; they sit on the dark tile.

  --theme claude   Claude palette (orange ring, cream tiles, orange/blue/green accents)
                   and Claude / Claude Code icons by default. Default theme: spades.

  --no-header removes the Spades card (eyebrow, number, title, progress bar).

  Other flags: --dur 6  --fps 30  --no-header  --no-sfx  --keep-frames
  Needs: node + playwright (chromium) + ffmpeg.
*/
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const argv = process.argv.slice(2);
const flag = n => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };

const W = 1080, H = 1920;
const fps = +opt('fps', 30);
const dur = +opt('dur', 6);
const start = +opt('start', 0);
const video = opt('video');
const matte = opt('matte');
const out = path.resolve(opt('out', video ? 'orbit-final.mp4' : 'orbit-demo.mp4'));
const html = path.join(__dirname, 'orbit.html');

const params = new URLSearchParams({ render: '1', dur: String(dur) });
for (const k of ['cx', 'cy', 'rx', 'tilt', 'icon', 'hy', 'title', 'num', 'theme']) if (opt(k)) params.set(k, opt(k));

// --icons: built-in names pass straight through; image paths become img0, img1 ...
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const imageData = [];
if (opt('icons')) {
  const names = opt('icons').split(',').map(s => s.trim()).filter(Boolean).map(entry => {
    const ext = path.extname(entry).toLowerCase();
    if (!MIME[ext]) return entry;
    if (!fs.existsSync(entry)) { console.error(`icon image not found: ${entry}`); process.exit(1); }
    imageData.push(`data:${MIME[ext]};base64,${fs.readFileSync(entry).toString('base64')}`);
    return `img${imageData.length - 1}`;
  });
  params.set('icons', names.join(','));
}
if (flag('no-header')) params.set('header', '0');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-'));
const frames = Math.round(dur * fps);

async function renderLayer(page, layer) {
  const dir = path.join(work, layer);
  fs.mkdirSync(dir);
  for (let i = 0; i < frames; i++) {
    const b64 = await page.evaluate(([t, l]) => {
      renderAt(t, l);
      return document.getElementById('c').toDataURL('image/png').split(',')[1];
    }, [i / fps, layer]);
    fs.writeFileSync(path.join(dir, `${String(i).padStart(5, '0')}.png`), Buffer.from(b64, 'base64'));
    if (i % 30 === 0) process.stdout.write(`\r  ${layer}: ${i}/${frames}`);
  }
  process.stdout.write(`\r  ${layer}: ${frames}/${frames}\n`);
  return path.join(dir, '%05d.png');
}

function sfxArgs() {
  // two soft whooshes: orbit spin-up and spin-out (filtered pink noise)
  const whoosh = (d, at, vol) =>
    `anoisesrc=d=${d}:c=pink:a=0.6,highpass=f=350,lowpass=f=2600,` +
    `afade=t=in:d=${(d * 0.35).toFixed(2)},afade=t=out:st=${(d * 0.35).toFixed(2)}:d=${(d * 0.65).toFixed(2)},` +
    `volume=${vol},adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)}`;
  return `${whoosh(0.9, 0.0, 0.5)}[w1];${whoosh(0.8, dur - 0.85, 0.4)}[w2];[w1][w2]amix=inputs=2:normalize=0,aformat=channel_layouts=stereo,apad=whole_dur=${dur}[sfx]`;
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(`file://${html}?${params}`);
  await page.evaluate(() => window.ready);
  if (imageData.length) await page.evaluate(urls => window.setImages(urls), imageData);

  const sfx = !flag('no-sfx');
  const enc = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
  const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${fps},setsar=1`;

  console.log(`Rendering ${frames} frames (${dur}s @ ${fps}fps)`);
  if (!video) {
    const seq = await renderLayer(page, 'all');
    await browser.close();
    const args = ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', seq];
    if (sfx) args.push('-filter_complex', sfxArgs(), '-map', '0:v', '-map', '[sfx]', '-c:a', 'aac', '-b:a', '192k');
    execFileSync('ffmpeg', [...args, ...enc, '-t', String(dur), out], { stdio: 'inherit' });
  } else {
    const back = await renderLayer(page, 'back');
    const front = await renderLayer(page, 'front');
    await browser.close();
    const args = ['-y', '-loglevel', 'error',
      '-ss', String(start), '-t', String(dur), '-i', video,
      '-framerate', String(fps), '-i', back,
      '-framerate', String(fps), '-i', front];
    let fc = `[0:v]${cover},split[bg][fg];[bg][1:v]overlay=format=auto[b1];`;
    if (matte) {
      args.push('-ss', String(start), '-t', String(dur), '-i', matte);
      fc += `[3:v]${cover},format=gray[m];[fg][m]alphamerge[subj];[b1][subj]overlay=format=auto[b2];[b2][2:v]overlay=format=auto[v]`;
    } else {
      fc += `[fg]nullsink;[b1][2:v]overlay=format=auto[v]`;
    }
    // keep the clip's own audio, add whooshes on top
    const hasAudio = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', video]).toString().trim() !== '';
    let amap = [];
    if (sfx && hasAudio) { fc += `;${sfxArgs()};[0:a]aformat=channel_layouts=stereo[oa];[oa][sfx]amix=inputs=2:normalize=0[a]`; amap = ['-map', '[a]']; }
    else if (sfx) { fc += `;${sfxArgs()}`; amap = ['-map', '[sfx]']; }
    else if (hasAudio) amap = ['-map', '0:a'];
    args.push('-filter_complex', fc, '-map', '[v]', ...amap);
    if (amap.length) args.push('-c:a', 'aac', '-b:a', '192k');
    execFileSync('ffmpeg', [...args, ...enc, '-t', String(dur), out], { stdio: 'inherit' });
  }
  if (!flag('keep-frames')) fs.rmSync(work, { recursive: true, force: true });
  else console.log('frames kept in', work);
  console.log('Wrote', out);
})().catch(e => { console.error(e); process.exit(1); });

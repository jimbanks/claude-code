#!/usr/bin/env node
/*
  Render Effect 07 · Zoom Portal to MP4.

    node render.cjs --video clip.mp4 --out zoom-portal.mp4
    node render.cjs --video clip.mp4 --next broll.mp4 --out zoom-portal.mp4

  No matte needed. Without --next the portal leads into a built-in Claude Code
  terminal scene.

  Options:
    --next    a clip or image for the scene inside the portal (plays from its start)
    --oneway  stop on the next scene instead of diving back out to you
    --prompt  what gets typed in the built-in terminal scene
    --p1      first portal as x,y,radius on the 1080x1920 frame (default 540,1470,235 — over the chest)
    --p2      return portal x,y,radius (default 540,1545,215)
    --start   where in the clip to begin (seconds, default 0)
    --dur     length (default 6.1, or the clip length if shorter)
    --theme   claude (default) | spades
    --no-sfx  skip the portal sounds
*/
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const L = require('../lib/render-lib.cjs');

const { opt, flag } = L.args();
const video = opt('video'), next = opt('next');
if (!video) { console.error('Need --video (see the top of this file).'); process.exit(1); }
const start = +opt('start', 0);
const dur = Math.min(+opt('dur', 6.1), L.duration(video) - start);
const out = path.resolve(opt('out', 'zoom-portal.mp4'));
const oneway = flag('oneway');

const params = new URLSearchParams({ render: '1', dur: dur.toFixed(3) });
for (const k of ['prompt', 'p1', 'p2', 'theme']) if (opt(k)) params.set(k, opt(k));
if (oneway) params.set('oneway', '1');
if (next) params.set('next', '1');

(async () => {
  const work = L.workdir('portal-');
  console.log('Extracting frames…');
  const src = L.extract({ video, start, dur, work });
  if (next) {
    // next-scene frames go in work/next/bg with the same numbering; the page swaps the path
    const dir = path.join(work, 'next', 'bg'); fs.mkdirSync(dir, { recursive: true });
    const isImage = /\.(png|jpe?g|webp)$/i.test(next);
    execFileSync('ffmpeg', ['-loglevel', 'error', ...(isImage ? ['-loop', '1'] : []), '-t', String(dur), '-i', next,
      '-vf', `scale=${L.W}:${L.H}:force_original_aspect_ratio=increase,crop=${L.W}:${L.H},fps=${L.FPS}`,
      '-q:v', '2', path.join(dir, '%05d.jpg')]);
  }
  const frames = Math.round(dur * L.FPS);
  console.log(`Rendering ${frames} frames`);
  const seq = await L.renderFrames({ pageUrl: `07-zoom-portal/portal.html?${params}`, work, frames, src });
  // timings match portal.html: portal opens, dive, (second portal, dive back)
  const sounds = [];
  if (!flag('no-sfx')) {
    const leg = (open, dive) => sounds.push(
      L.sfx.pop(open + 0.02, 0.4, 420),
      L.sfx.tone(open + 0.08, 660, 0.35, 0.06),
      L.sfx.whoosh(dive - 0.05, 0.85, 0.55),
      L.sfx.thump(dive + 0.68, 0.45));
    leg(0.8, 1.75);
    if (!oneway) leg(3.45, 4.4);
  }
  L.encode({ seq, out, dur, video, start, sounds });
  if (!flag('keep-frames')) fs.rmSync(work, { recursive: true, force: true });
  console.log('Wrote', out);
})().catch(e => { console.error(e); process.exit(1); });

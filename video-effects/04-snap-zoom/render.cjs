#!/usr/bin/env node
/*
  Render Effect 04 · Snap Zoom to MP4.

    node render.cjs --video clip.mp4 --out snap-zoom.mp4

  No matte needed.

  Options:
    --start   where in the clip to begin (seconds, default 0)
    --dur     length (default 6.1, or the clip length if shorter)
    --zooms   punches as start:scale:hold, comma-separated  (default "1.2:1.45:1.15,3.45:1.85:1.25")
    --fx --fy the point to zoom on, in the 1080x1920 frame   (default 505 640 — between the eyes)
    --eyeline where that point sits on screen when punched in, 0-1 of the height (default 0.40)
    --theme   claude (default) | spades
    --no-ui   hide the viewfinder corners and zoom readout
    --no-sfx  skip the snap sounds
*/
const path = require('path');
const fs = require('fs');
const L = require('../lib/render-lib.cjs');

const { opt, flag } = L.args();
const video = opt('video');
if (!video) { console.error('Need --video (see the top of this file).'); process.exit(1); }
const start = +opt('start', 0);
const dur = Math.min(+opt('dur', 6.1), L.duration(video) - start);
const out = path.resolve(opt('out', 'snap-zoom.mp4'));
const zooms = opt('zooms', '1.2:1.45:1.15,3.45:1.85:1.25');

const params = new URLSearchParams({ render: '1', dur: dur.toFixed(3), zooms });
for (const k of ['theme', 'fx', 'fy', 'eyeline']) if (opt(k)) params.set(k, opt(k));
if (flag('no-ui')) params.set('ui', '0');

(async () => {
  const work = L.workdir('snap-');
  console.log('Extracting frames…');
  const src = L.extract({ video, start, dur, work });
  const frames = Math.round(dur * L.FPS);
  console.log(`Rendering ${frames} frames`);
  const seq = await L.renderFrames({ pageUrl: `04-snap-zoom/snap.html?${params}`, work, frames, src });
  const sounds = [];
  if (!flag('no-sfx')) {
    for (const z of zooms.split(',')) {
      const [t, , h] = z.split(':').map(parseFloat);
      sounds.push(
        L.sfx.whoosh(t - 0.06, 0.22, 0.4),          // snap in
        L.sfx.thump(t + 0.06, 0.6),
        L.sfx.tone(t + 0.07, 2400, 0.05, 0.08),     // shutter tick
        L.sfx.whoosh(t + 0.13 + h - 0.04, 0.24, 0.28) // snap back
      );
    }
  }
  L.encode({ seq, out, dur, video, start, sounds });
  if (!flag('keep-frames')) fs.rmSync(work, { recursive: true, force: true });
  console.log('Wrote', out);
})().catch(e => { console.error(e); process.exit(1); });

#!/usr/bin/env node
/*
  Render Effect 08 · Growth Curve to MP4.

    node render.cjs --video clip.mp4 --matte clip_matte.mp4 --out growth-curve.mp4

  --matte is optional but recommended: with it the dimmed background and grid
  sit BEHIND you. Without it the grid lies over the whole shot.
  Make one with:  python3 ../tools/make_matte.py clip.mp4 clip_matte.mp4

  Options:
    --to      final multiple (default 10)       --label  word after it (default "Growth")
    --curve   start x,y,end x,y of the curve on the 1080x1920 frame (default 40,1730,945,170)
    --clear --clearx  the curve stays at or below y=clear until x=clearx, so it never
              crosses your face (default 1180 and 840 — under the chin, past the right ear)
    --start   where in the clip to begin (seconds, default 0)
    --dur     length (default 6.1, or the clip length if shorter)
    --theme   claude (default) | spades
    --no-sfx  skip the riser / tick sounds
*/
const path = require('path');
const fs = require('fs');
const L = require('../lib/render-lib.cjs');

const { opt, flag } = L.args();
const video = opt('video'), matte = opt('matte');
if (!video) { console.error('Need --video (see the top of this file).'); process.exit(1); }
const start = +opt('start', 0);
const dur = Math.min(+opt('dur', 6.1), L.duration(video) - start);
const out = path.resolve(opt('out', 'growth-curve.mp4'));
const to = Math.max(2, Math.round(+opt('to', 10)));

const params = new URLSearchParams({ render: '1', dur: dur.toFixed(3), to });
for (const k of ['label', 'curve', 'clear', 'clearx', 'theme']) if (opt(k)) params.set(k, opt(k));

(async () => {
  const work = L.workdir('growth-');
  console.log('Extracting frames…');
  const src = L.extract({ video, matte, start, dur, work });
  const frames = Math.round(dur * L.FPS);
  console.log(`Rendering ${frames} frames`);
  const seq = await L.renderFrames({ pageUrl: `08-growth-curve/growth.html?${params}`, work, frames, src });
  // timings match growth.html: grid 0.3, draw 0.95–3.0, land 3.0, clear from dur-1.15
  const sounds = [];
  if (!flag('no-sfx')) {
    sounds.push(L.sfx.whoosh(0.25, 0.8, 0.3),                 // grid sweeps in
                L.sfx.pop(0.62, 0.35, 480),                    // badge
                L.sfx.rise(0.95, 2.05, 180, 760, 0.16),        // the climb
                L.sfx.thump(3.0, 0.55),
                L.sfx.tone(3.02, 1320, 0.25, 0.1),
                L.sfx.tone(3.1, 1980, 0.3, 0.07),
                L.sfx.whoosh(dur - 1.15, 0.8, 0.25));
  }
  L.encode({ seq, out, dur, video, start, sounds });
  if (!flag('keep-frames')) fs.rmSync(work, { recursive: true, force: true });
  console.log('Wrote', out);
})().catch(e => { console.error(e); process.exit(1); });

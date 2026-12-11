#!/usr/bin/env node
/*
  Render Effect 05 · Checklist Pop to MP4.

    node render.cjs --video clip.mp4 --out checklist-pop.mp4

  No matte needed.

  Options:
    --start   where in the clip to begin (seconds, default 0)
    --dur     length (default 6.1, or the clip length if shorter)
    --items   pill labels separated by |         (default "Script|Edit|Captions|Ship it")
    --pos     pill centres as x,y separated by ;  (default "265,170;860,330;290,1330;790,1490",
              placed in the clear space around a head-and-shoulders close-up)
    --at      first pop (default 0.6)   --gap  seconds between pops (default 0.62)
    --theme   claude (default) | spades
    --no-sfx  skip the pop / tick sounds
*/
const path = require('path');
const fs = require('fs');
const L = require('../lib/render-lib.cjs');

const { opt, flag } = L.args();
const video = opt('video');
if (!video) { console.error('Need --video (see the top of this file).'); process.exit(1); }
const start = +opt('start', 0);
const dur = Math.min(+opt('dur', 6.1), L.duration(video) - start);
const out = path.resolve(opt('out', 'checklist-pop.mp4'));
const items = opt('items', 'Script|Edit|Captions|Ship it').split('|').filter(Boolean);
const at = +opt('at', 0.6), gap = +opt('gap', 0.62);

const params = new URLSearchParams({ render: '1', dur: dur.toFixed(3), items: items.join('|'), at, gap });
for (const k of ['theme', 'pos']) if (opt(k)) params.set(k, opt(k));

(async () => {
  const work = L.workdir('checklist-');
  console.log('Extracting frames…');
  const src = L.extract({ video, start, dur, work });
  const frames = Math.round(dur * L.FPS);
  console.log(`Rendering ${frames} frames`);
  const seq = await L.renderFrames({ pageUrl: `05-checklist-pop/checklist.html?${params}`, work, frames, src });
  const sounds = [];
  if (!flag('no-sfx')) {
    items.forEach((_, i) => {
      const t = at + i * gap;
      sounds.push(L.sfx.pop(t + 0.02, 0.5, 520 + i * 90),   // pill pops (rising pitch per item)
                  L.sfx.tone(t + 0.3, 1760 + i * 220, 0.09, 0.09)); // tick
    });
    items.forEach((_, i) => sounds.push(L.sfx.pop(dur - 1.0 + i * 0.09, 0.22, 900 - i * 80)));
  }
  L.encode({ seq, out, dur, video, start, sounds });
  if (!flag('keep-frames')) fs.rmSync(work, { recursive: true, force: true });
  console.log('Wrote', out);
})().catch(e => { console.error(e); process.exit(1); });

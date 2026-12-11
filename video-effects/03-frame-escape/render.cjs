#!/usr/bin/env node
/*
  Render Effect 03 · Frame Escape to MP4.

    node render.cjs --video clip.mp4 --matte clip_matte.mp4 --out frame-escape.mp4

  --matte is required (white = you). Make one with:
    python3 ../tools/make_matte.py clip.mp4 clip_matte.mp4

  Options:
    --start    where in the clip to begin (seconds, default 0)
    --dur      length (default 6.1, or the clip length if shorter)
    --theme    claude (default) | spades
    --caption  text on the card's bottom strip      "Made with Claude Code"
    --chin     y of your chin on the 1080x1920 frame (default 1060); the card's top edge drops to just below it
    --headx    x of your head centre (default 490)    --headtop  y of the top of your hair (default 260)
    --no-sfx   skip the whoosh / break sounds
*/
const path = require('path');
const fs = require('fs');
const L = require('../lib/render-lib.cjs');

const { opt, flag } = L.args();
const video = opt('video'), matte = opt('matte');
if (!video || !matte) { console.error('Need --video and --matte (see the top of this file).'); process.exit(1); }
const start = +opt('start', 0);
const dur = Math.min(+opt('dur', 6.1), L.duration(video) - start);
const out = path.resolve(opt('out', 'frame-escape.mp4'));

const params = new URLSearchParams({ render: '1', dur: dur.toFixed(3) });
for (const k of ['theme', 'caption', 'chin', 'headx', 'headtop']) if (opt(k)) params.set(k, opt(k));

(async () => {
  const work = L.workdir('escape-');
  console.log('Extracting frames…');
  const src = L.extract({ video, matte, start, dur, work });
  const frames = Math.round(dur * L.FPS);
  console.log(`Rendering ${frames} frames`);
  const seq = await L.renderFrames({ pageUrl: `03-frame-escape/escape.html?${params}`, work, frames, src });
  const sounds = flag('no-sfx') ? [] : [
    L.sfx.whoosh(0.25, 0.9, 0.45),     // into the card
    L.sfx.thump(1.3, 0.55),            // the break
    L.sfx.whoosh(1.28, 0.6, 0.35),
    L.sfx.tone(1.34, 1320, 0.18, 0.12),
    L.sfx.whoosh(dur - 1.7, 0.6, 0.3), // edge back up
    L.sfx.whoosh(dur - 1.05, 0.9, 0.4) // back to full frame
  ];
  L.encode({ seq, out, dur, video, start, sounds });
  if (!flag('keep-frames')) fs.rmSync(work, { recursive: true, force: true });
  console.log('Wrote', out);
})().catch(e => { console.error(e); process.exit(1); });

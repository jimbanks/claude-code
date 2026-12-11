#!/usr/bin/env node
/*
  Render Effect 06 · Headline Storm to MP4.

    node render.cjs --video clip.mp4 --matte clip_matte.mp4 --out headline-storm.mp4

  --matte is optional but recommended: with it the ticker tapes and the top
  headline slide in BEHIND your head. Without it every banner sits on top.
  Make one with:  python3 ../tools/make_matte.py clip.mp4 clip_matte.mp4

  Options:
    --start      where in the clip to begin (seconds, default 0)
    --dur        length (default 6.1, or the clip length if shorter)
    --headlines  four headlines separated by |   (top one behind the head, then three over the shoulders)
                 default "Claude now edits video|Editors of the future|20 effects. Zero timeline.|Made with Claude Code"
    --ticker     text on the big tape behind the head (default "Breaking news")
    --ticker2    text on the second tape (default "Live")
    --chip       tag on the top headline (default "Breaking")
    --theme      claude (default) | spades
    --no-sfx     skip the slam sounds
*/
const path = require('path');
const fs = require('fs');
const L = require('../lib/render-lib.cjs');

const { opt, flag } = L.args();
const video = opt('video'), matte = opt('matte');
if (!video) { console.error('Need --video (see the top of this file).'); process.exit(1); }
const start = +opt('start', 0);
const dur = Math.min(+opt('dur', 6.1), L.duration(video) - start);
const out = path.resolve(opt('out', 'headline-storm.mp4'));

const params = new URLSearchParams({ render: '1', dur: dur.toFixed(3) });
for (const k of ['headlines', 'ticker', 'ticker2', 'chip', 'theme']) if (opt(k)) params.set(k, opt(k));

// slam times match BANNERS in storm.html
const SLAMS = [0.30, 0.58, 0.86, 1.14, 1.42, 1.70];

(async () => {
  const work = L.workdir('storm-');
  console.log('Extracting frames…');
  const src = L.extract({ video, matte, start, dur, work });
  const frames = Math.round(dur * L.FPS);
  console.log(`Rendering ${frames} frames`);
  const seq = await L.renderFrames({ pageUrl: `06-headline-storm/storm.html?${params}`, work, frames, src });
  const sounds = [];
  if (!flag('no-sfx')) {
    SLAMS.forEach((t, i) => sounds.push(
      L.sfx.whoosh(t - 0.04, 0.26, 0.42),
      L.sfx.thump(t + 0.18, 0.5),
      L.sfx.tone(t + 0.19, 180 + i * 30, 0.08, 0.12)));
    SLAMS.forEach((_, i) => sounds.push(L.sfx.whoosh(dur - 1.2 + i * 0.07, 0.3, 0.2)));
  }
  L.encode({ seq, out, dur, video, start, sounds });
  if (!flag('keep-frames')) fs.rmSync(work, { recursive: true, force: true });
  console.log('Wrote', out);
})().catch(e => { console.error(e); process.exit(1); });

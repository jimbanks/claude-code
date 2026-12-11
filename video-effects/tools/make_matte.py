#!/usr/bin/env python3
"""
Make a black/white subject matte (white = person) from a talking-head clip.

    python3 make_matte.py clip.mp4 clip_matte.mp4

The matte matches the effects' 1080x1920 @ 30fps frame (the clip is scaled
and centre-cropped to fill it), so pass it straight to any effect's
--matte option.

How: Google MediaPipe's selfie segmentation (multiclass, 256x256) for the
person mask, then two guided-filter passes against the real frame to snap
the soft mask to hair, ear and jaw edges, light temporal smoothing to stop
flicker, and a smoothstep to firm up the edge.

Needs:  pip install mediapipe opencv-contrib-python-headless numpy
        ffmpeg on PATH; on Linux servers also libegl1 (apt-get install libegl1)
The model (~16 MB) downloads on first run to ~/.cache/spades-video-effects/.
Works best on a plain background with the subject well lit.
"""
import os
import subprocess
import sys
import urllib.request

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions, vision

W, H, FPS = 1080, 1920, 30
MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/image_segmenter/"
             "selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite")


def model_path():
    d = os.path.expanduser("~/.cache/spades-video-effects")
    p = os.path.join(d, "selfie_multiclass_256x256.tflite")
    if not os.path.exists(p):
        os.makedirs(d, exist_ok=True)
        print("Downloading segmentation model…", flush=True)
        urllib.request.urlretrieve(MODEL_URL, p)
    return p


def main(src, dst):
    vf = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS}"
    dec = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", src, "-vf", vf,
                            "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    enc = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray",
                            "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv420p", dst], stdin=subprocess.PIPE)
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
        base_options=BaseOptions(model_asset_path=model_path()),
        output_confidence_masks=True, running_mode=vision.RunningMode.VIDEO))
    prev, i, size = None, 0, W * H * 3
    while True:
        buf = dec.stdout.read(size)
        if len(buf) < size:
            break
        bgr = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        res = seg.segment_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), int(i * 1000 / FPS))
        background = res.confidence_masks[0].numpy_view().astype(np.float32)
        person = 1.0 - cv2.resize(background, (W, H), interpolation=cv2.INTER_LINEAR)
        guide = bgr.astype(np.float32) / 255.0
        ref = cv2.ximgproc.guidedFilter(guide, person, 12, 1e-3)
        ref = cv2.ximgproc.guidedFilter(guide, ref, 4, 1e-4)
        if prev is not None:
            ref = 0.65 * ref + 0.35 * prev
        prev = ref
        a = np.clip((ref - 0.35) / 0.3, 0, 1)
        a = a * a * (3 - 2 * a)
        enc.stdin.write((a * 255).astype(np.uint8).tobytes())
        i += 1
        if i % 30 == 0:
            print(f"  {i} frames", flush=True)
    enc.stdin.close()
    enc.wait()
    dec.wait()
    print(f"Wrote {dst} ({i} frames)", flush=True)
    os._exit(0)   # skip MediaPipe's noisy interpreter-shutdown handler


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])

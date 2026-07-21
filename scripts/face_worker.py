#!/usr/bin/env python3
"""OpenCV face-detection sidecar for Vide.

Samples frames at a fixed rate and reports the dominant (largest) face box per
sample as normalised [x, y, w, h] in 0..1. Kept dumb and single-purpose so the
native CV dependency stays out of the Node process (ARCHITECTURE.md §11, risk 6).

Usage:
    python3 face_worker.py --video path.mp4 [--fps 4]

Output (stdout, JSON):
    {"fps": 4.0, "width": 1280, "height": 720,
     "faces": [{"t": 0.0, "box": [0.31, 0.12, 0.24, 0.30]}, ...]}
"""
import argparse
import json
import os
import sys


def eprint(*args):
    print(*args, file=sys.stderr, flush=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--video", required=True)
    parser.add_argument("--fps", type=float, default=4.0)
    args = parser.parse_args()

    try:
        import cv2
    except ImportError:
        eprint("opencv not installed. Run: pip install 'opencv-python-headless<5'")
        return 3

    if not hasattr(cv2, "CascadeClassifier"):
        eprint("this OpenCV build lacks CascadeClassifier; install opencv-python-headless<5")
        return 4

    # Prefer the cascade bundled with Vide (works even when OpenCV drops its own,
    # as OpenCV 5 did), then fall back to the OpenCV-shipped location.
    here = os.path.dirname(os.path.abspath(__file__))
    candidates = [
        os.path.join(here, "..", "assets", "models", "haarcascade_frontalface_default.xml"),
        getattr(getattr(cv2, "data", None), "haarcascades", "") + "haarcascade_frontalface_default.xml",
    ]
    cascade_path = next((p for p in candidates if p and os.path.exists(p)), None)
    if not cascade_path:
        eprint("no haar cascade found (assets/models or cv2.data)")
        return 4
    detector = cv2.CascadeClassifier(cascade_path)
    if detector.empty():
        eprint(f"failed to load cascade at {cascade_path}")
        return 4

    cap = cv2.VideoCapture(args.video)
    if not cap.isOpened():
        eprint(f"could not open video: {args.video}")
        return 5

    src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 0
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 0
    step = max(1, int(round(src_fps / max(0.5, args.fps))))

    faces = []
    idx = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if idx % step == 0:
            t = idx / src_fps
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            detections = detector.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(60, 60))
            if len(detections) > 0:
                # Dominant face = largest area.
                x, y, w, h = max(detections, key=lambda d: d[2] * d[3])
                faces.append(
                    {
                        "t": round(t, 3),
                        "box": [
                            round(x / max(1, width), 4),
                            round(y / max(1, height), 4),
                            round(w / max(1, width), 4),
                            round(h / max(1, height), 4),
                        ],
                    }
                )
        idx += 1

    cap.release()
    json.dump({"fps": args.fps, "width": width, "height": height, "faces": faces}, sys.stdout)
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())

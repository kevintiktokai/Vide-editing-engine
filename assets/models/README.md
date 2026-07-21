# Models

`haarcascade_frontalface_default.xml` — the OpenCV frontal-face Haar cascade,
bundled so face auto-reframe (`--reframe face|auto`) works offline even on OpenCV
builds that no longer ship cascades (OpenCV 5 dropped them). Licensed under the
OpenCV **BSD-3-Clause** license (© Intel Corporation); see the header inside the XML.

Face detection runs via `scripts/face_worker.py` and needs a Python OpenCV with the
classic API: `pip install 'opencv-python-headless<5'`. The sidecar prefers this
bundled cascade, then falls back to the OpenCV-shipped location.

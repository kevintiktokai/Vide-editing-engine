#!/usr/bin/env python3
"""Faster-Whisper sidecar for Vide.

Reads a WAV path + options, writes a single JSON blob with word-level timestamps
to stdout. Kept intentionally dumb: it does transcription and nothing else, so the
native ML dependency stays out of the Node process (ARCHITECTURE.md §13, risk 4).

Usage:
    python3 whisper_worker.py --audio path.wav --model base --compute int8 [--language en]

Output (stdout, JSON):
    {"language": "en", "duration": 12.3,
     "segments": [{"start": 0.0, "end": 2.1, "text": " Hi there",
                   "words": [{"start": 0.0, "end": 0.3, "word": "Hi", "probability": 0.98}, ...]}]}
"""
import argparse
import json
import sys


def eprint(*args):
    print(*args, file=sys.stderr, flush=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--audio", required=True)
    parser.add_argument("--model", default="base")
    parser.add_argument("--compute", default="int8")
    parser.add_argument("--language", default=None)
    parser.add_argument("--device", default="auto")
    args = parser.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        eprint("faster-whisper not installed. Run: pip install faster-whisper")
        return 3

    try:
        model = WhisperModel(args.model, device=args.device, compute_type=args.compute)
    except Exception as exc:  # noqa: BLE001 - surface any load error to Node
        eprint(f"failed to load whisper model '{args.model}': {exc}")
        return 4

    try:
        segments_iter, info = model.transcribe(
            args.audio,
            language=args.language,
            word_timestamps=True,
            vad_filter=True,
        )
    except Exception as exc:  # noqa: BLE001
        eprint(f"transcription failed: {exc}")
        return 5

    out_segments = []
    for seg in segments_iter:
        words = []
        for w in (seg.words or []):
            words.append(
                {
                    "start": float(w.start),
                    "end": float(w.end),
                    "word": w.word,
                    "probability": float(getattr(w, "probability", 0.0) or 0.0),
                }
            )
        out_segments.append(
            {
                "start": float(seg.start),
                "end": float(seg.end),
                "text": seg.text,
                "words": words,
            }
        )

    result = {
        "language": info.language,
        "duration": float(getattr(info, "duration", 0.0) or 0.0),
        "segments": out_segments,
    }
    json.dump(result, sys.stdout)
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())

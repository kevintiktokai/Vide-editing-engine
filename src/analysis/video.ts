import { execa } from 'execa';
import { stageLogger } from '../utils/logger.js';
import { packageFile } from '../utils/paths.js';
import { FaceSampleSchema, type FaceSample } from '../schema/analysis.js';

const log = stageLogger('analysis-video');

interface FaceWorkerOutput {
  fps: number;
  width: number;
  height: number;
  faces: Array<{ t: number; box: [number, number, number, number] }>;
}

/** Whether the OpenCV face sidecar can run on this host. */
export async function isFaceDetectionAvailable(python = process.env.VIDE_PYTHON ?? 'python3'): Promise<boolean> {
  try {
    const res = await execa(python, ['-c', 'import cv2'], { reject: false, timeout: 10_000 });
    return res.exitCode === 0;
  } catch {
    return false;
  }
}

/**
 * Detect face boxes over time via the OpenCV sidecar. Optional and capability-gated
 * (ARCHITECTURE.md §11, risk 6): returns [] if OpenCV isn't available, so nothing
 * downstream breaks — auto-reframe simply falls back to a static centre crop.
 */
export async function detectFaces(
  videoPath: string,
  opts: { sampleFps?: number; python?: string; signal?: AbortSignal } = {},
): Promise<FaceSample[]> {
  const python = opts.python ?? process.env.VIDE_PYTHON ?? 'python3';
  const script = packageFile('scripts', 'face_worker.py');
  const res = await execa(
    python,
    [script, '--video', videoPath, '--fps', String(opts.sampleFps ?? 4)],
    { reject: false, cancelSignal: opts.signal, maxBuffer: 32 * 1024 * 1024 },
  );

  if (res.exitCode !== 0) {
    log.warn({ exitCode: res.exitCode, stderr: res.stderr?.slice(0, 200) }, 'face detection failed; skipping');
    return [];
  }

  try {
    const parsed = JSON.parse(res.stdout) as FaceWorkerOutput;
    const faces = parsed.faces.map((f) => FaceSampleSchema.parse(f));
    log.info({ samples: faces.length }, 'face detection complete');
    return faces;
  } catch (err) {
    log.warn({ err }, 'could not parse face worker output; skipping');
    return [];
  }
}

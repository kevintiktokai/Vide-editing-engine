import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { VideError } from '../../utils/errors.js';
import { stageLogger } from '../../utils/logger.js';
import { packageFile } from '../../utils/paths.js';
import type { RenderGraph } from '../../pipeline/renderGraph.js';
import { toRemotionProps, type RemotionOverlayRenderer } from './index.js';

const log = stageLogger('remotion');

/**
 * Locate a chrome-headless-shell to drive Remotion. The full Chromium binary has
 * dropped old-headless mode, so we specifically look for a `headless_shell` (e.g.
 * the pre-installed Playwright one). Returns undefined to let Remotion use its own.
 */
function resolveBrowser(): string | undefined {
  if (process.env.VIDE_CHROME && existsSync(process.env.VIDE_CHROME)) return process.env.VIDE_CHROME;

  const base = process.env.PLAYWRIGHT_BROWSERS_PATH ?? '/opt/pw-browsers';
  try {
    for (const entry of readdirSync(base)) {
      if (!entry.startsWith('chromium_headless_shell')) continue;
      const candidate = join(base, entry, 'chrome-linux', 'headless_shell');
      if (existsSync(candidate)) return candidate;
    }
  } catch {
    /* base dir not present */
  }
  return undefined;
}

/**
 * Concrete Remotion overlay backend. Heavy deps (@remotion/bundler, @remotion/renderer)
 * are loaded lazily so the default FFmpeg path never pays for them and a missing
 * install degrades gracefully to `isAvailable() === false`.
 */
export class RemotionRenderer implements RemotionOverlayRenderer {
  private readonly entryPoint = packageFile('remotion', 'index.ts');

  async isAvailable(): Promise<boolean> {
    if (!existsSync(this.entryPoint)) return false;
    try {
      await import('@remotion/bundler');
      await import('@remotion/renderer');
      return true;
    } catch {
      return false;
    }
  }

  async renderOverlay(graph: RenderGraph, outPath: string): Promise<string> {
    let bundleFn: typeof import('@remotion/bundler').bundle;
    let renderMedia: typeof import('@remotion/renderer').renderMedia;
    let selectComposition: typeof import('@remotion/renderer').selectComposition;
    try {
      ({ bundle: bundleFn } = await import('@remotion/bundler'));
      ({ renderMedia, selectComposition } = await import('@remotion/renderer'));
    } catch (cause) {
      throw new VideError('E_RENDER_FAILED', 'Remotion packages are not installed', {
        cause,
        hint: 'pnpm add -D remotion @remotion/bundler @remotion/renderer react react-dom',
      });
    }

    const browserExecutable = resolveBrowser();
    const inputProps = toRemotionProps(graph);
    const chromiumOptions = { gl: 'angle' as const };

    log.info({ browserExecutable: browserExecutable ?? '(remotion default)' }, 'bundling overlay');
    const serveUrl = await bundleFn({ entryPoint: this.entryPoint });

    const composition = await selectComposition({
      serveUrl,
      id: 'overlay',
      inputProps,
      browserExecutable,
      chromiumOptions,
    });

    log.info({ frames: composition.durationInFrames }, 'rendering transparent overlay (ProRes 4444)');
    await renderMedia({
      composition,
      serveUrl,
      codec: 'prores',
      proResProfile: '4444', // carries an alpha channel
      pixelFormat: 'yuva444p10le',
      imageFormat: 'png', // required for a transparent overlay
      outputLocation: outPath,
      inputProps,
      browserExecutable,
      chromiumOptions,
    });

    return outPath;
  }
}

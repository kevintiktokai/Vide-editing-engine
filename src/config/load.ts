import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { stageLogger } from '../utils/logger.js';
import { VideError } from '../utils/errors.js';
import { parseConfig } from '../schema/validate.js';
import type { VideConfig, VideConfigInput } from '../schema/config.js';
import { resolvePreset } from './presets.js';

const log = stageLogger('config');

/** CLI-level overrides that win over everything (only set what the user passed). */
export interface ConfigOverrides {
  preset?: string;
  captionStyle?: VideConfigInput['captionStyle'];
  colorPreset?: VideConfigInput['colorPreset'];
  exportTarget?: VideConfigInput['exportTarget'];
  director?: 'rule' | 'llm';
  model?: string;
  removeSilence?: boolean;
  removeFillers?: boolean;
  addCaptions?: boolean;
  addOutro?: boolean;
  reframe?: VideConfig['reframe'];
  autoBroll?: boolean;
  quality?: VideConfig['quality'];
  trim?: VideConfig['trim'];
  corrections?: Record<string, string>;
  overlayEngine?: VideConfig['overlayEngine'];
  keepTemp?: boolean;
  whisperModel?: VideConfig['whisper']['model'];
}

/**
 * Resolve the effective config by layering (later wins, ARCHITECTURE.md §10):
 *   built-in defaults -> preset bundle -> project config file -> CLI overrides.
 */
export function loadConfig(overrides: ConfigOverrides = {}, configPath?: string): VideConfig {
  // 1. Base defaults from the schema.
  const base: VideConfigInput = {};

  // 2. Project config file (vide.config.json in cwd, or an explicit path).
  const fileConfig = readConfigFile(configPath);

  // 3. Preset bundle expands into the three dimensions.
  const presetName = overrides.preset ?? fileConfig.preset ?? base.preset;
  const bundle = presetName ? resolvePreset(presetName) : null;
  if (presetName && !bundle) {
    log.warn({ preset: presetName }, 'unknown preset; using defaults for its dimensions');
  }

  // 4. Merge, with CLI overrides winning.
  const merged: VideConfigInput = {
    ...base,
    ...fileConfig,
    ...(presetName ? { preset: presetName } : {}),
    ...(bundle ?? {}),
    ...(overrides.captionStyle ? { captionStyle: overrides.captionStyle } : {}),
    ...(overrides.colorPreset ? { colorPreset: overrides.colorPreset } : {}),
    ...(overrides.exportTarget ? { exportTarget: overrides.exportTarget } : {}),
    ...(overrides.removeSilence !== undefined ? { removeSilence: overrides.removeSilence } : {}),
    ...(overrides.removeFillers !== undefined ? { removeFillers: overrides.removeFillers } : {}),
    ...(overrides.addCaptions !== undefined ? { addCaptions: overrides.addCaptions } : {}),
    ...(overrides.addOutro !== undefined ? { addOutro: overrides.addOutro } : {}),
    ...(overrides.reframe ? { reframe: overrides.reframe } : {}),
    ...(overrides.autoBroll !== undefined ? { autoBroll: overrides.autoBroll } : {}),
    ...(overrides.quality ? { quality: overrides.quality } : {}),
    ...(overrides.trim ? { trim: overrides.trim } : {}),
    // Corrections merge file-config entries with CLI --fix entries (CLI wins per phrase).
    corrections: { ...(fileConfig.corrections ?? {}), ...(overrides.corrections ?? {}) },
    ...(overrides.overlayEngine ? { overlayEngine: overrides.overlayEngine } : {}),
    ...(overrides.keepTemp !== undefined ? { keepTemp: overrides.keepTemp } : {}),
    provider: {
      ...(fileConfig.provider ?? {}),
      ...(overrides.director ? { director: overrides.director } : {}),
      ...(overrides.model ? { model: overrides.model } : {}),
    },
    whisper: {
      ...(fileConfig.whisper ?? {}),
      ...(overrides.whisperModel ? { model: overrides.whisperModel } : {}),
    },
  };

  return parseConfig(merged);
}

function readConfigFile(configPath?: string): VideConfigInput {
  const path = configPath ?? resolve('vide.config.json');
  if (!existsSync(path)) {
    if (configPath) {
      throw new VideError('E_CONFIG_INVALID', `Config file not found: ${configPath}`);
    }
    return {};
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as VideConfigInput;
  } catch (cause) {
    throw new VideError('E_CONFIG_INVALID', `Failed to parse config file: ${path}`, { cause });
  }
}

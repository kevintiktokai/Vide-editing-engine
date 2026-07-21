import pino from 'pino';

export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'silent';

function resolveLevel(): LogLevel {
  const env = (process.env.VIDE_LOG_LEVEL ?? 'info').toLowerCase();
  const allowed: LogLevel[] = ['trace', 'debug', 'info', 'warn', 'error', 'silent'];
  return (allowed as string[]).includes(env) ? (env as LogLevel) : 'info';
}

/**
 * Root logger. Pretty-prints in a TTY, emits structured JSON otherwise so a
 * future server/queue can consume the stream. Child loggers are tagged per stage.
 */
export const logger = pino({
  level: resolveLevel(),
  base: undefined, // drop pid/hostname noise
  transport: process.stdout.isTTY
    ? {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'stage' },
      }
    : undefined,
});

export type Logger = pino.Logger;

/** Tag a logger with the pipeline stage it belongs to. */
export function stageLogger(stage: string): Logger {
  return logger.child({ stage });
}

export function setLogLevel(level: LogLevel): void {
  logger.level = level;
}

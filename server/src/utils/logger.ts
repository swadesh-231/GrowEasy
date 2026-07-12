/**
 * Tiny structured logger. Keeps a single formatting convention across the app
 * without pulling in a heavy dependency. Levels map to console methods so
 * platform log collectors (Railway, Docker) capture them correctly.
 */
type Level = "debug" | "info" | "warn" | "error";

function emit(level: Level, message: string, meta?: Record<string, unknown>) {
  const line = `${new Date().toISOString()} [${level.toUpperCase()}] ${message}`;
  const args = meta ? [line, meta] : [line];
  if (level === "error") console.error(...args);
  else if (level === "warn") console.warn(...args);
  else console.log(...args);
}

export const logger = {
  debug: (m: string, meta?: Record<string, unknown>) => emit("debug", m, meta),
  info: (m: string, meta?: Record<string, unknown>) => emit("info", m, meta),
  warn: (m: string, meta?: Record<string, unknown>) => emit("warn", m, meta),
  error: (m: string, meta?: Record<string, unknown>) => emit("error", m, meta),
};

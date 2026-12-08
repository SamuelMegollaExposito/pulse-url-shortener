/**
 * Structured logger port (subset of pino's API).
 */
export interface Logger {
  info(context: object, message?: string): void;
  warn(context: object, message?: string): void;
  error(context: object, message?: string): void;
}

/**
 * Base class of every expected (operational) error raised by the application layer.
 *
 * @description Use cases throw subclasses of `AppError`; the centralized HTTP error handler maps
 * them to a status code and a stable machine-readable `code`, so business logic never depends
 * on the transport layer.
 */
export class AppError extends Error {
  /**
   * @param statusCode - HTTP status code that best represents the failure.
   * @param code - Stable, machine-readable error identifier (e.g. `LINK_NOT_FOUND`).
   * @param message - Human readable description, safe to expose to API clients.
   * @param details - Optional structured context (validation issues, limits, ...).
   */
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** 400 — the request payload is syntactically valid JSON but semantically invalid. */
export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

/** 401 — missing, expired or invalid credentials. */
export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', code = 'UNAUTHORIZED') {
    super(401, code, message);
  }
}

/** 403 — the caller is authenticated but does not own the resource. */
export class ForbiddenError extends AppError {
  constructor(message = 'You do not have access to this resource') {
    super(403, 'FORBIDDEN', message);
  }
}

/** 404 — the resource does not exist. */
export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', code = 'NOT_FOUND') {
    super(404, code, message);
  }
}

/** 409 — uniqueness violation (e.g. e-mail or custom slug already taken). */
export class ConflictError extends AppError {
  constructor(message: string, code = 'CONFLICT') {
    super(409, code, message);
  }
}

/** 410 — the resource existed but is no longer available (expired / disabled link). */
export class GoneError extends AppError {
  constructor(message: string, code = 'GONE') {
    super(410, code, message);
  }
}

/** 429 — the caller exceeded its rate-limit budget. */
export class RateLimitError extends AppError {
  /**
   * @param retryAfterSeconds - Seconds the client should wait before retrying.
   */
  constructor(public readonly retryAfterSeconds: number) {
    super(429, 'RATE_LIMITED', 'Too many requests, please slow down', { retryAfterSeconds });
  }
}

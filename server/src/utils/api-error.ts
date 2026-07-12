/** Canonical error codes surfaced to the client in `{ error: { code, message } }`. */
export type ApiErrorCode =
  | "INVALID_FILE"
  | "EMPTY_CSV"
  | "FILE_TOO_LARGE"
  | "TOO_MANY_ROWS"
  | "JOB_NOT_FOUND"
  | "INTERNAL";

/**
 * Operational error with an HTTP status and a stable machine-readable code.
 * Thrown anywhere in the request lifecycle; the central error middleware
 * translates it into the uniform error envelope.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Raised inside the AI layer; retryable failures are detected via `retryable`. */
export class AiError extends Error {
  constructor(
    message: string,
    public readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "AiError";
  }
}

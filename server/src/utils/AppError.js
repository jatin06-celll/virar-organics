/**
 * Operational error carrying an HTTP status code, contract error code,
 * and any extra fields required by docs/API_CONTRACT.md (e.g. out-of-stock items).
 */
export class AppError extends Error {
  constructor(status, message, code = undefined, extra = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.extra = extra;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

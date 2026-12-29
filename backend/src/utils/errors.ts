export class HttpError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, details?: unknown, code = 'BAD_REQUEST'): HttpError {
  return new HttpError(400, code, message, details);
}

export function unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED'): HttpError {
  return new HttpError(401, code, message);
}

export function forbidden(message = 'Access denied', code = 'FORBIDDEN'): HttpError {
  return new HttpError(403, code, message);
}

export function notFound(message = 'Resource not found', code = 'NOT_FOUND'): HttpError {
  return new HttpError(404, code, message);
}

export function conflict(message: string, code = 'CONFLICT'): HttpError {
  return new HttpError(409, code, message);
}

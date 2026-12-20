/** Typed API errors rendered as `{ error: { code, message, details? }, requestId }`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static badRequest(message: string, details?: unknown) {
    return new ApiError(400, 'bad_request', message, details);
  }
  static validation(message: string, details?: unknown) {
    return new ApiError(422, 'validation_failed', message, details);
  }
  static unauthorized(message = 'Authentication required.') {
    return new ApiError(401, 'unauthorized', message);
  }
  static forbidden(message = 'You are not allowed to do that.') {
    return new ApiError(403, 'forbidden', message);
  }
  static notFound(message = 'Not found.') {
    return new ApiError(404, 'not_found', message);
  }
  static conflict(message: string, details?: unknown) {
    return new ApiError(409, 'conflict', message, details);
  }
  static tooLarge(message: string) {
    return new ApiError(413, 'payload_too_large', message);
  }
  static tooMany(message = 'Too many requests. Slow down and try again.') {
    return new ApiError(429, 'rate_limited', message);
  }
  static unavailable(message: string, details?: unknown) {
    return new ApiError(503, 'unavailable', message, details);
  }
  static internal(message = 'Internal server error.') {
    return new ApiError(500, 'internal_error', message);
  }
}

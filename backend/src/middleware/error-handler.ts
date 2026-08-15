/**
 * Global error-handling middleware for Express.
 *
 * Requirements: 10.3, 10.4, 10.5
 */

import { Request, Response, NextFunction } from 'express';
import { createErrorResponse, ErrorCode } from '../types/api.js';

/**
 * Map of known error codes to HTTP status codes.
 */
const ERROR_CODE_STATUS_MAP: Record<string, number> = {
  VALIDATION_ERROR: 400,
  NO_FILE_PROVIDED: 400,
  FILE_TOO_LARGE: 400,
  UNSUPPORTED_FORMAT: 400,
  NOT_FOUND: 404,
  STORAGE_ERROR: 500,
  VISION_API_ERROR: 502,
  VISION_API_TIMEOUT: 504,
  REPORT_API_ERROR: 502,
  REPORT_API_TIMEOUT: 504,
  REPORT_GENERATION_FAILED: 500,
  HISTORY_STORAGE_ERROR: 500,
};

/**
 * Custom error interface for application-level errors with a code property.
 */
export interface AppError extends Error {
  code?: string;
  details?: Record<string, unknown>;
}

/**
 * Express error-handling middleware (4 params: err, req, res, next).
 * Catches all unhandled errors and returns a standard JSON error envelope.
 */
export function errorHandler(
  err: AppError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const code = err.code;
  let httpStatus = 500;
  let errorCode: ErrorCode = 'STORAGE_ERROR';

  if (code && code in ERROR_CODE_STATUS_MAP) {
    httpStatus = ERROR_CODE_STATUS_MAP[code];
    errorCode = code as ErrorCode;
  }

  const message = err.message || 'An unexpected error occurred';
  const details = err.details || {};

  res.status(httpStatus).json(createErrorResponse(errorCode, message, details));
}

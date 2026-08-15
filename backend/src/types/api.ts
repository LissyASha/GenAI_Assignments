/**
 * API envelope types and error codes for the Visual QA Automation system.
 *
 * Requirements: 10.3, 10.4
 */

// ─── API Response Envelopes ──────────────────────────────────────────────────

export interface SuccessResponse<T> {
  success: true;
  data: T;
}

export interface ErrorResponse {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details: Record<string, unknown>;
  };
}

export type ApiResponse<T> = SuccessResponse<T> | ErrorResponse;

// ─── Error Codes ─────────────────────────────────────────────────────────────

export type ErrorCode =
  | 'NO_FILE_PROVIDED'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FORMAT'
  | 'STORAGE_ERROR'
  | 'VISION_API_ERROR'
  | 'VISION_API_TIMEOUT'
  | 'REPORT_API_ERROR'
  | 'REPORT_API_TIMEOUT'
  | 'REPORT_GENERATION_FAILED'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'HISTORY_STORAGE_ERROR';

// ─── Helper Functions ────────────────────────────────────────────────────────

/**
 * Creates a success response envelope.
 */
export function createSuccessResponse<T>(data: T): SuccessResponse<T> {
  return { success: true, data };
}

/**
 * Creates an error response envelope.
 */
export function createErrorResponse(
  code: ErrorCode,
  message: string,
  details: Record<string, unknown> = {}
): ErrorResponse {
  return { success: false, error: { code, message, details } };
}

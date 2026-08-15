/**
 * 404 handler for unknown routes.
 *
 * Requirements: 10.6
 */

import { Request, Response } from 'express';
import { createErrorResponse } from '../types/api.js';

/**
 * Catch-all middleware that returns a NOT_FOUND error envelope
 * for any unmatched route.
 */
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json(
    createErrorResponse('NOT_FOUND', `Route not found: ${req.method} ${req.path}`, {
      method: req.method,
      path: req.path,
    })
  );
}

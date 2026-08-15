/**
 * History route — GET /api/v1/history
 *
 * Returns paginated comparison history records sorted by timestamp descending.
 * Accepts `page` and `pageSize` query parameters with defaults and validation.
 *
 * Requirements: 10.2, 13.5
 */

import { Router, Request, Response } from 'express';
import { HistoryStore, HistoryStorageError } from '../services/history-store.js';
import { createSuccessResponse, createErrorResponse } from '../types/api.js';
import { config } from '../config/index.js';

const historyRouter = Router();

/**
 * GET / — List history records with pagination.
 *
 * Query params:
 *  - page (default: 1) — must be a positive integer
 *  - pageSize (default: 20) — must be a positive integer
 *
 * Returns PaginatedHistory in a success envelope, or an error envelope on failure.
 */
historyRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  const rawPage = req.query.page;
  const rawPageSize = req.query.pageSize;

  // Parse and validate page
  const page = rawPage !== undefined ? Number(rawPage) : 1;
  if (!Number.isInteger(page) || page < 1) {
    res.status(400).json(
      createErrorResponse(
        'VALIDATION_ERROR',
        'Query parameter "page" must be a positive integer',
        { received: rawPage }
      )
    );
    return;
  }

  // Parse and validate pageSize
  const pageSize = rawPageSize !== undefined ? Number(rawPageSize) : 20;
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    res.status(400).json(
      createErrorResponse(
        'VALIDATION_ERROR',
        'Query parameter "pageSize" must be a positive integer',
        { received: rawPageSize }
      )
    );
    return;
  }

  try {
    const store = new HistoryStore(config.history.storagePath, config.history.retentionDays);
    const result = await store.list(page, pageSize);
    res.status(200).json(createSuccessResponse(result));
  } catch (error) {
    if (error instanceof HistoryStorageError) {
      res.status(500).json(
        createErrorResponse(
          'HISTORY_STORAGE_ERROR',
          error.message,
          {}
        )
      );
      return;
    }
    res.status(500).json(
      createErrorResponse(
        'HISTORY_STORAGE_ERROR',
        'An unexpected error occurred while retrieving history',
        {}
      )
    );
  }
});

export default historyRouter;

/**
 * Report download routes — GET /api/v1/reports/:id and GET /api/v1/reports/:id/download
 *
 * Provides endpoints to retrieve report metadata and download the generated HTML report file.
 * Reports are stored on the filesystem under the configured history storage path.
 *
 * Requirements: 10.2, 8.9, 8.10
 */

import { Router, Request, Response } from 'express';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { createSuccessResponse, createErrorResponse } from '../types/api.js';
import { config } from '../config/index.js';

/** Report metadata stored as JSON alongside the HTML file. */
export interface ReportMetadata {
  id: string;
  createdAt: string;
  mode: string;
  filename: string;
  storedPath: string;
  findingsCount: number;
  severityDistribution: Record<number, number>;
}

const reportsRouter = Router();

/**
 * GET /:id — Retrieve report metadata by ID.
 *
 * Reads the metadata JSON file for the given report ID from the reports storage directory.
 * Returns 404 if the report does not exist.
 */
reportsRouter.get('/:id', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const reportsDir = join(config.history.storagePath, 'reports');
  const metadataPath = join(reportsDir, `${id}.meta.json`);

  if (!existsSync(metadataPath)) {
    res.status(404).json(
      createErrorResponse('NOT_FOUND', `Report with id "${id}" not found`, { reportId: id })
    );
    return;
  }

  try {
    const raw = await readFile(metadataPath, 'utf-8');
    const metadata: ReportMetadata = JSON.parse(raw);
    res.status(200).json(createSuccessResponse(metadata));
  } catch {
    res.status(500).json(
      createErrorResponse('REPORT_GENERATION_FAILED', 'Failed to read report metadata', { reportId: id })
    );
  }
});

/**
 * GET /:id/download — Download the HTML report file.
 *
 * Serves the generated HTML report with Content-Type: text/html and
 * Content-Disposition: attachment header using the original filename pattern:
 * vqa-report-{mode}-{timestamp}.html
 *
 * Returns 404 if the report does not exist.
 */
reportsRouter.get('/:id/download', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const reportsDir = join(config.history.storagePath, 'reports');
  const metadataPath = join(reportsDir, `${id}.meta.json`);

  if (!existsSync(metadataPath)) {
    res.status(404).json(
      createErrorResponse('NOT_FOUND', `Report with id "${id}" not found`, { reportId: id })
    );
    return;
  }

  try {
    const raw = await readFile(metadataPath, 'utf-8');
    const metadata: ReportMetadata = JSON.parse(raw);
    const htmlPath = join(reportsDir, metadata.filename);

    if (!existsSync(htmlPath)) {
      res.status(404).json(
        createErrorResponse('NOT_FOUND', 'Report HTML file not found on disk', { reportId: id, filename: metadata.filename })
      );
      return;
    }

    const htmlContent = await readFile(htmlPath);

    res.setHeader('Content-Type', 'text/html');
    res.setHeader('Content-Disposition', `attachment; filename="${metadata.filename}"`);
    res.status(200).send(htmlContent);
  } catch {
    res.status(500).json(
      createErrorResponse('REPORT_GENERATION_FAILED', 'Failed to read report file', { reportId: id })
    );
  }
});

export default reportsRouter;

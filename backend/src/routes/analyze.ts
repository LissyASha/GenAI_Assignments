/**
 * Analyze routes — POST /api/v1/analyze/new-feature, POST /api/v1/analyze/regression
 *
 * Accepts JSON bodies with fileId references, resolves uploaded images,
 * runs vision/pixel/text/hybrid analysis, and returns findings in success envelopes.
 *
 * Requirements: 10.2, 3.1, 3.3, 4.1, 5.1, 6.1
 */

import { Router } from 'express';
import type { Request, Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { config } from '../config/index.js';
import { createVisionService } from '../services/vision-service.js';
import { compare } from '../services/pixel-comparator.js';
import { createTextExtractor } from '../services/text-extractor.js';
import { createHybridAnalyzer, BothAnalysesFailedError } from '../services/hybrid-analyzer.js';
import { createSuccessResponse, createErrorResponse } from '../types/api.js';
import type { LLMError } from '../types/index.js';

const analyzeRouter = Router();

/**
 * Resolves an uploaded file from storage by fileId.
 * Scans the upload directory for a file whose name starts with the given fileId.
 *
 * @returns The full path to the file, or null if not found.
 */
async function resolveFilePath(fileId: string): Promise<string | null> {
  const storagePath = config.upload.storagePath;

  try {
    const files = await fs.readdir(storagePath);
    const match = files.find((f) => f.startsWith(fileId));

    if (!match) {
      return null;
    }

    return path.join(storagePath, match);
  } catch {
    return null;
  }
}

/**
 * POST /new-feature
 *
 * Analyzes a previously uploaded image for visual QA issues.
 * Expects JSON body: { fileId: string }
 */
analyzeRouter.post('/new-feature', async (req: Request, res: Response): Promise<void> => {
  const { fileId } = req.body;

  // Validate fileId is present
  if (!fileId || typeof fileId !== 'string' || fileId.trim() === '') {
    res.status(400).json(
      createErrorResponse(
        'VALIDATION_ERROR',
        'fileId is required and must be a non-empty string',
        { field: 'fileId' }
      )
    );
    return;
  }

  // Resolve the image file from storage
  const filePath = await resolveFilePath(fileId.trim());

  if (!filePath) {
    res.status(404).json(
      createErrorResponse(
        'NOT_FOUND',
        `No uploaded file found for fileId: ${fileId}`,
        { fileId }
      )
    );
    return;
  }

  try {
    // Read the image buffer from disk
    const imageBuffer = await fs.readFile(filePath);

    // Run vision analysis
    const visionService = createVisionService();
    const findings = await visionService.analyzeImage(imageBuffer, filePath);

    // Return findings in success envelope
    res.status(200).json(createSuccessResponse({ findings }));
  } catch (error: unknown) {
    // Handle LLMError from vision service
    if (error && typeof error === 'object' && 'code' in error && 'provider' in error) {
      const llmError = error as LLMError;

      if (llmError.code === 'VISION_API_TIMEOUT') {
        res.status(504).json(
          createErrorResponse(
            'VISION_API_TIMEOUT',
            llmError.message,
            { provider: llmError.provider }
          )
        );
        return;
      }

      res.status(502).json(
        createErrorResponse(
          'VISION_API_ERROR',
          llmError.message,
          { provider: llmError.provider }
        )
      );
      return;
    }

    // Unexpected errors
    res.status(502).json(
      createErrorResponse(
        'VISION_API_ERROR',
        'An unexpected error occurred during image analysis',
        { error: error instanceof Error ? error.message : String(error) }
      )
    );
  }
});

/**
 * Valid regression analysis modes.
 */
const VALID_MODES = ['pixel', 'text-diff', 'hybrid'] as const;
type RegressionMode = typeof VALID_MODES[number];

/**
 * POST /regression
 *
 * Performs regression analysis between a baseline and current image.
 * Expects JSON body: { baselineFileId: string, currentFileId: string, mode: 'pixel' | 'text-diff' | 'hybrid' }
 *
 * Requirements: 10.2, 4.1, 5.1, 6.1
 */
analyzeRouter.post('/regression', async (req: Request, res: Response): Promise<void> => {
  const { baselineFileId, currentFileId, mode } = req.body;

  // ── Validate required fields ───────────────────────────────────────────────
  const missingFields: string[] = [];

  if (!baselineFileId || typeof baselineFileId !== 'string' || baselineFileId.trim() === '') {
    missingFields.push('baselineFileId');
  }
  if (!currentFileId || typeof currentFileId !== 'string' || currentFileId.trim() === '') {
    missingFields.push('currentFileId');
  }
  if (!mode || typeof mode !== 'string' || mode.trim() === '') {
    missingFields.push('mode');
  }

  if (missingFields.length > 0) {
    res.status(400).json(
      createErrorResponse(
        'VALIDATION_ERROR',
        `Missing or invalid required fields: ${missingFields.join(', ')}`,
        { missingFields }
      )
    );
    return;
  }

  // Validate mode value
  if (!VALID_MODES.includes(mode as RegressionMode)) {
    res.status(400).json(
      createErrorResponse(
        'VALIDATION_ERROR',
        `Invalid mode: "${mode}". Must be one of: ${VALID_MODES.join(', ')}`,
        { field: 'mode', validValues: [...VALID_MODES] }
      )
    );
    return;
  }

  // ── Resolve both files ─────────────────────────────────────────────────────
  const baselinePath = await resolveFilePath(baselineFileId.trim());
  if (!baselinePath) {
    res.status(404).json(
      createErrorResponse(
        'NOT_FOUND',
        `No uploaded file found for baselineFileId: ${baselineFileId}`,
        { field: 'baselineFileId', fileId: baselineFileId }
      )
    );
    return;
  }

  const currentPath = await resolveFilePath(currentFileId.trim());
  if (!currentPath) {
    res.status(404).json(
      createErrorResponse(
        'NOT_FOUND',
        `No uploaded file found for currentFileId: ${currentFileId}`,
        { field: 'currentFileId', fileId: currentFileId }
      )
    );
    return;
  }

  // ── Route to appropriate service based on mode ─────────────────────────────
  try {
    let result: unknown;
    let pixelResult: any = null;

    switch (mode as RegressionMode) {
      case 'pixel': {
        pixelResult = await compare(baselinePath, currentPath, {
          diffThreshold: config.pixel.diffThreshold,
          storagePath: config.upload.storagePath,
        });
        result = pixelResult;
        break;
      }

      case 'text-diff': {
        const visionService = createVisionService();
        const textExtractor = createTextExtractor(visionService);
        result = await textExtractor.extractFromPair(baselinePath, currentPath);
        break;
      }

      case 'hybrid': {
        const visionServiceForHybrid = createVisionService();
        const textExtractorForHybrid = createTextExtractor(visionServiceForHybrid);
        const hybridAnalyzer = createHybridAnalyzer(
          {
            diffThreshold: config.pixel.diffThreshold,
            storagePath: config.upload.storagePath,
            analysisTimeoutMs: config.hybrid.analysisTimeoutMs,
          },
          textExtractorForHybrid
        );
        result = await hybridAnalyzer.analyze(baselinePath, currentPath);
        if ((result as any).pixelDiff) pixelResult = (result as any).pixelDiff;
        break;
      }
    }

    // Read images as base64 for the response
    const baselineBuffer = await fs.readFile(baselinePath);
    const currentBuffer = await fs.readFile(currentPath);
    const images: { baseline: string; current: string; diff: string } = {
      baseline: baselineBuffer.toString('base64'),
      current: currentBuffer.toString('base64'),
      diff: '',
    };

    // Read diff image if pixel comparison was done
    if (pixelResult && pixelResult.diffImagePath) {
      try {
        const diffBuffer = await fs.readFile(pixelResult.diffImagePath);
        images.diff = diffBuffer.toString('base64');
      } catch {
        // diff image may not exist if comparison had issues
      }
    }

    // Generate HTML report
    const { ReportGenerator } = await import('../services/report-generator.js');
    const { storeReport } = await import('../services/report-store.js');
    const generator = new ReportGenerator();

    const reportMode = mode === 'text-diff' ? 'text-diff' : mode === 'hybrid' ? 'hybrid' : 'pixel';
    const reportData = {
      timestamp: new Date().toISOString(),
      mode: reportMode as any,
      thresholds: {
        pixelDiffThreshold: config.pixel.diffThreshold,
        severityScale: '1-5',
      },
      findings: [] as any[],
      images: pixelResult ? images : undefined,
      pixelDiff: pixelResult || undefined,
      textDiff: (result as any)?.diff || (result as any)?.textDiff?.diff || undefined,
      recommendations: ['Review visual differences between baseline and current screenshots'],
    };

    const htmlBuffer = await generator.generate(reportData);
    const reportMetadata = await storeReport(htmlBuffer, reportMode as any, 0, {});

    // Return results with images and reportId
    res.status(200).json(createSuccessResponse({
      ...result as object,
      images,
      reportId: reportMetadata.id,
    }));
  } catch (error: unknown) {
    // BothAnalysesFailedError → 502
    if (error instanceof BothAnalysesFailedError) {
      res.status(502).json(
        createErrorResponse(
          'VISION_API_ERROR',
          'Both pixel and text analyses failed',
          { errors: error.errors }
        )
      );
      return;
    }

    // LLMError or TextExtractionError → 502
    if (error && typeof error === 'object' && 'code' in error) {
      const typedError = error as { code: string; message: string; provider?: string };

      if (typedError.code === 'VISION_API_ERROR' || typedError.code === 'VISION_API_TIMEOUT') {
        res.status(502).json(
          createErrorResponse(
            typedError.code as 'VISION_API_ERROR' | 'VISION_API_TIMEOUT',
            typedError.message,
            { provider: typedError.provider ?? 'unknown' }
          )
        );
        return;
      }
    }

    // Handle LLMError from vision service (has provider field)
    if (error && typeof error === 'object' && 'provider' in error && 'message' in error) {
      const llmError = error as LLMError;
      res.status(502).json(
        createErrorResponse(
          'VISION_API_ERROR',
          llmError.message,
          { provider: llmError.provider }
        )
      );
      return;
    }

    // Other errors → 500
    res.status(500).json(
      createErrorResponse(
        'VISION_API_ERROR',
        'An unexpected error occurred during regression analysis',
        { error: error instanceof Error ? error.message : String(error) }
      )
    );
  }
});

export default analyzeRouter;

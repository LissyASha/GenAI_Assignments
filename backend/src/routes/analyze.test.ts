/**
 * Unit tests for the POST /new-feature and POST /regression analyze routes.
 * Tests validation, file resolution, service integration, and error handling.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import type { Express } from 'express';
import request from 'supertest';

// Mock config before importing the route
vi.mock('../config/index.js', () => ({
  config: {
    upload: {
      storagePath: '/test/uploads',
      maxSizeMb: 5,
      acceptedFormats: ['png', 'jpg', 'jpeg', 'webp'],
    },
    vision: {
      modelName: 'test-model',
      apiKey: 'test-key',
      apiUrl: 'https://api.test/v1',
      timeoutMs: 5000,
    },
    pixel: {
      diffThreshold: 5,
    },
    hybrid: {
      analysisTimeoutMs: 30000,
    },
  },
}));

// Mock fs/promises
vi.mock('fs/promises', () => ({
  default: {
    readdir: vi.fn(),
    readFile: vi.fn(),
  },
}));

// Mock the vision service
vi.mock('../services/vision-service.js', () => ({
  createVisionService: vi.fn(),
}));

// Mock the pixel comparator
vi.mock('../services/pixel-comparator.js', () => ({
  compare: vi.fn(),
}));

// Mock the text extractor
vi.mock('../services/text-extractor.js', () => ({
  createTextExtractor: vi.fn(),
}));

// Mock the hybrid analyzer
vi.mock('../services/hybrid-analyzer.js', () => ({
  createHybridAnalyzer: vi.fn(),
  BothAnalysesFailedError: class BothAnalysesFailedError extends Error {
    public readonly errors: Array<{ analysis: string; message: string }>;
    constructor(errors: Array<{ analysis: string; message: string }>) {
      super('Both pixel and text analyses failed');
      this.name = 'BothAnalysesFailedError';
      this.errors = errors;
    }
  },
}));

import fs from 'fs/promises';
import { createVisionService } from '../services/vision-service.js';
import { compare } from '../services/pixel-comparator.js';
import { createTextExtractor } from '../services/text-extractor.js';
import { createHybridAnalyzer, BothAnalysesFailedError } from '../services/hybrid-analyzer.js';
import analyzeRouter from './analyze.js';

function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/analyze', analyzeRouter);
  return app;
}

describe('POST /api/v1/analyze/new-feature', () => {
  let app: Express;

  beforeEach(() => {
    app = createApp();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ─── Validation Tests ────────────────────────────────────────────────────

  describe('validation', () => {
    it('should return 400 VALIDATION_ERROR when fileId is missing', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toContain('fileId');
    });

    it('should return 400 VALIDATION_ERROR when fileId is empty string', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId: '' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 VALIDATION_ERROR when fileId is not a string', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId: 123 });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 VALIDATION_ERROR when fileId is whitespace only', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId: '   ' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  // ─── File Resolution Tests ───────────────────────────────────────────────

  describe('file resolution', () => {
    it('should return 404 NOT_FOUND when file does not exist', async () => {
      vi.mocked(fs.readdir).mockResolvedValue([] as unknown as Awaited<ReturnType<typeof fs.readdir>>);

      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId: 'non-existent-id' });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NOT_FOUND');
      expect(res.body.error.details.fileId).toBe('non-existent-id');
    });

    it('should return 404 NOT_FOUND when readdir throws', async () => {
      vi.mocked(fs.readdir).mockRejectedValue(new Error('ENOENT'));

      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId: 'some-id' });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  // ─── Success Tests ───────────────────────────────────────────────────────

  describe('successful analysis', () => {
    it('should return 200 with findings on success', async () => {
      const mockFindings = [
        { category: 'layout', status: 'pass', issues: [] },
        { category: 'alignment', status: 'fail', issues: [{ description: 'Misaligned', location: 'Header' }] },
      ];

      vi.mocked(fs.readdir).mockResolvedValue(
        ['abc-123.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(fs.readFile).mockResolvedValue(Buffer.from('fake-image'));
      vi.mocked(createVisionService).mockReturnValue({
        analyzeImage: vi.fn().mockResolvedValue(mockFindings),
        extractText: vi.fn(),
      } as any);

      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId: 'abc-123' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.findings).toEqual(mockFindings);
    });
  });

  // ─── Error Handling Tests ────────────────────────────────────────────────

  describe('error handling', () => {
    it('should return 504 on VISION_API_TIMEOUT error', async () => {
      vi.mocked(fs.readdir).mockResolvedValue(
        ['file-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(fs.readFile).mockResolvedValue(Buffer.from('fake-image'));
      vi.mocked(createVisionService).mockReturnValue({
        analyzeImage: vi.fn().mockRejectedValue({
          code: 'VISION_API_TIMEOUT',
          message: 'Request to jina timed out',
          provider: 'jina',
        }),
        extractText: vi.fn(),
      } as any);

      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId: 'file-id' });

      expect(res.status).toBe(504);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VISION_API_TIMEOUT');
      expect(res.body.error.details.provider).toBe('jina');
    });

    it('should return 502 on VISION_API_ERROR', async () => {
      vi.mocked(fs.readdir).mockResolvedValue(
        ['file-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(fs.readFile).mockResolvedValue(Buffer.from('fake-image'));
      vi.mocked(createVisionService).mockReturnValue({
        analyzeImage: vi.fn().mockRejectedValue({
          code: 'VISION_API_ERROR',
          message: 'Connection refused',
          provider: 'jina',
        }),
        extractText: vi.fn(),
      } as any);

      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId: 'file-id' });

      expect(res.status).toBe(502);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VISION_API_ERROR');
      expect(res.body.error.details.provider).toBe('jina');
    });

    it('should return 502 on unexpected errors', async () => {
      vi.mocked(fs.readdir).mockResolvedValue(
        ['file-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(fs.readFile).mockResolvedValue(Buffer.from('fake-image'));
      vi.mocked(createVisionService).mockReturnValue({
        analyzeImage: vi.fn().mockRejectedValue(new Error('Unexpected failure')),
        extractText: vi.fn(),
      } as any);

      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId: 'file-id' });

      expect(res.status).toBe(502);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VISION_API_ERROR');
    });
  });
});


describe('POST /api/v1/analyze/regression', () => {
  let app: Express;

  beforeEach(() => {
    app = createApp();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ─── Validation Tests ────────────────────────────────────────────────────

  describe('validation', () => {
    it('should return 400 when baselineFileId is missing', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ currentFileId: 'abc-123', mode: 'pixel' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.missingFields).toContain('baselineFileId');
    });

    it('should return 400 when currentFileId is missing', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'abc-123', mode: 'pixel' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.missingFields).toContain('currentFileId');
    });

    it('should return 400 when mode is missing', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'abc-123', currentFileId: 'def-456' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.missingFields).toContain('mode');
    });

    it('should return 400 when all fields are missing', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.missingFields).toHaveLength(3);
    });

    it('should return 400 when mode is invalid', async () => {
      vi.mocked(fs.readdir).mockResolvedValue(
        ['abc-123.png', 'def-456.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'abc-123', currentFileId: 'def-456', mode: 'invalid-mode' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toContain('Invalid mode');
      expect(res.body.error.details.validValues).toEqual(['pixel', 'text-diff', 'hybrid']);
    });
  });

  // ─── File Resolution Tests ───────────────────────────────────────────────

  describe('file resolution', () => {
    it('should return 404 when baseline file does not exist', async () => {
      vi.mocked(fs.readdir).mockResolvedValue([] as unknown as Awaited<ReturnType<typeof fs.readdir>>);

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'non-existent', currentFileId: 'def-456', mode: 'pixel' });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NOT_FOUND');
      expect(res.body.error.details.field).toBe('baselineFileId');
    });

    it('should return 404 when current file does not exist', async () => {
      // First call finds baseline, second call finds nothing for current
      vi.mocked(fs.readdir)
        .mockResolvedValueOnce(['baseline-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>)
        .mockResolvedValueOnce([] as unknown as Awaited<ReturnType<typeof fs.readdir>>);

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'baseline-id', currentFileId: 'non-existent', mode: 'pixel' });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NOT_FOUND');
      expect(res.body.error.details.field).toBe('currentFileId');
    });
  });

  // ─── Pixel Mode Tests ────────────────────────────────────────────────────

  describe('pixel mode', () => {
    it('should return 200 with pixel comparison result', async () => {
      const mockPixelResult = {
        diffImagePath: '/test/uploads/diff_123.png',
        mismatchPercentage: 3.25,
        withinThreshold: true,
        dimensionAnalysis: {
          baselineWidth: 800,
          baselineHeight: 600,
          currentWidth: 800,
          currentHeight: 600,
          dimensionsMatch: true,
        },
      };

      vi.mocked(fs.readdir).mockResolvedValue(
        ['baseline-id.png', 'current-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(compare).mockResolvedValue(mockPixelResult);

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'baseline-id', currentFileId: 'current-id', mode: 'pixel' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(mockPixelResult);
    });
  });

  // ─── Text-diff Mode Tests ────────────────────────────────────────────────

  describe('text-diff mode', () => {
    it('should return 200 with text extraction result', async () => {
      const mockTextResult = {
        baselineText: 'Hello World',
        currentText: 'Hello World!',
        diff: { lines: [], summary: { totalAdded: 0, totalRemoved: 0, totalModified: 1 } },
        skipped: false,
      };

      vi.mocked(fs.readdir).mockResolvedValue(
        ['baseline-id.png', 'current-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(createVisionService).mockReturnValue({
        analyzeImage: vi.fn(),
        extractText: vi.fn(),
      } as any);
      vi.mocked(createTextExtractor).mockReturnValue({
        extractFromPair: vi.fn().mockResolvedValue(mockTextResult),
      } as any);

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'baseline-id', currentFileId: 'current-id', mode: 'text-diff' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(mockTextResult);
    });

    it('should return 502 when text extraction throws VISION_API_ERROR', async () => {
      vi.mocked(fs.readdir).mockResolvedValue(
        ['baseline-id.png', 'current-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(createVisionService).mockReturnValue({
        analyzeImage: vi.fn(),
        extractText: vi.fn(),
      } as any);
      vi.mocked(createTextExtractor).mockReturnValue({
        extractFromPair: vi.fn().mockRejectedValue({
          code: 'VISION_API_ERROR',
          message: 'Text extraction failed for baseline image',
          provider: 'jina',
          failedImage: 'baseline',
        }),
      } as any);

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'baseline-id', currentFileId: 'current-id', mode: 'text-diff' });

      expect(res.status).toBe(502);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VISION_API_ERROR');
    });
  });

  // ─── Hybrid Mode Tests ───────────────────────────────────────────────────

  describe('hybrid mode', () => {
    it('should return 200 with full hybrid analysis result', async () => {
      const mockHybridResult = {
        pixelDiff: {
          diffImagePath: '/test/uploads/diff_123.png',
          mismatchPercentage: 2.5,
          withinThreshold: true,
          dimensionAnalysis: {
            baselineWidth: 800,
            baselineHeight: 600,
            currentWidth: 800,
            currentHeight: 600,
            dimensionsMatch: true,
          },
        },
        textDiff: {
          baselineText: 'Hello',
          currentText: 'Hello',
          diff: null,
          skipped: true,
        },
        executionTimeMs: 1500,
        partial: false,
      };

      vi.mocked(fs.readdir).mockResolvedValue(
        ['baseline-id.png', 'current-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(createVisionService).mockReturnValue({
        analyzeImage: vi.fn(),
        extractText: vi.fn(),
      } as any);
      vi.mocked(createTextExtractor).mockReturnValue({
        extractFromPair: vi.fn(),
      } as any);
      vi.mocked(createHybridAnalyzer).mockReturnValue({
        analyze: vi.fn().mockResolvedValue(mockHybridResult),
      } as any);

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'baseline-id', currentFileId: 'current-id', mode: 'hybrid' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual(mockHybridResult);
      expect(res.body.data.partial).toBe(false);
    });

    it('should return 200 with partial flag when one analysis fails', async () => {
      const mockPartialResult = {
        pixelDiff: {
          diffImagePath: '/test/uploads/diff_123.png',
          mismatchPercentage: 2.5,
          withinThreshold: true,
          dimensionAnalysis: {
            baselineWidth: 800,
            baselineHeight: 600,
            currentWidth: 800,
            currentHeight: 600,
            dimensionsMatch: true,
          },
        },
        textDiff: null,
        executionTimeMs: 1200,
        partial: true,
        errors: [{ analysis: 'text', message: 'Text extraction timed out' }],
      };

      vi.mocked(fs.readdir).mockResolvedValue(
        ['baseline-id.png', 'current-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(createVisionService).mockReturnValue({
        analyzeImage: vi.fn(),
        extractText: vi.fn(),
      } as any);
      vi.mocked(createTextExtractor).mockReturnValue({
        extractFromPair: vi.fn(),
      } as any);
      vi.mocked(createHybridAnalyzer).mockReturnValue({
        analyze: vi.fn().mockResolvedValue(mockPartialResult),
      } as any);

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'baseline-id', currentFileId: 'current-id', mode: 'hybrid' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.partial).toBe(true);
      expect(res.body.data.errors).toHaveLength(1);
    });

    it('should return 502 when BothAnalysesFailedError is thrown', async () => {
      vi.mocked(fs.readdir).mockResolvedValue(
        ['baseline-id.png', 'current-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(createVisionService).mockReturnValue({
        analyzeImage: vi.fn(),
        extractText: vi.fn(),
      } as any);
      vi.mocked(createTextExtractor).mockReturnValue({
        extractFromPair: vi.fn(),
      } as any);
      vi.mocked(createHybridAnalyzer).mockReturnValue({
        analyze: vi.fn().mockRejectedValue(
          new BothAnalysesFailedError([
            { analysis: 'pixel', message: 'Pixel comparison failed' },
            { analysis: 'text', message: 'Text extraction failed' },
          ])
        ),
      } as any);

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'baseline-id', currentFileId: 'current-id', mode: 'hybrid' });

      expect(res.status).toBe(502);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VISION_API_ERROR');
      expect(res.body.error.message).toContain('Both pixel and text analyses failed');
    });
  });

  // ─── General Error Handling Tests ────────────────────────────────────────

  describe('error handling', () => {
    it('should return 500 on unexpected errors', async () => {
      vi.mocked(fs.readdir).mockResolvedValue(
        ['baseline-id.png', 'current-id.png'] as unknown as Awaited<ReturnType<typeof fs.readdir>>
      );
      vi.mocked(compare).mockRejectedValue(new Error('Unexpected disk failure'));

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId: 'baseline-id', currentFileId: 'current-id', mode: 'pixel' });

      expect(res.status).toBe(500);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VISION_API_ERROR');
      expect(res.body.error.details.error).toBe('Unexpected disk failure');
    });
  });
});

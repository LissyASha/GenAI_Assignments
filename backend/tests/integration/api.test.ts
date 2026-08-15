/**
 * Integration tests for API endpoints.
 *
 * Validates: Requirements 10.2, 10.3, 10.4, 10.5, 10.6
 */

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import path from 'path';
import fs from 'fs/promises';
import os from 'os';

// ── Mock config before importing app ────────────────────────────────────────
let testUploadDir: string;
let testHistoryDir: string;

vi.mock('../../src/config/index.js', () => {
  const tmpBase = os.tmpdir();
  const uploadDir = path.join(tmpBase, `vqa-test-upload-${Date.now()}`);
  const historyDir = path.join(tmpBase, `vqa-test-history-${Date.now()}`);

  // Store these for use in tests
  (globalThis as any).__testUploadDir = uploadDir;
  (globalThis as any).__testHistoryDir = historyDir;

  const mockConfig = {
    vision: {
      modelName: 'test-model',
      apiKey: 'test-key',
      apiUrl: 'http://localhost:9999',
      timeoutMs: 5000,
    },
    report: {
      modelName: 'test-report-model',
      apiKey: 'test-report-key',
      apiUrl: 'http://localhost:9998',
      timeoutMs: 5000,
    },
    pixel: {
      diffThreshold: 5,
    },
    upload: {
      maxSizeMb: 5,
      acceptedFormats: ['png', 'jpg', 'jpeg', 'webp'],
      storagePath: uploadDir,
    },
    menu: {
      currentSprintEnabled: true,
      regressionEnabled: true,
    },
    mode: {
      pixelEnabled: true,
      textEnabled: true,
      hybridEnabled: true,
    },
    app: {
      port: 3099,
    },
    history: {
      retentionDays: 30,
      storagePath: historyDir,
    },
    hybrid: {
      analysisTimeoutMs: 10000,
    },
  };

  return { config: mockConfig, default: mockConfig };
});

// ── Mock vision service ─────────────────────────────────────────────────────
const mockAnalyzeImage = vi.fn();
const mockExtractText = vi.fn();

vi.mock('../../src/services/vision-service.js', () => ({
  createVisionService: () => ({
    analyzeImage: mockAnalyzeImage,
    extractText: mockExtractText,
  }),
  VisionService: vi.fn().mockImplementation(() => ({
    analyzeImage: mockAnalyzeImage,
    extractText: mockExtractText,
  })),
}));

// ── Mock pixel comparator ───────────────────────────────────────────────────
const mockCompare = vi.fn();
vi.mock('../../src/services/pixel-comparator.js', () => ({
  compare: (...args: any[]) => mockCompare(...args),
}));

// ── Mock text extractor ─────────────────────────────────────────────────────
const mockExtractFromPair = vi.fn();
vi.mock('../../src/services/text-extractor.js', () => ({
  createTextExtractor: () => ({
    extractFromPair: mockExtractFromPair,
  }),
  TextExtractor: vi.fn().mockImplementation(() => ({
    extractFromPair: mockExtractFromPair,
  })),
}));

// ── Mock hybrid analyzer ────────────────────────────────────────────────────
const mockHybridAnalyze = vi.fn();
vi.mock('../../src/services/hybrid-analyzer.js', () => {
  class BothAnalysesFailedError extends Error {
    public readonly errors: any[];
    constructor(errors: any[]) {
      super('Both pixel and text analyses failed');
      this.name = 'BothAnalysesFailedError';
      this.errors = errors;
    }
  }
  return {
    createHybridAnalyzer: () => ({
      analyze: mockHybridAnalyze,
    }),
    BothAnalysesFailedError,
    HybridAnalyzer: vi.fn().mockImplementation(() => ({
      analyze: mockHybridAnalyze,
    })),
  };
});

// Import app after mocks are set up
import app from '../../src/app.js';

describe('API Integration Tests', () => {
  beforeAll(async () => {
    testUploadDir = (globalThis as any).__testUploadDir;
    testHistoryDir = (globalThis as any).__testHistoryDir;
    await fs.mkdir(testUploadDir, { recursive: true });
    await fs.mkdir(testHistoryDir, { recursive: true });
    await fs.mkdir(path.join(testHistoryDir, 'reports'), { recursive: true });
  });

  afterAll(async () => {
    await fs.rm(testUploadDir, { recursive: true, force: true });
    await fs.rm(testHistoryDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 1. Upload Tests — POST /api/v1/upload
  // ════════════════════════════════════════════════════════════════════════════
  describe('POST /api/v1/upload', () => {
    it('should upload a valid PNG file and return 200 with UploadResult', async () => {
      // Create a minimal valid PNG buffer (1x1 pixel)
      const pngBuffer = createMinimalPng();

      const res = await request(app)
        .post('/api/v1/upload')
        .attach('file', pngBuffer, 'test-image.png');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('fileId');
      expect(res.body.data).toHaveProperty('originalName', 'test-image.png');
      expect(res.body.data).toHaveProperty('size');
      expect(res.body.data).toHaveProperty('format', 'image/png');
      expect(res.body.data).toHaveProperty('storedPath');
      expect(res.body.data).toHaveProperty('uploadedAt');
    });

    it('should return 413 for oversized file', async () => {
      // Create a buffer larger than 5MB
      const largeBuffer = Buffer.alloc(6 * 1024 * 1024, 0);

      const res = await request(app)
        .post('/api/v1/upload')
        .attach('file', largeBuffer, 'large-image.png');

      expect(res.status).toBe(413);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('FILE_TOO_LARGE');
    });

    it('should return 415 for unsupported format', async () => {
      const textBuffer = Buffer.from('this is not an image');

      const res = await request(app)
        .post('/api/v1/upload')
        .attach('file', textBuffer, 'document.pdf');

      // The upload service processes via multer, then validates format
      expect(res.status).toBe(415);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('UNSUPPORTED_FORMAT');
    });

    it('should return 400 when no file is provided', async () => {
      const res = await request(app)
        .post('/api/v1/upload')
        .send();

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NO_FILE_PROVIDED');
    });
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 2. Analyze New Feature Tests — POST /api/v1/analyze/new-feature
  // ════════════════════════════════════════════════════════════════════════════
  describe('POST /api/v1/analyze/new-feature', () => {
    it('should return 200 with findings for valid fileId', async () => {
      // Place a test file in the upload directory
      const fileId = 'test-file-abc123';
      const testFilePath = path.join(testUploadDir, `${fileId}.png`);
      await fs.writeFile(testFilePath, createMinimalPng());

      mockAnalyzeImage.mockResolvedValueOnce([
        {
          category: 'layout',
          status: 'pass',
          issues: [],
        },
        {
          category: 'alignment',
          status: 'fail',
          issues: [{ description: 'Button misaligned', location: 'top-right' }],
        },
      ]);

      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('findings');
      expect(res.body.data.findings).toHaveLength(2);
    });

    it('should return 400 when fileId is missing', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 404 when file does not exist', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId: 'non-existent-file-xyz' });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 3. Analyze Regression Tests — POST /api/v1/analyze/regression
  // ════════════════════════════════════════════════════════════════════════════
  describe('POST /api/v1/analyze/regression', () => {
    let baselineFileId: string;
    let currentFileId: string;

    beforeAll(async () => {
      // Create test files in upload directory
      baselineFileId = 'baseline-file-001';
      currentFileId = 'current-file-002';
      await fs.writeFile(path.join(testUploadDir, `${baselineFileId}.png`), createMinimalPng());
      await fs.writeFile(path.join(testUploadDir, `${currentFileId}.png`), createMinimalPng());
    });

    it('should return 200 for pixel mode', async () => {
      mockCompare.mockResolvedValueOnce({
        diffImagePath: '/tmp/diff_123.png',
        mismatchPercentage: 2.45,
        withinThreshold: true,
        dimensionAnalysis: {
          baselineWidth: 100,
          baselineHeight: 100,
          currentWidth: 100,
          currentHeight: 100,
          dimensionsMatch: true,
        },
      });

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId, currentFileId, mode: 'pixel' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('mismatchPercentage');
      expect(res.body.data).toHaveProperty('withinThreshold');
    });

    it('should return 200 for text-diff mode', async () => {
      mockExtractFromPair.mockResolvedValueOnce({
        baselineText: 'Hello World',
        currentText: 'Hello World!',
        diff: {
          lines: [
            { type: 'removed', lineNumber: 1, content: 'Hello World' },
            { type: 'added', lineNumber: 1, content: 'Hello World!' },
          ],
          summary: { totalAdded: 1, totalRemoved: 1, totalModified: 0 },
        },
        skipped: false,
      });

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId, currentFileId, mode: 'text-diff' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('baselineText');
      expect(res.body.data).toHaveProperty('currentText');
      expect(res.body.data).toHaveProperty('diff');
    });

    it('should return 200 for hybrid mode', async () => {
      mockHybridAnalyze.mockResolvedValueOnce({
        pixelDiff: {
          diffImagePath: '/tmp/diff_456.png',
          mismatchPercentage: 1.2,
          withinThreshold: true,
          dimensionAnalysis: {
            baselineWidth: 100,
            baselineHeight: 100,
            currentWidth: 100,
            currentHeight: 100,
            dimensionsMatch: true,
          },
        },
        textDiff: {
          baselineText: 'Text A',
          currentText: 'Text B',
          diff: { lines: [], summary: { totalAdded: 0, totalRemoved: 0, totalModified: 1 } },
          skipped: false,
        },
        executionTimeMs: 150,
        partial: false,
      });

      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId, currentFileId, mode: 'hybrid' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('pixelDiff');
      expect(res.body.data).toHaveProperty('textDiff');
      expect(res.body.data).toHaveProperty('executionTimeMs');
    });

    it('should return 400 for invalid mode', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({ baselineFileId, currentFileId, mode: 'invalid-mode' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 for missing required fields', async () => {
      const res = await request(app)
        .post('/api/v1/analyze/regression')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 4. Reports Tests — GET /api/v1/reports/:id and /api/v1/reports/:id/download
  // ════════════════════════════════════════════════════════════════════════════
  describe('GET /api/v1/reports/:id', () => {
    const reportId = 'report-test-001';

    beforeAll(async () => {
      const reportsDir = path.join(testHistoryDir, 'reports');
      await fs.mkdir(reportsDir, { recursive: true });

      // Write metadata JSON
      const metadata = {
        id: reportId,
        createdAt: '2024-01-15T10:00:00.000Z',
        mode: 'pixel',
        filename: 'vqa-report-pixel-20240115.html',
        storedPath: `reports/${reportId}.meta.json`,
        findingsCount: 3,
        severityDistribution: { 1: 1, 3: 1, 5: 1 },
      };
      await fs.writeFile(
        path.join(reportsDir, `${reportId}.meta.json`),
        JSON.stringify(metadata)
      );

      // Write the HTML report file
      await fs.writeFile(
        path.join(reportsDir, 'vqa-report-pixel-20240115.html'),
        '<html><body><h1>Report</h1></body></html>'
      );
    });

    it('should return 200 with report metadata for valid ID', async () => {
      const res = await request(app)
        .get(`/api/v1/reports/${reportId}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('id', reportId);
      expect(res.body.data).toHaveProperty('mode', 'pixel');
      expect(res.body.data).toHaveProperty('findingsCount', 3);
    });

    it('should return 404 for non-existent report ID', async () => {
      const res = await request(app)
        .get('/api/v1/reports/non-existent-id');

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('GET /api/v1/reports/:id/download', () => {
    const reportId = 'report-test-001';

    it('should return 200 with HTML content for valid report download', async () => {
      const res = await request(app)
        .get(`/api/v1/reports/${reportId}/download`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.text).toContain('<h1>Report</h1>');
    });

    it('should return 404 for non-existent report download', async () => {
      const res = await request(app)
        .get('/api/v1/reports/no-such-report/download');

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 5. History Tests — GET /api/v1/history
  // ════════════════════════════════════════════════════════════════════════════
  describe('GET /api/v1/history', () => {
    beforeAll(async () => {
      // Seed history.json with test records
      const records = Array.from({ length: 25 }, (_, i) => ({
        id: `hist-${String(i + 1).padStart(3, '0')}`,
        timestamp: new Date(Date.now() - i * 3600000).toISOString(),
        mode: 'pixel' as const,
        fileReferences: [`file-${i + 1}`],
        summaryScores: { total: i + 1, bySeverity: { 1: i + 1 } },
        reportId: `report-${i + 1}`,
      }));

      const historyData = { version: 1, records };
      await fs.writeFile(
        path.join(testHistoryDir, 'history.json'),
        JSON.stringify(historyData, null, 2)
      );
    });

    it('should return 200 with paginated results (default pagination)', async () => {
      const res = await request(app)
        .get('/api/v1/history');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('records');
      expect(res.body.data).toHaveProperty('pagination');
      expect(res.body.data.pagination.currentPage).toBe(1);
      expect(res.body.data.pagination.pageSize).toBe(20);
      expect(res.body.data.records.length).toBe(20);
      expect(res.body.data.pagination.totalRecords).toBe(25);
    });

    it('should return correct results with custom page/pageSize', async () => {
      const res = await request(app)
        .get('/api/v1/history?page=2&pageSize=10');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.pagination.currentPage).toBe(2);
      expect(res.body.data.pagination.pageSize).toBe(10);
      expect(res.body.data.records.length).toBe(10);
      expect(res.body.data.pagination.totalPages).toBe(3);
    });
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 6. Error Scenario Tests
  // ════════════════════════════════════════════════════════════════════════════
  describe('Error Scenarios', () => {
    it('should return 504 on vision timeout', async () => {
      const fileId = 'timeout-test-file';
      await fs.writeFile(path.join(testUploadDir, `${fileId}.png`), createMinimalPng());

      mockAnalyzeImage.mockRejectedValueOnce({
        code: 'VISION_API_TIMEOUT',
        message: 'Vision API request timed out after 5000ms',
        provider: 'jina',
      });

      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId });

      expect(res.status).toBe(504);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VISION_API_TIMEOUT');
    });

    it('should return 502 on vision API error', async () => {
      const fileId = 'error-test-file';
      await fs.writeFile(path.join(testUploadDir, `${fileId}.png`), createMinimalPng());

      mockAnalyzeImage.mockRejectedValueOnce({
        code: 'VISION_API_ERROR',
        message: 'Jina API returned 500',
        provider: 'jina',
      });

      const res = await request(app)
        .post('/api/v1/analyze/new-feature')
        .send({ fileId });

      expect(res.status).toBe(502);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VISION_API_ERROR');
    });

    it('should return 404 for unknown routes', async () => {
      const res = await request(app)
        .get('/api/v1/nonexistent');

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });
});

// ─── Helper: Create a minimal valid PNG buffer ──────────────────────────────
function createMinimalPng(): Buffer {
  // Minimal 1x1 pixel PNG (red pixel)
  const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = createPngChunk('IHDR', Buffer.from([
    0, 0, 0, 1, // width: 1
    0, 0, 0, 1, // height: 1
    8,           // bit depth: 8
    2,           // color type: RGB
    0,           // compression method
    0,           // filter method
    0,           // interlace method
  ]));
  // IDAT chunk with minimal compressed data for a 1x1 RGB pixel
  const idat = createPngChunk('IDAT', Buffer.from([
    0x78, 0x01, 0x62, 0xf8, 0xcf, 0xc0, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01,
  ]));
  const iend = createPngChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([pngSignature, ihdr, idat, iend]);
}

function createPngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const combined = Buffer.concat([typeBuffer, data]);
  const crc = crc32(combined);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc >>> 0, 0);
  return Buffer.concat([length, combined, crcBuffer]);
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return crc ^ 0xffffffff;
}

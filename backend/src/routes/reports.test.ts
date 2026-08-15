/**
 * Tests for report download endpoints.
 *
 * Requirements: 10.2, 8.9, 8.10
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

// Mock the config module before importing the router
vi.mock('../config/index.js', () => ({
  config: {
    history: {
      storagePath: './test-history-reports',
      retentionDays: 30,
    },
  },
}));

import reportsRouter from './reports.js';

const TEST_REPORTS_DIR = join('./test-history-reports', 'reports');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/reports', reportsRouter);
  return app;
}

describe('GET /api/v1/reports/:id', () => {
  beforeEach(async () => {
    await mkdir(TEST_REPORTS_DIR, { recursive: true });
  });

  afterEach(async () => {
    await rm('./test-history-reports', { recursive: true, force: true });
  });

  it('returns report metadata for a valid report ID', async () => {
    const reportId = 'test-report-123';
    const metadata = {
      id: reportId,
      createdAt: '2024-01-15T10:30:05.000Z',
      mode: 'hybrid',
      filename: 'vqa-report-hybrid-20240115T103005.html',
      storedPath: './test-history-reports/reports/vqa-report-hybrid-20240115T103005.html',
      findingsCount: 8,
      severityDistribution: { 1: 2, 2: 1, 3: 3, 4: 1, 5: 1 },
    };

    await writeFile(
      join(TEST_REPORTS_DIR, `${reportId}.meta.json`),
      JSON.stringify(metadata, null, 2),
      'utf-8'
    );

    const app = createApp();
    const res = await request(app).get(`/api/v1/reports/${reportId}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(reportId);
    expect(res.body.data.mode).toBe('hybrid');
    expect(res.body.data.filename).toBe('vqa-report-hybrid-20240115T103005.html');
    expect(res.body.data.findingsCount).toBe(8);
  });

  it('returns 404 for a non-existent report ID', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/reports/non-existent-id');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.details.reportId).toBe('non-existent-id');
  });
});

describe('GET /api/v1/reports/:id/download', () => {
  beforeEach(async () => {
    await mkdir(TEST_REPORTS_DIR, { recursive: true });
  });

  afterEach(async () => {
    await rm('./test-history-reports', { recursive: true, force: true });
  });

  it('downloads the HTML report with correct headers', async () => {
    const reportId = 'test-download-456';
    const filename = 'vqa-report-pixel-20240115T103005.html';
    const metadata = {
      id: reportId,
      createdAt: '2024-01-15T10:30:05.000Z',
      mode: 'pixel',
      filename,
      storedPath: join(TEST_REPORTS_DIR, filename),
      findingsCount: 3,
      severityDistribution: { 2: 1, 3: 1, 4: 1 },
    };

    const htmlContent = '<html><body><h1>Test Report</h1></body></html>';

    await writeFile(
      join(TEST_REPORTS_DIR, `${reportId}.meta.json`),
      JSON.stringify(metadata, null, 2),
      'utf-8'
    );
    await writeFile(join(TEST_REPORTS_DIR, filename), htmlContent, 'utf-8');

    const app = createApp();
    const res = await request(app).get(`/api/v1/reports/${reportId}/download`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="${filename}"`);
    expect(res.text).toBe(htmlContent);
  });

  it('returns 404 when report ID does not exist', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/reports/missing-id/download');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 404 when metadata exists but HTML file is missing', async () => {
    const reportId = 'orphan-meta-789';
    const metadata = {
      id: reportId,
      createdAt: '2024-01-15T10:30:05.000Z',
      mode: 'text-diff',
      filename: 'vqa-report-text-diff-20240115T103005.html',
      storedPath: join(TEST_REPORTS_DIR, 'vqa-report-text-diff-20240115T103005.html'),
      findingsCount: 5,
      severityDistribution: { 1: 1, 3: 2, 4: 2 },
    };

    await writeFile(
      join(TEST_REPORTS_DIR, `${reportId}.meta.json`),
      JSON.stringify(metadata, null, 2),
      'utf-8'
    );

    const app = createApp();
    const res = await request(app).get(`/api/v1/reports/${reportId}/download`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toBe('Report HTML file not found on disk');
  });
});

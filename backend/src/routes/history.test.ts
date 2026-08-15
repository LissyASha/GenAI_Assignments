/**
 * Tests for GET /api/v1/history endpoint.
 *
 * Requirements: 10.2, 13.5
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { HistoryRecord } from '../types/index.js';

const TEST_STORAGE_PATH = './test-history-endpoint';

// Mock the config module before importing the router
vi.mock('../config/index.js', () => ({
  config: {
    history: {
      storagePath: './test-history-endpoint',
      retentionDays: 30,
    },
  },
}));

import historyRouter from './history.js';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/history', historyRouter);
  return app;
}

function createHistoryRecord(overrides: Partial<HistoryRecord> = {}): HistoryRecord {
  return {
    id: 'record-001',
    timestamp: '2024-01-15T10:30:00.000Z',
    mode: 'hybrid',
    fileReferences: ['file1.png', 'file2.png'],
    summaryScores: { total: 5, bySeverity: { 1: 1, 2: 2, 3: 1, 4: 1 } },
    reportId: 'report-001',
    ...overrides,
  };
}

async function seedHistoryFile(records: HistoryRecord[]) {
  await mkdir(TEST_STORAGE_PATH, { recursive: true });
  const data = { version: 1, records };
  await writeFile(
    join(TEST_STORAGE_PATH, 'history.json'),
    JSON.stringify(data, null, 2),
    'utf-8'
  );
}

describe('GET /api/v1/history', () => {
  beforeEach(async () => {
    await mkdir(TEST_STORAGE_PATH, { recursive: true });
  });

  afterEach(async () => {
    await rm(TEST_STORAGE_PATH, { recursive: true, force: true });
  });

  it('returns paginated history with default page and pageSize', async () => {
    const records = [
      createHistoryRecord({ id: 'rec-1', timestamp: '2024-01-10T10:00:00.000Z' }),
      createHistoryRecord({ id: 'rec-2', timestamp: '2024-01-11T10:00:00.000Z' }),
    ];
    await seedHistoryFile(records);

    const app = createApp();
    const res = await request(app).get('/api/v1/history');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.records).toHaveLength(2);
    expect(res.body.data.pagination.currentPage).toBe(1);
    expect(res.body.data.pagination.pageSize).toBe(20);
    expect(res.body.data.pagination.totalRecords).toBe(2);
  });

  it('returns empty records when no history exists', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/history');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.records).toHaveLength(0);
    expect(res.body.data.pagination.totalRecords).toBe(0);
  });

  it('accepts custom page and pageSize query parameters', async () => {
    const records = Array.from({ length: 5 }, (_, i) =>
      createHistoryRecord({
        id: `rec-${i}`,
        timestamp: `2024-01-${String(10 + i).padStart(2, '0')}T10:00:00.000Z`,
      })
    );
    await seedHistoryFile(records);

    const app = createApp();
    const res = await request(app).get('/api/v1/history?page=2&pageSize=2');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.records).toHaveLength(2);
    expect(res.body.data.pagination.currentPage).toBe(2);
    expect(res.body.data.pagination.pageSize).toBe(2);
    expect(res.body.data.pagination.totalPages).toBe(3);
  });

  it('returns 400 when page is not a positive integer', async () => {
    const app = createApp();

    const res = await request(app).get('/api/v1/history?page=-1');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toContain('page');
  });

  it('returns 400 when page is zero', async () => {
    const app = createApp();

    const res = await request(app).get('/api/v1/history?page=0');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 when page is not an integer', async () => {
    const app = createApp();

    const res = await request(app).get('/api/v1/history?page=abc');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 when pageSize is not a positive integer', async () => {
    const app = createApp();

    const res = await request(app).get('/api/v1/history?pageSize=0');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toContain('pageSize');
  });

  it('returns 400 when pageSize is a float', async () => {
    const app = createApp();

    const res = await request(app).get('/api/v1/history?pageSize=2.5');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('wraps response in success envelope', async () => {
    await seedHistoryFile([]);

    const app = createApp();
    const res = await request(app).get('/api/v1/history');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('success', true);
    expect(res.body).toHaveProperty('data');
    expect(res.body.data).toHaveProperty('records');
    expect(res.body.data).toHaveProperty('pagination');
  });
});

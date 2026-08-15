/**
 * Unit tests for HistoryStore.
 *
 * Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { HistoryStore, HistoryStorageError } from './history-store.js';
import { HistoryRecord } from '../types/index.js';

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'history-store-test-'));
}

function removeTempDir(dir: string): void {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function createRecord(overrides: Partial<HistoryRecord> = {}): HistoryRecord {
  return {
    id: `test-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    timestamp: new Date().toISOString(),
    mode: 'current-sprint',
    fileReferences: ['file1.png'],
    summaryScores: { total: 3, bySeverity: { 1: 1, 2: 1, 3: 1 } },
    reportId: 'report-001',
    ...overrides,
  };
}

describe('HistoryStore', () => {
  let tempDir: string;
  let store: HistoryStore;

  beforeEach(() => {
    tempDir = createTempDir();
    store = new HistoryStore(tempDir, 30);
  });

  afterEach(() => {
    removeTempDir(tempDir);
  });

  describe('append()', () => {
    it('should create history.json and add a record', async () => {
      const record = createRecord();
      await store.append(record);

      const filePath = path.join(tempDir, 'history.json');
      expect(fs.existsSync(filePath)).toBe(true);

      const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      expect(data.version).toBe(1);
      expect(data.records).toHaveLength(1);
      expect(data.records[0].id).toBe(record.id);
    });

    it('should append multiple records', async () => {
      const record1 = createRecord({ id: 'r1' });
      const record2 = createRecord({ id: 'r2' });

      await store.append(record1);
      await store.append(record2);

      const filePath = path.join(tempDir, 'history.json');
      const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      expect(data.records).toHaveLength(2);
    });

    it('should run cleanup on each append removing expired records', async () => {
      // Create a record with a timestamp older than retention
      const oldRecord = createRecord({
        id: 'old',
        timestamp: new Date(Date.now() - 31 * 86400000).toISOString(),
      });

      const newRecord = createRecord({ id: 'new' });

      // Manually write the old record
      const filePath = path.join(tempDir, 'history.json');
      fs.writeFileSync(filePath, JSON.stringify({ version: 1, records: [oldRecord] }));

      // Append new record - should trigger cleanup
      await store.append(newRecord);

      const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      expect(data.records).toHaveLength(1);
      expect(data.records[0].id).toBe('new');
    });
  });

  describe('list()', () => {
    it('should return empty result when no records exist', async () => {
      const result = await store.list(1, 20);

      expect(result.records).toHaveLength(0);
      expect(result.pagination).toEqual({
        totalRecords: 0,
        totalPages: 1,
        currentPage: 1,
        pageSize: 20,
      });
    });

    it('should return records sorted by timestamp descending', async () => {
      const older = createRecord({
        id: 'older',
        timestamp: new Date(Date.now() - 5000).toISOString(),
      });
      const newer = createRecord({
        id: 'newer',
        timestamp: new Date(Date.now() - 1000).toISOString(),
      });

      await store.append(older);
      await store.append(newer);

      const result = await store.list(1, 20);
      expect(result.records[0].id).toBe('newer');
      expect(result.records[1].id).toBe('older');
    });

    it('should paginate results correctly', async () => {
      // Add 5 records
      for (let i = 0; i < 5; i++) {
        await store.append(
          createRecord({
            id: `r${i}`,
            timestamp: new Date(Date.now() - i * 1000).toISOString(),
          })
        );
      }

      const page1 = await store.list(1, 2);
      expect(page1.records).toHaveLength(2);
      expect(page1.pagination.totalRecords).toBe(5);
      expect(page1.pagination.totalPages).toBe(3);
      expect(page1.pagination.currentPage).toBe(1);
      expect(page1.pagination.pageSize).toBe(2);

      const page2 = await store.list(2, 2);
      expect(page2.records).toHaveLength(2);
      expect(page2.pagination.currentPage).toBe(2);

      const page3 = await store.list(3, 2);
      expect(page3.records).toHaveLength(1);
    });

    it('should clamp pageSize to maximum 100', async () => {
      const result = await store.list(1, 200);
      expect(result.pagination.pageSize).toBe(100);
    });

    it('should clamp page and pageSize to minimum 1', async () => {
      const result = await store.list(0, 0);
      expect(result.pagination.currentPage).toBe(1);
      expect(result.pagination.pageSize).toBe(1);
    });
  });

  describe('cleanup()', () => {
    it('should remove expired records', async () => {
      const filePath = path.join(tempDir, 'history.json');

      const expiredRecord = createRecord({
        id: 'expired',
        timestamp: new Date(Date.now() - 31 * 86400000).toISOString(),
      });
      const validRecord = createRecord({
        id: 'valid',
        timestamp: new Date().toISOString(),
      });

      fs.writeFileSync(
        filePath,
        JSON.stringify({ version: 1, records: [expiredRecord, validRecord] })
      );

      await store.cleanup();

      const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      expect(data.records).toHaveLength(1);
      expect(data.records[0].id).toBe('valid');
    });

    it('should keep records within retention period', async () => {
      const record = createRecord({
        timestamp: new Date(Date.now() - 10 * 86400000).toISOString(),
      });

      await store.append(record);
      await store.cleanup();

      const result = await store.list(1, 20);
      expect(result.records).toHaveLength(1);
    });
  });

  describe('corruption handling', () => {
    it('should handle corrupted JSON by renaming and creating fresh file', async () => {
      const filePath = path.join(tempDir, 'history.json');
      fs.writeFileSync(filePath, 'not valid json {{{');

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await store.list(1, 20);

      expect(result.records).toHaveLength(0);
      expect(fs.existsSync(`${filePath}.corrupted`)).toBe(true);
      expect(fs.existsSync(filePath)).toBe(true);

      const freshData = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      expect(freshData.version).toBe(1);
      expect(freshData.records).toHaveLength(0);

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('should handle invalid structure (missing records array)', async () => {
      const filePath = path.join(tempDir, 'history.json');
      fs.writeFileSync(filePath, JSON.stringify({ version: 1, data: [] }));

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await store.list(1, 20);
      expect(result.records).toHaveLength(0);
      expect(fs.existsSync(`${filePath}.corrupted`)).toBe(true);

      consoleSpy.mockRestore();
    });

    it('should handle invalid version number', async () => {
      const filePath = path.join(tempDir, 'history.json');
      fs.writeFileSync(filePath, JSON.stringify({ version: 99, records: [] }));

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await store.list(1, 20);
      expect(result.records).toHaveLength(0);
      expect(fs.existsSync(`${filePath}.corrupted`)).toBe(true);

      consoleSpy.mockRestore();
    });
  });

  describe('inaccessible storage path', () => {
    it('should throw HistoryStorageError when path is not writable', async () => {
      // Use a path that cannot be created (nested under a file)
      const invalidPath = path.join(tempDir, 'somefile.txt', 'nested');
      // Create a file so that using it as a directory fails
      fs.writeFileSync(path.join(tempDir, 'somefile.txt'), 'block');

      const badStore = new HistoryStore(invalidPath, 30);

      await expect(badStore.list(1, 20)).rejects.toThrow(HistoryStorageError);
      await expect(badStore.append(createRecord())).rejects.toThrow(HistoryStorageError);
    });

    it('should throw with HISTORY_STORAGE_ERROR code', async () => {
      const invalidPath = path.join(tempDir, 'somefile.txt', 'nested');
      fs.writeFileSync(path.join(tempDir, 'somefile.txt'), 'block');

      const badStore = new HistoryStore(invalidPath, 30);

      try {
        await badStore.list(1, 20);
        expect.fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(HistoryStorageError);
        expect((error as HistoryStorageError).code).toBe('HISTORY_STORAGE_ERROR');
      }
    });
  });

  describe('storage directory creation', () => {
    it('should create storage directory if it does not exist', async () => {
      const newDir = path.join(tempDir, 'new-history-dir');
      const newStore = new HistoryStore(newDir, 30);

      await newStore.append(createRecord());

      expect(fs.existsSync(newDir)).toBe(true);
      expect(fs.existsSync(path.join(newDir, 'history.json'))).toBe(true);
    });
  });
});

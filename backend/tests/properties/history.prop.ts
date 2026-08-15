/**
 * Property 18: History retention cleanup
 * Feature: visual-qa-automation, Property 18: History retention cleanup
 *
 * Validates: Requirements 13.3, 13.4
 *
 * Property tested:
 * For any set of records with various timestamps and any retention period (1-365 days),
 * after cleanup, only records where (now - timestamp) < retentionDays * 86400000 should remain.
 */
import { describe, it, expect, vi, afterAll } from 'vitest';
import * as fc from 'fast-check';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HistoryStore } from '../../src/services/history-store.js';
import { HistoryRecord, AnalysisMode } from '../../src/types/index.js';

// Track all temp directories for cleanup
const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
});

/**
 * Create a fresh temp directory for each property iteration.
 */
function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'history-prop-'));
  tempDirs.push(dir);
  return dir;
}

/**
 * Generate a valid HistoryRecord with a specific timestamp.
 */
function makeRecord(timestamp: Date, index: number): HistoryRecord {
  const id = `record-${index}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const modes: AnalysisMode[] = ['current-sprint', 'pixel', 'text-diff', 'hybrid'];
  return {
    id,
    timestamp: timestamp.toISOString(),
    mode: modes[index % modes.length],
    fileReferences: [`${id}.png`],
    summaryScores: {
      total: 1,
      bySeverity: { 1: 1 },
    },
    reportId: `report-${id}`,
  };
}

/**
 * Arbitrary for a retention period between 1 and 365 days.
 */
const retentionDaysArb = fc.integer({ min: 1, max: 365 });

/**
 * Arbitrary for a record offset in milliseconds relative to "now".
 * Negative means in the past, positive means in the future.
 * Range: up to 2 years in the past or 1 day in the future.
 */
const timestampOffsetArb = fc.integer({
  min: -365 * 2 * 86400000,
  max: 86400000,
});

/**
 * Arbitrary for a list of timestamp offsets (representing records).
 */
const recordOffsetsArb = fc.array(timestampOffsetArb, { minLength: 0, maxLength: 30 });

describe('Feature: visual-qa-automation, Property 18: History retention cleanup', () => {
  it('after cleanup, only records within retention period should remain', async () => {
    /**
     * Validates: Requirements 13.3, 13.4
     */
    await fc.assert(
      fc.asyncProperty(
        retentionDaysArb,
        recordOffsetsArb,
        async (retentionDays, offsets) => {
          const tempDir = createTempDir();
          const now = Date.now();

          // Create records with various timestamps
          const records: HistoryRecord[] = offsets.map((offset, i) => {
            const timestamp = new Date(now + offset);
            return makeRecord(timestamp, i);
          });

          // Calculate the cutoff: records with timestamp > cutoff should survive
          const cutoffMs = now - retentionDays * 86400000;

          // Determine expected survivors: records whose timestamp > cutoff
          const expectedSurvivors = records.filter((r) => {
            return new Date(r.timestamp).getTime() > cutoffMs;
          });

          // Write initial history file with all records
          const historyFilePath = path.join(tempDir, 'history.json');
          const historyData = {
            version: 1,
            records,
          };
          fs.writeFileSync(historyFilePath, JSON.stringify(historyData, null, 2), 'utf-8');

          // Mock Date.now to return our fixed "now" for consistency
          const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(now);

          try {
            // Create HistoryStore and run cleanup
            const store = new HistoryStore(tempDir, retentionDays);
            await store.cleanup();

            // Read back the file
            const resultContent = fs.readFileSync(historyFilePath, 'utf-8');
            const resultData = JSON.parse(resultContent);
            const survivingRecords: HistoryRecord[] = resultData.records;

            // Property: The number of surviving records matches expected
            expect(survivingRecords.length).toBe(expectedSurvivors.length);

            // Property: All surviving records have timestamps > cutoff
            for (const record of survivingRecords) {
              const recordTime = new Date(record.timestamp).getTime();
              expect(recordTime).toBeGreaterThan(cutoffMs);
            }

            // Property: All expected survivors are present (by id)
            const survivingIds = new Set(survivingRecords.map((r) => r.id));
            for (const expected of expectedSurvivors) {
              expect(survivingIds.has(expected.id)).toBe(true);
            }

            // Property: No expired records remain
            for (const record of survivingRecords) {
              const recordTime = new Date(record.timestamp).getTime();
              const age = now - recordTime;
              expect(age).toBeLessThan(retentionDays * 86400000);
            }
          } finally {
            dateNowSpy.mockRestore();
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('expired records are removed during append operation', async () => {
    /**
     * Validates: Requirements 13.4
     */
    await fc.assert(
      fc.asyncProperty(
        retentionDaysArb,
        recordOffsetsArb,
        fc.integer({ min: -86400000, max: 0 }), // new record offset (recent)
        async (retentionDays, offsets, newRecordOffset) => {
          const tempDir = createTempDir();
          const now = Date.now();

          // Create existing records with various timestamps
          const existingRecords: HistoryRecord[] = offsets.map((offset, i) => {
            return makeRecord(new Date(now + offset), i);
          });

          // Write initial history file
          const historyFilePath = path.join(tempDir, 'history.json');
          const historyData = { version: 1, records: existingRecords };
          fs.writeFileSync(historyFilePath, JSON.stringify(historyData, null, 2), 'utf-8');

          // Create a new record to append (within or at edge of retention period)
          const newRecord = makeRecord(new Date(now + newRecordOffset), offsets.length);

          const cutoffMs = now - retentionDays * 86400000;

          // Expected: all records (existing + new) that have timestamp > cutoff
          const allRecords = [...existingRecords, newRecord];
          const expectedSurvivors = allRecords.filter((r) => {
            return new Date(r.timestamp).getTime() > cutoffMs;
          });

          const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(now);

          try {
            const store = new HistoryStore(tempDir, retentionDays);
            await store.append(newRecord);

            // Read back the file
            const resultContent = fs.readFileSync(historyFilePath, 'utf-8');
            const resultData = JSON.parse(resultContent);
            const survivingRecords: HistoryRecord[] = resultData.records;

            // Property: surviving count matches expected
            expect(survivingRecords.length).toBe(expectedSurvivors.length);

            // Property: the new record is present if within retention
            const newRecordTime = new Date(newRecord.timestamp).getTime();
            if (newRecordTime > cutoffMs) {
              const ids = survivingRecords.map((r) => r.id);
              expect(ids).toContain(newRecord.id);
            }

            // Property: no expired records remain
            for (const record of survivingRecords) {
              const recordTime = new Date(record.timestamp).getTime();
              expect(recordTime).toBeGreaterThan(cutoffMs);
            }
          } finally {
            dateNowSpy.mockRestore();
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});

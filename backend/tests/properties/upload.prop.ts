/**
 * Property 1: Upload size validation
 * Feature: visual-qa-automation, Property 1: Upload size validation
 *
 * Validates: Requirements 1.1, 1.5
 *
 * For any file size (positive integer) and any configured max size in MB (1–50),
 * processUpload should:
 * 1. Accept the file (no throw) if file.size <= maxSizeMb * 1024 * 1024
 * 2. Reject the file (throw with code FILE_TOO_LARGE) if file.size > maxSizeMb * 1024 * 1024
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { processUpload } from '../../src/services/upload-service.js';

describe('Feature: visual-qa-automation, Property 1: Upload size validation', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'upload-prop-'));
  });

  afterEach(async () => {
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  /**
   * Helper: creates a temp file of the specified size and returns a mock Multer file object.
   */
  async function createMockFile(size: number, storagePath: string): Promise<Express.Multer.File> {
    const filename = `_tmp_test-${Date.now()}-${Math.random().toString(36).slice(2)}.png`;
    const filePath = path.join(storagePath, filename);

    // Create a file with the specified size (write a buffer of that size)
    const buffer = Buffer.alloc(Math.min(size, 1024)); // Write at most 1KB, stat will report actual written size
    await fs.writeFile(filePath, buffer);

    return {
      fieldname: 'file',
      originalname: 'test-image.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size, // This is the size processUpload checks
      destination: storagePath,
      filename,
      path: filePath,
      buffer: buffer,
      stream: null as any,
    };
  }

  describe('Property 1.1: Files within size limit are accepted', () => {
    it('for any file size <= maxSizeMb * 1024 * 1024, processUpload must succeed', () => {
      /**
       * Validates: Requirements 1.1
       */
      return fc.assert(
        fc.asyncProperty(
          // maxSizeMb: 1–50
          fc.integer({ min: 1, max: 50 }),
          // fileSizeFraction: 0 to 1 (fraction of max size)
          fc.double({ min: 0, max: 1, noNaN: true }),
          async (maxSizeMb, fraction) => {
            const maxSizeBytes = maxSizeMb * 1024 * 1024;
            // Generate a file size from 1 byte to exactly maxSizeBytes
            const fileSize = Math.max(1, Math.floor(fraction * maxSizeBytes));

            const uploadConfig = {
              maxSizeMb,
              acceptedFormats: ['png', 'jpg', 'jpeg', 'webp'],
              storagePath: tempDir,
            };

            const mockFile = await createMockFile(fileSize, tempDir);

            // Should NOT throw — file is within size limit
            const result = await processUpload(mockFile, uploadConfig);

            expect(result).toBeDefined();
            expect(result.size).toBe(fileSize);
            expect(result.format).toBe('image/png');
            expect(result.fileId).toBeDefined();
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 1.2: Files exceeding size limit are rejected with FILE_TOO_LARGE', () => {
    it('for any file size > maxSizeMb * 1024 * 1024, processUpload must throw with code FILE_TOO_LARGE', () => {
      /**
       * Validates: Requirements 1.5
       */
      return fc.assert(
        fc.asyncProperty(
          // maxSizeMb: 1–50
          fc.integer({ min: 1, max: 50 }),
          // excess bytes beyond the limit: 1 to 10MB extra
          fc.integer({ min: 1, max: 10 * 1024 * 1024 }),
          async (maxSizeMb, excessBytes) => {
            const maxSizeBytes = maxSizeMb * 1024 * 1024;
            const fileSize = maxSizeBytes + excessBytes;

            const uploadConfig = {
              maxSizeMb,
              acceptedFormats: ['png', 'jpg', 'jpeg', 'webp'],
              storagePath: tempDir,
            };

            const mockFile = await createMockFile(fileSize, tempDir);

            // Should throw with FILE_TOO_LARGE
            try {
              await processUpload(mockFile, uploadConfig);
              // If we reach here, the test fails — it should have thrown
              expect.fail('processUpload should have thrown for oversized file');
            } catch (err: any) {
              expect(err.code).toBe('FILE_TOO_LARGE');
              expect(err.message).toContain(String(fileSize));
              expect(err.details).toBeDefined();
              expect(err.details.maxSizeMb).toBe(maxSizeMb);
              expect(err.details.actualSize).toBe(fileSize);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});

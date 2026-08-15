/**
 * Property 3: Upload response completeness and uniqueness
 * Feature: visual-qa-automation, Property 3: Upload response completeness and uniqueness
 *
 * Validates: Requirements 1.3, 1.4
 *
 * Properties tested:
 * 1. For any valid upload, the response contains all required fields with correct types
 * 2. For any N sequential uploads (N from 2 to 20), all fileIds are unique
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { v4 as uuidv4 } from 'uuid';
import { processUpload } from '../../src/services/upload-service.js';

// Valid MIME types accepted by the upload service
const VALID_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'] as const;

// MIME to extension mapping
const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

// Upload config for testing (generous size limit)
const TEST_UPLOAD_CONFIG = {
  maxSizeMb: 10,
  acceptedFormats: ['png', 'jpg', 'jpeg', 'webp'],
  storagePath: '', // Will be set per test run
};

/**
 * Creates a temporary file on disk simulating a multer-uploaded file.
 * Returns a Multer-compatible file object.
 */
async function createTempUploadFile(
  storagePath: string,
  originalName: string,
  mimetype: string,
  size: number
): Promise<Express.Multer.File> {
  const ext = MIME_TO_EXT[mimetype] ?? 'bin';
  const fileId = uuidv4();
  const tempFilename = `_tmp_${fileId}.${ext}`;
  const tempFilePath = path.join(storagePath, tempFilename);

  // Create a file with the specified size (fill with random-ish bytes)
  const buffer = Buffer.alloc(size, 'A');
  await fs.writeFile(tempFilePath, buffer);

  return {
    fieldname: 'file',
    originalname: originalName,
    encoding: '7bit',
    mimetype,
    size,
    destination: storagePath,
    filename: tempFilename,
    path: tempFilePath,
    buffer: buffer,
    stream: null as any,
  };
}

/**
 * Validates ISO 8601 timestamp format.
 */
function isValidISO8601(dateStr: string): boolean {
  const date = new Date(dateStr);
  return !isNaN(date.getTime()) && dateStr === date.toISOString();
}

/**
 * Arbitrary for generating valid original filenames.
 */
const arbOriginalName = fc
  .tuple(
    fc.stringOf(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789_-'.split('')), {
      minLength: 1,
      maxLength: 30,
    }),
    fc.constantFrom('.png', '.jpg', '.jpeg', '.webp')
  )
  .map(([name, ext]) => `${name}${ext}`);

/**
 * Arbitrary for generating valid MIME types.
 */
const arbMimeType = fc.constantFrom(...VALID_MIME_TYPES);

/**
 * Arbitrary for generating valid file sizes (1 byte to 5MB).
 */
const arbFileSize = fc.integer({ min: 1, max: 5 * 1024 * 1024 });

describe('Feature: visual-qa-automation, Property 3: Upload response completeness and uniqueness', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'upload-prop-test-'));
  });

  afterEach(async () => {
    // Clean up temp directory
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  describe('Property 3.1: Upload response contains all required fields with correct types', () => {
    it('for any valid upload, the response has all required fields with correct types', async () => {
      /**
       * Validates: Requirements 1.3, 1.4
       */
      await fc.assert(
        fc.asyncProperty(
          arbOriginalName,
          arbMimeType,
          arbFileSize,
          async (originalName, mimetype, size) => {
            const uploadConfig = { ...TEST_UPLOAD_CONFIG, storagePath: tempDir };

            const file = await createTempUploadFile(tempDir, originalName, mimetype, size);
            const result = await processUpload(file, uploadConfig);

            // fileId is a non-empty string
            expect(typeof result.fileId).toBe('string');
            expect(result.fileId.length).toBeGreaterThan(0);

            // originalName matches input
            expect(result.originalName).toBe(originalName);

            // size matches input
            expect(result.size).toBe(size);

            // format matches input mimetype
            expect(result.format).toBe(mimetype);

            // storedPath is a non-empty string
            expect(typeof result.storedPath).toBe('string');
            expect(result.storedPath.length).toBeGreaterThan(0);

            // uploadedAt is a valid ISO 8601 timestamp
            expect(typeof result.uploadedAt).toBe('string');
            expect(isValidISO8601(result.uploadedAt)).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 3.2: Sequential uploads produce unique fileIds', () => {
    it('for any N sequential uploads (N from 2 to 20), all fileIds are unique', async () => {
      /**
       * Validates: Requirements 1.3, 1.4
       */
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 2, max: 20 }),
          arbMimeType,
          async (n, mimetype) => {
            const uploadConfig = { ...TEST_UPLOAD_CONFIG, storagePath: tempDir };
            const fileIds: string[] = [];

            for (let i = 0; i < n; i++) {
              const originalName = `test-file-${i}.${MIME_TO_EXT[mimetype]}`;
              const size = 1024 + i; // Small varying sizes

              const file = await createTempUploadFile(tempDir, originalName, mimetype, size);
              const result = await processUpload(file, uploadConfig);

              fileIds.push(result.fileId);
            }

            // All fileIds must be unique
            const uniqueIds = new Set(fileIds);
            expect(uniqueIds.size).toBe(fileIds.length);
          }
        ),
        { numRuns: 100 }
      );
    }, 120_000); // Extended timeout for sequential file I/O across 100 iterations
  });
});

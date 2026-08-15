/**
 * Property 2: Upload format validation
 * Feature: visual-qa-automation, Property 2: Upload format validation
 *
 * Validates: Requirements 1.2, 1.6
 *
 * Properties tested:
 * 1. Valid MIME types whose mapped extension is in the accepted formats list are accepted
 * 2. Invalid MIME types (not in MIME_TO_EXT mapping) are always rejected with UNSUPPORTED_FORMAT
 * 3. Valid MIME types whose mapped extension is NOT in accepted formats are rejected
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fc from 'fast-check';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { processUpload } from '../../src/services/upload-service.js';

// ─── Constants ───────────────────────────────────────────────────────────────

/** Known valid MIME types that map to extensions in the upload service */
const VALID_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'] as const;

/** Mapping from MIME type to format extension (mirrors the service) */
const MIME_TO_FORMAT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

/**
 * Reverse mapping: extension to MIME types that resolve to it.
 * Used to determine if a MIME type should be accepted for a given format list.
 */
const EXT_TO_MIME: Record<string, string[]> = {
  png: ['image/png'],
  jpg: ['image/jpeg', 'image/jpg'],
  jpeg: ['image/jpeg', 'image/jpg'],
  webp: ['image/webp'],
};

/** All possible accepted format values */
const ALL_FORMATS = ['png', 'jpg', 'jpeg', 'webp'] as const;

/** MIME types that are NOT in the MIME_TO_EXT mapping — always rejected */
const INVALID_MIME_TYPES = [
  'image/gif',
  'image/bmp',
  'image/tiff',
  'application/pdf',
  'text/plain',
  'video/mp4',
  'audio/mpeg',
  'application/octet-stream',
] as const;

// ─── Helpers ─────────────────────────────────────────────────────────────────

let tempDir: string;

beforeAll(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'upload-format-prop-'));
});

afterAll(async () => {
  try {
    await fs.rm(tempDir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
});

/**
 * Creates a temporary file and returns a mock Multer.File object.
 */
async function createMockFile(mimetype: string): Promise<Express.Multer.File> {
  const filename = `test-${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`;
  const filePath = path.join(tempDir, filename);
  // Write minimal content (1 byte) - format validation doesn't inspect file contents
  await fs.writeFile(filePath, Buffer.from([0x00]));

  return {
    fieldname: 'file',
    originalname: `test-file.${MIME_TO_FORMAT[mimetype] ?? 'bin'}`,
    encoding: '7bit',
    mimetype,
    size: 1,
    destination: tempDir,
    filename,
    path: filePath,
    buffer: Buffer.from([0x00]),
    stream: null as any,
  };
}

/**
 * Determines if a MIME type should be accepted given a list of accepted formats.
 * This is the oracle/reference implementation for the property test.
 */
function shouldBeAccepted(mimetype: string, acceptedFormats: string[]): boolean {
  const ext = MIME_TO_FORMAT[mimetype];
  if (!ext) return false;

  return acceptedFormats.some((format) => {
    const mimes = EXT_TO_MIME[format];
    return mimes ? mimes.includes(mimetype) : false;
  });
}

// ─── Property Tests ──────────────────────────────────────────────────────────

describe('Feature: visual-qa-automation, Property 2: Upload format validation', () => {
  describe('Property 2.1: Valid MIME types with matching accepted formats are accepted', () => {
    it('accepts files when their MIME type maps to a format in the accepted list', async () => {
      /**
       * Validates: Requirements 1.2
       */
      await fc.assert(
        fc.asyncProperty(
          // Pick a random valid MIME type
          fc.constantFrom(...VALID_MIME_TYPES),
          // Generate a random non-empty subset of formats that INCLUDES the format for our MIME type
          fc.constantFrom(...ALL_FORMATS).chain((baseFormat) =>
            fc.subarray([...ALL_FORMATS], { minLength: 0, maxLength: ALL_FORMATS.length }).map(
              (extras) => [...new Set([baseFormat, ...extras])]
            )
          ),
          async (mimetype, formats) => {
            // Only test when the MIME type SHOULD be accepted by the format list
            fc.pre(shouldBeAccepted(mimetype, formats));

            const file = await createMockFile(mimetype);
            const config = {
              maxSizeMb: 5,
              acceptedFormats: formats,
              storagePath: tempDir,
            };

            // Should NOT throw — file is accepted
            const result = await processUpload(file, config);
            expect(result).toBeDefined();
            expect(result.format).toBe(mimetype);
            expect(result.fileId).toBeDefined();
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 2.2: Invalid MIME types are always rejected with UNSUPPORTED_FORMAT', () => {
    it('rejects files with MIME types not in the MIME_TO_EXT mapping regardless of accepted formats', async () => {
      /**
       * Validates: Requirements 1.6
       */
      await fc.assert(
        fc.asyncProperty(
          // Pick a random invalid MIME type
          fc.constantFrom(...INVALID_MIME_TYPES),
          // Generate any non-empty subset of formats
          fc.subarray([...ALL_FORMATS], { minLength: 1, maxLength: ALL_FORMATS.length }),
          async (mimetype, formats) => {
            const file = await createMockFile(mimetype);
            const config = {
              maxSizeMb: 5,
              acceptedFormats: formats,
              storagePath: tempDir,
            };

            // Should throw with UNSUPPORTED_FORMAT
            try {
              await processUpload(file, config);
              // If we get here, the test fails
              expect.fail('Expected processUpload to throw UNSUPPORTED_FORMAT');
            } catch (err: any) {
              expect(err.code).toBe('UNSUPPORTED_FORMAT');
              expect(err.message).toContain(mimetype);
              expect(err.details).toBeDefined();
              expect(err.details.mimetype).toBe(mimetype);
              expect(err.details.acceptedFormats).toEqual(formats);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 2.3: Valid MIME types not in accepted formats are rejected', () => {
    it('rejects files when their MIME type maps to a format NOT in the accepted list', async () => {
      /**
       * Validates: Requirements 1.2, 1.6
       */
      await fc.assert(
        fc.asyncProperty(
          // Pick a random valid MIME type
          fc.constantFrom(...VALID_MIME_TYPES),
          // Generate a non-empty subset of formats that EXCLUDES the format for our MIME type
          fc.subarray([...ALL_FORMATS], { minLength: 1, maxLength: ALL_FORMATS.length }),
          async (mimetype, formats) => {
            // Only test when the MIME type should NOT be accepted
            fc.pre(!shouldBeAccepted(mimetype, formats));

            const file = await createMockFile(mimetype);
            const config = {
              maxSizeMb: 5,
              acceptedFormats: formats,
              storagePath: tempDir,
            };

            // Should throw with UNSUPPORTED_FORMAT
            try {
              await processUpload(file, config);
              expect.fail('Expected processUpload to throw UNSUPPORTED_FORMAT');
            } catch (err: any) {
              expect(err.code).toBe('UNSUPPORTED_FORMAT');
              expect(err.message).toContain(mimetype);
              expect(err.details).toBeDefined();
              expect(err.details.mimetype).toBe(mimetype);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});

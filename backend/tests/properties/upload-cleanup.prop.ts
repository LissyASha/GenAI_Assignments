/**
 * Property 4: Filesystem error cleanup
 * Feature: visual-qa-automation, Property 4: Filesystem error cleanup
 *
 * Validates: Requirements 1.8
 *
 * Properties tested:
 * 1. For any upload that encounters a filesystem error during the rename step,
 *    the upload service SHALL leave zero partial files on disk. After a STORAGE_ERROR
 *    is thrown, neither the temp file nor the final file should exist in the storage directory.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { processUpload } from '../../src/services/upload-service.js';

// Arbitrary for valid image file extensions
const imageExtArb = fc.constantFrom('png', 'jpeg', 'jpg', 'webp');

// Arbitrary for valid MIME types
const imageMimeArb = fc.constantFrom('image/png', 'image/jpeg', 'image/jpg', 'image/webp');

// Arbitrary for file sizes within valid range (1 byte to 5MB)
const fileSizeArb = fc.integer({ min: 1, max: 5 * 1024 * 1024 });

// Arbitrary for original file names
const originalNameArb = fc
  .tuple(
    fc.string({ minLength: 1, maxLength: 30, unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789_-'.split('')) }),
    imageExtArb
  )
  .map(([name, ext]) => `${name}.${ext}`);

// Arbitrary for UUID-like identifiers
const uuidArb = fc
  .tuple(
    fc.hexaString({ minLength: 8, maxLength: 8 }),
    fc.hexaString({ minLength: 4, maxLength: 4 }),
    fc.hexaString({ minLength: 4, maxLength: 4 }),
    fc.hexaString({ minLength: 4, maxLength: 4 }),
    fc.hexaString({ minLength: 12, maxLength: 12 })
  )
  .map(([a, b, c, d, e]) => `${a}-${b}-${c}-${d}-${e}`);

describe('Feature: visual-qa-automation, Property 4: Filesystem error cleanup', () => {
  let testDir: string;
  let storageDir: string;

  beforeEach(async () => {
    // Create a unique temp directory for each test run
    testDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vqa-prop4-'));
    storageDir = path.join(testDir, 'uploads');
    await fs.mkdir(storageDir, { recursive: true });
  });

  afterEach(async () => {
    // Clean up the temp directory
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  describe('Property 4.1: Filesystem error leaves zero partial files on disk', () => {
    it('for any upload that encounters a rename failure, no partial files remain in the storage directory', async () => {
      /**
       * Validates: Requirements 1.8
       */
      await fc.assert(
        fc.asyncProperty(
          uuidArb,
          imageExtArb,
          imageMimeArb,
          fileSizeArb,
          originalNameArb,
          async (uuid, ext, mimetype, size, originalName) => {
            // Create a temp file simulating Multer's output
            const tempFilename = `_tmp_${uuid}.${ext}`;
            const tempFilePath = path.join(storageDir, tempFilename);

            // Write some content to simulate the uploaded file
            const content = Buffer.alloc(Math.min(size, 1024), 'x');
            await fs.writeFile(tempFilePath, content);

            // Verify the temp file exists before processUpload
            const existsBefore = await fs.access(tempFilePath).then(() => true).catch(() => false);
            expect(existsBefore).toBe(true);

            // Create a Multer-like file object pointing to the temp file
            // The destination for the rename will be a non-existent directory, causing rename to fail
            const nonExistentStoragePath = path.join(testDir, 'nonexistent', 'deep', 'path');
            const file: Express.Multer.File = {
              fieldname: 'file',
              originalname: originalName,
              encoding: '7bit',
              mimetype,
              size: content.length,
              destination: storageDir,
              filename: tempFilename,
              path: tempFilePath,
              buffer: content,
              stream: null as any,
            };

            // Call processUpload with a config that has a non-existent storage path
            // This will cause the rename to fail (can't rename to a path that doesn't exist)
            const uploadConfig = {
              maxSizeMb: 5,
              acceptedFormats: ['png', 'jpg', 'jpeg', 'webp'],
              storagePath: nonExistentStoragePath,
            };

            // processUpload should throw a STORAGE_ERROR
            let thrownError: any = null;
            try {
              await processUpload(file, uploadConfig);
            } catch (err) {
              thrownError = err;
            }

            // Verify STORAGE_ERROR was thrown
            expect(thrownError).not.toBeNull();
            expect(thrownError.code).toBe('STORAGE_ERROR');

            // KEY PROPERTY: After the error, no partial files should remain
            // Check the storage directory where the temp file was created
            const filesInStorageDir = await fs.readdir(storageDir);

            // No files matching this UUID's pattern should exist
            const relatedFiles = filesInStorageDir.filter(
              (f) => f.includes(uuid)
            );
            expect(relatedFiles).toEqual([]);

            // Also verify the temp file specifically does not exist
            const tempFileExists = await fs.access(tempFilePath).then(() => true).catch(() => false);
            expect(tempFileExists).toBe(false);

            // Also verify no final file exists in the non-existent storage path
            const destDirExists = await fs.access(nonExistentStoragePath).then(() => true).catch(() => false);
            if (destDirExists) {
              const destFiles = await fs.readdir(nonExistentStoragePath);
              const destRelatedFiles = destFiles.filter((f) => f.includes(uuid));
              expect(destRelatedFiles).toEqual([]);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});

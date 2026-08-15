import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { v4 as uuidv4 } from 'uuid';
import { ensureUploadDirectory, processUpload, createMulterMiddleware } from './upload-service.js';

/**
 * Unit tests for Upload Service.
 * Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8
 */

describe('Upload Service', () => {
  let tempDir: string;
  const testConfig = {
    maxSizeMb: 5,
    acceptedFormats: ['png', 'jpg', 'jpeg', 'webp'],
    storagePath: '',
  };

  beforeEach(async () => {
    tempDir = path.join(os.tmpdir(), `upload-test-${uuidv4()}`);
    await fs.mkdir(tempDir, { recursive: true });
    testConfig.storagePath = tempDir;
  });

  afterEach(async () => {
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  describe('ensureUploadDirectory', () => {
    it('should create the directory if it does not exist', async () => {
      const newDir = path.join(tempDir, 'nested', 'uploads');
      await ensureUploadDirectory(newDir);

      const stat = await fs.stat(newDir);
      expect(stat.isDirectory()).toBe(true);
    });

    it('should not throw if directory already exists', async () => {
      await ensureUploadDirectory(tempDir);
      // Should not throw
      const stat = await fs.stat(tempDir);
      expect(stat.isDirectory()).toBe(true);
    });
  });

  describe('processUpload', () => {
    it('should successfully process a valid PNG upload', async () => {
      // Create a temp file simulating Multer output
      const fileId = uuidv4();
      const tempFilename = `_tmp_${fileId}.png`;
      const tempFilePath = path.join(tempDir, tempFilename);
      await fs.writeFile(tempFilePath, Buffer.alloc(1024)); // 1KB file

      const mockFile: Express.Multer.File = {
        fieldname: 'file',
        originalname: 'screenshot.png',
        encoding: '7bit',
        mimetype: 'image/png',
        size: 1024,
        destination: tempDir,
        filename: tempFilename,
        path: tempFilePath,
        buffer: Buffer.alloc(0),
        stream: null as any,
      };

      const result = await processUpload(mockFile, testConfig);

      expect(result.fileId).toBe(fileId);
      expect(result.originalName).toBe('screenshot.png');
      expect(result.size).toBe(1024);
      expect(result.format).toBe('image/png');
      expect(result.storedPath).toContain(fileId);
      expect(result.uploadedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

      // Verify the final file exists (without _tmp_ prefix)
      const finalPath = path.join(tempDir, `${fileId}.png`);
      const stat = await fs.stat(finalPath);
      expect(stat.isFile()).toBe(true);
    });

    it('should successfully process a valid JPEG upload', async () => {
      const fileId = uuidv4();
      const tempFilename = `_tmp_${fileId}.jpeg`;
      const tempFilePath = path.join(tempDir, tempFilename);
      await fs.writeFile(tempFilePath, Buffer.alloc(2048));

      const mockFile: Express.Multer.File = {
        fieldname: 'file',
        originalname: 'photo.jpeg',
        encoding: '7bit',
        mimetype: 'image/jpeg',
        size: 2048,
        destination: tempDir,
        filename: tempFilename,
        path: tempFilePath,
        buffer: Buffer.alloc(0),
        stream: null as any,
      };

      const result = await processUpload(mockFile, testConfig);

      expect(result.fileId).toBe(fileId);
      expect(result.originalName).toBe('photo.jpeg');
      expect(result.format).toBe('image/jpeg');
    });

    it('should successfully process a valid WebP upload', async () => {
      const fileId = uuidv4();
      const tempFilename = `_tmp_${fileId}.webp`;
      const tempFilePath = path.join(tempDir, tempFilename);
      await fs.writeFile(tempFilePath, Buffer.alloc(512));

      const mockFile: Express.Multer.File = {
        fieldname: 'file',
        originalname: 'image.webp',
        encoding: '7bit',
        mimetype: 'image/webp',
        size: 512,
        destination: tempDir,
        filename: tempFilename,
        path: tempFilePath,
        buffer: Buffer.alloc(0),
        stream: null as any,
      };

      const result = await processUpload(mockFile, testConfig);

      expect(result.fileId).toBe(fileId);
      expect(result.format).toBe('image/webp');
    });

    it('should reject a file that exceeds max size', async () => {
      const fileId = uuidv4();
      const tempFilename = `_tmp_${fileId}.png`;
      const tempFilePath = path.join(tempDir, tempFilename);
      await fs.writeFile(tempFilePath, Buffer.alloc(100));

      const mockFile: Express.Multer.File = {
        fieldname: 'file',
        originalname: 'large.png',
        encoding: '7bit',
        mimetype: 'image/png',
        size: 6 * 1024 * 1024, // 6MB exceeds 5MB limit
        destination: tempDir,
        filename: tempFilename,
        path: tempFilePath,
        buffer: Buffer.alloc(0),
        stream: null as any,
      };

      await expect(processUpload(mockFile, testConfig)).rejects.toMatchObject({
        code: 'FILE_TOO_LARGE',
      });

      // Verify temp file was cleaned up
      await expect(fs.stat(tempFilePath)).rejects.toThrow();
    });

    it('should reject a file with unsupported MIME type', async () => {
      const fileId = uuidv4();
      const tempFilename = `_tmp_${fileId}.gif`;
      const tempFilePath = path.join(tempDir, tempFilename);
      await fs.writeFile(tempFilePath, Buffer.alloc(100));

      const mockFile: Express.Multer.File = {
        fieldname: 'file',
        originalname: 'animation.gif',
        encoding: '7bit',
        mimetype: 'image/gif',
        size: 100,
        destination: tempDir,
        filename: tempFilename,
        path: tempFilePath,
        buffer: Buffer.alloc(0),
        stream: null as any,
      };

      await expect(processUpload(mockFile, testConfig)).rejects.toMatchObject({
        code: 'UNSUPPORTED_FORMAT',
      });

      // Verify temp file was cleaned up
      await expect(fs.stat(tempFilePath)).rejects.toThrow();
    });

    it('should reject a file with application/pdf MIME type', async () => {
      const fileId = uuidv4();
      const tempFilename = `_tmp_${fileId}.pdf`;
      const tempFilePath = path.join(tempDir, tempFilename);
      await fs.writeFile(tempFilePath, Buffer.alloc(100));

      const mockFile: Express.Multer.File = {
        fieldname: 'file',
        originalname: 'document.pdf',
        encoding: '7bit',
        mimetype: 'application/pdf',
        size: 100,
        destination: tempDir,
        filename: tempFilename,
        path: tempFilePath,
        buffer: Buffer.alloc(0),
        stream: null as any,
      };

      await expect(processUpload(mockFile, testConfig)).rejects.toMatchObject({
        code: 'UNSUPPORTED_FORMAT',
      });
    });

    it('should handle filesystem rename failure gracefully', async () => {
      const fileId = uuidv4();
      const tempFilename = `_tmp_${fileId}.png`;
      // Point to a non-existent directory to simulate rename failure
      const tempFilePath = path.join(tempDir, 'nonexistent', tempFilename);

      const mockFile: Express.Multer.File = {
        fieldname: 'file',
        originalname: 'test.png',
        encoding: '7bit',
        mimetype: 'image/png',
        size: 100,
        destination: path.join(tempDir, 'nonexistent'),
        filename: tempFilename,
        path: tempFilePath,
        buffer: Buffer.alloc(0),
        stream: null as any,
      };

      await expect(processUpload(mockFile, testConfig)).rejects.toMatchObject({
        code: 'STORAGE_ERROR',
      });
    });

    it('should handle exact max size boundary (file size equals limit)', async () => {
      const maxBytes = testConfig.maxSizeMb * 1024 * 1024;
      const fileId = uuidv4();
      const tempFilename = `_tmp_${fileId}.png`;
      const tempFilePath = path.join(tempDir, tempFilename);
      await fs.writeFile(tempFilePath, Buffer.alloc(100));

      const mockFile: Express.Multer.File = {
        fieldname: 'file',
        originalname: 'exact-size.png',
        encoding: '7bit',
        mimetype: 'image/png',
        size: maxBytes, // Exactly at the limit
        destination: tempDir,
        filename: tempFilename,
        path: tempFilePath,
        buffer: Buffer.alloc(0),
        stream: null as any,
      };

      // Should succeed — size is exactly at the limit (<=)
      const result = await processUpload(mockFile, testConfig);
      expect(result.fileId).toBe(fileId);
      expect(result.size).toBe(maxBytes);
    });
  });

  describe('createMulterMiddleware', () => {
    it('should create a Multer instance with the given config', () => {
      const multerInstance = createMulterMiddleware(testConfig);
      expect(multerInstance).toBeDefined();
      expect(typeof multerInstance.single).toBe('function');
      expect(typeof multerInstance.array).toBe('function');
    });
  });
});

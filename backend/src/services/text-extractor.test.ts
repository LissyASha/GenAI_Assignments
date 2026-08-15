/**
 * Unit tests for TextExtractor service.
 *
 * Tests cover:
 * - Successful extraction + diff computation
 * - Baseline image extraction failure
 * - Current image extraction failure
 * - Both images return empty text (skip diff)
 * - One image returns empty text (should still diff)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TextExtractor } from './text-extractor.js';
import type { TextExtractionError } from './text-extractor.js';
import type { VisionService } from './vision-service.js';

// Mock fs/promises
vi.mock('node:fs/promises', () => ({
  readFile: vi.fn().mockResolvedValue(Buffer.from('fake-image-data')),
}));

describe('TextExtractor', () => {
  let mockVisionService: { extractText: ReturnType<typeof vi.fn> };
  let extractor: TextExtractor;

  beforeEach(() => {
    mockVisionService = {
      extractText: vi.fn(),
    };
    extractor = new TextExtractor(mockVisionService as unknown as VisionService);
  });

  describe('extractFromPair - successful extraction + diff', () => {
    it('should extract text from both images and compute diff', async () => {
      mockVisionService.extractText
        .mockResolvedValueOnce('Hello World\nLine 2')
        .mockResolvedValueOnce('Hello World\nLine 2 Modified');

      const result = await extractor.extractFromPair('/path/baseline.png', '/path/current.png');

      expect(result.baselineText).toBe('Hello World\nLine 2');
      expect(result.currentText).toBe('Hello World\nLine 2 Modified');
      expect(result.skipped).toBe(false);
      expect(result.diff).not.toBeNull();
      expect(result.diff!.summary).toBeDefined();
      expect(result.diff!.lines).toBeDefined();
    });

    it('should call extractText with correct buffers and paths', async () => {
      mockVisionService.extractText
        .mockResolvedValueOnce('text A')
        .mockResolvedValueOnce('text B');

      await extractor.extractFromPair('/img/baseline.png', '/img/current.png');

      expect(mockVisionService.extractText).toHaveBeenCalledTimes(2);
      expect(mockVisionService.extractText).toHaveBeenCalledWith(
        expect.any(Buffer),
        '/img/baseline.png'
      );
      expect(mockVisionService.extractText).toHaveBeenCalledWith(
        expect.any(Buffer),
        '/img/current.png'
      );
    });

    it('should return diff with correct summary when text differs', async () => {
      mockVisionService.extractText
        .mockResolvedValueOnce('Line A\nLine B\nLine C\n')
        .mockResolvedValueOnce('Line A\nLine B Modified\nLine D\n');

      const result = await extractor.extractFromPair('/baseline.png', '/current.png');

      expect(result.skipped).toBe(false);
      expect(result.diff).not.toBeNull();
      // Diff should detect changes
      expect(result.diff!.summary.totalAdded + result.diff!.summary.totalRemoved + result.diff!.summary.totalModified).toBeGreaterThan(0);
    });
  });

  describe('extractFromPair - baseline image extraction failure', () => {
    it('should throw error identifying baseline as the failed image', async () => {
      const llmError = {
        code: 'VISION_API_ERROR',
        message: 'Jina API returned 500',
        provider: 'jina',
      };
      mockVisionService.extractText.mockRejectedValueOnce(llmError);

      try {
        await extractor.extractFromPair('/baseline.png', '/current.png');
        expect.fail('Should have thrown');
      } catch (error) {
        const extractionError = error as TextExtractionError;
        expect(extractionError.code).toBe('VISION_API_ERROR');
        expect(extractionError.failedImage).toBe('baseline');
        expect(extractionError.message).toContain('baseline');
        expect(extractionError.provider).toBe('jina');
      }
    });

    it('should not attempt current image extraction if baseline fails', async () => {
      mockVisionService.extractText.mockRejectedValueOnce(new Error('API down'));

      try {
        await extractor.extractFromPair('/baseline.png', '/current.png');
      } catch {
        // expected
      }

      expect(mockVisionService.extractText).toHaveBeenCalledTimes(1);
    });
  });

  describe('extractFromPair - current image extraction failure', () => {
    it('should throw error identifying current as the failed image', async () => {
      const llmError = {
        code: 'VISION_API_TIMEOUT',
        message: 'Request timed out',
        provider: 'jina',
      };
      mockVisionService.extractText
        .mockResolvedValueOnce('baseline text')
        .mockRejectedValueOnce(llmError);

      try {
        await extractor.extractFromPair('/baseline.png', '/current.png');
        expect.fail('Should have thrown');
      } catch (error) {
        const extractionError = error as TextExtractionError;
        expect(extractionError.code).toBe('VISION_API_ERROR');
        expect(extractionError.failedImage).toBe('current');
        expect(extractionError.message).toContain('current');
        expect(extractionError.provider).toBe('jina');
      }
    });
  });

  describe('extractFromPair - both images return empty text', () => {
    it('should return skipped=true and diff=null', async () => {
      mockVisionService.extractText
        .mockResolvedValueOnce('')
        .mockResolvedValueOnce('');

      const result = await extractor.extractFromPair('/baseline.png', '/current.png');

      expect(result.baselineText).toBe('');
      expect(result.currentText).toBe('');
      expect(result.skipped).toBe(true);
      expect(result.diff).toBeNull();
    });
  });

  describe('extractFromPair - one image returns empty text', () => {
    it('should still compute diff when baseline is empty', async () => {
      mockVisionService.extractText
        .mockResolvedValueOnce('')
        .mockResolvedValueOnce('Some text in current');

      const result = await extractor.extractFromPair('/baseline.png', '/current.png');

      expect(result.baselineText).toBe('');
      expect(result.currentText).toBe('Some text in current');
      expect(result.skipped).toBe(false);
      expect(result.diff).not.toBeNull();
      expect(result.diff!.summary.totalAdded).toBeGreaterThan(0);
    });

    it('should still compute diff when current is empty', async () => {
      mockVisionService.extractText
        .mockResolvedValueOnce('Some text in baseline')
        .mockResolvedValueOnce('');

      const result = await extractor.extractFromPair('/baseline.png', '/current.png');

      expect(result.baselineText).toBe('Some text in baseline');
      expect(result.currentText).toBe('');
      expect(result.skipped).toBe(false);
      expect(result.diff).not.toBeNull();
      expect(result.diff!.summary.totalRemoved).toBeGreaterThan(0);
    });
  });

  describe('extractFromPair - identical text', () => {
    it('should return diff with no changes when texts are identical', async () => {
      mockVisionService.extractText
        .mockResolvedValueOnce('Identical text\nLine 2\n')
        .mockResolvedValueOnce('Identical text\nLine 2\n');

      const result = await extractor.extractFromPair('/baseline.png', '/current.png');

      expect(result.skipped).toBe(false);
      expect(result.diff).not.toBeNull();
      expect(result.diff!.summary.totalAdded).toBe(0);
      expect(result.diff!.summary.totalRemoved).toBe(0);
      expect(result.diff!.summary.totalModified).toBe(0);
    });
  });
});

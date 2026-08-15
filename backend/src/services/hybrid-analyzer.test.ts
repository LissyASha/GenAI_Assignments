/**
 * Unit tests for the HybridAnalyzer service.
 *
 * Tests concurrent execution, partial failure handling, full failure handling,
 * and timing measurement.
 *
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HybridAnalyzer, BothAnalysesFailedError, createHybridAnalyzer } from './hybrid-analyzer.js';
import type { HybridAnalyzerConfig } from './hybrid-analyzer.js';
import type { TextExtractor } from './text-extractor.js';
import type { PixelComparisonResult } from '../types/index.js';
import type { TextExtractionResult } from './text-extractor.js';

// ─── Mock the pixel-comparator module ────────────────────────────────────────

vi.mock('./pixel-comparator.js', () => ({
  compare: vi.fn(),
}));

import { compare } from './pixel-comparator.js';

const mockCompare = vi.mocked(compare);

// ─── Test Fixtures ───────────────────────────────────────────────────────────

const defaultConfig: HybridAnalyzerConfig = {
  diffThreshold: 5,
  storagePath: '/tmp/diffs',
  analysisTimeoutMs: 30000,
};

const mockPixelResult: PixelComparisonResult = {
  diffImagePath: '/tmp/diffs/diff_abc123.png',
  mismatchPercentage: 2.5,
  withinThreshold: true,
  dimensionAnalysis: {
    baselineWidth: 1920,
    baselineHeight: 1080,
    currentWidth: 1920,
    currentHeight: 1080,
    dimensionsMatch: true,
  },
};

const mockTextResult: TextExtractionResult = {
  baselineText: 'Hello World',
  currentText: 'Hello World!',
  diff: {
    lines: [
      { type: 'removed', lineNumber: 1, content: 'Hello World' },
      { type: 'added', lineNumber: 1, content: 'Hello World!' },
    ],
    summary: { totalAdded: 1, totalRemoved: 1, totalModified: 0 },
  },
  skipped: false,
};

function createMockTextExtractor(result?: TextExtractionResult | Error): TextExtractor {
  const extractFromPair = result instanceof Error
    ? vi.fn().mockRejectedValue(result)
    : vi.fn().mockResolvedValue(result ?? mockTextResult);

  return { extractFromPair } as unknown as TextExtractor;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('HybridAnalyzer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('analyze - both succeed (Requirement 6.2)', () => {
    it('returns full result with pixelDiff and textDiff when both analyses succeed', async () => {
      mockCompare.mockResolvedValue(mockPixelResult);
      const textExtractor = createMockTextExtractor(mockTextResult);
      const analyzer = new HybridAnalyzer(defaultConfig, textExtractor);

      const result = await analyzer.analyze('/path/baseline.png', '/path/current.png');

      expect(result.pixelDiff).toEqual(mockPixelResult);
      expect(result.textDiff).toEqual(mockTextResult);
      expect(result.partial).toBe(false);
      expect(result.errors).toBeUndefined();
      expect(result.executionTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('calls pixel comparator with correct config', async () => {
      mockCompare.mockResolvedValue(mockPixelResult);
      const textExtractor = createMockTextExtractor(mockTextResult);
      const analyzer = new HybridAnalyzer(defaultConfig, textExtractor);

      await analyzer.analyze('/path/baseline.png', '/path/current.png');

      expect(mockCompare).toHaveBeenCalledWith('/path/baseline.png', '/path/current.png', {
        diffThreshold: 5,
        storagePath: '/tmp/diffs',
      });
    });

    it('calls text extractor with correct paths', async () => {
      mockCompare.mockResolvedValue(mockPixelResult);
      const textExtractor = createMockTextExtractor(mockTextResult);
      const analyzer = new HybridAnalyzer(defaultConfig, textExtractor);

      await analyzer.analyze('/path/baseline.png', '/path/current.png');

      expect(textExtractor.extractFromPair).toHaveBeenCalledWith('/path/baseline.png', '/path/current.png');
    });
  });

  describe('analyze - partial failure (Requirement 6.3)', () => {
    it('returns partial result when pixel fails but text succeeds', async () => {
      mockCompare.mockRejectedValue(new Error('Failed to read baseline image'));
      const textExtractor = createMockTextExtractor(mockTextResult);
      const analyzer = new HybridAnalyzer(defaultConfig, textExtractor);

      const result = await analyzer.analyze('/path/baseline.png', '/path/current.png');

      expect(result.pixelDiff).toBeNull();
      expect(result.textDiff).toEqual(mockTextResult);
      expect(result.partial).toBe(true);
      expect(result.errors).toHaveLength(1);
      expect(result.errors![0]).toEqual({
        analysis: 'pixel',
        message: 'Failed to read baseline image',
      });
    });

    it('returns partial result when text fails but pixel succeeds', async () => {
      mockCompare.mockResolvedValue(mockPixelResult);
      const textExtractor = createMockTextExtractor(new Error('Vision API timeout'));
      const analyzer = new HybridAnalyzer(defaultConfig, textExtractor);

      const result = await analyzer.analyze('/path/baseline.png', '/path/current.png');

      expect(result.pixelDiff).toEqual(mockPixelResult);
      expect(result.textDiff).toBeNull();
      expect(result.partial).toBe(true);
      expect(result.errors).toHaveLength(1);
      expect(result.errors![0]).toEqual({
        analysis: 'text',
        message: 'Vision API timeout',
      });
    });
  });

  describe('analyze - both fail (Requirement 6.4)', () => {
    it('throws BothAnalysesFailedError when both analyses fail', async () => {
      mockCompare.mockRejectedValue(new Error('Pixel comparison failed'));
      const textExtractor = createMockTextExtractor(new Error('Text extraction failed'));
      const analyzer = new HybridAnalyzer(defaultConfig, textExtractor);

      await expect(analyzer.analyze('/path/baseline.png', '/path/current.png'))
        .rejects
        .toThrow(BothAnalysesFailedError);
    });

    it('includes error details for both analyses in the thrown error', async () => {
      mockCompare.mockRejectedValue(new Error('Pixel comparison failed'));
      const textExtractor = createMockTextExtractor(new Error('Text extraction failed'));
      const analyzer = new HybridAnalyzer(defaultConfig, textExtractor);

      try {
        await analyzer.analyze('/path/baseline.png', '/path/current.png');
        expect.fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(BothAnalysesFailedError);
        const err = error as BothAnalysesFailedError;
        expect(err.errors).toHaveLength(2);
        expect(err.errors[0]).toEqual({ analysis: 'pixel', message: 'Pixel comparison failed' });
        expect(err.errors[1]).toEqual({ analysis: 'text', message: 'Text extraction failed' });
      }
    });
  });

  describe('analyze - executionTimeMs (Requirement 6.5)', () => {
    it('includes executionTimeMs measuring wall-clock time', async () => {
      // Introduce a small delay to ensure measurable time
      mockCompare.mockImplementation(() =>
        new Promise((resolve) => setTimeout(() => resolve(mockPixelResult), 20))
      );
      const textExtractor = createMockTextExtractor(mockTextResult);
      const analyzer = new HybridAnalyzer(defaultConfig, textExtractor);

      const result = await analyzer.analyze('/path/baseline.png', '/path/current.png');

      expect(result.executionTimeMs).toBeGreaterThanOrEqual(15);
    });
  });

  describe('analyze - timeout handling (Requirement 6.1)', () => {
    it('rejects pixel analysis that exceeds timeout', async () => {
      const shortTimeoutConfig = { ...defaultConfig, analysisTimeoutMs: 50 };
      mockCompare.mockImplementation(() =>
        new Promise((resolve) => setTimeout(() => resolve(mockPixelResult), 200))
      );
      const textExtractor = createMockTextExtractor(mockTextResult);
      const analyzer = new HybridAnalyzer(shortTimeoutConfig, textExtractor);

      const result = await analyzer.analyze('/path/baseline.png', '/path/current.png');

      expect(result.pixelDiff).toBeNull();
      expect(result.textDiff).toEqual(mockTextResult);
      expect(result.partial).toBe(true);
      expect(result.errors![0].message).toContain('timed out');
    });

    it('rejects text analysis that exceeds timeout', async () => {
      const shortTimeoutConfig = { ...defaultConfig, analysisTimeoutMs: 50 };
      mockCompare.mockResolvedValue(mockPixelResult);
      const slowTextExtractor = {
        extractFromPair: vi.fn().mockImplementation(() =>
          new Promise((resolve) => setTimeout(() => resolve(mockTextResult), 200))
        ),
      } as unknown as TextExtractor;
      const analyzer = new HybridAnalyzer(shortTimeoutConfig, slowTextExtractor);

      const result = await analyzer.analyze('/path/baseline.png', '/path/current.png');

      expect(result.pixelDiff).toEqual(mockPixelResult);
      expect(result.textDiff).toBeNull();
      expect(result.partial).toBe(true);
      expect(result.errors![0].message).toContain('timed out');
    });
  });

  describe('analyze - concurrent execution (Requirement 6.1)', () => {
    it('runs both analyses concurrently (not sequentially)', async () => {
      const executionOrder: string[] = [];

      mockCompare.mockImplementation(async () => {
        executionOrder.push('pixel-start');
        await new Promise((resolve) => setTimeout(resolve, 30));
        executionOrder.push('pixel-end');
        return mockPixelResult;
      });

      const textExtractor = {
        extractFromPair: vi.fn().mockImplementation(async () => {
          executionOrder.push('text-start');
          await new Promise((resolve) => setTimeout(resolve, 30));
          executionOrder.push('text-end');
          return mockTextResult;
        }),
      } as unknown as TextExtractor;

      const analyzer = new HybridAnalyzer(defaultConfig, textExtractor);
      await analyzer.analyze('/path/baseline.png', '/path/current.png');

      // Both should start before either ends (concurrent execution)
      const pixelStartIdx = executionOrder.indexOf('pixel-start');
      const textStartIdx = executionOrder.indexOf('text-start');
      const pixelEndIdx = executionOrder.indexOf('pixel-end');
      const textEndIdx = executionOrder.indexOf('text-end');

      expect(pixelStartIdx).toBeLessThan(pixelEndIdx);
      expect(textStartIdx).toBeLessThan(textEndIdx);
      // Both should start before either finishes
      expect(Math.max(pixelStartIdx, textStartIdx)).toBeLessThan(Math.min(pixelEndIdx, textEndIdx));
    });
  });

  describe('createHybridAnalyzer factory', () => {
    it('returns a HybridAnalyzer instance', () => {
      const textExtractor = createMockTextExtractor(mockTextResult);
      const analyzer = createHybridAnalyzer(defaultConfig, textExtractor);

      expect(analyzer).toBeInstanceOf(HybridAnalyzer);
    });
  });
});
